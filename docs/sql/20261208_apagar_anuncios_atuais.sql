-- Tira do mural TODOS os anúncios ativos de hoje (pedido do dono, 08/12/2026).
-- Eram 6: ids 10, 11, 12, 13, 14 e 15. Viram 'apagado' (somem do site, como quando
-- o autor apaga), sem DELETE: dá para desfazer com o arquivo _desfazer ao lado.
update public.mural_posts
   set status = 'apagado'
 where status in ('publicado', 'pendente');
