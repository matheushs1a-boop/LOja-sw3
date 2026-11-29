-- =====================================================================
-- Loja SW3 — 0009: missões com recarga (timer)
-- Regras:
--   * Tipos e recarga: diária = 1 dia · intermediária = 3 dias · avançada = 7 dias.
--   * Cada jogador só pode ter UMA missão "em andamento" por vez (garantido por índice único).
--   * A recarga começa quando o jogador ENTREGA ou DESISTE (desistir também recarrega, anti-troca).
--   * Entregue → a staff avalia. Aprovada: paga o Ryō (extrato) e soma +1 na ficha (missoes_<rank>).
--     Rejeitada: a missão volta a ficar disponível na hora.
-- =====================================================================
alter type public.transacao_tipo add value if not exists 'missao';

create type public.missao_tipo as enum ('diaria', 'intermediaria', 'avancada');
create type public.missao_status as enum ('em_andamento', 'aguardando', 'concluida', 'rejeitada', 'abandonada');

create or replace function public.missao_recarga(p_tipo public.missao_tipo)
returns interval language sql immutable set search_path = '' as $$
  select case p_tipo when 'diaria' then interval '1 day'
                     when 'intermediaria' then interval '3 days'
                     else interval '7 days' end
$$;

create table public.missoes (
  id              bigint generated always as identity primary key,
  titulo          text not null check (char_length(btrim(titulo)) between 3 and 60),
  descricao       text not null check (char_length(btrim(descricao)) between 3 and 600),
  tipo            public.missao_tipo not null,
  rank            char(1) not null check (rank in ('S','A','B','C','D')),
  recompensa_ryo  integer not null default 0 check (recompensa_ryo between 0 and 1000000),
  ativa           boolean not null default true,
  ordem           smallint not null default 0 check (ordem >= 0),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create trigger missoes_updated before update on public.missoes for each row execute function public.set_updated_at();
create trigger audit_missoes after insert or update or delete on public.missoes for each row execute function public.audit_trigger();

create table public.missoes_jogador (
  id              bigint generated always as identity primary key,
  jogador_id      uuid not null references public.profiles (id) on delete cascade,
  missao_id       bigint not null references public.missoes (id) on delete cascade,
  status          public.missao_status not null default 'em_andamento',
  relato          text check (char_length(relato) <= 600),
  motivo          text check (char_length(motivo) <= 200),          -- motivo da rejeição
  iniciada_em     timestamptz not null default now(),
  entregue_em     timestamptz,
  avaliada_em     timestamptz,
  avaliada_por    uuid references public.profiles (id) on delete set null,
  disponivel_em   timestamptz,                                       -- fim da recarga
  check (status <> 'em_andamento' or (entregue_em is null and disponivel_em is null))
);
-- UMA missão em andamento por jogador (vale mesmo com dois cliques simultâneos)
create unique index missoes_jogador_uma_ativa on public.missoes_jogador (jogador_id) where status = 'em_andamento';
create index missoes_jogador_recarga_idx on public.missoes_jogador (jogador_id, missao_id, disponivel_em desc);
create index missoes_jogador_fila_idx on public.missoes_jogador (status, entregue_em) where status = 'aguardando';

alter table public.missoes enable row level security;
alter table public.missoes_jogador enable row level security;
create policy "missoes: logados veem as ativas" on public.missoes for select to authenticated using (ativa or public.is_staff());
create policy "missoes: staff escreve" on public.missoes for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "missoes_jogador: ver as minhas ou staff" on public.missoes_jogador for select to authenticated
  using (jogador_id = auth.uid() or public.is_staff());
revoke all on public.missoes, public.missoes_jogador from anon;
revoke insert, update, delete on public.missoes_jogador from authenticated;

-- ---------------------------------------------------------------------
-- Painel do jogador: cada missão com seu estado e o fim da recarga
-- estado: 'disponivel' | 'em_andamento' | 'aguardando' | 'recarga'
-- ---------------------------------------------------------------------
create or replace function public.minhas_missoes()
returns table (id bigint, titulo text, descricao text, tipo public.missao_tipo, rank char(1), recompensa_ryo integer,
               estado text, disponivel_em timestamptz, iniciada_em timestamptz, registro_id bigint)
language sql stable security definer set search_path = public as $$
  select m.id, m.titulo, m.descricao, m.tipo, m.rank, m.recompensa_ryo,
         case when u.status = 'em_andamento' then 'em_andamento'
              when u.status = 'aguardando' and u.disponivel_em > now() then 'aguardando'
              when u.disponivel_em > now() then 'recarga'
              else 'disponivel' end,
         case when u.disponivel_em > now() then u.disponivel_em end,
         u.iniciada_em, u.id
  from public.missoes m
  left join lateral (
    select * from public.missoes_jogador x
    where x.jogador_id = auth.uid() and x.missao_id = m.id
    order by x.iniciada_em desc limit 1) u on true
  where m.ativa and auth.uid() is not null
  order by m.tipo, m.ordem, m.id
$$;

-- ---------------------------------------------------------------------
-- Iniciar
-- ---------------------------------------------------------------------
create or replace function public.iniciar_missao(p_missao bigint)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_m   public.missoes%rowtype;
  v_ate timestamptz;
  v_id  bigint;
begin
  if v_uid is null then raise exception 'nao_autenticado' using detail = 'Entre com o Discord para fazer missões.'; end if;
  perform 1 from public.profiles where id = v_uid for update;  -- serializa as ações do mesmo jogador
  select * into v_m from public.missoes where id = p_missao and ativa;
  if not found then raise exception 'missao_indisponivel' using detail = 'Esta missão não está mais disponível.'; end if;
  if exists (select 1 from public.missoes_jogador where jogador_id = v_uid and status = 'em_andamento') then
    raise exception 'missao_em_andamento' using detail = 'Você já está em uma missão. Entregue ou desista dela antes de começar outra.';
  end if;
  select max(disponivel_em) into v_ate from public.missoes_jogador
   where jogador_id = v_uid and missao_id = p_missao and status in ('aguardando', 'concluida', 'abandonada');
  if v_ate > now() then
    raise exception 'missao_em_recarga' using detail = format('Esta missão volta em %s.', to_char(v_ate at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI'));
  end if;
  begin
    insert into public.missoes_jogador (jogador_id, missao_id) values (v_uid, p_missao) returning id into v_id;
  exception when unique_violation then
    raise exception 'missao_em_andamento' using detail = 'Você já está em uma missão. Entregue ou desista dela antes de começar outra.';
  end;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, 'missao_iniciada', 'missoes_jogador', v_id::text, jsonb_build_object('missao', v_m.titulo));
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Entregar (libera a vaga; recarga começa agora; vai para a fila da staff)
-- ---------------------------------------------------------------------
create or replace function public.entregar_missao(p_relato text default null)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_r   public.missoes_jogador%rowtype;
  v_ate timestamptz;
begin
  if v_uid is null then raise exception 'nao_autenticado' using detail = 'Entre com o Discord.'; end if;
  select * into v_r from public.missoes_jogador where jogador_id = v_uid and status = 'em_andamento' for update;
  if not found then raise exception 'sem_missao' using detail = 'Você não está em nenhuma missão.'; end if;
  v_ate := now() + public.missao_recarga((select tipo from public.missoes where id = v_r.missao_id));
  update public.missoes_jogador
     set status = 'aguardando', entregue_em = now(), disponivel_em = v_ate, relato = left(nullif(btrim(p_relato), ''), 600)
   where id = v_r.id;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id) values (v_uid, 'missao_entregue', 'missoes_jogador', v_r.id::text);
  return v_ate;
end $$;

-- ---------------------------------------------------------------------
-- Desistir (sem recompensa; recarga começa agora)
-- ---------------------------------------------------------------------
create or replace function public.desistir_missao()
returns timestamptz language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_r   public.missoes_jogador%rowtype;
  v_ate timestamptz;
begin
  if v_uid is null then raise exception 'nao_autenticado' using detail = 'Entre com o Discord.'; end if;
  select * into v_r from public.missoes_jogador where jogador_id = v_uid and status = 'em_andamento' for update;
  if not found then raise exception 'sem_missao' using detail = 'Você não está em nenhuma missão.'; end if;
  v_ate := now() + public.missao_recarga((select tipo from public.missoes where id = v_r.missao_id));
  update public.missoes_jogador set status = 'abandonada', disponivel_em = v_ate where id = v_r.id;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id) values (v_uid, 'missao_abandonada', 'missoes_jogador', v_r.id::text);
  return v_ate;
end $$;

-- ---------------------------------------------------------------------
-- STAFF: avaliar a entrega
-- ---------------------------------------------------------------------
create or replace function public.avaliar_missao(p_registro bigint, p_aprovar boolean, p_motivo text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_r   public.missoes_jogador%rowtype;
  v_m   public.missoes%rowtype;
  v_saldo bigint;
begin
  if not public.is_staff() then raise exception 'sem_permissao' using detail = 'Só a staff avalia missões.'; end if;
  select * into v_r from public.missoes_jogador where id = p_registro for update;
  if not found or v_r.status <> 'aguardando' then
    raise exception 'nao_aguardando' using detail = 'Esta entrega já foi avaliada ou não existe.';
  end if;
  if v_r.jogador_id = v_uid and not public.is_dono() then
    raise exception 'sem_permissao' using detail = 'Peça a outro membro da staff para avaliar a sua missão.';
  end if;
  select * into v_m from public.missoes where id = v_r.missao_id;

  if p_aprovar then
    update public.missoes_jogador set status = 'concluida', avaliada_em = now(), avaliada_por = v_uid where id = v_r.id;
    if v_m.recompensa_ryo > 0 then
      update public.profiles set ryo = ryo + v_m.recompensa_ryo where id = v_r.jogador_id returning ryo into v_saldo;
      insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, autor_id)
      values (v_r.jogador_id, v_m.recompensa_ryo, v_saldo, 'missao', left('Missão: ' || v_m.titulo, 200), v_uid);
    end if;
    execute format('update public.ninja_fichas set %I = %I + 1 where jogador_id = $1',
                   'missoes_' || lower(v_m.rank), 'missoes_' || lower(v_m.rank)) using v_r.jogador_id;
  else
    if char_length(btrim(coalesce(p_motivo, ''))) < 3 then
      raise exception 'motivo_obrigatorio' using detail = 'Diga ao jogador por que a entrega foi rejeitada.';
    end if;
    update public.missoes_jogador
       set status = 'rejeitada', avaliada_em = now(), avaliada_por = v_uid, motivo = left(btrim(p_motivo), 200), disponivel_em = now()
     where id = v_r.id;
  end if;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, case when p_aprovar then 'missao_aprovada' else 'missao_rejeitada' end, 'missoes_jogador', v_r.id::text,
          jsonb_build_object('missao', v_m.titulo, 'recompensa', case when p_aprovar then v_m.recompensa_ryo else 0 end, 'motivo', p_motivo));
end $$;

revoke execute on function public.minhas_missoes(), public.iniciar_missao(bigint), public.entregar_missao(text),
  public.desistir_missao(), public.avaliar_missao(bigint, boolean, text) from public, anon;
grant execute on function public.minhas_missoes(), public.iniciar_missao(bigint), public.entregar_missao(text),
  public.desistir_missao(), public.avaliar_missao(bigint, boolean, text) to authenticated;
grant execute on function public.missao_recarga(public.missao_tipo) to authenticated;

-- ---------- Exemplos (pode editar pelo painel da staff) ----------
insert into public.missoes (titulo, descricao, tipo, rank, recompensa_ryo, ordem) values
  ('Patrulha do portão leste', 'Faça uma ronda de uma cena no portão leste e relate qualquer movimentação estranha.', 'diaria', 'D', 300, 0),
  ('Entrega de pergaminhos', 'Leve três pergaminhos lacrados até o posto da vila vizinha sem abrir nenhum.', 'diaria', 'C', 500, 1),
  ('Escolta do mercador', 'Proteja a caravana do mercador Tanaka até a ponte do rio durante uma cena completa.', 'intermediaria', 'B', 1500, 0),
  ('Ninjas renegados na floresta', 'Encontre e capture o grupo de renegados avistado na Floresta Cinzenta.', 'intermediaria', 'A', 3000, 1),
  ('Assalto à fortaleza da névoa', 'Infiltre-se na fortaleza, recupere o selo roubado e saia sem alarmes.', 'avancada', 'S', 8000, 0);
