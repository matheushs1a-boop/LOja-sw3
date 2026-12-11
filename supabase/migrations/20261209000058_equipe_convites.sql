-- 0058: convites de equipe entre players + busca de jogadores para todos.
--
-- - Player convida outro jogador para a própria equipe (cria a equipe se não
--   tiver). O convidado vê um balão no site e aceita ou recusa.
-- - Convites pendentes contam no limite (membros + pendentes <= máximo); o
--   trigger da 0057 confere de novo ao aceitar.
-- - Quem aceita estando em outra equipe sai dela (a antiga some se esvaziar).
-- - Membros podem renomear a própria equipe e sair dela. Adicionar direto,
--   NPCs e remover outras pessoas continuam só para a staff.
-- - Tudo grava no audit_log. Rodar depois da 0057. Pode rodar de novo.

create table if not exists public.equipe_convites (
  id             bigint generated always as identity primary key,
  equipe_id      bigint not null references public.equipes (id) on delete cascade,
  convidado_id   uuid not null references public.profiles (id) on delete cascade,
  convidado_por  uuid references public.profiles (id) on delete set null,
  status         text not null default 'pendente'
                 check (status in ('pendente', 'aceito', 'recusado', 'cancelado')),
  created_at     timestamptz not null default now(),
  respondido_em  timestamptz
);
create unique index if not exists equipe_convites_um_pendente
  on public.equipe_convites (equipe_id, convidado_id) where status = 'pendente';
create index if not exists equipe_convites_convidado_idx
  on public.equipe_convites (convidado_id) where status = 'pendente';

create or replace function public.equipe_eh_membro(p_equipe bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.equipe_membros where equipe_id = p_equipe and jogador_id = (select auth.uid()));
$$;
revoke all on function public.equipe_eh_membro(bigint) from public, anon;
grant execute on function public.equipe_eh_membro(bigint) to authenticated;

create or replace function public.equipe_eh_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_moderador() or public.is_staff();
$$;
revoke all on function public.equipe_eh_staff() from public, anon;
grant execute on function public.equipe_eh_staff() to authenticated;

-- RLS: só quem participa enxerga o convite. Escrita só pelas RPCs.
alter table public.equipe_convites enable row level security;
drop policy if exists "equipe_convites: envolvidos leem" on public.equipe_convites;
create policy "equipe_convites: envolvidos leem" on public.equipe_convites for select to authenticated
  using (convidado_id = (select auth.uid()) or convidado_por = (select auth.uid())
         or (select public.equipe_eh_membro(equipe_id)) or (select public.equipe_eh_staff()));
revoke all on public.equipe_convites from public, anon;
grant select on public.equipe_convites to authenticated;

-- ---------------------------------------------------------------------------
-- Busca de jogadores (qualquer logado): nome ninja, login, apelido e nome do
-- Discord. Vazio = primeiros da lista. Só nome, login e avatar.
-- ---------------------------------------------------------------------------
create or replace function public.equipe_buscar_jogadores(p_termo text default '')
returns table(id uuid, nome text, discord text, apelido text, avatar_url text, equipe_nome text)
language sql stable security definer set search_path = '' as $$
  with t as (select lower(btrim(regexp_replace(coalesce(p_termo, ''), '^@', ''))) as q)
  select p.id, p.nome_ninja, nullif(p.discord_username, ''),
         coalesce(nullif(p.discord_nick, ''), nullif(p.discord_global_name, '')),
         coalesce(nullif(ps.fotodorgshinobi, ''), p.avatar_url),
         e.nome
    from public.profiles p
    cross join t
    left join public.player_status ps on ps.user_id = p.discord_id
    left join public.equipe_membros m on m.jogador_id = p.id
    left join public.equipes e on e.id = m.equipe_id
   where (select auth.uid()) is not null
     and p.discord_id is not null
     and (t.q = ''
          or strpos(lower(p.nome_ninja), t.q) > 0
          or strpos(lower(coalesce(p.discord_username, '')), t.q) > 0
          or strpos(lower(coalesce(p.discord_nick, '')), t.q) > 0
          or strpos(lower(coalesce(p.discord_global_name, '')), t.q) > 0)
   order by
     (t.q <> '' and (lower(coalesce(p.discord_username, '')) like t.q || '%'
                     or lower(p.nome_ninja) like t.q || '%'
                     or lower(coalesce(p.discord_nick, '')) like t.q || '%')) desc,
     lower(coalesce(nullif(p.discord_username, ''), p.nome_ninja))
   limit 20;
$$;
revoke all on function public.equipe_buscar_jogadores(text) from public, anon;
grant execute on function public.equipe_buscar_jogadores(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Renomear: staff ou membro da equipe (substitui a da 0057).
-- ---------------------------------------------------------------------------
create or replace function public.equipe_renomear(p_equipe bigint, p_nome text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_antes text;
  v_nome text := btrim(coalesce(p_nome, ''));
begin
  if not (public.equipe_eh_staff() or public.equipe_eh_membro(p_equipe)) then
    raise exception 'sem_permissao' using detail = 'Só a staff ou quem é da equipe pode mudar o nome.';
  end if;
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

-- ---------------------------------------------------------------------------
-- Convidar (player): para a própria equipe; cria a equipe se não tiver.
-- ---------------------------------------------------------------------------
create or replace function public.equipe_convidar(p_jogador uuid, p_nome_equipe text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_equipe bigint;
  v_nome text;
  v_ocupadas integer;
  v_id bigint;
begin
  if v_uid is null then raise exception 'nao_autenticado' using detail = 'Entre com o Discord.'; end if;
  if p_jogador = v_uid then raise exception 'dados_invalidos' using detail = 'Você já está na sua equipe.'; end if;
  if not exists (select 1 from public.profiles where id = p_jogador) then
    raise exception 'jogador_nao_encontrado' using detail = 'Jogador não encontrado.';
  end if;

  select equipe_id into v_equipe from public.equipe_membros where jogador_id = v_uid;
  if not found then
    v_nome := left(coalesce(nullif(btrim(p_nome_equipe), ''),
                   'Equipe de ' || (select split_part(nome_ninja, ' ', 1) from public.profiles where id = v_uid)), 40);
    insert into public.equipes (nome, criado_por) values (v_nome, v_uid) returning id into v_equipe;
    insert into public.equipe_membros (equipe_id, tipo, jogador_id, adicionado_por)
    values (v_equipe, 'jogador', v_uid, v_uid);
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
    values (v_uid, 'equipe_criada', 'equipes', v_equipe::text,
            jsonb_build_object('equipe', v_nome, 'jogador_id', v_uid, 'membro', public.equipe_nome_jogador(v_uid)));
  end if;
  perform 1 from public.equipes where id = v_equipe for update;
  select nome into v_nome from public.equipes where id = v_equipe;

  if exists (select 1 from public.equipe_membros where equipe_id = v_equipe and jogador_id = p_jogador) then
    raise exception 'ja_na_equipe' using detail = 'Esse jogador já está na sua equipe.';
  end if;
  if exists (select 1 from public.equipe_convites
              where equipe_id = v_equipe and convidado_id = p_jogador and status = 'pendente') then
    raise exception 'ja_convidado' using detail = 'Esse jogador já tem um convite pendente da sua equipe.';
  end if;
  select (select count(*) from public.equipe_membros where equipe_id = v_equipe)
       + (select count(*) from public.equipe_convites where equipe_id = v_equipe and status = 'pendente')
    into v_ocupadas;
  if v_ocupadas >= public.equipe_max_membros() then
    raise exception 'equipe_cheia'
      using detail = format('A equipe já tem %s vagas ocupadas (contando convites pendentes).', public.equipe_max_membros());
  end if;

  insert into public.equipe_convites (equipe_id, convidado_id, convidado_por)
  values (v_equipe, p_jogador, v_uid) returning id into v_id;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, 'equipe_convite_enviado', 'equipes', v_equipe::text,
          jsonb_build_object('equipe', v_nome, 'jogador_id', p_jogador, 'membro', public.equipe_nome_jogador(p_jogador)));
  return v_id;
end $$;

-- Aceitar ou recusar (só o convidado).
create or replace function public.equipe_convite_responder(p_convite bigint, p_aceitar boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_c public.equipe_convites%rowtype;
  v_equipe text;
  v_antiga bigint;
  v_antiga_nome text;
begin
  select * into v_c from public.equipe_convites where id = p_convite for update;
  if not found or v_c.convidado_id is distinct from v_uid then
    raise exception 'convite_nao_encontrado' using detail = 'Convite não encontrado.';
  end if;
  if v_c.status <> 'pendente' then
    raise exception 'convite_respondido' using detail = 'Esse convite já foi respondido ou cancelado.';
  end if;
  select nome into v_equipe from public.equipes where id = v_c.equipe_id;

  if not coalesce(p_aceitar, false) then
    update public.equipe_convites set status = 'recusado', respondido_em = now() where id = p_convite;
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
    values (v_uid, 'equipe_convite_recusado', 'equipes', v_c.equipe_id::text,
            jsonb_build_object('equipe', v_equipe, 'jogador_id', v_uid, 'membro', public.equipe_nome_jogador(v_uid)));
    return;
  end if;

  select m.equipe_id, e.nome into v_antiga, v_antiga_nome
    from public.equipe_membros m join public.equipes e on e.id = m.equipe_id where m.jogador_id = v_uid;
  if found and v_antiga <> v_c.equipe_id then
    delete from public.equipe_membros where jogador_id = v_uid;
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes)
    values (v_uid, 'equipe_membro_removido', 'equipes', v_antiga::text,
            jsonb_build_object('equipe', v_antiga_nome, 'jogador_id', v_uid,
                               'membro', public.equipe_nome_jogador(v_uid), 'motivo', 'aceitou convite de ' || v_equipe));
    delete from public.equipes e where e.id = v_antiga
      and not exists (select 1 from public.equipe_membros where equipe_id = v_antiga);
  end if;

  -- O convite dele ocupava uma vaga: marca antes para o trigger contar só membros.
  update public.equipe_convites set status = 'aceito', respondido_em = now() where id = p_convite;
  if not exists (select 1 from public.equipe_membros where equipe_id = v_c.equipe_id and jogador_id = v_uid) then
    insert into public.equipe_membros (equipe_id, tipo, jogador_id, adicionado_por)
    values (v_c.equipe_id, 'jogador', v_uid, v_c.convidado_por);
  end if;
  -- Outros convites pendentes dele ficam sem efeito.
  update public.equipe_convites set status = 'cancelado', respondido_em = now()
   where convidado_id = v_uid and status = 'pendente';
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, 'equipe_membro_adicionado', 'equipes', v_c.equipe_id::text,
          jsonb_build_object('equipe', v_equipe, 'jogador_id', v_uid,
                             'membro', public.equipe_nome_jogador(v_uid), 'via', 'convite'));
end $$;

-- Cancelar convite: quem convidou, membro da equipe ou staff.
create or replace function public.equipe_convite_cancelar(p_convite bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_c public.equipe_convites%rowtype;
begin
  select * into v_c from public.equipe_convites where id = p_convite for update;
  if not found then raise exception 'convite_nao_encontrado' using detail = 'Convite não encontrado.'; end if;
  if not (v_c.convidado_por = auth.uid() or public.equipe_eh_membro(v_c.equipe_id) or public.equipe_eh_staff()) then
    raise exception 'sem_permissao' using detail = 'Você não pode cancelar esse convite.';
  end if;
  if v_c.status <> 'pendente' then return; end if;
  update public.equipe_convites set status = 'cancelado', respondido_em = now() where id = p_convite;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes)
  values (auth.uid(), 'equipe_convite_cancelado', 'equipes', v_c.equipe_id::text,
          jsonb_build_object('jogador_id', v_c.convidado_id, 'membro', public.equipe_nome_jogador(v_c.convidado_id)));
end $$;

-- Sair da própria equipe.
create or replace function public.equipe_sair()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_m public.equipe_membros%rowtype;
  v_equipe text;
begin
  select * into v_m from public.equipe_membros where jogador_id = v_uid for update;
  if not found then raise exception 'sem_equipe' using detail = 'Você não está em nenhuma equipe.'; end if;
  select nome into v_equipe from public.equipes where id = v_m.equipe_id;
  delete from public.equipe_membros where id = v_m.id;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes)
  values (v_uid, 'equipe_membro_removido', 'equipes', v_m.equipe_id::text,
          jsonb_build_object('equipe', v_equipe, 'jogador_id', v_uid,
                             'membro', public.equipe_nome_jogador(v_uid), 'motivo', 'saiu da equipe'));
  -- Sem nenhum jogador real, a equipe (e os NPCs/convites dela) some.
  delete from public.equipes e where e.id = v_m.equipe_id
    and not exists (select 1 from public.equipe_membros where equipe_id = v_m.equipe_id and tipo = 'jogador');
end $$;

-- Convites pendentes para mim (balão do site).
create or replace function public.equipe_meus_convites()
returns table(id bigint, equipe_id bigint, equipe_nome text, membros integer,
              convidou_nome text, convidou_avatar text, minha_equipe text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, e.id, e.nome,
         (select count(*)::int from public.equipe_membros where equipe_id = e.id),
         coalesce(nullif(p.discord_username, ''), p.nome_ninja),
         coalesce(nullif(ps.fotodorgshinobi, ''), p.avatar_url),
         (select e2.nome from public.equipe_membros m2 join public.equipes e2 on e2.id = m2.equipe_id
           where m2.jogador_id = (select auth.uid())),
         c.created_at
    from public.equipe_convites c
    join public.equipes e on e.id = c.equipe_id
    left join public.profiles p on p.id = c.convidado_por
    left join public.player_status ps on ps.user_id = p.discord_id
   where c.convidado_id = (select auth.uid()) and c.status = 'pendente'
   order by c.created_at;
$$;

-- Convites pendentes de uma equipe (para quem é da equipe ou staff).
create or replace function public.equipe_convites_da_equipe(p_equipe bigint)
returns table(id bigint, jogador_id uuid, nome text, discord text, avatar_url text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.convidado_id, p.nome_ninja, nullif(p.discord_username, ''),
         coalesce(nullif(ps.fotodorgshinobi, ''), p.avatar_url), c.created_at
    from public.equipe_convites c
    join public.profiles p on p.id = c.convidado_id
    left join public.player_status ps on ps.user_id = p.discord_id
   where c.equipe_id = p_equipe and c.status = 'pendente'
     and (public.equipe_eh_membro(p_equipe) or public.equipe_eh_staff())
   order by c.created_at;
$$;

revoke all on function public.equipe_convidar(uuid, text) from public, anon;
revoke all on function public.equipe_convite_responder(bigint, boolean) from public, anon;
revoke all on function public.equipe_convite_cancelar(bigint) from public, anon;
revoke all on function public.equipe_sair() from public, anon;
revoke all on function public.equipe_meus_convites() from public, anon;
revoke all on function public.equipe_convites_da_equipe(bigint) from public, anon;
grant execute on function public.equipe_convidar(uuid, text) to authenticated;
grant execute on function public.equipe_convite_responder(bigint, boolean) to authenticated;
grant execute on function public.equipe_convite_cancelar(bigint) to authenticated;
grant execute on function public.equipe_sair() to authenticated;
grant execute on function public.equipe_meus_convites() to authenticated;
grant execute on function public.equipe_convites_da_equipe(bigint) to authenticated;

