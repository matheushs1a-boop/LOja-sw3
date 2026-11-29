-- =====================================================================
-- Loja SW3 — 0010: correções da auditoria (§2.1 do PROMPT_MELHORIA_GERAL)
--   1. inventario_ajustar e compra_estornar (com tipo 'estorno' no extrato)
--   2. Idempotência em comprar_item via p_chave uuid + unique (jogador_id, chave)
--   3. Soft delete no mural (mural_apagar_meu) + auditoria em mural_publicar
--   4. perfis_publicos com security_invoker = true, restrita a authenticated e sem colunas legadas
--   5. Validação rígida de nome_ninja (sem invisíveis nem nomes reservados)
--   6. Permissões de coluna em ninja_fichas (staff não muda jogador_id)
--   7. Índices nas chaves estrangeiras + audit_log (alvo_tabela, alvo_id, created_at desc)
--   8. Policies otimizadas com (select auth.uid()) e (select public.is_staff())
--   9. Anti-abuso da staff em ajustar_ryo (admin não mexe em staff + teto diário configurável)
--  10. Limite de tentativas em validar_cupom, trava de dono em definir_cargo,
--      search_path em set_updated_at, storage.foldername nos buckets e exclusão/anonimização LGPD
-- =====================================================================

-- ---------- 1. Novos valores de enum ----------
alter type public.transacao_tipo add value if not exists 'estorno';
alter type public.mural_status   add value if not exists 'apagado';

-- ---------- 2. search_path seguro em set_updated_at ----------
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------- 3. Colunas em compras e loja_config ----------
alter table public.compras
  add column if not exists chave          uuid,
  add column if not exists estornada      boolean not null default false,
  add column if not exists estornada_em   timestamptz,
  add column if not exists estornada_por  uuid references public.profiles (id) on delete set null;

create unique index if not exists compras_jogador_chave_uidx
  on public.compras (jogador_id, chave) where chave is not null;

alter table public.loja_config
  add column if not exists teto_ajuste_ryo_diario bigint not null default 50000 check (teto_ajuste_ryo_diario >= 0),
  add column if not exists manutencao             boolean not null default false,
  add column if not exists aviso_manutencao       text check (char_length(aviso_manutencao) <= 300);

-- ---------- 4. Validação de nome_ninja (sem invisíveis, espaços vazios ou personificação) ----------
create or replace function public.nome_ninja_valido(p_nome text)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  v_limpo text;
  v_norm  text;
begin
  if p_nome is null then return false; end if;
  -- Bloqueia caracteres de largura zero, direção e BOM (U+200B..U+200F, U+2060, U+FEFF)
  if p_nome ~ E'[\\u200B-\\u200F\\u2060\\uFEFF]' then return false; end if;
  v_limpo := btrim(regexp_replace(p_nome, '\s+', ' ', 'g'));
  if char_length(v_limpo) < 2 or char_length(v_limpo) > 40 then return false; end if;
  -- Precisa ter ao menos 2 caracteres visíveis (não só pontuação/espaços)
  if char_length(regexp_replace(v_limpo, '[^[:alnum:]]', '', 'g')) < 2 then return false; end if;
  v_norm := lower(regexp_replace(v_limpo, '[^a-zA-Z0-9]', '', 'g'));
  if v_norm in (
    'dono', 'donosw3', 'admin', 'administrador', 'adm', 'staff', 'staffsw3',
    'moderador', 'mod', 'sistema', 'system', 'suporte', 'oficial', 'sw3oficial', 'hokageadmin'
  ) then
    return false;
  end if;
  return true;
end $$;

alter table public.profiles drop constraint if exists profiles_nome_ninja_check;
alter table public.profiles drop constraint if exists profiles_nome_ninja_valido_chk;
alter table public.profiles
  add constraint profiles_nome_ninja_valido_chk check (public.nome_ninja_valido(nome_ninja));

grant execute on function public.nome_ninja_valido(text) to anon, authenticated, service_role;

-- ---------- 5. perfis_publicos com security_invoker e restrita a authenticated ----------
drop view if exists public.fichas_publicas;
drop view if exists public.perfis_publicos;

create view public.perfis_publicos with (security_invoker = true) as
  select id,
         nome_ninja,
         discord_username,
         avatar_url,
         (cargo in ('admin', 'dono')) as is_staff
  from public.profiles;

revoke all on public.perfis_publicos from public, anon;
grant select on public.perfis_publicos to authenticated;

create view public.fichas_publicas with (security_invoker = true) as
  select f.*,
         p.nome_ninja,
         p.discord_username,
         p.avatar_url,
         p.is_staff,
         f.missoes_s + f.missoes_a + f.missoes_b + f.missoes_c + f.missoes_d as missoes_total
  from public.ninja_fichas f
  join public.perfis_publicos p on p.id = f.jogador_id;

revoke all on public.fichas_publicas from public, anon;
grant select on public.fichas_publicas to authenticated;

-- ---------- 6. ninja_fichas: staff não pode alterar jogador_id ----------
revoke update on public.ninja_fichas from authenticated, anon;
grant update (
  vila, kanji_vila, cla, rank, especialidade, elementos, equipe, observacao,
  taijutsu, kenjutsu, ninjutsu, genjutsu,
  missoes_s, missoes_a, missoes_b, missoes_c, missoes_d,
  retrato_path
) on public.ninja_fichas to authenticated;

-- ---------- 7. Índices faltantes em chaves estrangeiras e auditoria ----------
create index if not exists compras_cupom_idx              on public.compras (cupom_id);
create index if not exists compras_estornada_por_idx      on public.compras (estornada_por);
create index if not exists cupom_usos_compra_idx          on public.cupom_usos (compra_id);
create index if not exists cupom_usos_jogador_idx         on public.cupom_usos (jogador_id);
create index if not exists inventario_item_idx            on public.inventario (item_id);
create index if not exists ryo_transacoes_compra_idx      on public.ryo_transacoes (compra_id);
create index if not exists ryo_transacoes_autor_idx       on public.ryo_transacoes (autor_id);
create index if not exists player_notes_autor_idx         on public.player_notes (autor_id);
create index if not exists player_notes_compra_idx        on public.player_notes (compra_id);
create index if not exists player_notes_status_por_idx    on public.player_notes (status_por);
create index if not exists mural_posts_autor_idx          on public.mural_posts (autor_id, created_at desc);
create index if not exists mural_posts_moderado_por_idx   on public.mural_posts (moderado_por);
create index if not exists audit_log_ator_idx             on public.audit_log (ator_id, created_at desc);
create index if not exists audit_log_alvo_idx             on public.audit_log (alvo_tabela, alvo_id, created_at desc);
create index if not exists ninja_fichas_atualizado_por_idx on public.ninja_fichas (atualizado_por);
create index if not exists missoes_jogador_missao_idx     on public.missoes_jogador (missao_id);
create index if not exists missoes_jogador_avaliada_por_idx on public.missoes_jogador (avaliada_por);

-- ---------- 8. Rate limit de tentativas de cupom ----------
create table if not exists public.cupom_tentativas (
  id          bigint generated always as identity primary key,
  jogador_id  uuid not null references public.profiles (id) on delete cascade,
  codigo      text not null,
  created_at  timestamptz not null default now()
);
create index if not exists cupom_tentativas_jogador_idx
  on public.cupom_tentativas (jogador_id, created_at desc);
alter table public.cupom_tentativas enable row level security;
revoke all on public.cupom_tentativas from anon, authenticated;

-- ---------- 9. Otimização de policies RLS ((select auth.uid()) / (select public.is_staff())) ----------
-- profiles
drop policy if exists "perfil: ver o próprio ou staff vê todos" on public.profiles;
create policy "perfil: ver o próprio ou staff vê todos" on public.profiles
  for select to authenticated using (id = (select auth.uid()) or (select public.is_staff()));

drop policy if exists "perfil: editar o próprio" on public.profiles;
create policy "perfil: editar o próprio" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- categorias / eventos / itens / cupons / cupom_usos
drop policy if exists "categorias: staff escreve" on public.categorias;
create policy "categorias: staff escreve" on public.categorias for all to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));

drop policy if exists "eventos: leitura dos ativos" on public.eventos;
create policy "eventos: leitura dos ativos" on public.eventos for select to anon, authenticated
  using (ativo or (select public.is_staff()));
drop policy if exists "eventos: staff escreve" on public.eventos;
create policy "eventos: staff escreve" on public.eventos for all to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));

drop policy if exists "itens: leitura dos ativos" on public.itens;
create policy "itens: leitura dos ativos" on public.itens for select to anon, authenticated
  using (ativo or (select public.is_staff()));
drop policy if exists "itens: staff escreve" on public.itens;
create policy "itens: staff escreve" on public.itens for all to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));

drop policy if exists "cupons: staff" on public.cupons;
create policy "cupons: staff" on public.cupons for all to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));
drop policy if exists "cupom_usos: staff lê" on public.cupom_usos;
create policy "cupom_usos: staff lê" on public.cupom_usos for select to authenticated
  using ((select public.is_staff()));

-- compras / inventario / extrato / notas / auditoria / config
drop policy if exists "compras: ver as minhas" on public.compras;
create policy "compras: ver as minhas" on public.compras for select to authenticated
  using (jogador_id = (select auth.uid()) or (select public.is_staff()));

drop policy if exists "inventario: ver o meu" on public.inventario;
create policy "inventario: ver o meu" on public.inventario for select to authenticated
  using (jogador_id = (select auth.uid()) or (select public.is_staff()));

drop policy if exists "extrato: ver o meu" on public.ryo_transacoes;
create policy "extrato: ver o meu" on public.ryo_transacoes for select to authenticated
  using (jogador_id = (select auth.uid()) or (select public.is_staff()));

drop policy if exists "notas: staff lê" on public.player_notes;
create policy "notas: staff lê" on public.player_notes for select to authenticated
  using ((select public.is_staff()));

drop policy if exists "config: dono altera" on public.loja_config;
create policy "config: dono altera" on public.loja_config for update to authenticated
  using ((select public.is_dono())) with check ((select public.is_dono()));

drop policy if exists "auditoria: staff lê" on public.audit_log;
create policy "auditoria: staff lê" on public.audit_log for select to authenticated
  using ((select public.is_staff()));

-- mural: remove DELETE direto do autor (passa por mural_apagar_meu)
drop policy if exists "mural: ver publicados, os meus, ou tudo se staff" on public.mural_posts;
create policy "mural: ver publicados, os meus, ou tudo se staff" on public.mural_posts
  for select to anon, authenticated
  using (status = 'publicado' or autor_id = (select auth.uid()) or (select public.is_staff()));

drop policy if exists "mural: apagar o meu" on public.mural_posts;
create policy "mural: staff apaga" on public.mural_posts
  for delete to authenticated using ((select public.is_staff()));

-- item_notas / item_tecnicas / ninja_fichas / missoes
drop policy if exists "item_notas: leitura" on public.item_notas;
create policy "item_notas: leitura" on public.item_notas for select to anon, authenticated
  using ((select public.is_staff()) or exists (select 1 from public.itens i where i.id = item_id and i.ativo));
drop policy if exists "item_notas: staff escreve" on public.item_notas;
create policy "item_notas: staff escreve" on public.item_notas for all to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));

drop policy if exists "item_tecnicas: leitura" on public.item_tecnicas;
create policy "item_tecnicas: leitura" on public.item_tecnicas for select to anon, authenticated
  using ((select public.is_staff()) or exists (select 1 from public.itens i where i.id = item_id and i.ativo));
drop policy if exists "item_tecnicas: staff escreve" on public.item_tecnicas;
create policy "item_tecnicas: staff escreve" on public.item_tecnicas for all to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));

drop policy if exists "fichas: staff edita" on public.ninja_fichas;
create policy "fichas: staff edita" on public.ninja_fichas for update to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));

drop policy if exists "missoes: logados veem as ativas" on public.missoes;
create policy "missoes: logados veem as ativas" on public.missoes for select to authenticated
  using (ativa or (select public.is_staff()));
drop policy if exists "missoes: staff escreve" on public.missoes;
create policy "missoes: staff escreve" on public.missoes for all to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));

drop policy if exists "missoes_jogador: ver as minhas ou staff" on public.missoes_jogador;
create policy "missoes_jogador: ver as minhas ou staff" on public.missoes_jogador for select to authenticated
  using (jogador_id = (select auth.uid()) or (select public.is_staff()));

-- Storage: remove policies de SELECT em buckets públicos e valida caminho no INSERT
drop policy if exists "item-midia: leitura pública" on storage.objects;
drop policy if exists "item-midia: staff envia" on storage.objects;
create policy "item-midia: staff envia" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'item-midia'
    and (select public.is_staff())
    and (storage.foldername(name))[1] ~ '^[0-9]+$'
  );
drop policy if exists "item-midia: staff altera" on storage.objects;
create policy "item-midia: staff altera" on storage.objects for update to authenticated
  using (bucket_id = 'item-midia' and (select public.is_staff()));
drop policy if exists "item-midia: staff apaga" on storage.objects;
create policy "item-midia: staff apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'item-midia' and (select public.is_staff()));

drop policy if exists "retratos: leitura" on storage.objects;
drop policy if exists "retratos: staff envia" on storage.objects;
create policy "retratos: staff envia" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'retratos'
    and (select public.is_staff())
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  );
drop policy if exists "retratos: staff altera" on storage.objects;
create policy "retratos: staff altera" on storage.objects for update to authenticated
  using (bucket_id = 'retratos' and (select public.is_staff()));
drop policy if exists "retratos: staff apaga" on storage.objects;
create policy "retratos: staff apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'retratos' and (select public.is_staff()));

-- ---------- 10. RPC comprar_item com idempotência (p_chave uuid) ----------
drop function if exists public.comprar_item(bigint, integer, text);
create or replace function public.comprar_item(
  p_item_id    bigint,
  p_quantidade integer default 1,
  p_cupom      text default null,
  p_chave      uuid default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid        uuid := auth.uid();
  v_perfil     public.profiles%rowtype;
  v_item       public.itens%rowtype;
  v_evento     public.eventos%rowtype;
  v_cupom      public.cupons%rowtype;
  v_existente  public.compras%rowtype;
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

  -- Idempotência: se a mesma chave já foi usada pelo jogador, devolve a compra existente sem cobrar novamente.
  if p_chave is not null then
    select * into v_existente from public.compras where jogador_id = v_uid and chave = p_chave;
    if found then
      return jsonb_build_object(
        'compra_id', v_existente.id,
        'preco_unit', greatest(1, v_existente.total / greatest(1, v_existente.quantidade)),
        'total', v_existente.total,
        'saldo', v_perfil.ryo,
        'idempotente', true
      );
    end if;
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
      from public.compras where jogador_id = v_uid and item_id = p_item_id and not estornada;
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

  insert into public.compras (jogador_id, item_id, quantidade, preco_unit, desconto_item_pct, cupom_id, desconto_cupom_pct, total, chave)
  values (v_uid, p_item_id, p_quantidade, v_item.preco, v_desc_item, v_cupom.id, v_desc_cupom, v_total, p_chave)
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

-- ---------- 11. RPC inventario_ajustar (consumo no RP, troca, confisco) ----------
create or replace function public.inventario_ajustar(
  p_jogador uuid,
  p_item    bigint,
  p_delta   integer,
  p_motivo  text
) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_antes  integer := 0;
  v_depois integer;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode ajustar o inventário.';
  end if;
  if p_delta is null or p_delta = 0 or abs(p_delta) > 999 then
    raise exception 'quantidade_invalida' using detail = 'Informe uma variação diferente de zero (até 999).';
  end if;
  if char_length(v_motivo) < 3 then
    raise exception 'motivo_obrigatorio' using detail = 'Informe o motivo do ajuste de inventário.';
  end if;
  if not exists (select 1 from public.profiles where id = p_jogador) then
    raise exception 'jogador_nao_encontrado' using detail = 'Jogador não encontrado.';
  end if;
  if not exists (select 1 from public.itens where id = p_item) then
    raise exception 'item_indisponivel' using detail = 'Item não encontrado.';
  end if;

  select quantidade into v_antes
    from public.inventario
   where jogador_id = p_jogador and item_id = p_item
   for update;
  v_antes := coalesce(v_antes, 0);
  v_depois := v_antes + p_delta;

  if v_depois < 0 then
    raise exception 'estoque_insuficiente' using detail = format('O jogador tem apenas %s unidade(s) deste item.', v_antes);
  end if;

  if v_depois = 0 then
    delete from public.inventario where jogador_id = p_jogador and item_id = p_item;
  else
    insert into public.inventario (jogador_id, item_id, quantidade)
    values (p_jogador, p_item, v_depois)
    on conflict (jogador_id, item_id)
    do update set quantidade = v_depois, updated_at = now();
  end if;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (
    v_uid, 'inventario_ajuste', 'inventario', p_jogador::text || ':' || p_item::text,
    jsonb_build_object('quantidade', v_antes),
    jsonb_build_object('quantidade', v_depois, 'delta', p_delta, 'motivo', left(v_motivo, 200))
  );

  return v_depois;
end $$;

-- ---------- 12. RPC compra_estornar (transação única, sem duplicar estorno) ----------
create or replace function public.compra_estornar(
  p_compra bigint,
  p_motivo text
) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_uid      uuid := auth.uid();
  v_motivo   text := btrim(coalesce(p_motivo, ''));
  v_c        public.compras%rowtype;
  v_item     public.itens%rowtype;
  v_perfil   public.profiles%rowtype;
  v_inv_qtd  integer;
  v_saldo    bigint;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode estornar compras.';
  end if;
  if char_length(v_motivo) < 3 then
    raise exception 'motivo_obrigatorio' using detail = 'Informe o motivo do estorno.';
  end if;

  select * into v_c from public.compras where id = p_compra for update;
  if not found then
    raise exception 'compra_nao_encontrada' using detail = 'Compra não encontrada.';
  end if;
  if v_c.estornada then
    raise exception 'compra_ja_estornada' using detail = 'Esta compra já foi estornada.';
  end if;

  select * into v_perfil from public.profiles where id = v_c.jogador_id for update;
  select * into v_item from public.itens where id = v_c.item_id for update;

  select quantidade into v_inv_qtd
    from public.inventario
   where jogador_id = v_c.jogador_id and item_id = v_c.item_id
   for update;

  perform set_config('sw3.sistema', '1', true);

  -- Remove do inventário (até o que o jogador ainda tem desse item)
  if v_inv_qtd is not null then
    if v_inv_qtd <= v_c.quantidade then
      delete from public.inventario where jogador_id = v_c.jogador_id and item_id = v_c.item_id;
    else
      update public.inventario
         set quantidade = quantidade - v_c.quantidade, updated_at = now()
       where jogador_id = v_c.jogador_id and item_id = v_c.item_id;
    end if;
  end if;

  -- Devolve estoque (se não for ilimitado)
  if v_item.estoque is not null then
    update public.itens set estoque = estoque + v_c.quantidade where id = v_item.id;
  end if;

  -- Devolve Ryō e registra no extrato
  v_saldo := v_perfil.ryo + v_c.total;
  update public.profiles set ryo = v_saldo where id = v_c.jogador_id;

  if v_c.total > 0 then
    insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, compra_id, autor_id)
    values (
      v_c.jogador_id, v_c.total, v_saldo, 'estorno',
      left(format('Estorno: %s (%sx) — %s', v_item.nome, v_c.quantidade, v_motivo), 200),
      v_c.id, v_uid
    );
  end if;

  update public.compras
     set estornada = true, estornada_em = now(), estornada_por = v_uid
   where id = v_c.id;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (
    v_uid, 'compra_estornada', 'compras', v_c.id::text,
    jsonb_build_object('total', v_c.total, 'quantidade', v_c.quantidade, 'estornada', false),
    jsonb_build_object('total', v_c.total, 'saldo', v_saldo, 'motivo', left(v_motivo, 200), 'estornada', true)
  );

  return v_saldo;
end $$;

-- ---------- 13. Mural: soft delete (mural_apagar_meu) + auditoria em mural_publicar ----------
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
    raise exception 'titulo_obrigatorio' using detail = 'Dê um título ao anúncio (mínimo 3 caracteres).';
  end if;
  if char_length(v_txt) < 3 then
    raise exception 'texto_obrigatorio' using detail = 'Escreva os detalhes do anúncio.';
  end if;
  -- Conta inclusive posts apagados/removidos para impedir burlar o limite de 5/hora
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

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, 'mural_publicado', 'mural_posts', v_id::text,
          jsonb_build_object('tipo', p_tipo, 'titulo', left(v_tit, 60), 'status', v_status));
  return v_id;
end $$;

create or replace function public.mural_apagar_meu(p_post bigint)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_post public.mural_posts%rowtype;
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord.';
  end if;
  select * into v_post from public.mural_posts where id = p_post for update;
  if not found or v_post.autor_id <> v_uid then
    raise exception 'post_nao_encontrado' using detail = 'Anúncio não encontrado.';
  end if;
  if v_post.status <> 'publicado' then
    raise exception 'nao_pode_apagar' using detail = 'Este anúncio já foi moderado ou apagado.';
  end if;

  update public.mural_posts set status = 'apagado' where id = p_post;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, 'mural_apagado', 'mural_posts', p_post::text,
          jsonb_build_object('status', v_post.status), jsonb_build_object('status', 'apagado'));
end $$;

-- ---------- 14. Anti-abuso da staff em ajustar_ryo ----------
create or replace function public.ajustar_ryo(p_jogador uuid, p_valor bigint, p_motivo text)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_uid         uuid := auth.uid();
  v_is_dono     boolean := public.is_dono();
  v_alvo_cargo  public.cargo;
  v_antes       bigint;
  v_depois      bigint;
  v_teto        bigint;
  v_hoje        bigint;
  v_motivo      text := trim(coalesce(p_motivo, ''));
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode ajustar Ryō.';
  end if;
  if p_valor is null or p_valor = 0 or abs(p_valor) > 10000000 then
    raise exception 'valor_invalido' using detail = 'Use um valor diferente de zero e até 10.000.000.';
  end if;
  if char_length(v_motivo) < 3 then
    raise exception 'motivo_obrigatorio' using detail = 'Diga o motivo. Ele aparece no histórico da staff.';
  end if;

  select ryo, cargo into v_antes, v_alvo_cargo from public.profiles where id = p_jogador for update;
  if not found then
    raise exception 'jogador_nao_encontrado' using detail = 'Jogador não encontrado.';
  end if;

  -- Admin não ajusta saldo próprio nem de outro membro da staff; apenas o dono pode.
  if not v_is_dono and (p_jogador = v_uid or v_alvo_cargo in ('admin', 'dono')) then
    raise exception 'sem_permissao' using detail = 'Apenas o dono pode ajustar o saldo de membros da staff.';
  end if;

  -- Teto diário de ajuste por admin (configurável em loja_config, padrão 50.000 Ryō/dia)
  if not v_is_dono then
    select teto_ajuste_ryo_diario into v_teto from public.loja_config where id = true;
    select coalesce(sum(abs(valor)), 0) into v_hoje
      from public.ryo_transacoes
     where autor_id = v_uid
       and tipo in ('staff_credito', 'staff_debito')
       and created_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
    if v_teto > 0 and (v_hoje + abs(p_valor)) > v_teto then
      raise exception 'teto_diario_atingido'
        using detail = format('Limite diário de ajustes de Ryō (%s) atingido. Peça ao dono.', v_teto);
    end if;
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

-- ---------- 15. validar_cupom com limite de tentativas (10 a cada 10 min) ----------
create or replace function public.validar_cupom(p_codigo text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_cod text := upper(trim(coalesce(p_codigo, '')));
  v     public.cupons%rowtype;
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord para usar cupons.';
  end if;

  if (select count(*) from public.cupom_tentativas
       where jogador_id = v_uid and created_at > now() - interval '10 minutes') >= 10 then
    raise exception 'muitas_tentativas' using detail = 'Muitas tentativas de cupom. Aguarde alguns minutos.';
  end if;

  insert into public.cupom_tentativas (jogador_id, codigo) values (v_uid, left(v_cod, 32));

  select * into v from public.cupons where codigo = v_cod;
  if not found or not v.ativo
     or (v.inicio is not null and now() < v.inicio)
     or (v.fim is not null and now() >= v.fim)
     or (v.usos_max is not null and v.usos >= v.usos_max) then
    raise exception 'cupom_invalido' using detail = 'Este cupom não existe ou já expirou.';
  end if;
  if (select count(*) from public.cupom_usos where cupom_id = v.id and jogador_id = v_uid) >= v.usos_por_jogador then
    raise exception 'cupom_ja_usado' using detail = 'Você já usou este cupom o máximo de vezes.';
  end if;
  return jsonb_build_object('codigo', v.codigo, 'desconto_pct', v.desconto_pct, 'fim', v.fim);
end $$;

-- ---------- 16. definir_cargo travando linhas de dono antes de contar ----------
create or replace function public.definir_cargo(p_jogador uuid, p_cargo public.cargo)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_antes public.cargo;
  v_donos integer;
begin
  if not public.is_dono() then
    raise exception 'sem_permissao' using detail = 'Só o dono pode mudar cargos.';
  end if;
  -- Trava todos os donos atuais para evitar corrida que deixe o servidor sem dono
  perform 1 from public.profiles where cargo = 'dono' for update;
  select cargo into v_antes from public.profiles where id = p_jogador for update;
  if not found then
    raise exception 'jogador_nao_encontrado' using detail = 'Jogador não encontrado.';
  end if;
  if v_antes = 'dono' and p_cargo <> 'dono' then
    select count(*) into v_donos from public.profiles where cargo = 'dono';
    if v_donos <= 1 then
      raise exception 'ultimo_dono' using detail = 'O servidor precisa de pelo menos um dono.';
    end if;
  end if;
  update public.profiles set cargo = p_cargo where id = p_jogador;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'cargo', 'profiles', p_jogador::text, jsonb_build_object('cargo', v_antes), jsonb_build_object('cargo', p_cargo));
end $$;

-- ---------- 17. LGPD: anonimização de conta (preserva histórico financeiro/auditoria) ----------
create or replace function public.anonimizar_minha_conta()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_tag text;
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord.';
  end if;
  if public.is_dono() and (select count(*) from public.profiles where cargo = 'dono') <= 1 then
    raise exception 'ultimo_dono' using detail = 'Transfira o cargo de dono antes de excluir sua conta.';
  end if;

  v_tag := 'Ex-ninja ' || upper(left(replace(v_uid::text, '-', ''), 6));

  update public.profiles
     set discord_id = null,
         discord_username = null,
         avatar_url = null,
         nome_ninja = v_tag,
         cargo = 'jogador'
   where id = v_uid;

  update public.ninja_fichas
     set cla = null,
         equipe = null,
         observacao = null,
         retrato_path = null
   where jogador_id = v_uid;

  update public.mural_posts
     set status = 'apagado'
   where autor_id = v_uid and status = 'publicado';

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, 'conta_anonimizada', 'profiles', v_uid::text, jsonb_build_object('nome_ninja', v_tag));
end $$;

-- ---------- 18. Permissões das RPCs ----------
revoke execute on function
  public.comprar_item(bigint, integer, text, uuid),
  public.inventario_ajustar(uuid, bigint, integer, text),
  public.compra_estornar(bigint, text),
  public.mural_apagar_meu(bigint),
  public.anonimizar_minha_conta()
from public, anon;

grant execute on function
  public.comprar_item(bigint, integer, text, uuid),
  public.inventario_ajustar(uuid, bigint, integer, text),
  public.compra_estornar(bigint, text),
  public.mural_apagar_meu(bigint),
  public.anonimizar_minha_conta()
to authenticated;
