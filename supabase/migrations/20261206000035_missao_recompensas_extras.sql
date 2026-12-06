-- 0035 · Missão com várias recompensas.
--
-- A recompensa principal continua em recompensa_tipo / recompensa_valor (0030).
-- Agora a missão também pode ter "extras": mais S Ryō, S Token, XP e itens do catálogo,
-- entregues juntos quando o jogador conclui com o código da Staff.
--
-- Formato de missoes.recompensas_extras (máx. 8):
--   [{"tipo":"sryo"|"stoken"|"xp", "valor": 1..1000000}
--    {"tipo":"item", "item_id": <public.itens.id>, "valor": 1..999, "nome": "<nome para exibir>"}]
--
-- Aplicar depois da 0033 (concluir_missao_codigo com XP e nível) e da 0034.

begin;

alter table public.missoes
  add column if not exists recompensas_extras jsonb not null default '[]'::jsonb;

alter table public.missoes drop constraint if exists missoes_recompensas_extras_chk;
alter table public.missoes add constraint missoes_recompensas_extras_chk
  check (jsonb_typeof(recompensas_extras) = 'array' and jsonb_array_length(recompensas_extras) <= 8);

-- ---------- Listas de missões passam a devolver as extras ----------
drop function if exists public.minhas_missoes();
create function public.minhas_missoes()
returns table (
  id bigint, titulo text, descricao text, tipo public.missao_tipo, rank char(1), recompensa_ryo integer,
  estado text, disponivel_em timestamptz, iniciada_em timestamptz, registro_id bigint,
  recompensa_tipo text, recompensa_valor integer, recompensas_extras jsonb
)
language sql stable security definer set search_path = public as $$
  select m.id, m.titulo, m.descricao, m.tipo, m.rank,
         case when m.recompensa_tipo = 'sryo' then m.recompensa_valor else 0 end,
         case when u.status = 'em_andamento' then 'em_andamento'
              when u.status = 'aguardando' and u.disponivel_em > now() then 'aguardando'
              when u.disponivel_em > now() then 'recarga'
              else 'disponivel' end,
         case when u.disponivel_em > now() then u.disponivel_em end,
         u.iniciada_em, u.id, m.recompensa_tipo, m.recompensa_valor, m.recompensas_extras
  from public.missoes m
  left join lateral (
    select * from public.missoes_jogador x
    where x.jogador_id = auth.uid() and x.missao_id = m.id
    order by x.iniciada_em desc limit 1
  ) u on true
  where m.ativa and auth.uid() is not null
  order by m.tipo, m.ordem, m.id
$$;
revoke all on function public.minhas_missoes() from public, anon;
grant execute on function public.minhas_missoes() to authenticated;

drop function if exists public.quadro_missoes();
create function public.quadro_missoes()
returns table (
  id bigint, titulo text, descricao text, tipo public.missao_tipo, rank char(1), recompensa_ryo integer,
  recompensa_tipo text, recompensa_valor integer, recompensas_extras jsonb
)
language sql stable security definer set search_path = public as $$
  select m.id, m.titulo, m.descricao, m.tipo, m.rank,
         case when m.recompensa_tipo = 'sryo' then m.recompensa_valor else 0 end,
         m.recompensa_tipo, m.recompensa_valor, m.recompensas_extras
  from public.missoes m where m.ativa order by m.tipo, m.ordem, m.id
$$;
revoke all on function public.quadro_missoes() from public;
grant execute on function public.quadro_missoes() to anon, authenticated;

-- ---------- Entrega interna de item (sem checar cargo) ----------
-- Mesma escrita do inventario_ajustar (estoque do bot, var leth_shop_<id>, leth_shop_log),
-- só para entrada positiva. Não é exposta ao navegador: só funções security definer chamam.
-- Devolve false (sem gravar nada) se o item não existe no bot ou falta estoque.
create or replace function public.iro_entregar_item_interno(
  p_jogador uuid, p_item bigint, p_qtd integer, p_motivo text
) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_item  public.itens%rowtype;
  v_stock public.leth_shop_stock%rowtype;
  v_did   text;
  v_chave text;
begin
  if p_qtd is null or p_qtd <= 0 then return false; end if;
  select * into v_item from public.itens where id = p_item;
  if not found or v_item.leth_item_id is null then return false; end if;

  select * into v_stock from public.leth_shop_stock where item_id = v_item.leth_item_id for update;
  if not found or v_stock.quantidade < p_qtd then return false; end if;

  v_did := public.iro_discord_id(p_jogador);
  v_chave := 'leth_shop_' || v_item.leth_item_id;
  perform public.iro_garantir_jogador(v_did);
  perform 1 from public.player_status where user_id = v_did for update;

  update public.leth_shop_stock
     set quantidade = quantidade - p_qtd, entregues = entregues + p_qtd
   where item_id = v_stock.item_id;
  perform public.iro_somar_var(v_did, 'leth_shop_entregas', 1);
  perform public.iro_somar_var(v_did, v_chave, p_qtd);

  insert into public.leth_shop_log (codigo, tipo, user_id, staff_id, item_id, item_nome, quantidade,
                                    estoque_antes, estoque_depois, obs)
  values (public.iro_codigo(), 'entrega', v_did, null, v_stock.item_id, v_stock.nome, p_qtd,
          v_stock.quantidade, v_stock.quantidade - p_qtd, left('Site: ' || coalesce(p_motivo, ''), 200));
  return true;
end $$;
revoke all on function public.iro_entregar_item_interno(uuid, bigint, integer, text) from public, anon, authenticated;

-- ---------- Conclusão por código: principal + extras ----------
-- Igual à 0033; depois da recompensa principal entrega as extras.
-- Todo XP (principal + extras) é somado e gravado de uma vez (um único cálculo de nível).
-- Item sem estoque não trava a conclusão: volta em "itens_pendentes" para a Staff entregar.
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
  v_xp_total bigint := 0;
  v_extra jsonb;
  v_tipo text;
  v_valor bigint;
  v_moeda text;
  v_pendentes jsonb := '[]'::jsonb;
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

  -- Extras
  for v_extra in select value from jsonb_array_elements(coalesce(v_m.recompensas_extras, '[]'::jsonb)) loop
    v_tipo := v_extra->>'tipo';
    v_valor := case when (v_extra->>'valor') ~ '^[0-9]{1,7}$' then (v_extra->>'valor')::bigint else 0 end;
    continue when v_valor <= 0;
    if v_tipo = 'xp' then
      v_xp_total := v_xp_total + least(v_valor, 1000000);
    elsif v_tipo in ('sryo', 'stoken') then
      v_moeda := case when v_tipo = 'stoken' then 's_token' else 'sryo' end;
      v_saldo := public.iro_creditar(v_uid, v_moeda, least(v_valor, 1000000));
      insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, autor_id, moeda)
      values (v_uid, least(v_valor, 1000000), greatest(0, trunc(v_saldo))::bigint, 'missao',
        left('Missão (extra): ' || v_m.titulo, 200), null, v_moeda);
    elsif v_tipo = 'item' and (v_extra->>'item_id') ~ '^[0-9]{1,18}$' then
      if not public.iro_entregar_item_interno(v_uid, (v_extra->>'item_id')::bigint, least(v_valor, 999)::integer,
                                              'Missão: ' || v_m.titulo) then
        v_pendentes := v_pendentes || jsonb_build_array(v_extra);
      end if;
    end if;
  end loop;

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
end $$;
revoke all on function public.concluir_missao_codigo(text) from public, anon;
grant execute on function public.concluir_missao_codigo(text) to authenticated;

commit;
