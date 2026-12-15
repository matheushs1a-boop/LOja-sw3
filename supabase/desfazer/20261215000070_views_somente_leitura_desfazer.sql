-- Desfaz a 0070 (volta os privilégios padrão do Supabase). NÃO rode sem motivo:
-- reabre a falha que permite a player apagar/renomear perfis de outros.
begin;
grant insert, update, delete, truncate, references, trigger
  on public.perfis_publicos, public.combate_passivas_publicas,
     public.fichas_publicas, public.inventario
  to authenticated;
grant all on public.cc_arsenal_bak_imgbb to anon, authenticated;
alter table public.cc_arsenal_bak_imgbb disable row level security;
commit;
