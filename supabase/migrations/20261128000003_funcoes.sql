-- =====================================================================
-- Loja SW3 — 0003: funções (RPC)
--
-- Convenção de erro: RAISE EXCEPTION com a MENSAGEM = código curto
-- (ex.: 'saldo_insuficiente') e o DETAIL = frase pronta em pt-BR.
-- No front: error.message é o código, error.details é o texto p/ o usuário.
-- =====================================================================

-- O trigger de auditoria ignora mudanças só de estoque feitas por compras.
create or replace function public.audit_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE'
     and current_setting('sw3.sistema', true) = '1'
     and (to_jsonb(new) - 'estoque' - 'usos' - 'updated_at') = (to_jsonb(old) - 'estoque' - 'usos' - 'updated_at') then
    return new;
  end if;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (
    auth.uid(),
    lower(tg_op),
    tg_table_name,
    (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'id',
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

-- ---------------------------------------------------------------------
-- Cria o perfil quando alguém entra pela 1ª vez (Discord OAuth)
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_nome text;
begin
  v_nome := left(coalesce(m -> 'custom_claims' ->> 'global_name', m ->> 'full_name', m ->> 'name', ''), 40);
  if char_length(v_nome) < 2 then v_nome := 'Ninja sem nome'; end if;
  insert into public.profiles (id, discord_id, discord_username, nome_ninja, avatar_url)
  values (new.id, coalesce(m ->> 'provider_id', m ->> 'sub'), m ->> 'name', v_nome, m ->> 'avatar_url')
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- COMPRA — a única forma de gastar Ryō na loja.
-- Tudo numa transação: saldo, estoque, limite, cupom, inventário,
-- extrato, nota de entrega para a staff e auditoria.
-- ---------------------------------------------------------------------
create or replace function public.comprar_item(
  p_item_id    bigint,
  p_quantidade integer default 1,
  p_cupom      text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid        uuid := auth.uid();
  v_perfil     public.profiles%rowtype;
  v_item       public.itens%rowtype;
  v_evento     public.eventos%rowtype;
  v_cupom      public.cupons%rowtype;
  v_desc_item  integer;
  v_desc_cupom integer := 0;
  v_unit       bigint;
  v_total      bigint;
  v_ja         bigint;
  v_compra     bigint;
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord para comprar.';
  end if;
  if p_quantidade is null or p_quantidade < 1 or p_quantidade > 99 then
    raise exception 'quantidade_invalida' using detail = 'Escolha uma quantidade entre 1 e 99.';
  end if;

  -- Ordem fixa de travas (perfil → item → cupom) para evitar deadlock.
  select * into v_perfil from public.profiles where id = v_uid for update;
  if not found then
    raise exception 'perfil_nao_encontrado' using detail = 'Seu perfil ainda não foi criado. Saia e entre de novo.';
  end if;

  select * into v_item from public.itens where id = p_item_id for update;
  if not found or not v_item.ativo then
    raise exception 'item_indisponivel' using detail = 'Este item não está mais à venda.';
  end if;

  v_desc_item := v_item.desconto_pct;
  if v_item.evento_id is not null then
    select * into v_evento from public.eventos where id = v_item.evento_id;
    if not found or not v_evento.ativo or now() < v_evento.inicio or now() >= v_evento.fim then
      raise exception 'fora_do_evento' using detail = 'Este item só pode ser comprado durante o evento.';
    end if;
    v_desc_item := greatest(v_desc_item, v_evento.desconto_pct);
  end if;

  if v_item.estoque is not null and v_item.estoque < p_quantidade then
    raise exception 'sem_estoque' using detail = case when v_item.estoque = 0
      then 'Este item esgotou.' else format('Só restam %s unidade(s).', v_item.estoque) end;
  end if;

  if v_item.limite_por_jogador is not null then
    select coalesce(sum(quantidade), 0) into v_ja
      from public.compras where jogador_id = v_uid and item_id = p_item_id;
    if v_ja + p_quantidade > v_item.limite_por_jogador then
      raise exception 'limite_atingido'
        using detail = format('Cada ninja pode comprar no máximo %s deste item.', v_item.limite_por_jogador);
    end if;
  end if;

  if nullif(trim(p_cupom), '') is not null then
    select * into v_cupom from public.cupons where codigo = upper(trim(p_cupom)) for update;
    if not found or not v_cupom.ativo
       or (v_cupom.inicio is not null and now() < v_cupom.inicio)
       or (v_cupom.fim is not null and now() >= v_cupom.fim)
       or (v_cupom.usos_max is not null and v_cupom.usos >= v_cupom.usos_max) then
      raise exception 'cupom_invalido' using detail = 'Este cupom não existe ou já expirou.';
    end if;
    if (select count(*) from public.cupom_usos where cupom_id = v_cupom.id and jogador_id = v_uid) >= v_cupom.usos_por_jogador then
      raise exception 'cupom_ja_usado' using detail = 'Você já usou este cupom o máximo de vezes.';
    end if;
    v_desc_cupom := v_cupom.desconto_pct;
  end if;

  v_unit  := greatest(1, round(v_item.preco * (100 - v_desc_item) / 100.0 * (100 - v_desc_cupom) / 100.0));
  v_total := v_unit * p_quantidade;

  if v_perfil.ryo < v_total then
    raise exception 'saldo_insuficiente' using detail = format('Faltam %s Ryō.', v_total - v_perfil.ryo);
  end if;

  perform set_config('sw3.sistema', '1', true);

  update public.profiles set ryo = ryo - v_total where id = v_uid;
  if v_item.estoque is not null then
    update public.itens set estoque = estoque - p_quantidade where id = p_item_id;
  end if;

  insert into public.compras (jogador_id, item_id, quantidade, preco_unit, desconto_item_pct, cupom_id, desconto_cupom_pct, total)
  values (v_uid, p_item_id, p_quantidade, v_item.preco, v_desc_item, v_cupom.id, v_desc_cupom, v_total)
  returning id into v_compra;

  insert into public.inventario (jogador_id, item_id, quantidade)
  values (v_uid, p_item_id, p_quantidade)
  on conflict (jogador_id, item_id)
  do update set quantidade = public.inventario.quantidade + excluded.quantidade, updated_at = now();

  insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, compra_id)
  values (v_uid, -v_total, v_perfil.ryo - v_total, 'compra', left(format('Compra: %s (%sx)', v_item.nome, p_quantidade), 200), v_compra);

  if v_cupom.id is not null then
    update public.cupons set usos = usos + 1 where id = v_cupom.id;
    insert into public.cupom_usos (cupom_id, jogador_id, compra_id) values (v_cupom.id, v_uid, v_compra);
  end if;

  insert into public.player_notes (jogador_id, texto, tipo, compra_id)
  values (v_uid, left(format('Entregar %s (%sx) no RP', v_item.nome, p_quantidade), 300), 'entrega', v_compra);

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, 'compra', 'compras', v_compra::text,
          jsonb_build_object('item', v_item.nome, 'quantidade', p_quantidade, 'total', v_total, 'cupom', v_cupom.codigo));

  return jsonb_build_object('compra_id', v_compra, 'preco_unit', v_unit, 'total', v_total, 'saldo', v_perfil.ryo - v_total);
end $$;

-- ---------------------------------------------------------------------
-- Pré-visualizar cupom (o jogador não pode listar a tabela de cupons)
-- ---------------------------------------------------------------------
create or replace function public.validar_cupom(p_codigo text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v public.cupons%rowtype;
begin
  if auth.uid() is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord para usar cupons.';
  end if;
  select * into v from public.cupons where codigo = upper(trim(coalesce(p_codigo, '')));
  if not found or not v.ativo
     or (v.inicio is not null and now() < v.inicio)
     or (v.fim is not null and now() >= v.fim)
     or (v.usos_max is not null and v.usos >= v.usos_max) then
    raise exception 'cupom_invalido' using detail = 'Este cupom não existe ou já expirou.';
  end if;
  if (select count(*) from public.cupom_usos where cupom_id = v.id and jogador_id = auth.uid()) >= v.usos_por_jogador then
    raise exception 'cupom_ja_usado' using detail = 'Você já usou este cupom o máximo de vezes.';
  end if;
  return jsonb_build_object('codigo', v.codigo, 'desconto_pct', v.desconto_pct, 'fim', v.fim);
end $$;

-- ---------------------------------------------------------------------
-- STAFF: dar/tirar Ryō (exige motivo; vai para extrato e auditoria)
-- Admin não mexe no próprio saldo; só o dono pode.
-- "Desfazer" no front = chamar de novo com o valor oposto.
-- ---------------------------------------------------------------------
create or replace function public.ajustar_ryo(p_jogador uuid, p_valor bigint, p_motivo text)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_antes  bigint;
  v_depois bigint;
  v_motivo text := trim(coalesce(p_motivo, ''));
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode ajustar Ryō.';
  end if;
  if p_jogador = v_uid and not public.is_dono() then
    raise exception 'sem_permissao' using detail = 'Peça a outro membro da staff para ajustar o seu saldo.';
  end if;
  if p_valor is null or p_valor = 0 or abs(p_valor) > 10000000 then
    raise exception 'valor_invalido' using detail = 'Use um valor diferente de zero e até 10.000.000.';
  end if;
  if char_length(v_motivo) < 3 then
    raise exception 'motivo_obrigatorio' using detail = 'Diga o motivo. Ele aparece no histórico da staff.';
  end if;

  select ryo into v_antes from public.profiles where id = p_jogador for update;
  if not found then
    raise exception 'jogador_nao_encontrado' using detail = 'Jogador não encontrado.';
  end if;
  v_depois := v_antes + p_valor;
  if v_depois < 0 then
    raise exception 'saldo_insuficiente' using detail = format('O jogador tem só %s Ryō.', v_antes);
  end if;

  update public.profiles set ryo = v_depois where id = p_jogador;
  insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, autor_id)
  values (p_jogador, p_valor, v_depois, case when p_valor > 0 then 'staff_credito' else 'staff_debito' end::public.transacao_tipo,
          left(v_motivo, 200), v_uid);
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, 'ajuste_ryo', 'profiles', p_jogador::text,
          jsonb_build_object('ryo', v_antes), jsonb_build_object('ryo', v_depois, 'valor', p_valor, 'motivo', v_motivo));
  return v_depois;
end $$;

-- ---------------------------------------------------------------------
-- STAFF: notas por jogador
-- ---------------------------------------------------------------------
create or replace function public.nota_criar(p_jogador uuid, p_texto text, p_tipo text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_id bigint;
  v_txt text := trim(coalesce(p_texto, ''));
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode criar notas.';
  end if;
  if char_length(v_txt) < 3 then
    raise exception 'texto_obrigatorio' using detail = 'Escreva o texto da nota.';
  end if;
  if not exists (select 1 from public.profiles where id = p_jogador) then
    raise exception 'jogador_nao_encontrado' using detail = 'Jogador não encontrado.';
  end if;
  insert into public.player_notes (jogador_id, texto, tipo, autor_id)
  values (p_jogador, left(v_txt, 300), nullif(trim(p_tipo), ''), auth.uid())
  returning id into v_id;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (auth.uid(), 'nota_criada', 'player_notes', v_id::text, jsonb_build_object('jogador', p_jogador, 'texto', v_txt));
  return v_id;
end $$;

create or replace function public.nota_mudar_status(p_nota bigint, p_status public.nota_status)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_antes public.player_notes%rowtype;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode mudar notas.';
  end if;
  select * into v_antes from public.player_notes where id = p_nota for update;
  if not found then
    raise exception 'nota_nao_encontrada' using detail = 'Nota não encontrada.';
  end if;
  if v_antes.status = p_status then
    return;
  end if;
  update public.player_notes
     set status = p_status, status_por = auth.uid(), status_em = now()
   where id = p_nota;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'nota_status', 'player_notes', p_nota::text,
          jsonb_build_object('status', v_antes.status), jsonb_build_object('status', p_status));
end $$;

-- ---------------------------------------------------------------------
-- MURAL
-- ---------------------------------------------------------------------
create or replace function public.mural_publicar(p_tipo public.mural_tipo, p_titulo text, p_texto text)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_staff  boolean := public.is_staff();
  v_status public.mural_status;
  v_id     bigint;
  v_tit    text := trim(coalesce(p_titulo, ''));
  v_txt    text := trim(coalesce(p_texto, ''));
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord para anunciar.';
  end if;
  if p_tipo = 'aviso' and not v_staff then
    raise exception 'sem_permissao' using detail = 'Só a staff pode publicar avisos.';
  end if;
  if char_length(v_tit) < 3 then
    raise exception 'titulo_obrigatorio' using detail = 'Dê um título ao anúncio.';
  end if;
  if char_length(v_txt) < 3 then
    raise exception 'texto_obrigatorio' using detail = 'Escreva os detalhes do anúncio.';
  end if;
  if not v_staff and (select count(*) from public.mural_posts
                       where autor_id = v_uid and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'limite_de_posts' using detail = 'Você publicou muitos anúncios. Tente de novo em uma hora.';
  end if;

  v_status := case
    when v_staff then 'publicado'
    when (select mural_requer_aprovacao from public.loja_config) then 'pendente'
    else 'publicado' end;

  insert into public.mural_posts (autor_id, tipo, titulo, texto, status)
  values (v_uid, p_tipo, left(v_tit, 60), left(v_txt, 400), v_status)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.mural_moderar(p_post bigint, p_status public.mural_status default null, p_fixado boolean default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_antes public.mural_posts%rowtype;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode moderar o mural.';
  end if;
  select * into v_antes from public.mural_posts where id = p_post for update;
  if not found then
    raise exception 'post_nao_encontrado' using detail = 'Anúncio não encontrado.';
  end if;
  update public.mural_posts
     set status = coalesce(p_status, status), fixado = coalesce(p_fixado, fixado), moderado_por = auth.uid()
   where id = p_post;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'mural_moderado', 'mural_posts', p_post::text,
          jsonb_build_object('status', v_antes.status, 'fixado', v_antes.fixado),
          jsonb_build_object('status', coalesce(p_status, v_antes.status), 'fixado', coalesce(p_fixado, v_antes.fixado)));
end $$;

-- ---------------------------------------------------------------------
-- DONO: mudar cargo de alguém
-- ---------------------------------------------------------------------
create or replace function public.definir_cargo(p_jogador uuid, p_cargo public.cargo)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_antes public.cargo;
begin
  if not public.is_dono() then
    raise exception 'sem_permissao' using detail = 'Só o dono pode mudar cargos.';
  end if;
  select cargo into v_antes from public.profiles where id = p_jogador for update;
  if not found then
    raise exception 'jogador_nao_encontrado' using detail = 'Jogador não encontrado.';
  end if;
  if v_antes = 'dono' and p_cargo <> 'dono'
     and (select count(*) from public.profiles where cargo = 'dono') <= 1 then
    raise exception 'ultimo_dono' using detail = 'O servidor precisa de pelo menos um dono.';
  end if;
  update public.profiles set cargo = p_cargo where id = p_jogador;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'cargo', 'profiles', p_jogador::text, jsonb_build_object('cargo', v_antes), jsonb_build_object('cargo', p_cargo));
end $$;

-- ---------------------------------------------------------------------
-- BOT DO DISCORD (só service_role; nunca exposto ao navegador)
-- ---------------------------------------------------------------------
create or replace function public.bot_ajustar_ryo(p_discord_id text, p_valor bigint, p_motivo text)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_id     uuid;
  v_antes  bigint;
  v_depois bigint;
  v_motivo text := trim(coalesce(p_motivo, ''));
begin
  if p_valor is null or p_valor = 0 or abs(p_valor) > 10000000 then
    raise exception 'valor_invalido' using detail = 'Use um valor diferente de zero e até 10.000.000.';
  end if;
  if char_length(v_motivo) < 3 then
    raise exception 'motivo_obrigatorio' using detail = 'Informe o motivo.';
  end if;
  select id, ryo into v_id, v_antes from public.profiles where discord_id = p_discord_id for update;
  if not found then
    raise exception 'jogador_nao_encontrado' using detail = 'Esse usuário do Discord ainda não entrou no site.';
  end if;
  v_depois := v_antes + p_valor;
  if v_depois < 0 then
    raise exception 'saldo_insuficiente' using detail = format('O jogador tem só %s Ryō.', v_antes);
  end if;
  update public.profiles set ryo = v_depois where id = v_id;
  insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo)
  values (v_id, p_valor, v_depois, case when p_valor > 0 then 'bot_credito' else 'bot_debito' end::public.transacao_tipo, left('Bot: ' || v_motivo, 200));
  insert into public.audit_log (acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values ('bot_ajuste_ryo', 'profiles', v_id::text, jsonb_build_object('ryo', v_antes),
          jsonb_build_object('ryo', v_depois, 'valor', p_valor, 'motivo', v_motivo));
  return v_depois;
end $$;

create or replace function public.bot_perfil(p_discord_id text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'nome_ninja', p.nome_ninja, 'ryo', p.ryo, 'rank', p.rank,
    'inventario', coalesce((select jsonb_agg(jsonb_build_object('item', i.nome, 'raridade', i.raridade, 'quantidade', inv.quantidade) order by i.nome)
                            from public.inventario inv join public.itens i on i.id = inv.item_id
                            where inv.jogador_id = p.id), '[]'::jsonb))
  from public.profiles p where p.discord_id = p_discord_id
$$;

-- ---------------------------------------------------------------------
-- Permissões de execução
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.meu_cargo(), public.is_staff(), public.is_dono() to authenticated;
grant execute on function public.comprar_item(bigint, integer, text)                         to authenticated;
grant execute on function public.validar_cupom(text)                                         to authenticated;
grant execute on function public.ajustar_ryo(uuid, bigint, text)                             to authenticated;
grant execute on function public.nota_criar(uuid, text, text)                                to authenticated;
grant execute on function public.nota_mudar_status(bigint, public.nota_status)               to authenticated;
grant execute on function public.mural_publicar(public.mural_tipo, text, text)               to authenticated;
grant execute on function public.mural_moderar(bigint, public.mural_status, boolean)         to authenticated;
grant execute on function public.definir_cargo(uuid, public.cargo)                           to authenticated;
grant execute on function public.is_staff() to anon;  -- usado pelas políticas de leitura pública

grant execute on function public.bot_ajustar_ryo(text, bigint, text) to service_role;
grant execute on function public.bot_perfil(text)                    to service_role;
