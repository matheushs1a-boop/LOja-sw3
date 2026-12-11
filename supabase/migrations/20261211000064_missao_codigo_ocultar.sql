-- 0064 · Segurança do código de conclusão da missão (parte 2 de 2: fecha a coluna)
--
-- S1 (CRÍTICA): o jogador lia o próprio codigo_conclusao pela API
--   (GET /rest/v1/missoes_jogador?select=codigo_conclusao) e concluía a missão sozinho.
-- Aqui o papel authenticated perde o SELECT da tabela inteira e recebe de volta o SELECT
-- de todas as colunas, MENOS codigo_conclusao. A RLS continua a mesma.
--
-- ORDEM: rodar só DEPOIS que o site no ar usar staff_codigos_missoes() (action de /admin/missoes).
--        Antes disso, a tela de códigos da staff dá erro.
-- Requer a 0063.
-- Conferir depois (deve dar false):
--   select has_column_privilege('authenticated','public.missoes_jogador','codigo_conclusao','select');
-- Desfazer: supabase/desfazer/20261211000064_missao_codigo_ocultar_desfazer.sql

begin;

revoke select on public.missoes_jogador from anon, authenticated;
grant select (id, jogador_id, missao_id, status, relato, motivo, iniciada_em, entregue_em,
              avaliada_em, avaliada_por, disponivel_em, tentativas_codigo)
  on public.missoes_jogador to authenticated;

commit;
