-- =============================================================================
-- 0055 · Mural: itens do inventário (com a imagem do catálogo) nos anúncios
-- de Venda e Troca, e preço em S Ryō / S Token na Venda.
--
-- Só SOMA: 3 colunas com padrão em mural_posts, 1 tabela nova, funções novas.
-- O bot Iro: só LEITURA de player_vars (para conferir se o autor tem o item).
-- Nada aqui mexe em saldo nem inventário; a compra/troca de verdade vem depois.
-- Desfazer: supabase/desfazer/20261208000055_mural_itens_desfazer.sql
-- =============================================================================

-- 1) Preço da venda (opcional) e "aceito propostas".
alter table public.mural_posts
  add column if not exists preco_sryo integer,
  add column if not exists preco_stoken integer,
  add column if not exists aceita_propostas boolean not null default false;

do $$ begin
  alter table public.mural_posts add constraint mural_posts_preco_chk
    check ((preco_sryo is null or preco_sryo between 1 and 100000000)
       and (preco_stoken is null or preco_stoken between 1 and 100000000));
exception when duplicate_object then null; end $$;

-- 2) Itens do anúncio. papel: 'oferece' (do inventário do autor) ou 'quer'
--    (qualquer item negociável do catálogo).
create table if not exists public.mural_post_itens (
  id bigserial primary key,
  post_id bigint not null references public.mural_posts(id) on delete cascade,
  item_id bigint not null references public.itens(id) on delete cascade,
  quantidade integer not null check (quantidade between 1 and 999),
  papel text not null check (papel in ('oferece', 'quer')),
  ordem smallint not null default 0,
  unique (post_id, item_id, papel)
);
create index if not exists mural_post_itens_post_idx on public.mural_post_itens (post_id, papel, ordem);
create index if not exists mural_post_itens_item_idx on public.mural_post_itens (item_id);

alter table public.mural_post_itens enable row level security;
-- Quem vê o anúncio vê os itens (a RLS de mural_posts vale dentro do exists).
drop policy if exists "mural_itens: quem vê o post vê os itens" on public.mural_post_itens;
create policy "mural_itens: quem vê o post vê os itens" on public.mural_post_itens
  for select to anon, authenticated
  using (exists (select 1 from public.mural_posts m where m.id = post_id));
grant select on public.mural_post_itens to anon, authenticated;

-- 3) Quantidade de um item no inventário do bot (player_vars, chave leth_shop_NNN).
create or replace function public.mural_qtd_no_inventario(p_jogador uuid, p_item bigint)
returns integer language sql stable security definer set search_path to ''
as $function$
  select coalesce(public.iro_valor(pv.vars ->> ('leth_shop_' || i.leth_item_id))::integer, 0)
  from public.itens i
  join public.profiles p on p.id = p_jogador
  left join public.player_vars pv on pv.user_id = p.discord_id
  where i.id = p_item and i.leth_item_id is not null;
$function$;
revoke all on function public.mural_qtd_no_inventario(uuid, bigint) from public, anon, authenticated;

-- 4) Define os itens e o preço do anúncio (só o autor).
--    p_itens: [{"item_id": 12, "quantidade": 2, "papel": "oferece"}, ...]
create or replace function public.mural_itens_definir(
  p_post bigint, p_itens jsonb,
  p_preco_sryo integer default null, p_preco_stoken integer default null,
  p_aceita_propostas boolean default false)
returns void language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_uid   uuid := auth.uid();
  v_m     public.mural_posts%rowtype;
  v_el    jsonb;
  v_item  public.itens%rowtype;
  v_qtd   integer;
  v_papel text;
  v_tem   integer;
  v_n_of  integer := 0;
  v_n_qr  integer := 0;
  v_ordem smallint := 0;
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord.';
  end if;
  select * into v_m from public.mural_posts where id = p_post for update;
  if not found or v_m.autor_id <> v_uid or v_m.status not in ('publicado', 'pendente') or v_m.encerrado_em is not null then
    raise exception 'post_nao_encontrado' using detail = 'Anúncio não encontrado.';
  end if;
  if v_m.tipo not in ('venda', 'troca') then
    raise exception 'dados_invalidos' using detail = 'Só anúncios de Venda e Troca levam itens.';
  end if;
  if jsonb_typeof(coalesce(p_itens, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_itens, '[]'::jsonb)) > 18 then
    raise exception 'dados_invalidos' using detail = 'Lista de itens inválida.';
  end if;

  -- Troca a lista inteira deste anúncio (só as linhas deste post).
  delete from public.mural_post_itens where post_id = p_post;

  for v_el in select * from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) loop
    v_qtd := coalesce((v_el ->> 'quantidade')::integer, 1);
    v_papel := v_el ->> 'papel';
    if v_papel not in ('oferece', 'quer') or v_qtd not between 1 and 999 then
      raise exception 'dados_invalidos' using detail = 'Item com quantidade ou papel inválido.';
    end if;
    select * into v_item from public.itens where id = (v_el ->> 'item_id')::bigint;
    if not found then
      raise exception 'item_nao_encontrado' using detail = 'Um dos itens não existe mais na loja.';
    end if;
    if not v_item.negociavel then
      raise exception 'item_nao_negociavel' using detail = format('“%s” não pode ser trocado nem vendido.', v_item.nome);
    end if;
    if v_papel = 'oferece' then
      v_tem := coalesce(public.mural_qtd_no_inventario(v_uid, v_item.id), 0);
      if v_tem < v_qtd then
        raise exception 'sem_item' using detail = format('Você tem só %s de “%s”.', v_tem, v_item.nome);
      end if;
      v_n_of := v_n_of + 1;
    else
      v_n_qr := v_n_qr + 1;
    end if;
    if v_n_of > 9 or v_n_qr > 9 then
      raise exception 'dados_invalidos' using detail = 'No máximo 9 itens em cada lado.';
    end if;
    v_ordem := v_ordem + 1;
    insert into public.mural_post_itens (post_id, item_id, quantidade, papel, ordem)
    values (p_post, v_item.id, v_qtd, v_papel, v_ordem)
    on conflict (post_id, item_id, papel) do update set quantidade = excluded.quantidade;
  end loop;

  if v_m.tipo = 'venda' then
    if v_n_of = 0 then
      raise exception 'dados_invalidos' using detail = 'Escolha do seu inventário o item que está vendendo.';
    end if;
    if p_preco_sryo is null and p_preco_stoken is null and v_n_qr = 0 and not coalesce(p_aceita_propostas, false) then
      raise exception 'dados_invalidos' using detail = 'Diga o preço, os itens que quer em troca ou marque “aceito propostas”.';
    end if;
  end if;

  update public.mural_posts
     set preco_sryo = case when v_m.tipo = 'venda' then p_preco_sryo end,
         preco_stoken = case when v_m.tipo = 'venda' then p_preco_stoken end,
         aceita_propostas = coalesce(p_aceita_propostas, false)
   where id = p_post;
end $function$;
revoke all on function public.mural_itens_definir(bigint, jsonb, integer, integer, boolean) from public, anon;
grant execute on function public.mural_itens_definir(bigint, jsonb, integer, integer, boolean) to authenticated;

-- 5) Extras dos anúncios para a tela: preço e itens com nome/imagem/raridade.
--    SECURITY INVOKER: a RLS decide o que cada um vê (anúncio e item).
create or replace function public.mural_extras(p_posts bigint[])
returns table(post_id bigint, preco_sryo integer, preco_stoken integer, aceita_propostas boolean, itens jsonb)
language sql stable security invoker set search_path to ''
as $function$
  select m.id, m.preco_sryo, m.preco_stoken, m.aceita_propostas,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'item_id', pi.item_id, 'quantidade', pi.quantidade, 'papel', pi.papel,
                    'nome', i.nome, 'slug', i.slug, 'imagem_url', i.imagem_url,
                    'raridade', i.raridade, 'icone', i.icone) order by pi.papel, pi.ordem)
           from public.mural_post_itens pi
           left join public.itens i on i.id = pi.item_id
           where pi.post_id = m.id), '[]'::jsonb)
  from public.mural_posts m
  where m.id = any (p_posts) and cardinality(p_posts) <= 100;
$function$;
grant execute on function public.mural_extras(bigint[]) to anon, authenticated;
