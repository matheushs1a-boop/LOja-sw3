-- =============================================================================
-- 0053 · Mural v3 — SQL A (Partes 1, 2, 3, 6 e 7 do prompt do mural, 08/12/2026)
--   avisos da staff × dos players, duração, visibilidade por cargo, quem pode
--   interagir, limite de anúncios ativos, encerrar/ocultar, imagens da Procura,
--   denúncias, suspensões e a flag "negociável" dos itens.
--
-- Só SOMA: colunas com padrão, tabelas novas, funções novas, policies novas,
-- 1 bucket novo e 1 job do pg_cron. Nenhum DROP de tabela/coluna, nenhum DELETE.
-- As funções antigas mural_feed() e mural_publicar() mantêm a assinatura e
-- passam a respeitar as regras novas (sem isso daria para burlar pela API).
-- O bot Iro NÃO usa nada daqui (nem saldo, nem inventário: isso fica no SQL B/C).
-- Desfazer: supabase/desfazer/20261208000053_mural_v3_desfazer.sql
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1) Colunas novas em mural_posts. Os anúncios atuais continuam iguais:
--    visíveis a todos, sem prazo, sem trava de interação.
-- ---------------------------------------------------------------------------
alter table public.mural_posts
  add column if not exists de_staff boolean not null default false,
  add column if not exists expires_at timestamptz,
  add column if not exists encerrado_em timestamptz,
  add column if not exists visibilidade text not null default 'todos',
  add column if not exists visivel_cargos text[] not null default '{}',
  add column if not exists interacao text not null default 'todos',
  add column if not exists interacao_cargos text[] not null default '{}',
  add column if not exists oculto boolean not null default false,
  add column if not exists oculto_por uuid references public.profiles(id) on delete set null,
  add column if not exists oculto_em timestamptz,
  add column if not exists editado_em timestamptz;

do $$ begin
  alter table public.mural_posts add constraint mural_posts_visibilidade_chk
    check (visibilidade in ('todos', 'logados', 'staff', 'cargos'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.mural_posts add constraint mural_posts_interacao_chk
    check (interacao in ('todos', 'cargos'));
exception when duplicate_object then null; end $$;

-- Avisos antigos só podiam ser publicados pela staff: viram "Avisos da Staff".
-- (Preenche a coluna nova; não altera nenhum dado que já existia.)
update public.mural_posts set de_staff = true where tipo = 'aviso' and de_staff = false;

create index if not exists mural_posts_ativos_idx
  on public.mural_posts (status, oculto, fixado desc, created_at desc);
create index if not exists mural_posts_autor_ativos_idx
  on public.mural_posts (autor_id) where status = 'publicado' and encerrado_em is null;

-- ---------------------------------------------------------------------------
-- 2) Configuração do mural (linha única, a staff edita).
-- ---------------------------------------------------------------------------
create table if not exists public.mural_config (
  id boolean primary key default true check (id),
  limite_ativos_por_player integer not null default 5 check (limite_ativos_por_player between 1 and 50),
  sem_limite_so_staff boolean not null default true,
  max_imagens integer not null default 4 check (max_imagens between 0 and 8),
  convite_troca_min integer not null default 5 check (convite_troca_min between 1 and 60),
  troca_desconexao_seg integer not null default 60 check (troca_desconexao_seg between 20 and 600),
  max_trocas_abertas integer not null default 2 check (max_trocas_abertas between 1 and 10),
  updated_at timestamptz not null default now()
);
insert into public.mural_config (id) values (true) on conflict (id) do nothing;
alter table public.mural_config enable row level security;
drop policy if exists "mural_config: todos leem" on public.mural_config;
create policy "mural_config: todos leem" on public.mural_config for select to anon, authenticated using (true);
grant select on public.mural_config to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3) Imagens dos anúncios (Procura). Arquivo no bucket "mural-imagens",
--    na pasta do autor: <auth.uid()>/<nome>. removida_em = arquivo já apagado.
-- ---------------------------------------------------------------------------
create table if not exists public.mural_post_imagens (
  id bigserial primary key,
  post_id bigint not null references public.mural_posts(id) on delete cascade,
  path text not null unique,
  ordem smallint not null default 0,
  removida_em timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists mural_post_imagens_post_idx on public.mural_post_imagens (post_id, ordem);
alter table public.mural_post_imagens enable row level security;
drop policy if exists "mural_imagens: quem vê o post vê as imagens" on public.mural_post_imagens;
create policy "mural_imagens: quem vê o post vê as imagens" on public.mural_post_imagens
  for select to anon, authenticated
  using (removida_em is null and exists (select 1 from public.mural_posts m where m.id = post_id));
grant select on public.mural_post_imagens to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mural-imagens', 'mural-imagens', true, 2097152,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

drop policy if exists "mural-imagens: autor envia na própria pasta" on storage.objects;
create policy "mural-imagens: autor envia na própria pasta" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'mural-imagens' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "mural-imagens: autor ou staff apaga" on storage.objects;
create policy "mural-imagens: autor ou staff apaga" on storage.objects
  for delete to authenticated
  using (bucket_id = 'mural-imagens'
         and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_moderador())));

-- ---------------------------------------------------------------------------
-- 4) Denúncias e suspensões (Parte 7). Só a staff lê; escrita só por RPC.
-- ---------------------------------------------------------------------------
create table if not exists public.mural_denuncias (
  id bigserial primary key,
  post_id bigint not null references public.mural_posts(id) on delete cascade,
  denunciante_id uuid not null references public.profiles(id) on delete cascade,
  motivo text not null check (motivo in ('golpe', 'ofensivo', 'spam', 'proibido', 'outro')),
  texto text check (char_length(texto) <= 500),
  status text not null default 'aberta' check (status in ('aberta', 'resolvida', 'descartada')),
  acao text,
  resolvido_por uuid references public.profiles(id) on delete set null,
  resolvido_em timestamptz,
  created_at timestamptz not null default now(),
  unique (post_id, denunciante_id)
);
create index if not exists mural_denuncias_abertas_idx on public.mural_denuncias (status, created_at desc);
alter table public.mural_denuncias enable row level security;
drop policy if exists "mural_denuncias: staff lê" on public.mural_denuncias;
create policy "mural_denuncias: staff lê" on public.mural_denuncias
  for select to authenticated using ((select public.is_moderador()));
grant select on public.mural_denuncias to authenticated;

create table if not exists public.mural_suspensoes (
  jogador_id uuid primary key references public.profiles(id) on delete cascade,
  ate timestamptz not null,
  motivo text,
  por uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.mural_suspensoes enable row level security;
drop policy if exists "mural_suspensoes: staff e o próprio leem" on public.mural_suspensoes;
create policy "mural_suspensoes: staff e o próprio leem" on public.mural_suspensoes
  for select to authenticated
  using (jogador_id = (select auth.uid()) or (select public.is_moderador()));
grant select on public.mural_suspensoes to authenticated;

-- ---------------------------------------------------------------------------
-- 5) Flag "negociável" do item (troca/venda entre players). Padrão: sim.
-- ---------------------------------------------------------------------------
alter table public.itens add column if not exists negociavel boolean not null default true;

create or replace function public.staff_item_negociavel(p_item bigint, p_negociavel boolean)
returns void language plpgsql security definer set search_path to 'public'
as $function$
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff define se o item é negociável.';
  end if;
  update public.itens set negociavel = coalesce(p_negociavel, true) where id = p_item;
  if not found then
    raise exception 'item_nao_encontrado' using detail = 'Item não encontrado.';
  end if;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (auth.uid(), 'item_negociavel', 'itens', p_item::text, jsonb_build_object('negociavel', p_negociavel));
end $function$;

-- ---------------------------------------------------------------------------
-- 6) Quem vê / quem interage. Usadas na RLS, no feed e nas RPCs.
-- ---------------------------------------------------------------------------
create or replace function public.mural_tem_cargo(p_cargos text[])
returns boolean language sql stable security definer set search_path to ''
as $function$
  select coalesce(cardinality(p_cargos), 0) > 0 and exists (
    select 1 from public.user_roles ur
    where ur.user_id = (select auth.uid()) and ur.discord_role_id = any (p_cargos));
$function$;

create or replace function public.mural_pode_ver(
  p_status public.mural_status, p_oculto boolean, p_encerrado timestamptz, p_expira timestamptz,
  p_visibilidade text, p_cargos text[], p_autor uuid)
returns boolean language sql stable security definer set search_path to ''
as $function$
  select
    public.is_moderador()
    or (p_autor = (select auth.uid()) and p_status in ('publicado', 'pendente'))
    or (
      p_status = 'publicado' and not p_oculto and p_encerrado is null
      and (p_expira is null or p_expira > now())
      and case p_visibilidade
            when 'todos'   then true
            when 'logados' then (select auth.uid()) is not null
            when 'staff'   then false
            when 'cargos'  then public.mural_tem_cargo(p_cargos)
            else false
          end
    );
$function$;

-- Policy RESTRITIVA (AND com as que já existem): a API nunca entrega um
-- anúncio para quem não pode vê-lo.
drop policy if exists "mural: visibilidade, prazo e ocultos" on public.mural_posts;
create policy "mural: visibilidade, prazo e ocultos" on public.mural_posts
  as restrictive for select to anon, authenticated
  using (public.mural_pode_ver(status, oculto, encerrado_em, expires_at, visibilidade, visivel_cargos, autor_id));

-- ---------------------------------------------------------------------------
-- 7) Feed v3: anúncios visíveis para quem pede + identidade do autor.
--    p_so_restritos = true devolve só os que NÃO são públicos (o site junta
--    com o feed público em cache, sem refazer a consulta grande por pessoa).
-- ---------------------------------------------------------------------------
create or replace function public.mural_feed_v3(p_so_restritos boolean default false, p_limite integer default 60)
returns table(
  id bigint, autor_id uuid, tipo public.mural_tipo, titulo text, texto text, fixado boolean,
  created_at timestamptz, editado_em timestamptz, de_staff boolean, expires_at timestamptz,
  encerrado_em timestamptz, visibilidade text, interacao text, pode_interagir boolean,
  oculto boolean, status public.mural_status,
  autor_nome text, autor_discord text, autor_discord_id text, autor_avatar text,
  autor_foto_ficha text, autor_cla text, autor_rank text, autor_cargo text,
  imagens text[])
language sql stable security definer set search_path to ''
as $function$
  select m.id, m.autor_id, m.tipo, m.titulo, m.texto, m.fixado,
         m.created_at, m.editado_em, m.de_staff, m.expires_at,
         m.encerrado_em, m.visibilidade, m.interacao,
         (select auth.uid()) is not null and (m.interacao = 'todos' or public.is_moderador()
            or m.autor_id = (select auth.uid()) or public.mural_tem_cargo(m.interacao_cargos)),
         m.oculto, m.status,
         p.nome_ninja, nullif(p.discord_username, ''), p.discord_id, p.avatar_url,
         nullif(ps.fotodorgshinobi, ''), coalesce(nullif(ps.clan, ''), p.cla), p.rank, p.cargo::text,
         coalesce((select array_agg(i.path order by i.ordem) from public.mural_post_imagens i
                   where i.post_id = m.id and i.removida_em is null), '{}')
  from public.mural_posts m
  join public.profiles p on p.id = m.autor_id
  left join public.player_status ps on ps.user_id = p.discord_id
  where public.mural_pode_ver(m.status, m.oculto, m.encerrado_em, m.expires_at, m.visibilidade, m.visivel_cargos, m.autor_id)
    and (not coalesce(p_so_restritos, false) or m.visibilidade <> 'todos'
         or m.oculto or m.status <> 'publicado' or m.encerrado_em is not null)
  order by m.fixado desc, m.created_at desc
  limit least(greatest(coalesce(p_limite, 60), 1), 100);
$function$;
grant execute on function public.mural_feed_v3(boolean, integer) to anon, authenticated;

-- Feed antigo (mesma assinatura): mesmas regras de visibilidade.
create or replace function public.mural_feed()
returns table(id bigint, autor_id uuid, tipo public.mural_tipo, titulo text, texto text,
              fixado boolean, created_at timestamptz, autor text)
language sql stable security definer set search_path to ''
as $function$
  select f.id, f.autor_id, f.tipo, f.titulo, f.texto, f.fixado, f.created_at,
         case when f.autor_discord is not null then '@' || f.autor_discord
              when (select auth.uid()) is not null then f.autor_nome end
  from public.mural_feed_v3(false, 40) f
  where f.status = 'publicado' and not f.oculto and f.encerrado_em is null;
$function$;

-- ---------------------------------------------------------------------------
-- 8) Publicar / editar (autor ou staff) / encerrar.
--    p (jsonb): tipo, titulo, texto, de_staff, duracao ('1h','6h','24h','3d',
--    '7d','30d','custom','sem_limite'), expira_em (se custom), visibilidade,
--    visivel_cargos[], interacao, interacao_cargos[].
-- ---------------------------------------------------------------------------
create or replace function public.mural_calcular_prazo(p jsonb, p_staff boolean)
returns timestamptz language plpgsql stable set search_path to 'public'
as $function$
declare
  v_dur text := coalesce(p ->> 'duracao', '7d');
  v_ate timestamptz;
begin
  if v_dur = 'sem_limite' then
    if not p_staff and (select sem_limite_so_staff from public.mural_config) then
      raise exception 'sem_permissao' using detail = 'Só a staff publica anúncio sem limite de tempo.';
    end if;
    return null;
  end if;
  v_ate := case v_dur
    when '1h' then now() + interval '1 hour'
    when '6h' then now() + interval '6 hours'
    when '24h' then now() + interval '24 hours'
    when '3d' then now() + interval '3 days'
    when '7d' then now() + interval '7 days'
    when '30d' then now() + interval '30 days'
    when 'custom' then (p ->> 'expira_em')::timestamptz
  end;
  if v_ate is null then
    raise exception 'dados_invalidos' using detail = 'Escolha a duração do anúncio.';
  end if;
  if v_ate < now() + interval '10 minutes' then
    raise exception 'dados_invalidos' using detail = 'A data de fim precisa ser pelo menos 10 minutos no futuro.';
  end if;
  if not p_staff and v_ate > now() + interval '90 days' then
    raise exception 'dados_invalidos' using detail = 'O prazo máximo é de 90 dias.';
  end if;
  return v_ate;
end $function$;

create or replace function public.mural_validar_cargos(p_cargos jsonb)
returns text[] language plpgsql stable set search_path to 'public'
as $function$
declare v text[];
begin
  select coalesce(array_agg(distinct x), '{}') into v
  from jsonb_array_elements_text(coalesce(p_cargos, '[]'::jsonb)) x;
  if cardinality(v) > 20 then
    raise exception 'dados_invalidos' using detail = 'Escolha no máximo 20 cargos.';
  end if;
  if exists (select 1 from unnest(v) c where not exists (select 1 from public.discord_roles r where r.discord_role_id = c)) then
    raise exception 'dados_invalidos' using detail = 'Algum cargo escolhido não existe.';
  end if;
  return v;
end $function$;

create or replace function public.mural_publicar_v3(p jsonb)
returns bigint language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_uid   uuid := auth.uid();
  v_staff boolean := public.is_moderador();
  v_tipo  public.mural_tipo;
  v_tit   text := btrim(coalesce(p ->> 'titulo', ''));
  v_txt   text := btrim(coalesce(p ->> 'texto', ''));
  v_vis   text := coalesce(p ->> 'visibilidade', 'todos');
  v_int   text := coalesce(p ->> 'interacao', 'todos');
  v_vcarg text[] := '{}';
  v_icarg text[] := '{}';
  v_de_staff boolean;
  v_status public.mural_status;
  v_cfg   public.mural_config%rowtype;
  v_id    bigint;
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord para anunciar.';
  end if;
  begin
    v_tipo := (p ->> 'tipo')::public.mural_tipo;
  exception when others then
    raise exception 'dados_invalidos' using detail = 'Categoria inválida.';
  end;
  if v_tipo is null then
    raise exception 'dados_invalidos' using detail = 'Escolha a categoria.';
  end if;
  if exists (select 1 from public.mural_suspensoes s where s.jogador_id = v_uid and s.ate > now()) then
    raise exception 'suspenso' using detail = 'Você está suspenso de postar no mural por enquanto.';
  end if;
  v_de_staff := v_tipo = 'aviso' and coalesce((p ->> 'de_staff')::boolean, v_staff);
  if v_de_staff and not v_staff then
    raise exception 'sem_permissao' using detail = 'Só a staff publica em Avisos da Staff.';
  end if;
  if char_length(v_tit) not between 3 and 60 then
    raise exception 'titulo_obrigatorio' using detail = 'O título precisa ter de 3 a 60 caracteres.';
  end if;
  if char_length(v_txt) not between 3 and 400 then
    raise exception 'texto_obrigatorio' using detail = 'Os detalhes precisam ter de 3 a 400 caracteres.';
  end if;
  if v_vis not in ('todos', 'logados', 'staff', 'cargos') or v_int not in ('todos', 'cargos') then
    raise exception 'dados_invalidos' using detail = 'Visibilidade ou interação inválida.';
  end if;
  if v_vis = 'cargos' then
    v_vcarg := public.mural_validar_cargos(p -> 'visivel_cargos');
    if cardinality(v_vcarg) = 0 then
      raise exception 'dados_invalidos' using detail = 'Escolha ao menos um cargo que pode ver.';
    end if;
  end if;
  if v_int = 'cargos' then
    v_icarg := public.mural_validar_cargos(p -> 'interacao_cargos');
    if cardinality(v_icarg) = 0 then
      raise exception 'dados_invalidos' using detail = 'Escolha ao menos um cargo que pode interagir.';
    end if;
  end if;

  select * into v_cfg from public.mural_config;
  if not v_staff then
    -- Trava por jogador: dois envios ao mesmo tempo não furam o limite.
    perform pg_advisory_xact_lock(hashtext('mural_publicar:' || v_uid::text));
    if (select count(*) from public.mural_posts
         where autor_id = v_uid and status in ('publicado', 'pendente') and encerrado_em is null
           and (expires_at is null or expires_at > now())) >= v_cfg.limite_ativos_por_player then
      raise exception 'limite_de_posts'
        using detail = format('Você já tem %s anúncios ativos. Encerre um para publicar outro.', v_cfg.limite_ativos_por_player);
    end if;
    if (select count(*) from public.mural_posts
         where autor_id = v_uid and created_at > now() - interval '1 hour') >= 5 then
      raise exception 'limite_de_posts' using detail = 'Você publicou muitos anúncios. Tente de novo em uma hora.';
    end if;
  end if;

  v_status := case
    when v_staff then 'publicado'
    when (select mural_requer_aprovacao from public.loja_config) then 'pendente'
    else 'publicado' end;

  insert into public.mural_posts
    (autor_id, tipo, titulo, texto, status, de_staff, expires_at,
     visibilidade, visivel_cargos, interacao, interacao_cargos)
  values
    (v_uid, v_tipo, v_tit, v_txt, v_status, v_de_staff, public.mural_calcular_prazo(p, v_staff),
     v_vis, v_vcarg, v_int, v_icarg)
  returning id into v_id;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, 'mural_publicado', 'mural_posts', v_id::text,
          jsonb_build_object('tipo', v_tipo, 'titulo', v_tit, 'status', v_status,
                             'de_staff', v_de_staff, 'visibilidade', v_vis));
  return v_id;
end $function$;

-- Publicação antiga (mesma assinatura) passa pelas regras novas.
create or replace function public.mural_publicar(p_tipo public.mural_tipo, p_titulo text, p_texto text)
returns bigint language sql security definer set search_path to 'public'
as $function$
  select public.mural_publicar_v3(jsonb_build_object(
    'tipo', p_tipo, 'titulo', p_titulo, 'texto', p_texto, 'duracao',
    case when public.is_moderador() then 'sem_limite' else '7d' end));
$function$;

-- Edita (autor no próprio, staff em qualquer). Campos ausentes ficam como estão.
create or replace function public.mural_editar_v3(p_post bigint, p jsonb)
returns void language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_uid   uuid := auth.uid();
  v_staff boolean := public.is_moderador();
  v_m     public.mural_posts%rowtype;
  v_tit   text;
  v_txt   text;
  v_vis   text;
  v_int   text;
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord.';
  end if;
  select * into v_m from public.mural_posts where id = p_post for update;
  if not found or v_m.status not in ('publicado', 'pendente') or (v_m.autor_id <> v_uid and not v_staff) then
    raise exception 'post_nao_encontrado' using detail = 'Anúncio não encontrado.';
  end if;
  v_tit := btrim(coalesce(p ->> 'titulo', v_m.titulo));
  v_txt := btrim(coalesce(p ->> 'texto', v_m.texto));
  v_vis := coalesce(p ->> 'visibilidade', v_m.visibilidade);
  v_int := coalesce(p ->> 'interacao', v_m.interacao);
  if char_length(v_tit) not between 3 and 60 or char_length(v_txt) not between 3 and 400 then
    raise exception 'dados_invalidos' using detail = 'Confira o título e os detalhes.';
  end if;
  if v_vis not in ('todos', 'logados', 'staff', 'cargos') or v_int not in ('todos', 'cargos') then
    raise exception 'dados_invalidos' using detail = 'Visibilidade ou interação inválida.';
  end if;

  update public.mural_posts set
    titulo = v_tit,
    texto = v_txt,
    tipo = case when v_staff and p ? 'tipo' then (p ->> 'tipo')::public.mural_tipo else tipo end,
    expires_at = case when p ? 'duracao' then public.mural_calcular_prazo(p, v_staff) else expires_at end,
    visibilidade = v_vis,
    visivel_cargos = case when v_vis = 'cargos' then
        case when p ? 'visivel_cargos' then public.mural_validar_cargos(p -> 'visivel_cargos') else visivel_cargos end
      else '{}' end,
    interacao = v_int,
    interacao_cargos = case when v_int = 'cargos' then
        case when p ? 'interacao_cargos' then public.mural_validar_cargos(p -> 'interacao_cargos') else interacao_cargos end
      else '{}' end,
    editado_em = now()
  where id = p_post;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, 'mural_editado', 'mural_posts', p_post::text,
          jsonb_build_object('titulo', v_m.titulo, 'texto', v_m.texto, 'visibilidade', v_m.visibilidade),
          jsonb_build_object('titulo', v_tit, 'texto', v_txt, 'visibilidade', v_vis));
end $function$;

-- O autor (ou a staff) encerra: sai do mural, a linha fica guardada.
create or replace function public.mural_encerrar(p_post bigint)
returns void language plpgsql security definer set search_path to 'public'
as $function$
declare v_m public.mural_posts%rowtype;
begin
  select * into v_m from public.mural_posts where id = p_post for update;
  if not found or (v_m.autor_id <> auth.uid() and not public.is_moderador()) then
    raise exception 'post_nao_encontrado' using detail = 'Anúncio não encontrado.';
  end if;
  update public.mural_posts set encerrado_em = coalesce(encerrado_em, now()) where id = p_post;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id)
  values (auth.uid(), 'mural_encerrado', 'mural_posts', p_post::text);
end $function$;

-- Staff oculta/volta a mostrar para revisar, sem apagar.
create or replace function public.mural_staff_ocultar(p_post bigint, p_oculto boolean)
returns void language plpgsql security definer set search_path to 'public'
as $function$
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff oculta anúncios.';
  end if;
  update public.mural_posts
     set oculto = coalesce(p_oculto, true),
         oculto_por = case when coalesce(p_oculto, true) then auth.uid() end,
         oculto_em = case when coalesce(p_oculto, true) then now() end
   where id = p_post;
  if not found then
    raise exception 'post_nao_encontrado' using detail = 'Anúncio não encontrado.';
  end if;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (auth.uid(), 'mural_ocultado', 'mural_posts', p_post::text, jsonb_build_object('oculto', p_oculto));
end $function$;

-- ---------------------------------------------------------------------------
-- 9) Imagens: o site envia ao Storage e registra aqui (só o autor, na pasta dele).
-- ---------------------------------------------------------------------------
create or replace function public.mural_imagens_definir(p_post bigint, p_paths text[])
returns void language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_m   public.mural_posts%rowtype;
  v_max integer := (select max_imagens from public.mural_config);
begin
  select * into v_m from public.mural_posts where id = p_post for update;
  if not found or v_m.autor_id <> v_uid then
    raise exception 'post_nao_encontrado' using detail = 'Anúncio não encontrado.';
  end if;
  if v_m.tipo <> 'procura' then
    raise exception 'dados_invalidos' using detail = 'Só anúncios de Procura levam imagens.';
  end if;
  if coalesce(cardinality(p_paths), 0) > v_max then
    raise exception 'dados_invalidos' using detail = format('No máximo %s imagens.', v_max);
  end if;
  if exists (select 1 from unnest(coalesce(p_paths, '{}')) x where x not like v_uid::text || '/%') then
    raise exception 'dados_invalidos' using detail = 'Imagem inválida.';
  end if;
  -- As que saíram da lista ficam marcadas para o Storage apagar depois.
  update public.mural_post_imagens set removida_em = now()
   where post_id = p_post and removida_em is null and not (path = any (coalesce(p_paths, '{}')));
  insert into public.mural_post_imagens (post_id, path, ordem)
  select p_post, x, (o - 1)::smallint from unnest(coalesce(p_paths, '{}')) with ordinality as t(x, o)
  on conflict (path) do update set ordem = excluded.ordem, removida_em = null
    where public.mural_post_imagens.post_id = p_post;
end $function$;

-- Lista para o Cron Trigger da Cloudflare apagar do Storage (só service_role).
create or replace function public.mural_imagens_orfas(p_limite integer default 100)
returns table(id bigint, path text) language sql stable security definer set search_path to ''
as $function$
  select i.id, i.path
  from public.mural_post_imagens i
  join public.mural_posts m on m.id = i.post_id
  where i.removida_em is not null
     or m.status in ('apagado', 'removido')
     or m.encerrado_em is not null
     or (m.expires_at is not null and m.expires_at <= now())
  limit least(greatest(coalesce(p_limite, 100), 1), 500);
$function$;

create or replace function public.mural_imagens_marcar_apagadas(p_ids bigint[])
returns void language sql security definer set search_path to ''
as $function$
  update public.mural_post_imagens set removida_em = coalesce(removida_em, now()) where id = any (p_ids);
$function$;

-- ---------------------------------------------------------------------------
-- 10) Denúncias e moderação.
-- ---------------------------------------------------------------------------
create or replace function public.mural_denunciar(p_post bigint, p_motivo text, p_texto text default null)
returns void language plpgsql security definer set search_path to 'public'
as $function$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord para denunciar.';
  end if;
  if p_motivo not in ('golpe', 'ofensivo', 'spam', 'proibido', 'outro') then
    raise exception 'dados_invalidos' using detail = 'Escolha o motivo.';
  end if;
  if not exists (select 1 from public.mural_posts m where m.id = p_post
                 and public.mural_pode_ver(m.status, m.oculto, m.encerrado_em, m.expires_at, m.visibilidade, m.visivel_cargos, m.autor_id)) then
    raise exception 'post_nao_encontrado' using detail = 'Anúncio não encontrado.';
  end if;
  insert into public.mural_denuncias (post_id, denunciante_id, motivo, texto)
  values (p_post, v_uid, p_motivo, nullif(left(btrim(coalesce(p_texto, '')), 500), ''))
  on conflict (post_id, denunciante_id) do update
    set motivo = excluded.motivo, texto = excluded.texto, status = 'aberta', created_at = now();
end $function$;

-- acao: 'remover' (status removido), 'avisar' (nota para a staff sobre o autor),
-- 'suspender' (p_horas), 'descartar'.
create or replace function public.mural_denuncia_resolver(p_denuncia bigint, p_acao text, p_horas integer default null, p_nota text default null)
returns void language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_d public.mural_denuncias%rowtype;
  v_autor uuid;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff resolve denúncias.';
  end if;
  select * into v_d from public.mural_denuncias where id = p_denuncia for update;
  if not found then
    raise exception 'nao_encontrado' using detail = 'Denúncia não encontrada.';
  end if;
  select autor_id into v_autor from public.mural_posts where id = v_d.post_id;
  if p_acao = 'remover' then
    update public.mural_posts set status = 'removido', moderado_por = auth.uid() where id = v_d.post_id;
  elsif p_acao = 'suspender' then
    if p_horas is null or p_horas not between 1 and 8760 then
      raise exception 'dados_invalidos' using detail = 'Informe a suspensão em horas (1 a 8760).';
    end if;
    insert into public.mural_suspensoes (jogador_id, ate, motivo, por)
    values (v_autor, now() + make_interval(hours => p_horas), coalesce(p_nota, v_d.motivo), auth.uid())
    on conflict (jogador_id) do update set ate = excluded.ate, motivo = excluded.motivo, por = excluded.por, created_at = now();
  elsif p_acao = 'avisar' then
    insert into public.player_notes (jogador_id, texto, tipo, status, autor_id)
    values (v_autor, left('Aviso do mural: ' || coalesce(p_nota, v_d.motivo), 300), 'mural', 'pendente', auth.uid());
  elsif p_acao <> 'descartar' then
    raise exception 'dados_invalidos' using detail = 'Ação inválida.';
  end if;
  update public.mural_denuncias
     set status = case when p_acao = 'descartar' then 'descartada' else 'resolvida' end,
         acao = p_acao, resolvido_por = auth.uid(), resolvido_em = now()
   where id = p_denuncia;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (auth.uid(), 'mural_denuncia_' || p_acao, 'mural_denuncias', p_denuncia::text,
          jsonb_build_object('post', v_d.post_id, 'horas', p_horas));
end $function$;

create or replace function public.mural_config_salvar(p jsonb)
returns void language plpgsql security definer set search_path to 'public'
as $function$
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff configura o mural.';
  end if;
  update public.mural_config set
    limite_ativos_por_player = coalesce((p ->> 'limite_ativos_por_player')::int, limite_ativos_por_player),
    sem_limite_so_staff = coalesce((p ->> 'sem_limite_so_staff')::boolean, sem_limite_so_staff),
    max_imagens = coalesce((p ->> 'max_imagens')::int, max_imagens),
    convite_troca_min = coalesce((p ->> 'convite_troca_min')::int, convite_troca_min),
    troca_desconexao_seg = coalesce((p ->> 'troca_desconexao_seg')::int, troca_desconexao_seg),
    max_trocas_abertas = coalesce((p ->> 'max_trocas_abertas')::int, max_trocas_abertas),
    updated_at = now()
  where id;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (auth.uid(), 'mural_config', 'mural_config', 'true', p);
end $function$;

-- Permissões: funções que escrevem só para logados; listagem de órfãs só service_role.
revoke all on function public.mural_publicar_v3(jsonb) from public, anon;
grant execute on function public.mural_publicar_v3(jsonb) to authenticated;
revoke all on function public.mural_editar_v3(bigint, jsonb) from public, anon;
grant execute on function public.mural_editar_v3(bigint, jsonb) to authenticated;
revoke all on function public.mural_encerrar(bigint) from public, anon;
grant execute on function public.mural_encerrar(bigint) to authenticated;
revoke all on function public.mural_staff_ocultar(bigint, boolean) from public, anon;
grant execute on function public.mural_staff_ocultar(bigint, boolean) to authenticated;
revoke all on function public.mural_imagens_definir(bigint, text[]) from public, anon;
grant execute on function public.mural_imagens_definir(bigint, text[]) to authenticated;
revoke all on function public.mural_denunciar(bigint, text, text) from public, anon;
grant execute on function public.mural_denunciar(bigint, text, text) to authenticated;
revoke all on function public.mural_denuncia_resolver(bigint, text, integer, text) from public, anon;
grant execute on function public.mural_denuncia_resolver(bigint, text, integer, text) to authenticated;
revoke all on function public.mural_config_salvar(jsonb) from public, anon;
grant execute on function public.mural_config_salvar(jsonb) to authenticated;
revoke all on function public.staff_item_negociavel(bigint, boolean) from public, anon;
grant execute on function public.staff_item_negociavel(bigint, boolean) to authenticated;
revoke all on function public.mural_imagens_orfas(integer) from public, anon, authenticated;
revoke all on function public.mural_imagens_marcar_apagadas(bigint[]) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 11) pg_cron: a cada hora, anúncio vencido vira 'apagado' (some do site, a
--     linha fica). Roda dentro do banco, sem gastar CPU do Worker.
-- ---------------------------------------------------------------------------
select cron.unschedule(jobid) from cron.job where jobname = 'mural_expirar_posts';
select cron.schedule('mural_expirar_posts', '7 * * * *',
  $$update public.mural_posts set status = 'apagado'
     where status = 'publicado' and expires_at is not null and expires_at <= now()$$);
