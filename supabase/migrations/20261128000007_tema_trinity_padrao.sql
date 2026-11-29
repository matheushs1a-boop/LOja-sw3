-- =====================================================================
-- Loja SW3 — 0007: cor padrão do tema = Laranja Trinity (da thumb oficial)
-- Só muda o PADRÃO para perfis novos; quem já escolheu uma cor não é afetado.
-- =====================================================================
alter table public.profiles alter column tema_cor set default '#F4641E';
alter table public.profiles alter column tema_modo set default 'claro';
