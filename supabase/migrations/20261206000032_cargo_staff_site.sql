-- 0032 · Cargo "staff" (cargo MOD do Discord).
--
-- O staff edita partes do site (itens, eventos, mural, fichas, Arquivo Shinobi)
-- e dá recompensas (S Ryō, S Token, itens), mas NÃO entra no painel /admin:
-- Garganta, missões, auditoria, cupons, combate, notas e cargos continuam em
-- public.is_staff() (só ADM/DONO). A nova public.is_moderador() = ADM, DONO ou staff.
--
-- Políticas RLS são permissivas (somam com OR), então as novas só acrescentam
-- acesso ao staff e não mudam o que ADM/DONO já podiam.

alter type public.cargo add value if not exists 'staff';

-- Compara como texto para não usar o valor novo do enum na mesma transação.
create or replace function public.is_moderador()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select cargo::text in ('admin', 'dono', 'staff') from public.profiles where id = auth.uid()), false)
$$;
revoke all on function public.is_moderador() from public;
grant execute on function public.is_moderador() to authenticated, anon;

-- mural_moderar: mesma regra de antes, agora aceitando o cargo staff.
create or replace function public.mural_moderar(p_post bigint, p_status public.mural_status default null, p_fixado boolean default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_antes public.mural_posts%rowtype;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode moderar o mural.';
  end if;
  select * into v_antes from public.mural_posts where id = p_post for update;
  if not found then
    raise exception 'post_nao_encontrado' using detail = 'Anúncio não encontrado.';
  end if;
  update public.mural_posts
     set status = coalesce(p_status, status), fixado = coalesce(p_fixado, fixado), moderado_por = auth.uid()
   where id = p_post;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'mural_moderado', 'mural_posts', p_post::text,
          jsonb_build_object('status', v_antes.status, 'fixado', v_antes.fixado),
          jsonb_build_object('status', coalesce(p_status, v_antes.status), 'fixado', coalesce(p_fixado, v_antes.fixado)));
end $$;

-- mural_editar_staff: mesma regra de antes, agora aceitando o cargo staff.
create or replace function public.mural_editar_staff(
  p_post bigint, p_tipo public.mural_tipo, p_titulo text, p_texto text
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_antes public.mural_posts%rowtype;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode editar publicações.';
  end if;
  if p_tipo is null or p_titulo is null or p_texto is null
     or char_length(btrim(p_titulo)) not between 3 and 60
     or char_length(btrim(p_texto)) not between 3 and 400 then
    raise exception 'dados_invalidos' using detail = 'Confira o título e os detalhes.';
  end if;

  select * into v_antes from public.mural_posts
  where id = p_post and status = 'publicado' for update;
  if not found then
    raise exception 'post_nao_encontrado' using detail = 'Anúncio não encontrado.';
  end if;

  update public.mural_posts
  set tipo = p_tipo, titulo = btrim(p_titulo), texto = btrim(p_texto)
  where id = p_post;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'mural_editado', 'mural_posts', p_post::text,
    jsonb_build_object('tipo', v_antes.tipo, 'titulo', v_antes.titulo, 'texto', v_antes.texto),
    jsonb_build_object('tipo', p_tipo, 'titulo', btrim(p_titulo), 'texto', btrim(p_texto)));
end;
$$;

-- mural_publicar: mesma regra de antes, agora aceitando o cargo staff.
create or replace function public.mural_publicar(p_tipo public.mural_tipo, p_titulo text, p_texto text)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_staff  boolean := public.is_moderador();
  v_status public.mural_status;
  v_id     bigint;
  v_tit    text := trim(coalesce(p_titulo, ''));
  v_txt    text := trim(coalesce(p_texto, ''));
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord para anunciar.';
  end if;
  if p_tipo = 'aviso' and not v_staff then
    raise exception 'sem_permissao' using detail = 'Só a staff pode publicar avisos.';
  end if;
  if char_length(v_tit) < 3 then
    raise exception 'titulo_obrigatorio' using detail = 'Dê um título ao anúncio (mínimo 3 caracteres).';
  end if;
  if char_length(v_txt) < 3 then
    raise exception 'texto_obrigatorio' using detail = 'Escreva os detalhes do anúncio.';
  end if;
  -- Conta inclusive posts apagados/removidos para impedir burlar o limite de 5/hora
  if not v_staff and (select count(*) from public.mural_posts
                       where autor_id = v_uid and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'limite_de_posts' using detail = 'Você publicou muitos anúncios. Tente de novo em uma hora.';
  end if;

  v_status := case
    when v_staff then 'publicado'
    when (select mural_requer_aprovacao from public.loja_config) then 'pendente'
    else 'publicado' end;

  insert into public.mural_posts (autor_id, tipo, titulo, texto, status)
  values (v_uid, p_tipo, left(v_tit, 60), left(v_txt, 400), v_status)
  returning id into v_id;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, 'mural_publicado', 'mural_posts', v_id::text,
          jsonb_build_object('tipo', p_tipo, 'titulo', left(v_tit, 60), 'status', v_status));
  return v_id;
end $$;

-- staff_salvar_item_completo: mesma regra de antes, agora aceitando o cargo staff.
create or replace function public.staff_salvar_item_completo(
  p_id                 bigint,
  p_codigo             text,
  p_nome               text,
  p_descricao          text,
  p_categoria          text,
  p_raridade           public.raridade,
  p_preco              integer,
  p_estoque            integer,
  p_desconto_pct       smallint default 0,
  p_limite_por_jogador integer default null,
  p_evento_id          bigint default null,
  p_icone              text default null,
  p_imagem_url         text default null,
  p_ativo              boolean default true
)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  v_id          bigint;
  v_codigo      text;
  v_categoria   public.categorias%rowtype;
  v_staff       text;
  v_icone       text;
  v_imagem_url  text;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode salvar itens.';
  end if;
  if p_nome is null or char_length(btrim(p_nome)) not between 2 and 60 then
    raise exception 'dados_invalidos' using detail = 'O nome precisa ter de 2 a 60 caracteres.';
  end if;
  if p_preco is null or p_preco not between 1 and 10000000 then
    raise exception 'dados_invalidos' using detail = 'O preço deve ficar entre 1 e 10.000.000.';
  end if;
  if p_estoque is not null and p_estoque not between 0 and 999999 then
    raise exception 'dados_invalidos' using detail = 'O estoque deve ficar entre 0 e 999.999.';
  end if;
  if p_desconto_pct is null or p_desconto_pct not between 0 and 90 then
    raise exception 'dados_invalidos' using detail = 'O desconto deve ficar entre 0 e 90%.';
  end if;
  if p_limite_por_jogador is not null and p_limite_por_jogador <= 0 then
    raise exception 'dados_invalidos' using detail = 'O limite por jogador precisa ser maior que zero.';
  end if;

  select * into v_categoria from public.categorias where nome = p_categoria;
  if not found then
    raise exception 'categoria_invalida' using detail = 'Categoria inválida.';
  end if;

  v_icone := coalesce(nullif(btrim(coalesce(p_icone, '')), ''), v_categoria.icone, 'kunai');
  v_imagem_url := nullif(btrim(coalesce(p_imagem_url, '')), '');
  if v_imagem_url is not null and v_imagem_url !~ '^(https://|/).+' then
    raise exception 'dados_invalidos' using detail = 'A imagem precisa começar com https:// ou /.';
  end if;

  if p_evento_id is not null and not exists (select 1 from public.eventos where id = p_evento_id) then
    raise exception 'dados_invalidos' using detail = 'Evento selecionado não encontrado.';
  end if;

  begin
    v_staff := public.iro_discord_id(auth.uid());
  exception when others then
    v_staff := auth.uid()::text;
  end;

  if p_id is null then
    v_codigo := nullif(btrim(coalesce(p_codigo, '')), '');
    if v_codigo is null or v_codigo !~ '^[0-9]{3}$' or v_codigo = '000' then
      raise exception 'codigo_invalido' using detail = 'Use um código Iro de 001 a 999.';
    end if;

    insert into public.leth_shop_stock (item_id, nome, quantidade, valor, ativo, atualizado_por)
    values (v_codigo, btrim(p_nome), coalesce(p_estoque, 0), p_preco, coalesce(p_ativo, true), v_staff)
    on conflict (item_id) do nothing;
    if not found then
      raise exception 'codigo_existente' using detail = 'Esse código já pertence a um item do Iro.';
    end if;

    insert into public.itens (
      nome, slug, categoria_id, raridade, descricao, preco, estoque,
      desconto_pct, limite_por_jogador, evento_id, icone, imagem_url, ativo, leth_item_id
    ) values (
      btrim(p_nome), public.iro_slug(v_codigo, p_nome), v_categoria.id, p_raridade,
      nullif(btrim(coalesce(p_descricao, '')), ''), p_preco, coalesce(p_estoque, 0),
      p_desconto_pct, p_limite_por_jogador, p_evento_id, v_icone, v_imagem_url,
      coalesce(p_ativo, true), v_codigo
    )
    on conflict (leth_item_id) do update set
      nome = excluded.nome,
      categoria_id = excluded.categoria_id,
      raridade = excluded.raridade,
      descricao = excluded.descricao,
      preco = excluded.preco,
      estoque = excluded.estoque,
      desconto_pct = excluded.desconto_pct,
      limite_por_jogador = excluded.limite_por_jogador,
      evento_id = excluded.evento_id,
      icone = excluded.icone,
      imagem_url = excluded.imagem_url,
      ativo = excluded.ativo
    returning id into v_id;
  else
    select leth_item_id into v_codigo from public.itens where id = p_id for update;
    if not found then
      raise exception 'item_nao_encontrado' using detail = 'Item não encontrado.';
    end if;

    if v_codigo is not null then
      update public.leth_shop_stock
         set nome = btrim(p_nome),
             valor = p_preco,
             quantidade = coalesce(p_estoque, 0),
             ativo = coalesce(p_ativo, true),
             atualizado_em = now(),
             atualizado_por = v_staff
       where item_id = v_codigo;
    end if;

    update public.itens
       set nome = btrim(p_nome),
           categoria_id = v_categoria.id,
           descricao = nullif(btrim(coalesce(p_descricao, '')), ''),
           raridade = p_raridade,
           preco = p_preco,
           estoque = case when v_codigo is not null then coalesce(p_estoque, 0) else p_estoque end,
           desconto_pct = p_desconto_pct,
           limite_por_jogador = p_limite_por_jogador,
           evento_id = p_evento_id,
           icone = v_icone,
           imagem_url = v_imagem_url,
           ativo = coalesce(p_ativo, true)
     where id = p_id
     returning id into v_id;
  end if;

  return v_id;
end;
$$;

-- staff_excluir_item: mesma regra de antes, agora aceitando o cargo staff.
create or replace function public.staff_excluir_item(p_id bigint)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_codigo text;
  v_staff  text;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode excluir itens.';
  end if;

  select leth_item_id into v_codigo from public.itens where id = p_id for update;
  if not found then
    raise exception 'item_nao_encontrado' using detail = 'Item não encontrado.';
  end if;

  begin
    v_staff := public.iro_discord_id(auth.uid());
  exception when others then
    v_staff := auth.uid()::text;
  end;

  if exists (select 1 from public.compras where item_id = p_id) then
    if v_codigo is not null then
      update public.leth_shop_stock
         set ativo = false, atualizado_em = now(), atualizado_por = v_staff
       where item_id = v_codigo;
    end if;
    update public.itens set ativo = false where id = p_id;
    return false;
  end if;

  delete from public.itens where id = p_id;
  if v_codigo is not null then
    update public.leth_shop_stock
       set ativo = false, atualizado_em = now(), atualizado_por = v_staff
     where item_id = v_codigo;
  end if;
  return true;
end;
$$;

-- staff_mudar_venda_iro: mesma regra de antes, agora aceitando o cargo staff.
create or replace function public.staff_mudar_venda_iro(p_id bigint, p_ativo boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_codigo text;
begin
  if not public.is_moderador() then raise exception 'sem_permissao'; end if;
  select leth_item_id into v_codigo from public.itens where id = p_id for update;
  if not found then raise exception 'item_nao_encontrado'; end if;
  if v_codigo is not null then
    update public.leth_shop_stock set ativo = p_ativo, atualizado_em = now(),
      atualizado_por = public.iro_discord_id(auth.uid()) where item_id = v_codigo;
  end if;
  update public.itens set ativo = p_ativo where id = p_id;
end;
$$;

-- item_reordenar: mesma regra de antes, agora aceitando o cargo staff.
create or replace function public.item_reordenar(p_tabela text, p_item_id bigint, p_ids bigint[])
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_total  integer;
  v_abas   integer;
  v_n      integer := coalesce(array_length(p_ids, 1), 0);
  v_upd    integer;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode reordenar.';
  end if;
  if p_tabela not in ('item_notas', 'item_tecnicas') then
    raise exception 'tabela_invalida' using detail = 'Tabela inválida.';
  end if;
  if v_n = 0 or array_position(p_ids, null) is not null
     or (select count(distinct x) from unnest(p_ids) x) <> v_n then
    raise exception 'lista_invalida' using detail = 'Lista de ordem inválida. Recarregue a página.';
  end if;

  if p_tabela = 'item_notas' then
    select count(*) filter (where id = any (p_ids)), count(*) into v_upd, v_total
      from public.item_notas where item_id = p_item_id;
    v_abas := 1;
  else
    select count(distinct aba) into v_abas from public.item_tecnicas where item_id = p_item_id and id = any (p_ids);
    select count(*) into v_total from public.item_tecnicas
     where item_id = p_item_id
       and aba = (select aba from public.item_tecnicas where id = p_ids[1] and item_id = p_item_id);
    select count(*) into v_upd from public.item_tecnicas where item_id = p_item_id and id = any (p_ids);
  end if;
  if v_abas <> 1 or v_upd <> v_n or v_total <> v_n then
    raise exception 'lista_desatualizada' using detail = 'A lista mudou enquanto você editava. Recarregue a página.';
  end if;

  perform set_config('sw3.reordenando', '1', true);
  execute format(
    'update public.%I t set ordem = x.pos - 1
       from unnest($1) with ordinality as x(id, pos)
      where t.id = x.id and t.item_id = $2', p_tabela)
  using p_ids, p_item_id;
  get diagnostics v_upd = row_count;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (auth.uid(), 'reordenar', p_tabela, p_item_id::text, jsonb_build_object('ids', p_ids));
  return v_upd;
end $$;

-- staff_importar_tecnicas_estilo: mesma regra de antes, agora aceitando o cargo staff.
create or replace function public.staff_importar_tecnicas_estilo(
  p_item_id bigint,
  p_tecnicas jsonb
)
returns bigint[] language plpgsql security definer set search_path = ''
as $$
declare
  v_ja_gerenciada boolean;
  v_item jsonb;
  v_ordem integer := 0;
  v_ids bigint[] := '{}';
  v_novo_id bigint;
  v_tags text[];
  v_reqs text[];
  v_stats jsonb;
  v_aba text;
  v_aba_rotulo text;
  v_tipo text;
  v_nome text;
  v_desc text;
  v_midia_url text;
  v_midia_tipo text;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode gerenciar técnicas.';
  end if;

  select tecnicas_gerenciadas into v_ja_gerenciada
    from public.itens where id = p_item_id for update;
  if not found then
    raise exception 'item_nao_encontrado' using detail = 'Item não encontrado.';
  end if;

  if v_ja_gerenciada then
    return v_ids;
  end if;

  if p_tecnicas is not null and jsonb_typeof(p_tecnicas) = 'array' then
    for v_item in select value from jsonb_array_elements(p_tecnicas)
    loop
      v_aba := left(coalesce(nullif(btrim(v_item ->> 'aba'), ''), 'base'), 32);
      v_aba_rotulo := nullif(left(btrim(coalesce(v_item ->> 'abaRotulo', '')), 40), '');
      v_tipo := coalesce(v_item ->> 'tipo', 'especial');
      if v_tipo not in ('basico', 'especial', 'variante', 'passiva', 'combo', 'ultimate') then
        v_tipo := 'especial';
      end if;
      v_nome := left(coalesce(nullif(btrim(v_item ->> 'nome'), ''), 'Técnica'), 100);
      if char_length(btrim(v_nome)) < 2 then v_nome := 'Técnica ' || btrim(v_nome); end if;
      v_desc := left(coalesce(nullif(btrim(v_item ->> 'descricao'), ''), 'Sem descrição.'), 4000);

      v_midia_url := nullif(btrim(coalesce(v_item ->> 'midiaUrl', '')), '');
      if v_midia_url is not null and v_midia_url !~ '^https://.+' then
        v_midia_url := null;
      end if;
      v_midia_tipo := case
        when v_midia_url is null then null
        when lower(v_midia_url) ~ '\.(mp4|webm)(\?.*)?$' then 'video'
        else 'imagem'
      end;

      select coalesce(array_agg(t), '{}') into v_tags
      from (
        select distinct on (lower(btrim(x))) left(btrim(x), 40) as t
        from jsonb_array_elements_text(coalesce(v_item -> 'tags', '[]'::jsonb)) as x
        where char_length(btrim(x)) between 1 and 40
        limit 12
      ) s;

      select coalesce(array_agg(r), '{}') into v_reqs
      from (
        select left(btrim(x), 80) as r
        from jsonb_array_elements_text(coalesce(v_item -> 'requisitos', '[]'::jsonb)) as x
        where char_length(btrim(x)) >= 1
        limit 8
      ) s;

      select coalesce(jsonb_agg(jsonb_build_object(
        'rotulo', left(btrim(e ->> 'rotulo'), 30),
        'valor',  left(btrim(e ->> 'valor'), 80)
      )), '[]'::jsonb) into v_stats
      from (
        select e
        from jsonb_array_elements(coalesce(v_item -> 'stats', '[]'::jsonb)) e
        where jsonb_typeof(e) = 'object'
          and char_length(btrim(coalesce(e ->> 'rotulo', ''))) between 1 and 30
          and char_length(btrim(coalesce(e ->> 'valor', '')))  between 1 and 80
        limit 6
      ) s;

      insert into public.item_tecnicas (
        item_id, aba, aba_rotulo, nome, tipo, descricao,
        comando, condicoes, requisitos, detalhes,
        midia_url, midia_tipo, tags, stats, ordem
      ) values (
        p_item_id,
        v_aba,
        v_aba_rotulo,
        v_nome,
        v_tipo,
        v_desc,
        nullif(left(btrim(coalesce(v_item ->> 'comando', '')), 60), ''),
        nullif(left(btrim(coalesce(v_item ->> 'condicoes', '')), 300), ''),
        v_reqs,
        nullif(left(coalesce(v_item ->> 'detalhes', ''), 8000), ''),
        v_midia_url,
        v_midia_tipo,
        v_tags,
        v_stats,
        least(v_ordem, 32767)
      )
      returning id into v_novo_id;

      v_ids := array_append(v_ids, v_novo_id);
      v_ordem := v_ordem + 1;
    end loop;
  end if;

  update public.itens set tecnicas_gerenciadas = true where id = p_item_id;
  return v_ids;
end;
$$;

-- staff_restaurar_tecnicas_estilo: mesma regra de antes, agora aceitando o cargo staff.
create or replace function public.staff_restaurar_tecnicas_estilo(p_item_id bigint)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode restaurar técnicas.';
  end if;
  perform 1 from public.itens where id = p_item_id for update;
  if not found then
    raise exception 'item_nao_encontrado' using detail = 'Item não encontrado.';
  end if;
  delete from public.item_tecnicas where item_id = p_item_id;
  update public.itens set tecnicas_gerenciadas = false where id = p_item_id;
end;
$$;

-- vitrine_iro: mesma regra de antes, agora aceitando o cargo staff.
create or replace function public.vitrine_iro()
returns table (item_id bigint, valor integer, quantidade integer, a_venda boolean)
language sql stable security definer set search_path = ''
as $$
  select i.id,
         coalesce(s.valor, 0),
         greatest(0, coalesce(s.quantidade, 0)),
         coalesce(s.ativo, false)
  from public.itens i
  left join public.leth_shop_stock s on s.item_id = i.leth_item_id
  where i.ativo or (select public.is_moderador());
$$;

-- ajustar_ryo: mesma regra de antes, agora aceitando o cargo staff.
create or replace function public.ajustar_ryo(p_jogador uuid, p_valor bigint, p_motivo text, p_moeda text default 'sryo')
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_uid         uuid := auth.uid();
  v_is_dono     boolean := public.is_dono();
  v_alvo_cargo  public.cargo;
  v_depois      numeric;
  v_teto        bigint;
  v_hoje        bigint;
  v_motivo      text := trim(coalesce(p_motivo, ''));
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode ajustar o saldo.';
  end if;
  if p_moeda is null or p_moeda not in ('sryo', 's_token') then
    raise exception 'moeda_invalida' using detail = 'Moeda inválida. Use S Ryō ou S Token.';
  end if;
  if p_valor is null or p_valor = 0 or abs(p_valor) > 10000000 then
    raise exception 'valor_invalido' using detail = 'Use um valor diferente de zero e até 10.000.000.';
  end if;
  if char_length(v_motivo) < 3 then
    raise exception 'motivo_obrigatorio' using detail = 'Diga o motivo. Ele aparece no histórico da staff.';
  end if;

  select cargo into v_alvo_cargo from public.profiles where id = p_jogador for update;
  if not found then
    raise exception 'jogador_nao_encontrado' using detail = 'Jogador não encontrado.';
  end if;
  if not v_is_dono and (p_jogador = v_uid or v_alvo_cargo in ('admin', 'dono')) then
    raise exception 'sem_permissao' using detail = 'Apenas o dono pode ajustar o saldo de membros da staff.';
  end if;
  if not public.is_staff() and v_alvo_cargo::text = 'staff' then
    raise exception 'sem_permissao' using detail = 'A staff não pode ajustar o saldo de outro membro da staff.';
  end if;

  if not v_is_dono then
    select teto_ajuste_ryo_diario into v_teto from public.loja_config where id = true;
    select coalesce(sum(abs(valor)), 0) into v_hoje
      from public.ryo_transacoes
     where autor_id = v_uid
       and tipo in ('staff_credito', 'staff_debito')
       and created_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
    if v_teto > 0 and (v_hoje + abs(p_valor)) > v_teto then
      raise exception 'teto_diario_atingido'
        using detail = format('Limite diário de ajustes de saldo (%s) atingido. Peça ao dono.', v_teto);
    end if;
  end if;

  v_depois := public.iro_creditar(p_jogador, p_moeda, p_valor);

  insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, autor_id, moeda)
  values (p_jogador, p_valor, greatest(0, trunc(v_depois))::bigint,
          case when p_valor > 0 then 'staff_credito' else 'staff_debito' end::public.transacao_tipo,
          left(v_motivo, 200), v_uid, p_moeda);
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, 'ajuste_ryo', 'player_status', p_jogador::text,
          jsonb_build_object(p_moeda, v_depois - p_valor),
          jsonb_build_object(p_moeda, v_depois, 'valor', p_valor, 'motivo', v_motivo));
  return trunc(v_depois)::bigint;
end $$;

-- inventario_ajustar: mesma regra de antes, agora aceitando o cargo staff.
create or replace function public.inventario_ajustar(
  p_jogador uuid,
  p_item    bigint,
  p_delta   integer,
  p_motivo  text
) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_item   public.itens%rowtype;
  v_stock  public.leth_shop_stock%rowtype;
  v_did    text;
  v_staff  text;
  v_chave  text;
  v_antes  integer;
  v_depois integer;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode ajustar o inventário.';
  end if;
  if p_delta is null or p_delta = 0 or abs(p_delta) > 999 then
    raise exception 'quantidade_invalida' using detail = 'Informe uma variação diferente de zero (até 999).';
  end if;
  if char_length(v_motivo) < 3 then
    raise exception 'motivo_obrigatorio' using detail = 'Informe o motivo do ajuste de inventário.';
  end if;
  if not public.is_staff() and (
    p_jogador = v_uid
    or (select cargo::text from public.profiles where id = p_jogador) in ('staff', 'admin', 'dono')
  ) then
    raise exception 'sem_permissao' using detail = 'A staff não pode dar itens para si nem para outro membro da staff.';
  end if;
  select * into v_item from public.itens where id = p_item;
  if not found or v_item.leth_item_id is null then
    raise exception 'item_indisponivel' using detail = 'Item não encontrado no catálogo do bot.';
  end if;
  v_did := public.iro_discord_id(p_jogador);
  select discord_id into v_staff from public.profiles where id = v_uid;
  v_chave := 'leth_shop_' || v_item.leth_item_id;

  perform public.iro_garantir_jogador(v_did);
  perform 1 from public.player_status where user_id = v_did for update;
  select public.iro_valor(vars ->> v_chave)::integer into v_antes from public.player_vars where user_id = v_did for update;
  v_depois := v_antes + p_delta;
  if v_depois < 0 then
    raise exception 'estoque_insuficiente' using detail = format('O jogador tem apenas %s unidade(s) deste item.', v_antes);
  end if;

  select * into v_stock from public.leth_shop_stock where item_id = v_item.leth_item_id for update;
  if not found then
    raise exception 'item_indisponivel' using detail = 'Item não encontrado no estoque do bot.';
  end if;

  if p_delta > 0 then
    if v_stock.quantidade < p_delta then
      raise exception 'sem_estoque' using detail = format('O estoque do bot tem só %s unidade(s) deste item.', v_stock.quantidade);
    end if;
    update public.leth_shop_stock
       set quantidade = quantidade - p_delta, entregues = entregues + p_delta
     where item_id = v_stock.item_id;
    perform public.iro_somar_var(v_did, 'leth_shop_entregas', 1);
  end if;
  perform public.iro_somar_var(v_did, v_chave, p_delta);

  insert into public.leth_shop_log (codigo, tipo, user_id, staff_id, item_id, item_nome, quantidade,
                                    estoque_antes, estoque_depois, obs)
  values (public.iro_codigo(), case when p_delta > 0 then 'entrega' else 'remocao' end, v_did, v_staff,
          v_stock.item_id, v_stock.nome, abs(p_delta), v_stock.quantidade,
          case when p_delta > 0 then v_stock.quantidade - p_delta else v_stock.quantidade end,
          left('Site: ' || v_motivo, 200));

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, 'inventario_ajuste', 'inventario', p_jogador::text || ':' || p_item::text,
          jsonb_build_object('quantidade', v_antes),
          jsonb_build_object('quantidade', v_depois, 'delta', p_delta, 'motivo', left(v_motivo, 200),
                             'leth_item_id', v_stock.item_id));
  return v_depois;
end $$;


-- ---------- RLS: acesso extra do staff ----------
create policy "itens: staff do site lê" on public.itens for select to authenticated
  using ((select public.is_moderador()));
create policy "itens: staff do site escreve" on public.itens for all to authenticated
  using ((select public.is_moderador())) with check ((select public.is_moderador()));

create policy "item_notas: staff do site lê" on public.item_notas for select to authenticated
  using ((select public.is_moderador()));
create policy "item_notas: staff do site escreve" on public.item_notas for all to authenticated
  using ((select public.is_moderador())) with check ((select public.is_moderador()));

create policy "item_tecnicas: staff do site lê" on public.item_tecnicas for select to authenticated
  using ((select public.is_moderador()));
create policy "item_tecnicas: staff do site escreve" on public.item_tecnicas for all to authenticated
  using ((select public.is_moderador())) with check ((select public.is_moderador()));

create policy "eventos: staff do site lê" on public.eventos for select to authenticated
  using ((select public.is_moderador()));
create policy "eventos: staff do site escreve" on public.eventos for all to authenticated
  using ((select public.is_moderador())) with check ((select public.is_moderador()));

-- O staff não edita a própria ficha (rank e missões); ADM/DONO seguem pela política antiga.
create policy "fichas: staff do site edita" on public.ninja_fichas for update to authenticated
  using ((select public.is_moderador()) and jogador_id <> (select auth.uid()))
  with check ((select public.is_moderador()) and jogador_id <> (select auth.uid()));

create policy "arquivo: staff do site inclui" on public.arquivo_shinobi for insert to authenticated
  with check ((select public.is_moderador()));
create policy "arquivo: staff do site edita" on public.arquivo_shinobi for update to authenticated
  using ((select public.is_moderador())) with check ((select public.is_moderador()));

create policy "mural: staff do site vê tudo" on public.mural_posts for select to authenticated
  using ((select public.is_moderador()));

create policy "item-midia: staff do site envia" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'item-midia'
    and (select public.is_moderador())
    and (storage.foldername(name))[1] ~ '^[0-9]+$'
  );
create policy "item-midia: staff do site altera" on storage.objects for update to authenticated
  using (bucket_id = 'item-midia' and (select public.is_moderador()));
create policy "item-midia: staff do site apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'item-midia' and (select public.is_moderador()));

-- O staff abre a ficha de qualquer jogador (fichas_publicas usa a RLS de profiles)
-- para editar a ficha e dar recompensas. Saldo e inventário continuam fora daqui.
create policy "perfil: staff do site vê todos" on public.profiles for select to authenticated
  using ((select public.is_moderador()));
