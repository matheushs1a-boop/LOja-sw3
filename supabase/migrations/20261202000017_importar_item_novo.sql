-- =====================================================================
-- Loja SW3 — 0017: item novo do bot Iro entra no site sozinho
-- Mesmas regras de iro_importar_catalogo(), mas só para a linha recém-criada
-- (não traz de volta itens que a staff apagou do site).
-- =====================================================================
begin;

create or replace function public.iro_importar_item_novo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.item_id !~ '^[0-9]{3}$' or char_length(btrim(new.nome)) < 2 then
    return null;
  end if;
  begin
    insert into public.itens (nome, slug, categoria_id, raridade, preco, estoque, icone, ativo, leth_item_id)
    select left(initcap(btrim(new.nome)), 60), public.iro_slug(new.item_id, new.nome), c.id,
           (case when new.valor <= 200 then 'comum' when new.valor <= 350 then 'raro'
                 when new.valor <= 550 then 'epico' else 'lendario' end)::public.raridade,
           greatest(1, least(2147483647, round(new.valor)))::integer, greatest(0, new.quantidade),
           c.icone, true, new.item_id
      from public.categorias c
     where c.slug = public.iro_categoria_do_item(new.item_id)
    on conflict do nothing;
  exception when others then
    -- Nunca pode impedir o bot de criar o item.
    raise warning 'iro_importar_item_novo(%): %', new.item_id, sqlerrm;
  end;
  return null;
end $$;
revoke execute on function public.iro_importar_item_novo() from public, anon, authenticated;

drop trigger if exists iro_importar_item_novo on public.leth_shop_stock;
create trigger iro_importar_item_novo after insert on public.leth_shop_stock
  for each row execute function public.iro_importar_item_novo();

commit;
