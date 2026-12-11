begin;

create index if not exists audit_log_criado_id_idx on public.audit_log (created_at desc, id desc);

create or replace function public.auditoria_pagina(
  p_antes timestamptz default null,
  p_id bigint default null,
  p_busca text default '',
  p_staff text default null,
  p_jogador uuid default null,
  p_de date default null,
  p_ate date default null,
  p_tipo text default null,
  p_exportar boolean default false
)
returns table (
  id text, created_at timestamptz, staff text, acao text, tipo text,
  dados_antes jsonb, dados_depois jsonb
)
language sql stable security invoker set search_path = public
as $$
  with filtro as (
    select lower(regexp_replace(normalize(trim(left(coalesce(p_busca, ''), 120)), NFD), U&'[\0300-\036f]', '', 'g')) as busca
  )
  select l.id::text, l.created_at, autor.nome, descricao.texto, categoria.tipo,
         case when p_exportar then l.dados_antes end,
         case when p_exportar then l.dados_depois end
    from public.audit_log l
    left join public.profiles a on a.id = l.ator_id
    left join public.profiles j on j.id = p_jogador
    cross join filtro f
    cross join lateral (select case when l.ator_id is null then 'Sistema' else coalesce(a.nome_ninja, 'Staff') end as nome) autor
    cross join lateral (select concat(l.acao, ' em ' || nullif(l.alvo_tabela, ''), ' #' || nullif(l.alvo_id, '')) as texto) descricao
    cross join lateral (
      select case
        when l.acao like 'garganta%' then 'garganta'
        when l.acao like 'combate%' then 'combate'
        when l.acao like 'missao%' then 'missao'
        when l.acao like 'nota%' then 'nota'
        when l.acao like 'compra%' or l.acao like '%estorno%' then 'compras'
        when l.acao like '%ryo%' then 'saldo'
        when lower(descricao.texto) ~ '(garganta|mercado negro|fenda)' then 'garganta'
        when lower(descricao.texto) ~ '(combate|boss)' then 'combate'
        when lower(descricao.texto) ~ '(miss|relato)' then 'missao'
        when lower(descricao.texto) ~ '(nota|entreg)' then 'nota'
        when lower(descricao.texto) like '%compr%' then 'compras'
        when lower(descricao.texto) ~ '(ryō|ryo|saldo|deu |retirou)' then 'saldo'
        else 'item'
      end as tipo
    ) categoria
    cross join lateral (
      select case when l.alvo_tabela in ('profiles', 'ninja_fichas') then l.alvo_id else coalesce(
        case when jsonb_typeof(l.dados_depois->'jogador') = 'string' then l.dados_depois->>'jogador' end,
        case when jsonb_typeof(l.dados_depois->'jogador_id') = 'string' then l.dados_depois->>'jogador_id' end,
        case when jsonb_typeof(l.dados_antes->'jogador') = 'string' then l.dados_antes->>'jogador' end,
        case when jsonb_typeof(l.dados_antes->'jogador_id') = 'string' then l.dados_antes->>'jogador_id' end
      ) end as id
    ) jogador
   where (select public.is_staff())
     and (p_antes is null or (l.created_at, l.id) < (p_antes, p_id))
     and (p_de is null or l.created_at >= p_de::timestamp at time zone 'America/Sao_Paulo')
     and (p_ate is null or l.created_at < (p_ate + 1)::timestamp at time zone 'America/Sao_Paulo')
     and (p_staff is null or p_staff = autor.nome)
     and (p_tipo is null or p_tipo = categoria.tipo)
     and (p_jogador is null or jogador.id = p_jogador::text or (
       jogador.id is null and (strpos(descricao.texto, j.nome_ninja) > 0 or strpos(descricao.texto, '@' || j.discord_username) > 0)
     ))
     and (f.busca = '' or exists (
       select 1 from unnest(array[descricao.texto, autor.nome, l.dados_antes::text, l.dados_depois::text]) campo
       where strpos(lower(regexp_replace(normalize(campo, NFD), U&'[\0300-\036f]', '', 'g')), f.busca) > 0
     ))
   order by l.created_at desc, l.id desc
   limit case when p_exportar then 50 else 31 end;
$$;

revoke execute on function public.auditoria_pagina(timestamptz,bigint,text,text,uuid,date,date,text,boolean) from public, anon;
grant execute on function public.auditoria_pagina(timestamptz,bigint,text,text,uuid,date,date,text,boolean) to authenticated;
commit;
