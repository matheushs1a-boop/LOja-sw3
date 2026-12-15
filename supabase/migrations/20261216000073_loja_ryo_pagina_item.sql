-- =====================================================================
-- Loja SW3 — 0073: página completa e edição dos itens da Loja de Ryō
--
-- Os itens de Ryō continuam SÓ em leth_shop_stock (moeda = 'ryo', ID 1000+ no site):
-- é dali que o bot lê a loja a cada abertura, então site e Discord mostram o mesmo.
-- Nada vai para `itens` (0068) e o gatilho itens_sem_item_ryo continua.
--
-- Novidades:
--   * ryo_item_detalhes / ryo_item_notas / ryo_item_tecnicas: descrição longa, notas e
--     técnicas ligadas ao item_id do bot (acompanham a troca de ID: on update cascade).
--   * ryo_item_detalhe(id): tudo da página do item (só a página carrega; a vitrine não).
--   * staff_ryo_item_*: criar/editar/retirar/reativar/excluir, descrição, notas e técnicas.
--     Escrita só por estas funções (S3), com is_moderador() (S2) e registro em audit_log.
--   * Versão do item (md5 dos campos que a staff edita + estoque): se uma compra ou uma
--     edição pelo Discord mudou o item enquanto a staff editava, a gravação é recusada.
--   * loja_ryo() passa a devolver também os itens com prazo vencido (marcados `expirado`,
--     sem venda), para a staff conseguir reabrir. comprar_item_ryo continua recusando.
--
-- Regras do bot respeitadas (loja_admin.py, 15/12/2026): nome até 60 sem | ` @ e não só
-- números, único sem acento/maiúscula entre os itens não excluídos; descrição até 500;
-- categoria até 50; valor inteiro de até 9 dígitos (0 = não vende); usos 0 (infinito) a
-- 1.000.000; requisitos "level:N,cargo:ID"; imagem http(s); estoque 80–99 = infinito;
-- ID nunca reaproveitado (os excluídos contam).
--
-- Desfazer: supabase/desfazer/20261216000073_loja_ryo_pagina_item_desfazer.sql
-- =====================================================================
begin;

-- ---------- 0. Ajudantes ----------
create or replace function public.ryo_sem_acento(p text)
returns text language sql immutable set search_path = '' as $$
  select lower(translate(regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g'),
    'ÁÀÂÃÄÅáàâãäåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñÝýÿ',
    'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNnYyy'))
$$;

-- Versão do item: muda quando qualquer campo editável OU o estoque muda.
create or replace function public.ryo_item_versao(s public.leth_shop_stock)
returns text language sql stable set search_path = '' as $$
  select md5(row(s.nome, s.descricao, s.valor, s.quantidade, s.ativo, s.excluido, s.usos, s.categoria,
                 s.requisitos, extract(epoch from s.disponivel_ate), s.imagem, s.moeda)::text)
$$;

create or replace function public.ryo_requisitos_json(p text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((
    select jsonb_agg(jsonb_build_object(
             'tipo', split_part(x, ':', 1),
             'valor', split_part(x, ':', 2),
             'nome', r.display_name) order by o)
      from unnest(string_to_array(coalesce(p, ''), ',')) with ordinality as u(x, o)
      left join public.discord_roles r
        on split_part(x, ':', 1) = 'cargo' and r.discord_role_id = split_part(x, ':', 2)
     where x like '%:%'), '[]'::jsonb)
$$;
revoke all on function public.ryo_requisitos_json(text) from public, anon, authenticated;

-- Confere staff e devolve o item travado (para as funções de escrita).
create or replace function public.ryo_item_travar(p_item_id text)
returns public.leth_shop_stock language plpgsql security definer set search_path = public as $$
declare v public.leth_shop_stock%rowtype;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff edita a Loja de Ryō.';
  end if;
  if p_item_id is null or p_item_id !~ '^[0-9]{4,6}$' or p_item_id::bigint < 1000 then
    raise exception 'item_indisponivel' using detail = 'Este item não existe na Loja de Ryō.';
  end if;
  select * into v from public.leth_shop_stock where item_id = p_item_id for update;
  if not found or lower(coalesce(v.moeda, 'sryo')) <> 'ryo' or v.excluido then
    raise exception 'item_indisponivel' using detail = 'Este item não existe mais na Loja de Ryō. Recarregue a página.';
  end if;
  return v;
end $$;
revoke all on function public.ryo_item_travar(text) from public, anon, authenticated;

-- ---------- 1. Tabelas novas (RLS ligada, leitura só da staff, escrita só pelas funções) ----------
create table if not exists public.ryo_item_detalhes (
  item_id         text primary key references public.leth_shop_stock (item_id) on update cascade on delete cascade,
  descricao_longa text check (descricao_longa is null or char_length(descricao_longa) <= 8000),
  atualizado_em   timestamptz not null default now(),
  atualizado_por  uuid references public.profiles (id) on delete set null
);

create table if not exists public.ryo_item_notas (
  id         bigint generated always as identity primary key,
  item_id    text not null references public.leth_shop_stock (item_id) on update cascade on delete cascade,
  rotulo     text not null check (char_length(btrim(rotulo)) between 1 and 30),
  valor      text not null check (char_length(btrim(valor)) between 1 and 80),
  cor        text not null check (cor in ('verde', 'azul', 'roxo', 'dourado', 'vermelho', 'cinza')),
  ordem      smallint not null default 0 check (ordem >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ryo_item_notas_item_idx on public.ryo_item_notas (item_id, ordem, id);

create table if not exists public.ryo_item_tecnicas (
  id         bigint generated always as identity primary key,
  item_id    text not null references public.leth_shop_stock (item_id) on update cascade on delete cascade,
  aba        text not null check (char_length(btrim(aba)) between 1 and 32),
  aba_rotulo text check (aba_rotulo is null or char_length(btrim(aba_rotulo)) between 1 and 40),
  nome       text not null check (char_length(btrim(nome)) between 2 and 100),
  tipo       text not null check (tipo in ('basico', 'especial', 'variante', 'passiva', 'combo', 'ultimate')),
  descricao  text not null check (char_length(btrim(descricao)) between 1 and 4000),
  comando    text check (comando is null or char_length(btrim(comando)) between 1 and 60),
  condicoes  text check (condicoes is null or char_length(btrim(condicoes)) <= 300),
  requisitos text[] not null default '{}' check (coalesce(array_length(requisitos, 1), 0) <= 8),
  detalhes   text check (detalhes is null or char_length(detalhes) <= 8000),
  -- Mídia só por link (https) até o R2 estar ativo: nada de upload novo no Supabase (REGRAS L3).
  midia_url  text check (midia_url is null or (midia_url ~ '^https://\S+$' and char_length(midia_url) <= 500)),
  midia_tipo text check ((midia_url is null and midia_tipo is null) or (midia_url is not null and midia_tipo in ('imagem', 'video'))),
  tags       text[] not null default '{}' check (public.tags_validas(tags)),
  stats      jsonb not null default '[]' check (public.stats_validos(stats)),
  ordem      smallint not null default 0 check (ordem >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ryo_item_tecnicas_item_idx on public.ryo_item_tecnicas (item_id, ordem, id);

alter table public.ryo_item_detalhes enable row level security;
alter table public.ryo_item_notas    enable row level security;
alter table public.ryo_item_tecnicas enable row level security;
revoke all on public.ryo_item_detalhes, public.ryo_item_notas, public.ryo_item_tecnicas from public, anon, authenticated;
grant select on public.ryo_item_detalhes, public.ryo_item_notas, public.ryo_item_tecnicas to authenticated;
drop policy if exists ryo_item_detalhes_staff_le on public.ryo_item_detalhes;
create policy ryo_item_detalhes_staff_le on public.ryo_item_detalhes for select to authenticated using ((select public.is_moderador()));
drop policy if exists ryo_item_notas_staff_le on public.ryo_item_notas;
create policy ryo_item_notas_staff_le on public.ryo_item_notas for select to authenticated using ((select public.is_moderador()));
drop policy if exists ryo_item_tecnicas_staff_le on public.ryo_item_tecnicas;
create policy ryo_item_tecnicas_staff_le on public.ryo_item_tecnicas for select to authenticated using ((select public.is_moderador()));

-- ---------- 2. Vitrine: inclui os itens com prazo vencido (sem venda), para a staff reabrir ----------
create or replace function public.loja_ryo()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  -- Igual à 0069: quem não é staff recebe a vitrine vazia (sem erro).
  if not public.is_moderador() then
    return '[]'::jsonb;
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', s.item_id,
             'nome', btrim(s.nome),
             'descricao', s.descricao,
             'valor', s.valor,
             'quantidade', s.quantidade,
             'infinito', s.quantidade between 80 and 99,
             'expirado', coalesce(s.disponivel_ate <= now(), false),
             'a_venda', s.ativo and s.valor > 0 and not coalesce(s.disponivel_ate <= now(), false),
             'usos', coalesce(s.usos, 1),
             'disponivel_ate', s.disponivel_ate,
             'imagem', nullif(btrim(s.imagem), ''),
             'categoria', coalesce(nullif(btrim(s.categoria), ''), 'Outros'),
             'requisitos', public.ryo_requisitos_json(s.requisitos)
           ) order by char_length(s.item_id), s.item_id), '[]'::jsonb)
      from public.leth_shop_stock s
     where lower(coalesce(s.moeda, 'sryo')) = 'ryo'
       and s.item_id ~ '^[0-9]{4,9}$' and s.item_id::bigint >= 1000
       and not s.excluido
       and char_length(btrim(s.nome)) > 0);
end $$;
revoke all on function public.loja_ryo() from public, anon;
grant execute on function public.loja_ryo() to authenticated, service_role;

-- ---------- 3. Página do item (só a staff; carrega descrição longa, notas e técnicas) ----------
create or replace function public.ryo_item_detalhe(p_item_id text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v public.leth_shop_stock%rowtype; v_desc public.ryo_item_detalhes%rowtype;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'A Loja de Ryo está liberada só para a staff por enquanto.';
  end if;
  if p_item_id is null or p_item_id !~ '^[0-9]{4,6}$' or p_item_id::bigint < 1000 then
    return null;
  end if;
  select * into v from public.leth_shop_stock where item_id = p_item_id;
  if not found or lower(coalesce(v.moeda, 'sryo')) <> 'ryo' or v.excluido or char_length(btrim(v.nome)) = 0 then
    return null;
  end if;
  select * into v_desc from public.ryo_item_detalhes where item_id = p_item_id;
  return jsonb_build_object(
    'id', v.item_id,
    'nome', btrim(v.nome),
    'descricao', v.descricao,
    'valor', v.valor,
    'quantidade', v.quantidade,
    'infinito', v.quantidade between 80 and 99,
    'ativo', v.ativo,
    'expirado', coalesce(v.disponivel_ate <= now(), false),
    'a_venda', v.ativo and v.valor > 0 and not coalesce(v.disponivel_ate <= now(), false),
    'usos', coalesce(v.usos, 1),
    'disponivel_ate', v.disponivel_ate,
    'imagem', nullif(btrim(v.imagem), ''),
    'categoria', coalesce(nullif(btrim(v.categoria), ''), 'Outros'),
    'requisitos', public.ryo_requisitos_json(v.requisitos),
    'requisitos_codigo', coalesce(v.requisitos, ''),
    'versao', public.ryo_item_versao(v),
    'atualizado_em', v.atualizado_em,
    'descricao_longa', v_desc.descricao_longa,
    'notas', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'rotulo', n.rotulo, 'valor', n.valor,
                                                           'cor', n.cor, 'ordem', n.ordem) order by n.ordem, n.id)
                         from public.ryo_item_notas n where n.item_id = v.item_id), '[]'::jsonb),
    'tecnicas', coalesce((select jsonb_agg(jsonb_build_object(
                             'id', t.id, 'aba', t.aba, 'aba_rotulo', t.aba_rotulo, 'nome', t.nome, 'tipo', t.tipo,
                             'descricao', t.descricao, 'comando', t.comando, 'condicoes', t.condicoes,
                             'requisitos', to_jsonb(t.requisitos), 'detalhes', t.detalhes, 'midia_url', t.midia_url,
                             'midia_tipo', t.midia_tipo, 'tags', to_jsonb(t.tags), 'stats', t.stats, 'ordem', t.ordem)
                           order by t.ordem, t.id)
                         from public.ryo_item_tecnicas t where t.item_id = v.item_id), '[]'::jsonb));
end $$;
revoke all on function public.ryo_item_detalhe(text) from public, anon;
grant execute on function public.ryo_item_detalhe(text) to authenticated;

-- Próximo ID livre a partir de 1000 (os excluídos contam: ID nunca volta).
create or replace function public.staff_ryo_proximo_id()
returns text language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff edita a Loja de Ryō.';
  end if;
  return (select (greatest(999, coalesce(max(item_id::bigint), 999)) + 1)::text
            from public.leth_shop_stock where item_id ~ '^[0-9]{1,9}$' and item_id::bigint >= 1000);
end $$;
revoke all on function public.staff_ryo_proximo_id() from public, anon;
grant execute on function public.staff_ryo_proximo_id() to authenticated;

-- ---------- 4. Criar / editar o item (campos que o bot usa) ----------
create or replace function public.staff_ryo_item_salvar(p_item_id text, p_dados jsonb, p_versao text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_antes public.leth_shop_stock%rowtype;
  v_novo  public.leth_shop_stock%rowtype;
  v_criar boolean;
  v_nome  text := regexp_replace(btrim(coalesce(p_dados ->> 'nome', '')), '\s+', ' ', 'g');
  v_cat   text := regexp_replace(btrim(coalesce(p_dados ->> 'categoria', '')), '\s+', ' ', 'g');
  v_desc  text := nullif(btrim(coalesce(p_dados ->> 'descricao', '')), '');
  v_req   text := nullif(btrim(coalesce(p_dados ->> 'requisitos', '')), '');
  v_img   text := nullif(btrim(coalesce(p_dados ->> 'imagem', '')), '');
  v_txt   text;
  v_valor bigint;
  v_qtd   integer;
  v_usos  integer;
  v_prazo timestamptz;
  v_ativo boolean;
  v_autor text;
  v_outro text;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff edita a Loja de Ryō.';
  end if;
  if p_item_id is null or p_item_id !~ '^[0-9]{4,6}$' or p_item_id::bigint < 1000 then
    raise exception 'dados_invalidos' using detail = 'ID da Loja de Ryō: número de 1000 a 999999.';
  end if;
  if jsonb_typeof(p_dados) is distinct from 'object' then
    raise exception 'dados_invalidos' using detail = 'Confira os dados enviados.';
  end if;

  -- Mesmas regras do !additem / !edititem do bot.
  if v_nome = '' or char_length(v_nome) > 60 or v_nome ~ '[|`@]' then
    raise exception 'dados_invalidos' using detail = 'Nome: de 1 a 60 caracteres, sem |, crase ou @.';
  end if;
  if v_nome ~ '^[0-9]+$' then
    raise exception 'dados_invalidos' using detail = 'O nome não pode ser só números (o bot confundiria com um ID).';
  end if;
  if v_desc is not null and char_length(v_desc) > 500 then
    raise exception 'dados_invalidos' using detail = 'Descrição curta: até 500 caracteres (limite do bot).';
  end if;
  if v_cat = '' or char_length(v_cat) > 50 then
    raise exception 'dados_invalidos' using detail = 'Categoria: de 1 a 50 caracteres.';
  end if;
  v_txt := coalesce(p_dados ->> 'valor', '');
  if v_txt !~ '^[0-9]{1,9}$' then
    raise exception 'dados_invalidos' using detail = 'Preço: número inteiro de Ryō (0 = não vende).';
  end if;
  v_valor := v_txt::bigint;
  v_txt := coalesce(p_dados ->> 'quantidade', '');
  if v_txt !~ '^[0-9]{1,7}$' then
    raise exception 'dados_invalidos' using detail = 'Estoque: número inteiro (80 a 99 = infinito no bot).';
  end if;
  v_qtd := v_txt::integer;
  v_txt := coalesce(p_dados ->> 'usos', '');
  if v_txt !~ '^[0-9]{1,7}$' or v_txt::integer > 1000000 then
    raise exception 'dados_invalidos' using detail = 'Usos: 0 (infinito) a 1.000.000.';
  end if;
  v_usos := v_txt::integer;
  if v_req is not null and v_req !~ '^(level:[0-9]{1,3}|cargo:[0-9]{15,21})(,(level:[0-9]{1,3}|cargo:[0-9]{15,21}))*$' then
    raise exception 'dados_invalidos' using detail = 'Requisitos: level de 1 a 999 e/ou IDs de cargo do Discord.';
  end if;
  if v_img is not null and (char_length(v_img) > 500 or v_img !~ '^https?://[^\s<>]+\.[^\s<>]+$') then
    raise exception 'dados_invalidos' using detail = 'Imagem: um link começando com http:// ou https:// (ou vazio).';
  end if;
  begin
    v_prazo := nullif(btrim(coalesce(p_dados ->> 'disponivel_ate', '')), '')::timestamptz;
  exception when others then
    raise exception 'dados_invalidos' using detail = 'Prazo de venda inválido.';
  end;
  v_ativo := coalesce((p_dados ->> 'ativo')::boolean, true) and v_valor > 0;

  select * into v_antes from public.leth_shop_stock where item_id = p_item_id for update;
  v_criar := not found;
  if v_criar then
    if p_versao is not null then
      raise exception 'item_indisponivel' using detail = 'Este item não existe mais na Loja de Ryō. Recarregue a página.';
    end if;
  else
    if p_versao is null then
      raise exception 'id_em_uso' using detail = format('O ID %s já está em uso. Próximo livre: %s.', p_item_id, public.staff_ryo_proximo_id());
    end if;
    if lower(coalesce(v_antes.moeda, 'sryo')) <> 'ryo' or v_antes.excluido then
      raise exception 'item_indisponivel' using detail = 'Este item não existe mais na Loja de Ryō. Recarregue a página.';
    end if;
    if public.ryo_item_versao(v_antes) <> p_versao then
      raise exception 'item_mudou'
        using detail = 'O item mudou enquanto você editava (uma compra ou outra edição). Nada foi gravado: os dados novos foram carregados, confira e salve de novo.';
    end if;
  end if;
  if v_prazo is not null and v_prazo <= now()
     and (v_criar or v_antes.disponivel_ate is distinct from v_prazo) then
    raise exception 'dados_invalidos' using detail = 'O prazo de venda precisa ser no futuro (ou deixe sem prazo).';
  end if;

  -- Nome único (sem acento/maiúscula) entre os itens não excluídos das duas lojas, como no bot.
  select item_id into v_outro from public.leth_shop_stock
   where not excluido and item_id <> p_item_id and public.ryo_sem_acento(nome) = public.ryo_sem_acento(v_nome)
   limit 1;
  if found then
    raise exception 'dados_invalidos' using detail = format('Já existe um item com esse nome (ID %s).', v_outro);
  end if;

  select coalesce(discord_id, 'site:' || id::text) into v_autor from public.profiles where id = v_uid;

  if v_criar then
    insert into public.leth_shop_stock (item_id, nome, descricao, valor, quantidade, ativo, moeda, categoria, usos,
                                        requisitos, disponivel_ate, imagem, vendidos, entregues, editado, excluido,
                                        atualizado_em, atualizado_por)
    values (p_item_id, v_nome, v_desc, v_valor, v_qtd, v_ativo, 'ryo', v_cat, v_usos,
            v_req, v_prazo, v_img, 0, 0, true, false, now(), v_autor)
    returning * into v_novo;
  else
    update public.leth_shop_stock
       set nome = v_nome, descricao = v_desc, valor = v_valor, quantidade = v_qtd, ativo = v_ativo,
           categoria = v_cat, usos = v_usos, requisitos = v_req, disponivel_ate = v_prazo, imagem = v_img,
           editado = true, atualizado_em = now(), atualizado_por = v_autor
     where item_id = p_item_id
    returning * into v_novo;
  end if;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, case when v_criar then 'ryo_item_criar' else 'ryo_item_editar' end, 'leth_shop_stock', p_item_id,
          case when v_criar then null else to_jsonb(v_antes) end, to_jsonb(v_novo));

  return jsonb_build_object('id', p_item_id, 'versao', public.ryo_item_versao(v_novo), 'criado', v_criar);
end $$;
revoke all on function public.staff_ryo_item_salvar(text, jsonb, text) from public, anon;
grant execute on function public.staff_ryo_item_salvar(text, jsonb, text) to authenticated;

-- Retirar da venda / reativar / excluir (excluir = marca; compras e inventários ficam).
create or replace function public.staff_ryo_item_situacao(p_item_id text, p_acao text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_antes public.leth_shop_stock%rowtype; v_novo public.leth_shop_stock%rowtype; v_autor text;
begin
  v_antes := public.ryo_item_travar(p_item_id);
  if p_acao not in ('retirar', 'reativar', 'excluir') then
    raise exception 'dados_invalidos' using detail = 'Ação desconhecida.';
  end if;
  if p_acao = 'reativar' and v_antes.valor <= 0 then
    raise exception 'dados_invalidos' using detail = 'Defina um preço maior que 0 em "Editar item" antes de reativar.';
  end if;
  select coalesce(discord_id, 'site:' || id::text) into v_autor from public.profiles where id = v_uid;
  update public.leth_shop_stock
     set ativo = (p_acao = 'reativar'),
         excluido = (p_acao = 'excluir'),
         editado = true, atualizado_em = now(), atualizado_por = v_autor
   where item_id = p_item_id
  returning * into v_novo;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, 'ryo_item_' || p_acao, 'leth_shop_stock', p_item_id, to_jsonb(v_antes), to_jsonb(v_novo));
  return jsonb_build_object('id', p_item_id, 'versao', public.ryo_item_versao(v_novo));
end $$;
revoke all on function public.staff_ryo_item_situacao(text, text) from public, anon;
grant execute on function public.staff_ryo_item_situacao(text, text) to authenticated;

-- ---------- 5. Descrição longa, notas e técnicas ----------
create or replace function public.staff_ryo_item_descricao(p_item_id text, p_texto text)
returns void language plpgsql security definer set search_path = public as $$
declare v_texto text := nullif(btrim(coalesce(p_texto, '')), '');
begin
  perform public.ryo_item_travar(p_item_id);
  if char_length(coalesce(p_texto, '')) > 8000 then
    raise exception 'dados_invalidos' using detail = 'A descrição pode ter até 8000 caracteres.';
  end if;
  insert into public.ryo_item_detalhes (item_id, descricao_longa, atualizado_em, atualizado_por)
  values (p_item_id, case when v_texto is null then null else p_texto end, now(), auth.uid())
  on conflict (item_id) do update
     set descricao_longa = excluded.descricao_longa, atualizado_em = now(), atualizado_por = auth.uid();
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (auth.uid(), 'ryo_item_descricao', 'ryo_item_detalhes', p_item_id,
          jsonb_build_object('caracteres', char_length(coalesce(v_texto, ''))));
end $$;
revoke all on function public.staff_ryo_item_descricao(text, text) from public, anon;
grant execute on function public.staff_ryo_item_descricao(text, text) to authenticated;

create or replace function public.staff_ryo_item_nota_salvar(p_item_id text, p_id bigint, p_rotulo text, p_valor text, p_cor text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_n integer;
begin
  perform public.ryo_item_travar(p_item_id);
  if p_id is null then
    select count(*) into v_n from public.ryo_item_notas where item_id = p_item_id;
    if v_n >= 30 then
      raise exception 'dados_invalidos' using detail = 'Cada item pode ter até 30 notas.';
    end if;
    insert into public.ryo_item_notas (item_id, rotulo, valor, cor, ordem)
    values (p_item_id, btrim(p_rotulo), btrim(p_valor), p_cor, v_n)
    returning id into v_id;
  else
    update public.ryo_item_notas set rotulo = btrim(p_rotulo), valor = btrim(p_valor), cor = p_cor, updated_at = now()
     where id = p_id and item_id = p_item_id
    returning id into v_id;
    if v_id is null then
      raise exception 'nao_encontrado' using detail = 'Nota não encontrada (pode ter sido apagada). Recarregue a página.';
    end if;
  end if;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (auth.uid(), 'ryo_item_nota', 'ryo_item_notas', p_item_id,
          jsonb_build_object('nota_id', v_id, 'rotulo', btrim(p_rotulo), 'valor', btrim(p_valor), 'cor', p_cor));
  return v_id;
end $$;
revoke all on function public.staff_ryo_item_nota_salvar(text, bigint, text, text, text) from public, anon;
grant execute on function public.staff_ryo_item_nota_salvar(text, bigint, text, text, text) to authenticated;

create or replace function public.staff_ryo_item_nota_remover(p_item_id text, p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare v public.ryo_item_notas%rowtype;
begin
  perform public.ryo_item_travar(p_item_id);
  delete from public.ryo_item_notas where id = p_id and item_id = p_item_id returning * into v;
  if v.id is not null then
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes)
    values (auth.uid(), 'ryo_item_nota_remover', 'ryo_item_notas', p_item_id, to_jsonb(v));
  end if;
end $$;
revoke all on function public.staff_ryo_item_nota_remover(text, bigint) from public, anon;
grant execute on function public.staff_ryo_item_nota_remover(text, bigint) to authenticated;

create or replace function public.staff_ryo_item_tecnica_salvar(p_item_id text, p_id bigint, p_dados jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_n integer; v_url text; v_tipo_midia text;
begin
  perform public.ryo_item_travar(p_item_id);
  if jsonb_typeof(p_dados) is distinct from 'object'
     or jsonb_typeof(coalesce(p_dados -> 'tags', '[]')) <> 'array'
     or jsonb_typeof(coalesce(p_dados -> 'requisitos', '[]')) <> 'array' then
    raise exception 'dados_invalidos' using detail = 'Confira os dados da técnica.';
  end if;
  v_url := nullif(btrim(coalesce(p_dados ->> 'midia_url', '')), '');
  v_tipo_midia := case when v_url is null then null
                       when v_url ~* '\.(mp4|webm)(\?.*)?$' then 'video'
                       else coalesce(nullif(p_dados ->> 'midia_tipo', ''), 'imagem') end;
  if p_id is null then
    select count(*) into v_n from public.ryo_item_tecnicas where item_id = p_item_id;
    if v_n >= 200 then
      raise exception 'dados_invalidos' using detail = 'Cada item pode ter até 200 técnicas.';
    end if;
    insert into public.ryo_item_tecnicas (item_id, aba, aba_rotulo, nome, tipo, descricao, comando, condicoes,
                                          requisitos, detalhes, midia_url, midia_tipo, tags, stats, ordem)
    values (p_item_id, btrim(p_dados ->> 'aba'), nullif(btrim(coalesce(p_dados ->> 'aba_rotulo', '')), ''),
            btrim(p_dados ->> 'nome'), p_dados ->> 'tipo', btrim(p_dados ->> 'descricao'),
            nullif(btrim(coalesce(p_dados ->> 'comando', '')), ''), nullif(btrim(coalesce(p_dados ->> 'condicoes', '')), ''),
            coalesce(array(select jsonb_array_elements_text(p_dados -> 'requisitos')), '{}'),
            nullif(p_dados ->> 'detalhes', ''), v_url, v_tipo_midia,
            coalesce(array(select jsonb_array_elements_text(p_dados -> 'tags')), '{}'),
            coalesce(p_dados -> 'stats', '[]'), v_n)
    returning id into v_id;
  else
    update public.ryo_item_tecnicas
       set aba = btrim(p_dados ->> 'aba'), aba_rotulo = nullif(btrim(coalesce(p_dados ->> 'aba_rotulo', '')), ''),
           nome = btrim(p_dados ->> 'nome'), tipo = p_dados ->> 'tipo', descricao = btrim(p_dados ->> 'descricao'),
           comando = nullif(btrim(coalesce(p_dados ->> 'comando', '')), ''),
           condicoes = nullif(btrim(coalesce(p_dados ->> 'condicoes', '')), ''),
           requisitos = coalesce(array(select jsonb_array_elements_text(p_dados -> 'requisitos')), '{}'),
           detalhes = nullif(p_dados ->> 'detalhes', ''), midia_url = v_url, midia_tipo = v_tipo_midia,
           tags = coalesce(array(select jsonb_array_elements_text(p_dados -> 'tags')), '{}'),
           stats = coalesce(p_dados -> 'stats', '[]'), updated_at = now()
     where id = p_id and item_id = p_item_id
    returning id into v_id;
    if v_id is null then
      raise exception 'nao_encontrado' using detail = 'Técnica não encontrada (pode ter sido apagada). Recarregue a página.';
    end if;
  end if;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (auth.uid(), 'ryo_item_tecnica', 'ryo_item_tecnicas', p_item_id,
          jsonb_build_object('tecnica_id', v_id, 'nome', btrim(p_dados ->> 'nome')));
  return v_id;
end $$;
revoke all on function public.staff_ryo_item_tecnica_salvar(text, bigint, jsonb) from public, anon;
grant execute on function public.staff_ryo_item_tecnica_salvar(text, bigint, jsonb) to authenticated;

create or replace function public.staff_ryo_item_tecnica_remover(p_item_id text, p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare v public.ryo_item_tecnicas%rowtype;
begin
  perform public.ryo_item_travar(p_item_id);
  delete from public.ryo_item_tecnicas where id = p_id and item_id = p_item_id returning * into v;
  if v.id is not null then
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes)
    values (auth.uid(), 'ryo_item_tecnica_remover', 'ryo_item_tecnicas', p_item_id, to_jsonb(v));
  end if;
end $$;
revoke all on function public.staff_ryo_item_tecnica_remover(text, bigint) from public, anon;
grant execute on function public.staff_ryo_item_tecnica_remover(text, bigint) to authenticated;

create or replace function public.staff_ryo_item_tecnicas_ordem(p_item_id text, p_ids bigint[])
returns void language plpgsql security definer set search_path = public as $$
declare v_atuais bigint[];
begin
  perform public.ryo_item_travar(p_item_id);
  select coalesce(array_agg(id order by id), '{}') into v_atuais from public.ryo_item_tecnicas where item_id = p_item_id;
  if p_ids is null or cardinality(p_ids) <> cardinality(v_atuais)
     or (select array_agg(x order by x) from unnest(p_ids) x) <> v_atuais then
    raise exception 'item_mudou' using detail = 'As técnicas mudaram enquanto você reordenava. Recarregue a página.';
  end if;
  update public.ryo_item_tecnicas t set ordem = o.pos - 1, updated_at = now()
    from unnest(p_ids) with ordinality as o(id, pos)
   where t.id = o.id and t.item_id = p_item_id;
end $$;
revoke all on function public.staff_ryo_item_tecnicas_ordem(text, bigint[]) from public, anon;
grant execute on function public.staff_ryo_item_tecnicas_ordem(text, bigint[]) to authenticated;

notify pgrst, 'reload schema';
commit;
