-- =====================================================================
-- 0019 — Categoria "Taijutsu" passa a se chamar "Estilo de Luta"
--
-- É o nome usado no bot Iro para os itens 038 a 065 (Punho Gentil,
-- Estilo Kenichi, Black Leg...). Os itens continuam na mesma categoria.
-- =====================================================================

update public.categorias
   set nome = 'Estilo de Luta',
       slug = 'estilo-de-luta'
 where slug = 'taijutsu';

-- Itens novos do bot (trigger da 0017) caem na categoria pelo slug.
create or replace function public.iro_categoria_do_item(p_item_id text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_item_id between '001' and '005' then 'genetica'
    when p_item_id between '006' and '037' then 'espada'
    when p_item_id between '038' and '065' then 'estilo-de-luta'
    when p_item_id between '066' and '071' then 'armas-ninjas'
    when p_item_id between '072' and '073' then 'elementais'
    when p_item_id between '074' and '077' then 'arte-sabia'
    when p_item_id between '078' and '086' then 'bijuus'
    else 'upgrades' end
$$;
revoke execute on function public.iro_categoria_do_item(text) from public, anon, authenticated;
