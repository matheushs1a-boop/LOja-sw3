-- =====================================================================
-- Loja SW3 — 0072: saldos() devolve também o Ryō do bot (coluna própria)
--
-- O site lê S Ryō e S Token por saldos() em toda página logada e na lista da staff.
-- A moeda Ryō (player_vars.vars ->> 'ryo') entra como 4ª coluna, `ryo`, sem nenhuma
-- requisição nova. As três moedas continuam separadas: sryo, s_token e ryo.
-- Mudar as colunas de saída exige drop + create (feito na mesma transação).
-- Desfazer: supabase/desfazer/20261215000072_saldos_com_ryo_desfazer.sql
-- =====================================================================
begin;
drop function if exists public.saldos(uuid[]);
create function public.saldos(p_jogadores uuid[] default null)
returns table (jogador_id uuid, sryo numeric, s_token numeric, ryo numeric)
language sql stable security definer set search_path = public as $$
  select p.id, public.iro_valor(ps.sryo), public.iro_valor(ps.s_token),
         coalesce(public.iro_valor(pv.vars ->> 'ryo'), 0)
    from public.profiles p
    left join public.player_status ps on ps.user_id = p.discord_id
    left join public.player_vars pv on pv.user_id = p.discord_id
   where (p.id = (select auth.uid()) or (select public.is_staff()))
     and (p_jogadores is null or p.id = any (p_jogadores))
$$;
revoke all on function public.saldos(uuid[]) from public, anon;
grant execute on function public.saldos(uuid[]) to authenticated, service_role;
notify pgrst, 'reload schema';
commit;
