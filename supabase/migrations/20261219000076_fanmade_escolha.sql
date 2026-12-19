-- 0076 · Fanmade à Escolha (item 004): troca o sorteio aleatório por escolha direta salva no inventário.
-- Depende de: 0014 (giro_opcoes, giros_jogador, executar_giro), 0012 (player_vars, iro_discord_id, iro_valor, iro_texto).
-- Desfazer em: supabase/desfazer/20261219000076_fanmade_escolha_desfazer.sql

begin;

-- 1. Lista as Kekkei Fanmade salvas no inventário do jogador (próprio ou via staff).
create or replace function public.fanmades_jogador(p_jogador uuid default null)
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
      using detail = 'Sem permissão para ver as Kekkei Fanmade deste jogador.';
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
           and g.tipo = 'fanmade'
         order by g.codigo, g.criado_em asc
      ) t
     order by t.criado_em desc, t.nome asc
     limit 50;
end;
$$;

revoke all on function public.fanmades_jogador(uuid) from public, anon;
grant execute on function public.fanmades_jogador(uuid) to authenticated;

-- 2. Escolha direta de Kekkei Fanmade: consome 1 unidade de leth_shop_004,
--    bloqueia repetida, salva em giros_jogador (tipo = 'fanmade') e abre nota para a staff.
create or replace function public.escolher_fanmade(p_codigo text, p_chave uuid)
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
    if v_anterior.tipo <> 'fanmade' or v_anterior.codigo <> v_codigo then
      raise exception 'escolha_invalida'
        using detail = 'A chave já pertence a outra escolha ou giro.';
    end if;
    return v_anterior.codigo;
  end if;

  select * into v_opcao
    from public.giro_opcoes
   where tipo = 'fanmade'
     and codigo = v_codigo;
  if not found then
    raise exception 'fanmade_invalida'
      using detail = 'Kekkei Fanmade inválida.';
  end if;

  if exists (
    select 1
      from public.giros_jogador
     where jogador_id = v_jogador
       and tipo = 'fanmade'
       and codigo = v_codigo
  ) then
    raise exception 'fanmade_ja_obtida'
      using detail = 'Você já possui esta Kekkei Fanmade no inventário.';
  end if;

  v_discord := public.iro_discord_id(v_jogador);
  select public.iro_valor(pv.vars ->> 'leth_shop_004') into v_qtd
    from public.player_vars pv
   where user_id = v_discord
   for update;
  if coalesce(v_qtd, 0) < 1 then
    raise exception 'sem_giros'
      using detail = 'Você precisa de uma unidade de Fanmade à Escolha no inventário.';
  end if;

  update public.player_vars
     set vars = vars || jsonb_build_object('leth_shop_004', public.iro_texto(v_qtd - 1))
   where user_id = v_discord;

  insert into public.giros_jogador (jogador_id, chave, tipo, codigo)
    values (v_jogador, p_chave, 'fanmade', v_opcao.codigo);

  insert into public.player_notes (jogador_id, tipo, texto)
    values (
      v_jogador,
      'ficha',
      format('Registrar na ficha a Kekkei Fanmade escolhida: %s.', v_opcao.nome)
    );

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
    values (
      v_jogador,
      'fanmade_escolhida',
      'giros_jogador',
      p_chave::text,
      jsonb_build_object(
        'jogador_id', v_jogador,
        'tipo', 'fanmade',
        'codigo', v_opcao.codigo,
        'resultado', v_opcao.nome
      )
    );

  return v_opcao.codigo;
end;
$$;

revoke all on function public.escolher_fanmade(text, uuid) from public, anon;
grant execute on function public.escolher_fanmade(text, uuid) to authenticated;

-- 3. Impede chamar o sorteio antigo (executar_giro) para 'fanmade' direto pela API.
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

  v_item := case p_tipo when 'kekkei' then '072' when 'cla' then '002' end;
  v_rotulo := case p_tipo when 'kekkei' then 'Kekkei Genkai' when 'cla' then 'Clã' end;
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
