-- 0077 · Escolher Clã (item 002): troca o sorteio aleatório por escolha direta dos 54 clãs (53 do Spin + Hoshigaki), salva no inventário.
-- Depende de: 0014 (giro_opcoes, giros_jogador, executar_giro), 0076 (fanmade_escolha), 0012 (player_vars, iro_discord_id, iro_valor, iro_texto).
-- Spin de Clãs (item 005 / spin_clas / girar_cla) não é alterado (regra E4).
-- Desfazer em: supabase/desfazer/20261219000077_cla_escolha_desfazer.sql

begin;

-- 1. Completa os 54 clãs em giro_opcoes (32 já existentes + 22 do Spin de Clãs).
insert into public.giro_opcoes (tipo, codigo, nome, peso) values
  ('cla', 'amagiri', 'Amagiri', 1),
  ('cla', 'chinoike', 'Chinoike', 1),
  ('cla', 'fuuma', 'Fuuma', 1),
  ('cla', 'hoshikage', 'Hoshikage', 1),
  ('cla', 'kamaitachi', 'Kamaitachi', 1),
  ('cla', 'kazekage', 'Kazekage', 1),
  ('cla', 'kenichi', 'Kenichi', 1),
  ('cla', 'maito', 'Maito', 1),
  ('cla', 'mitsash', 'Mitsash', 1),
  ('cla', 'namikaze', 'Namikaze', 1),
  ('cla', 'onikuma', 'Onikuma', 1),
  ('cla', 'otenki', 'Otenki', 1),
  ('cla', 'rinha', 'Rinha', 1),
  ('cla', 'shimura', 'Shimura', 1),
  ('cla', 'shirogane', 'Shirogane', 1),
  ('cla', 'suikazan', 'Suikazan', 1),
  ('cla', 'taketori', 'Taketori', 1),
  ('cla', 'tatsushiru', 'Tatsushiru', 1),
  ('cla', 'tenro', 'Tenro', 1),
  ('cla', 'watari', 'Watari Ninja', 1),
  ('cla', 'yamanazaki', 'Yamanazaki', 1),
  ('cla', 'yuuih', 'Yuuih', 1)
on conflict (tipo, codigo) do nothing;

-- 2. Lista os clãs escolhidos e salvos no inventário do jogador (próprio ou via staff).
create or replace function public.clas_escolhidos_jogador(p_jogador uuid default null)
returns table (
  codigo text,
  nome text,
  criado_em timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_alvo uuid;
begin
  if v_uid is null then
    return;
  end if;

  v_alvo := coalesce(p_jogador, v_uid);
  if v_alvo <> v_uid and not public.is_staff() then
    raise exception 'sem_permissao'
      using detail = 'Sem permissão para ver os clãs salvos deste jogador.';
  end if;

  return query
    select t.codigo, t.nome, t.criado_em
      from (
        select distinct on (g.codigo)
               g.codigo,
               o.nome,
               g.criado_em
          from public.giros_jogador g
          join public.giro_opcoes o
            on o.tipo = g.tipo
           and o.codigo = g.codigo
         where g.jogador_id = v_alvo
           and g.tipo = 'cla'
         order by g.codigo, g.criado_em asc
      ) t
     order by t.criado_em desc, t.nome asc
     limit 60;
end;
$$;

revoke all on function public.clas_escolhidos_jogador(uuid) from public, anon;
grant execute on function public.clas_escolhidos_jogador(uuid) to authenticated;

-- 3. Escolha direta de Clã: consome 1 unidade de leth_shop_002,
--    bloqueia repetido, salva em giros_jogador (tipo = 'cla') e abre nota para a staff.
create or replace function public.escolher_cla(p_codigo text, p_chave uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jogador uuid := auth.uid();
  v_codigo text := lower(btrim(coalesce(p_codigo, '')));
  v_discord text;
  v_qtd numeric;
  v_anterior public.giros_jogador%rowtype;
  v_opcao public.giro_opcoes%rowtype;
begin
  if v_jogador is null then
    raise exception 'sem_login' using detail = 'Entre com Discord para escolher.';
  end if;

  if v_codigo = '' or p_chave is null then
    raise exception 'escolha_invalida' using detail = 'Escolha inválida.';
  end if;

  -- Serializa escolhas, giros e compras do mesmo jogador (idempotência + sem gasto duplo).
  perform 1 from public.profiles where id = v_jogador for update;

  select * into v_anterior
    from public.giros_jogador
   where jogador_id = v_jogador
     and chave = p_chave;
  if found then
    if v_anterior.tipo <> 'cla' or v_anterior.codigo <> v_codigo then
      raise exception 'escolha_invalida'
        using detail = 'A chave já pertence a outra escolha ou giro.';
    end if;
    return v_anterior.codigo;
  end if;

  select * into v_opcao
    from public.giro_opcoes
   where tipo = 'cla'
     and codigo = v_codigo;
  if not found then
    raise exception 'cla_invalido'
      using detail = 'Clã inválido.';
  end if;

  if exists (
    select 1
      from public.giros_jogador
     where jogador_id = v_jogador
       and tipo = 'cla'
       and codigo = v_codigo
  ) then
    raise exception 'cla_ja_obtido'
      using detail = 'Você já possui este clã no inventário.';
  end if;

  v_discord := public.iro_discord_id(v_jogador);
  select public.iro_valor(pv.vars ->> 'leth_shop_002') into v_qtd
    from public.player_vars pv
   where user_id = v_discord
   for update;
  if coalesce(v_qtd, 0) < 1 then
    raise exception 'sem_giros'
      using detail = 'Você precisa de uma unidade de Escolher Clã no inventário.';
  end if;

  update public.player_vars
     set vars = vars || jsonb_build_object('leth_shop_002', public.iro_texto(v_qtd - 1))
   where user_id = v_discord;

  insert into public.giros_jogador (jogador_id, chave, tipo, codigo)
    values (v_jogador, p_chave, 'cla', v_opcao.codigo);

  insert into public.player_notes (jogador_id, tipo, texto)
    values (
      v_jogador,
      'ficha',
      format('Registrar na ficha o clã escolhido: %s.', v_opcao.nome)
    );

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
    values (
      v_jogador,
      'cla_escolhido',
      'giros_jogador',
      p_chave::text,
      jsonb_build_object(
        'jogador_id', v_jogador,
        'tipo', 'cla',
        'codigo', v_opcao.codigo,
        'resultado', v_opcao.nome
      )
    );

  return v_opcao.codigo;
end;
$$;

revoke all on function public.escolher_cla(text, uuid) from public, anon;
grant execute on function public.escolher_cla(text, uuid) to authenticated;

-- 4. Impede chamar o sorteio antigo (executar_giro) para 'cla' (e mantém bloqueio de 'fanmade').
create or replace function public.executar_giro(p_tipo text, p_chave uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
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

  if p_tipo = 'fanmade' then
    raise exception 'giro_invalido'
      using detail = 'Fanmade à Escolha agora funciona por seleção direta. Abra a janela de escolha no inventário.';
  end if;

  if p_tipo = 'cla' then
    raise exception 'giro_invalido'
      using detail = 'Escolher Clã agora funciona por seleção direta. Abra a janela de escolha no inventário.';
  end if;

  v_item := case p_tipo when 'kekkei' then '072' end;
  v_rotulo := case p_tipo when 'kekkei' then 'Kekkei Genkai' end;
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
