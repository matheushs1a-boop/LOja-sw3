begin;

create table if not exists public.squad_convites (
  id bigint generated always as identity primary key,
  convidou uuid not null references public.profiles(id) on delete cascade,
  convidado uuid not null references public.profiles(id) on delete cascade,
  servidor text not null,
  equipe text not null,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null,
  status text not null default 'pendente' check (status in ('pendente', 'expirado')),
  check (convidou <> convidado and expira_em > criado_em)
);

alter table public.squad_convites enable row level security;
revoke all on public.squad_convites from public, anon, authenticated;

create index if not exists squad_convites_destino_idx
  on public.squad_convites (servidor, convidado, id desc);
create index if not exists squad_convites_expiracao_idx
  on public.squad_convites (expira_em) where status = 'pendente';

create sequence if not exists public.squad_numero;
revoke all on sequence public.squad_numero from public, anon, authenticated;

create or replace function public.iro_squad_convite(
  p_acao text,
  p_servidor text default null,
  p_autor text default null,
  p_destino text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  limite_membros constant integer := 4;
  validade_convite constant interval := interval '10 minutes';
  autor uuid;
  destino uuid;
  nome_equipe text;
  equipe_destino text;
  discord_convidou text;
  convite public.squad_convites%rowtype;
  agora timestamptz;
begin
  if p_acao is null or p_acao not in ('enviar', 'aceitar', 'recusar', 'expirar') then
    raise exception 'Ação de convite inválida';
  end if;

  -- Serializa comandos do bot, incluindo a limpeza periódica de expirados.
  perform pg_catalog.pg_advisory_xact_lock(20261209, 14);
  -- A staff também altera equipe diretamente na ficha. O lock mantém a
  -- contagem e a gravação consistentes com essas alterações concorrentes.
  if p_acao in ('enviar', 'aceitar') then
    lock table public.ninja_fichas in share row exclusive mode;
  end if;

  agora := clock_timestamp();

  with expirados as (
    update public.squad_convites set status = 'expirado'
    where status = 'pendente' and expira_em <= agora
    returning *
  )
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois, created_at)
  select convidado, 'squad_convite_expirado', 'squad_convites', id::text,
         to_jsonb(expirados), expira_em
  from expirados;

  if p_acao = 'expirar' then
    return jsonb_build_object('status', 'ok');
  end if;

  select p.id into autor from public.profiles p where p.discord_id = p_autor;
  if autor is null then
    return jsonb_build_object('status', 'autor_sem_conta');
  end if;

  if p_acao = 'enviar' then
    if p_autor = p_destino then
      return jsonb_build_object('status', 'mesma_pessoa');
    end if;
    select p.id into destino from public.profiles p where p.discord_id = p_destino;
    if destino is null then
      return jsonb_build_object('status', 'destino_sem_conta');
    end if;
  end if;

  if p_acao = 'enviar' then
    select f.equipe into equipe_destino from public.ninja_fichas f where f.jogador_id = destino;
    if equipe_destino is not null then
      return jsonb_build_object('status', 'ja_tem_equipe', 'equipe', equipe_destino);
    end if;

    select f.equipe into nome_equipe from public.ninja_fichas f where f.jogador_id = autor;
    if nome_equipe is null then
      loop
        nome_equipe := 'Time ' || nextval('public.squad_numero'::regclass);
        exit when not exists (
          select 1 from public.ninja_fichas f where lower(f.equipe) = lower(nome_equipe)
        ) and not exists (
          select 1 from public.squad_convites c where lower(c.equipe) = lower(nome_equipe)
        );
      end loop;
      insert into public.ninja_fichas (jogador_id, equipe) values (autor, nome_equipe)
      on conflict (jogador_id) do update set equipe = excluded.equipe;
      insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
      values (autor, 'squad_criado', 'ninja_fichas', autor::text,
              jsonb_build_object('equipe', nome_equipe, 'dono_id', autor));
    elsif (select count(*) from public.ninja_fichas f where lower(f.equipe) = lower(nome_equipe)) >= limite_membros then
      return jsonb_build_object('status', 'cheio', 'equipe', nome_equipe);
    end if;

    delete from public.squad_convites
    where servidor = p_servidor and convidou = autor and convidado = destino;
    insert into public.squad_convites (convidou, convidado, servidor, equipe, criado_em, expira_em)
    values (autor, destino, p_servidor, nome_equipe, agora, agora + validade_convite)
    returning * into convite;
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
    values (autor, 'squad_convite_enviado', 'squad_convites', convite.id::text, to_jsonb(convite));
    return jsonb_build_object('status', 'enviado', 'equipe', nome_equipe);
  end if;

  select c.* into convite from public.squad_convites c
  where c.servidor = p_servidor and c.convidado = autor and c.status = 'pendente'
  order by c.id desc limit 1;

  if not found then
    if exists (
      select 1 from public.squad_convites c
      where c.servidor = p_servidor and c.convidado = autor and c.status = 'expirado'
    ) then
      return jsonb_build_object('status', 'expirado');
    end if;
    return jsonb_build_object('status', 'sem_convite');
  end if;

  select p.discord_id into discord_convidou from public.profiles p where p.id = convite.convidou;

  if p_acao = 'recusar' then
    delete from public.squad_convites where id = convite.id;
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
    values (autor, 'squad_convite_recusado', 'squad_convites', convite.id::text, to_jsonb(convite) || jsonb_build_object('status', 'recusado'));
    return jsonb_build_object('status', 'recusado', 'convidou', discord_convidou);
  end if;

  select f.equipe into equipe_destino from public.ninja_fichas f where f.jogador_id = autor;
  if equipe_destino is not null then
    return jsonb_build_object('status', 'ja_tem_equipe', 'equipe', equipe_destino);
  end if;

  select f.equipe into nome_equipe from public.ninja_fichas f where f.jogador_id = convite.convidou;
  if lower(nome_equipe) is distinct from lower(convite.equipe) then
    delete from public.squad_convites where id = convite.id;
    return jsonb_build_object('status', 'equipe_mudou');
  end if;

  if (select count(*) from public.ninja_fichas f where lower(f.equipe) = lower(nome_equipe)) >= limite_membros then
    return jsonb_build_object('status', 'cheio', 'equipe', nome_equipe);
  end if;

  insert into public.ninja_fichas (jogador_id, equipe) values (autor, nome_equipe)
  on conflict (jogador_id) do update set equipe = excluded.equipe;
  -- A ficha só muda se ainda houver vaga. Só então os outros convites são cancelados.
  delete from public.squad_convites where convidado = autor;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (autor, 'squad_convite_aceito', 'squad_convites', convite.id::text, to_jsonb(convite) || jsonb_build_object('status', 'aceito'));
  return jsonb_build_object('status', 'aceito', 'equipe', nome_equipe);
end;
$$;

revoke all on function public.iro_squad_convite(text, text, text, text) from public, anon, authenticated;
grant execute on function public.iro_squad_convite(text, text, text, text) to service_role;

commit;
