-- =====================================================================
-- Loja SW3 — 0027: CRUD completo para a staff
--   * Técnicas: suporte completo para editar/criar/apagar técnicas novas
--     e já existentes (importação do catálogo estático para item_tecnicas),
--     abas livres, comando, condições, requisitos, detalhes e mídia externa
--     ou enviada para o bucket item-midia.
--   * Itens: edição completa de todos os campos (inclusive imagem, desconto,
--     limite por jogador, evento e itens sem código Iro) e exclusão segura.
--   * Eventos: campos visuais e informativos completos na página /eventos.
--   * Cupons: exclusão segura preservando histórico de compras.
-- =====================================================================

begin;

-- ---------- 1. Técnicas completas (item_tecnicas + itens.tecnicas_gerenciadas) ----------

alter table public.itens
  add column if not exists tecnicas_gerenciadas boolean not null default false;

comment on column public.itens.tecnicas_gerenciadas is
  'Quando true, a página do item usa exclusivamente item_tecnicas (já importadas/editadas pela staff) e não duplica o JSON estático do catálogo.';

-- Funções de validação ampliadas para comportar golpes existentes do bot e novas técnicas
create or replace function public.stats_validos(p jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select p is not null
     and jsonb_typeof(p) = 'array'
     and jsonb_array_length(p) <= 6
     and not exists (
       select 1 from jsonb_array_elements(p) e
       where jsonb_typeof(e) <> 'object'
          or (select count(*) from jsonb_object_keys(e)) <> 2
          or jsonb_typeof(e -> 'rotulo') is distinct from 'string'
          or jsonb_typeof(e -> 'valor')  is distinct from 'string'
          or char_length(btrim(e ->> 'rotulo')) not between 1 and 30
          or char_length(btrim(e ->> 'valor'))  not between 1 and 80
     )
$$;

create or replace function public.tags_validas(p text[])
returns boolean language sql immutable set search_path = '' as $$
  select p is not null
     and coalesce(array_ndims(p), 1) = 1
     and coalesce(array_length(p, 1), 0) <= 12
     and array_position(p, null) is null
     and not exists (select 1 from unnest(p) t where char_length(btrim(t)) not between 1 and 40)
     and (select count(distinct lower(btrim(t))) from unnest(p) t) = coalesce(array_length(p, 1), 0)
$$;

-- Remove constraints rígidas antigas de item_tecnicas (se existirem) para ampliar com segurança
do $$
declare
  v_con record;
begin
  for v_con in
    select conname
      from pg_constraint
     where conrelid = 'public.item_tecnicas'::regclass
       and contype = 'c'
       and (
         pg_get_constraintdef(oid) ilike '%aba in (%'
         or pg_get_constraintdef(oid) ilike '%char_length(nome)%'
         or pg_get_constraintdef(oid) ilike '%char_length(descricao)%'
         or pg_get_constraintdef(oid) ilike '%(midia_path is null) = (midia_tipo is null)%'
         or pg_get_constraintdef(oid) ilike '%char_length(btrim(descricao)) >= 3%'
       )
  loop
    execute format('alter table public.item_tecnicas drop constraint %I', v_con.conname);
  end loop;
end $$;

alter table public.item_tecnicas
  add column if not exists aba_rotulo  text,
  add column if not exists comando     text,
  add column if not exists condicoes   text,
  add column if not exists requisitos  text[] not null default '{}',
  add column if not exists detalhes    text,
  add column if not exists midia_url   text;

alter table public.item_tecnicas
  drop constraint if exists item_tecnicas_aba_len,
  drop constraint if exists item_tecnicas_aba_rotulo_len,
  drop constraint if exists item_tecnicas_nome_len,
  drop constraint if exists item_tecnicas_descricao_len,
  drop constraint if exists item_tecnicas_comando_len,
  drop constraint if exists item_tecnicas_condicoes_len,
  drop constraint if exists item_tecnicas_detalhes_len,
  drop constraint if exists item_tecnicas_midia_url_chk,
  drop constraint if exists item_tecnicas_midia_coerencia;

alter table public.item_tecnicas
  add constraint item_tecnicas_aba_len check (char_length(btrim(aba)) between 1 and 32),
  add constraint item_tecnicas_aba_rotulo_len check (aba_rotulo is null or char_length(btrim(aba_rotulo)) between 1 and 40),
  add constraint item_tecnicas_nome_len check (char_length(btrim(nome)) between 2 and 100),
  add constraint item_tecnicas_descricao_len check (char_length(btrim(descricao)) between 1 and 4000),
  add constraint item_tecnicas_comando_len check (comando is null or char_length(btrim(comando)) between 1 and 60),
  add constraint item_tecnicas_condicoes_len check (condicoes is null or char_length(btrim(condicoes)) <= 300),
  add constraint item_tecnicas_detalhes_len check (detalhes is null or char_length(detalhes) <= 8000),
  add constraint item_tecnicas_midia_url_chk check (midia_url is null or midia_url ~ '^https://.+'),
  add constraint item_tecnicas_midia_coerencia check (
    (midia_path is null and midia_url is null and midia_tipo is null)
    or (midia_tipo in ('imagem', 'video') and (midia_path is not null or midia_url is not null))
  );

-- Importa as técnicas do catálogo estático para o banco e ativa gestão completa da staff.
-- Retorna os IDs inseridos na mesma ordem do array p_tecnicas.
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
  if not public.is_staff() then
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

-- Restaura as técnicas do catálogo estático (remove customizações da staff neste item)
create or replace function public.staff_restaurar_tecnicas_estilo(p_item_id bigint)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_staff() then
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

-- ---------- 2. Itens da loja: salvar completo e excluir seguro ----------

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
  if not public.is_staff() then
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

create or replace function public.staff_excluir_item(p_id bigint)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_codigo text;
  v_staff  text;
begin
  if not public.is_staff() then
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

-- ---------- 3. Cupons: exclusão segura ----------

create or replace function public.staff_excluir_cupom(p_id bigint)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode excluir cupons.';
  end if;

  perform 1 from public.cupons where id = p_id for update;
  if not found then
    raise exception 'cupom_nao_encontrado' using detail = 'Cupom não encontrado.';
  end if;

  if exists (select 1 from public.compras where cupom_id = p_id)
     or exists (select 1 from public.cupom_usos where cupom_id = p_id) then
    update public.cupons set ativo = false where id = p_id;
    return false;
  end if;

  delete from public.cupons where id = p_id;
  return true;
end;
$$;

-- ---------- 4. Eventos: colunas visuais e informativas extras ----------

alter table public.eventos
  add column if not exists recompensa text check (recompensa is null or char_length(btrim(recompensa)) <= 120),
  add column if not exists requisito  text check (requisito is null or char_length(btrim(requisito)) <= 120),
  add column if not exists local_rp   text check (local_rp is null or char_length(btrim(local_rp)) <= 120),
  add column if not exists detalhes   text check (detalhes is null or char_length(detalhes) <= 4000),
  add column if not exists kanji      text check (kanji is null or char_length(btrim(kanji)) <= 4),
  add column if not exists thumb      text check (thumb is null or thumb in ('coral','azul','torii','floresta','ouro','noite','custom')),
  add column if not exists thumb_img  text check (thumb_img is null or thumb_img ~ '^(https://|/).+');

-- ---------- 5. Permissões das novas RPCs ----------

revoke execute on function
  public.staff_importar_tecnicas_estilo(bigint, jsonb),
  public.staff_restaurar_tecnicas_estilo(bigint),
  public.staff_salvar_item_completo(bigint, text, text, text, text, public.raridade, integer, integer, smallint, integer, bigint, text, text, boolean),
  public.staff_excluir_item(bigint),
  public.staff_excluir_cupom(bigint)
from public, anon, authenticated;

grant execute on function
  public.staff_importar_tecnicas_estilo(bigint, jsonb),
  public.staff_restaurar_tecnicas_estilo(bigint),
  public.staff_salvar_item_completo(bigint, text, text, text, text, public.raridade, integer, integer, smallint, integer, bigint, text, text, boolean),
  public.staff_excluir_item(bigint),
  public.staff_excluir_cupom(bigint)
to authenticated;

commit;
