-- Desfaz a 0068 (Loja de Ryo no site). Não mexe em nada do bot: itens, saldos e
-- inventários comprados continuam no leth_shop_stock / player_vars.
-- compras_ryo é apagada: exporte antes se quiser guardar o histórico do site.
begin;
drop function if exists public.comprar_item_ryo(text, integer, uuid);
drop function if exists public.meu_ryo();
drop function if exists public.loja_ryo();
drop trigger if exists itens_sem_item_ryo on public.itens;
drop function if exists public.itens_sem_item_ryo();
drop table if exists public.compras_ryo;
-- iro_importar_item_novo / iro_importar_catalogo: voltar à versão da 0017 / produção de 14/12
-- (só deixam de pular itens com moeda = 'ryo'; não é preciso desfazer para o site funcionar).
commit;
