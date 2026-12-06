-- Permite pagar o total calculado pelo banco em S Token com p_pago_stoken = -1.
create or replace function public.comprar_item(
  p_item_id     bigint,
  p_quantidade  integer default 1,
  p_cupom       text default null,
  p_chave       uuid default null,
  p_pago_stoken bigint default null   -- null = automático, 0 = S Ryō, -1 = total em S Token
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid        uuid := auth.uid();
  v_perfil     public.profiles%rowtype;
  v_item       public.itens%rowtype;
  v_evento     public.eventos%rowtype;
  v_cupom      public.cupons%rowtype;
  v_existente  public.compras%rowtype;
  v_ps         public.player_status%rowtype;
  v_stock      public.leth_shop_stock%rowtype;
  v_did        text;
  v_chave_inv  text;
  v_desc_item  integer;
  v_desc_cupom integer := 0;
  v_unit       bigint;
  v_total      bigint;
  v_ja         bigint;
  v_compra     bigint;
  v_sryo       numeric;
  v_stk        numeric;
  v_pago_sryo  bigint;
  v_pago_stk   bigint;
  v_codigo     text := public.iro_codigo();
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord para comprar.';
  end if;
  if p_quantidade is null or p_quantidade < 1 or p_quantidade > 99 then
    raise exception 'quantidade_invalida' using detail = 'Escolha uma quantidade entre 1 e 99.';
  end if;

  -- Travas sempre na mesma ordem: perfil → item do site → jogador do bot → estoque do bot → cupom.
  select * into v_perfil from public.profiles where id = v_uid for update;
  if not found then
    raise exception 'perfil_nao_encontrado' using detail = 'Seu perfil ainda não foi criado. Saia e entre de novo.';
  end if;
  v_did := public.iro_discord_id(v_uid);

  -- Idempotência: a mesma chave devolve a compra já feita, sem cobrar de novo.
  if p_chave is not null then
    select * into v_existente from public.compras where jogador_id = v_uid and chave = p_chave;
    if found then
      select * into v_ps from public.player_status where user_id = v_did;
      return jsonb_build_object(
        'compra_id', v_existente.id,
        'preco_unit', greatest(1, v_existente.total / greatest(1, v_existente.quantidade)),
        'total', v_existente.total,
        'pago_sryo', v_existente.pago_sryo, 'pago_stoken', v_existente.pago_stoken,
        'saldo', public.iro_valor(v_ps.sryo), 'saldo_stoken', public.iro_valor(v_ps.s_token),
        'codigo', v_existente.leth_codigo,
        'idempotente', true);
    end if;
  end if;

  select * into v_item from public.itens where id = p_item_id for update;
  if not found or not v_item.ativo or v_item.leth_item_id is null then
    raise exception 'item_indisponivel' using detail = 'Este item não está mais à venda.';
  end if;

  v_desc_item := v_item.desconto_pct;
  if v_item.evento_id is not null then
    select * into v_evento from public.eventos where id = v_item.evento_id;
    if not found or not v_evento.ativo or now() < v_evento.inicio or now() >= v_evento.fim then
      raise exception 'fora_do_evento' using detail = 'Este item só pode ser comprado durante o evento.';
    end if;
    v_desc_item := greatest(v_desc_item, v_evento.desconto_pct);
  end if;

  perform public.iro_garantir_jogador(v_did);
  select * into v_ps from public.player_status where user_id = v_did for update;
  perform 1 from public.player_vars where user_id = v_did for update;

  select * into v_stock from public.leth_shop_stock where item_id = v_item.leth_item_id for update;
  if not found or not v_stock.ativo or v_stock.valor <= 0 then
    raise exception 'item_indisponivel' using detail = 'Este item não está à venda no momento.';
  end if;
  if v_stock.quantidade <= 0 then
    raise exception 'sem_estoque' using detail = 'Este item esgotou.';
  end if;
  if p_quantidade > v_stock.quantidade then
    raise exception 'sem_estoque' using detail = format('Só restam %s unidade(s).', v_stock.quantidade);
  end if;

  if v_item.limite_por_jogador is not null then
    select coalesce(sum(quantidade), 0) into v_ja
      from public.compras where jogador_id = v_uid and item_id = p_item_id and not estornada;
    if v_ja + p_quantidade > v_item.limite_por_jogador then
      raise exception 'limite_atingido'
        using detail = format('Cada ninja pode comprar no máximo %s deste item.', v_item.limite_por_jogador);
    end if;
  end if;

  if nullif(trim(p_cupom), '') is not null then
    select * into v_cupom from public.cupons where codigo = upper(trim(p_cupom)) for update;
    if not found or not v_cupom.ativo
       or (v_cupom.inicio is not null and now() < v_cupom.inicio)
       or (v_cupom.fim is not null and now() >= v_cupom.fim)
       or (v_cupom.usos_max is not null and v_cupom.usos >= v_cupom.usos_max) then
      raise exception 'cupom_invalido' using detail = 'Este cupom não existe ou já expirou.';
    end if;
    if (select count(*) from public.cupom_usos where cupom_id = v_cupom.id and jogador_id = v_uid) >= v_cupom.usos_por_jogador then
      raise exception 'cupom_ja_usado' using detail = 'Você já usou este cupom o máximo de vezes.';
    end if;
    v_desc_cupom := v_cupom.desconto_pct;
  end if;

  -- Preço do bot (S Ryō e S Token valem 1 para 1), com os descontos do site.
  v_unit  := greatest(1, round(v_stock.valor * (100 - v_desc_item) / 100.0 * (100 - v_desc_cupom) / 100.0));
  v_total := v_unit * p_quantidade;

  -- Divisão do pagamento: pago_sryo + pago_stoken = total, e cada saldo cobre a sua parte.
  v_sryo := public.iro_valor(v_ps.sryo);
  v_stk  := public.iro_valor(v_ps.s_token);
  if p_pago_stoken is null then
    v_pago_sryo := least(greatest(trunc(v_sryo), 0), v_total)::bigint;
    v_pago_stk  := v_total - v_pago_sryo;
  elsif p_pago_stoken = -1 then
    v_pago_sryo := 0;
    v_pago_stk := v_total;
  else
    if p_pago_stoken < 0 or p_pago_stoken > v_total then
      raise exception 'pagamento_invalido' using detail = format('A parte em S Token precisa ficar entre 0 e %s.', v_total);
    end if;
    v_pago_stk  := p_pago_stoken;
    v_pago_sryo := v_total - v_pago_stk;
  end if;
  if v_pago_sryo > greatest(v_sryo, 0) or v_pago_stk > greatest(v_stk, 0) then
    raise exception 'saldo_insuficiente' using detail = case
      when p_pago_stoken is null then format('Faltam %s. Você tem %s S Ryō e %s S Token.',
             public.iro_texto(v_total - greatest(v_sryo, 0) - greatest(v_stk, 0)), public.iro_texto(v_sryo), public.iro_texto(v_stk))
      when v_pago_sryo > greatest(v_sryo, 0) then format('Faltam %s S Ryō para essa divisão.', public.iro_texto(v_pago_sryo - v_sryo))
      else format('Faltam %s S Token para essa divisão.', public.iro_texto(v_pago_stk - v_stk)) end;
  end if;

  perform set_config('sw3.sistema', '1', true);

  -- 1) estoque do bot
  update public.leth_shop_stock
     set quantidade = quantidade - p_quantidade, vendidos = vendidos + p_quantidade
   where item_id = v_stock.item_id;

  -- 2) item no inventário do bot  3) cobrança  4) contadores
  v_chave_inv := 'leth_shop_' || v_stock.item_id;
  perform public.iro_somar_var(v_did, v_chave_inv, p_quantidade);
  if v_pago_sryo > 0 then
    update public.player_status set sryo = public.iro_texto(v_sryo - v_pago_sryo) where user_id = v_did;
  end if;
  if v_pago_stk > 0 then
    update public.player_status set s_token = public.iro_texto(v_stk - v_pago_stk) where user_id = v_did;
  end if;
  perform public.iro_somar_var(v_did, 'leth_shop_compras', 1);
  perform public.iro_somar_var(v_did, 'leth_shop_gasto_sryo', v_pago_sryo);
  perform public.iro_somar_var(v_did, 'leth_shop_gasto_stoken', v_pago_stk);

  -- 5) histórico do bot
  insert into public.leth_shop_log (codigo, tipo, user_id, item_id, item_nome, quantidade, valor_total,
                                    pago_sryo, pago_stoken, estoque_antes, estoque_depois, obs)
  values (v_codigo, 'compra', v_did, v_stock.item_id, v_stock.nome, p_quantidade, v_total,
          v_pago_sryo, v_pago_stk, v_stock.quantidade, v_stock.quantidade - p_quantidade, 'Compra pelo site');

  -- Registros do site (extrato, cupom, nota de entrega para a staff, auditoria)
  insert into public.compras (jogador_id, item_id, quantidade, preco_unit, desconto_item_pct, cupom_id, desconto_cupom_pct,
                              total, chave, pago_sryo, pago_stoken, leth_codigo)
  values (v_uid, p_item_id, p_quantidade, greatest(1, round(v_stock.valor))::integer, v_desc_item, v_cupom.id, v_desc_cupom,
          v_total, p_chave, v_pago_sryo, v_pago_stk, v_codigo)
  returning id into v_compra;

  if v_pago_sryo > 0 then
    insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, compra_id, moeda)
    values (v_uid, -v_pago_sryo, greatest(0, trunc(v_sryo - v_pago_sryo))::bigint, 'compra',
            left(format('Compra: %s (%sx)', v_item.nome, p_quantidade), 200), v_compra, 'sryo');
  end if;
  if v_pago_stk > 0 then
    insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, compra_id, moeda)
    values (v_uid, -v_pago_stk, greatest(0, trunc(v_stk - v_pago_stk))::bigint, 'compra',
            left(format('Compra: %s (%sx)', v_item.nome, p_quantidade), 200), v_compra, 's_token');
  end if;

  if v_cupom.id is not null then
    update public.cupons set usos = usos + 1 where id = v_cupom.id;
    insert into public.cupom_usos (cupom_id, jogador_id, compra_id) values (v_cupom.id, v_uid, v_compra);
  end if;

  insert into public.player_notes (jogador_id, texto, tipo, compra_id)
  values (v_uid, left(format('Entregar %s (%sx) no RP · código %s', v_item.nome, p_quantidade, v_codigo), 300), 'entrega', v_compra);

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, 'compra', 'compras', v_compra::text,
          jsonb_build_object('item', v_item.nome, 'leth_item_id', v_stock.item_id, 'quantidade', p_quantidade,
                             'total', v_total, 'pago_sryo', v_pago_sryo, 'pago_stoken', v_pago_stk,
                             'cupom', v_cupom.codigo, 'codigo', v_codigo));

  return jsonb_build_object(
    'compra_id', v_compra, 'preco_unit', v_unit, 'total', v_total,
    'pago_sryo', v_pago_sryo, 'pago_stoken', v_pago_stk,
    'saldo', v_sryo - v_pago_sryo, 'saldo_stoken', v_stk - v_pago_stk,
    'codigo', v_codigo);
end $$;
