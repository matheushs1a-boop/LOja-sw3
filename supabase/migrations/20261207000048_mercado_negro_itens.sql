-- 0048 · Mercado Negro (Garganta): itens criados pela staff dentro da própria página.
--
-- O que muda (só acrescenta; nada é apagado):
--   * garganta_itens ganha: preço em S Ryō e/ou S Token, categoria, limite por player,
--     data de validade, "pode ser usado como recompensa" e arquivado.
--   * garganta_compras: registro de cada compra, usado para o limite por player.
--   * staff_garganta_salvar_item_v2: cria/edita só os campos enviados (o painel antigo
--     /admin/garganta continua funcionando e não apaga os campos novos).
--   * staff_garganta_excluir_item passa a ARQUIVAR (some da vitrine, histórico intacto).
--   * garganta_comprar ganha p_moeda (qual das duas moedas o player escolheu), respeita
--     validade, arquivado e limite por player. Chamadas antigas (2 parâmetros) seguem iguais.
--
-- Depende de: 0015 (garganta), 0044 (extrato com moeda).
-- Imagens: usa o bucket item-midia já existente (pasta garganta/), sem mudar o Storage.

begin;

-- ---------- Colunas novas ----------
alter table public.garganta_itens
  add column if not exists preco_sryo        integer,
  add column if not exists preco_stoken      integer,
  add column if not exists categoria         text not null default '',
  add column if not exists limite_por_player integer,
  add column if not exists expira_em         timestamptz,
  add column if not exists recompensa        boolean not null default false,
  add column if not exists arquivado         boolean not null default false;

-- Itens antigos: o preço único vira o preço da moeda que ele já usava.
update public.garganta_itens
   set preco_sryo   = case when moeda = 'sryo'   then preco end,
       preco_stoken = case when moeda = 'stoken' then preco end
 where preco_sryo is null and preco_stoken is null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'garganta_itens_precos_ck') then
    alter table public.garganta_itens add constraint garganta_itens_precos_ck check (
      (preco_sryo is null or preco_sryo between 0 and 100000000)
      and (preco_stoken is null or preco_stoken between 0 and 100000000)
    );
  end if;
  if not exists (select 1 from pg_constraint where conname = 'garganta_itens_categoria_ck') then
    alter table public.garganta_itens add constraint garganta_itens_categoria_ck check (char_length(categoria) <= 40);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'garganta_itens_limite_ck') then
    alter table public.garganta_itens add constraint garganta_itens_limite_ck check (limite_por_player is null or limite_por_player between 1 and 999);
  end if;
end $$;

-- Mantém os dois formatos de preço em sincronia. Assim o código antigo (moeda + preco)
-- continua funcionando enquanto o site novo não entra no ar, e o painel /admin/garganta
-- também: trocar a moeda de um item de preço único troca a moeda; num item com os dois
-- preços, muda só o preço daquela moeda.
create or replace function public.garganta_itens_sincronizar_precos()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.preco_sryo is null and new.preco_stoken is null then
      if new.moeda = 'stoken' then new.preco_stoken := new.preco; else new.preco_sryo := new.preco; end if;
    end if;
  elsif (new.moeda is distinct from old.moeda or new.preco is distinct from old.preco)
        and new.preco_sryo is not distinct from old.preco_sryo
        and new.preco_stoken is not distinct from old.preco_stoken then
    if old.preco_sryo is not null and old.preco_stoken is not null then
      if new.moeda = 'stoken' then new.preco_stoken := new.preco; else new.preco_sryo := new.preco; end if;
    elsif new.moeda = 'stoken' then
      new.preco_stoken := new.preco; new.preco_sryo := null;
    else
      new.preco_sryo := new.preco; new.preco_stoken := null;
    end if;
  end if;
  if new.preco_sryo is null and new.preco_stoken is null then
    raise exception 'preco_invalido' using detail = 'Informe o preço em S Ryō, em S Token ou nos dois.';
  end if;
  new.moeda := case when new.preco_sryo is not null then 'sryo' else 'stoken' end;
  new.preco := coalesce(new.preco_sryo, new.preco_stoken);
  return new;
end;
$$;

drop trigger if exists garganta_itens_sincronizar_precos on public.garganta_itens;
create trigger garganta_itens_sincronizar_precos
  before insert or update on public.garganta_itens
  for each row execute function public.garganta_itens_sincronizar_precos();

-- Player só vê item ativo, não arquivado e dentro da validade. Staff vê tudo.
drop policy if exists "garganta_itens: leitura" on public.garganta_itens;
create policy "garganta_itens: leitura"
  on public.garganta_itens
  for select
  to anon, authenticated
  using (
    (ativo and not arquivado and (expira_em is null or expira_em > now()))
    or (select public.is_staff())
  );

-- ---------- Compras (para o limite por player) ----------
create table if not exists public.garganta_compras (
  id          bigint generated always as identity primary key,
  jogador_id  uuid not null references public.profiles (id) on delete cascade,
  item_id     bigint not null references public.garganta_itens (id) on delete restrict,
  quantidade  integer not null check (quantidade between 1 and 999),
  moeda       text not null check (moeda in ('sryo', 'stoken')),
  total       integer not null default 0 check (total >= 0),
  created_at  timestamptz not null default now()
);

create index if not exists garganta_compras_item_jogador_idx on public.garganta_compras (item_id, jogador_id);
create index if not exists garganta_compras_jogador_idx on public.garganta_compras (jogador_id, created_at desc);

alter table public.garganta_compras enable row level security;

drop policy if exists "garganta_compras: leitura" on public.garganta_compras;
create policy "garganta_compras: leitura"
  on public.garganta_compras
  for select
  to authenticated
  using (jogador_id = (select auth.uid()) or (select public.is_staff()));

revoke insert, update, delete on public.garganta_compras from public, anon, authenticated;

-- ---------- RPC: staff cria/edita item (só os campos enviados) ----------
create or replace function public.staff_garganta_salvar_item_v2(p_dados jsonb)
returns public.garganta_itens
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id      bigint;
  v_antes   public.garganta_itens%rowtype;
  v_row     public.garganta_itens%rowtype;
  v_sryo    integer;
  v_stoken  integer;
  v_img     text;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Apenas a staff pode editar o Mercado Negro.';
  end if;
  if p_dados is null or jsonb_typeof(p_dados) <> 'object' then
    raise exception 'dados_invalidos' using detail = 'Confira os dados do item.';
  end if;

  v_id := nullif(p_dados->>'id', '')::bigint;
  if v_id is not null then
    select * into v_antes from public.garganta_itens where id = v_id for update;
    if not found then
      raise exception 'item_inexistente' using detail = 'Item do Mercado Negro não encontrado.';
    end if;
  end if;

  -- Preços: campos novos têm prioridade; o formato antigo (moeda + preco) só troca a moeda enviada.
  v_sryo := v_antes.preco_sryo;
  v_stoken := v_antes.preco_stoken;
  if p_dados ? 'preco_sryo' or p_dados ? 'preco_stoken' then
    v_sryo := case when p_dados ? 'preco_sryo' then nullif(p_dados->>'preco_sryo', '')::integer else v_sryo end;
    v_stoken := case when p_dados ? 'preco_stoken' then nullif(p_dados->>'preco_stoken', '')::integer else v_stoken end;
  elsif p_dados ? 'preco' then
    -- Formato antigo (painel /admin/garganta): mesma regra do gatilho.
    if v_id is not null and v_sryo is not null and v_stoken is not null then
      if coalesce(p_dados->>'moeda', 'sryo') = 'stoken' then v_stoken := (p_dados->>'preco')::integer;
      else v_sryo := (p_dados->>'preco')::integer; end if;
    elsif coalesce(p_dados->>'moeda', 'sryo') = 'stoken' then
      v_stoken := (p_dados->>'preco')::integer; v_sryo := null;
    else
      v_sryo := (p_dados->>'preco')::integer; v_stoken := null;
    end if;
  end if;
  if v_sryo is null and v_stoken is null then
    raise exception 'preco_invalido' using detail = 'Informe o preço em S Ryō, em S Token ou nos dois.';
  end if;
  if coalesce(v_sryo, 0) < 0 or coalesce(v_stoken, 0) < 0 then
    raise exception 'preco_invalido' using detail = 'Preço não pode ser negativo.';
  end if;

  v_img := case when p_dados ? 'imagem_url' then nullif(btrim(coalesce(p_dados->>'imagem_url', '')), '') else v_antes.imagem_url end;
  if v_img is not null and v_img !~ '^(https://|/[^/])' then
    raise exception 'imagem_invalida' using detail = 'A imagem precisa ser um link https.';
  end if;

  if v_id is null then
    if btrim(coalesce(p_dados->>'nome', '')) = '' then
      raise exception 'nome_invalido' using detail = 'Informe o nome do item.';
    end if;
    insert into public.garganta_itens (
      nome, descricao, moeda, preco, preco_sryo, preco_stoken, estoque, raridade, efeito_texto,
      imagem_url, ativo, ordem, categoria, limite_por_player, expira_em, recompensa, arquivado
    ) values (
      btrim(p_dados->>'nome'),
      coalesce(btrim(p_dados->>'descricao'), ''),
      case when v_sryo is not null then 'sryo' else 'stoken' end,
      coalesce(v_sryo, v_stoken),
      v_sryo,
      v_stoken,
      nullif(p_dados->>'estoque', '')::integer,
      coalesce(nullif(p_dados->>'raridade', '')::public.raridade, 'epico'),
      coalesce(nullif(p_dados->>'efeito_texto', ''), 'normal'),
      v_img,
      coalesce((p_dados->>'ativo')::boolean, true),
      coalesce(nullif(p_dados->>'ordem', '')::integer, 0),
      coalesce(btrim(p_dados->>'categoria'), ''),
      nullif(p_dados->>'limite_por_player', '')::integer,
      nullif(p_dados->>'expira_em', '')::timestamptz,
      coalesce((p_dados->>'recompensa')::boolean, false),
      false
    )
    returning * into v_row;

    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
    values (auth.uid(), 'garganta_item_criado', 'garganta_itens', v_row.id::text, to_jsonb(v_row));
  else
    update public.garganta_itens set
      nome              = case when p_dados ? 'nome' and btrim(coalesce(p_dados->>'nome', '')) <> '' then btrim(p_dados->>'nome') else nome end,
      descricao         = case when p_dados ? 'descricao' then coalesce(btrim(p_dados->>'descricao'), '') else descricao end,
      moeda             = case when v_sryo is not null then 'sryo' else 'stoken' end,
      preco             = coalesce(v_sryo, v_stoken),
      preco_sryo        = v_sryo,
      preco_stoken      = v_stoken,
      estoque           = case when p_dados ? 'estoque' then nullif(p_dados->>'estoque', '')::integer else estoque end,
      raridade          = case when p_dados ? 'raridade' then coalesce(nullif(p_dados->>'raridade', '')::public.raridade, raridade) else raridade end,
      efeito_texto      = case when p_dados ? 'efeito_texto' then coalesce(nullif(p_dados->>'efeito_texto', ''), efeito_texto) else efeito_texto end,
      imagem_url        = v_img,
      ativo             = case when p_dados ? 'ativo' then coalesce((p_dados->>'ativo')::boolean, ativo) else ativo end,
      ordem             = case when p_dados ? 'ordem' then coalesce(nullif(p_dados->>'ordem', '')::integer, ordem) else ordem end,
      categoria         = case when p_dados ? 'categoria' then coalesce(btrim(p_dados->>'categoria'), '') else categoria end,
      limite_por_player = case when p_dados ? 'limite_por_player' then nullif(p_dados->>'limite_por_player', '')::integer else limite_por_player end,
      expira_em         = case when p_dados ? 'expira_em' then nullif(p_dados->>'expira_em', '')::timestamptz else expira_em end,
      recompensa        = case when p_dados ? 'recompensa' then coalesce((p_dados->>'recompensa')::boolean, recompensa) else recompensa end,
      arquivado         = case when p_dados ? 'arquivado' then coalesce((p_dados->>'arquivado')::boolean, arquivado) else arquivado end,
      updated_at        = now()
    where id = v_id
    returning * into v_row;

    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
    values (auth.uid(), 'garganta_item_editado', 'garganta_itens', v_row.id::text, to_jsonb(v_antes), to_jsonb(v_row));
  end if;

  return v_row;
end;
$$;

-- ---------- RPC: "excluir" agora arquiva (nada some de quem já comprou) ----------
create or replace function public.staff_garganta_excluir_item(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes public.garganta_itens%rowtype;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Apenas a staff pode excluir itens do Mercado Negro.';
  end if;

  update public.garganta_itens
     set arquivado = true,
         ativo = false,
         recompensa = false,
         updated_at = now()
   where id = p_id
  returning * into v_antes;
  if not found then
    raise exception 'item_inexistente' using detail = 'Item do Mercado Negro não encontrado.';
  end if;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes)
  values (auth.uid(), 'garganta_item_arquivado', 'garganta_itens', p_id::text, to_jsonb(v_antes));
end;
$$;

-- ---------- RPC: player compra (com escolha de moeda, validade e limite) ----------
drop function if exists public.garganta_comprar(bigint, integer);

create or replace function public.garganta_comprar(
  p_item_id    bigint,
  p_quantidade integer default 1,
  p_moeda      text default null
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
  v_moeda      text;
  v_preco      integer;
  v_total      integer;
  v_moeda_bot  text;
  v_novo_saldo numeric;
  v_sryo       numeric := 0;
  v_stoken     numeric := 0;
  v_did        text;
  v_ja         integer;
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

  -- Ordem de travas: profiles -> garganta_itens (a trava do item também serializa o limite).
  perform 1 from public.profiles where id = v_jogador for update;
  select * into v_item from public.garganta_itens where id = p_item_id for update;
  if not found or not v_item.ativo or v_item.arquivado then
    raise exception 'item_indisponivel' using detail = 'Este item sumiu nas sombras.';
  end if;
  if v_item.expira_em is not null and v_item.expira_em <= now() then
    raise exception 'item_expirado' using detail = 'Este item já apodreceu. A validade acabou.';
  end if;

  if v_item.estoque is not null and v_item.estoque < p_quantidade then
    raise exception 'sem_estoque' using detail = 'Não resta mais estoque deste item na Garganta.';
  end if;

  -- Moeda escolhida (ou a do item, para chamadas antigas sem p_moeda).
  v_moeda := coalesce(nullif(p_moeda, ''), case when coalesce(v_item.preco_sryo, case when v_item.moeda = 'sryo' then v_item.preco end) is not null then 'sryo' else 'stoken' end);
  if v_moeda not in ('sryo', 'stoken') then
    raise exception 'moeda_invalida' using detail = 'Escolha S Ryō ou S Token.';
  end if;
  v_preco := case
    when v_moeda = 'sryo' then coalesce(v_item.preco_sryo, case when v_item.moeda = 'sryo' and v_item.preco_stoken is null then v_item.preco end)
    else coalesce(v_item.preco_stoken, case when v_item.moeda = 'stoken' and v_item.preco_sryo is null then v_item.preco end)
  end;
  if v_preco is null then
    raise exception 'moeda_invalida' using detail = 'Este item não aceita essa moeda.';
  end if;

  if v_item.limite_por_player is not null then
    select coalesce(sum(quantidade), 0) into v_ja
      from public.garganta_compras
     where item_id = v_item.id and jogador_id = v_jogador;
    if v_ja + p_quantidade > v_item.limite_por_player then
      raise exception 'limite_atingido' using detail = format(
        'O abismo só entrega %s deste por alma. Você já levou %s.', v_item.limite_por_player, v_ja);
    end if;
  end if;

  v_total := v_preco * p_quantidade;
  v_moeda_bot := case when v_moeda = 'stoken' then 's_token' else 'sryo' end;

  if v_total > 0 then
    v_novo_saldo := public.iro_creditar(v_jogador, v_moeda_bot, -v_total);
  end if;

  if v_item.estoque is not null then
    update public.garganta_itens
       set estoque = estoque - p_quantidade,
           updated_at = now()
     where id = v_item.id;
  end if;

  insert into public.garganta_compras (jogador_id, item_id, quantidade, moeda, total)
  values (v_jogador, v_item.id, p_quantidade, v_moeda, v_total);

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
      greatest(0, coalesce(case when v_moeda = 'stoken' then v_stoken else v_sryo end, 0)::bigint),
      'compra',
      left(
        format('[GARGANTA] %sx %s (%s)', p_quantidade, v_item.nome, case when v_moeda = 'stoken' then 'S Token' else 'S Ryō' end),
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
      format('[GARGANTA] Entregar no RP: %sx %s (pago: %s %s).', p_quantidade, v_item.nome, v_total, case when v_moeda = 'stoken' then 'S Token' else 'S Ryō' end),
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
      'moeda', v_moeda
    )
  );

  return jsonb_build_object(
    'item_id', v_item.id,
    'item_nome', v_item.nome,
    'quantidade', p_quantidade,
    'total', v_total,
    'moeda', v_moeda,
    'saldo_sryo', coalesce(v_sryo, 0),
    'saldo_stoken', coalesce(v_stoken, 0),
    'estoque_restante', case when v_item.estoque is null then null else v_item.estoque - p_quantidade end
  );
end;
$$;

revoke all on function public.staff_garganta_salvar_item_v2(jsonb) from public, anon;
grant execute on function public.staff_garganta_salvar_item_v2(jsonb) to authenticated;

revoke all on function public.staff_garganta_excluir_item(bigint) from public, anon;
grant execute on function public.staff_garganta_excluir_item(bigint) to authenticated;

revoke all on function public.garganta_comprar(bigint, integer, text) from public, anon;
grant execute on function public.garganta_comprar(bigint, integer, text) to authenticated;

notify pgrst, 'reload schema';

commit;
