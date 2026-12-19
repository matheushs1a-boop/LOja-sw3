-- Desfaz a 0075: volta as funções como estavam na produção em 19/12/2026.
-- ATENÇÃO: devolve a curva antiga e o corte em 1.899.250 (rebaixa jogadores). Só com os cupons de XP pausados.
begin;
drop function public.xp_niveis(uuid[]);
CREATE OR REPLACE FUNCTION public.iro_xp_para_nivel(p_nivel integer)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case when n <= 0 then 0::numeric
              else (5 * (n - 1) * n * (2 * n - 1) / 6 + 25 * (n - 1) * n + 100 * n)::numeric end
    from (select least(greatest(coalesce(p_nivel, 0), 0), 100)::bigint as n) x
$function$;

CREATE OR REPLACE FUNCTION public.iro_nivel_por_xp(p_xp numeric)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select coalesce(max(l), 0)::integer
    from generate_series(0, 100) as l
   where public.iro_xp_para_nivel(l) <= coalesce(p_xp, 0)
$function$;

CREATE OR REPLACE FUNCTION public.iro_definir_xp(p_discord_id text, p_xp numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_max    numeric := public.iro_xp_para_nivel(100);
  v_antes  numeric;
  v_nv_ant integer;
  v_depois numeric := least(greatest(trunc(coalesce(p_xp, 0)), 0), v_max);
  v_nivel  integer := public.iro_nivel_por_xp(v_depois);
begin
  perform public.iro_garantir_jogador(p_discord_id);
  select public.iro_valor(xp) into v_antes from public.player_status where user_id = p_discord_id for update;
  v_nv_ant := public.iro_nivel_por_xp(v_antes);
  update public.player_status
     set xp = public.iro_texto(v_depois), nivel = public.iro_texto(v_nivel)
   where user_id = p_discord_id;
  return jsonb_build_object(
    'xp_antes', v_antes, 'nivel_antes', v_nv_ant,
    'xp', v_depois, 'nivel', v_nivel,
    'mudou_faixa', public.iro_faixa_nivel(v_nv_ant) <> public.iro_faixa_nivel(v_nivel));
end $function$;

CREATE OR REPLACE FUNCTION public.xp_niveis(p_jogadores uuid[] DEFAULT NULL::uuid[])
 RETURNS TABLE(jogador_id uuid, xp numeric, nivel integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select p.id, public.iro_valor(ps.xp), public.iro_nivel_por_xp(public.iro_valor(ps.xp))
    from public.profiles p
    left join public.player_status ps on ps.user_id = p.discord_id
   where (p.id = (select auth.uid()) or (select public.is_moderador()))
     and (p_jogadores is null or p.id = any (p_jogadores))
$function$;

CREATE OR REPLACE FUNCTION public.staff_ajustar_xp(p_jogador uuid, p_modo text, p_valor bigint, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid        uuid := auth.uid();
  v_alvo_cargo text;
  v_did        text;
  v_atual      numeric;
  v_novo       numeric;
  v_res        jsonb;
  v_motivo     text := btrim(coalesce(p_motivo, ''));
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode ajustar XP.';
  end if;
  if p_modo is null or p_modo not in ('adicionar', 'remover', 'definir_xp', 'definir_nivel') then
    raise exception 'modo_invalido' using detail = 'Escolha adicionar, remover, definir XP ou definir nível.';
  end if;
  if p_valor is null or p_valor < 0
     or (p_modo in ('adicionar', 'remover') and (p_valor = 0 or p_valor > 2000000))
     or (p_modo = 'definir_xp' and p_valor > public.iro_xp_para_nivel(100))
     or (p_modo = 'definir_nivel' and p_valor > 100) then
    raise exception 'valor_invalido'
      using detail = 'Valor fora do limite (XP até 1.899.250, nível de 0 a 100).';
  end if;
  if char_length(v_motivo) < 3 then
    raise exception 'motivo_obrigatorio' using detail = 'Diga o motivo. Ele aparece no histórico da staff.';
  end if;

  select cargo::text into v_alvo_cargo from public.profiles where id = p_jogador for update;
  if not found then
    raise exception 'jogador_nao_encontrado' using detail = 'Jogador não encontrado.';
  end if;
  if not public.is_dono() and (p_jogador = v_uid or v_alvo_cargo in ('admin', 'dono')) then
    raise exception 'sem_permissao' using detail = 'Apenas o dono pode ajustar o XP de membros da staff.';
  end if;
  -- Só ADM/DONO mexem no XP de outro Mod (is_staff() também aceita o Mod desde a 0034).
  if not coalesce((select cargo::text in ('admin', 'dono') from public.profiles where id = v_uid), false)
     and v_alvo_cargo = 'staff' then
    raise exception 'sem_permissao' using detail = 'A staff não pode ajustar o XP de outro membro da staff.';
  end if;

  v_did := public.iro_discord_id(p_jogador);
  perform public.iro_garantir_jogador(v_did);
  select public.iro_valor(xp) into v_atual from public.player_status where user_id = v_did for update;

  v_novo := case p_modo
    when 'adicionar' then v_atual + p_valor
    when 'remover' then v_atual - p_valor
    when 'definir_xp' then p_valor
    else public.iro_xp_para_nivel(p_valor::integer) end;

  v_res := public.iro_definir_xp(v_did, v_novo);

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, 'ajuste_xp', 'player_status', p_jogador::text,
          jsonb_build_object('xp', v_res->'xp_antes', 'nivel', v_res->'nivel_antes'),
          jsonb_build_object('xp', v_res->'xp', 'nivel', v_res->'nivel',
                             'modo', p_modo, 'valor', p_valor, 'motivo', left(v_motivo, 200)));
  return v_res;
end $function$;

revoke all on function public.xp_niveis(uuid[]) from public, anon;
grant execute on function public.xp_niveis(uuid[]) to authenticated, service_role;
drop function public.iro_nivel_por_xp(numeric, boolean);
drop function public.iro_sem_teto(text);
commit;
