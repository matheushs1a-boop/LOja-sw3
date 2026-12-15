-- Desfaz a 0072: volta saldos() sem a coluna ryo (o site ignora a coluna que faltar).
begin;
drop function if exists public.saldos(uuid[]);
create function public.saldos(p_jogadores uuid[] default null)
returns table (jogador_id uuid, sryo numeric, s_token numeric)
language sql stable security definer set search_path = public as $$
  select p.id, public.iro_valor(ps.sryo), public.iro_valor(ps.s_token)
    from public.profiles p
    left join public.player_status ps on ps.user_id = p.discord_id
   where (p.id = (select auth.uid()) or (select public.is_staff()))
     and (p_jogadores is null or p.id = any (p_jogadores))
$$;
revoke all on function public.saldos(uuid[]) from public, anon;
grant execute on function public.saldos(uuid[]) to authenticated, service_role;
notify pgrst, 'reload schema';
commit;
