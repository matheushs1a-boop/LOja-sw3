-- 0075 · Curva nova de XP/nível do bot (18/12/2026).
--
-- O bot trocou a curva e migrou o XP de todos; o site seguia com a antiga e cortava
-- o XP em 1.899.250 em qualquer prêmio (cupom, lootbox, missão, ajuste da staff).
--
-- Curva nova: sair do nível L custa (L+1)*1.000 (0 a 99) e 10*L*L do 100 em diante.
-- Nível 100 = 5.050.000 XP. Só passa do 100 quem tem quebroulimite3 = "true".
--
-- O site agora só grava `xp`, sem teto: quem grava `nivel` é o bot.
-- Não altera XP de ninguém. Desfazer: supabase/desfazer/20261219000075_xp_curva_nova_desfazer.sql

begin;

-- XP total no início do nível (sem teto; quem chama limita).
create or replace function public.iro_xp_para_nivel(p_nivel integer)
returns numeric language sql immutable set search_path = '' as $$
  select case when n <= 100 then 500 * n * (n + 1)
              else 5050000 + 10 * ((n - 1) * n * (2 * n - 1) / 6 - 328350) end
    from (select least(greatest(coalesce(p_nivel, 0), 0), 1000)::numeric as n) x
$$;

create or replace function public.iro_nivel_por_xp(p_xp numeric, p_sem_teto boolean)
returns integer language sql immutable set search_path = '' as $$
  select coalesce(max(l), 0)::integer
    from generate_series(0, case when p_sem_teto then 1000 else 100 end) as l
   where public.iro_xp_para_nivel(l) <= coalesce(p_xp, 0)
$$;

create or replace function public.iro_nivel_por_xp(p_xp numeric)
returns integer language sql immutable set search_path = '' as $$
  select public.iro_nivel_por_xp(p_xp, false)
$$;

-- Unlimited (3º limite quebrado): sem teto de nível.
create or replace function public.iro_sem_teto(p_discord_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select lower(btrim(vars ->> 'quebroulimite3')) = 'true'
                     from public.player_vars where user_id = p_discord_id), false)
$$;
revoke all on function public.iro_sem_teto(text) from public, anon, authenticated;

-- Grava só o xp. O nível devolvido é calculado, para as mensagens do site.
create or replace function public.iro_definir_xp(p_discord_id text, p_xp numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sem_teto boolean;
  v_antes    numeric;
  v_nv_ant   integer;
  v_depois   numeric := greatest(trunc(coalesce(p_xp, 0)), 0);
  v_nivel    integer;
begin
  perform public.iro_garantir_jogador(p_discord_id);
  select public.iro_valor(xp) into v_antes from public.player_status where user_id = p_discord_id for update;
  v_sem_teto := public.iro_sem_teto(p_discord_id);
  v_nv_ant := public.iro_nivel_por_xp(v_antes, v_sem_teto);
  v_nivel := public.iro_nivel_por_xp(v_depois, v_sem_teto);
  update public.player_status set xp = public.iro_texto(v_depois) where user_id = p_discord_id;
  return jsonb_build_object(
    'xp_antes', v_antes, 'nivel_antes', v_nv_ant,
    'xp', v_depois, 'nivel', v_nivel,
    'mudou_faixa', public.iro_faixa_nivel(v_nv_ant) <> public.iro_faixa_nivel(v_nivel));
end $$;
revoke all on function public.iro_definir_xp(text, numeric) from public, anon, authenticated;

-- Coluna nova (sem_teto) exige drop + create (regra B6).
drop function public.xp_niveis(uuid[]);
create function public.xp_niveis(p_jogadores uuid[] default null)
returns table (jogador_id uuid, xp numeric, nivel integer, sem_teto boolean)
language sql stable security definer set search_path = public as $$
  select j.id, j.xp, public.iro_nivel_por_xp(j.xp, j.sem_teto), j.sem_teto
    from (select p.id, public.iro_valor(ps.xp) as xp, public.iro_sem_teto(p.discord_id) as sem_teto
            from public.profiles p
            left join public.player_status ps on ps.user_id = p.discord_id
           where (p.id = (select auth.uid()) or (select public.is_moderador()))
             and (p_jogadores is null or p.id = any (p_jogadores))) j
$$;
revoke all on function public.xp_niveis(uuid[]) from public, anon;
grant execute on function public.xp_niveis(uuid[]) to authenticated, service_role;

-- Igual à produção; só muda o limite de definir_xp/definir_nivel.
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
  v_sem_teto   boolean;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode ajustar XP.';
  end if;
  if p_modo is null or p_modo not in ('adicionar', 'remover', 'definir_xp', 'definir_nivel') then
    raise exception 'modo_invalido' using detail = 'Escolha adicionar, remover, definir XP ou definir nível.';
  end if;
  if p_valor is null or p_valor < 0
     or (p_modo in ('adicionar', 'remover') and (p_valor = 0 or p_valor > 2000000)) then
    raise exception 'valor_invalido' using detail = 'Valor fora do limite (até 2.000.000 de XP por vez).';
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
  v_sem_teto := public.iro_sem_teto(v_did);
  if (p_modo = 'definir_xp' and p_valor > public.iro_xp_para_nivel(case when v_sem_teto then 1000 else 100 end))
     or (p_modo = 'definir_nivel' and p_valor > case when v_sem_teto then 1000 else 100 end) then
    raise exception 'valor_invalido' using detail = case when v_sem_teto
      then 'Valor fora do limite (nível até 1000).'
      else 'Valor fora do limite (XP até 5.050.000, nível de 0 a 100).' end;
  end if;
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

commit;
