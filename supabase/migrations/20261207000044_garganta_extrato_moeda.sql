-- 0044 · Garganta: compra em S Token aparecia no extrato como S Ryō.
--
-- O insert em ryo_transacoes de garganta_comprar (0015) não informava `moeda`, que tem
-- padrão 'sryo' (0012). Resultado: "-50 S Ryō" no extrato de quem pagou 50 S Token.
-- Esta versão só acrescenta a coluna `moeda` no insert; o resto da função é igual à 0015.

begin;

create or replace function public.garganta_comprar(
  p_item_id    bigint,
  p_quantidade integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

-- Correção opcional do histórico (só rode com aprovação da staff):
-- marca como S Token os lançamentos antigos da Garganta pagos em S Token.
-- update public.ryo_transacoes
--    set moeda = 's_token'
--  where motivo like '[GARGANTA]%(S Token)'
--    and moeda = 'sryo';

notify pgrst, 'reload schema';

commit;
