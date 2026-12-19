-- 0082 · Lista da auditoria pronta para ler: quem, onde, afetado, motivo, antes/depois só do que mudou,
-- situação da compra e quem retrocedeu. 30 por página; o registro completo só é lido ao abrir.
-- auditoria_pagina (0061) continua existindo para o site antigo.
-- Precisa da 0081. Desfazer: supabase/desfazer/20261219000082_auditoria_lista_desfazer.sql

begin;

create or replace function public.auditoria_local(p_acao text, p_tabela text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_acao like 'bot\_%' or p_acao like 'squad\_%' then 'bot'
    when p_acao like 'garganta\_%' then 'garganta'
    when p_acao like 'compra\_ryo%' then 'loja_ryo'
    when p_acao like 'compra%' then 'loja'
    when p_acao like 'ryo\_item%' or p_acao like 'ryo\_secao%' then 'loja_ryo'
    when p_acao like 'combate\_%' then 'combate'
    when p_acao like 'missao\_%' then 'missoes'
    when p_acao like 'mural\_%' then 'mural'
    when p_acao like 'equipe\_%' then 'equipes'
    when p_acao in ('spin_cla', 'giro_realizado', 'cla_escolhido', 'fanmade_escolhida', 'recompensa_concedida') then 'sorteios'
    when p_tabela = 'ninja_fichas' or p_acao in ('nome_ninja_editado', 'conta_anonimizada') then 'perfil'
    when p_tabela = 'garganta_itens' then 'garganta'
    when p_tabela = 'leth_shop_stock' then 'loja_ryo'
    else 'painel' end
$$;

create or replace function public.auditoria_lista(
  p_antes timestamptz default null, p_id bigint default null, p_busca text default '', p_staff text default null,
  p_jogador uuid default null, p_de date default null, p_ate date default null, p_tipo text default null,
  p_local text default null, p_retrocedidos boolean default false, p_exportar boolean default false)
returns table (id text, created_at timestamptz, staff text, staff_id uuid, staff_avatar text, staff_cargo text,
               acao text, alvo_tabela text, alvo_id text, tipo text, local text, motivo text,
               jogador_id uuid, jogador text, antes jsonb, depois jsonb, compra jsonb, item_slug text,
               reversao jsonb, pode text)
language sql stable set search_path = '' as $$
  with filtro as (
    select lower(regexp_replace(normalize(trim(left(coalesce(p_busca, ''), 120)), NFD), U&'[\0300-\036f]', '', 'g')) as busca
  ), pagina as (
    select l.*, autor.nome as autor, a.avatar_url, a.cargo::text as cargo, lugar.local, categoria.tipo, alvo.jog
      from public.audit_log l
      left join public.profiles a on a.id = l.ator_id
      left join public.profiles j on j.id = p_jogador
      cross join filtro f
      cross join lateral (select public.auditoria_local(l.acao, l.alvo_tabela) as local) lugar
      cross join lateral (select case when l.ator_id is not null then coalesce(a.nome_ninja, 'Staff')
                                      when lugar.local = 'bot' then 'Bot Iro' else 'Sistema' end as nome) autor
      cross join lateral (select concat(l.acao, ' em ' || nullif(l.alvo_tabela, ''), ' #' || nullif(l.alvo_id, '')) as texto) descricao
      cross join lateral (
        select case
          when l.acao like 'garganta%' then 'garganta'
          when l.acao like 'combate%' then 'combate'
          when l.acao like 'missao%' or l.alvo_tabela = 'missoes' then 'missao'
          when l.acao like 'nota%' then 'nota'
          when l.acao like 'compra%' then 'compras'
          when l.acao like 'ajuste%' or l.acao like '%ajuste_ryo' or l.acao = 'extrato_ocultado' then 'saldo'
          else 'item' end as tipo
      ) categoria
      cross join lateral (
        select coalesce(
          case when l.alvo_tabela in ('profiles', 'ninja_fichas', 'player_status', 'player_vars', 'spin_clas_jogador') then l.alvo_id
               when l.alvo_tabela = 'inventario' then split_part(l.alvo_id, ':', 1) end,
          l.dados_depois ->> 'jogador', l.dados_depois ->> 'jogador_id', l.dados_antes ->> 'jogador', l.dados_antes ->> 'jogador_id',
          case when l.acao in ('compra', 'compra_ryo') or l.acao like 'missao\_%' then l.ator_id::text end) as jog
      ) alvo
     where (select public.is_staff())
       and (p_antes is null or (l.created_at, l.id) < (p_antes, p_id))
       and (p_de is null or l.created_at >= p_de::timestamp at time zone 'America/Sao_Paulo')
       and (p_ate is null or l.created_at < (p_ate + 1)::timestamp at time zone 'America/Sao_Paulo')
       and (p_staff is null or p_staff = autor.nome)
       and (p_tipo is null or p_tipo = categoria.tipo)
       and (p_local is null or p_local = lugar.local)
       and (not coalesce(p_retrocedidos, false) or exists (select 1 from public.audit_reversoes r where r.registro_id = l.id))
       and (p_jogador is null or alvo.jog = p_jogador::text or (
         alvo.jog is null and (strpos(descricao.texto, j.nome_ninja) > 0 or strpos(descricao.texto, '@' || j.discord_username) > 0)))
       and (f.busca = '' or exists (
         select 1 from unnest(array[descricao.texto, autor.nome, l.dados_antes::text, l.dados_depois::text]) campo
          where strpos(lower(regexp_replace(normalize(campo, NFD), U&'[\0300-\036f]', '', 'g')), f.busca) > 0))
     order by l.created_at desc, l.id desc
     limit case when p_exportar then 50 else 31 end
  )
  select l.id::text, l.created_at, l.autor, l.ator_id, l.avatar_url, l.cargo, l.acao, l.alvo_tabela, l.alvo_id, l.tipo, l.local,
         left(coalesce(l.dados_depois ->> 'motivo', l.dados_antes ->> 'motivo'), 300),
         pj.id, pj.nome_ninja, d.antes, d.depois, cp.compra, coalesce(cp.slug, it.slug),
         case when rv.registro_id is not null then jsonb_build_object('por', coalesce(rp.nome_ninja, 'Staff'), 'em', rv.criado_em) end,
         case when rev.tipo is null or exists (select 1 from public.audit_reversoes x where x.reversao_id = l.id) then null
              when rev.tipo = 'estorno' then case when (cp.compra ->> 'estornadas')::integer < (cp.compra ->> 'quantidade')::integer then 'estornar' end
              when rv.registro_id is not null then null
              when rev.tipo in ('saldo', 'inventario') then 'retroceder'
              when jsonb_typeof(l.dados_antes) is distinct from 'object' then null
              when exists (select 1 from public.audit_log x
                            where x.created_at = l.created_at and x.id <> l.id and x.ator_id is not distinct from l.ator_id
                              and x.acao ~ '^(missao_(aprovada|concluida)|combate_|spin_cla$|giro_|cla_escolhido|fanmade_escolhida|recompensa_|lootbox_abert)') then null
              when rev.tipo = 'exclusao' then 'restaurar'
              when exists (select 1 from unnest(public.auditoria_campos(l.alvo_tabela)) c
                            where l.dados_antes ? c and l.dados_depois ? c and l.dados_antes -> c is distinct from l.dados_depois -> c) then 'retroceder' end
    from pagina l
    left join public.profiles pj on pj.id::text = l.jog
    left join public.audit_reversoes rv on rv.registro_id = l.id
    left join public.profiles rp on rp.id = rv.ator_id
    cross join lateral (select public.auditoria_reversivel(l.acao, l.alvo_tabela) as tipo) rev
    left join lateral (
      select i.slug from public.itens i
       where i.id = substring(case when l.alvo_tabela = 'itens' then l.alvo_id else split_part(l.alvo_id, ':', 2) end
                              from '^[0-9]{1,18}$')::bigint
      union all
      select 'ryo/' || s.item_id from public.leth_shop_stock s
       where l.alvo_tabela = 'leth_shop_stock' and s.item_id = l.alvo_id and not s.excluido
    ) it on l.alvo_tabela in ('itens', 'inventario', 'leth_shop_stock')
    left join lateral (
      select jsonb_build_object('quantidade', c.quantidade, 'sryo', c.pago_sryo, 'stoken', c.pago_stoken, 'codigo', c.leth_codigo,
               'imagem', i.imagem_url, 'estornadas', case when c.estornada then c.quantidade else
                 (select coalesce(sum(e.quantidade), 0) from public.compras_estornos e where e.compra_id = c.id) end) as compra, i.slug
        from public.compras c join public.itens i on i.id = c.item_id
       where l.alvo_tabela = 'compras' and c.id = substring(l.alvo_id from '^[0-9]{1,18}$')::bigint
      union all
      select jsonb_build_object('quantidade', c.quantidade, 'ryo', c.total, 'codigo', c.leth_codigo, 'imagem', s.imagem,
               'estornadas', (select coalesce(sum(e.quantidade), 0) from public.compras_estornos e where e.compra_ryo_id = c.id)),
             case when not s.excluido then 'ryo/' || s.item_id end
        from public.compras_ryo c left join public.leth_shop_stock s on s.item_id = c.leth_item_id
       where l.alvo_tabela = 'compras_ryo' and c.id = substring(l.alvo_id from '^[0-9]{1,18}$')::bigint
    ) cp on l.alvo_tabela in ('compras', 'compras_ryo')
    cross join lateral (
      select jsonb_object_agg(k.chave, public.auditoria_legivel(k.chave, l.dados_antes -> k.chave, case when p_exportar then 1000 else 160 end))
               filter (where l.dados_antes ? k.chave) as antes,
             jsonb_object_agg(k.chave, public.auditoria_legivel(k.chave, l.dados_depois -> k.chave, case when p_exportar then 1000 else 160 end))
               filter (where l.dados_depois ? k.chave) as depois
        from (select jsonb_object_keys(case when jsonb_typeof(l.dados_antes) = 'object' then l.dados_antes else '{}' end) as chave
              union
              select jsonb_object_keys(case when jsonb_typeof(l.dados_depois) = 'object' then l.dados_depois else '{}' end)) k
       where k.chave = any (array['nome', 'titulo', 'item', 'item_nome', 'alvo_nome', 'codigo', 'missao', 'equipe', 'membro', 'boss'])
          or (jsonb_typeof(l.dados_antes) = 'object' and jsonb_typeof(l.dados_depois) = 'object'
              and k.chave not in ('id', 'updated_at', 'atualizado_em', 'atualizado_por', 'created_at')
              and l.dados_antes -> k.chave is distinct from l.dados_depois -> k.chave)
          or ((l.dados_antes is null or l.dados_depois is null) and k.chave = any (array[
                'quantidade', 'qtd', 'total', 'pago_sryo', 'pago_stoken', 'total_ryo', 'moeda', 'cupom', 'cla', 'anterior',
                'resultado', 'origem', 'recompensa', 'recompensa_valor', 'recompensa_tipo', 'entregues', 'tipo', 'texto', 'extras',
                'preco', 'preco_sryo', 'preco_stoken', 'desconto_pct', 'rotulo', 'valor', 'nome_convidado', 'nome_convidou', 'rank',
                'categoria_id', 'evento_id', 'missao_id']))
    ) d
   order by l.created_at desc, l.id desc
$$;
revoke all on function public.auditoria_local(text, text),
  public.auditoria_lista(timestamptz, bigint, text, text, uuid, date, date, text, text, boolean, boolean) from public, anon;
grant execute on function public.auditoria_local(text, text),
  public.auditoria_lista(timestamptz, bigint, text, text, uuid, date, date, text, text, boolean, boolean) to authenticated;

notify pgrst, 'reload schema';
commit;
