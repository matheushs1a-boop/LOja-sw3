-- Desfaz a 0062 (aplicada em produção em 10/12/2026 pelo Codex).
-- Volta o aviso de estoque do leth_shop_stock para o trigger único da 0016 (sem IDs)
-- e remove resumo_catalogo, vitrine_iro_itens e cupons_total_resgates.
--
-- ANTES: o site no ar não pode depender delas.
--   - src/lib/supabase/catalogo.ts lê `resumo_catalogo` (tem fallback para descricao_longa);
--   - /api/sincronizar chama `vitrine_iro_itens` (tem fallback para vitrine_iro);
--   - a tela de cupons da Moderação usa `cupons_total_resgates` (tem fallback para cupom_resgates).
-- Ordem para desfazer tudo: 0062 → 0061 → 0060.

begin;

drop trigger if exists loja_estoque_inserido on public.leth_shop_stock;
drop trigger if exists loja_estoque_atualizado on public.leth_shop_stock;
drop trigger if exists loja_estoque_removido on public.leth_shop_stock;
drop trigger if exists loja_estoque_truncado on public.leth_shop_stock;
drop trigger if exists loja_tempo_real on public.leth_shop_stock;
create trigger loja_tempo_real after insert or update or delete or truncate on public.leth_shop_stock
  for each statement execute function public.avisar_loja_mudou();

drop function if exists public.avisar_estoque_iro_parcial();
drop function if exists public.vitrine_iro_itens(bigint[]);
drop function if exists public.resumo_catalogo(public.itens);
drop function if exists public.cupons_total_resgates();

commit;
