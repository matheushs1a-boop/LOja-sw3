-- =====================================================================
-- 0024 — Desempenho da RLS (sem mudar nenhuma regra)
--
-- Em políticas que chamam auth.uid() / is_staff() direto, o Postgres
-- reavalia a função em CADA linha. Dentro de "(select ...)" ela é
-- avaliada uma vez por consulta (recomendação do Supabase,
-- "auth_rls_initplan"). As condições continuam exatamente as mesmas.
--
-- Só altera políticas que existem; se uma migration anterior não foi
-- aplicada, a política correspondente é pulada.
-- As demais políticas já usam "(select ...)" desde a 0010.
-- =====================================================================

do $$
begin
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'combate_sinais' and policyname = 'combate_sinais: participante ou staff lê') then
    execute 'alter policy "combate_sinais: participante ou staff lê" on public.combate_sinais using ((select public.is_staff())
    or exists (
      select 1 from public.combate_participantes p
       where p.combate_id = combate_sinais.combate_id
         and p.jogador_id = (select auth.uid())
    ))';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'garganta_itens' and policyname = 'garganta_itens: leitura') then
    execute 'alter policy "garganta_itens: leitura" on public.garganta_itens using (ativo = true or (select public.is_staff()))';
  end if;
end $$;
