-- DESFAZER da 0055. Não apaga dados: a tabela mural_post_itens e as colunas de
-- preço ficam (sem uso). Remove a policy e as funções novas.
drop policy if exists "mural_itens: quem vê o post vê os itens" on public.mural_post_itens;
drop function if exists public.mural_extras(bigint[]);
drop function if exists public.mural_itens_definir(bigint, jsonb, integer, integer, boolean);
drop function if exists public.mural_qtd_no_inventario(uuid, bigint);
