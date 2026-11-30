-- Giros da loja. O servidor consome uma unidade do inventário Iro e abre nota para a staff.
begin;

create table public.giro_opcoes (
  tipo text not null check (tipo in ('kekkei', 'cla', 'fanmade')),
  codigo text not null,
  nome text not null,
  peso integer not null check (peso > 0),
  primary key (tipo, codigo)
);

insert into public.giro_opcoes (tipo, codigo, nome, peso) values
  ('kekkei', 'haton', 'Haton', 11),
  ('kekkei', 'kemuriton', 'Kemuriton', 11),
  ('kekkei', 'salmoura', 'Salmoura', 11),
  ('kekkei', 'nogyo', 'Nogyo', 11),
  ('kekkei', 'gekiton', 'Gekiton', 11),
  ('kekkei', 'hyoton', 'Hyoton', 4),
  ('kekkei', 'yoton', 'Yoton', 4),
  ('kekkei', 'futton', 'Futton', 4),
  ('kekkei', 'shouton', 'Shouton', 4),
  ('kekkei', 'koton', 'Kōton', 4),
  ('kekkei', 'kinzokuton', 'Kinzokuton', 4),
  ('kekkei', 'taiton', 'Taiton', 4),
  ('kekkei', 'ranton', 'Ranton', 2),
  ('kekkei', 'shakuton', 'Shakuton', 2),
  ('kekkei', 'bakuton', 'Bakuton', 2),
  ('kekkei', 'jiton', 'Jiton', 2),
  ('kekkei', 'kamiton', 'Kamiton', 2),
  ('kekkei', 'yoroiton', 'Yoroiton', 2),
  ('kekkei', 'guraton', 'Guraton', 2),
  ('kekkei', 'jinton', 'Jinton', 1),
  ('kekkei', 'mokuton', 'Mokuton', 1),
  ('kekkei', 'shikotsumyaku', 'Shikotsumyaku', 1),
  ('kekkei', 'zushiton', 'Zushiton', 1),
  ('cla', 'aburame', 'Aburame', 1),
  ('cla', 'akasuna', 'Akasuna', 1),
  ('cla', 'akimichi', 'Akimichi', 1),
  ('cla', 'bakurei', 'Bakurei', 1),
  ('cla', 'funato', 'Funato', 1),
  ('cla', 'haruno', 'Haruno', 1),
  ('cla', 'hatake', 'Hatake', 1),
  ('cla', 'hebi', 'Hebi', 1),
  ('cla', 'hoshigaki', 'Hoshigaki', 1),
  ('cla', 'hozuki', 'Hozuki', 1),
  ('cla', 'hyuuga', 'Hyuuga', 1),
  ('cla', 'iburi', 'Iburi', 1),
  ('cla', 'inuzuka', 'Inuzuka', 1),
  ('cla', 'izuno', 'Izuno', 1),
  ('cla', 'juugo', 'Juugo', 1),
  ('cla', 'kagetsu', 'Kagetsu', 1),
  ('cla', 'kaguya', 'Kaguya', 1),
  ('cla', 'kamizuru', 'Kamizuru', 1),
  ('cla', 'konihata', 'Konihata', 1),
  ('cla', 'kurama', 'Kurama', 1),
  ('cla', 'lee', 'Lee', 1),
  ('cla', 'momochi', 'Momochi', 1),
  ('cla', 'nara', 'Nara', 1),
  ('cla', 'sarutobi', 'Sarutobi', 1),
  ('cla', 'senju', 'Senju', 1),
  ('cla', 'shiin', 'Shiin', 1),
  ('cla', 'terumi', 'Terumi', 1),
  ('cla', 'tsuchigumo', 'Tsuchigumo', 1),
  ('cla', 'uchiha', 'Uchiha', 1),
  ('cla', 'uzumaki', 'Uzumaki', 1),
  ('cla', 'yamanaka', 'Yamanaka', 1),
  ('cla', 'yuki', 'Yuki', 1),
  ('fanmade', 'dharma', 'Dharma', 1),
  ('fanmade', 'getsuga', 'Getsuga', 1),
  ('fanmade', 'ikuchi', 'Ikuchi', 1),
  ('fanmade', 'kakura', 'Kakura', 1),
  ('fanmade', 'kure', 'Kure', 1),
  ('fanmade', 'mikazushi', 'Mikazushi', 1),
  ('fanmade', 'nogyo', 'Nogyo', 1),
  ('fanmade', 'raiju', 'Raiju', 1),
  ('fanmade', 'tabiki', 'Tabiki', 1),
  ('fanmade', 'yamazaki', 'Yamazaki', 1);

create table public.giros_jogador (
  jogador_id uuid not null references public.profiles (id) on delete cascade,
  chave uuid not null,
  tipo text not null,
  codigo text not null,
  criado_em timestamptz not null default now(),
  primary key (jogador_id, chave),
  foreign key (tipo, codigo) references public.giro_opcoes (tipo, codigo)
);

alter table public.giro_opcoes enable row level security;
alter table public.giros_jogador enable row level security;
revoke all on public.giro_opcoes, public.giros_jogador from public, anon, authenticated;

create function public.executar_giro(p_tipo text, p_chave uuid)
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
begin
  if v_jogador is null then
    raise exception 'sem_login' using detail = 'Entre com Discord para girar.';
  end if;

  v_item := case p_tipo when 'kekkei' then '072' when 'cla' then '002' when 'fanmade' then '004' end;
  v_rotulo := case p_tipo when 'kekkei' then 'Kekkei Genkai' when 'cla' then 'Clã' when 'fanmade' then 'Clã Fanmade' end;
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
  insert into public.player_notes (jogador_id, tipo, texto)
    values (v_jogador, 'ficha', format('Registrar na ficha o resultado do giro de %s: %s.', v_rotulo, v_resultado.nome));
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
    values (v_jogador, 'giro_realizado', 'giros_jogador', p_chave::text,
            jsonb_build_object('jogador_id', v_jogador, 'tipo', p_tipo, 'resultado', v_resultado.nome));
  return v_resultado.codigo;
end;
$$;

revoke all on function public.executar_giro(text, uuid) from public, anon;
grant execute on function public.executar_giro(text, uuid) to authenticated;

commit;
