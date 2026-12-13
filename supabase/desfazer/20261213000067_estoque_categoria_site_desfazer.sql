-- Desfaz a 0067: tira o gatilho e volta leth_shop_stock.categoria a NULL (como estava).
begin;
drop trigger if exists itens_categoria_estoque on public.itens;
drop function if exists public.iro_estoque_categoria_sync();
update public.leth_shop_stock set categoria = null where categoria is not null;
commit;
