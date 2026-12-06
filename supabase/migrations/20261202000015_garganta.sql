-- Garganta — Mercado Negro escondido pela staff.
-- Permite spawnar uma rachadura dimensional em qualquer aba do site,
-- transformar a loja em preto e branco assustador e vender itens exclusivos com textos corrompidos.
begin;

create table if not exists public.garganta_config (
  id                 boolean primary key default true check (id),
  ativa              boolean not null default false,
  aba_alvo           text not null default '/mural'
                       check (aba_alvo in ('/loja', '/missoes', '/golpes', '/eventos', '/mural', '/perfil', '/ajustes')),
  pos_x              integer not null default 90 check (pos_x between 4 and 94),
  pos_y              integer not null default 74 check (pos_y between 14 and 88),
  discrecao          text not null default 'media' check (discrecao in ('sutil', 'media', 'visivel')),
  intensidade        text not null default 'pesadelo' check (intensidade in ('perturbador', 'pesadelo', 'abismo')),
  titulo             text not null default 'A GARGANTA · SW3' check (char_length(trim(titulo)) between 1 and 80),
  subtitulo          text not null default 'algo rasgou o céu de Shinobi World 3. não encare os olhos por tempo demais.'
                       check (char_length(subtitulo) <= 220),
  expira_em          timestamptz,
  spawn_id           uuid not null default gen_random_uuid(),
  atualizado_por     uuid references public.profiles (id) on delete set null,
  updated_at         timestamptz not null default now()
);

insert into public.garganta_config default values
on conflict (id) do nothing;

create table if not exists public.garganta_itens (
  id           bigint generated always as identity primary key,
  nome         text not null check (char_length(trim(nome)) between 1 and 80),
  descricao    text not null default '' check (char_length(descricao) <= 500),
  moeda        text not null default 'sryo' check (moeda in ('sryo', 'stoken')),
  preco        integer not null default 0 check (preco >= 0 and preco <= 100000000),
  estoque      integer check (estoque is null or estoque >= 0),
  raridade     public.raridade not null default 'epico',
  efeito_texto text not null default 'normal' check (efeito_texto in ('normal', 'borrado', 'frenetico')),
  imagem_url   text check (imagem_url is null or char_length(imagem_url) <= 400),
  ativo        boolean not null default true,
  ordem        integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists garganta_itens_ordem_idx on public.garganta_itens (ordem asc, id asc);

-- Sem itens iniciais: a staff cadastra o estoque da Garganta pelo painel.

alter table public.garganta_config enable row level security;
alter table public.garganta_itens enable row level security;

drop policy if exists "garganta_config: leitura publica" on public.garganta_config;
create policy "garganta_config: leitura publica"
  on public.garganta_config
  for select
  to anon, authenticated
  using (true);

drop policy if exists "garganta_itens: leitura" on public.garganta_itens;
create policy "garganta_itens: leitura"
  on public.garganta_itens
  for select
  to anon, authenticated
  using (ativo = true or public.is_staff());

-- Escritas passam exclusivamente pelas RPCs abaixo
revoke insert, update, delete on public.garganta_config, public.garganta_itens from public, anon, authenticated;

-- ---------- RPC: Staff configura ou spawna/fecha a Garganta ----------
create or replace function public.staff_garganta_configurar(
  p_ativa       boolean,
  p_aba_alvo    text,
  p_pos_x       integer,
  p_pos_y       integer,
  p_discrecao   text,
  p_intensidade text,
  p_titulo      text,
  p_subtitulo   text,
  p_expira_em   timestamptz default null,
  p_novo_spawn  boolean default false
)
returns public.garganta_config
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes  public.garganta_config%rowtype;
  v_depois public.garganta_config%rowtype;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Apenas a staff pode configurar a Garganta.';
  end if;

  select * into v_antes from public.garganta_config where id = true for update;

  update public.garganta_config
     set ativa          = coalesce(p_ativa, ativa),
         aba_alvo       = coalesce(p_aba_alvo, aba_alvo),
         pos_x          = greatest(4, least(94, coalesce(p_pos_x, pos_x))),
         pos_y          = greatest(14, least(88, coalesce(p_pos_y, pos_y))),
         discrecao      = coalesce(p_discrecao, discrecao),
         intensidade    = coalesce(p_intensidade, intensidade),
         titulo         = coalesce(nullif(trim(p_titulo), ''), titulo),
         subtitulo      = coalesce(trim(p_subtitulo), subtitulo),
         expira_em      = p_expira_em,
         spawn_id       = case when p_novo_spawn then pg_catalog.gen_random_uuid() else spawn_id end,
         atualizado_por = auth.uid(),
         updated_at     = now()
   where id = true
  returning * into v_depois;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (
    auth.uid(),
    case
      when v_depois.ativa and not v_antes.ativa then 'garganta_aberta'
      when not v_depois.ativa and v_antes.ativa then 'garganta_fechada'
      else 'garganta_configurada'
    end,
    'garganta_config',
    'true',
    jsonb_build_object('ativa', v_antes.ativa, 'aba_alvo', v_antes.aba_alvo, 'pos_x', v_antes.pos_x, 'pos_y', v_antes.pos_y),
    jsonb_build_object('ativa', v_depois.ativa, 'aba_alvo', v_depois.aba_alvo, 'pos_x', v_depois.pos_x, 'pos_y', v_depois.pos_y, 'intensidade', v_depois.intensidade)
  );

  return v_depois;
end;
$$;

-- ---------- RPC: Staff cria ou edita item da Garganta ----------
create or replace function public.staff_garganta_salvar_item(
  p_id           bigint default null,
  p_nome         text default '',
  p_descricao    text default '',
  p_moeda        text default 'sryo',
  p_preco        integer default 0,
  p_estoque      integer default null,
  p_raridade     public.raridade default 'epico',
  p_efeito_texto text default 'normal',
  p_imagem_url   text default null,
  p_ativo        boolean default true,
  p_ordem        integer default 0
)
returns public.garganta_itens
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.garganta_itens%rowtype;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Apenas a staff pode editar a Garganta.';
  end if;

  if trim(coalesce(p_nome, '')) = '' then
    raise exception 'nome_invalido' using detail = 'Informe o nome do item.';
  end if;

  if p_id is null then
    insert into public.garganta_itens (nome, descricao, moeda, preco, estoque, raridade, efeito_texto, imagem_url, ativo, ordem)
    values (
      trim(p_nome),
      coalesce(trim(p_descricao), ''),
      coalesce(p_moeda, 'sryo'),
      greatest(0, coalesce(p_preco, 0)),
      p_estoque,
      coalesce(p_raridade, 'epico'),
      coalesce(p_efeito_texto, 'normal'),
      nullif(trim(coalesce(p_imagem_url, '')), ''),
      coalesce(p_ativo, true),
      coalesce(p_ordem, 0)
    )
    returning * into v_row;

    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
    values (auth.uid(), 'garganta_item_criado', 'garganta_itens', v_row.id::text, to_jsonb(v_row));
  else
    update public.garganta_itens
       set nome         = trim(p_nome),
           descricao    = coalesce(trim(p_descricao), ''),
           moeda        = coalesce(p_moeda, 'sryo'),
           preco        = greatest(0, coalesce(p_preco, 0)),
           estoque      = p_estoque,
           raridade     = coalesce(p_raridade, 'epico'),
           efeito_texto = coalesce(p_efeito_texto, 'normal'),
           imagem_url   = nullif(trim(coalesce(p_imagem_url, '')), ''),
           ativo        = coalesce(p_ativo, true),
           ordem        = coalesce(p_ordem, 0),
           updated_at   = now()
     where id = p_id
    returning * into v_row;

    if not found then
      raise exception 'item_inexistente' using detail = 'Item da Garganta não encontrado.';
    end if;

    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
    values (auth.uid(), 'garganta_item_editado', 'garganta_itens', v_row.id::text, to_jsonb(v_row));
  end if;

  return v_row;
end;
$$;

-- ---------- RPC: Staff exclui item da Garganta ----------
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
    raise exception 'sem_permissao' using detail = 'Apenas a staff pode excluir itens da Garganta.';
  end if;

  delete from public.garganta_itens where id = p_id returning * into v_antes;
  if not found then
    raise exception 'item_inexistente' using detail = 'Item da Garganta não encontrado.';
  end if;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes)
  values (auth.uid(), 'garganta_item_excluido', 'garganta_itens', p_id::text, to_jsonb(v_antes));
end;
$$;

-- ---------- RPC: Jogador compra item no Mercado Negro (Garganta) ----------
create or replace function public.garganta_comprar(
  p_item_id    bigint,
  p_quantidade integer default 1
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
  v_total      integer;
  v_moeda_bot  text;
  v_novo_saldo numeric;
  v_sryo       numeric := 0;
  v_stoken     numeric := 0;
  v_did        text;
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

  -- Ordem de travas: profiles -> garganta_itens
  perform 1 from public.profiles where id = v_jogador for update;
  select * into v_item from public.garganta_itens where id = p_item_id for update;
  if not found or not v_item.ativo then
    raise exception 'item_indisponivel' using detail = 'Este item sumiu nas sombras.';
  end if;

  if v_item.estoque is not null and v_item.estoque < p_quantidade then
    raise exception 'sem_estoque' using detail = 'Não resta mais estoque deste item na Garganta.';
  end if;

  v_total := v_item.preco * p_quantidade;
  v_moeda_bot := case when v_item.moeda = 'stoken' then 's_token' else 'sryo' end;

  if v_total > 0 then
    v_novo_saldo := public.iro_creditar(v_jogador, v_moeda_bot, -v_total);
  end if;

  if v_item.estoque is not null then
    update public.garganta_itens
       set estoque = estoque - p_quantidade,
           updated_at = now()
     where id = v_item.id;
  end if;

  -- Lê saldos finais atualizados
  v_did := public.iro_discord_id(v_jogador);
  select public.iro_valor(sryo), public.iro_valor(s_token)
    into v_sryo, v_stoken
    from public.player_status
   where user_id = v_did;

  if v_total > 0 then
    insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo)
    values (
      v_jogador,
      -v_total,
      greatest(0, coalesce(case when v_item.moeda = 'stoken' then v_stoken else v_sryo end, 0)::bigint),
      'compra',
      left(
        format('[GARGANTA] %sx %s (%s)', p_quantidade, v_item.nome, case when v_item.moeda = 'stoken' then 'S Token' else 'S Ryō' end),
        200
      )
    );
  end if;

  insert into public.player_notes (jogador_id, tipo, texto)
  values (
    v_jogador,
    'garganta',
    left(
      format('[GARGANTA] Entregar no RP: %sx %s (pago: %s %s).', p_quantidade, v_item.nome, v_total, case when v_item.moeda = 'stoken' then 'S Token' else 'S Ryō' end),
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
      'moeda', v_item.moeda
    )
  );

  return jsonb_build_object(
    'item_id', v_item.id,
    'item_nome', v_item.nome,
    'quantidade', p_quantidade,
    'total', v_total,
    'moeda', v_item.moeda,
    'saldo_sryo', coalesce(v_sryo, 0),
    'saldo_stoken', coalesce(v_stoken, 0),
    'estoque_restante', case when v_item.estoque is null then null else v_item.estoque - p_quantidade end
  );
end;
$$;

revoke all on function public.staff_garganta_configurar(boolean, text, integer, integer, text, text, text, text, timestamptz, boolean) from public, anon;
grant execute on function public.staff_garganta_configurar(boolean, text, integer, integer, text, text, text, text, timestamptz, boolean) to authenticated;

revoke all on function public.staff_garganta_salvar_item(bigint, text, text, text, integer, integer, public.raridade, text, text, boolean, integer) from public, anon;
grant execute on function public.staff_garganta_salvar_item(bigint, text, text, text, integer, integer, public.raridade, text, text, boolean, integer) to authenticated;

revoke all on function public.staff_garganta_excluir_item(bigint) from public, anon;
grant execute on function public.staff_garganta_excluir_item(bigint) to authenticated;

revoke all on function public.garganta_comprar(bigint, integer) from public, anon;
grant execute on function public.garganta_comprar(bigint, integer) to authenticated;

-- Habilita Realtime se a publicação existir
do $$
begin
  alter publication supabase_realtime add table public.garganta_config;
  alter publication supabase_realtime add table public.garganta_itens;
exception when others then
  null;
end $$;

commit;
