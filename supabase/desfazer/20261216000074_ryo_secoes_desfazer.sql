-- Desfaz a 0074 (seções editáveis da Loja de Ryō). O site volta às 3 seções fixas do código
-- só se o código também voltar; os itens do bot não são afetados.
begin;
drop function if exists public.staff_ryo_secoes_ordem(bigint[]);
drop function if exists public.staff_ryo_secao_remover(bigint);
drop function if exists public.staff_ryo_secao_salvar(bigint, text, text, text[], boolean);
drop function if exists public.ryo_secoes_lista();
drop function if exists public.ryo_categoria_chave(text);
drop table if exists public.ryo_secoes;
notify pgrst, 'reload schema';
commit;
