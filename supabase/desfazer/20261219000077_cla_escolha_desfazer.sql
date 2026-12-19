-- Desfaz a 0077: remove escolher_cla e clas_escolhidos_jogador e restaura executar_giro (0076).
-- Não apaga registros já gravados em giros_jogador nem opções já referenciadas em giro_opcoes.

begin;

drop function if exists public.escolher_cla(text, uuid);
drop function if exists public.clas_escolhidos_jogador(uuid);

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
