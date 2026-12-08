-- 0052 · Remove duas versões ANTIGAS de RPC que continuam vivas por sobrecarga.
--
-- Status: DESTRUTIVO (DROP FUNCTION). PRECISA DE PERMISSÃO EXPLÍCITA DO DONO.
--
-- O que acontece hoje:
--   O Postgres trata uma lista de parâmetros diferente como OUTRA função. Quando a
--   0013 criou avaliar_missao(..., p_recompensa_override) e
--   combate_encerrar(..., p_recompensa_override), as versões antigas não foram
--   substituídas e seguem liberadas para "authenticated":
--     * avaliar_missao(bigint, boolean, text)      (0009, reescrita na 0012)
--     * combate_encerrar(bigint, uuid[])           (0011, reescrita na 0012)
--   Ambas ainda checam se quem chama é staff, mas pulam as regras novas
--   (recompensas extras, tipo de recompensa xp/stoken, limites do override e a
--   trava de staff pagando a si mesma nos extras). Também deixam ambíguas as
--   chamadas com 3 argumentos nomeados ("could not choose best candidate").
--
-- O site usa SEMPRE as versões novas (src/app/missoes/actions.ts e
-- src/app/admin/combate/actions.ts passam p_recompensa_override). Antes de aplicar,
-- confirme que o bot Iro também não chama as versões antigas.
--
-- Conferência ANTES (somente leitura), para ver o que existe no banco de verdade:
--   select p.oid::regprocedure
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--   where n.nspname = 'public' and p.proname in ('avaliar_missao', 'combate_encerrar');

drop function if exists public.avaliar_missao(bigint, boolean, text);
drop function if exists public.combate_encerrar(bigint, uuid[]);
