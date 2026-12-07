-- 0049 · Lootbox: corrige limite de prêmios de RP (ex.: Ryō do RP 500–2000) e adiciona ativação rápida.
-- Depende de: 0047 (lootbox_recompensas).

begin;

-- 1) recompensas_validar: permite prêmios de RP até 1.000.000 (moedas/quantidades de RP).
create or replace function public.recompensas_validar(p_lista jsonb, p_max integer default 10)
returns jsonb language plpgsql stable security definer set search_path = public as $$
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
end $$;
revoke all on function public.recompensas_validar(jsonb, integer) from public, anon, authenticated;

-- 2) conceder_recompensas: não corta prêmios de RP em 999 (permite até 1.000.000).
create or replace function public.conceder_recompensas(
  p_jogador uuid, p_lista jsonb, p_origem text, p_motivo text,
  p_autor uuid default null, p_lote uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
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
end $$;
revoke all on function public.conceder_recompensas(uuid, jsonb, text, text, uuid, uuid) from public, anon, authenticated;

-- 3) staff_lootbox_salvar: libera qtd_max até 1.000.000 para tipo 'rp' (ex.: Ryō do RP 500–2000).
create or replace function public.staff_lootbox_salvar(p_id bigint, p_dados jsonb, p_premios jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_id   bigint := p_id;
  v_ant  jsonb;
  v_p    jsonb;
  v_tipo text;
  v_min  bigint;
  v_max  bigint;
  v_item bigint;
  v_i    integer := 0;
begin
  if not public.is_staff() then
    raise exception 'acesso_negado' using errcode = '42501', detail = 'Área restrita à staff.';
  end if;
  if p_dados is null or jsonb_typeof(p_dados) <> 'object' then
    raise exception 'dados_invalidos' using detail = 'Dados da lootbox inválidos.';
  end if;
  if p_premios is null or jsonb_typeof(p_premios) <> 'array'
     or jsonb_array_length(p_premios) not between 1 and 40 then
    raise exception 'premios_invalidos' using detail = 'Cadastre de 1 a 40 prêmios.';
  end if;

  if v_id is null then
    insert into public.lootbox_tipos (nome) values (coalesce(nullif(btrim(p_dados->>'nome'), ''), 'Lootbox'))
    returning id into v_id;
  else
    select to_jsonb(t) into v_ant from public.lootbox_tipos t where id = v_id for update;
    if v_ant is null then
      raise exception 'lootbox_nao_encontrada' using detail = 'Lootbox não encontrada.';
    end if;
  end if;

  update public.lootbox_tipos set
    nome = btrim(p_dados->>'nome'),
    descricao = left(coalesce(p_dados->>'descricao', ''), 300),
    cor = p_dados->>'cor',
    raridade = p_dados->>'raridade',
    esferas = (p_dados->>'esferas')::smallint,
    limite_por_jogador = nullif(p_dados->>'limite_por_jogador', '')::integer,
    limite_global = nullif(p_dados->>'limite_global', '')::integer,
    ativa = coalesce((p_dados->>'ativa')::boolean, true),
    valida_ate = nullif(p_dados->>'valida_ate', '')::timestamptz,
    atualizado_em = now()
  where id = v_id;

  delete from public.lootbox_premios where lootbox_id = v_id;
  for v_p in select value from jsonb_array_elements(p_premios) loop
    v_i := v_i + 1;
    v_tipo := v_p->>'tipo';
    v_min := case when (v_p->>'qtd_min') ~ '^[0-9]{1,7}$' then (v_p->>'qtd_min')::bigint else 0 end;
    v_max := case when (v_p->>'qtd_max') ~ '^[0-9]{1,7}$' then (v_p->>'qtd_max')::bigint else v_min end;
    v_item := case when (v_p->>'item_id') ~ '^[0-9]{1,18}$' then (v_p->>'item_id')::bigint end;
    if v_tipo not in ('sryo', 'stoken', 'xp', 'item', 'rp') then
      raise exception 'premios_invalidos' using detail = format('Prêmio %s: tipo inválido.', v_i);
    end if;
    if v_min < 1 or v_max < v_min or v_max > (case when v_tipo = 'item' then 999 else 1000000 end) then
      raise exception 'premios_invalidos' using detail = format('Prêmio %s: quantidade mínima/máxima inválida.', v_i);
    end if;
    if v_tipo = 'item' and not exists (select 1 from public.itens where id = v_item and leth_item_id is not null) then
      raise exception 'premios_invalidos' using detail = format('Prêmio %s: item não existe no estoque do bot.', v_i);
    end if;
    insert into public.lootbox_premios (lootbox_id, tipo, item_id, nome, qtd_min, qtd_max, raridade, peso, ordem)
    values (v_id, v_tipo, case when v_tipo = 'item' then v_item end,
            nullif(left(btrim(coalesce(v_p->>'nome', '')), 60), ''), v_min, v_max,
            coalesce(v_p->>'raridade', 'comum'), (v_p->>'peso')::numeric, v_i);
  end loop;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), case when p_id is null then 'lootbox_criada' else 'lootbox_editada' end,
          'lootbox_tipos', v_id::text, v_ant,
          (select to_jsonb(t) from public.lootbox_tipos t where id = v_id) || jsonb_build_object('premios', p_premios));
  return v_id;
exception
  when check_violation or invalid_text_representation or numeric_value_out_of_range or not_null_violation
       or invalid_datetime_format then
    raise exception 'dados_invalidos' using detail = 'Confira nome (2–40 letras), cor #RRGGBB, esferas (1–8), limites, peso (> 0) e validade.';
end $$;
revoke all on function public.staff_lootbox_salvar(bigint, jsonb, jsonb) from public, anon;
grant execute on function public.staff_lootbox_salvar(bigint, jsonb, jsonb) to authenticated;

-- 4) staff_lootbox_ativar: liga/desliga uma lootbox em 1 clique no painel.
create or replace function public.staff_lootbox_ativar(p_id bigint, p_ativa boolean)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_ant jsonb;
begin
  if not public.is_staff() then
    raise exception 'acesso_negado' using errcode = '42501', detail = 'Área restrita à staff.';
  end if;
  select to_jsonb(t) into v_ant from public.lootbox_tipos t where id = p_id for update;
  if v_ant is null then
    raise exception 'lootbox_nao_encontrada' using detail = 'Lootbox não encontrada.';
  end if;
  update public.lootbox_tipos set ativa = coalesce(p_ativa, true), atualizado_em = now() where id = p_id;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), case when coalesce(p_ativa, true) then 'lootbox_ativada' else 'lootbox_desativada' end,
          'lootbox_tipos', p_id::text, v_ant, (select to_jsonb(t) from public.lootbox_tipos t where id = p_id));
  return coalesce(p_ativa, true);
end $$;
revoke all on function public.staff_lootbox_ativar(bigint, boolean) from public, anon;
grant execute on function public.staff_lootbox_ativar(bigint, boolean) to authenticated;

notify pgrst, 'reload schema';

commit;
