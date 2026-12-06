-- 0034 · Mod do Discord = staff completa.
--
-- Quem tem o cargo 《Mod》 (1134285166848790569) recebe profiles.cargo = 'staff'
-- na sincronização (src/lib/discord/roles/sync.ts). A partir desta migration o
-- cargo staff tem as mesmas capacidades do ADM: painel /admin, Garganta, missões,
-- auditoria, cupons, combate, notas, itens, eventos, mural, fichas e recompensas.
--
-- Continua só do DONO (public.is_dono()): mudar cargos, ajustar quem é ADM/DONO
-- e as configurações do sistema. Para não haver autopremiação entre Mods,
-- is_adm() (ADM/DONO) guarda a trava "staff não premia outro membro da staff".

-- O que is_staff() era antes: só ADM e DONO.
create or replace function public.is_adm()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select cargo::text in ('admin', 'dono') from public.profiles where id = auth.uid()), false)
$$;
revoke all on function public.is_adm() from public;
grant execute on function public.is_adm() to authenticated, anon;

-- is_staff() passa a aceitar o cargo staff (Mod). Toda RLS e RPC que usa is_staff()
-- libera o Mod sem precisar recriar cada política.
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select cargo::text in ('admin', 'dono', 'staff') from public.profiles where id = auth.uid()), false)
$$;

-- Associação do cargo Mod no catálogo: mesmo nível de painel do ADM.
update public.role_unlocks
   set permission_type = 'manage',
       notes = 'Mod: staff completa (mesmas capacidades do ADM)'
 where discord_role_id = '1134285166848790569'
   and resource_type = 'admin'
   and resource_id = 'admin:painel'
   and permission_type = 'read'
   and not exists (
     select 1 from public.role_unlocks r
      where r.discord_role_id = '1134285166848790569'
        and r.resource_type = 'admin' and r.resource_id = 'admin:painel'
        and r.permission_type = 'manage'
   );

-- ajustar_ryo: igual à versão anterior; a trava entre membros da staff passa a usar is_adm().
create or replace function public.ajustar_ryo(p_jogador uuid, p_valor bigint, p_motivo text, p_moeda text default 'sryo')
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_uid         uuid := auth.uid();
  v_is_dono     boolean := public.is_dono();
  v_alvo_cargo  public.cargo;
  v_depois      numeric;
  v_teto        bigint;
  v_hoje        bigint;
  v_motivo      text := trim(coalesce(p_motivo, ''));
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode ajustar o saldo.';
  end if;
  if p_moeda is null or p_moeda not in ('sryo', 's_token') then
    raise exception 'moeda_invalida' using detail = 'Moeda inválida. Use S Ryō ou S Token.';
  end if;
  if p_valor is null or p_valor = 0 or abs(p_valor) > 10000000 then
    raise exception 'valor_invalido' using detail = 'Use um valor diferente de zero e até 10.000.000.';
  end if;
  if char_length(v_motivo) < 3 then
    raise exception 'motivo_obrigatorio' using detail = 'Diga o motivo. Ele aparece no histórico da staff.';
  end if;

  select cargo into v_alvo_cargo from public.profiles where id = p_jogador for update;
  if not found then
    raise exception 'jogador_nao_encontrado' using detail = 'Jogador não encontrado.';
  end if;
  if not v_is_dono and (p_jogador = v_uid or v_alvo_cargo in ('admin', 'dono')) then
    raise exception 'sem_permissao' using detail = 'Apenas o dono pode ajustar o saldo de membros da staff.';
  end if;
  if not public.is_adm() and v_alvo_cargo::text = 'staff' then
    raise exception 'sem_permissao' using detail = 'A staff não pode ajustar o saldo de outro membro da staff.';
  end if;

  if not v_is_dono then
    select teto_ajuste_ryo_diario into v_teto from public.loja_config where id = true;
    select coalesce(sum(abs(valor)), 0) into v_hoje
      from public.ryo_transacoes
     where autor_id = v_uid
       and tipo in ('staff_credito', 'staff_debito')
       and created_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
    if v_teto > 0 and (v_hoje + abs(p_valor)) > v_teto then
      raise exception 'teto_diario_atingido'
        using detail = format('Limite diário de ajustes de saldo (%s) atingido. Peça ao dono.', v_teto);
    end if;
  end if;

  v_depois := public.iro_creditar(p_jogador, p_moeda, p_valor);

  insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, autor_id, moeda)
  values (p_jogador, p_valor, greatest(0, trunc(v_depois))::bigint,
          case when p_valor > 0 then 'staff_credito' else 'staff_debito' end::public.transacao_tipo,
          left(v_motivo, 200), v_uid, p_moeda);
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, 'ajuste_ryo', 'player_status', p_jogador::text,
          jsonb_build_object(p_moeda, v_depois - p_valor),
          jsonb_build_object(p_moeda, v_depois, 'valor', p_valor, 'motivo', v_motivo));
  return trunc(v_depois)::bigint;
end $$;

-- inventario_ajustar: igual à versão anterior; a trava entre membros da staff passa a usar is_adm().
create or replace function public.inventario_ajustar(
  p_jogador uuid,
  p_item    bigint,
  p_delta   integer,
  p_motivo  text
) returns integer
language plpgsql security definer set search_path = public as $$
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

  if p_delta > 0 then
    if v_stock.quantidade < p_delta then
      raise exception 'sem_estoque' using detail = format('O estoque do bot tem só %s unidade(s) deste item.', v_stock.quantidade);
    end if;
    update public.leth_shop_stock
       set quantidade = quantidade - p_delta, entregues = entregues + p_delta
     where item_id = v_stock.item_id;
    perform public.iro_somar_var(v_did, 'leth_shop_entregas', 1);
  end if;
  perform public.iro_somar_var(v_did, v_chave, p_delta);

  insert into public.leth_shop_log (codigo, tipo, user_id, staff_id, item_id, item_nome, quantidade,
                                    estoque_antes, estoque_depois, obs)
  values (public.iro_codigo(), case when p_delta > 0 then 'entrega' else 'remocao' end, v_did, v_staff,
          v_stock.item_id, v_stock.nome, abs(p_delta), v_stock.quantidade,
          case when p_delta > 0 then v_stock.quantidade - p_delta else v_stock.quantidade end,
          left('Site: ' || v_motivo, 200));

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, 'inventario_ajuste', 'inventario', p_jogador::text || ':' || p_item::text,
          jsonb_build_object('quantidade', v_antes),
          jsonb_build_object('quantidade', v_depois, 'delta', p_delta, 'motivo', left(v_motivo, 200),
                             'leth_item_id', v_stock.item_id));
  return v_depois;
end $$;
