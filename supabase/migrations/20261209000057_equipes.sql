-- 0057: Equipes montadas pela staff (jogadores reais + personagens NPC)
--        e leitura da ficha entre companheiros de equipe.
--
-- - equipes / equipe_membros: no máximo MAX_MEMBROS (4) por equipe, garantido
--   por trigger. Um jogador real só pode estar em uma equipe (unique).
-- - Todos leem; só a staff (is_moderador: ADM, DONO, Mod) insere/edita/apaga.
--   O site usa as RPCs abaixo, que também gravam no audit_log.
-- - Ficha (ninja_fichas) e o perfil resumido (perfis_publicos, usado por
--   fichas_publicas) só podem ser lidos pelo dono, pela staff ou por um
--   companheiro da mesma equipe. Antes, qualquer logado lia ninja_fichas.
--
-- Rodar no SQL Editor do Supabase. Pode rodar de novo sem erro.

-- ---------------------------------------------------------------------------
-- 1) Tabelas
-- ---------------------------------------------------------------------------
create table if not exists public.equipes (
  id          bigint generated always as identity primary key,
  nome        text not null check (char_length(btrim(nome)) between 1 and 40),
  criado_por  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.equipe_membros (
  id              bigint generated always as identity primary key,
  equipe_id       bigint not null references public.equipes (id) on delete cascade,
  tipo            text not null check (tipo in ('jogador', 'npc')),
  jogador_id      uuid unique references public.profiles (id) on delete cascade,
  npc_nome        text check (npc_nome is null or char_length(btrim(npc_nome)) between 1 and 40),
  npc_avatar_url  text check (npc_avatar_url is null or npc_avatar_url ~ '^https://[^\s"''<>]{8,1900}$'),
  npc_descricao   text check (npc_descricao is null or char_length(npc_descricao) <= 200),
  adicionado_por  uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  constraint equipe_membros_tipo_ok check (
    (tipo = 'jogador' and jogador_id is not null and npc_nome is null)
    or (tipo = 'npc' and jogador_id is null and npc_nome is not null)
  )
);
create index if not exists equipe_membros_equipe_idx on public.equipe_membros (equipe_id, created_at);

-- ---------------------------------------------------------------------------
-- 2) Limite de membros no banco (mude aqui E em MAX_MEMBROS_EQUIPE no site)
-- ---------------------------------------------------------------------------
create or replace function public.equipe_max_membros()
returns integer language sql immutable as $$ select 4 $$;

create or replace function public.equipe_membros_limite()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_total integer;
begin
  -- Trava a equipe para duas inclusões ao mesmo tempo não passarem do limite.
  perform 1 from public.equipes where id = new.equipe_id for update;
  select count(*) into v_total from public.equipe_membros
   where equipe_id = new.equipe_id and id <> coalesce(new.id, -1);
  if v_total >= public.equipe_max_membros() then
    raise exception 'equipe_cheia'
      using detail = format('A equipe já tem %s membros (máximo).', public.equipe_max_membros());
  end if;
  return new;
end $$;

drop trigger if exists equipe_membros_limite on public.equipe_membros;
create trigger equipe_membros_limite
  before insert or update of equipe_id on public.equipe_membros
  for each row execute function public.equipe_membros_limite();

-- ---------------------------------------------------------------------------
-- 3) RLS: todos leem; só a staff escreve
-- ---------------------------------------------------------------------------
alter table public.equipes enable row level security;
alter table public.equipe_membros enable row level security;

drop policy if exists "equipes: todos leem" on public.equipes;
create policy "equipes: todos leem" on public.equipes for select to anon, authenticated using (true);
drop policy if exists "equipes: staff insere" on public.equipes;
create policy "equipes: staff insere" on public.equipes for insert to authenticated with check ((select public.is_moderador()));
drop policy if exists "equipes: staff edita" on public.equipes;
create policy "equipes: staff edita" on public.equipes for update to authenticated
  using ((select public.is_moderador())) with check ((select public.is_moderador()));
drop policy if exists "equipes: staff apaga" on public.equipes;
create policy "equipes: staff apaga" on public.equipes for delete to authenticated using ((select public.is_moderador()));

drop policy if exists "equipe_membros: todos leem" on public.equipe_membros;
create policy "equipe_membros: todos leem" on public.equipe_membros for select to anon, authenticated using (true);
drop policy if exists "equipe_membros: staff insere" on public.equipe_membros;
create policy "equipe_membros: staff insere" on public.equipe_membros for insert to authenticated with check ((select public.is_moderador()));
drop policy if exists "equipe_membros: staff edita" on public.equipe_membros;
create policy "equipe_membros: staff edita" on public.equipe_membros for update to authenticated
  using ((select public.is_moderador())) with check ((select public.is_moderador()));
drop policy if exists "equipe_membros: staff apaga" on public.equipe_membros;
create policy "equipe_membros: staff apaga" on public.equipe_membros for delete to authenticated using ((select public.is_moderador()));

grant select on public.equipes, public.equipe_membros to anon, authenticated;
grant insert, update, delete on public.equipes, public.equipe_membros to authenticated;

-- ---------------------------------------------------------------------------
-- 4) Quem pode ler a ficha: dono, staff ou companheiro da mesma equipe
-- ---------------------------------------------------------------------------
create or replace function public.mesma_equipe(p_outro uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and exists (
    select 1
      from public.equipe_membros eu
      join public.equipe_membros ele on ele.equipe_id = eu.equipe_id
     where eu.jogador_id = (select auth.uid()) and ele.jogador_id = p_outro);
$$;

create or replace function public.pode_ver_ficha(p_jogador uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and (
    p_jogador = (select auth.uid())
    or public.is_moderador()
    or public.is_staff()
    or public.mesma_equipe(p_jogador));
$$;

revoke all on function public.mesma_equipe(uuid) from public, anon;
revoke all on function public.pode_ver_ficha(uuid) from public, anon;
grant execute on function public.mesma_equipe(uuid) to authenticated;
grant execute on function public.pode_ver_ficha(uuid) to authenticated;

drop policy if exists "fichas: logados leem" on public.ninja_fichas;
drop policy if exists "fichas: dono, staff ou equipe leem" on public.ninja_fichas;
create policy "fichas: dono, staff ou equipe leem" on public.ninja_fichas
  for select to authenticated using ((select public.pode_ver_ficha(jogador_id)));

-- fichas_publicas junta perfis_publicos, que seguia a RLS de profiles (só o
-- próprio ou a staff). Agora perfis_publicos filtra pela mesma regra da ficha
-- e expõe só nome/discord/avatar (nada de saldo nem cargo do companheiro).
create or replace view public.perfis_publicos with (security_invoker = false) as
  select id,
         nome_ninja,
         discord_username,
         avatar_url,
         (cargo in ('admin', 'dono')) as is_staff
  from public.profiles
  where public.pode_ver_ficha(id);
revoke all on public.perfis_publicos from public, anon;
grant select on public.perfis_publicos to authenticated;

-- ---------------------------------------------------------------------------
-- 5) Leitura da equipe de um jogador (nome e avatar dos membros)
-- ---------------------------------------------------------------------------
create or replace function public.equipe_do_jogador(p_jogador uuid)
returns table(
  equipe_id bigint, equipe_nome text, membro_id bigint, tipo text, jogador_id uuid,
  nome text, discord text, avatar_url text, descricao text)
language sql stable security definer set search_path = '' as $$
  select e.id, e.nome, m.id, m.tipo, m.jogador_id,
         coalesce(m.npc_nome, p.nome_ninja, 'Ninja'),
         nullif(p.discord_username, ''),
         coalesce(m.npc_avatar_url, nullif(ps.fotodorgshinobi, ''), p.avatar_url),
         m.npc_descricao
    from public.equipe_membros eu
    join public.equipes e on e.id = eu.equipe_id
    join public.equipe_membros m on m.equipe_id = e.id
    left join public.profiles p on p.id = m.jogador_id
    left join public.player_status ps on ps.user_id = p.discord_id
   where eu.jogador_id = p_jogador
   order by m.created_at, m.id;
$$;
grant execute on function public.equipe_do_jogador(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6) RPCs da staff (todas gravam no audit_log)
-- ---------------------------------------------------------------------------
create or replace function public.equipe_exigir_staff()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_moderador() or public.is_staff()) then
    raise exception 'sem_permissao' using detail = 'Só a staff pode montar equipes.';
  end if;
end $$;

create or replace function public.equipe_nome_jogador(p_jogador uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(p.discord_username, ''), p.nome_ninja, p_jogador::text)
    from public.profiles p where p.id = p_jogador;
$$;

-- Cria a equipe com o dono da ficha dentro (se ele ainda não tem equipe).
create or replace function public.equipe_criar(p_dono uuid, p_nome text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_nome text := btrim(coalesce(p_nome, ''));
begin
  perform public.equipe_exigir_staff();
  if char_length(v_nome) not between 1 and 40 then
    raise exception 'dados_invalidos' using detail = 'O nome da equipe precisa ter de 1 a 40 caracteres.';
  end if;
  if not exists (select 1 from public.profiles where id = p_dono) then
    raise exception 'jogador_nao_encontrado' using detail = 'Jogador não encontrado.';
  end if;
  select equipe_id into v_id from public.equipe_membros where jogador_id = p_dono;
  if found then return v_id; end if;

  insert into public.equipes (nome, criado_por) values (v_nome, auth.uid()) returning id into v_id;
  insert into public.equipe_membros (equipe_id, tipo, jogador_id, adicionado_por)
  values (v_id, 'jogador', p_dono, auth.uid());
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (auth.uid(), 'equipe_criada', 'equipes', v_id::text,
          jsonb_build_object('equipe', v_nome, 'jogador_id', p_dono, 'membro', public.equipe_nome_jogador(p_dono)));
  return v_id;
end $$;

create or replace function public.equipe_renomear(p_equipe bigint, p_nome text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_antes text;
  v_nome text := btrim(coalesce(p_nome, ''));
begin
  perform public.equipe_exigir_staff();
  if char_length(v_nome) not between 1 and 40 then
    raise exception 'dados_invalidos' using detail = 'O nome da equipe precisa ter de 1 a 40 caracteres.';
  end if;
  select nome into v_antes from public.equipes where id = p_equipe for update;
  if not found then raise exception 'equipe_nao_encontrada' using detail = 'Equipe não encontrada.'; end if;
  update public.equipes set nome = v_nome, updated_at = now() where id = p_equipe;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'equipe_renomeada', 'equipes', p_equipe::text,
          jsonb_build_object('equipe', v_antes), jsonb_build_object('equipe', v_nome));
end $$;

-- p_mover = false e o jogador já tem outra equipe: erro 'ja_em_equipe' com o nome dela.
create or replace function public.equipe_adicionar_jogador(p_equipe bigint, p_jogador uuid, p_mover boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_equipe text;
  v_atual bigint;
  v_atual_nome text;
begin
  perform public.equipe_exigir_staff();
  select nome into v_equipe from public.equipes where id = p_equipe;
  if not found then raise exception 'equipe_nao_encontrada' using detail = 'Equipe não encontrada.'; end if;
  if not exists (select 1 from public.profiles where id = p_jogador) then
    raise exception 'jogador_nao_encontrado' using detail = 'Jogador não encontrado.';
  end if;

  select m.equipe_id, e.nome into v_atual, v_atual_nome
    from public.equipe_membros m join public.equipes e on e.id = m.equipe_id
   where m.jogador_id = p_jogador;
  if found then
    if v_atual = p_equipe then return; end if;
    if not coalesce(p_mover, false) then
      raise exception 'ja_em_equipe' using detail = v_atual_nome;
    end if;
    delete from public.equipe_membros where jogador_id = p_jogador;
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes)
    values (auth.uid(), 'equipe_membro_removido', 'equipes', v_atual::text,
            jsonb_build_object('equipe', v_atual_nome, 'jogador_id', p_jogador,
                               'membro', public.equipe_nome_jogador(p_jogador), 'motivo', 'movido para ' || v_equipe));
    -- Equipe antiga sem nenhum membro: some.
    delete from public.equipes e where e.id = v_atual
      and not exists (select 1 from public.equipe_membros where equipe_id = v_atual);
  end if;

  insert into public.equipe_membros (equipe_id, tipo, jogador_id, adicionado_por)
  values (p_equipe, 'jogador', p_jogador, auth.uid());
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (auth.uid(), 'equipe_membro_adicionado', 'equipes', p_equipe::text,
          jsonb_build_object('equipe', v_equipe, 'jogador_id', p_jogador, 'membro', public.equipe_nome_jogador(p_jogador)));
end $$;

create or replace function public.equipe_salvar_npc(
  p_equipe bigint, p_membro bigint, p_nome text, p_avatar text, p_descricao text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_equipe text;
  v_id bigint := p_membro;
  v_nome text := btrim(coalesce(p_nome, ''));
  v_desc text := nullif(btrim(coalesce(p_descricao, '')), '');
  v_av text := nullif(btrim(coalesce(p_avatar, '')), '');
  v_antes jsonb;
begin
  perform public.equipe_exigir_staff();
  select nome into v_equipe from public.equipes where id = p_equipe;
  if not found then raise exception 'equipe_nao_encontrada' using detail = 'Equipe não encontrada.'; end if;
  if char_length(v_nome) not between 1 and 40 then
    raise exception 'dados_invalidos' using detail = 'O nome do personagem precisa ter de 1 a 40 caracteres.';
  end if;
  if v_desc is not null and char_length(v_desc) > 200 then
    raise exception 'dados_invalidos' using detail = 'A descrição pode ter até 200 caracteres.';
  end if;
  if v_av is not null and v_av !~ '^https://[^\s"''<>]{8,1900}$' then
    raise exception 'dados_invalidos' using detail = 'O link da imagem precisa começar com https://';
  end if;

  if p_membro is null then
    insert into public.equipe_membros (equipe_id, tipo, npc_nome, npc_avatar_url, npc_descricao, adicionado_por)
    values (p_equipe, 'npc', v_nome, v_av, v_desc, auth.uid()) returning id into v_id;
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
    values (auth.uid(), 'equipe_membro_adicionado', 'equipes', p_equipe::text,
            jsonb_build_object('equipe', v_equipe, 'membro', v_nome, 'npc', true));
  else
    select jsonb_build_object('membro', npc_nome, 'avatar', npc_avatar_url, 'descricao', npc_descricao)
      into v_antes from public.equipe_membros
     where id = p_membro and equipe_id = p_equipe and tipo = 'npc' for update;
    if not found then raise exception 'membro_nao_encontrado' using detail = 'Personagem não encontrado.'; end if;
    update public.equipe_membros
       set npc_nome = v_nome, npc_avatar_url = v_av, npc_descricao = v_desc
     where id = p_membro;
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
    values (auth.uid(), 'equipe_npc_editado', 'equipes', p_equipe::text,
            v_antes || jsonb_build_object('equipe', v_equipe),
            jsonb_build_object('equipe', v_equipe, 'membro', v_nome, 'avatar', v_av, 'descricao', v_desc, 'npc', true));
  end if;
  return v_id;
end $$;

create or replace function public.equipe_remover_membro(p_membro bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_m public.equipe_membros%rowtype;
  v_equipe text;
begin
  perform public.equipe_exigir_staff();
  select * into v_m from public.equipe_membros where id = p_membro for update;
  if not found then raise exception 'membro_nao_encontrado' using detail = 'Membro não encontrado.'; end if;
  select nome into v_equipe from public.equipes where id = v_m.equipe_id;
  delete from public.equipe_membros where id = p_membro;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes)
  values (auth.uid(), 'equipe_membro_removido', 'equipes', v_m.equipe_id::text,
          jsonb_build_object('equipe', v_equipe, 'jogador_id', v_m.jogador_id, 'npc', v_m.tipo = 'npc',
                             'membro', coalesce(v_m.npc_nome, public.equipe_nome_jogador(v_m.jogador_id))));
  -- Sem nenhum membro, a equipe some.
  delete from public.equipes e where e.id = v_m.equipe_id
    and not exists (select 1 from public.equipe_membros where equipe_id = v_m.equipe_id);
end $$;

revoke all on function public.equipe_exigir_staff() from public, anon;
revoke all on function public.equipe_nome_jogador(uuid) from public, anon;
revoke all on function public.equipe_criar(uuid, text) from public, anon;
revoke all on function public.equipe_renomear(bigint, text) from public, anon;
revoke all on function public.equipe_adicionar_jogador(bigint, uuid, boolean) from public, anon;
revoke all on function public.equipe_salvar_npc(bigint, bigint, text, text, text) from public, anon;
revoke all on function public.equipe_remover_membro(bigint) from public, anon;
grant execute on function public.equipe_exigir_staff() to authenticated;
grant execute on function public.equipe_nome_jogador(uuid) to authenticated;
grant execute on function public.equipe_criar(uuid, text) to authenticated;
grant execute on function public.equipe_renomear(bigint, text) to authenticated;
grant execute on function public.equipe_adicionar_jogador(bigint, uuid, boolean) to authenticated;
grant execute on function public.equipe_salvar_npc(bigint, bigint, text, text, text) to authenticated;
grant execute on function public.equipe_remover_membro(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 7) Imagens dos NPCs (upload pela staff; leitura pública)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('equipe-npc', 'equipe-npc', true, 2097152, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "equipe-npc: leitura" on storage.objects;
create policy "equipe-npc: leitura" on storage.objects for select to anon, authenticated
  using (bucket_id = 'equipe-npc');
drop policy if exists "equipe-npc: staff envia" on storage.objects;
create policy "equipe-npc: staff envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'equipe-npc' and (select public.is_moderador()));
drop policy if exists "equipe-npc: staff apaga" on storage.objects;
create policy "equipe-npc: staff apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'equipe-npc' and (select public.is_moderador()));
