-- Desfaz a 0063: volta concluir_missao_codigo para a versão da 0047 e remove o que a 0063 criou.
-- Se a 0064 já rodou, desfaça a 0064 ANTES (senão a tela de códigos da staff fica sem fonte).

begin;

CREATE OR REPLACE FUNCTION public.concluir_missao_codigo(p_codigo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_r public.missoes_jogador%rowtype;
  v_m public.missoes%rowtype;
  v_did text;
  v_saldo numeric;
  v_ate timestamptz;
  v_xp jsonb;
  v_xp_total bigint := 0;
  v_extra jsonb;
  v_tipo text;
  v_valor bigint;
  v_moeda text;
  v_pendentes jsonb := '[]'::jsonb;
  v_conc jsonb;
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

  -- Recompensa principal
  if v_m.recompensa_valor > 0 then
    if v_m.recompensa_tipo = 'xp' then
      v_xp_total := v_xp_total + v_m.recompensa_valor;
    else
      v_moeda := case when v_m.recompensa_tipo = 'stoken' then 's_token' else 'sryo' end;
      v_saldo := public.iro_creditar(v_uid, v_moeda, v_m.recompensa_valor);
      insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, autor_id, moeda)
      values (v_uid, v_m.recompensa_valor, greatest(0, trunc(v_saldo))::bigint, 'missao',
        left('Missão: ' || v_m.titulo, 200), null, v_moeda);
    end if;
  end if;

  -- Extras: XP somado aqui (mantém o retorno de nível/faixa); o resto pela concessão única (0047),
  -- que também entrega lootbox e prêmio de RP e avisa a staff do que ficou pendente.
  for v_extra in select value from jsonb_array_elements(coalesce(v_m.recompensas_extras, '[]'::jsonb)) loop
    if v_extra->>'tipo' = 'xp' and (v_extra->>'valor') ~ '^[0-9]{1,7}$' then
      v_xp_total := v_xp_total + least((v_extra->>'valor')::bigint, 1000000);
    end if;
  end loop;
  v_conc := public.conceder_recompensas(v_uid,
    coalesce((select jsonb_agg(e) from jsonb_array_elements(coalesce(v_m.recompensas_extras, '[]'::jsonb)) e
               where e->>'tipo' is distinct from 'xp'), '[]'::jsonb),
    'missao', 'Missão (extra): ' || v_m.titulo, null);
  v_pendentes := coalesce(v_conc->'pendentes', '[]'::jsonb);

  if v_xp_total > 0 then
    perform public.iro_garantir_jogador(v_did);
    select public.iro_valor(xp) into v_saldo from public.player_status where user_id = v_did for update;
    v_xp := public.iro_definir_xp(v_did, v_saldo + v_xp_total);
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
    jsonb_build_object('missao', v_m.titulo, 'recompensa_tipo', v_m.recompensa_tipo, 'recompensa_valor', v_m.recompensa_valor,
                       'extras', v_m.recompensas_extras, 'itens_pendentes', v_pendentes)
      || case when v_xp is null then '{}'::jsonb
              else jsonb_build_object('xp', v_xp->'xp', 'nivel', v_xp->'nivel', 'nivel_antes', v_xp->'nivel_antes') end);
  return jsonb_build_object('ok', true, 'tipo', v_m.recompensa_tipo, 'valor', v_m.recompensa_valor, 'disponivel_em', v_ate,
                            'extras', v_m.recompensas_extras, 'itens_pendentes', v_pendentes)
      || case when v_xp is null then '{}'::jsonb
              else jsonb_build_object('xp', v_xp->'xp', 'nivel', v_xp->'nivel', 'nivel_antes', v_xp->'nivel_antes',
                                      'mudou_faixa', v_xp->'mudou_faixa') end;
end $function$;
revoke all on function public.concluir_missao_codigo(text) from public, anon;
grant execute on function public.concluir_missao_codigo(text) to authenticated;

drop function if exists public.staff_codigos_missoes();
drop table if exists public.missao_codigo_tentativas;

commit;
