-- 0067 · leth_shop_stock.categoria passa a refletir a categoria do site.
--
-- Por que: a coluna existe na tabela do bot, mas ninguém a preenchia (113 linhas NULL
-- em 13/12/2026). O bot NÃO lê essa coluna (as categorias dele vêm dos comentários
-- do leth_stock.py), então preenchê-la não muda nada no Discord.
--
-- O que faz (não apaga nada, não mexe em preço/estoque/ativo):
--   * copia public.categorias.nome do item ligado (itens.leth_item_id = item_id);
--   * gatilho em public.itens: quando a staff troca a categoria (ou liga o item a
--     outro código), a coluna do estoque acompanha.
--   * itens do estoque sem item no site (testes/desativados) ficam NULL.
--
-- Mudar só `categoria` não dispara o aviso de estoque (avisar_estoque_iro_parcial
-- compara só valor/quantidade/ativo). Desfazer: supabase/desfazer/…0067…

begin;

update public.leth_shop_stock s
   set categoria = c.nome
  from public.itens i
  join public.categorias c on c.id = i.categoria_id
 where i.leth_item_id = s.item_id
   and s.categoria is distinct from c.nome;

create or replace function public.iro_estoque_categoria_sync()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.leth_item_id is null then return null; end if;
  update public.leth_shop_stock s
     set categoria = c.nome
    from public.categorias c
   where c.id = new.categoria_id
     and s.item_id = new.leth_item_id
     and s.categoria is distinct from c.nome;
  return null;
exception when others then
  -- nunca derruba o salvamento do item por causa desta cópia
  raise warning 'iro_estoque_categoria_sync: %', sqlerrm;
  return null;
end
$$;
revoke execute on function public.iro_estoque_categoria_sync() from public, anon, authenticated;

drop trigger if exists itens_categoria_estoque on public.itens;
create trigger itens_categoria_estoque
  after insert or update of categoria_id, leth_item_id on public.itens
  for each row execute function public.iro_estoque_categoria_sync();

commit;
