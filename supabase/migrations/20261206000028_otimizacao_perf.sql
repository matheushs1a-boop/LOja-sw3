-- =====================================================================
-- Loja SW3 — 0028: Otimização de desempenho (Banco, RPCs, Índices e RLS)
--   * RPC `public.mural_feed()` (reúne leitura do mural + autor em 1 ida)
--   * Índices para filtros e ordenações frequentes (sem alterar comportamento)
--   * Remoção de índices redundantes/sem uso (menor custo em escritas)
--   * Políticas RLS restantes com `(select auth.uid())` / `(select public.is_staff())`
-- =====================================================================

begin;

-- ---------- 1. Leitura única do mural (elimina 2 round-trips por página) ----------

create or replace function public.mural_feed()
returns table (
  id bigint,
  autor_id uuid,
  tipo public.mural_tipo,
  titulo text,
  texto text,
  fixado boolean,
  created_at timestamptz,
  autor text
)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.autor_id, m.tipo, m.titulo, m.texto, m.fixado, m.created_at,
         case
           when nullif(p.discord_username, '') is not null then '@' || p.discord_username
           when (select auth.uid()) is not null then p.nome_ninja
           else null
         end
  from (
    select m.id, m.autor_id, m.tipo, m.titulo, m.texto, m.fixado, m.created_at
    from public.mural_posts m
    where m.status = 'publicado'
    order by m.fixado desc, m.created_at desc
    limit 40
  ) m
  join public.profiles p on p.id = m.autor_id
  order by m.fixado desc, m.created_at desc;
$$;

revoke execute on function public.mural_feed() from public, anon, authenticated;
grant execute on function public.mural_feed() to anon, authenticated;

-- ---------- 2. Índices de alto impacto em consultas reais ----------

-- Contagem de vendas do dia no bootstrap da staff (`compras.created_at >= inicioHoje`)
create index if not exists compras_created_at_idx
  on public.compras (created_at desc);

-- Últimas notas da staff ordenadas por data (`player_notes order by created_at desc`)
create index if not exists player_notes_created_at_idx
  on public.player_notes (created_at desc);

-- Extrato visível do jogador (casa com a política restritiva `ocultada_em is null` da 0026)
create index if not exists ryo_transacoes_visiveis_jogador_idx
  on public.ryo_transacoes (jogador_id, created_at desc)
  where ocultada_em is null;

-- Kekkei Genkai despertadas no Cartão do Player (`giros_jogador`)
create index if not exists giros_jogador_tipo_idx
  on public.giros_jogador (jogador_id, tipo, criado_em desc);

-- Busca case-insensitive por equipe e por @usuário do Discord
create index if not exists ninja_fichas_equipe_lower_idx
  on public.ninja_fichas (lower(equipe))
  where equipe is not null;

create index if not exists profiles_discord_username_lower_idx
  on public.profiles (lower(discord_username))
  where discord_username is not null;

-- Itens ativos da Garganta e eventos ordenados por início
create index if not exists garganta_itens_ativos_ordem_idx
  on public.garganta_itens (ordem asc, id asc)
  where ativo;

create index if not exists eventos_inicio_idx
  on public.eventos (inicio asc);

-- Participantes de combate ordenados por inscrição e consulta por jogador no Cartão
create index if not exists combate_participantes_inscrito_idx
  on public.combate_participantes (combate_id, inscrito_em asc);

create index if not exists combate_participantes_jogador_combate_idx
  on public.combate_participantes (jogador_id, combate_id desc);

-- Catálogo de missões e cupons da staff
create index if not exists missoes_tipo_ordem_idx
  on public.missoes (tipo, ordem, id);

create index if not exists cupons_ativo_created_idx
  on public.cupons (ativo desc, created_at desc);

-- ---------- 3. Remoção de índices redundantes / sem uso ----------

-- Redundante com a constraint UNIQUE `profiles_discord_id_key` (0001_schema.sql)
drop index if exists public.profiles_discord_id_idx;

-- Nunca consultado por `last_verified_at`; gerava custo de escrita a cada sync
drop index if exists public.user_roles_verified_idx;

-- ---------- 4. Políticas RLS restantes com initplan `(select ...)` ----------

do $$
begin
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'user_roles'
      and policyname = 'user_roles_select_own_or_staff'
  ) then
    alter policy "user_roles_select_own_or_staff" on public.user_roles
      using (user_id = (select auth.uid()) or (select public.is_staff()));
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'role_sync_history'
      and policyname = 'role_sync_history_select_own_or_staff'
  ) then
    alter policy "role_sync_history_select_own_or_staff" on public.role_sync_history
      using (user_id = (select auth.uid()) or (select public.is_staff()));
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'boss-midia: staff envia'
  ) then
    alter policy "boss-midia: staff envia" on storage.objects
      with check (bucket_id = 'boss-midia' and (select public.is_staff()));
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'boss-midia: staff altera'
  ) then
    alter policy "boss-midia: staff altera" on storage.objects
      using (bucket_id = 'boss-midia' and (select public.is_staff()));
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'boss-midia: staff apaga'
  ) then
    alter policy "boss-midia: staff apaga" on storage.objects
      using (bucket_id = 'boss-midia' and (select public.is_staff()));
  end if;

  -- Remove política duplicada de SELECT (staff_anotacoes: staff escreve já cobre ALL)
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'staff_anotacoes_jogador'
      and policyname = 'staff_anotacoes: staff lê'
  ) then
    drop policy "staff_anotacoes: staff lê" on public.staff_anotacoes_jogador;
  end if;
end $$;

-- A assinatura de retorno da 0012 inclui leth_item_id e usa numeric para valor.
-- PostgreSQL exige recriar a função para trocar as colunas de RETURNS TABLE.
drop function if exists public.vitrine_iro();
create function public.vitrine_iro()
returns table (item_id bigint, valor integer, quantidade integer, a_venda boolean)
language sql stable security definer set search_path = ''
as $$
  select i.id,
         coalesce(s.valor, 0),
         greatest(0, coalesce(s.quantidade, 0)),
         coalesce(s.ativo, false)
  from public.itens i
  left join public.leth_shop_stock s on s.item_id = i.leth_item_id
  where i.ativo or (select public.is_staff());
$$;

revoke execute on function public.vitrine_iro() from public, anon, authenticated;
grant execute on function public.vitrine_iro() to anon, authenticated;

commit;
