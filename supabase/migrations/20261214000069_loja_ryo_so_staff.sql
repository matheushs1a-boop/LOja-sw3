-- =====================================================================
-- Loja SW3 — 0069: Loja de Ryo só para a staff (ADM, DONO e Mod)
-- Pedido do dono em 14/12/2026. Mesmas funções da 0068, com a checagem de cargo
-- (is_moderador) na vitrine e na compra. Para liberar a todos de novo, rode a 0068
-- outra vez (as duas partes de "create or replace function" + os grants).
-- =====================================================================
begin;

create or replace function public.loja_ryo()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.item_id,
           'nome', btrim(s.nome),
           'descricao', s.descricao,
           'valor', s.valor,
           'quantidade', s.quantidade,
           'infinito', s.quantidade between 80 and 99,
           'a_venda', s.ativo and s.valor > 0,
           'usos', coalesce(s.usos, 1),
           'disponivel_ate', s.disponivel_ate,
           'imagem', nullif(btrim(s.imagem), ''),
           'categoria', coalesce(nullif(btrim(s.categoria), ''), 'Outros'),
           'requisitos', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'tipo', split_part(p, ':', 1),
                      'valor', split_part(p, ':', 2),
                      'nome', r.display_name) order by o)
               from unnest(string_to_array(coalesce(s.requisitos, ''), ',')) with ordinality as u(p, o)
               left join public.discord_roles r
                 on split_part(p, ':', 1) = 'cargo' and r.discord_role_id = split_part(p, ':', 2)
              where p like '%:%'), '[]'::jsonb)
         ) order by char_length(s.item_id), s.item_id), '[]'::jsonb)
    from public.leth_shop_stock s
   where public.is_moderador()                                      -- só a staff (0069)
     and lower(coalesce(s.moeda, 'sryo')) = 'ryo'
     and s.item_id ~ '^[0-9]{4,9}$' and s.item_id::bigint >= 1000   -- só a partir do ID 1000
     and not s.excluido
     and (s.disponivel_ate is null or s.disponivel_ate > now())
     and char_length(btrim(s.nome)) > 0;
$$;
revoke all on function public.loja_ryo() from public;
revoke all on function public.loja_ryo() from public, anon;
grant execute on function public.loja_ryo() to authenticated;

create or replace function public.comprar_item_ryo(
  p_item_id    text,
  p_quantidade integer default 1,
  p_chave      uuid default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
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

  -- Travas na mesma ordem do comprar_item: perfil → jogador do bot → estoque do bot.
  perform 1 from public.profiles where id = v_uid for update;
  if not found then
    raise exception 'perfil_nao_encontrado' using detail = 'Seu perfil ainda não foi criado. Saia e entre de novo.';
  end if;
  v_did := public.iro_discord_id(v_uid);

  -- Idempotência: a mesma chave devolve a compra já feita, sem cobrar de novo.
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

  -- Requisitos (todos obrigatórios): level pelo nível do bot, cargo pelos cargos do Discord sincronizados no site.
  foreach v_req in array string_to_array(coalesce(v_stock.requisitos, ''), ',') loop
    continue when position(':' in v_req) = 0;
    v_tipo := btrim(split_part(v_req, ':', 1));
    v_valor := btrim(split_part(v_req, ':', 2));
    if v_tipo = 'level' then
      if coalesce(public.iro_valor(v_ps.nivel), 0) < coalesce(nullif(v_valor, '')::numeric, 0) then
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

  -- 1) estoque  2) item entregue  3) cobrança em Ryo  4) contadores (mesma ordem do bot)
  update public.leth_shop_stock
     set quantidade = v_depois, vendidos = vendidos + p_quantidade,
         atualizado_em = now(), atualizado_por = v_did
   where item_id = v_stock.item_id;
  perform public.iro_somar_var(v_did, 'leth_shop_' || v_stock.item_id, p_quantidade);
  perform public.iro_somar_var(v_did, 'ryo', -v_total);
  perform public.iro_somar_var(v_did, 'leth_shop_compras', 1);
  perform public.iro_somar_var(v_did, 'leth_shop_gasto_ryo', v_total);

  -- 5) histórico do bot: o !historico lê "moeda=ryo" no obs e mostra o total em Ryo.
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
end $$;
revoke all on function public.comprar_item_ryo(text, integer, uuid) from public, anon;
grant execute on function public.comprar_item_ryo(text, integer, uuid) to authenticated;

commit;
