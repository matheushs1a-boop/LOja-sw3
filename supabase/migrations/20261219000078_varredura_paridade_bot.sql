-- 0078 · Varredura de 19/12/2026: paridade com o bot, estoque, preço e chave única.
-- Funções recriadas a partir da definição real da produção; não altera dados existentes.
-- Desfazer: supabase/desfazer/20261219000078_varredura_paridade_bot_desfazer.sql

begin;

-- ---------- 1. Histórico do bot ----------
-- O bot grava também consumo, devolução, conversão e catálogo; o banco recusava e o registro
-- sumia. Conversão não tem item.
alter table public.leth_shop_log drop constraint leth_shop_log_tipo_check;
alter table public.leth_shop_log add constraint leth_shop_log_tipo_check
  check (tipo in ('compra', 'entrega', 'remocao', 'estoque', 'consumo', 'devolucao', 'conversao', 'catalogo'));
alter table public.leth_shop_log alter column item_id drop not null;

-- ---------- 2. Nível pelo xp (o bot faz assim) ----------
create or replace function public.iro_nivel_por_xp(p_xp numeric, p_sem_teto boolean)
returns integer language sql immutable set search_path = '' as $$
  -- Até o 100 a curva é 500·n·(n+1): resolve direto. A série só serve a quem tem Unlimited.
  select case
    when coalesce(p_xp, 0) < 5050000 then floor((sqrt(1 + greatest(coalesce(p_xp, 0), 0) / 125.0) - 1) / 2)::integer
    when not coalesce(p_sem_teto, false) then 100
    else (select max(l)::integer from generate_series(100, 1000) as l where public.iro_xp_para_nivel(l) <= p_xp)
  end
$$;

CREATE OR REPLACE FUNCTION public.comprar_item_ryo(p_item_id text, p_quantidade integer DEFAULT 1, p_chave uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid      uuid := auth.uid();
  v_did      text;
  v_existente public.compras_ryo%rowtype;
  v_stock    public.leth_shop_stock%rowtype;
  v_ps       public.player_status%rowtype;
  v_vars     jsonb;
  v_infinito boolean;
  v_antes    integer;
  v_depois   integer;
  v_unit     numeric;
  v_total    numeric;
  v_ryo      numeric;
  v_faltam   text[] := '{}';
  v_req      text;
  v_tipo     text;
  v_valor    text;
  v_nome     text;
  v_compra   bigint;
  v_codigo   text := public.iro_codigo();
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord para comprar.';
  end if;
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'A Loja de Ryo está liberada só para a staff por enquanto.';
  end if;
  if p_item_id is null or p_item_id !~ '^[0-9]{4,9}$' or p_item_id::bigint < 1000 then
    raise exception 'item_indisponivel' using detail = 'Este item não existe na Loja de Ryo.';
  end if;
  if p_quantidade is null or p_quantidade < 1 or p_quantidade > 99 then
    raise exception 'quantidade_invalida' using detail = 'Escolha uma quantidade entre 1 e 99.';
  end if;

  perform 1 from public.profiles where id = v_uid for update;
  if not found then
    raise exception 'perfil_nao_encontrado' using detail = 'Seu perfil ainda não foi criado. Saia e entre de novo.';
  end if;
  v_did := public.iro_discord_id(v_uid);

  if p_chave is not null then
    select * into v_existente from public.compras_ryo where jogador_id = v_uid and chave = p_chave;
    if found then
      return jsonb_build_object(
        'compra_id', v_existente.id, 'item_id', v_existente.leth_item_id, 'nome', v_existente.item_nome,
        'quantidade', v_existente.quantidade, 'total', v_existente.total,
        'saldo_ryo', v_existente.saldo_apos, 'codigo', v_existente.leth_codigo, 'idempotente', true);
    end if;
  end if;

  perform public.iro_garantir_jogador(v_did);
  select * into v_ps from public.player_status where user_id = v_did for update;
  select vars into v_vars from public.player_vars where user_id = v_did for update;

  select * into v_stock from public.leth_shop_stock where item_id = p_item_id for update;
  if not found or v_stock.excluido or lower(coalesce(v_stock.moeda, 'sryo')) <> 'ryo' then
    raise exception 'item_indisponivel' using detail = 'Este item não existe na Loja de Ryo.';
  end if;
  v_nome := btrim(v_stock.nome);
  if v_stock.disponivel_ate is not null and v_stock.disponivel_ate <= now() then
    raise exception 'item_indisponivel' using detail = format('%s não está mais disponível.', v_nome);
  end if;

  foreach v_req in array string_to_array(coalesce(v_stock.requisitos, ''), ',') loop
    continue when position(':' in v_req) = 0;
    v_tipo := btrim(split_part(v_req, ':', 1));
    v_valor := btrim(split_part(v_req, ':', 2));
    if v_tipo = 'level' then
      if public.iro_nivel_por_xp(public.iro_valor(v_ps.xp), public.iro_sem_teto(v_did)) < coalesce(nullif(v_valor, '')::numeric, 0) then
        v_faltam := v_faltam || format('Level %s', v_valor);
      end if;
    elsif not exists (select 1 from public.user_roles ur where ur.user_id = v_uid and ur.discord_role_id = v_valor) then
      v_faltam := v_faltam || coalesce((select 'cargo ' || display_name from public.discord_roles where discord_role_id = v_valor),
                                       'um cargo do Discord');
    end if;
  end loop;
  if cardinality(v_faltam) > 0 then
    raise exception 'requisitos' using detail = 'Requisitos não cumpridos: ' || array_to_string(v_faltam, ', ')
      || '. Se você já cumpre, compre pelo bot (!shop).';
  end if;

  if not v_stock.ativo or v_stock.valor <= 0 then
    raise exception 'item_indisponivel' using detail = format('%s não está à venda.', v_nome);
  end if;
  v_antes := v_stock.quantidade;
  v_infinito := v_antes between 80 and 99;
  if v_antes <= 0 then
    raise exception 'sem_estoque' using detail = format('%s está esgotado.', v_nome);
  end if;
  if p_quantidade > v_antes and not v_infinito then
    raise exception 'sem_estoque' using detail = format('Só restam %s de %s.', v_antes, v_nome);
  end if;

  v_unit := v_stock.valor;
  v_total := v_unit * p_quantidade;
  v_ryo := public.iro_valor(v_vars ->> 'ryo');
  if v_ryo < v_total then
    raise exception 'saldo_insuficiente'
      using detail = format('Ryo insuficiente: custa %s e você tem %s. Converta S-Ryo no Discord com !converter.',
                            public.iro_texto(v_total), public.iro_texto(greatest(v_ryo, 0)));
  end if;
  v_depois := case when v_infinito then v_antes else v_antes - p_quantidade end;

  perform set_config('sw3.sistema', '1', true);

  update public.leth_shop_stock
     set quantidade = v_depois, vendidos = vendidos + p_quantidade,
         atualizado_em = now(), atualizado_por = v_did
   where item_id = v_stock.item_id;
  perform public.iro_somar_var(v_did, 'leth_shop_' || v_stock.item_id, p_quantidade);
  perform public.iro_somar_var(v_did, 'ryo', -v_total);
  perform public.iro_somar_var(v_did, 'leth_shop_compras', 1);
  perform public.iro_somar_var(v_did, 'leth_shop_gasto_ryo', v_total);

  insert into public.leth_shop_log (codigo, tipo, user_id, item_id, item_nome, quantidade, valor_total,
                                    pago_sryo, pago_stoken, estoque_antes, estoque_depois, obs)
  values (v_codigo, 'compra', v_did, v_stock.item_id, v_nome, p_quantidade, v_total,
          0, 0, v_antes, v_depois, format('moeda=ryo %s · compra pelo site', public.iro_texto(v_total)));

  insert into public.compras_ryo (jogador_id, leth_item_id, item_nome, quantidade, preco_unit, total, saldo_apos, chave, leth_codigo)
  values (v_uid, v_stock.item_id, v_nome, p_quantidade, v_unit, v_total, v_ryo - v_total, p_chave, v_codigo)
  returning id into v_compra;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, 'compra_ryo', 'compras_ryo', v_compra::text,
          jsonb_build_object('item', v_nome, 'leth_item_id', v_stock.item_id, 'quantidade', p_quantidade,
                             'total_ryo', v_total, 'codigo', v_codigo));

  return jsonb_build_object(
    'compra_id', v_compra, 'item_id', v_stock.item_id, 'nome', v_nome, 'quantidade', p_quantidade,
    'total', v_total, 'saldo_ryo', v_ryo - v_total, 'codigo', v_codigo);
end $function$;

CREATE OR REPLACE FUNCTION public.meu_ryo()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_did text;
  v_ryo numeric;
  v_ps  public.player_status%rowtype;
begin
  if auth.uid() is null then
    return null;
  end if;
  begin
    v_did := public.iro_discord_id(auth.uid());
  exception when others then
    return null;
  end;
  select public.iro_valor(vars ->> 'ryo') into v_ryo from public.player_vars where user_id = v_did;
  select * into v_ps from public.player_status where user_id = v_did;
  return jsonb_build_object(
    'ryo', coalesce(v_ryo, 0),
    'sryo', coalesce(public.iro_valor(v_ps.sryo), 0),
    'nivel', public.iro_nivel_por_xp(public.iro_valor(v_ps.xp), public.iro_sem_teto(v_did)));
end $function$;

-- ---------- 3. Estoque 80–99 = infinito ----------
CREATE OR REPLACE FUNCTION public.comprar_item(p_item_id bigint, p_quantidade integer DEFAULT 1, p_cupom text DEFAULT NULL::text, p_chave uuid DEFAULT NULL::uuid, p_pago_stoken bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  v_infinito   boolean;
  v_depois     integer;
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
  if not found or not v_stock.ativo or v_stock.excluido or v_stock.valor <= 0
     or (v_stock.disponivel_ate is not null and v_stock.disponivel_ate <= now()) then
    raise exception 'item_indisponivel' using detail = 'Este item não está à venda no momento.';
  end if;
  if v_stock.quantidade <= 0 then
    raise exception 'sem_estoque' using detail = 'Este item esgotou.';
  end if;
  -- Regra do bot: estoque de 80 a 99 é infinito e não baixa.
  v_infinito := v_stock.quantidade between 80 and 99;
  v_depois := case when v_infinito then v_stock.quantidade else v_stock.quantidade - p_quantidade end;
  if p_quantidade > v_stock.quantidade and not v_infinito then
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
     set quantidade = v_depois, vendidos = vendidos + p_quantidade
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
          v_pago_sryo, v_pago_stk, v_stock.quantidade, v_depois, 'Compra pelo site');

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
end $function$;

CREATE OR REPLACE FUNCTION public.iro_entregar_item_interno(p_jogador uuid, p_item bigint, p_qtd integer, p_motivo text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_item  public.itens%rowtype;
  v_stock public.leth_shop_stock%rowtype;
  v_did   text;
  v_chave text;
  v_infinito boolean;
  v_depois integer;
begin
  if p_qtd is null or p_qtd <= 0 then return false; end if;
  select * into v_item from public.itens where id = p_item;
  if not found or v_item.leth_item_id is null then return false; end if;

  select * into v_stock from public.leth_shop_stock where item_id = v_item.leth_item_id for update;
  if not found then return false; end if;
  -- Regra do bot: estoque de 80 a 99 é infinito e não baixa.
  v_infinito := v_stock.quantidade between 80 and 99;
  if v_stock.quantidade < p_qtd and not v_infinito then return false; end if;
  v_depois := case when v_infinito then v_stock.quantidade else v_stock.quantidade - p_qtd end;

  v_did := public.iro_discord_id(p_jogador);
  v_chave := 'leth_shop_' || v_item.leth_item_id;
  perform public.iro_garantir_jogador(v_did);
  perform 1 from public.player_status where user_id = v_did for update;

  update public.leth_shop_stock
     set quantidade = v_depois, entregues = entregues + p_qtd
   where item_id = v_stock.item_id;
  perform public.iro_somar_var(v_did, 'leth_shop_entregas', 1);
  perform public.iro_somar_var(v_did, v_chave, p_qtd);

  insert into public.leth_shop_log (codigo, tipo, user_id, staff_id, item_id, item_nome, quantidade,
                                    estoque_antes, estoque_depois, obs)
  values (public.iro_codigo(), 'entrega', v_did, null, v_stock.item_id, v_stock.nome, p_qtd,
          v_stock.quantidade, v_depois, left('Site: ' || coalesce(p_motivo, ''), 200));
  return true;
end $function$;

CREATE OR REPLACE FUNCTION public.inventario_ajustar(p_jogador uuid, p_item bigint, p_delta integer, p_motivo text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid    uuid := auth.uid();
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_item   public.itens%rowtype;
  v_stock  public.leth_shop_stock%rowtype;
  v_did    text;
  v_staff  text;
  v_chave  text;
  v_antes  integer;
  v_depois integer;
  v_infinito boolean;
  v_estoque integer;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode ajustar o inventário.';
  end if;
  if p_delta is null or p_delta = 0 or abs(p_delta) > 999 then
    raise exception 'quantidade_invalida' using detail = 'Informe uma variação diferente de zero (até 999).';
  end if;
  if char_length(v_motivo) < 3 then
    raise exception 'motivo_obrigatorio' using detail = 'Informe o motivo do ajuste de inventário.';
  end if;
  if not public.is_adm() and (
    p_jogador = v_uid
    or (select cargo::text from public.profiles where id = p_jogador) in ('staff', 'admin', 'dono')
  ) then
    raise exception 'sem_permissao' using detail = 'A staff não pode dar itens para si nem para outro membro da staff.';
  end if;
  select * into v_item from public.itens where id = p_item;
  if not found or v_item.leth_item_id is null then
    raise exception 'item_indisponivel' using detail = 'Item não encontrado no catálogo do bot.';
  end if;
  v_did := public.iro_discord_id(p_jogador);
  select discord_id into v_staff from public.profiles where id = v_uid;
  v_chave := 'leth_shop_' || v_item.leth_item_id;

  perform public.iro_garantir_jogador(v_did);
  perform 1 from public.player_status where user_id = v_did for update;
  select public.iro_valor(vars ->> v_chave)::integer into v_antes from public.player_vars where user_id = v_did for update;
  v_depois := v_antes + p_delta;
  if v_depois < 0 then
    raise exception 'estoque_insuficiente' using detail = format('O jogador tem apenas %s unidade(s) deste item.', v_antes);
  end if;

  select * into v_stock from public.leth_shop_stock where item_id = v_item.leth_item_id for update;
  if not found then
    raise exception 'item_indisponivel' using detail = 'Item não encontrado no estoque do bot.';
  end if;

  -- Regra do bot: estoque de 80 a 99 é infinito e não baixa.
  v_infinito := v_stock.quantidade between 80 and 99;
  v_estoque := case when p_delta > 0 and not v_infinito then v_stock.quantidade - p_delta else v_stock.quantidade end;
  if p_delta > 0 then
    if v_stock.quantidade < p_delta and not v_infinito then
      raise exception 'sem_estoque' using detail = format('O estoque do bot tem só %s unidade(s) deste item.', v_stock.quantidade);
    end if;
    update public.leth_shop_stock
       set quantidade = v_estoque, entregues = entregues + p_delta
     where item_id = v_stock.item_id;
    perform public.iro_somar_var(v_did, 'leth_shop_entregas', 1);
  end if;
  perform public.iro_somar_var(v_did, v_chave, p_delta);

  insert into public.leth_shop_log (codigo, tipo, user_id, staff_id, item_id, item_nome, quantidade,
                                    estoque_antes, estoque_depois, obs)
  values (public.iro_codigo(), case when p_delta > 0 then 'entrega' else 'remocao' end, v_did, v_staff,
          v_stock.item_id, v_stock.nome, abs(p_delta), v_stock.quantidade,
          v_estoque,
          left('Site: ' || v_motivo, 200));

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, 'inventario_ajuste', 'inventario', p_jogador::text || ':' || p_item::text,
          jsonb_build_object('quantidade', v_antes),
          jsonb_build_object('quantidade', v_depois, 'delta', p_delta, 'motivo', left(v_motivo, 200),
                             'leth_item_id', v_stock.item_id));
  return v_depois;
end $function$;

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

-- ---------- 4. Edição de item pela staff ----------
drop function public.staff_salvar_item_completo(bigint, text, text, text, text, public.raridade, integer, integer, smallint, integer, bigint, text, text, boolean);
CREATE OR REPLACE FUNCTION public.staff_salvar_item_completo(p_id bigint, p_codigo text, p_nome text, p_descricao text, p_categoria text, p_raridade raridade, p_preco integer, p_estoque integer, p_desconto_pct smallint DEFAULT 0, p_limite_por_jogador integer DEFAULT NULL::integer, p_evento_id bigint DEFAULT NULL::bigint, p_icone text DEFAULT NULL::text, p_imagem_url text DEFAULT NULL::text, p_ativo boolean DEFAULT true, p_manter text[] DEFAULT '{}'::text[])
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id          bigint;
  v_codigo      text;
  v_categoria   public.categorias%rowtype;
  v_staff       text;
  v_icone       text;
  v_imagem_url  text;
  v_stock       public.leth_shop_stock%rowtype;
  v_preco       integer := p_preco;
  v_estoque     integer := coalesce(p_estoque, 0);
  v_manter_ativo boolean := 'ativo' = any (coalesce(p_manter, '{}'));
  v_ativo       boolean := coalesce(p_ativo, true);
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode salvar itens.';
  end if;
  if p_nome is null or char_length(btrim(p_nome)) not between 2 and 60 then
    raise exception 'dados_invalidos' using detail = 'O nome precisa ter de 2 a 60 caracteres.';
  end if;
  if (p_preco is null or p_preco not between 1 and 10000000)
     and not (p_id is not null and 'preco' = any (coalesce(p_manter, '{}'))) then
    raise exception 'dados_invalidos' using detail = 'O preço deve ficar entre 1 e 10.000.000.';
  end if;
  if p_estoque is not null and p_estoque not between 0 and 999999 then
    raise exception 'dados_invalidos' using detail = 'O estoque deve ficar entre 0 e 999.999.';
  end if;
  if p_desconto_pct is null or p_desconto_pct not between 0 and 90 then
    raise exception 'dados_invalidos' using detail = 'O desconto deve ficar entre 0 e 90%.';
  end if;
  if p_limite_por_jogador is not null and p_limite_por_jogador <= 0 then
    raise exception 'dados_invalidos' using detail = 'O limite por jogador precisa ser maior que zero.';
  end if;

  select * into v_categoria from public.categorias where nome = p_categoria;
  if not found then
    raise exception 'categoria_invalida' using detail = 'Categoria inválida.';
  end if;

  v_icone := coalesce(nullif(btrim(coalesce(p_icone, '')), ''), v_categoria.icone, 'kunai');
  v_imagem_url := nullif(btrim(coalesce(p_imagem_url, '')), '');
  if v_imagem_url is not null and v_imagem_url !~ '^(https://|/).+' then
    raise exception 'dados_invalidos' using detail = 'A imagem precisa começar com https:// ou /.';
  end if;

  if p_evento_id is not null and not exists (select 1 from public.eventos where id = p_evento_id) then
    raise exception 'dados_invalidos' using detail = 'Evento selecionado não encontrado.';
  end if;

  begin
    v_staff := public.iro_discord_id(auth.uid());
  exception when others then
    v_staff := auth.uid()::text;
  end;

  if p_id is null then
    v_codigo := nullif(btrim(coalesce(p_codigo, '')), '');
    if v_codigo is null or v_codigo !~ '^[0-9]{3}$' or v_codigo = '000' then
      raise exception 'codigo_invalido' using detail = 'Use um código Iro de 001 a 999.';
    end if;

    insert into public.leth_shop_stock (item_id, nome, quantidade, valor, ativo, atualizado_por, editado)
    values (v_codigo, btrim(p_nome), coalesce(p_estoque, 0), p_preco, coalesce(p_ativo, true), v_staff, true)
    on conflict (item_id) do nothing;
    if not found then
      raise exception 'codigo_existente' using detail = 'Esse código já pertence a um item do Iro.';
    end if;

    insert into public.itens (
      nome, slug, categoria_id, raridade, descricao, preco, estoque,
      desconto_pct, limite_por_jogador, evento_id, icone, imagem_url, ativo, leth_item_id
    ) values (
      btrim(p_nome), public.iro_slug(v_codigo, p_nome), v_categoria.id, p_raridade,
      nullif(btrim(coalesce(p_descricao, '')), ''), p_preco, coalesce(p_estoque, 0),
      p_desconto_pct, p_limite_por_jogador, p_evento_id, v_icone, v_imagem_url,
      coalesce(p_ativo, true), v_codigo
    )
    on conflict (leth_item_id) do update set
      nome = excluded.nome,
      categoria_id = excluded.categoria_id,
      raridade = excluded.raridade,
      descricao = excluded.descricao,
      preco = excluded.preco,
      estoque = excluded.estoque,
      desconto_pct = excluded.desconto_pct,
      limite_por_jogador = excluded.limite_por_jogador,
      evento_id = excluded.evento_id,
      icone = excluded.icone,
      imagem_url = excluded.imagem_url,
      ativo = excluded.ativo
    returning id into v_id;
  else
    select leth_item_id into v_codigo from public.itens where id = p_id for update;
    if not found then
      raise exception 'item_nao_encontrado' using detail = 'Item não encontrado.';
    end if;

    if v_codigo is not null then
      -- p_manter: campos que a staff não mexeu. Sem isso, salvar só a descrição
      -- devolvia o estoque que estava na tela e apagava vendas feitas no meio.
      select * into v_stock from public.leth_shop_stock where item_id = v_codigo for update;
      if found then
        if 'estoque' = any (coalesce(p_manter, '{}')) then v_estoque := v_stock.quantidade; end if;
        if 'preco' = any (coalesce(p_manter, '{}')) then v_preco := null; end if;
      end if;
      -- editado: sem a marca, o catálogo do bot (leth_stock.py) desfaz nome, preço e venda.
      update public.leth_shop_stock
         set nome = btrim(p_nome),
             valor = coalesce(v_preco, valor),
             quantidade = v_estoque,
             editado = true,
             excluido = excluido and (v_manter_ativo or not v_ativo),
             ativo = case when v_manter_ativo then ativo else v_ativo end,
             atualizado_em = now(),
             atualizado_por = v_staff
       where item_id = v_codigo;
    end if;

    update public.itens
       set nome = btrim(p_nome),
           categoria_id = v_categoria.id,
           descricao = nullif(btrim(coalesce(p_descricao, '')), ''),
           raridade = p_raridade,
           preco = coalesce(v_preco, case when v_stock.valor >= 1 then round(v_stock.valor)::integer end, preco),
           estoque = case when v_codigo is not null then v_estoque else p_estoque end,
           desconto_pct = p_desconto_pct,
           limite_por_jogador = p_limite_por_jogador,
           evento_id = p_evento_id,
           icone = v_icone,
           imagem_url = v_imagem_url,
           ativo = case when v_manter_ativo then ativo else v_ativo end
     where id = p_id
     returning id into v_id;
  end if;

  return v_id;
end;
$function$;
revoke all on function public.staff_salvar_item_completo(bigint, text, text, text, text, public.raridade, integer, integer, smallint, integer, bigint, text, text, boolean, text[]) from public, anon;
grant execute on function public.staff_salvar_item_completo(bigint, text, text, text, text, public.raridade, integer, integer, smallint, integer, bigint, text, text, boolean, text[]) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.staff_salvar_item_iro(p_id bigint, p_codigo text, p_nome text, p_descricao text, p_categoria text, p_raridade raridade, p_preco integer, p_estoque integer)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id bigint;
  v_codigo text;
  v_categoria public.categorias%rowtype;
  v_staff text;
begin
  if not public.is_staff() then raise exception 'sem_permissao'; end if;
  if p_preco is null or p_preco not between 1 and 10000000
     or p_estoque is null or p_estoque not between 0 and 999999 then
    raise exception 'dados_invalidos' using detail = 'Confira o preço e o estoque.';
  end if;
  select * into v_categoria from public.categorias where nome = p_categoria;
  if not found then raise exception 'categoria_invalida'; end if;
  v_staff := public.iro_discord_id(auth.uid());

  if p_id is null then
    if p_codigo is null or p_codigo !~ '^[0-9]{3}$' or p_codigo = '000' then
      raise exception 'codigo_invalido' using detail = 'Use um código Iro de 001 a 999.';
    end if;
    insert into public.leth_shop_stock (item_id, nome, quantidade, valor, atualizado_por, editado)
    values (p_codigo, btrim(p_nome), p_estoque, p_preco, v_staff, true)
    on conflict (item_id) do nothing;
    if not found then
      raise exception 'codigo_existente' using detail = 'Esse código já pertence a um item do Iro.';
    end if;
    -- O trigger do Iro pode já ter importado a nova linha.
    insert into public.itens (nome, slug, categoria_id, raridade, descricao, preco, estoque, icone, leth_item_id)
    values (btrim(p_nome), public.iro_slug(p_codigo, p_nome), v_categoria.id, p_raridade,
      p_descricao, p_preco, p_estoque, v_categoria.icone, p_codigo)
    on conflict (leth_item_id) do update set
      nome = excluded.nome, categoria_id = excluded.categoria_id, raridade = excluded.raridade,
      descricao = excluded.descricao, icone = excluded.icone
    returning id into v_id;
  else
    select leth_item_id into v_codigo from public.itens where id = p_id for update;
    if v_codigo is null then raise exception 'item_iro_nao_encontrado'; end if;
    update public.leth_shop_stock set valor = p_preco, quantidade = p_estoque, editado = true,
      atualizado_em = now(), atualizado_por = v_staff where item_id = v_codigo;
    if not found then raise exception 'item_iro_nao_encontrado'; end if;
    update public.itens set nome = btrim(p_nome), categoria_id = v_categoria.id,
      descricao = p_descricao, raridade = p_raridade, preco = p_preco, estoque = p_estoque
    where id = p_id returning id into v_id;
  end if;
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.staff_mudar_venda_iro(p_id bigint, p_ativo boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_codigo text;
begin
  if not public.is_moderador() then raise exception 'sem_permissao'; end if;
  select leth_item_id into v_codigo from public.itens where id = p_id for update;
  if not found then raise exception 'item_nao_encontrado'; end if;
  if v_codigo is not null then
    update public.leth_shop_stock set ativo = p_ativo, excluido = excluido and not p_ativo, editado = true, atualizado_em = now(),
      atualizado_por = public.iro_discord_id(auth.uid()) where item_id = v_codigo;
  end if;
  update public.itens set ativo = p_ativo where id = p_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.staff_excluir_item(p_id bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_codigo text;
  v_staff  text;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode excluir itens.';
  end if;

  select leth_item_id into v_codigo from public.itens where id = p_id for update;
  if not found then
    raise exception 'item_nao_encontrado' using detail = 'Item não encontrado.';
  end if;

  begin
    v_staff := public.iro_discord_id(auth.uid());
  exception when others then
    v_staff := auth.uid()::text;
  end;

  if exists (select 1 from public.compras where item_id = p_id) then
    if v_codigo is not null then
      update public.leth_shop_stock
         set ativo = false, editado = true, atualizado_em = now(), atualizado_por = v_staff
       where item_id = v_codigo;
    end if;
    update public.itens set ativo = false where id = p_id;
    return false;
  end if;

  delete from public.itens where id = p_id;
  if v_codigo is not null then
    update public.leth_shop_stock
       set ativo = false, editado = true, atualizado_em = now(), atualizado_por = v_staff
     where item_id = v_codigo;
  end if;
  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.staff_atualizar_item_rapido(p_item bigint, p_preco integer DEFAULT NULL::integer, p_estoque integer DEFAULT NULL::integer, p_ativo boolean DEFAULT NULL::boolean, p_limpar_estoque boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_old public.itens%rowtype;
  v_pr  integer;
  v_est integer;
  v_at  boolean;
begin
  if not public.is_staff() then raise exception 'sem_permissao' using detail = 'Área restrita à staff.'; end if;
  select * into v_old from public.itens where id = p_item for update;
  if not found then raise exception 'item_nao_encontrado' using detail = 'Item não encontrado.'; end if;
  v_pr  := coalesce(p_preco, v_old.preco);
  v_est := case when p_limpar_estoque then null else coalesce(p_estoque, v_old.estoque) end;
  v_at  := coalesce(p_ativo, v_old.ativo);
  if v_pr < 0 or v_pr > 10000000 then raise exception 'valor_invalido' using detail = 'Preço inválido.'; end if;
  if v_est is not null and (v_est < 0 or v_est > 999999) then raise exception 'valor_invalido' using detail = 'Estoque inválido.'; end if;

  update public.itens set preco = v_pr, estoque = v_est, ativo = v_at where id = p_item;
  -- Quem cobra é leth_shop_stock: sem isto a edição rápida mudava só o catálogo.
  -- p_ativo fica só no catálogo: o interruptor da lista mostra ou esconde no site, sem parar o bot.
  if v_old.leth_item_id is not null and (p_preco is not null or p_estoque is not null or p_limpar_estoque) then
    update public.leth_shop_stock
       set valor = coalesce(p_preco, valor),
           quantidade = case when p_limpar_estoque then 99 else coalesce(p_estoque, quantidade) end,
           editado = true,
           atualizado_em = now(),
           atualizado_por = coalesce((select discord_id from public.profiles where id = v_uid), v_uid::text)
     where item_id = v_old.leth_item_id;
  end if;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (
    v_uid, 'item_editado', 'itens', p_item::text,
    jsonb_build_object('nome', v_old.nome, 'preco', v_old.preco, 'estoque', v_old.estoque, 'ativo', v_old.ativo),
    jsonb_build_object('nome', v_old.nome, 'preco', v_pr, 'estoque', v_est, 'ativo', v_at)
  );
end $function$;

-- ---------- 5. "Marcar todas como entregues" gravava colunas que não existem ----------
CREATE OR REPLACE FUNCTION public.staff_entregar_todas_notas()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_qtd integer := 0;
begin
  if not public.is_staff() then raise exception 'sem_permissao' using detail = 'Área restrita à staff.'; end if;
  update public.player_notes
     set status = 'feito', status_por = v_uid, status_em = now()
   where status = 'pendente';
  get diagnostics v_qtd = row_count;
  if v_qtd > 0 then
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
    values (v_uid, 'notas_entregues_lote', 'player_notes', 'lote', jsonb_build_object('quantidade', v_qtd));
  end if;
  return v_qtd;
end $function$;

-- ---------- 6. Garganta: moeda certa no extrato ----------
CREATE OR REPLACE FUNCTION public.garganta_comprar(p_item_id bigint, p_quantidade integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_jogador    uuid := auth.uid();
  v_cfg        public.garganta_config%rowtype;
  v_item       public.garganta_itens%rowtype;
  v_total      integer;
  v_moeda_bot  text;
  v_novo_saldo numeric;
  v_sryo       numeric := 0;
  v_stoken     numeric := 0;
  v_did        text;
begin
  if v_jogador is null then
    raise exception 'sem_login' using detail = 'Entre com o Discord para comprar na Garganta.';
  end if;

  if p_quantidade is null or p_quantidade < 1 or p_quantidade > 10 then
    raise exception 'quantidade_invalida' using detail = 'Escolha entre 1 e 10 unidades.';
  end if;

  select * into v_cfg from public.garganta_config where id = true;
  if not v_cfg.ativa or (v_cfg.expira_em is not null and v_cfg.expira_em <= now()) then
    if not public.is_staff() then
      raise exception 'garganta_fechada' using detail = 'A Garganta já se selou.';
    end if;
  end if;

  -- Ordem de travas: profiles -> garganta_itens
  perform 1 from public.profiles where id = v_jogador for update;
  select * into v_item from public.garganta_itens where id = p_item_id for update;
  if not found or not v_item.ativo then
    raise exception 'item_indisponivel' using detail = 'Este item sumiu nas sombras.';
  end if;

  if v_item.estoque is not null and v_item.estoque < p_quantidade then
    raise exception 'sem_estoque' using detail = 'Não resta mais estoque deste item na Garganta.';
  end if;

  v_total := v_item.preco * p_quantidade;
  v_moeda_bot := case when v_item.moeda = 'stoken' then 's_token' else 'sryo' end;

  if v_total > 0 then
    v_novo_saldo := public.iro_creditar(v_jogador, v_moeda_bot, -v_total);
  end if;

  if v_item.estoque is not null then
    update public.garganta_itens
       set estoque = estoque - p_quantidade,
           updated_at = now()
     where id = v_item.id;
  end if;

  -- Lê saldos finais atualizados
  v_did := public.iro_discord_id(v_jogador);
  select public.iro_valor(sryo), public.iro_valor(s_token)
    into v_sryo, v_stoken
    from public.player_status
   where user_id = v_did;

  if v_total > 0 then
    insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, moeda)
    values (
      v_jogador,
      -v_total,
      greatest(0, coalesce(case when v_item.moeda = 'stoken' then v_stoken else v_sryo end, 0)::bigint),
      'compra',
      left(
        format('[GARGANTA] %sx %s (%s)', p_quantidade, v_item.nome, case when v_item.moeda = 'stoken' then 'S Token' else 'S Ryō' end),
        200
      ),
      v_moeda_bot
    );
  end if;

  insert into public.player_notes (jogador_id, tipo, texto)
  values (
    v_jogador,
    'garganta',
    left(
      format('[GARGANTA] Entregar no RP: %sx %s (pago: %s %s).', p_quantidade, v_item.nome, v_total, case when v_item.moeda = 'stoken' then 'S Token' else 'S Ryō' end),
      300
    )
  );

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (
    v_jogador,
    'garganta_compra',
    'garganta_itens',
    v_item.id::text,
    jsonb_build_object(
      'jogador_id', v_jogador,
      'item', v_item.nome,
      'quantidade', p_quantidade,
      'total', v_total,
      'moeda', v_item.moeda
    )
  );

  return jsonb_build_object(
    'item_id', v_item.id,
    'item_nome', v_item.nome,
    'quantidade', p_quantidade,
    'total', v_total,
    'moeda', v_item.moeda,
    'saldo_sryo', coalesce(v_sryo, 0),
    'saldo_stoken', coalesce(v_stoken, 0),
    'estoque_restante', case when v_item.estoque is null then null else v_item.estoque - p_quantidade end
  );
end;
$function$;

-- ---------- 7. Chave única ----------
-- Chave única para operações que pagam, cobram ou dão item (regra S4): reenviar
-- depois de uma queda de rede devolve o resultado já gravado, sem repetir.
create table public.operacoes_unicas (
  ator_id   uuid not null,
  chave     uuid not null,
  operacao  text not null,
  args      jsonb not null,
  resultado jsonb,
  criado_em timestamptz not null default now(),
  primary key (ator_id, chave)
);
alter table public.operacoes_unicas enable row level security;
revoke all on table public.operacoes_unicas from public, anon, authenticated;

-- As permissões continuam sendo conferidas dentro de cada função chamada (auth.uid()).
create function public.operacao_unica(p_chave uuid, p_operacao text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
      p_item_id => (p_args ->> 'p_item_id')::bigint, p_quantidade => (p_args ->> 'p_quantidade')::integer)
  end;
  if v_res is null then
    raise exception 'operacao_invalida' using detail = 'Operação inválida.';
  end if;

  update public.operacoes_unicas set resultado = v_res where ator_id = v_uid and chave = p_chave;
  delete from public.operacoes_unicas where ator_id = v_uid and criado_em < now() - interval '30 days';
  return v_res;
end $$;
revoke all on function public.operacao_unica(uuid, text, jsonb) from public, anon;
grant execute on function public.operacao_unica(uuid, text, jsonb) to authenticated, service_role;

commit;
