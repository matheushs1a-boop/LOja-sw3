-- =====================================================================
-- Loja SW3 (Shinobi World 3) — 0001: schema
-- Autor: Claude (coordenação). NÃO altere sem aprovação do Claude/Matheus.
-- =====================================================================

-- ---------- Tipos ----------
create type public.raridade as enum ('comum', 'raro', 'epico', 'lendario');
create type public.cargo as enum ('jogador', 'admin', 'dono');
create type public.nota_status as enum ('pendente', 'feito', 'gerado');
create type public.mural_tipo as enum ('aviso', 'venda', 'troca', 'procura');
create type public.mural_status as enum ('publicado', 'pendente', 'removido');
create type public.transacao_tipo as enum ('compra', 'staff_credito', 'staff_debito', 'bot_credito', 'bot_debito');

-- ---------- updated_at automático ----------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------- Perfis (1:1 com auth.users, login via Discord) ----------
create table public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  discord_id       text unique,
  discord_username text,
  nome_ninja       text not null default 'Ninja sem nome' check (char_length(nome_ninja) between 2 and 40),
  avatar_url       text,
  vila             text check (char_length(vila) <= 40),
  cla              text check (char_length(cla) <= 40),
  rank             text not null default 'Genin' check (char_length(rank) <= 20),
  ryo              bigint not null default 0 check (ryo >= 0),
  cargo            public.cargo not null default 'jogador',
  tema_modo        text not null default 'escuro' check (tema_modo in ('escuro', 'claro', 'sistema')),
  tema_cor         text not null default 'vermelho' check (tema_cor in ('vermelho', 'verde', 'azul', 'roxo', 'laranja', 'rosa')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create trigger profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------- Catálogo ----------
create table public.categorias (
  id     smallint generated always as identity primary key,
  nome   text not null unique check (char_length(nome) between 2 and 30),
  slug   text not null unique check (slug ~ '^[a-z0-9-]+$'),
  kanji  text check (char_length(kanji) <= 2),
  icone  text,
  ordem  smallint not null default 0
);

create table public.eventos (
  id            bigint generated always as identity primary key,
  nome          text not null check (char_length(nome) between 3 and 60),
  descricao     text check (char_length(descricao) <= 400),
  inicio        timestamptz not null,
  fim           timestamptz not null,
  desconto_pct  smallint not null default 0 check (desconto_pct between 0 and 90),
  ativo         boolean not null default true,
  created_at    timestamptz not null default now(),
  check (fim > inicio)
);

create table public.itens (
  id                 bigint generated always as identity primary key,
  nome               text not null check (char_length(nome) between 2 and 60),
  slug               text not null unique check (slug ~ '^[a-z0-9-]+$'),
  descricao          text check (char_length(descricao) <= 600),
  categoria_id       smallint not null references public.categorias (id),
  raridade           public.raridade not null default 'comum',
  preco              integer not null check (preco > 0),
  desconto_pct       smallint not null default 0 check (desconto_pct between 0 and 90),
  estoque            integer check (estoque >= 0),          -- null = ilimitado
  limite_por_jogador integer check (limite_por_jogador > 0), -- null = sem limite
  evento_id          bigint references public.eventos (id) on delete set null, -- item exclusivo de evento
  icone              text,
  imagem_url         text,
  ativo              boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index itens_categoria_idx on public.itens (categoria_id) where ativo;
create index itens_evento_idx on public.itens (evento_id);
create trigger itens_updated before update on public.itens
  for each row execute function public.set_updated_at();

create table public.cupons (
  id                bigint generated always as identity primary key,
  codigo            text not null unique check (codigo = upper(codigo) and codigo ~ '^[A-Z0-9_-]{3,24}$'),
  desconto_pct      smallint not null check (desconto_pct between 1 and 90),
  inicio            timestamptz,
  fim               timestamptz,
  usos_max          integer check (usos_max > 0),      -- null = ilimitado
  usos              integer not null default 0 check (usos >= 0),
  usos_por_jogador  integer not null default 1 check (usos_por_jogador > 0),
  ativo             boolean not null default true,
  created_at        timestamptz not null default now()
);

-- ---------- Compras, inventário e dinheiro ----------
create table public.compras (
  id                  bigint generated always as identity primary key,
  jogador_id          uuid not null references public.profiles (id) on delete cascade,
  item_id             bigint not null references public.itens (id),
  quantidade          integer not null check (quantidade between 1 and 99),
  preco_unit          integer not null check (preco_unit > 0),   -- preço de tabela no momento
  desconto_item_pct   smallint not null default 0,
  cupom_id            bigint references public.cupons (id),
  desconto_cupom_pct  smallint not null default 0,
  total               bigint not null check (total >= 0),
  created_at          timestamptz not null default now()
);
create index compras_jogador_idx on public.compras (jogador_id, created_at desc);
create index compras_item_jogador_idx on public.compras (item_id, jogador_id);

create table public.cupom_usos (
  id          bigint generated always as identity primary key,
  cupom_id    bigint not null references public.cupons (id) on delete cascade,
  jogador_id  uuid not null references public.profiles (id) on delete cascade,
  compra_id   bigint not null references public.compras (id) on delete cascade,
  created_at  timestamptz not null default now()
);
create index cupom_usos_idx on public.cupom_usos (cupom_id, jogador_id);

create table public.inventario (
  jogador_id  uuid not null references public.profiles (id) on delete cascade,
  item_id     bigint not null references public.itens (id),
  quantidade  integer not null check (quantidade > 0),
  updated_at  timestamptz not null default now(),
  primary key (jogador_id, item_id)
);

-- Extrato: TODA mudança de Ryō passa por aqui.
create table public.ryo_transacoes (
  id          bigint generated always as identity primary key,
  jogador_id  uuid not null references public.profiles (id) on delete cascade,
  valor       bigint not null check (valor <> 0),   -- positivo = entrada, negativo = saída
  saldo_apos  bigint not null check (saldo_apos >= 0),
  tipo        public.transacao_tipo not null,
  motivo      text not null check (char_length(motivo) between 3 and 200),
  compra_id   bigint references public.compras (id) on delete set null,
  autor_id    uuid references public.profiles (id) on delete set null,  -- staff que fez (null = sistema/bot)
  created_at  timestamptz not null default now()
);
create index ryo_transacoes_jogador_idx on public.ryo_transacoes (jogador_id, created_at desc);

-- ---------- Staff: notas por jogador ----------
create table public.player_notes (
  id          bigint generated always as identity primary key,
  jogador_id  uuid not null references public.profiles (id) on delete cascade,
  texto       text not null check (char_length(texto) between 3 and 300),
  tipo        text check (char_length(tipo) <= 30),   -- ex.: 'entrega', 'ficha', 'recompensa' (definição pendente)
  status      public.nota_status not null default 'pendente',
  autor_id    uuid references public.profiles (id) on delete set null,   -- null = criada pelo sistema
  status_por  uuid references public.profiles (id) on delete set null,
  status_em   timestamptz,
  compra_id   bigint references public.compras (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index player_notes_jogador_idx on public.player_notes (jogador_id, created_at desc);
create index player_notes_pendentes_idx on public.player_notes (status) where status = 'pendente';

-- ---------- Mural ----------
create table public.mural_posts (
  id            bigint generated always as identity primary key,
  autor_id      uuid not null references public.profiles (id) on delete cascade,
  tipo          public.mural_tipo not null,
  titulo        text not null check (char_length(titulo) between 3 and 60),
  texto         text not null check (char_length(texto) between 3 and 400),
  status        public.mural_status not null default 'publicado',
  fixado        boolean not null default false,
  moderado_por  uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index mural_feed_idx on public.mural_posts (status, fixado desc, created_at desc);

-- ---------- Configuração da loja (linha única) ----------
create table public.loja_config (
  id                      boolean primary key default true check (id),
  mural_requer_aprovacao  boolean not null default false,  -- pendência: decidir com o Matheus
  updated_at              timestamptz not null default now()
);
insert into public.loja_config default values;

-- ---------- Auditoria ----------
create table public.audit_log (
  id            bigint generated always as identity primary key,
  ator_id       uuid references public.profiles (id) on delete set null,  -- null = sistema/bot
  acao          text not null,
  alvo_tabela   text,
  alvo_id       text,
  dados_antes   jsonb,
  dados_depois  jsonb,
  created_at    timestamptz not null default now()
);
create index audit_log_created_idx on public.audit_log (created_at desc);

-- ---------- Visão pública de perfis (sem saldo nem cargo) ----------
-- Usada para mostrar autor no mural, nome em listas etc.
create view public.perfis_publicos as
  select id, nome_ninja, discord_username, avatar_url, vila, cla, rank
  from public.profiles;
