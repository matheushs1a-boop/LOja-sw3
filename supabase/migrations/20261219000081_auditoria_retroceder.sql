-- 0081 · Retroceder registros da auditoria e estornar compras (total ou em parte).
--
-- Só admin e dono (is_staff), conferido aqui. Tudo passa por operacao_unica (chave de idempotência).
-- Lista fechada em auditoria_reversivel: o que não está lá não pode ser desfeito.
-- O registro original nunca é alterado: nasce um novo e a ligação fica em audit_reversoes.
-- Precisa da 0080 (o gatilho audit_trigger respeita sw3.retrocedendo).
-- Desfazer: supabase/desfazer/20261219000081_auditoria_retroceder_desfazer.sql

begin;

create table if not exists public.audit_reversoes (
  registro_id bigint primary key references public.audit_log (id) on delete cascade,
  reversao_id bigint not null references public.audit_log (id) on delete cascade,
  ator_id     uuid references public.profiles (id) on delete set null,
  criado_em   timestamptz not null default now()
);
create index if not exists audit_reversoes_reversao_idx on public.audit_reversoes (reversao_id);
create index if not exists audit_reversoes_ator_idx on public.audit_reversoes (ator_id);

create table if not exists public.compras_estornos (
  id            bigint generated always as identity primary key,
  compra_id     bigint references public.compras (id) on delete cascade,
  compra_ryo_id bigint references public.compras_ryo (id) on delete cascade,
  quantidade    integer not null check (quantidade > 0),
  sryo          bigint not null default 0 check (sryo >= 0),
  stoken        bigint not null default 0 check (stoken >= 0),
  ryo           numeric not null default 0 check (ryo >= 0),
  motivo        text not null,
  ator_id       uuid references public.profiles (id) on delete set null,
  criado_em     timestamptz not null default now(),
  check (num_nonnulls(compra_id, compra_ryo_id) = 1)
);
create index if not exists compras_estornos_compra_idx on public.compras_estornos (compra_id);
create index if not exists compras_estornos_compra_ryo_idx on public.compras_estornos (compra_ryo_id);
create index if not exists compras_estornos_ator_idx on public.compras_estornos (ator_id);

alter table public.audit_reversoes enable row level security;
alter table public.compras_estornos enable row level security;
drop policy if exists "reversões: staff lê" on public.audit_reversoes;
create policy "reversões: staff lê" on public.audit_reversoes for select to authenticated using ((select public.is_staff()));
drop policy if exists "estornos: staff lê" on public.compras_estornos;
create policy "estornos: staff lê" on public.compras_estornos for select to authenticated using ((select public.is_staff()));
revoke all on public.audit_reversoes, public.compras_estornos from public, anon, authenticated;
grant select on public.audit_reversoes, public.compras_estornos to authenticated;
grant all on public.audit_reversoes, public.compras_estornos to service_role;

-- ---------------------------------------------------------------- lista fechada
create or replace function public.auditoria_reversivel(p_acao text, p_tabela text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_acao = 'compra' and p_tabela = 'compras' then 'estorno'
    when p_acao = 'compra_ryo' and p_tabela = 'compras_ryo' then 'estorno'
    when p_acao = 'ajuste_ryo' and p_tabela = 'player_status' then 'saldo'
    when p_acao = 'ajuste_ryo_bot' and p_tabela = 'player_vars' then 'saldo'
    when p_acao = 'inventario_ajuste' and p_tabela = 'inventario' then 'inventario'
    when p_acao = 'delete' and p_tabela in ('itens', 'eventos', 'cupons', 'missoes', 'ninja_fichas') then 'exclusao'
    when p_acao = 'update' and p_tabela in ('itens', 'eventos', 'cupons', 'missoes', 'ninja_fichas') then 'edicao'
    when p_acao in ('item_editado', 'item_negociavel') and p_tabela = 'itens' then 'edicao'
    when p_acao = 'ficha_combate_editada' and p_tabela = 'ninja_fichas' then 'edicao'
    when p_acao = 'nome_ninja_editado' and p_tabela = 'profiles' then 'edicao'
    when p_acao in ('ryo_item_editar', 'ryo_item_retirar', 'ryo_item_reativar', 'ryo_item_excluir')
         and p_tabela = 'leth_shop_stock' then 'edicao'
    when p_acao in ('garganta_item_editado', 'garganta_item_arquivado') and p_tabela = 'garganta_itens' then 'edicao'
  end
$$;

-- Campos que podem voltar, por tabela. Contadores (usos, vendidos) e arquivos de imagem ficam de fora.
create or replace function public.auditoria_campos(p_tabela text)
returns text[] language sql immutable set search_path = '' as $$
  select case p_tabela
    when 'itens' then array['nome', 'descricao', 'descricao_longa', 'categoria_id', 'raridade', 'preco', 'desconto_pct',
      'estoque', 'limite_por_jogador', 'evento_id', 'icone', 'imagem_url', 'ativo', 'negociavel']
    when 'eventos' then array['nome', 'descricao', 'inicio', 'fim', 'desconto_pct', 'ativo', 'recompensa', 'requisito',
      'local_rp', 'detalhes', 'kanji', 'thumb', 'thumb_img']
    when 'cupons' then array['codigo', 'desconto_pct', 'inicio', 'fim', 'usos_max', 'usos_por_jogador', 'ativo', 'premios', 'arquivado_em']
    when 'missoes' then array['titulo', 'descricao', 'tipo', 'rank', 'recompensa_ryo', 'recompensa_tipo', 'recompensa_valor',
      'recompensas_extras', 'ativa', 'ordem']
    when 'ninja_fichas' then array['vila', 'kanji_vila', 'cla', 'rank', 'especialidade', 'elementos', 'equipe', 'observacao',
      'taijutsu', 'kenjutsu', 'ninjutsu', 'genjutsu', 'missoes_s', 'missoes_a', 'missoes_b', 'missoes_c', 'missoes_d',
      'hp_max', 'chakra_max', 'escudo_max', 'staff_overrides']
    when 'profiles' then array['nome_ninja']
    when 'leth_shop_stock' then array['nome', 'descricao', 'valor', 'quantidade', 'ativo', 'categoria', 'usos', 'requisitos',
      'disponivel_ate', 'imagem', 'excluido']
    when 'garganta_itens' then array['nome', 'descricao', 'categoria', 'moeda', 'preco', 'preco_sryo', 'preco_stoken', 'estoque',
      'limite_por_player', 'raridade', 'efeito_texto', 'imagem_url', 'ativo', 'ordem', 'expira_em', 'recompensa', 'arquivado']
    else '{}'::text[] end
$$;

-- Campos que só fazem sentido juntos: escolher um leva os outros.
create or replace function public.auditoria_grupo(p_tabela text, p_campo text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_tabela = 'missoes' and p_campo like 'recompensa%' then 'recompensa'
    when p_tabela = 'cupons' and p_campo in ('ativo', 'arquivado_em') then 'situacao'
    when p_tabela = 'eventos' and p_campo in ('inicio', 'fim') then 'periodo'
    when p_tabela = 'eventos' and p_campo in ('thumb', 'thumb_img') then 'capa'
    when p_tabela = 'garganta_itens' and p_campo in ('moeda', 'preco', 'preco_sryo', 'preco_stoken') then 'preco'
    when p_tabela = 'garganta_itens' and p_campo in ('ativo', 'arquivado', 'recompensa') then 'situacao'
    when p_tabela = 'leth_shop_stock' and p_campo in ('ativo', 'excluido') then 'situacao'
    else p_campo end
$$;

-- Estoque volta pela diferença, para não devolver o que já foi vendido. null = não dá (virou/deixou de ser infinito).
-- No bot, 80 a 99 é infinito: um resultado finito nunca cai nessa faixa.
create or replace function public.auditoria_estoque_volta(p_atual integer, p_antes integer, p_depois integer, p_bot boolean)
returns integer language plpgsql immutable set search_path = '' as $$
declare
  v_inf_a boolean := case when p_bot then p_antes between 80 and 99 else p_antes is null end;
  v_inf_d boolean := case when p_bot then p_depois between 80 and 99 else p_depois is null end;
  v_inf_x boolean := case when p_bot then p_atual between 80 and 99 else p_atual is null end;
  v integer;
begin
  if v_inf_d <> v_inf_x then return null; end if;
  if v_inf_a then return coalesce(p_antes, 99); end if;
  if v_inf_d then return p_antes; end if;
  v := greatest(0, p_atual + p_antes - p_depois);
  if p_bot and v between 80 and 99 then v := 79; end if;
  return v;
end $$;

-- Troca códigos por nomes e corta textos enormes. É só para exibir.
create or replace function public.auditoria_legivel(p_chave text, p_valor jsonb, p_limite integer default 160)
returns jsonb language plpgsql stable set search_path = '' as $$
declare v_txt text := p_valor #>> '{}'; v_nome text;
begin
  if p_valor is null or jsonb_typeof(p_valor) = 'null' then return 'null'::jsonb; end if;
  if jsonb_typeof(p_valor) in ('string', 'number') then
    if p_chave in ('categoria_id', 'evento_id', 'missao_id') and v_txt ~ '^[0-9]{1,18}$' then
      v_nome := case p_chave
        when 'categoria_id' then (select nome from public.categorias where id = v_txt::bigint)
        when 'evento_id' then (select nome from public.eventos where id = v_txt::bigint)
        else (select titulo from public.missoes where id = v_txt::bigint) end;
      return to_jsonb(coalesce(v_nome, 'Excluído (nº ' || v_txt || ')'));
    end if;
    if v_txt ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select nome_ninja into v_nome from public.profiles where id = v_txt::uuid;
      return coalesce(to_jsonb(v_nome), p_valor);
    end if;
    if char_length(v_txt) > p_limite then return to_jsonb(left(v_txt, p_limite) || '…'); end if;
  elsif char_length(p_valor::text) > 4000 then
    return to_jsonb('(conteúdo longo)'::text);
  end if;
  return p_valor;
end $$;

-- Unidades que o player ainda tem inteiras. A unidade com usos já gastos não volta (leth_uses_<id>, no bot).
create or replace function public.auditoria_unidades_livres(p_discord text, p_item text)
returns integer language sql stable set search_path = '' as $$
  select coalesce((
    select greatest(0, trunc(public.iro_valor(v.vars ->> ('leth_shop_' || p_item)))::integer
                       - case when public.iro_valor(v.vars ->> ('leth_uses_' || p_item)) > 0 then 1 else 0 end)
      from public.player_vars v where v.user_id = p_discord), 0)
$$;

-- ---------------------------------------------------------------- prévia
-- O que existe hoje, o que volta e por que não pode. A execução usa exatamente este plano, depois das travas.
create or replace function public.auditoria_plano(p_registro bigint)
returns jsonb language plpgsql volatile security definer set search_path = '' set timezone = 'UTC' as $$
declare
  v_l       public.audit_log%rowtype;
  v_tipo    text;
  v_alvo    text;
  v_chave   text;
  v_row     jsonb;
  v_campo   text;
  v_campos  jsonb := '[]';
  v_avisos  text[] := '{}';
  v_nao     text;
  v_atual   jsonb;
  v_volta   jsonb;
  v_conf    text;
  v_opc     boolean;
  v_stock   public.leth_shop_stock%rowtype;
  v_int     integer;
  v_n       integer;
  v_num     numeric;
  v_did     text;
  v_item    text;
  v_jog     uuid;
  v_moeda   text;
  v_c       public.compras%rowtype;
  v_r       public.compras_ryo%rowtype;
  v_ja      record;
  v_max     integer;
  v_quem    text;
  v_em      timestamptz;
begin
  select * into v_l from public.audit_log where id = p_registro;
  if not found then
    raise exception 'registro_nao_encontrado' using detail = 'Registro não encontrado.';
  end if;
  v_tipo := public.auditoria_reversivel(v_l.acao, v_l.alvo_tabela);
  if v_tipo is null then
    return jsonb_build_object('tipo', null, 'pode', false, 'impedimento', 'Este tipo de registro é só para consulta.');
  end if;

  select pf.nome_ninja, r.criado_em into v_quem, v_em
    from public.audit_reversoes r left join public.profiles pf on pf.id = r.ator_id where r.registro_id = v_l.id;
  if found and v_tipo <> 'estorno' then
    v_nao := format('Já retrocedido por %s em %s.', coalesce(v_quem, 'alguém da staff'),
                    to_char(v_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI:SS'));
  elsif exists (select 1 from public.audit_reversoes where reversao_id = v_l.id) then
    v_nao := 'Este registro já é um retrocesso.';
  end if;

  v_chave := case v_l.alvo_tabela when 'ninja_fichas' then 'jogador_id' when 'leth_shop_stock' then 'item_id' else 'id' end;
  v_alvo := coalesce(v_l.alvo_id, v_l.dados_depois ->> v_chave, v_l.dados_antes ->> v_chave);

  -- ---- compras
  if v_tipo = 'estorno' then
    if v_l.alvo_tabela = 'compras' then
      select * into v_c from public.compras where id = v_l.alvo_id::bigint;
      if not found then
        return jsonb_build_object('tipo', v_tipo, 'pode', false, 'impedimento', 'Esta compra não existe mais.');
      end if;
      v_jog := v_c.jogador_id; v_n := v_c.quantidade;
      select leth_item_id into v_item from public.itens where id = v_c.item_id;
      select coalesce(sum(e.quantidade), 0)::integer q, coalesce(sum(e.sryo), 0) sryo, coalesce(sum(e.stoken), 0) stoken, 0::numeric ryo
        into v_ja from public.compras_estornos e where e.compra_id = v_c.id;
      if v_c.estornada then v_ja.q := v_n; end if;
    else
      select * into v_r from public.compras_ryo where id = v_l.alvo_id::bigint;
      if not found then
        return jsonb_build_object('tipo', v_tipo, 'pode', false, 'impedimento', 'Esta compra não existe mais.');
      end if;
      v_jog := v_r.jogador_id; v_n := v_r.quantidade; v_item := v_r.leth_item_id;
      select coalesce(sum(e.quantidade), 0)::integer q, 0::numeric sryo, 0::numeric stoken, coalesce(sum(e.ryo), 0) ryo
        into v_ja from public.compras_estornos e where e.compra_ryo_id = v_r.id;
    end if;
    select discord_id into v_did from public.profiles where id = v_jog;
    v_int := case when v_item is null then 0 else public.auditoria_unidades_livres(v_did, v_item) end;
    v_max := least(v_int, v_n - v_ja.q);
    v_nao := case when v_ja.q >= v_n then 'Esta compra já foi estornada.'
                  when v_int = 0 then 'O player não tem mais nenhuma unidade inteira deste item (usou, trocou ou perdeu).' end;
    if v_nao is null and v_max < v_n - v_ja.q then
      v_avisos := v_avisos || format('O player só tem %s unidade(s) inteira(s). O resto não pode voltar.', v_int);
    end if;
    -- Valor proporcional pelo acumulado: a soma dos estornos nunca passa do que foi pago, e o último fecha a conta.
    return jsonb_build_object('tipo', v_tipo, 'pode', v_nao is null, 'impedimento', v_nao, 'avisos', to_jsonb(v_avisos),
      'comprada', v_n, 'estornada', v_ja.q, 'tem', v_int, 'maximo', greatest(0, v_max),
      'valores', coalesce((
        select jsonb_agg(jsonb_build_object('n', g,
            'sryo', floor(coalesce(v_c.pago_sryo, 0)::numeric * (v_ja.q + g) / v_n) - v_ja.sryo,
            'stoken', floor(coalesce(v_c.pago_stoken, 0)::numeric * (v_ja.q + g) / v_n) - v_ja.stoken,
            'ryo', floor(coalesce(v_r.total, 0) * (v_ja.q + g) / v_n) - v_ja.ryo) order by g)
          from generate_series(1, v_max) g), '[]'::jsonb));
  end if;

  -- ---- saldo
  if v_tipo = 'saldo' then
    v_moeda := case when v_l.alvo_tabela = 'player_vars' then 'ryo' when v_l.dados_depois ? 's_token' then 's_token' else 'sryo' end;
    v_num := coalesce((v_l.dados_depois ->> 'valor')::numeric,
                      (v_l.dados_depois ->> v_moeda)::numeric - (v_l.dados_antes ->> v_moeda)::numeric);
    select discord_id into v_did from public.profiles where id::text = v_alvo;
    if v_did is null or v_num is null then
      v_nao := coalesce(v_nao, 'O player não existe mais ou o valor não foi registrado.');
    else
      v_atual := to_jsonb(case v_moeda
        when 'ryo' then (select public.iro_valor(vars ->> 'ryo') from public.player_vars where user_id = v_did)
        when 's_token' then (select public.iro_valor(s_token) from public.player_status where user_id = v_did)
        else (select public.iro_valor(sryo) from public.player_status where user_id = v_did) end);
      v_atual := coalesce(v_atual, '0');
      v_volta := to_jsonb((v_atual #>> '{}')::numeric - v_num);
      if (v_volta #>> '{}')::numeric < 0 then
        v_nao := coalesce(v_nao, 'O player já gastou parte desse valor: o saldo ficaria negativo.');
      end if;
      v_campos := jsonb_build_array(jsonb_build_object('campo', v_moeda, 'grupo', v_moeda, 'atual', v_atual, 'volta', v_volta, 'conflito', null));
    end if;
    return jsonb_build_object('tipo', v_tipo, 'pode', v_nao is null, 'impedimento', v_nao, 'avisos', '[]'::jsonb,
                              'campos', v_campos, 'valor', v_num, 'moeda', v_moeda);
  end if;

  -- ---- inventário
  if v_tipo = 'inventario' then
    v_item := v_l.dados_depois ->> 'leth_item_id';
    v_n := (v_l.dados_depois ->> 'delta')::integer;
    select discord_id into v_did from public.profiles where id::text = split_part(v_alvo, ':', 1);
    if v_did is null or v_item is null or v_n is null then
      v_nao := coalesce(v_nao, 'O player não existe mais ou a quantidade não foi registrada.');
    else
      select coalesce(trunc(public.iro_valor(vars ->> ('leth_shop_' || v_item)))::integer, 0) into v_int
        from public.player_vars where user_id = v_did;
      v_int := coalesce(v_int, 0);
      if v_n > 0 and public.auditoria_unidades_livres(v_did, v_item) < v_n then
        v_nao := coalesce(v_nao, format('O player só tem %s unidade(s) inteira(s) das %s entregues.',
                                        public.auditoria_unidades_livres(v_did, v_item), v_n));
      end if;
      v_campos := jsonb_build_array(jsonb_build_object('campo', 'quantidade', 'grupo', 'quantidade',
                    'atual', v_int, 'volta', v_int - v_n, 'conflito', null));
      v_avisos := v_avisos || case when v_n > 0 then 'As unidades voltam para o estoque.'
                                   else 'O estoque não muda: a remoção original também não mexeu nele.' end;
    end if;
    return jsonb_build_object('tipo', v_tipo, 'pode', v_nao is null, 'impedimento', v_nao, 'avisos', to_jsonb(v_avisos),
                              'campos', v_campos, 'delta', v_n, 'leth_item_id', v_item);
  end if;

  -- ---- edição e exclusão
  if jsonb_typeof(v_l.dados_antes) is distinct from 'object' then
    return jsonb_build_object('tipo', v_tipo, 'pode', false, 'impedimento', 'Valor anterior não registrado.');
  end if;
  execute format('select to_jsonb(t) from public.%I t where t.%I::text = $1', v_l.alvo_tabela, v_chave) into v_row using v_alvo;
  -- Efeito de missão, combate ou sorteio: desfazer só a ficha deixaria o prêmio pago.
  if v_nao is null and exists (
       select 1 from public.audit_log x
        where x.created_at = v_l.created_at and x.id <> v_l.id and x.ator_id is not distinct from v_l.ator_id
          and x.acao ~ '^(missao_(aprovada|concluida)|combate_|spin_cla$|giro_|cla_escolhido|fanmade_escolhida|recompensa_|lootbox_abert)') then
    v_nao := 'Faz parte de uma missão, combate ou sorteio: só consulta.';
  end if;

  if v_tipo = 'exclusao' then
    if v_row is not null then v_nao := coalesce(v_nao, 'Já existe de novo. Nada para restaurar.'); end if;
    if v_l.alvo_tabela = 'ninja_fichas' and not exists (select 1 from public.profiles where id::text = v_alvo) then
      v_nao := coalesce(v_nao, 'O perfil do player não existe mais.');
    end if;
    foreach v_campo in array public.auditoria_campos(v_l.alvo_tabela) loop
      continue when not v_l.dados_antes ? v_campo or v_l.dados_antes -> v_campo in ('null'::jsonb, '[]'::jsonb, '{}'::jsonb, '""'::jsonb);
      v_volta := v_l.dados_antes -> v_campo;
      if v_l.alvo_tabela = 'itens' and v_campo in ('preco', 'estoque', 'ativo', 'evento_id') then
        select * into v_stock from public.leth_shop_stock where item_id = v_l.dados_antes ->> 'leth_item_id';
        if v_stock.item_id is not null then
          if v_campo = 'preco' and v_stock.valor >= 1 and v_stock.valor <> (v_volta #>> '{}')::numeric then
            v_volta := to_jsonb(round(v_stock.valor)::integer);
            v_avisos := v_avisos || 'O preço mudou no bot depois da exclusão: vale o de agora.'::text;
          elsif v_campo = 'estoque' then
            v_volta := to_jsonb(v_stock.quantidade);
          elsif v_campo = 'ativo' and v_stock.excluido then
            v_volta := 'false';
            v_avisos := v_avisos || 'O item foi excluído no bot: volta fora da venda.'::text;
          end if;
        end if;
        if v_campo = 'evento_id' and not exists (select 1 from public.eventos where id = (v_volta #>> '{}')::bigint) then
          v_volta := 'null';
          v_avisos := v_avisos || 'O evento do item não existe mais: volta sem evento.'::text;
        end if;
      elsif v_l.alvo_tabela = 'cupons' and v_campo = 'ativo' and v_volta = 'true'::jsonb
            and coalesce((v_l.dados_antes ->> 'usos')::integer, 0) > 0 then
        v_volta := 'false';
      end if;
      v_campos := v_campos || jsonb_build_object('campo', v_campo, 'grupo', v_campo, 'atual', null, 'volta', v_volta, 'conflito', null);
    end loop;
    if v_l.alvo_tabela = 'itens' then
      if not exists (select 1 from public.categorias where id = (v_l.dados_antes ->> 'categoria_id')::bigint) then
        v_nao := coalesce(v_nao, 'A categoria do item não existe mais.');
      end if;
      select count(*) into v_n from public.audit_log x
       where x.created_at = v_l.created_at and x.acao = 'delete' and x.alvo_tabela in ('item_notas', 'item_tecnicas')
         and x.dados_antes ->> 'item_id' = v_alvo;
      v_avisos := v_avisos || case when v_n > 0 then format('%s nota(s) e técnica(s) voltam junto.', v_n)
                                   else 'Nenhuma nota ou técnica registrada para voltar.' end;
      v_avisos := v_avisos || 'Não voltam: anúncios do mural e prêmios de lootbox ligados ao item, nem imagens já apagadas.'::text;
    elsif v_l.alvo_tabela = 'eventos' then
      v_avisos := v_avisos || 'Os itens do evento não voltam a ficar ligados a ele. Imagens já apagadas também não voltam.'::text;
    elsif v_l.alvo_tabela = 'cupons' then
      v_avisos := v_avisos || 'A lista de quem já usou o cupom não volta.'::text;
      if coalesce((v_l.dados_antes ->> 'usos')::integer, 0) > 0 then
        v_avisos := v_avisos || 'Como já tinha sido usado, o cupom volta desligado.'::text;
      end if;
    elsif v_l.alvo_tabela = 'missoes' then
      v_avisos := v_avisos || 'O histórico de quem fez a missão não volta.'::text;
    else
      v_avisos := v_avisos || 'O retrato da ficha pode não voltar.'::text;
    end if;
    return jsonb_build_object('tipo', v_tipo, 'pode', v_nao is null, 'impedimento', v_nao, 'avisos', to_jsonb(v_avisos), 'campos', v_campos);
  end if;

  if v_row is null then v_nao := coalesce(v_nao, 'Não existe mais no site.'); end if;
  if jsonb_typeof(v_l.dados_depois) is distinct from 'object' then
    return jsonb_build_object('tipo', v_tipo, 'pode', false, 'impedimento', 'O registro não guardou como ficou.');
  end if;
  if v_l.alvo_tabela = 'itens' then
    select * into v_stock from public.leth_shop_stock where item_id = v_row ->> 'leth_item_id';
  end if;
  foreach v_campo in array public.auditoria_campos(v_l.alvo_tabela) loop
    continue when v_row is null or not (v_l.dados_antes ? v_campo and v_l.dados_depois ? v_campo)
      or v_l.dados_antes -> v_campo is not distinct from v_l.dados_depois -> v_campo;
    v_atual := v_row -> v_campo; v_volta := v_l.dados_antes -> v_campo; v_conf := null; v_opc := false;
    if (v_l.alvo_tabela in ('itens', 'garganta_itens') and v_campo = 'estoque') or (v_l.alvo_tabela = 'leth_shop_stock' and v_campo = 'quantidade') then
      if v_l.alvo_tabela = 'itens' then
        v_atual := to_jsonb(coalesce(v_stock.quantidade, (v_row ->> 'estoque')::integer, 99));
        -- O estoque do site pode ter mudado por venda entre a tela aberta e o salvar: só volta se a staff marcar.
        v_opc := true;
      end if;
      v_int := public.auditoria_estoque_volta((v_atual #>> '{}')::integer,
        case when v_l.alvo_tabela = 'itens' then coalesce((v_volta #>> '{}')::integer, 99) else (v_volta #>> '{}')::integer end,
        case when v_l.alvo_tabela = 'itens' then coalesce((v_l.dados_depois ->> v_campo)::integer, 99) else (v_l.dados_depois ->> v_campo)::integer end,
        v_l.alvo_tabela <> 'garganta_itens');
      if v_int is null then v_conf := 'O estoque passou a ser (ou deixou de ser) infinito depois.';
      elsif v_volta <> 'null'::jsonb then v_volta := to_jsonb(v_int); end if;
    elsif v_atual is distinct from v_l.dados_depois -> v_campo then
      v_conf := 'Mudou de novo depois deste registro.';
    elsif v_l.alvo_tabela = 'itens' and v_stock.item_id is not null and v_campo = 'preco'
          and v_stock.valor <> (v_atual #>> '{}')::numeric then
      v_atual := to_jsonb(v_stock.valor); v_conf := 'O preço mudou no bot depois deste registro.';
    elsif v_l.alvo_tabela = 'itens' and v_campo = 'ativo' and v_volta = 'true'::jsonb and coalesce(v_stock.excluido, false) then
      v_conf := 'O item foi excluído no bot. Religue pelo editor do item.';
    elsif v_campo = 'categoria_id' and not exists (select 1 from public.categorias where id = (v_volta #>> '{}')::bigint) then
      v_conf := 'A categoria antiga não existe mais.';
    elsif v_campo = 'evento_id' and v_volta <> 'null'::jsonb
          and not exists (select 1 from public.eventos where id = (v_volta #>> '{}')::bigint) then
      v_conf := 'O evento antigo não existe mais.';
    end if;
    v_campos := v_campos || jsonb_build_object('campo', v_campo, 'grupo', public.auditoria_grupo(v_l.alvo_tabela, v_campo),
                  'atual', v_atual, 'volta', v_volta, 'conflito', v_conf, 'opcional', v_opc);
  end loop;
  if v_l.alvo_tabela = 'ninja_fichas' and v_l.dados_antes -> 'retrato_path' is distinct from v_l.dados_depois -> 'retrato_path'
     and v_l.dados_antes ? 'retrato_path' then
    v_avisos := v_avisos || 'O retrato antigo não volta.'::text;
  end if;
  if exists (select 1 from jsonb_array_elements(v_campos) c where (c ->> 'opcional')::boolean) then
    v_avisos := v_avisos || 'Estoque: marque só se a mudança foi da staff. Ele volta pela diferença, sem desfazer vendas.'::text;
  end if;
  if v_nao is null and jsonb_array_length(v_campos) = 0 then v_nao := 'Nada neste registro pode voltar.'; end if;
  if v_nao is null and not exists (select 1 from jsonb_array_elements(v_campos) c where c ->> 'conflito' is null) then
    v_nao := 'Tudo mudou de novo depois deste registro. Retroceda primeiro a mudança mais nova.';
  end if;
  return jsonb_build_object('tipo', v_tipo, 'pode', v_nao is null, 'impedimento', v_nao, 'avisos', to_jsonb(v_avisos), 'campos', v_campos);
end $$;

-- Versão para a tela: códigos viram nomes.
create or replace function public.auditoria_previa(p_registro bigint)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só admin e dono podem retroceder.';
  end if;
  v := public.auditoria_plano(p_registro);
  if v ? 'campos' then
    v := jsonb_set(v, '{campos}', coalesce((
      select jsonb_agg(c || jsonb_build_object('atual', public.auditoria_legivel(c ->> 'campo', c -> 'atual', 300),
                                               'volta', public.auditoria_legivel(c ->> 'campo', c -> 'volta', 300)) order by o)
        from jsonb_array_elements(v -> 'campos') with ordinality t(c, o)), '[]'::jsonb));
  end if;
  return v;
end $$;

-- ---------------------------------------------------------------- execução
-- Recria uma linha apagada com o mesmo código, usando só as colunas que existem hoje.
create or replace function public.auditoria_recriar(p_tabela text, p_dados jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_cols text;
begin
  select string_agg(format('%I', a.attname), ', ' order by a.attnum) into v_cols
    from pg_catalog.pg_attribute a
   where a.attrelid = format('public.%I', p_tabela)::regclass and a.attnum > 0 and not a.attisdropped and p_dados ? a.attname;
  execute format('insert into public.%1$I (%2$s) overriding system value select %2$s from jsonb_populate_record(null::public.%1$I, $1)',
                 p_tabela, v_cols) using p_dados;
end $$;

create or replace function public.auditoria_retroceder(p_registro bigint, p_campos text[], p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  v_uid     uuid := auth.uid();
  v_motivo  text := btrim(coalesce(p_motivo, ''));
  v_l       public.audit_log%rowtype;
  v_tipo    text;
  v_chave   text;
  v_alvo    text;
  v_plano   jsonb;
  v_sel     text[];
  v_mudar   jsonb;
  v_antes   jsonb;
  v_dados   jsonb;
  v_nome    text;
  v_item    public.itens%rowtype;
  v_stock   public.leth_shop_stock%rowtype;
  v_did     text;
  v_jog     uuid;
  v_staff   text;
  v_n       integer;
  v_novo    bigint;
  v_rapida  boolean;
  v_x       record;
begin
  if v_uid is null or not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só admin e dono podem retroceder.';
  end if;
  if char_length(v_motivo) < 3 then
    raise exception 'motivo_obrigatorio' using detail = 'Informe o motivo.';
  end if;
  select * into v_l from public.audit_log where id = p_registro for update;
  if not found then
    raise exception 'registro_nao_encontrado' using detail = 'Registro não encontrado.';
  end if;
  v_tipo := public.auditoria_reversivel(v_l.acao, v_l.alvo_tabela);
  if v_tipo is null or v_tipo = 'estorno' then
    raise exception 'acao_nao_permitida' using detail = 'Este tipo de registro não pode ser retrocedido.';
  end if;
  v_chave := case v_l.alvo_tabela when 'ninja_fichas' then 'jogador_id' when 'leth_shop_stock' then 'item_id' else 'id' end;
  v_alvo := coalesce(v_l.alvo_id, v_l.dados_depois ->> v_chave, v_l.dados_antes ->> v_chave);
  select coalesce(discord_id, 'site:' || id::text) into v_staff from public.profiles where id = v_uid;

  -- Travas na mesma ordem das outras funções: perfil → item → jogador do bot → estoque do bot.
  if v_tipo in ('saldo', 'inventario') then
    select id, discord_id into v_jog, v_did from public.profiles where id::text = split_part(v_alvo, ':', 1) for update;
    if v_did is not null then
      perform public.iro_garantir_jogador(v_did);
      perform 1 from public.player_status where user_id = v_did for update;
      perform 1 from public.player_vars where user_id = v_did for update;
    end if;
    if v_tipo = 'inventario' then
      select * into v_stock from public.leth_shop_stock where item_id = v_l.dados_depois ->> 'leth_item_id' for update;
    end if;
  else
    if v_l.alvo_tabela = 'ninja_fichas' then
      perform 1 from public.profiles where id::text = v_alvo for update;
    end if;
    execute format('select 1 from public.%I t where t.%I::text = $1 for update', v_l.alvo_tabela, v_chave) using v_alvo;
    if v_l.alvo_tabela = 'itens' then
      select * into v_stock from public.leth_shop_stock
       where item_id = coalesce((select leth_item_id from public.itens where id::text = v_alvo), v_l.dados_antes ->> 'leth_item_id') for update;
    end if;
  end if;

  v_plano := public.auditoria_plano(p_registro);
  if not (v_plano ->> 'pode')::boolean then
    raise exception 'nao_pode_retroceder' using detail = v_plano ->> 'impedimento';
  end if;

  if v_tipo = 'saldo' then
    -- Reaproveita as funções de ajuste: permissões, teto diário, extrato e auditoria são os mesmos.
    if v_plano ->> 'moeda' = 'ryo' then
      perform public.staff_ajustar_ryo(array[v_jog], -(v_plano ->> 'valor')::bigint,
        left(format('Retrocesso do registro %s: %s', p_registro, v_motivo), 200), gen_random_uuid());
    else
      perform public.ajustar_ryo(v_jog, -(v_plano ->> 'valor')::bigint,
        left(format('Retrocesso do registro %s: %s', p_registro, v_motivo), 200), v_plano ->> 'moeda');
    end if;
    select max(id) into v_novo from public.audit_log
     where ator_id = v_uid and created_at = now() and acao = v_l.acao and alvo_id = v_alvo;

  elsif v_tipo = 'inventario' then
    v_n := (v_plano ->> 'delta')::integer;
    perform public.iro_somar_var(v_did, 'leth_shop_' || (v_plano ->> 'leth_item_id'), -v_n);
    if v_n > 0 and v_stock.item_id is not null then
      update public.leth_shop_stock
         set quantidade = public.auditoria_estoque_volta(quantidade, case when quantidade between 80 and 99 then quantidade else v_n end,
                                                         case when quantidade between 80 and 99 then quantidade else 0 end, true),
             entregues = greatest(0, entregues - v_n)
       where item_id = v_stock.item_id returning quantidade into v_stock.quantidade;
      perform public.iro_somar_var(v_did, 'leth_shop_entregas', -1);
    end if;
    insert into public.leth_shop_log (codigo, tipo, user_id, staff_id, item_id, item_nome, quantidade, estoque_depois, obs)
    values (public.iro_codigo(), case when v_n > 0 then 'remocao' else 'entrega' end, v_did, v_staff, v_plano ->> 'leth_item_id',
            coalesce(v_stock.nome, 'Item ' || (v_plano ->> 'leth_item_id')), abs(v_n), v_stock.quantidade,
            left(format('Site: retrocesso do registro %s: %s', p_registro, v_motivo), 200));
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
    values (v_uid, 'inventario_ajuste', 'inventario', v_alvo,
            jsonb_build_object('quantidade', v_plano #> '{campos,0,atual}'),
            jsonb_build_object('quantidade', v_plano #> '{campos,0,volta}', 'delta', -v_n,
                               'motivo', left(format('Retrocesso do registro %s: %s', p_registro, v_motivo), 200),
                               'leth_item_id', v_plano ->> 'leth_item_id'))
    returning id into v_novo;

  else
    perform set_config('sw3.retrocedendo', '1', true);
    if v_tipo = 'exclusao' then
      select v_l.dados_antes || coalesce(jsonb_object_agg(c ->> 'campo', c -> 'volta'), '{}') into v_dados
        from jsonb_array_elements(v_plano -> 'campos') c;
      if v_l.alvo_tabela = 'ninja_fichas' then v_dados := v_dados || jsonb_build_object('atualizado_por', v_uid, 'retrato_path', null); end if;
      begin
        perform public.auditoria_recriar(v_l.alvo_tabela, v_dados);
      exception
        when unique_violation then
          raise exception 'conflito' using detail = 'Já existe outro registro com o mesmo código ou nome. Mude-o antes de restaurar.';
        when check_violation or not_null_violation or foreign_key_violation then
          raise exception 'conflito' using detail = 'Os dados antigos não cabem mais nas regras de hoje. Crie de novo pelo painel.';
      end;
      v_antes := null;
      v_mudar := (select jsonb_object_agg(c ->> 'campo', c -> 'volta') from jsonb_array_elements(v_plano -> 'campos') c);
      if v_l.alvo_tabela = 'itens' then
        for v_x in select x.alvo_tabela t, x.dados_antes d from public.audit_log x
                    where x.created_at = v_l.created_at and x.acao = 'delete' and x.alvo_tabela in ('item_notas', 'item_tecnicas')
                      and x.dados_antes ->> 'item_id' = v_alvo order by x.id loop
          perform public.auditoria_recriar(v_x.t, v_x.d);
        end loop;
        if v_stock.item_id is not null and not v_stock.excluido and (v_dados ->> 'ativo')::boolean then
          update public.leth_shop_stock set ativo = true, editado = true, atualizado_em = now(), atualizado_por = v_staff
           where item_id = v_stock.item_id;
        end if;
      end if;
    else
      -- null = tudo o que pode voltar, menos os opcionais. Campo de um grupo leva o grupo inteiro.
      select array_agg(c ->> 'campo') into v_sel from jsonb_array_elements(v_plano -> 'campos') c
       where case when p_campos is null then c ->> 'conflito' is null and not (c ->> 'opcional')::boolean
                  else c ->> 'grupo' in (select g ->> 'grupo' from jsonb_array_elements(v_plano -> 'campos') g where g ->> 'campo' = any (p_campos)) end;
      if v_sel is null or exists (select 1 from unnest(p_campos) p where p is null or p <> all (v_sel)) then
        raise exception 'campos_invalidos' using detail = 'Escolha ao menos um campo que mudou neste registro.';
      end if;
      if exists (select 1 from jsonb_array_elements(v_plano -> 'campos') c where c ->> 'campo' = any (v_sel) and c ->> 'conflito' is not null) then
        raise exception 'mudou_depois' using detail = (
          select min(c ->> 'conflito') || ' Nada foi alterado. Abra de novo para ver o valor atual.'
            from jsonb_array_elements(v_plano -> 'campos') c where c ->> 'campo' = any (v_sel) and c ->> 'conflito' is not null);
      end if;
      select jsonb_object_agg(c ->> 'campo', c -> 'volta'), jsonb_object_agg(c ->> 'campo', c -> 'atual') into v_mudar, v_antes
        from jsonb_array_elements(v_plano -> 'campos') c where c ->> 'campo' = any (v_sel);
      begin
        execute format('update public.%1$I t set %2$s from jsonb_populate_record(null::public.%1$I, $1) r where t.%3$I::text = $2',
          v_l.alvo_tabela, (select string_agg(format('%1$I = r.%1$I', k), ', ') from unnest(v_sel) k), v_chave)
          using v_mudar, v_alvo;
      exception
        when unique_violation then
          raise exception 'conflito' using detail = 'O valor antigo já está em uso por outro registro.';
        when check_violation or not_null_violation or foreign_key_violation then
          raise exception 'conflito' using detail = 'O valor antigo não combina com os outros dados de hoje. Edite pelo painel.';
      end;
      if v_l.alvo_tabela = 'leth_shop_stock' then
        if v_mudar ? 'nome' and exists (select 1 from public.leth_shop_stock where not excluido and item_id <> v_alvo
             and public.ryo_sem_acento(nome) = public.ryo_sem_acento(v_mudar ->> 'nome')) then
          raise exception 'conflito' using detail = 'Já existe um item com o nome antigo.';
        end if;
        update public.leth_shop_stock set editado = true, atualizado_em = now(), atualizado_por = v_staff where item_id = v_alvo;
      elsif v_l.alvo_tabela = 'garganta_itens' then
        update public.garganta_itens set updated_at = now() where id::text = v_alvo;
      elsif v_l.alvo_tabela = 'itens' and v_stock.item_id is not null
            and v_mudar ?| array['nome', 'preco', 'estoque', 'ativo'] then
        -- Quem cobra é o estoque do bot. O interruptor da edição rápida vale só para o site.
        v_rapida := v_l.acao = 'item_editado' or exists (select 1 from public.audit_log x
          where x.acao = 'item_editado' and x.alvo_tabela = 'itens' and x.alvo_id = v_alvo and x.created_at = v_l.created_at);
        select * into v_item from public.itens where id::text = v_alvo;
        update public.leth_shop_stock set
          nome = case when v_mudar ? 'nome' then v_item.nome else nome end,
          valor = case when v_mudar ? 'preco' then v_item.preco else valor end,
          quantidade = case when v_mudar ? 'estoque' then coalesce(v_item.estoque, 99) else quantidade end,
          ativo = case when v_mudar ? 'ativo' and not v_rapida then v_item.ativo else ativo end,
          editado = true, atualizado_em = now(), atualizado_por = v_staff
         where item_id = v_stock.item_id;
      end if;
    end if;
    perform set_config('sw3.retrocedendo', '', true);
    v_dados := coalesce(v_l.dados_depois, '{}') || coalesce(v_l.dados_antes, '{}');
    v_nome := coalesce(v_dados ->> 'nome', v_dados ->> 'titulo', v_dados ->> 'codigo');
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
    values (v_uid, case when v_tipo = 'exclusao' then 'registro_restaurado' else 'registro_retrocedido' end, v_l.alvo_tabela, v_alvo,
            v_antes, v_mudar || jsonb_strip_nulls(jsonb_build_object('alvo_nome', v_nome, 'motivo', left(v_motivo, 200), 'registro', p_registro)))
    returning id into v_novo;
  end if;

  insert into public.audit_reversoes (registro_id, reversao_id, ator_id) values (p_registro, v_novo, v_uid);
  -- Algumas edições gravam duas linhas na mesma hora (a do gatilho e a com nome próprio): as duas contam como desfeitas.
  if v_tipo = 'edicao' then
    insert into public.audit_reversoes (registro_id, reversao_id, ator_id)
    select x.id, v_novo, v_uid from public.audit_log x
     where x.created_at = v_l.created_at and x.alvo_tabela = v_l.alvo_tabela and x.id <> v_l.id
       and coalesce(x.alvo_id, x.dados_depois ->> v_chave) = v_alvo
       and public.auditoria_reversivel(x.acao, x.alvo_tabela) = 'edicao' and (x.acao = 'update') <> (v_l.acao = 'update')
    on conflict do nothing;
  end if;
  return jsonb_build_object('registro', v_novo::text, 'tipo', v_tipo, 'tabela', v_l.alvo_tabela, 'avisos', v_plano -> 'avisos');
end $$;

-- Estorno de qualquer compra do site: só o que o player ainda tem, com valor proporcional em cada moeda.
create or replace function public.auditoria_estornar(p_registro bigint, p_quantidade integer, p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := auth.uid();
  v_motivo  text := btrim(coalesce(p_motivo, ''));
  v_l       public.audit_log%rowtype;
  v_c       public.compras%rowtype;
  v_r       public.compras_ryo%rowtype;
  v_stock   public.leth_shop_stock%rowtype;
  v_plano   jsonb;
  v_valor   jsonb;
  v_ryo     boolean;
  v_id      bigint;
  v_jog     uuid;
  v_did     text;
  v_staff   text;
  v_cod     text;
  v_nome    text;
  v_recibo  text;
  v_qtd     integer;
  v_tot     integer;
  v_ja      integer;
  v_est     integer;
  v_sryo    numeric := 0;
  v_stk     numeric := 0;
  v_vryo    numeric := 0;
  v_s1      numeric;
  v_s2      numeric;
  v_s3      numeric;
  v_novo    bigint;
  v_fecha   boolean;
  v_txt     text;
begin
  if v_uid is null or not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só admin e dono podem estornar compras.';
  end if;
  if char_length(v_motivo) < 3 then
    raise exception 'motivo_obrigatorio' using detail = 'Informe o motivo do estorno.';
  end if;
  select * into v_l from public.audit_log where id = p_registro for update;
  if not found or public.auditoria_reversivel(v_l.acao, v_l.alvo_tabela) is distinct from 'estorno' then
    raise exception 'acao_nao_permitida' using detail = 'Este registro não é uma compra que possa ser estornada.';
  end if;
  v_ryo := v_l.alvo_tabela = 'compras_ryo';
  v_id := v_l.alvo_id::bigint;

  if v_ryo then
    select * into v_r from public.compras_ryo where id = v_id for update;
    v_jog := v_r.jogador_id; v_cod := v_r.leth_item_id; v_nome := v_r.item_nome; v_tot := v_r.quantidade; v_recibo := v_r.leth_codigo;
  else
    select * into v_c from public.compras where id = v_id for update;
    v_jog := v_c.jogador_id; v_tot := v_c.quantidade; v_recibo := v_c.leth_codigo;
  end if;
  if v_jog is null then
    raise exception 'compra_nao_encontrada' using detail = 'Esta compra não existe mais.';
  end if;
  perform 1 from public.profiles where id = v_jog for update;
  if not v_ryo then
    select leth_item_id, nome into v_cod, v_nome from public.itens where id = v_c.item_id for update;
  end if;
  v_did := public.iro_discord_id(v_jog);
  select discord_id into v_staff from public.profiles where id = v_uid;
  perform public.iro_garantir_jogador(v_did);
  perform 1 from public.player_status where user_id = v_did for update;
  perform 1 from public.player_vars where user_id = v_did for update;
  select * into v_stock from public.leth_shop_stock where item_id = v_cod for update;

  v_plano := public.auditoria_plano(p_registro);
  if not (v_plano ->> 'pode')::boolean then
    raise exception 'nao_pode_estornar' using detail = v_plano ->> 'impedimento';
  end if;
  v_qtd := coalesce(p_quantidade, (v_plano ->> 'maximo')::integer);
  if v_qtd < 1 or v_qtd > (v_plano ->> 'maximo')::integer then
    raise exception 'quantidade_invalida' using detail = format('Dá para estornar de 1 a %s unidade(s).', v_plano ->> 'maximo');
  end if;
  v_ja := (v_plano ->> 'estornada')::integer;
  v_valor := v_plano -> 'valores' -> (v_qtd - 1);
  v_sryo := (v_valor ->> 'sryo')::numeric; v_stk := (v_valor ->> 'stoken')::numeric; v_vryo := (v_valor ->> 'ryo')::numeric;
  v_fecha := v_ja + v_qtd = v_tot;

  perform set_config('sw3.sistema', '1', true);
  perform public.iro_somar_var(v_did, 'leth_shop_' || v_cod, -v_qtd);
  if v_stock.item_id is not null then
    -- 80 a 99 é infinito no bot: não soma nem entra na faixa por causa do estorno.
    v_est := case when v_stock.quantidade between 80 and 99 then v_stock.quantidade
                  when v_stock.quantidade < 80 then least(v_stock.quantidade + v_qtd, 79)
                  else v_stock.quantidade + v_qtd end;
    update public.leth_shop_stock set quantidade = v_est, vendidos = greatest(0, vendidos - v_qtd) where item_id = v_stock.item_id;
  end if;
  if v_fecha then perform public.iro_somar_var(v_did, 'leth_shop_compras', -1); end if;

  v_txt := left(format('Estorno: %s (%sx) — %s', v_nome, v_qtd, v_motivo), 200);
  if v_ryo then
    v_s3 := public.iro_somar_var(v_did, 'ryo', v_vryo);
    perform public.iro_somar_var(v_did, 'leth_shop_gasto_ryo', -v_vryo);
    if v_vryo > 0 then
      -- Extrato do player. Sem autor aqui para não gastar o teto diário de ajustes; quem fez está na auditoria.
      insert into public.ryo_ajustes (lote, jogador_id, autor_id, valor, saldo_antes, saldo_depois, motivo)
      values (gen_random_uuid(), v_jog, null, v_vryo, v_s3 - v_vryo, v_s3, v_txt);
    end if;
  else
    v_s1 := public.iro_creditar(v_jog, 'sryo', v_sryo);
    v_s2 := public.iro_creditar(v_jog, 's_token', v_stk);
    perform public.iro_somar_var(v_did, 'leth_shop_gasto_sryo', -v_sryo);
    perform public.iro_somar_var(v_did, 'leth_shop_gasto_stoken', -v_stk);
    insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, compra_id, autor_id, moeda)
    select v_jog, x.v, greatest(0, trunc(x.s))::bigint, 'estorno', v_txt, v_id, v_uid, x.m
      from (values (v_sryo::bigint, v_s1, 'sryo'), (v_stk::bigint, v_s2, 's_token')) x(v, s, m) where x.v > 0;
    if v_fecha then
      update public.compras set estornada = true, estornada_em = now(), estornada_por = v_uid where id = v_id;
    end if;
  end if;

  insert into public.leth_shop_log (codigo, tipo, user_id, staff_id, item_id, item_nome, quantidade, estoque_antes, estoque_depois, obs)
  values (public.iro_codigo(), 'remocao', v_did, v_staff, v_cod, coalesce(v_stock.nome, v_nome), v_qtd, v_stock.quantidade, v_est,
          left(format('Estorno pelo site da compra %s (devolvido: %s): %s', coalesce(v_recibo, '#' || v_id),
               case when v_ryo then format('%s Ryō', public.iro_texto(v_vryo)) else format('%s S Ryō e %s S Token', v_sryo, v_stk) end, v_motivo), 300));
  insert into public.compras_estornos (compra_id, compra_ryo_id, quantidade, sryo, stoken, ryo, motivo, ator_id)
  values (case when not v_ryo then v_id end, case when v_ryo then v_id end, v_qtd, v_sryo, v_stk, v_vryo, left(v_motivo, 200), v_uid);

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, case when v_ryo then 'compra_ryo_estornada' else 'compra_estornada' end, v_l.alvo_tabela, v_l.alvo_id,
          jsonb_build_object('estornadas', v_ja),
          jsonb_strip_nulls(jsonb_build_object('estornadas', v_ja + v_qtd, 'item', v_nome, 'quantidade', v_qtd, 'comprada', v_tot, 'jogador_id', v_jog,
            'devolvido_sryo', case when not v_ryo then v_sryo end, 'devolvido_stoken', case when not v_ryo then v_stk end,
            'devolvido_ryo', case when v_ryo then v_vryo end, 'codigo', v_recibo,
            'motivo', left(v_motivo, 200), 'registro', p_registro)))
  returning id into v_novo;
  insert into public.audit_reversoes (registro_id, reversao_id, ator_id) values (p_registro, v_novo, v_uid)
  on conflict (registro_id) do update set reversao_id = excluded.reversao_id, ator_id = excluded.ator_id, criado_em = now();
  return jsonb_build_object('registro', v_novo::text, 'quantidade', v_qtd, 'sryo', v_sryo, 'stoken', v_stk, 'ryo', v_vryo, 'total', v_fecha,
                            'saldo', v_s1);
end $$;

-- A função antiga devolvia o valor inteiro mesmo com o item já usado. Mesma assinatura, regra nova.
create or replace function public.compra_estornar(p_compra bigint, p_motivo text)
returns bigint language plpgsql security definer set search_path = 'public' as $$
declare v_reg bigint; v_res jsonb;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode estornar compras.';
  end if;
  select id into v_reg from public.audit_log
   where alvo_tabela = 'compras' and alvo_id = p_compra::text and acao = 'compra' order by id limit 1;
  if not found then
    raise exception 'compra_nao_encontrada' using detail = 'Compra não encontrada.';
  end if;
  v_res := public.auditoria_estornar(v_reg, null, p_motivo);
  return trunc((v_res ->> 'saldo')::numeric)::bigint;
end $$;

-- Igual à 0078, com as duas operações novas no fim do case.
CREATE OR REPLACE FUNCTION public.operacao_unica(p_chave uuid, p_operacao text, p_args jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_op  public.operacoes_unicas%rowtype;
  v_res jsonb;
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord para continuar.';
  end if;
  if p_chave is null or p_args is null then
    raise exception 'chave_invalida' using detail = 'Operação inválida. Recarregue a página.';
  end if;

  insert into public.operacoes_unicas (ator_id, chave, operacao, args)
  values (v_uid, p_chave, p_operacao, p_args) on conflict do nothing;
  if not found then
    select * into v_op from public.operacoes_unicas where ator_id = v_uid and chave = p_chave;
    if v_op.operacao <> p_operacao or v_op.args <> p_args then
      raise exception 'chave_reutilizada' using detail = 'Os dados mudaram. Recarregue a página e tente de novo.';
    end if;
    return case when jsonb_typeof(v_op.resultado) = 'object'
      then v_op.resultado || '{"idempotente": true}'::jsonb else v_op.resultado end;
  end if;

  v_res := case p_operacao
    when 'ajustar_ryo' then to_jsonb(public.ajustar_ryo(
      p_jogador => (p_args ->> 'p_jogador')::uuid, p_valor => (p_args ->> 'p_valor')::bigint,
      p_motivo => p_args ->> 'p_motivo', p_moeda => coalesce(p_args ->> 'p_moeda', 'sryo')))
    when 'staff_ajustar_xp' then public.staff_ajustar_xp(
      p_jogador => (p_args ->> 'p_jogador')::uuid, p_modo => p_args ->> 'p_modo',
      p_valor => (p_args ->> 'p_valor')::bigint, p_motivo => p_args ->> 'p_motivo')
    when 'inventario_ajustar' then to_jsonb(public.inventario_ajustar(
      p_jogador => (p_args ->> 'p_jogador')::uuid, p_item => (p_args ->> 'p_item')::bigint,
      p_delta => (p_args ->> 'p_delta')::integer, p_motivo => p_args ->> 'p_motivo'))
    when 'garganta_comprar' then public.garganta_comprar(
      p_item_id => (p_args ->> 'p_item_id')::bigint, p_quantidade => (p_args ->> 'p_quantidade')::integer,
      p_moeda => p_args ->> 'p_moeda')
    when 'auditoria_retroceder' then public.auditoria_retroceder(
      p_registro => (p_args ->> 'p_registro')::bigint,
      p_campos => case when jsonb_typeof(p_args -> 'p_campos') = 'array'
                       then array(select jsonb_array_elements_text(p_args -> 'p_campos')) end,
      p_motivo => p_args ->> 'p_motivo')
    when 'auditoria_estornar' then public.auditoria_estornar(
      p_registro => (p_args ->> 'p_registro')::bigint, p_quantidade => (p_args ->> 'p_quantidade')::integer,
      p_motivo => p_args ->> 'p_motivo')
  end;
  if v_res is null then
    raise exception 'operacao_invalida' using detail = 'Operação inválida.';
  end if;

  update public.operacoes_unicas set resultado = v_res where ator_id = v_uid and chave = p_chave;
  delete from public.operacoes_unicas where ator_id = v_uid and criado_em < now() - interval '30 days';
  return v_res;
end $function$;

-- Retroceder e estornar só pela chave única. O navegador chama a prévia e operacao_unica.
revoke all on function public.auditoria_plano(bigint), public.auditoria_recriar(text, jsonb),
  public.auditoria_retroceder(bigint, text[], text), public.auditoria_estornar(bigint, integer, text),
  public.auditoria_unidades_livres(text, text), public.auditoria_estoque_volta(integer, integer, integer, boolean),
  public.auditoria_grupo(text, text) from public, anon, authenticated;
revoke all on function public.auditoria_previa(bigint), public.auditoria_reversivel(text, text), public.auditoria_campos(text),
  public.auditoria_legivel(text, jsonb, integer), public.compra_estornar(bigint, text) from public, anon;
grant execute on function public.auditoria_previa(bigint), public.auditoria_reversivel(text, text), public.auditoria_campos(text),
  public.auditoria_legivel(text, jsonb, integer), public.compra_estornar(bigint, text) to authenticated;

notify pgrst, 'reload schema';
commit;
