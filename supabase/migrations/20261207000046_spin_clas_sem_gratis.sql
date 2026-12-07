-- 0046 · Spin de Clãs sem spin grátis.
--
-- Pedido do dono em 07/12/2026: não existe "1 spin grátis". Cada spin gasta um spin extra
-- dado pela staff ou um Tubo Células (leth_shop_005) do inventário. O resto da 0045 não muda
-- (clãs, pesos, painel da staff, clã na ficha). Nenhum dado é apagado: quem já girou de graça
-- continua com o clã que tirou.

begin;

-- Estado do jogador logado: spins disponíveis e clã atual.
create or replace function public.spin_cla_estado()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
    'gratis', false,
    'extras', coalesce(v_estado.extras, 0),
    'tubos', greatest(0, floor(public.spin_cla_tubos(v_jogador)))::integer,
    'cla', case when v_estado.cla_nome is null then null else jsonb_build_object(
      'id', v_estado.cla_id, 'nome', v_estado.cla_nome,
      'cor', coalesce(v_cla.cor, '#c62f2f'), 'icone', coalesce(v_cla.icone, '')) end
  );
end;
$$;
revoke all on function public.spin_cla_estado() from public, anon;
grant execute on function public.spin_cla_estado() to authenticated;

-- O sorteio. Idempotente pela chave: repetir a mesma chave devolve o mesmo resultado.
create or replace function public.girar_cla(p_chave uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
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

  if v_estado.extras > 0 then
    v_origem := 'extra';
  else
    select discord_id into v_discord from public.profiles where id = v_jogador;
    if v_discord is not null then
      select public.iro_valor(pv.vars ->> 'leth_shop_005') into v_qtd
        from public.player_vars pv where pv.user_id = v_discord for update;
    end if;
    if coalesce(v_qtd, 0) < 1 then
      raise exception 'sem_spins' using detail =
        'Você não tem spins. Compre um Tubo de Células na loja ou peça um spin extra à staff.';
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

  if v_origem = 'extra' then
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
$$;
revoke all on function public.girar_cla(uuid) from public, anon;
grant execute on function public.girar_cla(uuid) to authenticated;

commit;
