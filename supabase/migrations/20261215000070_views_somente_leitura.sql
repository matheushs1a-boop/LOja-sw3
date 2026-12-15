-- =====================================================================
-- Loja SW3 — 0070: views públicas só para leitura + backup do bot sem acesso público
--
-- Falha encontrada em 15/12/2026 (varredura):
--   * perfis_publicos e combate_passivas_publicas são views simples (atualizáveis),
--     sem security_invoker, de dono postgres (que ignora RLS). O papel authenticated
--     tinha INSERT/UPDATE/DELETE nelas (privilégio padrão do Supabase). Resultado:
--     qualquer player logado podia, pela API, renomear outros players, trocar o
--     avatar, APAGAR linhas de profiles (cascata em compras, extrato, fichas…) e
--     revelar/editar passivas ocultas do Boss.
--   * cc_arsenal_bak_imgbb (backup do bot) estava sem RLS e com escrita para anon.
--
-- O site só LÊ as views (supabase .from(view).select). O bot usa service_role,
-- que não é afetada. Nenhum dado muda aqui.
-- Desfazer: supabase/desfazer/20261215000070_views_somente_leitura_desfazer.sql
-- =====================================================================
begin;

revoke insert, update, delete, truncate, references, trigger
  on public.perfis_publicos, public.combate_passivas_publicas,
     public.fichas_publicas, public.inventario
  from public, anon, authenticated;

alter table public.cc_arsenal_bak_imgbb enable row level security;
revoke all on public.cc_arsenal_bak_imgbb from public, anon, authenticated;

commit;
