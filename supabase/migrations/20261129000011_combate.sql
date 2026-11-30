-- =====================================================================
-- Loja SW3 — 0011: combate ao vivo conduzido pela staff
-- Regras:
--   * A staff abre UM combate por missão por vez (Boss + recompensa em S Ryō por participante).
--   * Enquanto as inscrições estão abertas, o jogador aperta "Participar" (uma vez só).
--     Ele entra com HP, Chakra e Escudo cheios. Os máximos vêm do bot Iro (tabela player_status,
--     ligada por profiles.discord_id = player_status.user_id): hp_maximo, chakra_maximo e defesa.
--     O site só LÊ o status do bot; nada aqui grava em player_status.
--     [A CONFIRMAR] Escudo = player_status.defesa (ver PROMPTS/Iro_contexto_site_loja_e_status.md).
--   * Só a staff lê e altera o combate. Toda escrita passa pelas RPCs abaixo e vai para audit_log.
--   * Dano em HP consome o Escudo primeiro; os valores ficam sempre entre 0 e o máximo.
--   * Desfazer reverte o último lote inteiro, e recusa se algum alvo mudou depois dele.
--   * Encerrar paga os participantes marcados (inclusive quem caiu), uma única vez.
--   * Não mexe no fluxo de missão individual (relato, aprovação, recarga).
-- =====================================================================
alter type public.transacao_tipo add value if not exists 'combate';

-- ---------- Leitura do status do bot Iro (texto → inteiro) ----------
-- O bot guarda números como texto ("900", "1.10", "-0", "nenhum"). Não numérico vira null.
create or replace function public.iro_num(p text)
returns integer language sql immutable set search_path = '' as $$
  select case when btrim(coalesce(p, '')) ~ '^-?[0-9]+([.,][0-9]+)?$'
              then greatest(0, least(99999999, round(replace(btrim(p), ',', '.')::numeric)))::integer end
$$;
revoke execute on function public.iro_num(text) from public, anon;

-- Máximos de combate do jogador lidos do bot. Vazio se o jogador não tem linha em player_status.
create or replace function public.iro_maximos(p_jogador uuid)
returns table (hp_max integer, chakra_max integer, escudo_max integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if to_regclass('public.player_status') is null then return; end if;
  return query execute
    'select public.iro_num(ps.hp_maximo), public.iro_num(ps.chakra_maximo), public.iro_num(ps.defesa)
       from public.profiles pf join public.player_status ps on ps.user_id = pf.discord_id
      where pf.id = $1'
    using p_jogador;
end $$;
revoke execute on function public.iro_maximos(uuid) from public, anon, authenticated;

-- Staff vê, no painel do jogador, os máximos que o combate vai usar.
create or replace function public.staff_status_bot(p_jogador uuid)
returns table (hp_max integer, chakra_max integer, escudo_max integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'sem_permissao' using detail = 'Área restrita à staff.'; end if;
  return query select * from public.iro_maximos(p_jogador);
end $$;
revoke execute on function public.staff_status_bot(uuid) from public, anon;
grant execute on function public.staff_status_bot(uuid) to authenticated;

-- ---------- Tabelas ----------
create type public.combate_status as enum ('inscricoes', 'em_andamento', 'encerrado');

create table public.combates (
  id               bigint generated always as identity primary key,
  missao_id        bigint not null references public.missoes (id) on delete restrict,
  status           public.combate_status not null default 'inscricoes',
  boss_nome        text not null check (char_length(btrim(boss_nome)) between 2 and 60),
  boss_imagem_url  text check (boss_imagem_url is null or (boss_imagem_url ~ '^https://' and char_length(boss_imagem_url) <= 500)),
  boss_hp_max      integer not null check (boss_hp_max between 1 and 9999999),
  boss_hp          integer not null,
  recompensa_ryo   integer not null default 0 check (recompensa_ryo between 0 and 1000000),
  aberto_por       uuid references public.profiles (id) on delete set null,
  aberto_em        timestamptz not null default now(),
  encerrado_por    uuid references public.profiles (id) on delete set null,
  encerrado_em     timestamptz,
  resumo           jsonb,
  updated_at       timestamptz not null default now(),
  check (boss_hp between 0 and boss_hp_max)
);
-- um combate não encerrado por missão (vale com dois cliques simultâneos)
create unique index combates_um_ativo_por_missao on public.combates (missao_id) where status <> 'encerrado';
create index combates_status_idx on public.combates (status, aberto_em desc);
create index combates_aberto_por_idx on public.combates (aberto_por);
create index combates_encerrado_por_idx on public.combates (encerrado_por);
create trigger combates_updated before update on public.combates for each row execute function public.set_updated_at();

create table public.combate_participantes (
  combate_id       bigint not null references public.combates (id) on delete cascade,
  jogador_id       uuid not null references public.profiles (id) on delete cascade,
  hp               integer not null,
  hp_max           integer not null check (hp_max >= 1),
  chakra           integer not null,
  chakra_max       integer not null check (chakra_max >= 0),
  escudo           integer not null,
  escudo_max       integer not null check (escudo_max >= 0),
  inscrito_em      timestamptz not null default now(),
  recompensa_paga  integer,
  updated_at       timestamptz not null default now(),
  primary key (combate_id, jogador_id),
  check (hp between 0 and hp_max),
  check (chakra between 0 and chakra_max),
  check (escudo between 0 and escudo_max)
);
create index combate_participantes_jogador_idx on public.combate_participantes (jogador_id);
create trigger combate_participantes_updated before update on public.combate_participantes for each row execute function public.set_updated_at();

create table public.combate_eventos (
  id            bigint generated always as identity primary key,
  combate_id    bigint not null references public.combates (id) on delete cascade,
  lote          uuid not null default gen_random_uuid(),
  autor_id      uuid references public.profiles (id) on delete set null,
  alvo_jogador  uuid references public.profiles (id) on delete set null,   -- null = Boss ou evento do combate
  acao          text not null check (acao in ('abertura','entrada','inscricoes_fechadas','dano','cura','chakra','escudo','desfazer','encerramento','pagamento')),
  recurso       text check (recurso in ('hp','chakra','escudo')),
  delta         integer,
  antes         jsonb,
  depois        jsonb,
  desfeito_em   timestamptz,
  desfeito_por  uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index combate_eventos_combate_idx on public.combate_eventos (combate_id, id desc);
create index combate_eventos_lote_idx on public.combate_eventos (combate_id, lote);
create index combate_eventos_autor_idx on public.combate_eventos (autor_id);
create index combate_eventos_alvo_idx on public.combate_eventos (alvo_jogador);
create index combate_eventos_desfeito_por_idx on public.combate_eventos (desfeito_por);

-- ---------- RLS: só a staff lê; ninguém escreve direto ----------
alter table public.combates enable row level security;
alter table public.combate_participantes enable row level security;
alter table public.combate_eventos enable row level security;
create policy "combates: staff lê" on public.combates for select to authenticated using ((select public.is_staff()));
create policy "combate_participantes: staff lê" on public.combate_participantes for select to authenticated using ((select public.is_staff()));
create policy "combate_eventos: staff lê" on public.combate_eventos for select to authenticated using ((select public.is_staff()));
revoke all on public.combates, public.combate_participantes, public.combate_eventos from anon;
revoke insert, update, delete, truncate on public.combates, public.combate_participantes, public.combate_eventos from authenticated;

-- Realtime (postgres_changes respeita a RLS: só a staff recebe)
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.combates, public.combate_participantes, public.combate_eventos;
  end if;
end $$;

-- ---------- helpers internos ----------
create or replace function public.combate_estado_jogador(p public.combate_participantes)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('hp', p.hp, 'chakra', p.chakra, 'escudo', p.escudo)
$$;
revoke execute on function public.combate_estado_jogador(public.combate_participantes) from public, anon, authenticated;

create or replace function public.combate_travar(p_combate bigint)
returns public.combates language plpgsql security definer set search_path = public as $$
declare v_c public.combates%rowtype;
begin
  if not public.is_staff() then raise exception 'sem_permissao' using detail = 'Só a staff conduz combates.'; end if;
  select * into v_c from public.combates where id = p_combate for update;
  if not found then raise exception 'combate_nao_encontrado' using detail = 'Combate não encontrado.'; end if;
  if v_c.status = 'encerrado' then raise exception 'combate_encerrado' using detail = 'Este combate já foi encerrado.'; end if;
  return v_c;
end $$;
revoke execute on function public.combate_travar(bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- STAFF: abrir
-- ---------------------------------------------------------------------
create or replace function public.combate_abrir(p_missao bigint, p_boss_nome text, p_boss_imagem text,
                                                p_boss_hp_max integer, p_recompensa integer)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_nome text := btrim(coalesce(p_boss_nome, ''));
  v_img  text := nullif(btrim(coalesce(p_boss_imagem, '')), '');
  v_tit  text;
  v_id   bigint;
begin
  if not public.is_staff() then raise exception 'sem_permissao' using detail = 'Só a staff abre combates.'; end if;
  select titulo into v_tit from public.missoes where id = p_missao;
  if not found then raise exception 'missao_indisponivel' using detail = 'Missão não encontrada.'; end if;
  if char_length(v_nome) not between 2 and 60 then raise exception 'nome_invalido' using detail = 'O nome do Boss precisa ter de 2 a 60 caracteres.'; end if;
  if v_img is not null and (v_img !~ '^https://' or char_length(v_img) > 500) then
    raise exception 'imagem_invalida' using detail = 'Use um link de imagem que comece com https://.';
  end if;
  if p_boss_hp_max is null or p_boss_hp_max not between 1 and 9999999 then
    raise exception 'valor_invalido' using detail = 'O HP do Boss precisa ficar entre 1 e 9.999.999.';
  end if;
  if p_recompensa is null or p_recompensa not between 0 and 1000000 then
    raise exception 'valor_invalido' using detail = 'A recompensa precisa ficar entre 0 e 1.000.000 S Ryō.';
  end if;
  if exists (select 1 from public.combates where missao_id = p_missao and status <> 'encerrado') then
    raise exception 'combate_ja_aberto' using detail = 'Esta missão já tem um combate aberto.';
  end if;
  begin
    insert into public.combates (missao_id, boss_nome, boss_imagem_url, boss_hp_max, boss_hp, recompensa_ryo, aberto_por)
    values (p_missao, v_nome, v_img, p_boss_hp_max, p_boss_hp_max, p_recompensa, v_uid) returning id into v_id;
  exception when unique_violation then
    raise exception 'combate_ja_aberto' using detail = 'Esta missão já tem um combate aberto.';
  end;
  insert into public.combate_eventos (combate_id, autor_id, acao, depois)
  values (v_id, v_uid, 'abertura', jsonb_build_object('boss', v_nome, 'boss_hp', p_boss_hp_max, 'recompensa', p_recompensa));
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, 'combate_aberto', 'combates', v_id::text,
          jsonb_build_object('missao', v_tit, 'boss', v_nome, 'boss_hp_max', p_boss_hp_max, 'recompensa', p_recompensa));
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- STAFF: fechar inscrições (a luta começa)
-- ---------------------------------------------------------------------
create or replace function public.combate_fechar_inscricoes(p_combate bigint)
returns void language plpgsql security definer set search_path = public as $$
declare v_c public.combates%rowtype;
begin
  v_c := public.combate_travar(p_combate);
  if v_c.status <> 'inscricoes' then raise exception 'status_invalido' using detail = 'As inscrições já estão fechadas.'; end if;
  update public.combates set status = 'em_andamento' where id = p_combate;
  insert into public.combate_eventos (combate_id, autor_id, acao) values (p_combate, auth.uid(), 'inscricoes_fechadas');
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'combate_inscricoes_fechadas', 'combates', p_combate::text,
          jsonb_build_object('status', 'inscricoes'), jsonb_build_object('status', 'em_andamento'));
end $$;

-- ---------------------------------------------------------------------
-- JOGADOR: participar (uma vez; true = entrou agora, false = já estava)
-- ---------------------------------------------------------------------
create or replace function public.combate_participar(p_combate bigint)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_c   public.combates%rowtype;
  v_hp  integer;
  v_ch  integer;
  v_es  integer;
  v_ok  boolean;
begin
  if v_uid is null then raise exception 'nao_autenticado' using detail = 'Entre com o Discord para participar.'; end if;
  select * into v_c from public.combates where id = p_combate for share;
  if not found then raise exception 'combate_nao_encontrado' using detail = 'Combate não encontrado.'; end if;
  if exists (select 1 from public.combate_participantes where combate_id = p_combate and jogador_id = v_uid) then
    return false;
  end if;
  if v_c.status <> 'inscricoes' then raise exception 'inscricoes_fechadas' using detail = 'As inscrições deste combate já fecharam.'; end if;
  select m.hp_max, m.chakra_max, m.escudo_max into v_hp, v_ch, v_es from public.iro_maximos(v_uid) m;
  if not found then
    raise exception 'sem_status' using detail = 'Seu status ainda não existe no bot. Use !rs no Discord e tente de novo.';
  end if;
  if coalesce(v_hp, 0) < 1 or v_ch is null then
    raise exception 'status_invalido' using detail = 'Seu HP ou Chakra máximo no bot está inválido. Use !rs no Discord e tente de novo.';
  end if;
  v_es := coalesce(v_es, 0);
  insert into public.combate_participantes (combate_id, jogador_id, hp, hp_max, chakra, chakra_max, escudo, escudo_max)
  values (p_combate, v_uid, v_hp, v_hp, v_ch, v_ch, v_es, v_es)
  on conflict do nothing;
  v_ok := found;
  if v_ok then
    insert into public.combate_eventos (combate_id, autor_id, alvo_jogador, acao, depois)
    values (p_combate, v_uid, v_uid, 'entrada', jsonb_build_object('hp', v_hp, 'chakra', v_ch, 'escudo', v_es));
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
    values (v_uid, 'combate_participou', 'combates', p_combate::text, jsonb_build_object('boss', v_c.boss_nome));
  end if;
  return v_ok;
end $$;

-- O jogador só descobre se há combate aberto na missão e se já está inscrito.
create or replace function public.combates_abertos_para_mim()
returns table (combate_id bigint, missao_id bigint, status text, ja_inscrito boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.missao_id, c.status::text,
         exists (select 1 from public.combate_participantes p where p.combate_id = c.id and p.jogador_id = auth.uid())
  from public.combates c
  where auth.uid() is not null
    and c.status <> 'encerrado'
    and (c.status = 'inscricoes'
         or exists (select 1 from public.combate_participantes p where p.combate_id = c.id and p.jogador_id = auth.uid()))
$$;

-- ---------------------------------------------------------------------
-- STAFF: aplicar dano/cura/chakra/escudo em lote (retorna o id do lote)
--   p_recurso 'hp': delta < 0 = dano (Escudo primeiro), delta > 0 = cura
--   p_boss = true inclui o Boss (só 'hp')
-- ---------------------------------------------------------------------
create or replace function public.combate_aplicar(p_combate bigint, p_alvos uuid[], p_boss boolean,
                                                  p_recurso text, p_delta integer)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_c      public.combates%rowtype;
  v_lote   uuid := gen_random_uuid();
  v_alvos  uuid[] := coalesce((select array_agg(distinct a) from unnest(p_alvos) a where a is not null), '{}');
  v_acao   text;
  v_p      public.combate_participantes%rowtype;
  v_n      public.combate_participantes%rowtype;
  v_abs    integer;
  v_qtd    integer := 0;
  v_hp     integer;
begin
  if not public.is_staff() then raise exception 'sem_permissao' using detail = 'Só a staff conduz combates.'; end if;
  if p_recurso is null or p_recurso not in ('hp', 'chakra', 'escudo') then
    raise exception 'recurso_invalido' using detail = 'Escolha HP, Chakra ou Escudo.';
  end if;
  if p_delta is null or p_delta = 0 or abs(p_delta) > 9999999 then
    raise exception 'valor_invalido' using detail = 'Use um valor diferente de zero.';
  end if;
  if coalesce(p_boss, false) and p_recurso <> 'hp' then
    raise exception 'recurso_invalido' using detail = 'O Boss só tem HP.';
  end if;
  if not coalesce(p_boss, false) and cardinality(v_alvos) = 0 then
    raise exception 'sem_alvo' using detail = 'Selecione pelo menos um alvo.';
  end if;
  v_c := public.combate_travar(p_combate);
  v_acao := case p_recurso when 'hp' then case when p_delta < 0 then 'dano' else 'cura' end else p_recurso end;

  if cardinality(v_alvos) > 0 and
     (select count(*) from public.combate_participantes where combate_id = p_combate and jogador_id = any (v_alvos)) <> cardinality(v_alvos) then
    raise exception 'alvo_invalido' using detail = 'Um dos alvos não está neste combate.';
  end if;

  -- ordem fixa de travas (jogador_id) para evitar deadlock entre dois membros da staff
  for v_p in select * from public.combate_participantes
              where combate_id = p_combate and jogador_id = any (v_alvos) order by jogador_id for update loop
    v_n := v_p;
    if p_recurso = 'hp' and p_delta < 0 then
      v_abs := least(v_p.escudo, -p_delta);
      v_n.escudo := v_p.escudo - v_abs;
      v_n.hp := greatest(0, v_p.hp - (-p_delta - v_abs));
    elsif p_recurso = 'hp' then
      v_n.hp := least(v_p.hp_max, v_p.hp + p_delta);
    elsif p_recurso = 'chakra' then
      v_n.chakra := least(v_p.chakra_max, greatest(0, v_p.chakra + p_delta));
    else
      v_n.escudo := least(v_p.escudo_max, greatest(0, v_p.escudo + p_delta));
    end if;
    continue when v_n.hp = v_p.hp and v_n.chakra = v_p.chakra and v_n.escudo = v_p.escudo;
    update public.combate_participantes set hp = v_n.hp, chakra = v_n.chakra, escudo = v_n.escudo
     where combate_id = p_combate and jogador_id = v_p.jogador_id;
    insert into public.combate_eventos (combate_id, lote, autor_id, alvo_jogador, acao, recurso, delta, antes, depois)
    values (p_combate, v_lote, v_uid, v_p.jogador_id, v_acao, p_recurso, p_delta,
            public.combate_estado_jogador(v_p), public.combate_estado_jogador(v_n));
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
    values (v_uid, 'combate_alteracao', 'combate_participantes', p_combate::text,
            public.combate_estado_jogador(v_p) || jsonb_build_object('jogador', v_p.jogador_id),
            public.combate_estado_jogador(v_n) || jsonb_build_object('jogador', v_p.jogador_id, 'acao', v_acao, 'delta', p_delta));
    v_qtd := v_qtd + 1;
  end loop;

  if coalesce(p_boss, false) then
    v_hp := least(v_c.boss_hp_max, greatest(0, v_c.boss_hp + p_delta));
    if v_hp <> v_c.boss_hp then
      update public.combates set boss_hp = v_hp where id = p_combate;
      insert into public.combate_eventos (combate_id, lote, autor_id, acao, recurso, delta, antes, depois)
      values (p_combate, v_lote, v_uid, v_acao, 'hp', p_delta, jsonb_build_object('hp', v_c.boss_hp), jsonb_build_object('hp', v_hp));
      insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
      values (v_uid, 'combate_alteracao', 'combates', p_combate::text,
              jsonb_build_object('boss', v_c.boss_nome, 'hp', v_c.boss_hp),
              jsonb_build_object('boss', v_c.boss_nome, 'hp', v_hp, 'acao', v_acao, 'delta', p_delta));
    end if;
  end if;
  return v_lote;
end $$;

-- ---------------------------------------------------------------------
-- STAFF: desfazer o último lote (recusa se alguém mudou um alvo depois)
-- ---------------------------------------------------------------------
create or replace function public.combate_desfazer(p_combate bigint)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_c    public.combates%rowtype;
  v_lote uuid;
  v_novo uuid := gen_random_uuid();
  v_e    public.combate_eventos%rowtype;
  v_p    public.combate_participantes%rowtype;
begin
  v_c := public.combate_travar(p_combate);
  select lote into v_lote from public.combate_eventos
   where combate_id = p_combate and acao in ('dano', 'cura', 'chakra', 'escudo') and desfeito_em is null
   order by id desc limit 1;
  if v_lote is null then raise exception 'nada_para_desfazer' using detail = 'Não há alteração para desfazer.'; end if;

  -- trava os alvos do lote (mesma ordem do aplicar) e confere se ninguém mudou depois
  perform 1 from public.combate_participantes
   where combate_id = p_combate
     and jogador_id in (select alvo_jogador from public.combate_eventos where combate_id = p_combate and lote = v_lote)
   order by jogador_id for update;
  for v_e in select * from public.combate_eventos where combate_id = p_combate and lote = v_lote order by id loop
    if v_e.alvo_jogador is null then
      if jsonb_build_object('hp', v_c.boss_hp) <> v_e.depois then
        raise exception 'desfazer_conflito' using detail = 'O HP do Boss mudou depois dessa ação. Ajuste manualmente.';
      end if;
    else
      select * into v_p from public.combate_participantes where combate_id = p_combate and jogador_id = v_e.alvo_jogador;
      if not found or public.combate_estado_jogador(v_p) <> v_e.depois then
        raise exception 'desfazer_conflito' using detail = 'Um dos alvos mudou depois dessa ação. Ajuste manualmente.';
      end if;
    end if;
  end loop;

  for v_e in select * from public.combate_eventos where combate_id = p_combate and lote = v_lote order by id loop
    if v_e.alvo_jogador is null then
      update public.combates set boss_hp = (v_e.antes ->> 'hp')::int where id = p_combate;
    else
      update public.combate_participantes
         set hp = (v_e.antes ->> 'hp')::int, chakra = (v_e.antes ->> 'chakra')::int, escudo = (v_e.antes ->> 'escudo')::int
       where combate_id = p_combate and jogador_id = v_e.alvo_jogador;
    end if;
    insert into public.combate_eventos (combate_id, lote, autor_id, alvo_jogador, acao, recurso, antes, depois)
    values (p_combate, v_novo, v_uid, v_e.alvo_jogador, 'desfazer', v_e.recurso, v_e.depois, v_e.antes);
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
    values (v_uid, 'combate_desfeito', case when v_e.alvo_jogador is null then 'combates' else 'combate_participantes' end,
            p_combate::text, v_e.depois || jsonb_build_object('jogador', v_e.alvo_jogador),
            v_e.antes || jsonb_build_object('jogador', v_e.alvo_jogador));
  end loop;
  update public.combate_eventos set desfeito_em = now(), desfeito_por = v_uid where combate_id = p_combate and lote = v_lote;
  return v_lote;
end $$;

-- ---------------------------------------------------------------------
-- STAFF: encerrar e pagar os marcados (uma vez só). Retorna o resumo.
-- ---------------------------------------------------------------------
create or replace function public.combate_encerrar(p_combate bigint, p_pagar uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_c      public.combates%rowtype;
  v_pagar  uuid[] := coalesce((select array_agg(distinct a) from unnest(p_pagar) a where a is not null), '{}');
  v_tit    text;
  v_p      record;
  v_saldo  bigint;
  v_pagos  integer := 0;
  v_resumo jsonb;
begin
  v_c := public.combate_travar(p_combate);
  if cardinality(v_pagar) > 0 and
     (select count(*) from public.combate_participantes where combate_id = p_combate and jogador_id = any (v_pagar)) <> cardinality(v_pagar) then
    raise exception 'alvo_invalido' using detail = 'Só participantes deste combate podem receber a recompensa.';
  end if;
  if v_uid = any (v_pagar) and v_c.recompensa_ryo > 0 and not public.is_dono() then
    raise exception 'sem_permissao' using detail = 'Peça a outro membro da staff para encerrar e pagar você.';
  end if;
  select titulo into v_tit from public.missoes where id = v_c.missao_id;

  for v_p in select cp.jogador_id from public.combate_participantes cp
              where cp.combate_id = p_combate and cp.jogador_id = any (v_pagar) order by cp.jogador_id loop
    if v_c.recompensa_ryo > 0 then
      update public.profiles set ryo = ryo + v_c.recompensa_ryo where id = v_p.jogador_id returning ryo into v_saldo;
      insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, autor_id)
      values (v_p.jogador_id, v_c.recompensa_ryo, v_saldo, 'combate', left('Combate: ' || coalesce(v_tit, v_c.boss_nome), 200), v_uid);
      insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
      values (v_uid, 'combate_pagamento', 'profiles', v_p.jogador_id::text,
              jsonb_build_object('ryo', v_saldo - v_c.recompensa_ryo), jsonb_build_object('ryo', v_saldo, 'combate', p_combate));
      insert into public.combate_eventos (combate_id, autor_id, alvo_jogador, acao, delta)
      values (p_combate, v_uid, v_p.jogador_id, 'pagamento', v_c.recompensa_ryo);
    end if;
    update public.combate_participantes set recompensa_paga = v_c.recompensa_ryo
     where combate_id = p_combate and jogador_id = v_p.jogador_id;
    v_pagos := v_pagos + 1;
  end loop;

  select jsonb_build_object(
           'boss', v_c.boss_nome, 'boss_hp', v_c.boss_hp, 'boss_hp_max', v_c.boss_hp_max,
           'recompensa', v_c.recompensa_ryo, 'pagos', v_pagos, 'total_pago', v_pagos * v_c.recompensa_ryo,
           'participantes', coalesce(jsonb_agg(jsonb_build_object(
               'jogador_id', cp.jogador_id, 'nome', pf.nome_ninja, 'hp', cp.hp, 'hp_max', cp.hp_max,
               'caiu', cp.hp = 0, 'pago', cp.recompensa_paga) order by pf.nome_ninja), '[]'::jsonb))
    into v_resumo
    from public.combate_participantes cp join public.profiles pf on pf.id = cp.jogador_id
   where cp.combate_id = p_combate;

  update public.combates set status = 'encerrado', encerrado_por = v_uid, encerrado_em = now(), resumo = v_resumo
   where id = p_combate;
  insert into public.combate_eventos (combate_id, autor_id, acao, depois) values (p_combate, v_uid, 'encerramento', v_resumo);
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, 'combate_encerrado', 'combates', p_combate::text, jsonb_build_object('status', v_c.status), v_resumo);
  return v_resumo;
end $$;

revoke execute on function public.combate_abrir(bigint, text, text, integer, integer), public.combate_fechar_inscricoes(bigint),
  public.combate_participar(bigint), public.combates_abertos_para_mim(),
  public.combate_aplicar(bigint, uuid[], boolean, text, integer), public.combate_desfazer(bigint),
  public.combate_encerrar(bigint, uuid[]) from public, anon;
grant execute on function public.combate_abrir(bigint, text, text, integer, integer), public.combate_fechar_inscricoes(bigint),
  public.combate_participar(bigint), public.combates_abertos_para_mim(),
  public.combate_aplicar(bigint, uuid[], boolean, text, integer), public.combate_desfazer(bigint),
  public.combate_encerrar(bigint, uuid[]) to authenticated;
