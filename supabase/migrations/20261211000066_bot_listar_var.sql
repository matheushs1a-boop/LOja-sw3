-- 0066 · Bot Iro: ranking por variável sem baixar o jsonb de todos os jogadores (E8).
--
-- Antes: SplitStore.list_values("user", nome) com uma variável fora de STATUS_COLS lia
-- `user_id, vars` (o jsonb INTEIRO) de todos os jogadores, paginado de 1000 em 1000, e
-- filtrava no Python. Agora o banco devolve só (user_id, valor) de quem tem a variável.
--
-- Só SOMA uma função; não muda tabela nem dado. O bot antigo continua funcionando sem ela
-- (o diff do bot cai no caminho antigo se a função não existir).
-- Mesmo padrão de cc_merge_player_vars: search_path vazio, só service_role executa.
-- Desfazer: supabase/desfazer/20261211000066_bot_listar_var_desfazer.sql

create or replace function public.cc_listar_var(p_nome text)
returns table (user_id text, valor text)
language sql stable set search_path to '' as $$
  select v.user_id, v.vars ->> p_nome
  from public.player_vars v
  where v.vars ? p_nome
  order by v.user_id
$$;

revoke execute on function public.cc_listar_var(text) from public, anon, authenticated;
grant execute on function public.cc_listar_var(text) to service_role;
