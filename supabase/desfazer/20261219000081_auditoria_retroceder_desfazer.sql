-- Desfaz a 0081 (rode antes o desfazer da 0082). compra_estornar e operacao_unica voltam a ser as de produção de 19/12/2026.
-- ATENÇÃO: as tabelas abaixo guardam os estornos parciais. Se já houve algum, comente os dois drops de tabela:
-- sem elas, uma compra estornada em parte poderia ser estornada de novo por inteiro pela função antiga.
begin;

CREATE OR REPLACE FUNCTION public.compra_estornar(p_compra bigint, p_motivo text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid      uuid := auth.uid();
  v_motivo   text := btrim(coalesce(p_motivo, ''));
  v_c        public.compras%rowtype;
  v_item     public.itens%rowtype;
  v_stock    public.leth_shop_stock%rowtype;
  v_did      text;
  v_staff    text;
  v_chave    text;
  v_tem      integer;
  v_tirar    integer;
  v_sryo     numeric;
  v_stk      numeric;
  v_estoque  integer;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode estornar compras.';
  end if;
  if char_length(v_motivo) < 3 then
    raise exception 'motivo_obrigatorio' using detail = 'Informe o motivo do estorno.';
  end if;

  select * into v_c from public.compras where id = p_compra for update;
  if not found then
    raise exception 'compra_nao_encontrada' using detail = 'Compra não encontrada.';
  end if;
  if v_c.estornada then
    raise exception 'compra_ja_estornada' using detail = 'Esta compra já foi estornada.';
  end if;

  perform 1 from public.profiles where id = v_c.jogador_id for update;
  select * into v_item from public.itens where id = v_c.item_id for update;
  v_did := public.iro_discord_id(v_c.jogador_id);
  select discord_id into v_staff from public.profiles where id = v_uid;
  v_chave := 'leth_shop_' || v_item.leth_item_id;

  perform public.iro_garantir_jogador(v_did);
  perform 1 from public.player_status where user_id = v_did for update;
  select public.iro_valor(vars ->> v_chave)::integer into v_tem from public.player_vars where user_id = v_did for update;
  select * into v_stock from public.leth_shop_stock where item_id = v_item.leth_item_id for update;

  perform set_config('sw3.sistema', '1', true);

  -- Tira do inventário o que o jogador ainda tem (até a quantidade comprada) e devolve ao estoque.
  v_tirar := least(coalesce(v_tem, 0), v_c.quantidade);
  if v_tirar > 0 then
    perform public.iro_somar_var(v_did, v_chave, -v_tirar);
  end if;
  if v_stock.item_id is not null then
    -- 80 a 99 é infinito no bot: não soma (99 + 1 viraria finito) nem entra na faixa por causa do estorno.
    v_estoque := case
      when v_stock.quantidade between 80 and 99 then v_stock.quantidade
      when v_stock.quantidade < 80 then least(v_stock.quantidade + v_c.quantidade, 79)
      else v_stock.quantidade + v_c.quantidade end;
    update public.leth_shop_stock
       set quantidade = v_estoque, vendidos = greatest(0, vendidos - v_c.quantidade)
     where item_id = v_stock.item_id;
  end if;

  -- Devolve cada moeda pelo que foi pago e desfaz os contadores
  v_sryo := public.iro_creditar(v_c.jogador_id, 'sryo', v_c.pago_sryo);
  v_stk  := public.iro_creditar(v_c.jogador_id, 's_token', v_c.pago_stoken);
  perform public.iro_somar_var(v_did, 'leth_shop_compras', -1);
  perform public.iro_somar_var(v_did, 'leth_shop_gasto_sryo', -v_c.pago_sryo);
  perform public.iro_somar_var(v_did, 'leth_shop_gasto_stoken', -v_c.pago_stoken);

  insert into public.leth_shop_log (codigo, tipo, user_id, staff_id, item_id, item_nome, quantidade,
                                    estoque_antes, estoque_depois, obs)
  values (public.iro_codigo(), 'remocao', v_did, v_staff, coalesce(v_stock.item_id, v_item.leth_item_id),
          coalesce(v_stock.nome, v_item.nome), greatest(v_tirar, 1), v_stock.quantidade, v_estoque,
          left(format('Estorno pelo site da compra %s (devolvidos %s S Ryō e %s S Token): %s',
                      coalesce(v_c.leth_codigo, '#' || v_c.id), v_c.pago_sryo, v_c.pago_stoken, v_motivo), 300));

  if v_c.pago_sryo > 0 then
    insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, compra_id, autor_id, moeda)
    values (v_c.jogador_id, v_c.pago_sryo, greatest(0, trunc(v_sryo))::bigint, 'estorno',
            left(format('Estorno: %s (%sx) — %s', v_item.nome, v_c.quantidade, v_motivo), 200), v_c.id, v_uid, 'sryo');
  end if;
  if v_c.pago_stoken > 0 then
    insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, compra_id, autor_id, moeda)
    values (v_c.jogador_id, v_c.pago_stoken, greatest(0, trunc(v_stk))::bigint, 'estorno',
            left(format('Estorno: %s (%sx) — %s', v_item.nome, v_c.quantidade, v_motivo), 200), v_c.id, v_uid, 's_token');
  end if;

  update public.compras set estornada = true, estornada_em = now(), estornada_por = v_uid where id = v_c.id;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, 'compra_estornada', 'compras', v_c.id::text,
          jsonb_build_object('total', v_c.total, 'quantidade', v_c.quantidade, 'estornada', false),
          jsonb_build_object('pago_sryo', v_c.pago_sryo, 'pago_stoken', v_c.pago_stoken, 'saldo', v_sryo,
                             'saldo_stoken', v_stk, 'motivo', left(v_motivo, 200), 'estornada', true));
  return trunc(v_sryo)::bigint;
end $function$;

CREATE OR REPLACE FUNCTION public.operacao_unica(p_chave uuid, p_operacao text, p_args jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_op  public.operacoes_unicas%rowtype;
  v_res jsonb;
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord para continuar.';
  end if;
  if p_chave is null or p_args is null then
    raise exception 'chave_invalida' using detail = 'Operação inválida. Recarregue a página.';
  end if;

  insert into public.operacoes_unicas (ator_id, chave, operacao, args)
  values (v_uid, p_chave, p_operacao, p_args) on conflict do nothing;
  if not found then
    select * into v_op from public.operacoes_unicas where ator_id = v_uid and chave = p_chave;
    if v_op.operacao <> p_operacao or v_op.args <> p_args then
      raise exception 'chave_reutilizada' using detail = 'Os dados mudaram. Recarregue a página e tente de novo.';
    end if;
    return case when jsonb_typeof(v_op.resultado) = 'object'
      then v_op.resultado || '{"idempotente": true}'::jsonb else v_op.resultado end;
  end if;

  v_res := case p_operacao
    when 'ajustar_ryo' then to_jsonb(public.ajustar_ryo(
      p_jogador => (p_args ->> 'p_jogador')::uuid, p_valor => (p_args ->> 'p_valor')::bigint,
      p_motivo => p_args ->> 'p_motivo', p_moeda => coalesce(p_args ->> 'p_moeda', 'sryo')))
    when 'staff_ajustar_xp' then public.staff_ajustar_xp(
      p_jogador => (p_args ->> 'p_jogador')::uuid, p_modo => p_args ->> 'p_modo',
      p_valor => (p_args ->> 'p_valor')::bigint, p_motivo => p_args ->> 'p_motivo')
    when 'inventario_ajustar' then to_jsonb(public.inventario_ajustar(
      p_jogador => (p_args ->> 'p_jogador')::uuid, p_item => (p_args ->> 'p_item')::bigint,
      p_delta => (p_args ->> 'p_delta')::integer, p_motivo => p_args ->> 'p_motivo'))
    when 'garganta_comprar' then public.garganta_comprar(
      p_item_id => (p_args ->> 'p_item_id')::bigint, p_quantidade => (p_args ->> 'p_quantidade')::integer,
      p_moeda => p_args ->> 'p_moeda')
  end;
  if v_res is null then
    raise exception 'operacao_invalida' using detail = 'Operação inválida.';
  end if;

  update public.operacoes_unicas set resultado = v_res where ator_id = v_uid and chave = p_chave;
  delete from public.operacoes_unicas where ator_id = v_uid and criado_em < now() - interval '30 days';
  return v_res;
end $function$;

drop function if exists public.auditoria_previa(bigint);
drop function if exists public.auditoria_retroceder(bigint, text[], text);
drop function if exists public.auditoria_estornar(bigint, integer, text);
drop function if exists public.auditoria_plano(bigint);
drop function if exists public.auditoria_recriar(text, jsonb);
drop function if exists public.auditoria_unidades_livres(text, text);
drop function if exists public.auditoria_estoque_volta(integer, integer, integer, boolean);
drop function if exists public.auditoria_grupo(text, text);
drop function if exists public.auditoria_campos(text);
drop function if exists public.auditoria_reversivel(text, text);
drop function if exists public.auditoria_legivel(text, jsonb, integer);
drop table if exists public.audit_reversoes;
drop table if exists public.compras_estornos;

notify pgrst, 'reload schema';
commit;
