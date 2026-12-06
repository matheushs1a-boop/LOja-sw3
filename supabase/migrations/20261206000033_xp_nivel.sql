-- 0033 · XP e nível do bot Iro no site.
--
-- Fonte da verdade: player_status.xp (texto). O nível é derivado dele pela mesma
-- regra do bot (ccpy/levels.py): sair do nível L para L+1 custa 5·L² + 50·L + 100 XP;
-- o nível é o maior L cujo XP acumulado cabe no xp, de 0 a 100. No 100 o bot não
-- dá mais XP, então o site também trava o xp no total do nível 100 (1.899.250).
--
-- O site grava xp e nivel juntos, na mesma linha travada. HP e Chakra NÃO são
-- recalculados aqui (isso é do !rs do bot): quando o nível muda de faixa, a
-- resposta avisa para o jogador usar !rs.
--
-- Também: conclusão de missão por código de 5 dígitos com limite de tentativas.
--
-- Depende da 0030 (missões com recompensa em XP) e da 0032 (is_moderador).

begin;

-- ---------- 1. Regra de nível ----------
-- XP acumulado para chegar ao nível p_nivel (0 → 0, 1 → 100, 100 → 1.899.250).
create or replace function public.iro_xp_para_nivel(p_nivel integer)
returns numeric language sql immutable set search_path = '' as $$
  select case when n <= 0 then 0::numeric
              else (5 * (n - 1) * n * (2 * n - 1) / 6 + 25 * (n - 1) * n + 100 * n)::numeric end
    from (select least(greatest(coalesce(p_nivel, 0), 0), 100)::bigint as n) x
$$;

create or replace function public.iro_nivel_por_xp(p_xp numeric)
returns integer language sql immutable set search_path = '' as $$
  select coalesce(max(l), 0)::integer
    from generate_series(0, 100) as l
   where public.iro_xp_para_nivel(l) <= coalesce(p_xp, 0)
$$;

-- Nível inicial da faixa de HP/Chakra do bot (o nível 0 usa a faixa do 1).
create or replace function public.iro_faixa_nivel(p_nivel integer)
returns integer language sql immutable set search_path = '' as $$
  select case
    when p_nivel >= 90 then 90 when p_nivel >= 85 then 85 when p_nivel >= 80 then 80
    when p_nivel >= 75 then 75 when p_nivel >= 70 then 70 when p_nivel >= 65 then 65
    when p_nivel >= 60 then 60 when p_nivel >= 55 then 55 when p_nivel >= 40 then 40
    when p_nivel >= 35 then 35 when p_nivel >= 30 then 30 when p_nivel >= 25 then 25
    when p_nivel >= 20 then 20 when p_nivel >= 10 then 10 else 1 end
$$;

-- ---------- 2. Gravação (interna; só outras funções chamam) ----------
-- Define o xp de um jogador do bot e acerta o nivel na mesma escrita.
-- Trava a linha; cria a linha do jogador se ainda não existir.
create or replace function public.iro_definir_xp(p_discord_id text, p_xp numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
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
end $$;
revoke all on function public.iro_definir_xp(text, numeric) from public, anon, authenticated;

-- ---------- 3. Leitura ----------
-- XP e nível. Jogador vê o próprio; staff (ADM/DONO/staff) vê todos.
create or replace function public.xp_niveis(p_jogadores uuid[] default null)
returns table (jogador_id uuid, xp numeric, nivel integer)
language sql stable security definer set search_path = public as $$
  select p.id, public.iro_valor(ps.xp), public.iro_nivel_por_xp(public.iro_valor(ps.xp))
    from public.profiles p
    left join public.player_status ps on ps.user_id = p.discord_id
   where (p.id = (select auth.uid()) or (select public.is_moderador()))
     and (p_jogadores is null or p.id = any (p_jogadores))
$$;
revoke all on function public.xp_niveis(uuid[]) from public, anon;
grant execute on function public.xp_niveis(uuid[]) to authenticated;

-- ---------- 4. Ajuste pela staff ----------
-- p_modo: 'adicionar' | 'remover' (soma/subtrai p_valor XP),
--         'definir_xp' (xp = p_valor), 'definir_nivel' (xp = início do nível p_valor).
-- Mesmas regras de alvo do ajustar_ryo (0032).
create or replace function public.staff_ajustar_xp(p_jogador uuid, p_modo text, p_valor bigint, p_motivo text)
returns jsonb language plpgsql security definer set search_path = public as $$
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
end $$;
revoke all on function public.staff_ajustar_xp(uuid, text, bigint, text) from public, anon;
grant execute on function public.staff_ajustar_xp(uuid, text, bigint, text) to authenticated;

-- ---------- 5. Conclusão de missão por código (5 dígitos) ----------
-- Contra chute: 5 códigos errados seguidos trocam o código (a staff vê o novo no painel).
alter table public.missoes_jogador
  add column if not exists tentativas_codigo integer not null default 0;
-- ---------- 5. Recompensa de missão em XP também acerta o nível ----------
-- Igual à 0030, mais: código de 5 dígitos com limite de tentativas, e o ramo de XP
-- usa iro_definir_xp (xp + nivel juntos), com nível e aviso de !rs na resposta.
create or replace function public.concluir_missao_codigo(p_codigo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_r public.missoes_jogador%rowtype;
  v_m public.missoes%rowtype;
  v_did text;
  v_saldo numeric;
  v_ate timestamptz;
  v_xp jsonb;
begin
  if v_uid is null then raise exception 'nao_autenticado' using detail = 'Entre com o Discord para concluir a missão.'; end if;
  select * into v_r from public.missoes_jogador
   where jogador_id = v_uid and status = 'em_andamento' for update;
  if not found then raise exception 'sem_missao' using detail = 'Você não tem missão em andamento.'; end if;
  if btrim(coalesce(p_codigo, '')) !~ '^[0-9]{1,5}$'
     or lpad(btrim(p_codigo), 5, '0') <> v_r.codigo_conclusao then
    if v_r.tentativas_codigo + 1 >= 5 then
      update public.missoes_jogador
         set codigo_conclusao = public.missao_novo_codigo(), tentativas_codigo = 0
       where id = v_r.id;
      return jsonb_build_object('ok', false, 'mensagem',
        'Código errado 5 vezes. Um código novo foi gerado: peça à Staff o código atual.');
    end if;
    update public.missoes_jogador set tentativas_codigo = tentativas_codigo + 1 where id = v_r.id;
    return jsonb_build_object('ok', false, 'mensagem', format(
      'Código inválido. Confira com a Staff (%s).',
      case when v_r.tentativas_codigo = 3 then 'resta 1 tentativa'
           else format('restam %s tentativas', 4 - v_r.tentativas_codigo) end));
  end if;

  select * into v_m from public.missoes where id = v_r.missao_id for update;
  v_did := public.iro_discord_id(v_uid);
  if v_m.recompensa_valor > 0 then
    if v_m.recompensa_tipo = 'xp' then
      perform public.iro_garantir_jogador(v_did);
      select public.iro_valor(xp) into v_saldo from public.player_status where user_id = v_did for update;
      v_xp := public.iro_definir_xp(v_did, v_saldo + v_m.recompensa_valor);
      v_saldo := (v_xp->>'xp')::numeric;
    else
      v_saldo := public.iro_creditar(v_uid, case when v_m.recompensa_tipo = 'stoken' then 's_token' else 'sryo' end, v_m.recompensa_valor);
      insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, autor_id, moeda)
      values (v_uid, v_m.recompensa_valor, greatest(0, trunc(v_saldo))::bigint, 'missao',
        left('Missão: ' || v_m.titulo, 200), null, case when v_m.recompensa_tipo = 'stoken' then 's_token' else 'sryo' end);
    end if;
  end if;

  v_ate := now() + public.missao_recarga(v_m.tipo);
  update public.missoes_jogador
     set status = 'concluida', entregue_em = now(), avaliada_em = now(), disponivel_em = v_ate,
         codigo_conclusao = null
   where id = v_r.id;
  execute format('update public.ninja_fichas set %I = %I + 1 where jogador_id = $1',
                 'missoes_' || lower(v_m.rank), 'missoes_' || lower(v_m.rank)) using v_uid;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, 'missao_concluida_codigo', 'missoes_jogador', v_r.id::text,
    jsonb_build_object('missao', v_m.titulo, 'recompensa_tipo', v_m.recompensa_tipo, 'recompensa_valor', v_m.recompensa_valor)
      || case when v_xp is null then '{}'::jsonb
              else jsonb_build_object('xp', v_xp->'xp', 'nivel', v_xp->'nivel', 'nivel_antes', v_xp->'nivel_antes') end);
  return jsonb_build_object('ok', true, 'tipo', v_m.recompensa_tipo, 'valor', v_m.recompensa_valor, 'disponivel_em', v_ate)
      || case when v_xp is null then '{}'::jsonb
              else jsonb_build_object('xp', v_xp->'xp', 'nivel', v_xp->'nivel', 'nivel_antes', v_xp->'nivel_antes',
                                      'mudou_faixa', v_xp->'mudou_faixa') end;
end $$;
revoke all on function public.concluir_missao_codigo(text) from public, anon;
grant execute on function public.concluir_missao_codigo(text) to authenticated;

commit;
