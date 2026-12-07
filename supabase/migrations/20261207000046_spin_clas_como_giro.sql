-- 0046 · Spin de Clãs igual aos giros de Kekkei e Fanmade.
--
-- Pedido do dono em 07/12/2026: sem "1 spin grátis". O Tubo Células (item 005 do bot,
-- leth_shop_005) vira um giro como os itens 072 (Kekkei) e 004 (Fanmade): o botão
-- "Girar" do inventário abre a mesma roleta, e cada giro gasta 1 Tubo.
-- O sorteio usa executar_giro (0014) com o tipo novo 'celulas' e os 53 clãs da 0045.
-- O clã sorteado continua entrando na ficha (spin_clas_jogador, lido pelo cartão).
-- A função girar_cla (spin grátis) deixa de poder ser chamada pelo site. Nenhum dado é apagado.

begin;

alter table public.giro_opcoes drop constraint if exists giro_opcoes_tipo_check;
alter table public.giro_opcoes add constraint giro_opcoes_tipo_check
  check (tipo in ('kekkei', 'cla', 'fanmade', 'celulas'));

insert into public.giro_opcoes (tipo, codigo, nome, peso) values
  ('celulas', 'uzumaki', 'Uzumaki', 1),
  ('celulas', 'uchiha', 'Uchiha', 1),
  ('celulas', 'hyuuga', 'Hyuuga', 1),
  ('celulas', 'namikaze', 'Namikaze', 1),
  ('celulas', 'kaguya', 'Kaguya', 1),
  ('celulas', 'aburame', 'Aburame', 1),
  ('celulas', 'lee', 'Lee', 1),
  ('celulas', 'kazekage', 'Kazekage', 1),
  ('celulas', 'senju', 'Senju', 1),
  ('celulas', 'kamizuru', 'Kamizuru', 1),
  ('celulas', 'hebi', 'Hebi', 1),
  ('celulas', 'shimura', 'Shimura', 1),
  ('celulas', 'sarutobi', 'Sarutobi', 1),
  ('celulas', 'haruno', 'Haruno', 1),
  ('celulas', 'terumi', 'Terumi', 1),
  ('celulas', 'inuzuka', 'Inuzuka', 1),
  ('celulas', 'chinoike', 'Chinoike', 1),
  ('celulas', 'bakurei', 'Bakurei', 1),
  ('celulas', 'akasuna', 'Akasuna', 1),
  ('celulas', 'shiin', 'Shiin', 1),
  ('celulas', 'mitsash', 'Mitsash', 1),
  ('celulas', 'kamaitachi', 'Kamaitachi', 1),
  ('celulas', 'yamanaka', 'Yamanaka', 1),
  ('celulas', 'akimichi', 'Akimichi', 1),
  ('celulas', 'nara', 'Nara', 1),
  ('celulas', 'hatake', 'Hatake', 1),
  ('celulas', 'jugo', 'Jugo', 1),
  ('celulas', 'hoshikage', 'Hoshikage', 1),
  ('celulas', 'hozuki', 'Hozuki', 1),
  ('celulas', 'momoshi', 'Momoshi', 1),
  ('celulas', 'yuki', 'Yuki', 1),
  ('celulas', 'fuuma', 'Fuuma', 1),
  ('celulas', 'tsushigumo', 'Tsushigumo', 1),
  ('celulas', 'watari-ninja', 'Watari Ninja', 1),
  ('celulas', 'otenki', 'Otenki', 1),
  ('celulas', 'iburi', 'Iburi', 1),
  ('celulas', 'shirogane', 'Shirogane', 1),
  ('celulas', 'tatsushiru', 'Tatsushiru', 1),
  ('celulas', 'tenro', 'Tenro', 1),
  ('celulas', 'maito', 'Maito', 1),
  ('celulas', 'rinha', 'Rinha', 1),
  ('celulas', 'amagiri', 'Amagiri', 1),
  ('celulas', 'suikazan', 'Suikazan', 1),
  ('celulas', 'kurama', 'Kurama', 1),
  ('celulas', 'yamanazaki', 'Yamanazaki', 1),
  ('celulas', 'kenichi', 'Kenichi', 1),
  ('celulas', 'funato', 'Funato', 1),
  ('celulas', 'kohinata', 'Kohinata', 1),
  ('celulas', 'kagetsu', 'Kagetsu', 1),
  ('celulas', 'onikuma', 'Onikuma', 1),
  ('celulas', 'yuuih', 'Yuuih', 1),
  ('celulas', 'taketori', 'Taketori', 1),
  ('celulas', 'izunu', 'Izunu', 1)
on conflict (tipo, codigo) do nothing;

create or replace function public.executar_giro(p_tipo text, p_chave uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_jogador uuid := auth.uid();
  v_discord text;
  v_item text;
  v_var text;
  v_qtd numeric;
  v_anterior public.giros_jogador%rowtype;
  v_resultado public.giro_opcoes%rowtype;
  v_total bigint;
  v_sorteio bigint;
  v_rotulo text;
  v_cla_anterior text;
begin
  if v_jogador is null then
    raise exception 'sem_login' using detail = 'Entre com Discord para girar.';
  end if;

  v_item := case p_tipo when 'kekkei' then '072' when 'cla' then '002' when 'fanmade' then '004'
                        when 'celulas' then '005' end;
  v_rotulo := case p_tipo when 'kekkei' then 'Kekkei Genkai' when 'cla' then 'Clã'
                          when 'fanmade' then 'Clã Fanmade' when 'celulas' then 'Clã (Tubo Células)' end;
  if v_item is null or p_chave is null then
    raise exception 'giro_invalido' using detail = 'Giro inválido.';
  end if;

  -- Serializa resgates e compras do mesmo perfil.
  perform 1 from public.profiles where id = v_jogador for update;
  v_discord := public.iro_discord_id(v_jogador);
  select * into v_anterior from public.giros_jogador where jogador_id = v_jogador and chave = p_chave;
  if found then
    if v_anterior.tipo <> p_tipo then
      raise exception 'giro_invalido' using detail = 'A chave já pertence a outro giro.';
    end if;
    return v_anterior.codigo;
  end if;

  v_var := 'leth_shop_' || v_item;
  select public.iro_valor(pv.vars ->> v_var) into v_qtd
    from public.player_vars pv where user_id = v_discord for update;
  if coalesce(v_qtd, 0) < 1 then
    raise exception 'sem_giros' using detail = 'Você precisa de uma unidade desse item no inventário.';
  end if;

  select sum(peso) into v_total from public.giro_opcoes where tipo = p_tipo;
  if v_total is null then
    raise exception 'giro_indisponivel' using detail = 'Este giro está indisponível.';
  end if;
  v_sorteio := floor(random() * v_total)::bigint + 1;
  select opcao.* into strict v_resultado
    from public.giro_opcoes opcao
    join (
      select codigo, sum(peso) over (order by codigo) as acumulado
        from public.giro_opcoes where tipo = p_tipo
    ) faixa on faixa.codigo = opcao.codigo
    where opcao.tipo = p_tipo and faixa.acumulado >= v_sorteio
    order by faixa.acumulado limit 1;

  update public.player_vars
     set vars = vars || jsonb_build_object(v_var, public.iro_texto(v_qtd - 1))
   where user_id = v_discord;
  insert into public.giros_jogador (jogador_id, chave, tipo, codigo)
    values (v_jogador, p_chave, p_tipo, v_resultado.codigo);

  if p_tipo = 'celulas' then
    -- O clã sorteado aparece na ficha (o cartão lê spin_clas_jogador.cla_nome).
    select cla_nome into v_cla_anterior from public.spin_clas_jogador where jogador_id = v_jogador;
    insert into public.spin_clas_jogador (jogador_id, gratis_usado, cla_id, cla_nome, atualizado_em)
      values (v_jogador, true,
              (select id from public.spin_clas where nome = v_resultado.nome), v_resultado.nome, now())
      on conflict (jogador_id) do update
        set cla_id = excluded.cla_id, cla_nome = excluded.cla_nome, atualizado_em = now();
    insert into public.player_notes (jogador_id, tipo, texto)
      values (v_jogador, 'ficha', format('Spin de Clãs: saiu o clã %s. Dar o cargo do clã no Discord%s.',
        v_resultado.nome,
        case when v_cla_anterior is not null and v_cla_anterior <> v_resultado.nome
             then format(' e tirar o anterior (%s)', v_cla_anterior) else '' end));
  else
    insert into public.player_notes (jogador_id, tipo, texto)
      values (v_jogador, 'ficha', format('Registrar na ficha o resultado do giro de %s: %s.', v_rotulo, v_resultado.nome));
  end if;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
    values (v_jogador, 'giro_realizado', 'giros_jogador', p_chave::text,
            jsonb_build_object('jogador_id', v_jogador, 'tipo', p_tipo, 'resultado', v_resultado.nome));
  return v_resultado.codigo;
end;
$$;

revoke all on function public.executar_giro(text, uuid) from public, anon;
grant execute on function public.executar_giro(text, uuid) to authenticated;

-- Sem spin grátis: o site não chama mais girar_cla nem os spins extras.
revoke execute on function public.girar_cla(uuid) from authenticated;

commit;
