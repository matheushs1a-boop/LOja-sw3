-- Desfaz 0046, 0048, 0050, 0059, 0066 e 0077; a 0076 tem o próprio arquivo (rode depois deste).
-- Colunas novas e garganta_compras ficam: podem ter dados. Sem a 0048, item com dois preços cobra o principal.
begin;
drop function if exists public.garganta_comprar(bigint, integer, text);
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
revoke all on function public.garganta_comprar(bigint, integer) from public, anon;
grant execute on function public.garganta_comprar(bigint, integer) to authenticated, service_role;
drop function if exists public.staff_garganta_salvar_item_v2(jsonb);
drop trigger if exists garganta_itens_sincronizar_precos on public.garganta_itens;
drop function if exists public.garganta_itens_sincronizar_precos();
drop function if exists public.cc_listar_var(text);

CREATE OR REPLACE FUNCTION public.spin_cla_estado()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_jogador uuid := auth.uid();
  v_estado public.spin_clas_jogador%rowtype;
  v_cla public.spin_clas%rowtype;
begin
  if v_jogador is null then
    raise exception 'sem_login' using errcode = '42501', detail = 'Entre com o Discord para usar o Spin de Clãs.';
  end if;
  select * into v_estado from public.spin_clas_jogador where jogador_id = v_jogador;
  if v_estado.cla_id is not null then
    select * into v_cla from public.spin_clas where id = v_estado.cla_id;
  end if;
  return jsonb_build_object(
    'gratis', not coalesce(v_estado.gratis_usado, false),
    'extras', coalesce(v_estado.extras, 0),
    'tubos', greatest(0, floor(public.spin_cla_tubos(v_jogador)))::integer,
    'cla', case when v_estado.cla_nome is null then null else jsonb_build_object(
      'id', v_estado.cla_id, 'nome', v_estado.cla_nome,
      'cor', coalesce(v_cla.cor, '#c62f2f'), 'icone', coalesce(v_cla.icone, '')) end
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.girar_cla(p_chave uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_jogador uuid := auth.uid();
  v_hist public.spin_clas_historico%rowtype;
  v_estado public.spin_clas_jogador%rowtype;
  v_cla public.spin_clas%rowtype;
  v_discord text;
  v_qtd numeric;
  v_origem text;
  v_total bigint;
  v_sorteio bigint;
begin
  if v_jogador is null then
    raise exception 'sem_login' using errcode = '42501', detail = 'Entre com o Discord para girar.';
  end if;
  if p_chave is null then
    raise exception 'spin_invalido' using detail = 'Spin inválido.';
  end if;

  -- Serializa com compras e giros do mesmo perfil.
  perform 1 from public.profiles where id = v_jogador for update;
  if not found then
    raise exception 'sem_perfil' using detail = 'Perfil não encontrado.';
  end if;

  select * into v_hist from public.spin_clas_historico where jogador_id = v_jogador and chave = p_chave;
  if found then
    select * into v_cla from public.spin_clas where id = v_hist.cla_id;
    return jsonb_build_object('id', v_hist.cla_id, 'nome', v_hist.cla_nome,
      'cor', coalesce(v_cla.cor, '#c62f2f'), 'icone', coalesce(v_cla.icone, ''), 'origem', v_hist.origem);
  end if;

  insert into public.spin_clas_jogador (jogador_id) values (v_jogador) on conflict do nothing;
  select * into v_estado from public.spin_clas_jogador where jogador_id = v_jogador for update;

  if not v_estado.gratis_usado then
    v_origem := 'gratis';
  elsif v_estado.extras > 0 then
    v_origem := 'extra';
  else
    select discord_id into v_discord from public.profiles where id = v_jogador;
    if v_discord is not null then
      select public.iro_valor(pv.vars ->> 'leth_shop_005') into v_qtd
        from public.player_vars pv where pv.user_id = v_discord for update;
    end if;
    if coalesce(v_qtd, 0) < 1 then
      raise exception 'sem_spins' using detail =
        'Você não tem spins. Compre um Tubo Células na loja ou peça um spin extra à staff.';
    end if;
    v_origem := 'tubo';
  end if;

  select sum(peso) into v_total from public.spin_clas where ativo;
  if v_total is null then
    raise exception 'spin_indisponivel' using detail = 'Nenhum clã ativo no spin. Avise a staff.';
  end if;
  v_sorteio := floor(random() * v_total)::bigint + 1;
  select c.* into strict v_cla
    from public.spin_clas c
    join (select id, sum(peso) over (order by id) as acumulado from public.spin_clas where ativo) f
      on f.id = c.id
   where f.acumulado >= v_sorteio
   order by f.acumulado
   limit 1;

  if v_origem = 'gratis' then
    update public.spin_clas_jogador set gratis_usado = true where jogador_id = v_jogador;
  elsif v_origem = 'extra' then
    update public.spin_clas_jogador set extras = extras - 1 where jogador_id = v_jogador;
  else
    update public.player_vars
       set vars = vars || jsonb_build_object('leth_shop_005', public.iro_texto(v_qtd - 1))
     where user_id = v_discord;
  end if;

  update public.spin_clas_jogador
     set cla_id = v_cla.id, cla_nome = v_cla.nome, atualizado_em = now()
   where jogador_id = v_jogador;
  insert into public.spin_clas_historico (jogador_id, chave, cla_id, cla_nome, origem)
    values (v_jogador, p_chave, v_cla.id, v_cla.nome, v_origem);
  insert into public.player_notes (jogador_id, tipo, texto)
    values (v_jogador, 'ficha', format('Spin de Clãs: saiu o clã %s. Dar o cargo do clã no Discord%s.',
      v_cla.nome,
      case when v_estado.cla_nome is not null and v_estado.cla_nome <> v_cla.nome
           then format(' e tirar o anterior (%s)', v_estado.cla_nome) else '' end));
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
    values (v_jogador, 'spin_cla', 'spin_clas_historico', p_chave::text,
            jsonb_build_object('jogador_id', v_jogador, 'cla', v_cla.nome, 'origem', v_origem,
                               'anterior', v_estado.cla_nome));

  return jsonb_build_object('id', v_cla.id, 'nome', v_cla.nome, 'cor', v_cla.cor,
    'icone', v_cla.icone, 'origem', v_origem);
end;
$function$;

CREATE OR REPLACE FUNCTION public.recompensas_validar(p_lista jsonb, p_max integer DEFAULT 10)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_saida jsonb := '[]'::jsonb;
  v_e jsonb;
  v_tipo text;
  v_valor bigint;
  v_nome text;
  v_id bigint;
begin
  if p_lista is null or jsonb_typeof(p_lista) <> 'array' then
    raise exception 'recompensa_invalida' using detail = 'Lista de recompensas inválida.';
  end if;
  if jsonb_array_length(p_lista) > p_max then
    raise exception 'recompensa_invalida' using detail = format('No máximo %s recompensas por vez.', p_max);
  end if;
  for v_e in select value from jsonb_array_elements(p_lista) loop
    v_tipo := v_e->>'tipo';
    v_valor := case when (v_e->>'valor') ~ '^[0-9]{1,7}$' then (v_e->>'valor')::bigint else 0 end;
    v_nome := nullif(btrim(coalesce(v_e->>'nome', '')), '');
    if v_tipo in ('sryo', 'stoken', 'xp') then
      if v_valor not between 1 and 1000000 then
        raise exception 'recompensa_invalida' using detail = 'S Ryō, S Token e XP: valor de 1 a 1.000.000.';
      end if;
      v_saida := v_saida || jsonb_build_array(jsonb_build_object('tipo', v_tipo, 'valor', v_valor));
    elsif v_tipo = 'item' then
      v_id := case when (v_e->>'item_id') ~ '^[0-9]{1,18}$' then (v_e->>'item_id')::bigint end;
      select nome into v_nome from public.itens where id = v_id and leth_item_id is not null;
      if not found then
        raise exception 'recompensa_invalida' using detail = 'Item não encontrado no estoque do bot.';
      end if;
      if v_valor not between 1 and 999 then
        raise exception 'recompensa_invalida' using detail = 'Item: quantidade de 1 a 999.';
      end if;
      v_saida := v_saida || jsonb_build_array(jsonb_build_object('tipo', 'item', 'item_id', v_id, 'valor', v_valor, 'nome', v_nome));
    elsif v_tipo = 'lootbox' then
      v_id := case when (v_e->>'lootbox_id') ~ '^[0-9]{1,18}$' then (v_e->>'lootbox_id')::bigint end;
      select nome into v_nome from public.lootbox_tipos where id = v_id;
      if not found then
        raise exception 'recompensa_invalida' using detail = 'Lootbox não encontrada.';
      end if;
      if v_valor not between 1 and 50 then
        raise exception 'recompensa_invalida' using detail = 'Lootbox: quantidade de 1 a 50.';
      end if;
      v_saida := v_saida || jsonb_build_array(jsonb_build_object('tipo', 'lootbox', 'lootbox_id', v_id, 'valor', v_valor, 'nome', v_nome));
    elsif v_tipo = 'rp' then
      if v_nome is null or char_length(v_nome) not between 2 and 60 then
        raise exception 'recompensa_invalida' using detail = 'Prêmio de RP: escreva o nome (2 a 60 letras).';
      end if;
      if v_valor not between 1 and 1000000 then
        raise exception 'recompensa_invalida' using detail = 'Prêmio de RP: quantidade de 1 a 1.000.000.';
      end if;
      v_saida := v_saida || jsonb_build_array(jsonb_build_object('tipo', 'rp', 'nome', v_nome, 'valor', v_valor));
    else
      raise exception 'recompensa_invalida' using detail = 'Tipo de recompensa desconhecido.';
    end if;
  end loop;
  return v_saida;
end $function$;

CREATE OR REPLACE FUNCTION public.conceder_recompensas(p_jogador uuid, p_lista jsonb, p_origem text, p_motivo text, p_autor uuid DEFAULT NULL::uuid, p_lote uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_motivo  text := left(btrim(coalesce(p_motivo, '')), 200);
  v_entrega bigint;
  v_e       jsonb;
  v_tipo    text;
  v_valor   bigint;
  v_id      bigint;
  v_qtd     integer;
  v_moeda   text;
  v_saldo   numeric;
  v_xp_tot  bigint := 0;
  v_xp      jsonb;
  v_did     text;
  v_atual   numeric;
  v_ok      jsonb := '[]'::jsonb;
  v_pend    jsonb := '[]'::jsonb;
  v_rp      text[] := '{}';
  v_lb      public.lootbox_tipos%rowtype;
  v_ja      integer;
  v_pessoas integer;
begin
  if char_length(v_motivo) < 3 then v_motivo := 'Recompensa'; end if;
  if p_origem not in ('staff', 'cupom', 'missao', 'combate', 'evento', 'lootbox', 'sistema') then
    raise exception 'origem_invalida' using detail = 'Origem de recompensa inválida.';
  end if;
  if p_lista is null or jsonb_typeof(p_lista) <> 'array' or jsonb_array_length(p_lista) = 0 then
    return jsonb_build_object('entrega_id', null, 'entregues', '[]'::jsonb, 'pendentes', '[]'::jsonb);
  end if;
  perform 1 from public.profiles where id = p_jogador for update;
  if not found then
    raise exception 'jogador_nao_encontrado' using detail = 'Jogador não encontrado.';
  end if;

  insert into public.recompensas_entregas (jogador_id, autor_id, origem, motivo, recompensas, lote)
  values (p_jogador, p_autor, p_origem, v_motivo, p_lista, p_lote)
  returning id into v_entrega;

  for v_e in select value from jsonb_array_elements(p_lista) limit 20 loop
    v_tipo := v_e->>'tipo';
    v_valor := case when (v_e->>'valor') ~ '^[0-9]{1,7}$' then (v_e->>'valor')::bigint else 0 end;
    if v_valor <= 0 then
      v_pend := v_pend || jsonb_build_array(v_e || '{"motivo":"valor inválido"}');
      continue;
    end if;

    if v_tipo in ('sryo', 'stoken') then
      v_valor := least(v_valor, 1000000);
      v_moeda := case when v_tipo = 'stoken' then 's_token' else 'sryo' end;
      v_saldo := public.iro_creditar(p_jogador, v_moeda, v_valor);
      insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, autor_id, moeda)
      values (p_jogador, v_valor, greatest(0, trunc(v_saldo))::bigint,
              (case p_origem when 'missao' then 'missao' when 'combate' then 'combate' else 'staff_credito' end)::public.transacao_tipo,
              v_motivo, p_autor, v_moeda);
      v_ok := v_ok || jsonb_build_array(jsonb_build_object('tipo', v_tipo, 'valor', v_valor));

    elsif v_tipo = 'xp' then
      v_xp_tot := v_xp_tot + least(v_valor, 1000000);

    elsif v_tipo = 'item' then
      v_id := case when (v_e->>'item_id') ~ '^[0-9]{1,18}$' then (v_e->>'item_id')::bigint end;
      if v_id is not null and public.iro_entregar_item_interno(p_jogador, v_id, least(v_valor, 999)::integer, v_motivo) then
        v_ok := v_ok || jsonb_build_array(jsonb_build_object('tipo', 'item', 'item_id', v_id, 'valor', least(v_valor, 999),
                  'nome', coalesce(v_e->>'nome', (select nome from public.itens where id = v_id))));
      else
        v_pend := v_pend || jsonb_build_array(v_e || '{"motivo":"sem estoque no bot"}');
      end if;

    elsif v_tipo = 'lootbox' then
      v_id := case when (v_e->>'lootbox_id') ~ '^[0-9]{1,18}$' then (v_e->>'lootbox_id')::bigint end;
      select * into v_lb from public.lootbox_tipos where id = v_id for update;
      if not found or not v_lb.ativa or (v_lb.valida_ate is not null and now() >= v_lb.valida_ate) then
        v_pend := v_pend || jsonb_build_array(v_e || '{"motivo":"lootbox inativa ou vencida"}');
        continue;
      end if;
      select count(*) into v_ja from public.lootbox_jogador where lootbox_id = v_lb.id and jogador_id = p_jogador;
      v_qtd := least(v_valor, 50)::integer;
      if v_lb.limite_por_jogador is not null then
        v_qtd := greatest(0, least(v_qtd, v_lb.limite_por_jogador - v_ja));
      end if;
      if v_lb.limite_global is not null and v_ja = 0 and v_qtd > 0 then
        select count(distinct jogador_id) into v_pessoas from public.lootbox_jogador where lootbox_id = v_lb.id;
        if v_pessoas >= v_lb.limite_global then v_qtd := 0; end if;
      end if;
      if v_qtd > 0 then
        insert into public.lootbox_jogador (jogador_id, lootbox_id, origem, entrega_id)
        select p_jogador, v_lb.id, p_origem, v_entrega from generate_series(1, v_qtd);
        v_ok := v_ok || jsonb_build_array(jsonb_build_object('tipo', 'lootbox', 'lootbox_id', v_lb.id,
                  'valor', v_qtd, 'nome', v_lb.nome, 'cor', v_lb.cor, 'raridade', v_lb.raridade));
      end if;
      if v_qtd < v_valor then
        v_pend := v_pend || jsonb_build_array(jsonb_build_object('tipo', 'lootbox', 'lootbox_id', v_lb.id,
                  'nome', v_lb.nome, 'valor', v_valor - v_qtd, 'motivo', 'limite da lootbox atingido'));
      end if;

    elsif v_tipo = 'rp' and char_length(btrim(coalesce(v_e->>'nome', ''))) >= 2 then
      v_rp := v_rp || format('%s× %s', least(v_valor, 1000000), left(btrim(v_e->>'nome'), 60));
      v_ok := v_ok || jsonb_build_array(jsonb_build_object('tipo', 'rp', 'nome', left(btrim(v_e->>'nome'), 60),
                'valor', least(v_valor, 1000000), 'manual', true));

    else
      v_pend := v_pend || jsonb_build_array(v_e || '{"motivo":"tipo desconhecido"}');
    end if;
  end loop;

  if v_xp_tot > 0 then
    v_did := public.iro_discord_id(p_jogador);
    perform public.iro_garantir_jogador(v_did);
    select public.iro_valor(xp) into v_atual from public.player_status where user_id = v_did for update;
    v_xp := public.iro_definir_xp(v_did, coalesce(v_atual, 0) + v_xp_tot);
    v_ok := v_ok || jsonb_build_array(jsonb_build_object('tipo', 'xp', 'valor', v_xp_tot));
  end if;

  if cardinality(v_rp) > 0 then
    insert into public.player_notes (jogador_id, tipo, texto, autor_id)
    values (p_jogador, 'recompensa', left(format('Entregar no RP: %s (%s)', array_to_string(v_rp, ', '), v_motivo), 300), p_autor);
  end if;
  if jsonb_array_length(v_pend) > 0 then
    insert into public.player_notes (jogador_id, tipo, texto, autor_id)
    values (p_jogador, 'recompensa', left(format('Recompensa não entregue (%s): %s', v_motivo,
      (select string_agg(coalesce(p->>'valor', '?') || '× ' || coalesce(p->>'nome', p->>'tipo') || ' — ' || coalesce(p->>'motivo', ''), '; ')
         from jsonb_array_elements(v_pend) p)), 300), p_autor);
  end if;

  update public.recompensas_entregas
     set resultado = jsonb_build_object('entregues', v_ok, 'pendentes', v_pend)
              || case when v_xp is null then '{}'::jsonb else jsonb_build_object('xp', v_xp) end
   where id = v_entrega;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (p_autor, 'recompensa_concedida', 'recompensas_entregas', v_entrega::text,
          jsonb_build_object('jogador_id', p_jogador, 'origem', p_origem, 'motivo', v_motivo,
                             'entregues', v_ok, 'pendentes', v_pend));
  return jsonb_build_object('entrega_id', v_entrega, 'entregues', v_ok, 'pendentes', v_pend)
      || case when v_xp is null then '{}'::jsonb else jsonb_build_object('xp', v_xp) end;
end $function$;

CREATE OR REPLACE FUNCTION public.abrir_lootbox(p_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid   uuid := auth.uid();
  v_box   public.lootbox_jogador%rowtype;
  v_lb    public.lootbox_tipos%rowtype;
  v_total numeric;
  v_sort  numeric;
  v_p     record;
  v_qtd   integer;
  v_nome  text;
  v_res   jsonb := '[]'::jsonb;
  v_lista jsonb := '[]'::jsonb;
  v_conc  jsonb;
  v_rest  integer;
begin
  if v_uid is null then
    raise exception 'sem_login' using errcode = '42501', detail = 'Entre com o Discord para abrir a lootbox.';
  end if;
  select * into v_box from public.lootbox_jogador where id = p_id and jogador_id = v_uid for update;
  if not found then
    raise exception 'lootbox_nao_encontrada' using detail = 'Esta lootbox não está no seu inventário.';
  end if;
  select * into v_lb from public.lootbox_tipos where id = v_box.lootbox_id;

  if v_box.aberta_em is null then
    select sum(peso) into v_total from public.lootbox_premios where lootbox_id = v_lb.id;
    if v_total is null or v_total <= 0 then
      raise exception 'sem_premios' using detail = 'Esta lootbox ainda não tem prêmios. Avise a staff; ela continua guardada.';
    end if;
    for i in 1 .. v_lb.esferas loop
      v_sort := random() * v_total;
      select x.* into v_p from (
        select p.*, sum(p.peso) over (order by p.ordem, p.id) as acumulado
          from public.lootbox_premios p where p.lootbox_id = v_lb.id
      ) x where x.acumulado > v_sort order by x.acumulado limit 1;
      if not found then
        select p.*, 0 as acumulado into v_p from public.lootbox_premios p
         where p.lootbox_id = v_lb.id order by p.ordem desc, p.id desc limit 1;
      end if;
      v_qtd := v_p.qtd_min + floor(random() * (v_p.qtd_max - v_p.qtd_min + 1))::integer;
      v_nome := case v_p.tipo
                  when 'item' then coalesce((select nome from public.itens where id = v_p.item_id), v_p.nome, 'Item')
                  when 'sryo' then 'S Ryō' when 'stoken' then 'S Token' when 'xp' then 'XP'
                  else v_p.nome end;
      v_res := v_res || jsonb_build_array(jsonb_build_object(
        'esfera', i, 'tipo', v_p.tipo, 'valor', v_qtd, 'nome', v_nome, 'raridade', v_p.raridade, 'item_id', v_p.item_id));
      v_lista := v_lista || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'tipo', v_p.tipo, 'valor', v_qtd, 'nome', v_nome, 'item_id', v_p.item_id)));
    end loop;

    v_conc := public.conceder_recompensas(v_uid, v_lista, 'lootbox', 'Lootbox: ' || v_lb.nome, null);
    update public.lootbox_jogador
       set aberta_em = now(),
           resultado = jsonb_build_object('esferas', v_res, 'pendentes', coalesce(v_conc->'pendentes', '[]'::jsonb),
                                          'entrega_id', v_conc->'entrega_id')
     where id = v_box.id
     returning * into v_box;
  end if;

  select count(*) into v_rest from public.lootbox_jogador where jogador_id = v_uid and aberta_em is null;
  return jsonb_build_object(
    'id', v_box.id,
    'lootbox', jsonb_build_object('id', v_lb.id, 'nome', v_lb.nome, 'cor', v_lb.cor,
                                  'raridade', v_lb.raridade, 'esferas', v_lb.esferas),
    'premios', coalesce(v_box.resultado->'esferas', '[]'::jsonb),
    'pendentes', coalesce(v_box.resultado->'pendentes', '[]'::jsonb),
    'restantes', v_rest);
end $function$;

CREATE OR REPLACE FUNCTION public.staff_excluir_cupom(p_id bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode excluir cupons.';
  end if;

  perform 1 from public.cupons where id = p_id for update;
  if not found then
    raise exception 'cupom_nao_encontrado' using detail = 'Cupom não encontrado.';
  end if;

  if exists (select 1 from public.compras where cupom_id = p_id)
     or exists (select 1 from public.cupom_usos where cupom_id = p_id)
     or exists (select 1 from public.cupom_resgates where cupom_id = p_id) then
    update public.cupons set ativo = false where id = p_id;
    return false;
  end if;

  delete from public.cupons where id = p_id;
  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.staff_garganta_excluir_item(p_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_antes public.garganta_itens%rowtype;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Apenas a staff pode excluir itens da Garganta.';
  end if;

  delete from public.garganta_itens where id = p_id returning * into v_antes;
  if not found then
    raise exception 'item_inexistente' using detail = 'Item da Garganta não encontrado.';
  end if;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes)
  values (auth.uid(), 'garganta_item_excluido', 'garganta_itens', p_id::text, to_jsonb(v_antes));
end;
$function$;

create or replace function public.operacao_unica(p_chave uuid, p_operacao text, p_args jsonb)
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

notify pgrst, 'reload schema';
commit;
