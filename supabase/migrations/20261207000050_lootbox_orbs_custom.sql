-- 0050 · Lootbox: diferencia quantidade de lootboxes vs orbs por lootbox (permite customizar orbs por lootbox).
-- Depende de: 0047 (lootbox_recompensas), 0049 (lootbox_ativar_rp).

begin;

-- 1) Permite sobrescrever a quantidade de orbs (1..8) por lootbox individualmente ao entregar/criar cupom/missão.
--    Quando null, usa o padrão do tipo (lootbox_tipos.esferas).
alter table public.lootbox_jogador
  add column if not exists esferas smallint check (esferas is null or esferas between 1 and 8);

-- 2) recompensas_validar: aceita `esferas` (1..8, opcional) em recompensas do tipo 'lootbox'.
create or replace function public.recompensas_validar(p_lista jsonb, p_max integer default 10)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_saida jsonb := '[]'::jsonb;
  v_e jsonb;
  v_tipo text;
  v_valor bigint;
  v_nome text;
  v_id bigint;
  v_esf integer;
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
      v_esf := case when (v_e->>'esferas') ~ '^[0-9]{1,2}$' then (v_e->>'esferas')::integer else null end;
      if v_esf is not null and v_esf not between 1 and 8 then
        raise exception 'recompensa_invalida' using detail = 'Orbs por lootbox: escolha entre 1 e 8.';
      end if;
      v_saida := v_saida || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'tipo', 'lootbox', 'lootbox_id', v_id, 'valor', v_valor, 'nome', v_nome, 'esferas', v_esf
      )));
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

-- 3) conceder_recompensas: grava `esferas` customizado em lootbox_jogador quando informado.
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
  v_esf     smallint;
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
      v_esf := case when (v_e->>'esferas') ~ '^[1-8]$' then (v_e->>'esferas')::smallint else null end;
      if v_qtd > 0 then
        insert into public.lootbox_jogador (jogador_id, lootbox_id, origem, entrega_id, esferas)
        select p_jogador, v_lb.id, p_origem, v_entrega, v_esf from generate_series(1, v_qtd);
        v_ok := v_ok || jsonb_build_array(jsonb_build_object('tipo', 'lootbox', 'lootbox_id', v_lb.id,
                  'valor', v_qtd, 'esferas', coalesce(v_esf, v_lb.esferas),
                  'nome', v_lb.nome, 'cor', v_lb.cor, 'raridade', v_lb.raridade));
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

-- 4) abrir_lootbox: sorteia coalesce(lootbox_jogador.esferas, lootbox_tipos.esferas) orbs.
create or replace function public.abrir_lootbox(p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_box   public.lootbox_jogador%rowtype;
  v_lb    public.lootbox_tipos%rowtype;
  v_esf   integer;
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
  v_esf := greatest(1, least(8, coalesce(v_box.esferas, v_lb.esferas, 1)));

  if v_box.aberta_em is null then
    select sum(peso) into v_total from public.lootbox_premios where lootbox_id = v_lb.id;
    if v_total is null or v_total <= 0 then
      raise exception 'sem_premios' using detail = 'Esta lootbox ainda não tem prêmios. Avise a staff; ela continua guardada.';
    end if;
    for i in 1 .. v_esf loop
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
                                  'raridade', v_lb.raridade, 'esferas', v_esf),
    'premios', coalesce(v_box.resultado->'esferas', '[]'::jsonb),
    'pendentes', coalesce(v_box.resultado->'pendentes', '[]'::jsonb),
    'restantes', v_rest);
end $$;
revoke all on function public.abrir_lootbox(bigint) from public, anon;
grant execute on function public.abrir_lootbox(bigint) to authenticated;

notify pgrst, 'reload schema';

commit;
