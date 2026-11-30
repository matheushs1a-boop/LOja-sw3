-- =====================================================================
-- Loja SW3 — 0013: pacote SW3 completo (Staff + Combate + Visão Jogador)
-- Estende 0011_combate.sql e 0012_ponte_iro.sql sem quebrar compatibilidade:
--   * combates: boss_titulo, rodada, vez_atual, pos_visual, ordem text[], pular_caidos
--   * combate_passivas: passivas do Boss (oculta boolean) com RLS estrito
--   * combate_participantes: efeitos text[] (tags de estado)
--   * combate_eventos: publico boolean, texto, tipo_icone + novas ações
--   * combate_snapshots: histórico completo no banco para Desfazer entre staffs
--   * combate_sinais: canal mínimo para Supabase Realtime do jogador (sem vazar dados sensíveis)
--   * combate_passivas_publicas + combate_visao_jogador(): view/RPC que NUNCA envia
--     nome ou descrição de passivas ocultas ao navegador do jogador e só traz log publico=true
--   * ninja_fichas: hp_max, chakra_max, escudo_max (padrão 100/100/0) editáveis só pela staff
--   * staff_anotacoes_jogador: anotações internas da staff (RLS estrito à staff)
--   * storage bucket 'boss-midia' para imagem do Boss (só staff envia)
--   * avaliar_missao com ajuste opcional de recompensa + staff_entregar_todas_notas
--     + staff_atualizar_item_rapido
-- =====================================================================

-- ---------- 1. Ficha base de combate e anotações internas da staff ----------
alter table public.ninja_fichas
  add column if not exists hp_max integer not null default 100 check (hp_max between 1 and 9999999),
  add column if not exists chakra_max integer not null default 100 check (chakra_max between 0 and 9999999),
  add column if not exists escudo_max integer not null default 0 check (escudo_max between 0 and 9999999);

create table if not exists public.staff_anotacoes_jogador (
  jogador_id     uuid primary key references public.profiles (id) on delete cascade,
  texto          text not null default '' check (char_length(texto) <= 2000),
  atualizado_por uuid references public.profiles (id) on delete set null,
  updated_at     timestamptz not null default now()
);
create trigger staff_anotacoes_jogador_updated before update on public.staff_anotacoes_jogador
  for each row execute function public.set_updated_at();

alter table public.staff_anotacoes_jogador enable row level security;
drop policy if exists "staff_anotacoes: staff lê" on public.staff_anotacoes_jogador;
create policy "staff_anotacoes: staff lê" on public.staff_anotacoes_jogador
  for select to authenticated using ((select public.is_staff()));
drop policy if exists "staff_anotacoes: staff escreve" on public.staff_anotacoes_jogador;
create policy "staff_anotacoes: staff escreve" on public.staff_anotacoes_jogador
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
revoke all on public.staff_anotacoes_jogador from anon;

create or replace function public.staff_salvar_ficha_combate(
  p_jogador uuid, p_hp_max integer, p_chakra_max integer, p_escudo_max integer
)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_old record;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff edita a ficha base de combate.';
  end if;
  if p_hp_max is null or p_hp_max not between 1 and 9999999
     or p_chakra_max is null or p_chakra_max not between 0 and 9999999
     or p_escudo_max is null or p_escudo_max not between 0 and 9999999 then
    raise exception 'valor_invalido' using detail = 'HP máximo mínimo 1; Chakra e Escudo mínimo 0.';
  end if;
  insert into public.ninja_fichas (jogador_id) values (p_jogador) on conflict do nothing;
  select hp_max, chakra_max, escudo_max into v_old from public.ninja_fichas where jogador_id = p_jogador for update;
  update public.ninja_fichas
     set hp_max = p_hp_max, chakra_max = p_chakra_max, escudo_max = p_escudo_max, atualizado_por = v_uid
   where jogador_id = p_jogador;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (
    v_uid, 'ficha_combate_editada', 'ninja_fichas', p_jogador::text,
    jsonb_build_object('hp_max', v_old.hp_max, 'chakra_max', v_old.chakra_max, 'escudo_max', v_old.escudo_max),
    jsonb_build_object('hp_max', p_hp_max, 'chakra_max', p_chakra_max, 'escudo_max', p_escudo_max)
  );
end $$;

create or replace function public.staff_salvar_anotacao_jogador(p_jogador uuid, p_texto text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_txt text := left(coalesce(p_texto, ''), 2000);
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff acessa anotações internas.';
  end if;
  insert into public.staff_anotacoes_jogador (jogador_id, texto, atualizado_por)
  values (p_jogador, v_txt, v_uid)
  on conflict (jogador_id) do update set texto = excluded.texto, atualizado_por = v_uid;
end $$;

-- ---------- 2. Extensão das tabelas de combate ----------
alter table public.combates
  add column if not exists boss_titulo  text not null default '' check (char_length(boss_titulo) <= 80),
  add column if not exists rodada       integer not null default 1 check (rodada >= 1),
  add column if not exists vez_atual    integer not null default 0 check (vez_atual >= 0),
  add column if not exists pos_visual   integer not null default 0,
  add column if not exists ordem        text[] not null default array['boss'],
  add column if not exists pular_caidos boolean not null default true;

alter table public.combate_participantes
  add column if not exists efeitos text[] not null default '{}';

alter table public.combate_eventos
  add column if not exists publico    boolean not null default true,
  add column if not exists texto      text,
  add column if not exists tipo_icone text check (tipo_icone is null or tipo_icone in ('dano','turno','boss','passiva','cura'));

-- Expande a constraint de ação em combate_eventos para aceitar turnos, passivas, boss e edições
do $$
declare v_con text;
begin
  select c.conname into v_con
    from pg_constraint c
   where c.conrelid = 'public.combate_eventos'::regclass
     and c.contype = 'c'
     and pg_get_constraintdef(c.oid) like '%acao%';
  if v_con is not null then
    execute format('alter table public.combate_eventos drop constraint %I', v_con);
  end if;
  alter table public.combate_eventos
    add constraint combate_eventos_acao_check
    check (acao in (
      'abertura','entrada','saida','inscricoes_fechadas','dano','cura','chakra','escudo',
      'turno','ordem','boss_editado','boss_marco','passiva','participante_editado',
      'desfazer','encerramento','pagamento'
    ));
end $$;

create table if not exists public.combate_passivas (
  id         bigint generated always as identity primary key,
  combate_id bigint not null references public.combates (id) on delete cascade,
  nome       text not null check (char_length(btrim(nome)) between 1 and 80),
  descricao  text not null default '' check (char_length(descricao) <= 600),
  oculta     boolean not null default true,
  ordem      integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists combate_passivas_combate_idx on public.combate_passivas (combate_id, ordem, id);
drop trigger if exists combate_passivas_updated on public.combate_passivas;
create trigger combate_passivas_updated before update on public.combate_passivas
  for each row execute function public.set_updated_at();

alter table public.combate_passivas enable row level security;
drop policy if exists "combate_passivas: staff lê" on public.combate_passivas;
create policy "combate_passivas: staff lê" on public.combate_passivas
  for select to authenticated using ((select public.is_staff()));
revoke all on public.combate_passivas from anon;
revoke insert, update, delete, truncate on public.combate_passivas from authenticated;

-- Histórico completo de snapshots no banco (para Desfazer cobrir valores, ordem, vez, rodada e passivas)
create table if not exists public.combate_snapshots (
  id         bigint generated always as identity primary key,
  combate_id bigint not null references public.combates (id) on delete cascade,
  autor_id   uuid references public.profiles (id) on delete set null,
  snapshot   jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists combate_snapshots_combate_idx on public.combate_snapshots (combate_id, id desc);
alter table public.combate_snapshots enable row level security;
drop policy if exists "combate_snapshots: staff lê" on public.combate_snapshots;
create policy "combate_snapshots: staff lê" on public.combate_snapshots
  for select to authenticated using ((select public.is_staff()));
revoke all on public.combate_snapshots from anon;
revoke insert, update, delete, truncate on public.combate_snapshots from authenticated;

-- Sinal mínimo para Realtime na visão dos jogadores (ZERO dado sensível no payload do Realtime)
create table if not exists public.combate_sinais (
  combate_id bigint primary key references public.combates (id) on delete cascade,
  versao     bigint not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.combate_sinais enable row level security;
drop policy if exists "combate_sinais: participante ou staff lê" on public.combate_sinais;
create policy "combate_sinais: participante ou staff lê" on public.combate_sinais
  for select to authenticated
  using (
    (select public.is_staff())
    or exists (
      select 1 from public.combate_participantes p
       where p.combate_id = combate_sinais.combate_id
         and p.jogador_id = auth.uid()
    )
  );
revoke all on public.combate_sinais from anon;
revoke insert, update, delete, truncate on public.combate_sinais from authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.combate_passivas; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.combate_sinais; exception when duplicate_object then null; end;
  end if;
end $$;

-- ---------- 3. Bucket de imagem do Boss no Supabase Storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('boss-midia', 'boss-midia', true, 4194304, array['image/png','image/jpeg','image/webp','image/gif'])
on conflict (id) do nothing;

drop policy if exists "boss-midia: leitura" on storage.objects;
create policy "boss-midia: leitura" on storage.objects
  for select to anon, authenticated using (bucket_id = 'boss-midia');
drop policy if exists "boss-midia: staff envia" on storage.objects;
create policy "boss-midia: staff envia" on storage.objects
  for insert to authenticated with check (bucket_id = 'boss-midia' and public.is_staff());
drop policy if exists "boss-midia: staff altera" on storage.objects;
create policy "boss-midia: staff altera" on storage.objects
  for update to authenticated using (bucket_id = 'boss-midia' and public.is_staff());
drop policy if exists "boss-midia: staff apaga" on storage.objects;
create policy "boss-midia: staff apaga" on storage.objects
  for delete to authenticated using (bucket_id = 'boss-midia' and public.is_staff());

-- ---------- 4. Helpers internos de sinal e snapshot ----------
create or replace function public.combate_tocar_sinal(p_combate bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.combate_sinais (combate_id, versao, updated_at)
  values (p_combate, 1, now())
  on conflict (combate_id) do update
    set versao = public.combate_sinais.versao + 1,
        updated_at = now();
end $$;
revoke execute on function public.combate_tocar_sinal(bigint) from public, anon, authenticated;

create or replace function public.combate_salvar_snapshot(p_combate bigint)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_snap jsonb;
begin
  select jsonb_build_object(
    'boss_nome', c.boss_nome,
    'boss_titulo', c.boss_titulo,
    'boss_imagem_url', c.boss_imagem_url,
    'boss_hp', c.boss_hp,
    'boss_hp_max', c.boss_hp_max,
    'rodada', c.rodada,
    'vez_atual', c.vez_atual,
    'pos_visual', c.pos_visual,
    'ordem', to_jsonb(c.ordem),
    'pular_caidos', c.pular_caidos,
    'participantes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'jogador_id', p.jogador_id,
        'hp', p.hp, 'hp_max', p.hp_max,
        'chakra', p.chakra, 'chakra_max', p.chakra_max,
        'escudo', p.escudo, 'escudo_max', p.escudo_max,
        'efeitos', to_jsonb(p.efeitos)
      ) order by p.inscrito_em)
      from public.combate_participantes p where p.combate_id = p_combate
    ), '[]'::jsonb),
    'passivas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pv.id,
        'nome', pv.nome,
        'descricao', pv.descricao,
        'oculta', pv.oculta,
        'ordem', pv.ordem
      ) order by pv.ordem, pv.id)
      from public.combate_passivas pv where pv.combate_id = p_combate
    ), '[]'::jsonb)
  ) into v_snap
  from public.combates c where c.id = p_combate;

  if v_snap is not null then
    insert into public.combate_snapshots (combate_id, autor_id, snapshot)
    values (p_combate, auth.uid(), v_snap);
    -- Mantém os últimos 40 snapshots por combate
    delete from public.combate_snapshots
     where combate_id = p_combate
       and id not in (
         select id from public.combate_snapshots
          where combate_id = p_combate order by id desc limit 40
       );
  end if;
end $$;
revoke execute on function public.combate_salvar_snapshot(bigint) from public, anon, authenticated;

-- ---------- 5. View e RPC segura da Visão dos Jogadores ----------
-- View de passivas públicas (filtra nome e descrição no banco para oculta = true)
create or replace view public.combate_passivas_publicas as
  select
    pv.id,
    pv.combate_id,
    case when pv.oculta then null else pv.nome end as nome,
    case when pv.oculta then null else pv.descricao end as descricao,
    pv.oculta,
    pv.ordem
  from public.combate_passivas pv
  where (select public.is_staff())
     or exists (
       select 1 from public.combate_participantes cp
        where cp.combate_id = pv.combate_id
          and cp.jogador_id = auth.uid()
     );
revoke all on public.combate_passivas_publicas from anon;
grant select on public.combate_passivas_publicas to authenticated;

-- RPC principal da visão somente-leitura do jogador (/combate).
-- Se p_combate for null, pega o combate ativo mais recente em que o usuário participa (ou qualquer ativo se for staff).
-- NUNCA inclui nome/descricao de passivas com oculta = true nem eventos com publico = false.
create or replace function public.combate_visao_jogador(p_combate bigint default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_staff boolean := public.is_staff();
  v_cid   bigint;
  v_c     record;
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord para acompanhar o combate.';
  end if;

  if p_combate is not null then
    select c.id into v_cid
      from public.combates c
     where c.id = p_combate
       and (
         v_staff
         or exists (select 1 from public.combate_participantes p where p.combate_id = c.id and p.jogador_id = v_uid)
       );
  else
    select c.id into v_cid
      from public.combates c
     where c.status <> 'encerrado'
       and (
         exists (select 1 from public.combate_participantes p where p.combate_id = c.id and p.jogador_id = v_uid)
         or v_staff
       )
     order by
       case when exists (select 1 from public.combate_participantes p where p.combate_id = c.id and p.jogador_id = v_uid) then 0 else 1 end,
       c.aberto_em desc
     limit 1;
  end if;

  if v_cid is null then
    return null;
  end if;

  select c.*, m.titulo as missao_titulo into v_c
    from public.combates c
    join public.missoes m on m.id = c.missao_id
   where c.id = v_cid;

  return jsonb_build_object(
    'id', v_c.id,
    'missao_id', v_c.missao_id,
    'missao_titulo', v_c.missao_titulo,
    'status', v_c.status,
    'rodada', v_c.rodada,
    'vez_atual', v_c.vez_atual,
    'pos_visual', v_c.pos_visual,
    'ordem', to_jsonb(v_c.ordem),
    'pular_caidos', v_c.pular_caidos,
    'boss', jsonb_build_object(
      'nome', v_c.boss_nome,
      'titulo', v_c.boss_titulo,
      'imagem_url', v_c.boss_imagem_url,
      'hp', v_c.boss_hp,
      'hp_max', v_c.boss_hp_max
    ),
    'passivas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pv.id,
        'nome', case when pv.oculta then null else pv.nome end,
        'descricao', case when pv.oculta then null else pv.descricao end,
        'oculta', pv.oculta,
        'ordem', pv.ordem
      ) order by pv.ordem, pv.id)
      from public.combate_passivas pv
      where pv.combate_id = v_cid
    ), '[]'::jsonb),
    'participantes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'jogador_id', cp.jogador_id,
        'nome', pf.nome_ninja,
        'usuario', case when pf.discord_username is not null then '@' || pf.discord_username else '@ninja' end,
        'avatar_url', pf.avatar_url,
        'rank', coalesce(nf.rank, 'Genin'),
        'vila', coalesce(nf.vila, '—'),
        'hp', cp.hp,
        'hp_max', cp.hp_max,
        'chakra', cp.chakra,
        'chakra_max', cp.chakra_max,
        'escudo', cp.escudo,
        'escudo_max', cp.escudo_max,
        'efeitos', to_jsonb(cp.efeitos)
      ) order by cp.inscrito_em)
      from public.combate_participantes cp
      join public.profiles pf on pf.id = cp.jogador_id
      left join public.ninja_fichas nf on nf.jogador_id = cp.jogador_id
      where cp.combate_id = v_cid
    ), '[]'::jsonb),
    'eventos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id,
        'acao', e.acao,
        'texto', e.texto,
        'tipo_icone', e.tipo_icone,
        'recurso', e.recurso,
        'delta', e.delta,
        'alvo', coalesce(pf.nome_ninja, v_c.boss_nome),
        'created_at', e.created_at
      ) order by e.id desc)
      from (
        select * from public.combate_eventos
         where combate_id = v_cid and publico = true
         order by id desc limit 40
      ) e
      left join public.profiles pf on pf.id = e.alvo_jogador
    ), '[]'::jsonb)
  );
end $$;

-- ---------- 6. Atualização de combate_participar (fallback para ninja_fichas + ordem + sinal) ----------
create or replace function public.combate_participar(p_combate bigint)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_c    public.combates%rowtype;
  v_hp   integer;
  v_ch   integer;
  v_es   integer;
  v_ok   boolean;
  v_nome text;
begin
  if v_uid is null then raise exception 'nao_autenticado' using detail = 'Entre com o Discord para participar.'; end if;
  select * into v_c from public.combates where id = p_combate for update;
  if not found then raise exception 'combate_nao_encontrado' using detail = 'Combate não encontrado.'; end if;
  if exists (select 1 from public.combate_participantes where combate_id = p_combate and jogador_id = v_uid) then
    return false;
  end if;
  if v_c.status <> 'inscricoes' then raise exception 'inscricoes_fechadas' using detail = 'As inscrições deste combate já fecharam.'; end if;

  -- Tenta primeiro o bot Iro (0011/0012); se não houver linha, cai para ninja_fichas (100/100/0).
  select m.hp_max, m.chakra_max, m.escudo_max into v_hp, v_ch, v_es from public.iro_maximos(v_uid) m;
  if not found or coalesce(v_hp, 0) < 1 or v_ch is null then
    select coalesce(f.hp_max, 100), coalesce(f.chakra_max, 100), coalesce(f.escudo_max, 0)
      into v_hp, v_ch, v_es
      from public.ninja_fichas f where f.jogador_id = v_uid;
    v_hp := coalesce(v_hp, 100);
    v_ch := coalesce(v_ch, 100);
    v_es := coalesce(v_es, 0);
  else
    v_es := coalesce(v_es, 0);
  end if;

  insert into public.combate_participantes (combate_id, jogador_id, hp, hp_max, chakra, chakra_max, escudo, escudo_max)
  values (p_combate, v_uid, v_hp, v_hp, v_ch, v_ch, v_es, v_es)
  on conflict do nothing;
  v_ok := found;
  if v_ok then
    select nome_ninja into v_nome from public.profiles where id = v_uid;
    -- Insere o jogador na ordem antes do último 'boss' se existir, senão no fim
    update public.combates
       set ordem = case
         when array_length(ordem, 1) = 1 and ordem[1] = 'boss' then array[v_uid::text, 'boss']
         when not (v_uid::text = any(ordem)) then array_append(ordem, v_uid::text)
         else ordem
       end
     where id = p_combate;
    insert into public.combate_eventos (combate_id, autor_id, alvo_jogador, acao, depois, publico, texto, tipo_icone)
    values (p_combate, v_uid, v_uid, 'entrada', jsonb_build_object('hp', v_hp, 'chakra', v_ch, 'escudo', v_es),
            true, 'Entrou na luta: ' || coalesce(v_nome, 'Ninja'), 'turno');
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
    values (v_uid, 'combate_participou', 'combates', p_combate::text, jsonb_build_object('boss', v_c.boss_nome));
    perform public.combate_tocar_sinal(p_combate);
  end if;
  return v_ok;
end $$;

-- ---------- 7. Novas RPCs da Staff no Combate ----------

-- Editar Boss (nome, título, imagem, hp atual e hp máximo)
create or replace function public.combate_editar_boss(
  p_combate bigint, p_nome text, p_titulo text, p_imagem_url text, p_hp integer, p_hp_max integer
)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_c    public.combates%rowtype;
  v_nome text := btrim(coalesce(p_nome, ''));
  v_tit  text := left(btrim(coalesce(p_titulo, '')), 80);
  v_img  text := nullif(btrim(coalesce(p_imagem_url, '')), '');
  v_max  integer;
  v_hp   integer;
begin
  v_c := public.combate_travar(p_combate);
  if char_length(v_nome) not between 2 and 60 then
    raise exception 'nome_invalido' using detail = 'O nome do Boss precisa ter de 2 a 60 caracteres.';
  end if;
  if v_img is not null and (v_img !~ '^https://' or char_length(v_img) > 500) then
    raise exception 'imagem_invalida' using detail = 'Use uma imagem enviada ao Storage ou link https://.';
  end if;
  v_max := greatest(1, least(9999999, coalesce(p_hp_max, v_c.boss_hp_max)));
  v_hp  := greatest(0, least(v_max, coalesce(p_hp, v_c.boss_hp)));

  perform public.combate_salvar_snapshot(p_combate);
  update public.combates
     set boss_nome = v_nome, boss_titulo = v_tit, boss_imagem_url = v_img, boss_hp_max = v_max, boss_hp = v_hp
   where id = p_combate;

  insert into public.combate_eventos (combate_id, autor_id, acao, antes, depois, publico, texto, tipo_icone)
  values (
    p_combate, v_uid, 'boss_editado',
    jsonb_build_object('hp', v_c.boss_hp, 'hp_max', v_c.boss_hp_max),
    jsonb_build_object('hp', v_hp, 'hp_max', v_max),
    false,
    format('Editou o Boss %s (HP %s/%s → %s/%s)', v_nome, v_c.boss_hp, v_c.boss_hp_max, v_hp, v_max),
    'boss'
  );
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (
    v_uid, 'combate_boss_editado', 'combates', p_combate::text,
    jsonb_build_object('nome', v_c.boss_nome, 'hp', v_c.boss_hp, 'hp_max', v_c.boss_hp_max),
    jsonb_build_object('nome', v_nome, 'titulo', v_tit, 'hp', v_hp, 'hp_max', v_max)
  );
  perform public.combate_tocar_sinal(p_combate);
end $$;

-- Passivas: criar/editar, alternar oculta/revelada, excluir
create or replace function public.combate_salvar_passiva(
  p_combate bigint, p_passiva_id bigint, p_nome text, p_descricao text, p_oculta boolean
)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_nome text := btrim(coalesce(p_nome, ''));
  v_desc text := left(btrim(coalesce(p_descricao, '')), 600);
  v_id   bigint;
begin
  perform public.combate_travar(p_combate);
  if char_length(v_nome) not between 1 and 80 then
    raise exception 'nome_invalido' using detail = 'Dê um nome à passiva (1 a 80 caracteres).';
  end if;
  perform public.combate_salvar_snapshot(p_combate);

  if p_passiva_id is not null then
    update public.combate_passivas
       set nome = v_nome, descricao = v_desc, oculta = coalesce(p_oculta, true)
     where id = p_passiva_id and combate_id = p_combate
     returning id into v_id;
    if not found then raise exception 'passiva_nao_encontrada' using detail = 'Passiva não encontrada.'; end if;
    insert into public.combate_eventos (combate_id, autor_id, acao, publico, texto, tipo_icone)
    values (p_combate, v_uid, 'passiva', false, 'Editou a passiva ' || v_nome, 'passiva');
  else
    insert into public.combate_passivas (combate_id, nome, descricao, oculta, ordem)
    values (
      p_combate, v_nome, v_desc, coalesce(p_oculta, true),
      coalesce((select max(ordem) + 1 from public.combate_passivas where combate_id = p_combate), 0)
    )
    returning id into v_id;
    insert into public.combate_eventos (combate_id, autor_id, acao, publico, texto, tipo_icone)
    values (
      p_combate, v_uid, 'passiva', not coalesce(p_oculta, true),
      case when coalesce(p_oculta, true) then 'Adicionou a passiva ' || v_nome || ' (oculta)' else 'Revelou a passiva ' || v_nome end,
      'passiva'
    );
  end if;
  perform public.combate_tocar_sinal(p_combate);
  return v_id;
end $$;

create or replace function public.combate_alternar_passiva(p_combate bigint, p_passiva_id bigint)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_c   public.combates%rowtype;
  v_pv  public.combate_passivas%rowtype;
  v_oc  boolean;
begin
  v_c := public.combate_travar(p_combate);
  select * into v_pv from public.combate_passivas where id = p_passiva_id and combate_id = p_combate for update;
  if not found then raise exception 'passiva_nao_encontrada' using detail = 'Passiva não encontrada.'; end if;
  perform public.combate_salvar_snapshot(p_combate);
  v_oc := not v_pv.oculta;
  update public.combate_passivas set oculta = v_oc where id = v_pv.id;
  insert into public.combate_eventos (combate_id, autor_id, acao, publico, texto, tipo_icone)
  values (
    p_combate, v_uid, 'passiva', not v_oc,
    case when v_oc then 'Ocultou a passiva ' || v_pv.nome else 'Revelou a passiva ' || v_pv.nome end,
    'passiva'
  );
  if not v_oc then
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
    values (v_uid, 'combate_passiva_revelada', 'combate_passivas', v_pv.id::text,
            jsonb_build_object('oculta', true, 'nome', v_pv.nome),
            jsonb_build_object('oculta', false, 'nome', v_pv.nome, 'boss', v_c.boss_nome));
  end if;
  perform public.combate_tocar_sinal(p_combate);
  return v_oc;
end $$;

create or replace function public.combate_excluir_passiva(p_combate bigint, p_passiva_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_pv  public.combate_passivas%rowtype;
begin
  perform public.combate_travar(p_combate);
  select * into v_pv from public.combate_passivas where id = p_passiva_id and combate_id = p_combate for update;
  if not found then raise exception 'passiva_nao_encontrada' using detail = 'Passiva não encontrada.'; end if;
  perform public.combate_salvar_snapshot(p_combate);
  delete from public.combate_passivas where id = v_pv.id;
  insert into public.combate_eventos (combate_id, autor_id, acao, publico, texto, tipo_icone)
  values (p_combate, v_uid, 'passiva', false, 'Excluiu a passiva ' || v_pv.nome, 'passiva');
  perform public.combate_tocar_sinal(p_combate);
end $$;

-- Atualizar turnos, ordem, rodada, posição visual e pular_caidos
create or replace function public.combate_atualizar_turnos(
  p_combate bigint,
  p_ordem text[],
  p_vez integer,
  p_rodada integer,
  p_pos_visual integer,
  p_pular_caidos boolean,
  p_log_texto text default null,
  p_log_tipo text default 'turno',
  p_publico boolean default true
)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_ord text[] := coalesce(p_ordem, array['boss']);
  v_n   integer;
  v_vez integer;
  v_rod integer;
begin
  perform public.combate_travar(p_combate);
  v_n := coalesce(array_length(v_ord, 1), 0);
  if v_n = 0 or v_n > 80 then
    raise exception 'valor_invalido' using detail = 'A sequência precisa ter entre 1 e 80 turnos.';
  end if;
  v_vez := greatest(0, least(v_n - 1, coalesce(p_vez, 0)));
  v_rod := greatest(1, coalesce(p_rodada, 1));

  perform public.combate_salvar_snapshot(p_combate);
  update public.combates
     set ordem = v_ord,
         vez_atual = v_vez,
         rodada = v_rod,
         pos_visual = coalesce(p_pos_visual, v_vez),
         pular_caidos = coalesce(p_pular_caidos, true)
   where id = p_combate;

  if nullif(btrim(coalesce(p_log_texto, '')), '') is not null then
    insert into public.combate_eventos (combate_id, autor_id, acao, publico, texto, tipo_icone)
    values (
      p_combate, v_uid,
      case when p_log_tipo = 'ordem' then 'ordem' else 'turno' end,
      coalesce(p_publico, true),
      left(btrim(p_log_texto), 240),
      case when p_log_tipo in ('dano','turno','boss','passiva','cura') then p_log_tipo else 'turno' end
    );
  end if;
  perform public.combate_tocar_sinal(p_combate);
end $$;

-- Adicionar ninjas atrasados pela staff (entra com ficha cheia, no fim da sequência)
create or replace function public.combate_adicionar_participantes(p_combate bigint, p_jogadores uuid[])
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_c     public.combates%rowtype;
  v_jid   uuid;
  v_hp    integer;
  v_ch    integer;
  v_es    integer;
  v_qtd   integer := 0;
  v_nomes text[] := '{}';
  v_nm    text;
begin
  v_c := public.combate_travar(p_combate);
  if p_jogadores is null or cardinality(p_jogadores) = 0 then return 0; end if;
  perform public.combate_salvar_snapshot(p_combate);

  for v_jid in select distinct u from unnest(p_jogadores) u where u is not null loop
    continue when exists (select 1 from public.combate_participantes where combate_id = p_combate and jogador_id = v_jid);
    select nome_ninja into v_nm from public.profiles where id = v_jid;
    continue when not found;

    select m.hp_max, m.chakra_max, m.escudo_max into v_hp, v_ch, v_es from public.iro_maximos(v_jid) m;
    if not found or coalesce(v_hp, 0) < 1 or v_ch is null then
      select coalesce(f.hp_max, 100), coalesce(f.chakra_max, 100), coalesce(f.escudo_max, 0)
        into v_hp, v_ch, v_es
        from public.ninja_fichas f where f.jogador_id = v_jid;
      v_hp := coalesce(v_hp, 100);
      v_ch := coalesce(v_ch, 100);
      v_es := coalesce(v_es, 0);
    else
      v_es := coalesce(v_es, 0);
    end if;

    insert into public.combate_participantes (combate_id, jogador_id, hp, hp_max, chakra, chakra_max, escudo, escudo_max)
    values (p_combate, v_jid, v_hp, v_hp, v_ch, v_ch, v_es, v_es);
    update public.combates set ordem = array_append(ordem, v_jid::text) where id = p_combate;
    v_nomes := array_append(v_nomes, split_part(v_nm, ' ', 1));
    v_qtd := v_qtd + 1;
  end loop;

  if v_qtd > 0 then
    insert into public.combate_eventos (combate_id, autor_id, acao, publico, texto, tipo_icone)
    values (p_combate, v_uid, 'entrada', true, 'Entraram na luta: ' || array_to_string(v_nomes, ', '), 'turno');
    perform public.combate_tocar_sinal(p_combate);
  end if;
  return v_qtd;
end $$;

-- Editar participante exatamente (HP, Chakra, Escudo e efeitos)
create or replace function public.combate_editar_participante(
  p_combate bigint, p_jogador uuid, p_hp integer, p_chakra integer, p_escudo integer, p_efeitos text[]
)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_p     public.combate_participantes%rowtype;
  v_hp    integer;
  v_ch    integer;
  v_es    integer;
  v_ef    text[];
  v_nome  text;
begin
  perform public.combate_travar(p_combate);
  select * into v_p from public.combate_participantes where combate_id = p_combate and jogador_id = p_jogador for update;
  if not found then raise exception 'alvo_invalido' using detail = 'Participante não está neste combate.'; end if;

  v_hp := greatest(0, least(v_p.hp_max, coalesce(p_hp, v_p.hp)));
  v_ch := greatest(0, least(v_p.chakra_max, coalesce(p_chakra, v_p.chakra)));
  v_es := greatest(0, least(v_p.escudo_max, coalesce(p_escudo, v_p.escudo)));
  v_ef := coalesce((
    select array_agg(left(btrim(x), 40))
      from (select distinct btrim(e) as x from unnest(coalesce(p_efeitos, '{}')) e where btrim(e) <> '' limit 12) s
  ), '{}');

  perform public.combate_salvar_snapshot(p_combate);
  update public.combate_participantes
     set hp = v_hp, chakra = v_ch, escudo = v_es, efeitos = v_ef
   where combate_id = p_combate and jogador_id = p_jogador;

  select nome_ninja into v_nome from public.profiles where id = p_jogador;
  insert into public.combate_eventos (combate_id, autor_id, alvo_jogador, acao, antes, depois, publico, texto, tipo_icone)
  values (
    p_combate, v_uid, p_jogador, 'participante_editado',
    public.combate_estado_jogador(v_p),
    jsonb_build_object('hp', v_hp, 'chakra', v_ch, 'escudo', v_es),
    false,
    format('Editou %s: HP/Chakra/Escudo %s/%s/%s → %s/%s/%s',
           coalesce(split_part(v_nome, ' ', 1), 'Ninja'), v_p.hp, v_p.chakra, v_p.escudo, v_hp, v_ch, v_es),
    'cura'
  );
  if v_p.hp > 0 and v_hp = 0 then
    insert into public.combate_eventos (combate_id, autor_id, alvo_jogador, acao, publico, texto, tipo_icone)
    values (p_combate, v_uid, p_jogador, 'dano', true, coalesce(v_nome, 'Ninja') || ' ficou inconsciente', 'dano');
  end if;
  perform public.combate_tocar_sinal(p_combate);
end $$;

-- Remover participante da luta
create or replace function public.combate_remover_participante(p_combate bigint, p_jogador uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_c    public.combates%rowtype;
  v_nome text;
  v_ord  text[];
  v_vez  integer;
begin
  v_c := public.combate_travar(p_combate);
  if not exists (select 1 from public.combate_participantes where combate_id = p_combate and jogador_id = p_jogador) then
    raise exception 'alvo_invalido' using detail = 'Participante não encontrado.';
  end if;
  perform public.combate_salvar_snapshot(p_combate);
  select nome_ninja into v_nome from public.profiles where id = p_jogador;

  delete from public.combate_participantes where combate_id = p_combate and jogador_id = p_jogador;
  v_ord := array_remove(v_c.ordem, p_jogador::text);
  if coalesce(array_length(v_ord, 1), 0) = 0 then v_ord := array['boss']; end if;
  v_vez := greatest(0, least(array_length(v_ord, 1) - 1, v_c.vez_atual));

  update public.combates set ordem = v_ord, vez_atual = v_vez, pos_visual = v_vez where id = p_combate;
  insert into public.combate_eventos (combate_id, autor_id, alvo_jogador, acao, publico, texto, tipo_icone)
  values (p_combate, v_uid, p_jogador, 'saida', true, coalesce(v_nome, 'Ninja') || ' saiu da luta', 'turno');
  perform public.combate_tocar_sinal(p_combate);
end $$;

-- ---------- 8. Atualiza combate_aplicar (snapshot + marcos 75/50/25% + quedas + sinal) ----------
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
  v_hp     integer;
  v_nome   text;
  v_marco  integer;
  v_lim    numeric;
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

  perform public.combate_salvar_snapshot(p_combate);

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

    select nome_ninja into v_nome from public.profiles where id = v_p.jogador_id;
    insert into public.combate_eventos (combate_id, lote, autor_id, alvo_jogador, acao, recurso, delta, antes, depois, publico, texto, tipo_icone)
    values (
      p_combate, v_lote, v_uid, v_p.jogador_id, v_acao, p_recurso, p_delta,
      public.combate_estado_jogador(v_p), public.combate_estado_jogador(v_n),
      true,
      case
        when p_recurso = 'hp' and p_delta < 0 then format('Dano de %s em %s', abs(p_delta), coalesce(split_part(v_nome, ' ', 1), 'Ninja'))
        when p_recurso = 'hp' then format('Curou %s de HP de %s', p_delta, coalesce(split_part(v_nome, ' ', 1), 'Ninja'))
        when p_recurso = 'chakra' and p_delta < 0 then format('Gastou %s de chakra de %s', abs(p_delta), coalesce(split_part(v_nome, ' ', 1), 'Ninja'))
        when p_recurso = 'chakra' then format('Recuperou %s de chakra de %s', p_delta, coalesce(split_part(v_nome, ' ', 1), 'Ninja'))
        else format('Deu %s de escudo para %s', abs(p_delta), coalesce(split_part(v_nome, ' ', 1), 'Ninja'))
      end,
      case when p_delta < 0 then 'dano' else 'cura' end
    );
    if v_p.hp > 0 and v_n.hp = 0 then
      insert into public.combate_eventos (combate_id, lote, autor_id, alvo_jogador, acao, publico, texto, tipo_icone)
      values (p_combate, v_lote, v_uid, v_p.jogador_id, 'dano', true, coalesce(v_nome, 'Ninja') || ' ficou inconsciente', 'dano');
    end if;

    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
    values (v_uid, 'combate_alteracao', 'combate_participantes', p_combate::text,
            public.combate_estado_jogador(v_p) || jsonb_build_object('jogador', v_p.jogador_id),
            public.combate_estado_jogador(v_n) || jsonb_build_object('jogador', v_p.jogador_id, 'acao', v_acao, 'delta', p_delta));
  end loop;

  if coalesce(p_boss, false) then
    v_hp := least(v_c.boss_hp_max, greatest(0, v_c.boss_hp + p_delta));
    if v_hp <> v_c.boss_hp then
      update public.combates set boss_hp = v_hp where id = p_combate;
      insert into public.combate_eventos (combate_id, lote, autor_id, acao, recurso, delta, antes, depois, publico, texto, tipo_icone)
      values (
        p_combate, v_lote, v_uid, v_acao, 'hp', p_delta,
        jsonb_build_object('hp', v_c.boss_hp), jsonb_build_object('hp', v_hp),
        true,
        format('%s %s (%s → %s)', case when p_delta < 0 then 'Boss recebeu' else 'Boss curou' end, abs(p_delta), v_c.boss_hp, v_hp),
        'boss'
      );
      -- Marcos 75%, 50%, 25%
      foreach v_marco in array array[75, 50, 25] loop
        v_lim := (v_c.boss_hp_max::numeric * v_marco) / 100.0;
        if v_c.boss_hp > v_lim and v_hp <= v_lim then
          insert into public.combate_eventos (combate_id, lote, autor_id, acao, publico, texto, tipo_icone)
          values (p_combate, v_lote, v_uid, 'boss_marco', true, format('Boss passou de %s%% de HP', v_marco), 'boss');
        end if;
      end loop;
      if v_c.boss_hp > 0 and v_hp = 0 then
        insert into public.combate_eventos (combate_id, lote, autor_id, acao, publico, texto, tipo_icone)
        values (p_combate, v_lote, v_uid, 'boss_marco', true, 'O Boss foi derrotado', 'boss');
      end if;

      insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
      values (v_uid, 'combate_alteracao', 'combates', p_combate::text,
              jsonb_build_object('boss', v_c.boss_nome, 'hp', v_c.boss_hp),
              jsonb_build_object('boss', v_c.boss_nome, 'hp', v_hp, 'acao', v_acao, 'delta', p_delta));
    end if;
  end if;

  perform public.combate_tocar_sinal(p_combate);
  return v_lote;
end $$;

-- ---------- 9. Atualiza combate_desfazer (restaura snapshot completo: valores, ordem, vez, rodada e passivas) ----------
create or replace function public.combate_desfazer(p_combate bigint)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_c     public.combates%rowtype;
  v_snap  public.combate_snapshots%rowtype;
  v_s     jsonb;
  v_novo  uuid := gen_random_uuid();
  v_p     jsonb;
  v_pv    jsonb;
  v_ord   text[];
begin
  v_c := public.combate_travar(p_combate);

  select * into v_snap
    from public.combate_snapshots
   where combate_id = p_combate
   order by id desc
   limit 1
   for update;

  if not found then
    raise exception 'nada_para_desfazer' using detail = 'Não há alteração para desfazer.';
  end if;

  v_s := v_snap.snapshot;
  select coalesce(array_agg(elem), array['boss']) into v_ord
    from jsonb_array_elements_text(coalesce(v_s -> 'ordem', '["boss"]'::jsonb)) elem;

  update public.combates
     set boss_nome       = coalesce(v_s ->> 'boss_nome', boss_nome),
         boss_titulo     = coalesce(v_s ->> 'boss_titulo', boss_titulo),
         boss_imagem_url = v_s ->> 'boss_imagem_url',
         boss_hp_max     = coalesce((v_s ->> 'boss_hp_max')::int, boss_hp_max),
         boss_hp         = coalesce((v_s ->> 'boss_hp')::int, boss_hp),
         rodada          = greatest(1, coalesce((v_s ->> 'rodada')::int, rodada)),
         vez_atual       = greatest(0, least(coalesce(array_length(v_ord, 1), 1) - 1, coalesce((v_s ->> 'vez_atual')::int, vez_atual))),
         pos_visual      = coalesce((v_s ->> 'pos_visual')::int, pos_visual),
         ordem           = v_ord,
         pular_caidos    = coalesce((v_s ->> 'pular_caidos')::boolean, pular_caidos)
   where id = p_combate;

  -- Restaura participantes do snapshot
  delete from public.combate_participantes
   where combate_id = p_combate
     and jogador_id not in (
       select (x ->> 'jogador_id')::uuid from jsonb_array_elements(coalesce(v_s -> 'participantes', '[]'::jsonb)) x
     );

  for v_p in select * from jsonb_array_elements(coalesce(v_s -> 'participantes', '[]'::jsonb)) loop
    insert into public.combate_participantes (
      combate_id, jogador_id, hp, hp_max, chakra, chakra_max, escudo, escudo_max, efeitos
    )
    values (
      p_combate,
      (v_p ->> 'jogador_id')::uuid,
      (v_p ->> 'hp')::int, (v_p ->> 'hp_max')::int,
      (v_p ->> 'chakra')::int, (v_p ->> 'chakra_max')::int,
      (v_p ->> 'escudo')::int, (v_p ->> 'escudo_max')::int,
      coalesce((select array_agg(e) from jsonb_array_elements_text(coalesce(v_p -> 'efeitos', '[]'::jsonb)) e), '{}')
    )
    on conflict (combate_id, jogador_id) do update
      set hp = excluded.hp, hp_max = excluded.hp_max,
          chakra = excluded.chakra, chakra_max = excluded.chakra_max,
          escudo = excluded.escudo, escudo_max = excluded.escudo_max,
          efeitos = excluded.efeitos;
  end loop;

  -- Restaura passivas do snapshot
  delete from public.combate_passivas where combate_id = p_combate;
  for v_pv in select * from jsonb_array_elements(coalesce(v_s -> 'passivas', '[]'::jsonb)) loop
    insert into public.combate_passivas (combate_id, nome, descricao, oculta, ordem)
    values (
      p_combate,
      v_pv ->> 'nome',
      coalesce(v_pv ->> 'descricao', ''),
      coalesce((v_pv ->> 'oculta')::boolean, true),
      coalesce((v_pv ->> 'ordem')::int, 0)
    );
  end loop;

  delete from public.combate_snapshots where id = v_snap.id;

  insert into public.combate_eventos (combate_id, lote, autor_id, acao, publico, texto, tipo_icone)
  values (p_combate, v_novo, v_uid, 'desfazer', false, 'Desfez a última ação', 'turno');
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, 'combate_desfeito', 'combates', p_combate::text, jsonb_build_object('snapshot_id', v_snap.id));

  perform public.combate_tocar_sinal(p_combate);
  return v_novo;
end $$;

-- ---------- 10. combate_encerrar com recompensa ajustável + compatibilidade 0012 ----------
create or replace function public.combate_encerrar(
  p_combate bigint, p_pagar uuid[], p_recompensa_override integer default null
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_c      public.combates%rowtype;
  v_pagar  uuid[] := coalesce((select array_agg(distinct a) from unnest(p_pagar) a where a is not null), '{}');
  v_rec    integer;
  v_tit    text;
  v_p      record;
  v_saldo  numeric;
  v_pagos  integer := 0;
  v_resumo jsonb;
begin
  v_c := public.combate_travar(p_combate);
  v_rec := coalesce(p_recompensa_override, v_c.recompensa_ryo);
  if v_rec < 0 or v_rec > 1000000 then
    raise exception 'valor_invalido' using detail = 'A recompensa precisa ficar entre 0 e 1.000.000 S Ryō.';
  end if;
  if cardinality(v_pagar) > 0 and
     (select count(*) from public.combate_participantes where combate_id = p_combate and jogador_id = any (v_pagar)) <> cardinality(v_pagar) then
    raise exception 'alvo_invalido' using detail = 'Só participantes deste combate podem receber a recompensa.';
  end if;
  if v_uid = any (v_pagar) and v_rec > 0 and not public.is_dono() then
    raise exception 'sem_permissao' using detail = 'Peça a outro membro da staff para encerrar e pagar você.';
  end if;
  select titulo into v_tit from public.missoes where id = v_c.missao_id;

  for v_p in select cp.jogador_id from public.combate_participantes cp
              where cp.combate_id = p_combate and cp.jogador_id = any (v_pagar) order by cp.jogador_id loop
    if v_rec > 0 then
      if to_regprocedure('public.iro_creditar(uuid, text, numeric)') is not null then
        v_saldo := public.iro_creditar(v_p.jogador_id, 'sryo', v_rec);
      else
        update public.profiles set ryo = ryo + v_rec where id = v_p.jogador_id returning ryo into v_saldo;
      end if;
      insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, autor_id)
      values (v_p.jogador_id, v_rec, greatest(0, trunc(v_saldo))::bigint, 'combate', left('Combate: ' || coalesce(v_tit, v_c.boss_nome), 200), v_uid);
      insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
      values (v_uid, 'combate_pagamento', 'profiles', v_p.jogador_id::text,
              jsonb_build_object('ryo', greatest(0, trunc(v_saldo))::bigint - v_rec),
              jsonb_build_object('ryo', greatest(0, trunc(v_saldo))::bigint, 'combate', p_combate));
      insert into public.combate_eventos (combate_id, autor_id, alvo_jogador, acao, delta, publico)
      values (p_combate, v_uid, v_p.jogador_id, 'pagamento', v_rec, false);
    end if;
    update public.combate_participantes set recompensa_paga = v_rec
     where combate_id = p_combate and jogador_id = v_p.jogador_id;
    v_pagos := v_pagos + 1;
  end loop;

  select jsonb_build_object(
           'boss', v_c.boss_nome, 'boss_hp', v_c.boss_hp, 'boss_hp_max', v_c.boss_hp_max,
           'rodada', v_c.rodada,
           'recompensa', v_rec, 'pagos', v_pagos, 'total_pago', v_pagos * v_rec,
           'participantes', coalesce(jsonb_agg(jsonb_build_object(
               'jogador_id', cp.jogador_id, 'nome', pf.nome_ninja, 'hp', cp.hp, 'hp_max', cp.hp_max,
               'caiu', cp.hp = 0, 'pago', cp.recompensa_paga) order by pf.nome_ninja), '[]'::jsonb))
    into v_resumo
    from public.combate_participantes cp join public.profiles pf on pf.id = cp.jogador_id
   where cp.combate_id = p_combate;

  update public.combates set status = 'encerrado', recompensa_ryo = v_rec, encerrado_por = v_uid, encerrado_em = now(), resumo = v_resumo
   where id = p_combate;
  insert into public.combate_eventos (combate_id, autor_id, acao, depois, publico, texto, tipo_icone)
  values (p_combate, v_uid, 'encerramento', v_resumo, true, 'Combate encerrado pela staff', 'turno');
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, 'combate_encerrado', 'combates', p_combate::text, jsonb_build_object('status', v_c.status), v_resumo);
  perform public.combate_tocar_sinal(p_combate);
  return v_resumo;
end $$;

-- ---------- 11. avaliar_missao com recompensa ajustável + entregar todas notas + editar item inline ----------
create or replace function public.avaliar_missao(
  p_registro bigint, p_aprovar boolean, p_motivo text default null, p_recompensa_override integer default null
)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_r     public.missoes_jogador%rowtype;
  v_m     public.missoes%rowtype;
  v_rec   integer;
  v_saldo numeric;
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
  v_rec := coalesce(p_recompensa_override, v_m.recompensa_ryo);
  if v_rec < 0 or v_rec > 1000000 then
    raise exception 'valor_invalido' using detail = 'A recompensa precisa ficar entre 0 e 1.000.000 S Ryō.';
  end if;

  if p_aprovar then
    update public.missoes_jogador set status = 'concluida', avaliada_em = now(), avaliada_por = v_uid where id = v_r.id;
    if v_rec > 0 then
      if to_regprocedure('public.iro_creditar(uuid, text, numeric)') is not null then
        v_saldo := public.iro_creditar(v_r.jogador_id, 'sryo', v_rec);
      else
        update public.profiles set ryo = ryo + v_rec where id = v_r.jogador_id returning ryo into v_saldo;
      end if;
      insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, autor_id)
      values (v_r.jogador_id, v_rec, greatest(0, trunc(v_saldo))::bigint, 'missao', left('Missão: ' || v_m.titulo, 200), v_uid);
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
          jsonb_build_object('missao', v_m.titulo, 'recompensa', case when p_aprovar then v_rec else 0 end,
                             'recompensa_original', v_m.recompensa_ryo, 'motivo', p_motivo));
end $$;

create or replace function public.staff_entregar_todas_notas()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_qtd integer := 0;
begin
  if not public.is_staff() then raise exception 'sem_permissao' using detail = 'Área restrita à staff.'; end if;
  update public.player_notes
     set status = 'feito', updated_by = v_uid, updated_at = now()
   where status = 'pendente';
  get diagnostics v_qtd = row_count;
  if v_qtd > 0 then
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
    values (v_uid, 'notas_entregues_lote', 'player_notes', 'lote', jsonb_build_object('quantidade', v_qtd));
  end if;
  return v_qtd;
end $$;

create or replace function public.staff_atualizar_item_rapido(
  p_item bigint, p_preco integer default null, p_estoque integer default null, p_ativo boolean default null, p_limpar_estoque boolean default false
)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_old public.itens%rowtype;
  v_pr  integer;
  v_est integer;
  v_at  boolean;
begin
  if not public.is_staff() then raise exception 'sem_permissao' using detail = 'Área restrita à staff.'; end if;
  select * into v_old from public.itens where id = p_item for update;
  if not found then raise exception 'item_nao_encontrado' using detail = 'Item não encontrado.'; end if;
  v_pr  := coalesce(p_preco, v_old.preco);
  v_est := case when p_limpar_estoque then null else coalesce(p_estoque, v_old.estoque) end;
  v_at  := coalesce(p_ativo, v_old.ativo);
  if v_pr < 0 or v_pr > 10000000 then raise exception 'valor_invalido' using detail = 'Preço inválido.'; end if;
  if v_est is not null and (v_est < 0 or v_est > 999999) then raise exception 'valor_invalido' using detail = 'Estoque inválido.'; end if;

  update public.itens set preco = v_pr, estoque = v_est, ativo = v_at where id = p_item;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (
    v_uid, 'item_editado', 'itens', p_item::text,
    jsonb_build_object('nome', v_old.nome, 'preco', v_old.preco, 'estoque', v_old.estoque, 'ativo', v_old.ativo),
    jsonb_build_object('nome', v_old.nome, 'preco', v_pr, 'estoque', v_est, 'ativo', v_at)
  );
end $$;

-- ---------- 12. Permissões das novas RPCs ----------
revoke execute on function
  public.staff_salvar_ficha_combate(uuid, integer, integer, integer),
  public.staff_salvar_anotacao_jogador(uuid, text),
  public.combate_visao_jogador(bigint),
  public.combate_editar_boss(bigint, text, text, text, integer, integer),
  public.combate_salvar_passiva(bigint, bigint, text, text, boolean),
  public.combate_alternar_passiva(bigint, bigint),
  public.combate_excluir_passiva(bigint, bigint),
  public.combate_atualizar_turnos(bigint, text[], integer, integer, integer, boolean, text, text, boolean),
  public.combate_adicionar_participantes(bigint, uuid[]),
  public.combate_editar_participante(bigint, uuid, integer, integer, integer, text[]),
  public.combate_remover_participante(bigint, uuid),
  public.combate_encerrar(bigint, uuid[], integer),
  public.avaliar_missao(bigint, boolean, text, integer),
  public.staff_entregar_todas_notas(),
  public.staff_atualizar_item_rapido(bigint, integer, integer, boolean, boolean)
from public, anon;

grant execute on function
  public.staff_salvar_ficha_combate(uuid, integer, integer, integer),
  public.staff_salvar_anotacao_jogador(uuid, text),
  public.combate_visao_jogador(bigint),
  public.combate_editar_boss(bigint, text, text, text, integer, integer),
  public.combate_salvar_passiva(bigint, bigint, text, text, boolean),
  public.combate_alternar_passiva(bigint, bigint),
  public.combate_excluir_passiva(bigint, bigint),
  public.combate_atualizar_turnos(bigint, text[], integer, integer, integer, boolean, text, text, boolean),
  public.combate_adicionar_participantes(bigint, uuid[]),
  public.combate_editar_participante(bigint, uuid, integer, integer, integer, text[]),
  public.combate_remover_participante(bigint, uuid),
  public.combate_encerrar(bigint, uuid[], integer),
  public.avaliar_missao(bigint, boolean, text, integer),
  public.staff_entregar_todas_notas(),
  public.staff_atualizar_item_rapido(bigint, integer, integer, boolean, boolean)
to authenticated;
