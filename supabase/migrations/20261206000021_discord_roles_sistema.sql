-- =====================================================================
-- Loja SW3 — 0021: Sistema completo de cargos do Discord, sincronização,
-- desbloqueio de fichas/recursos e governança administrativa.
--
-- Estritamente aditiva: não apaga nem sobrescreve dados existentes.
-- Importação 100% idempotente de todos os 246 cargos do servidor.
-- =====================================================================

-- ---------- 1. Extensão não destrutiva de public.profiles ----------
alter table public.profiles
  add column if not exists last_login_at timestamptz,
  add column if not exists last_role_sync_at timestamptz,
  add column if not exists guild_membership_status text not null default 'unknown'
    check (guild_membership_status in ('member', 'not_member', 'unknown', 'sync_error')),
  add column if not exists role_sync_stale boolean not null default false;

create index if not exists profiles_discord_id_idx on public.profiles (discord_id)
  where discord_id is not null;

-- ---------- 2. Catálogo oficial de cargos (discord_roles) ----------
create table if not exists public.discord_roles (
  discord_role_id     text primary key check (discord_role_id ~ '^[0-9]{15,25}$'),
  guild_id            text not null default 'default',
  name                text not null,
  display_name        text not null,
  category            text not null,
  functional_category text not null default 'nao_classificado',
  is_separator        boolean not null default false,
  is_active           boolean not null default true,
  source_order        integer not null,
  metadata            jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists discord_roles_order_idx on public.discord_roles (source_order asc);
create index if not exists discord_roles_category_idx on public.discord_roles (category, functional_category);
create index if not exists discord_roles_active_idx on public.discord_roles (is_active) where is_active;

drop trigger if exists discord_roles_updated on public.discord_roles;
create trigger discord_roles_updated before update on public.discord_roles
  for each row execute function public.set_updated_at();

-- ---------- 3. Cargos reais possuídos por cada jogador (user_roles) ----------
create table if not exists public.user_roles (
  user_id          uuid not null references public.profiles (id) on delete cascade,
  discord_role_id  text not null references public.discord_roles (discord_role_id) on delete cascade,
  assigned_at      timestamptz not null default now(),
  last_verified_at timestamptz not null default now(),
  primary key (user_id, discord_role_id)
);

create index if not exists user_roles_role_idx on public.user_roles (discord_role_id);
create index if not exists user_roles_verified_idx on public.user_roles (user_id, last_verified_at desc);

-- ---------- 4. Associações cargo → recurso/ficha/permissão (role_unlocks) ----------
create table if not exists public.role_unlocks (
  id                bigint generated always as identity primary key,
  discord_role_id   text not null references public.discord_roles (discord_role_id) on delete cascade,
  resource_type     text not null check (char_length(resource_type) between 2 and 40),
  resource_id       text not null check (char_length(resource_id) between 2 and 120),
  permission_type   text not null default 'access' check (char_length(permission_type) between 2 and 40),
  requirement_group text not null default 'default' check (char_length(requirement_group) between 1 and 40),
  requirement_mode  text not null default 'any' check (requirement_mode in ('any', 'all')),
  is_active         boolean not null default true,
  notes             text check (notes is null or char_length(notes) <= 300),
  created_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (discord_role_id, resource_type, resource_id, permission_type, requirement_group)
);

create index if not exists role_unlocks_resource_idx on public.role_unlocks (resource_type, resource_id) where is_active;
create index if not exists role_unlocks_role_idx on public.role_unlocks (discord_role_id) where is_active;

drop trigger if exists role_unlocks_updated on public.role_unlocks;
create trigger role_unlocks_updated before update on public.role_unlocks
  for each row execute function public.set_updated_at();

-- Bloqueia no próprio banco qualquer tentativa de dar permissão funcional a separadores.
create or replace function public.impedir_unlock_em_separador()
returns trigger language plpgsql as $$
declare v_sep boolean;
begin
  select is_separator into v_sep from public.discord_roles where discord_role_id = new.discord_role_id;
  if coalesce(v_sep, false) then
    raise exception 'separador_sem_permissao'
      using detail = 'Cargos separadores de categoria não podem receber permissões funcionais.';
  end if;
  return new;
end $$;

drop trigger if exists role_unlocks_no_separator on public.role_unlocks;
create trigger role_unlocks_no_separator before insert or update on public.role_unlocks
  for each row execute function public.impedir_unlock_em_separador();

-- ---------- 5. Histórico de sincronização (sem tokens ou segredos) ----------
create table if not exists public.role_sync_history (
  id                      bigint generated always as identity primary key,
  user_id                 uuid not null references public.profiles (id) on delete cascade,
  added_role_ids          text[] not null default '{}',
  removed_role_ids        text[] not null default '{}',
  unknown_role_ids        text[] not null default '{}',
  source                  text not null check (source in ('login', 'profile_auto', 'manual', 'protected_action', 'periodic', 'bot_webhook')),
  status                  text not null check (status in ('success', 'not_member', 'token_expired', 'discord_error', 'rate_limited', 'config_error')),
  guild_membership_status text not null default 'unknown',
  detail                  text check (detail is null or char_length(detail) <= 300),
  synced_at               timestamptz not null default now()
);

create index if not exists role_sync_history_user_idx on public.role_sync_history (user_id, synced_at desc);
create index if not exists role_sync_history_date_idx on public.role_sync_history (synced_at desc);

-- ---------- 6. Cofre cifrado de tokens OAuth2 (exclusivo service_role) ----------
create table if not exists public.discord_oauth_tokens (
  user_id                 uuid primary key references public.profiles (id) on delete cascade,
  discord_id              text not null unique,
  encrypted_access_token  text not null,
  encrypted_refresh_token text,
  scopes                  text not null,
  expires_at              timestamptz not null,
  updated_at              timestamptz not null default now()
);

drop trigger if exists discord_oauth_tokens_updated on public.discord_oauth_tokens;
create trigger discord_oauth_tokens_updated before update on public.discord_oauth_tokens
  for each row execute function public.set_updated_at();

-- ---------- 7. Configuração global do motor de cargos (singleton) ----------
create table if not exists public.role_system_config (
  id                           boolean primary key default true check (id),
  hp_chakra_conflict_policy    text not null default 'highest'
    check (hp_chakra_conflict_policy in ('highest', 'lowest', 'latest', 'manual')),
  dojutsu_cascade_lower_stages boolean not null default false,
  sync_ttl_seconds             integer not null default 300 check (sync_ttl_seconds between 30 and 86400),
  updated_at                   timestamptz not null default now()
);

insert into public.role_system_config (id) values (true) on conflict (id) do nothing;

-- ---------- 8. Segurança RLS ----------
alter table public.discord_roles enable row level security;
alter table public.user_roles enable row level security;
alter table public.role_unlocks enable row level security;
alter table public.role_sync_history enable row level security;
alter table public.discord_oauth_tokens enable row level security;
alter table public.role_system_config enable row level security;

-- Catálogo de cargos é leitura pública (não representa posse); escrita só service_role.
drop policy if exists discord_roles_select_public on public.discord_roles;
create policy discord_roles_select_public on public.discord_roles
  for select using (true);

-- user_roles: jogador só vê os próprios cargos; staff vê todos; escrita apenas backend/service_role.
drop policy if exists user_roles_select_own_or_staff on public.user_roles;
create policy user_roles_select_own_or_staff on public.user_roles
  for select to authenticated using (user_id = auth.uid() or public.is_staff());

-- role_unlocks: leitura para autenticados; escrita apenas via backend validado (service_role).
drop policy if exists role_unlocks_select_auth on public.role_unlocks;
create policy role_unlocks_select_auth on public.role_unlocks
  for select to authenticated using (true);

-- role_sync_history: jogador vê o próprio histórico; staff vê todos.
drop policy if exists role_sync_history_select_own_or_staff on public.role_sync_history;
create policy role_sync_history_select_own_or_staff on public.role_sync_history
  for select to authenticated using (user_id = auth.uid() or public.is_staff());

-- role_system_config: leitura autenticada; escrita apenas backend/service_role.
drop policy if exists role_system_config_select_auth on public.role_system_config;
create policy role_system_config_select_auth on public.role_system_config
  for select to authenticated using (true);

-- Tokens OAuth2 cifrados: NENHUM acesso direto para anon ou authenticated.
revoke all on public.discord_oauth_tokens from public, anon, authenticated;
revoke insert, update, delete on public.discord_roles from public, anon, authenticated;
revoke insert, update, delete on public.user_roles from public, anon, authenticated;
revoke insert, update, delete on public.role_unlocks from public, anon, authenticated;
revoke insert, update, delete on public.role_sync_history from public, anon, authenticated;
revoke insert, update, delete on public.role_system_config from public, anon, authenticated;

-- ---------- 9. Importação idempotente dos 246 cargos ----------
insert into public.discord_roles (
  discord_role_id, guild_id, name, display_name, category,
  functional_category, is_separator, is_active, source_order, metadata
) values
  ('1134284885595537422', 'default', 'Xenon', 'Xenon', 'Bots', 'bot', false, true, 1, '{"hide_from_character_profile":true}'::jsonb),
  ('1579115580345159822', 'default', 'Iro', 'Iro', 'Bots', 'bot', false, true, 2, '{"hide_from_character_profile":true}'::jsonb),
  ('1134285162738372731', 'default', '《DONO》', 'DONO', 'Administração e Staff', 'administracao', false, true, 3, '{"admin_tier":"dono","hide_from_character_profile":true}'::jsonb),
  ('1134285163463983177', 'default', '《ADM》', 'ADM', 'Administração e Staff', 'administracao', false, true, 4, '{"admin_tier":"adm","hide_from_character_profile":true}'::jsonb),
  ('1134285166848790569', 'default', '《Mod》', 'Mod', 'Administração e Staff', 'administracao', false, true, 5, '{"admin_tier":"mod","hide_from_character_profile":true}'::jsonb),
  ('1134285397757792286', 'default', '《:pensive:Doguinho da Staff:ok_hand:》', 'Doguinho da Staff', 'Administração e Staff', 'nao_classificado', false, true, 6, '{"ambiguous":true}'::jsonb),
  ('1134285167947698237', 'default', '《:robot:Bot:robot:》', 'Bot', 'Bots', 'bot', false, true, 7, '{"hide_from_character_profile":true}'::jsonb),
  ('1134285168903987311', 'default', '《Branco》', 'Branco', 'Cores', 'cosmetico', false, true, 8, '{"hide_from_character_profile":true}'::jsonb),
  ('1134285169768022106', 'default', '《Vermelho》', 'Vermelho', 'Cores', 'cosmetico', false, true, 9, '{"hide_from_character_profile":true}'::jsonb),
  ('1134285170581721260', 'default', '《azul》', 'azul', 'Cores', 'cosmetico', false, true, 10, '{"hide_from_character_profile":true}'::jsonb),
  ('1145441627389820989', 'default', '《azul clarinho》', 'azul clarinho', 'Cores', 'cosmetico', false, true, 11, '{"hide_from_character_profile":true}'::jsonb),
  ('1134285171370233987', 'default', '《Amarelo》', 'Amarelo', 'Cores', 'cosmetico', false, true, 12, '{"hide_from_character_profile":true}'::jsonb),
  ('1134285173039575171', 'default', '《Verde》', 'Verde', 'Cores', 'cosmetico', false, true, 13, '{"hide_from_character_profile":true}'::jsonb),
  ('1134285174327214100', 'default', '《Marrom》', 'Marrom', 'Cores', 'cosmetico', false, true, 14, '{"hide_from_character_profile":true}'::jsonb),
  ('1134285175451303936', 'default', '《Roxo》', 'Roxo', 'Cores', 'cosmetico', false, true, 15, '{"hide_from_character_profile":true}'::jsonb),
  ('1134285177024151682', 'default', '《Laranja》', 'Laranja', 'Cores', 'cosmetico', false, true, 16, '{"hide_from_character_profile":true}'::jsonb),
  ('1134285178127274185', 'default', '《Preto》', 'Preto', 'Cores', 'cosmetico', false, true, 17, '{"hide_from_character_profile":true}'::jsonb),
  ('1134285179310059520', 'default', '━━━━▣━━◤Kage◢━━▣━━━━━', 'Kage', 'Kage', 'separador', true, true, 18, '{"separator_for":"Kage"}'::jsonb),
  ('1134285180576747591', 'default', '《:fire:Hokage》', 'Hokage', 'Kage', 'kage', false, true, 19, '{}'::jsonb),
  ('1134285181973446696', 'default', '《:hourglass_flowing_sand:Kazekage》', 'Kazekage', 'Kage', 'kage', false, true, 20, '{}'::jsonb),
  ('1134285182879399948', 'default', '《:partly_sunny:Mizukage》', 'Mizukage', 'Kage', 'kage', false, true, 21, '{}'::jsonb),
  ('1134285183449837589', 'default', '《:cloud:Raikage》', 'Raikage', 'Kage', 'kage', false, true, 22, '{}'::jsonb),
  ('1134285184938811432', 'default', '《⛰Tsuchikage》', 'Tsuchikage', 'Kage', 'kage', false, true, 23, '{}'::jsonb),
  ('1134285186192916520', 'default', '━━━━▣━━◤Clã◢━━▣━━━━━', 'Clã', 'Clã', 'separador', true, true, 24, '{"separator_for":"Clã"}'::jsonb),
  ('1134285187014987777', 'default', '《:crown:Otsutsuki:crown:》', 'Otsutsuki', 'Clã', 'cla', false, true, 25, '{}'::jsonb),
  ('1134285189342838898', 'default', '《:cloud:Uzumaki:cloud:》', 'Uzumaki', 'Clã', 'cla', false, true, 26, '{}'::jsonb),
  ('1134285190458511491', 'default', '《:fire:Uchiha:fire:》', 'Uchiha', 'Clã', 'cla', false, true, 27, '{}'::jsonb),
  ('1134285199014899884', 'default', '《:zap:Namikaze:zap:》', 'Namikaze', 'Clã', 'cla', false, true, 28, '{}'::jsonb),
  ('1134285191335137381', 'default', '《:cyclone:Hyuuga:cyclone:》', 'Hyuuga', 'Clã', 'cla', false, true, 29, '{}'::jsonb),
  ('1134285192157204560', 'default', '《:grinning:Haruno:rage:》', 'Haruno', 'Clã', 'cla', false, true, 30, '{}'::jsonb),
  ('1134285193142866041', 'default', '《:dromedary_camel:Kazekage:dromedary_camel:》', 'Kazekage', 'Clã', 'cla', false, true, 31, '{}'::jsonb),
  ('1134285193881067654', 'default', '《:seedling:Senju:seedling:》', 'Senju', 'Clã', 'cla', false, true, 32, '{}'::jsonb),
  ('1134285195030315138', 'default', '《:punch_tone1:might/maito:punch_tone1:》', 'might/maito', 'Clã', 'cla', false, true, 33, '{}'::jsonb),
  ('1134285196137607238', 'default', '《⚔Hatake⚔》', 'Hatake', 'Clã', 'cla', false, true, 34, '{}'::jsonb),
  ('1134285197085515809', 'default', '《:punch:Lee:punch:》', 'Lee', 'Clã', 'cla', false, true, 35, '{}'::jsonb),
  ('1134285199916671068', 'default', '《:snake:hebi:snake:》', 'hebi', 'Clã', 'cla', false, true, 36, '{}'::jsonb),
  ('1134285200784900116', 'default', '《:bee:Kamizuru:bee:》', 'Kamizuru', 'Clã', 'cla', false, true, 37, '{}'::jsonb),
  ('1134285201858637874', 'default', '《:lady_beetle:Aburame:lady_beetle:》', 'Aburame', 'Clã', 'cla', false, true, 38, '{}'::jsonb),
  ('1134285203154677770', 'default', '《:dolls:Terumi:dolls:》', 'Terumi', 'Clã', 'cla', false, true, 39, '{}'::jsonb),
  ('1134285204010320032', 'default', '《:meat_on_bone:Akimichi:meat_on_bone:》', 'Akimichi', 'Clã', 'cla', false, true, 40, '{}'::jsonb),
  ('1134285204844974183', 'default', '《:dog:inuzuka:dog:》', 'inuzuka', 'Clã', 'cla', false, true, 41, '{}'::jsonb),
  ('1134285205943898234', 'default', '《:gorilla:Sarutobi:gorilla:》', 'Sarutobi', 'Clã', 'cla', false, true, 42, '{}'::jsonb),
  ('1134285207126675528', 'default', '《:hole:Nara:hole:》', 'Nara', 'Clã', 'cla', false, true, 43, '{}'::jsonb),
  ('1134285208301076520', 'default', '《☠Kaguya☠》', 'Kaguya', 'Clã', 'cla', false, true, 44, '{}'::jsonb),
  ('1134285209118982255', 'default', '《:cross:Seguidor de Jashin:cross:》', 'Seguidor de Jashin', 'Clã', 'cla', false, true, 45, '{}'::jsonb),
  ('1134285210146590740', 'default', '《:boom:Bakurei:boom:》', 'Bakurei', 'Clã', 'cla', false, true, 46, '{}'::jsonb),
  ('1134285211090305054', 'default', '《:blossom:yamanaka:blossom:》', 'yamanaka', 'Clã', 'cla', false, true, 47, '{}'::jsonb),
  ('1134285212193407048', 'default', '《:shark:Hoshigaki:shark:》', 'Hoshigaki', 'Clã', 'cla', false, true, 48, '{}'::jsonb),
  ('1134285213971775488', 'default', '《:scorpion:akasuna:scorpion:》', 'akasuna', 'Clã', 'cla', false, true, 49, '{}'::jsonb),
  ('1134285214730965104', 'default', '《:dash:kamaitachi:dash:》', 'kamaitachi', 'Clã', 'cla', false, true, 50, '{}'::jsonb),
  ('1134285215855038495', 'default', '《:syringe:Chinoike:syringe:》', 'Chinoike', 'Clã', 'cla', false, true, 51, '{}'::jsonb),
  ('1134285216899412080', 'default', '《❄Yuki❄》', 'Yuki', 'Clã', 'cla', false, true, 52, '{}'::jsonb),
  ('1134285218900082739', 'default', '《:droplet:hozuki:droplet:》', 'hozuki', 'Clã', 'cla', false, true, 53, '{}'::jsonb),
  ('1134285219868987392', 'default', '《:bow_and_arrow:mitsash:bow_and_arrow:i》', 'mitsashi', 'Clã', 'cla', false, true, 54, '{}'::jsonb),
  ('1134285220724617366', 'default', '《:dagger:Momoshi:dagger:》', 'Momoshi', 'Clã', 'cla', false, true, 55, '{}'::jsonb),
  ('1138581674754584636', 'default', '《:eye:kurama:eye:》', 'kurama', 'Clã', 'cla', false, true, 56, '{}'::jsonb),
  ('1134285221735448638', 'default', '《:japanese_ogre:Clã de Jūgo:japanese_ogre:》', 'Clã de Jūgo', 'Clã', 'cla', false, true, 57, '{}'::jsonb),
  ('1134285223706755083', 'default', '《:gem:fuuma:gem:》', 'fuuma', 'Clã', 'cla', false, true, 58, '{}'::jsonb),
  ('1134285224902144060', 'default', '《☦shiin☦》', 'shiin', 'Clã', 'cla', false, true, 59, '{}'::jsonb),
  ('1134285226789584916', 'default', '《:fish:suikazan:fish:》', 'suikazan', 'Clã', 'cla', false, true, 60, '{}'::jsonb),
  ('1134285227649404948', 'default', '《:head_bandage:shimura:head_bandage:》', 'shimura', 'Clã', 'cla', false, true, 61, '{}'::jsonb),
  ('1134285228559577108', 'default', '《:man_supervillain:watari ninja:man_supervillain:》', 'watari ninja', 'Clã', 'cla', false, true, 62, '{}'::jsonb),
  ('1134285229415215155', 'default', '《:boom:tsuchigumo:boom:》', 'tsuchigumo', 'Clã', 'cla', false, true, 63, '{}'::jsonb),
  ('1162164771181830235', 'default', '《:dragon_face: Kenichi :dragon_face:》', 'Kenichi', 'Clã', 'cla', false, true, 64, '{}'::jsonb),
  ('1134285230010798132', 'default', '《:test_tube:Amagiri:test_tube:》', 'Amagiri', 'Clã', 'cla', false, true, 65, '{}'::jsonb),
  ('1134285233009737879', 'default', '《⛈otenki⛈》', 'otenki', 'Clã', 'cla', false, true, 66, '{}'::jsonb),
  ('1134285409124364329', 'default', '《:diamond_shape_with_a_dot_inside: Gura :diamond_shape_with_a_dot_inside: 》', 'Gura', 'Clã', 'cla', false, true, 67, '{}'::jsonb),
  ('1134285235069145218', 'default', '《:dragon_face:clã ryu:dragon_face:》', 'clã ryu', 'Clã', 'cla', false, true, 68, '{}'::jsonb),
  ('1134285235857662136', 'default', '《:man_health_worker:rinha :man_health_worker:》', 'rinha', 'Clã', 'cla', false, true, 69, '{}'::jsonb),
  ('1134285237019488408', 'default', '《:teddy_bear:shirogane:teddy_bear:》', 'shirogane', 'Clã', 'cla', false, true, 70, '{}'::jsonb),
  ('1134285238059663490', 'default', '《:wolf:tenro:wolf:》', 'tenro', 'Clã', 'cla', false, true, 71, '{}'::jsonb),
  ('1134285198142476339', 'default', '《:herb:Nōgyō:herb:》', 'Nōgyō', 'Clã', 'cla', false, true, 72, '{}'::jsonb),
  ('1134285238726574151', 'default', '《:fire:Takibi:fire:》', 'Takibi', 'Clã', 'cla', false, true, 73, '{}'::jsonb),
  ('1134285240060354580', 'default', '《:notes: Chinjao :notes:》', 'Chinjao', 'Clã', 'cla', false, true, 74, '{}'::jsonb),
  ('1134285241058590810', 'default', '《:spades: Isao :spades:》', 'Isao', 'Clã', 'cla', false, true, 75, '{}'::jsonb),
  ('1134285408268718140', 'default', '《:wheel_of_dharma: Dharma :wheel_of_dharma:》', 'Dharma', 'Clã', 'cla', false, true, 76, '{}'::jsonb),
  ('1134285242090389675', 'default', '━━━━▣━━◤Cargos ninja◢━━▣━━━━━', 'Cargos ninja', 'Cargos ninja', 'separador', true, true, 77, '{"separator_for":"Cargos ninja"}'::jsonb),
  ('1134285243331903538', 'default', '《Estudante da academia》', 'Estudante da academia', 'Cargos ninja', 'patente', false, true, 78, '{}'::jsonb),
  ('1134285244346929233', 'default', '《Gennin》', 'Gennin', 'Cargos ninja', 'patente', false, true, 79, '{}'::jsonb),
  ('1134285245114499073', 'default', '《Chunnin》', 'Chunnin', 'Cargos ninja', 'patente', false, true, 80, '{}'::jsonb),
  ('1134285247027085454', 'default', '《Jounnin》', 'Jounnin', 'Cargos ninja', 'patente', false, true, 81, '{}'::jsonb),
  ('1134285247962423356', 'default', '《Jounnin de elite》', 'Jounnin de elite', 'Cargos ninja', 'patente', false, true, 82, '{}'::jsonb),
  ('1134285249862443048', 'default', '《Anbu》', 'Anbu', 'Cargos ninja', 'patente', false, true, 83, '{}'::jsonb),
  ('1134285250516750388', 'default', '《Capitão Anbu》', 'Capitão Anbu', 'Cargos ninja', 'patente', false, true, 84, '{}'::jsonb),
  ('1134285251846352906', 'default', '《Nukenin Procurado》', 'Nukenin Procurado', 'Cargos ninja', 'patente', false, true, 85, '{}'::jsonb),
  ('1134285252957847672', 'default', '《Renegado》', 'Renegado', 'Cargos ninja', 'patente', false, true, 86, '{}'::jsonb),
  ('1134285254035767326', 'default', '━━━━▣━━◤Afiliação◢━━▣━━━━━', 'Afiliação', 'Afiliação', 'separador', true, true, 87, '{"separator_for":"Afiliação"}'::jsonb),
  ('1134285256523001877', 'default', '《:eye:Kamakuri:eye:》', 'Kamakuri', 'Afiliação', 'afiliacao', false, true, 88, '{}'::jsonb),
  ('1162522116797780098', 'default', '《:cloud:Akatsuki:cloud:》', 'Akatsuki', 'Afiliação', 'afiliacao', false, true, 89, '{}'::jsonb),
  ('1134285257827430400', 'default', '━━━━▣━━◤Especialidade◢━━▣━━━━━', 'Especialidade', 'Especialidade', 'separador', true, true, 90, '{"separator_for":"Especialidade"}'::jsonb),
  ('1134285258888589323', 'default', '《Taijutsu》', 'Taijutsu', 'Especialidade', 'especialidade', false, true, 91, '{}'::jsonb),
  ('1134285260486615050', 'default', '《Ninjutsu》', 'Ninjutsu', 'Especialidade', 'especialidade', false, true, 92, '{}'::jsonb),
  ('1134285261069635605', 'default', '《Genjutsu》', 'Genjutsu', 'Especialidade', 'especialidade', false, true, 93, '{}'::jsonb),
  ('1134285262726385795', 'default', '《Kinjutsu》', 'Kinjutsu', 'Especialidade', 'especialidade', false, true, 94, '{}'::jsonb),
  ('1134285264269881506', 'default', '《Jutsu médico》', 'Jutsu médico', 'Especialidade', 'especialidade', false, true, 95, '{}'::jsonb),
  ('1134285265305870458', 'default', '《Marionetes》', 'Marionetes', 'Especialidade', 'especialidade', false, true, 96, '{}'::jsonb),
  ('1137782250818261053', 'default', '《Kenjutsu》', 'Kenjutsu', 'Especialidade', 'especialidade', false, true, 97, '{}'::jsonb),
  ('1134285266610298950', 'default', '《Sharingan 1》', 'Sharingan 1', 'Dōjutsus', 'dojutsu', false, true, 98, '{"family":"sharingan","stage":1,"original_section":"Especialidade"}'::jsonb),
  ('1134285267658887269', 'default', '《Sharingan 2》', 'Sharingan 2', 'Dōjutsus', 'dojutsu', false, true, 99, '{"family":"sharingan","stage":2,"original_section":"Especialidade"}'::jsonb),
  ('1134285268858458112', 'default', '《Sharingan 3》', 'Sharingan 3', 'Dōjutsus', 'dojutsu', false, true, 100, '{"family":"sharingan","stage":3,"original_section":"Especialidade"}'::jsonb),
  ('1134285269953167360', 'default', '《Mangekyou》', 'Mangekyou', 'Dōjutsus', 'dojutsu', false, true, 101, '{"family":"mangekyou","stage":4,"original_section":"Especialidade"}'::jsonb),
  ('1134285270922051664', 'default', '《Mangekyou Eterno》', 'Mangekyou Eterno', 'Dōjutsus', 'dojutsu', false, true, 102, '{"family":"mangekyou_eterno","stage":5,"original_section":"Especialidade"}'::jsonb),
  ('1134285271903510640', 'default', '《Byakugan》', 'Byakugan', 'Dōjutsus', 'dojutsu', false, true, 103, '{"family":"byakugan","stage":1,"original_section":"Especialidade"}'::jsonb),
  ('1134285273841283164', 'default', '《Rinnegan》', 'Rinnegan', 'Dōjutsus', 'dojutsu', false, true, 104, '{"family":"rinnegan","stage":1,"original_section":"Especialidade"}'::jsonb),
  ('1134285274898239658', 'default', '《Rinnegan 6 tomoes》', 'Rinnegan 6 tomoes', 'Dōjutsus', 'dojutsu', false, true, 105, '{"family":"rinnegan_6_tomoes","stage":2,"original_section":"Especialidade"}'::jsonb),
  ('1134285275779043359', 'default', '《Jogan》', 'Jogan', 'Dōjutsus', 'dojutsu', false, true, 106, '{"family":"jogan","stage":1,"original_section":"Especialidade"}'::jsonb),
  ('1134285276806656051', 'default', '《Tenseigan》', 'Tenseigan', 'Dōjutsus', 'dojutsu', false, true, 107, '{"family":"tenseigan","stage":1,"original_section":"Especialidade"}'::jsonb),
  ('1134285278601826397', 'default', '《Ketsuryugan》', 'Ketsuryugan', 'Dōjutsus', 'dojutsu', false, true, 108, '{"family":"ketsuryugan","stage":1,"original_section":"Especialidade"}'::jsonb),
  ('1134285279486820402', 'default', '《Tsukuyomi》', 'Tsukuyomi', 'Dōjutsus', 'dojutsu', false, true, 109, '{"family":"mangekyou_habilidade","technique":"tsukuyomi","original_section":"Especialidade"}'::jsonb),
  ('1134285280417951836', 'default', '《Kagutsuchi》', 'Kagutsuchi', 'Dōjutsus', 'dojutsu', false, true, 110, '{"family":"mangekyou_habilidade","technique":"kagutsuchi","original_section":"Especialidade"}'::jsonb),
  ('1134285281273597992', 'default', '《Kamui》', 'Kamui', 'Dōjutsus', 'dojutsu', false, true, 111, '{"family":"mangekyou_habilidade","technique":"kamui","original_section":"Especialidade"}'::jsonb),
  ('1134285282116644924', 'default', '《Kotoamatsukami》', 'Kotoamatsukami', 'Dōjutsus', 'dojutsu', false, true, 112, '{"family":"mangekyou_habilidade","technique":"kotoamatsukami","original_section":"Especialidade"}'::jsonb),
  ('1398510506809102346', 'default', '《Ki》', 'Ki', 'Especialidade', 'tecnica_especial', false, true, 113, '{}'::jsonb),
  ('1398510888524189696', 'default', '《8 Portões Internos》', '8 Portões Internos', 'Especialidade', 'tecnica_especial', false, true, 114, '{}'::jsonb),
  ('1398511189465632809', 'default', '《7 Portões Celestiais》', '7 Portões Celestiais', 'Especialidade', 'tecnica_especial', false, true, 115, '{}'::jsonb),
  ('1134285283458818078', 'default', '━━━━▣━━◤Sennin◢━━▣━━━━━', 'Sennin', 'Sennin', 'separador', true, true, 116, '{"separator_for":"Sennin"}'::jsonb),
  ('1134285285656641586', 'default', '《:evergreen_tree:Sannin da Madeira:evergreen_tree:》', 'Sannin da Madeira', 'Sennin', 'sennin', false, true, 117, '{}'::jsonb),
  ('1134285286281584742', 'default', '《:snail:Sannin da lesma:snail:》', 'Sannin da lesma', 'Sennin', 'sennin', false, true, 118, '{}'::jsonb),
  ('1134285287476965416', 'default', '《:frog:Sannin do sapo:frog:》', 'Sannin do sapo', 'Sennin', 'sennin', false, true, 119, '{}'::jsonb),
  ('1134285288194183209', 'default', '《:snake:Sannin da cobra:snake:》', 'Sannin da cobra', 'Sennin', 'sennin', false, true, 120, '{}'::jsonb),
  ('1144031689505513492', 'default', '《:monkey: sennin de macacos :monkey_face:》', 'sennin de macacos', 'Sennin', 'sennin', false, true, 121, '{}'::jsonb),
  ('1134285293374148698', 'default', '━━━━▣━━◤Jinchuurik◢━━▣━━━━━', 'Jinchuurik', 'Jinchuuriki', 'separador', true, true, 122, '{"separator_for":"Jinchuuriki"}'::jsonb),
  ('1134285294351425646', 'default', '《:rabbit:Tsusagi 0 caudas:rabbit:》', 'Tsusagi 0 caudas', 'Jinchuuriki', 'jinchuuriki', false, true, 123, '{"bijuu":"Tsusagi","tails":0}'::jsonb),
  ('1134285295978815568', 'default', '《⌛️Shukaku 1 cauda⌛️》', 'Shukaku 1 cauda', 'Jinchuuriki', 'jinchuuriki', false, true, 124, '{"bijuu":"Shukaku","tails":1}'::jsonb),
  ('1134285297622974525', 'default', '《:blue_circle:Matatabi 2 caudas:blue_circle:》', 'Matatabi 2 caudas', 'Jinchuuriki', 'jinchuuriki', false, true, 125, '{"bijuu":"Matatabi","tails":2}'::jsonb),
  ('1134285299002916925', 'default', '《:turtle:Isobu 3 caudas:turtle:》', 'Isobu 3 caudas', 'Jinchuuriki', 'jinchuuriki', false, true, 126, '{"bijuu":"Isobu","tails":3}'::jsonb),
  ('1134285299854360647', 'default', '《:gorilla:Son Goku 4 caudas:gorilla:》', 'Son Goku 4 caudas', 'Jinchuuriki', 'jinchuuriki', false, true, 127, '{"bijuu":"Son Goku","tails":4}'::jsonb),
  ('1134285300621901886', 'default', '《:horse:Kokuo 5 caudas:horse:》', 'Kokuo 5 caudas', 'Jinchuuriki', 'jinchuuriki', false, true, 128, '{"bijuu":"Kokuo","tails":5}'::jsonb),
  ('1134285302257696778', 'default', '《:snail:Saiken 6 caudas:snail:》', 'Saiken 6 caudas', 'Jinchuuriki', 'jinchuuriki', false, true, 129, '{"bijuu":"Saiken","tails":6}'::jsonb),
  ('1134285303583080589', 'default', '《:butterfly:Chomei 7 caudas:butterfly:》', 'Chomei 7 caudas', 'Jinchuuriki', 'jinchuuriki', false, true, 130, '{"bijuu":"Chomei","tails":7}'::jsonb),
  ('1134285304627470336', 'default', '《:cow:Gyūki 8 Caudas:octopus:》', 'Gyūki 8 Caudas', 'Jinchuuriki', 'jinchuuriki', false, true, 131, '{"bijuu":"Gyūki","tails":8}'::jsonb),
  ('1134285305571184640', 'default', '《:fox:Kurama 9 caudas:fox:》', 'Kurama 9 caudas', 'Jinchuuriki', 'jinchuuriki', false, true, 132, '{"bijuu":"Kurama","tails":9}'::jsonb),
  ('1134285306313580666', 'default', '━━━━▣━━◤Elementos◢━━▣━━━━━', 'Elementos', 'Elementos', 'separador', true, true, 133, '{"separator_for":"Elementos"}'::jsonb),
  ('1134285307810955436', 'default', '《:fire:Fogo:fire:》', 'Fogo', 'Elementos', 'elemento', false, true, 134, '{}'::jsonb),
  ('1134285308893073460', 'default', '《:droplet:Água:droplet:》', 'Água', 'Elementos', 'elemento', false, true, 135, '{}'::jsonb),
  ('1134285310042316890', 'default', '《⛰Terra⛰》', 'Terra', 'Elementos', 'elemento', false, true, 136, '{}'::jsonb),
  ('1134285310881185863', 'default', '《:zap:Raio:zap:》', 'Raio', 'Elementos', 'elemento', false, true, 137, '{}'::jsonb),
  ('1134285311971700736', 'default', '《:cloud:Vento:cloud:》', 'Vento', 'Elementos', 'elemento', false, true, 138, '{}'::jsonb),
  ('1134285313234190437', 'default', '《:yin_yang:yin:yin_yang:》', 'yin', 'Elementos', 'elemento', false, true, 139, '{}'::jsonb),
  ('1134285313968181259', 'default', '《:yin_yang:yang:yin_yang:》', 'yang', 'Elementos', 'elemento', false, true, 140, '{}'::jsonb),
  ('1134285315377483816', 'default', '《:yin_yang:yin e yang:yin_yang:》', 'yin e yang', 'Elementos', 'elemento', false, true, 141, '{}'::jsonb),
  ('1134285316644147291', 'default', '《❄Gelo❄》', 'Gelo', 'Elementos', 'elemento', false, true, 142, '{}'::jsonb),
  ('1134285317311041648', 'default', '《:evergreen_tree:Madeira:evergreen_tree:》', 'Madeira', 'Elementos', 'elemento', false, true, 143, '{}'::jsonb),
  ('1134285318535778404', 'default', '《:sunny:Calor:sunny:》', 'Calor', 'Elementos', 'elemento', false, true, 144, '{}'::jsonb),
  ('1134285319647273010', 'default', '《:desert:Areia Branca:desert:》', 'Areia Branca', 'Elementos', 'elemento', false, true, 145, '{}'::jsonb),
  ('1134285320876212254', 'default', '《:bulb:luz:bulb:》', 'luz', 'Elementos', 'elemento', false, true, 146, '{}'::jsonb),
  ('1134285321908015214', 'default', '《:volcano:lava:volcano:》', 'lava', 'Elementos', 'elemento', false, true, 147, '{}'::jsonb),
  ('1134285322826567680', 'default', '《:dash:vapor:dash:》', 'vapor', 'Elementos', 'elemento', false, true, 148, '{}'::jsonb),
  ('1134285323631874120', 'default', '《:shamrock:Grama:shamrock:》', 'Grama', 'Elementos', 'elemento', false, true, 149, '{}'::jsonb),
  ('1134285324848205834', 'default', '《:hole:Sombras:hole:》', 'Sombras', 'Elementos', 'elemento', false, true, 150, '{}'::jsonb),
  ('1134285325791920248', 'default', '《:test_tube:ácido:test_tube:》', 'ácido', 'Elementos', 'elemento', false, true, 151, '{}'::jsonb),
  ('1134285326949548092', 'default', '《:cherry_blossom:Dupla Personalidade:cherry_blossom:》', 'Dupla Personalidade', 'Elementos', 'elemento', false, true, 152, '{"ambiguous":true}'::jsonb),
  ('1134285327905853541', 'default', '《:man_running:velocidade:man_running:》', 'velocidade', 'Elementos', 'elemento', false, true, 153, '{}'::jsonb),
  ('1134285329088643153', 'default', '《:bomb:explosão:bomb:》', 'explosão', 'Elementos', 'elemento', false, true, 154, '{}'::jsonb),
  ('1134285330179182623', 'default', '《:desert:areia:desert:》', 'areia', 'Elementos', 'elemento', false, true, 155, '{}'::jsonb),
  ('1134285331164827759', 'default', '《:cloud_lightning:tempestade:cloud_lightning:》', 'tempestade', 'Elementos', 'elemento', false, true, 156, '{}'::jsonb),
  ('1134285332091772948', 'default', '《:fire:chama infernal:fire:》', 'chama infernal', 'Elementos', 'elemento', false, true, 157, '{}'::jsonb),
  ('1134285333182300190', 'default', '《:roll_of_paper:Papel:roll_of_paper:》', 'Papel', 'Elementos', 'elemento', false, true, 158, '{}'::jsonb),
  ('1134285334537052180', 'default', '《:syringe:sangue:syringe:》', 'sangue', 'Elementos', 'elemento', false, true, 159, '{}'::jsonb),
  ('1134285335484964874', 'default', '《☢radiação☢》', 'radiação', 'Elementos', 'elemento', false, true, 160, '{}'::jsonb),
  ('1134285336302866442', 'default', '《:musical_note:som:musical_note:》', 'som', 'Elementos', 'elemento', false, true, 161, '{}'::jsonb),
  ('1134285337418547240', 'default', '《:cloud:tufão:cloud:》', 'tufão', 'Elementos', 'elemento', false, true, 162, '{}'::jsonb),
  ('1163559669428666378', 'default', '《:ocean:Salmoura:ocean:》', 'Salmoura', 'Elementos', 'elemento', false, true, 163, '{}'::jsonb),
  ('1134285338597150870', 'default', '《:new_moon:escuridão:new_moon:》', 'escuridão', 'Elementos', 'elemento', false, true, 164, '{}'::jsonb),
  ('1134285339494727771', 'default', '《:magnet:magnetismo:magnet:》', 'magnetismo', 'Elementos', 'elemento', false, true, 165, '{}'::jsonb),
  ('1134285340518125608', 'default', '《:gem:cristal:gem:》', 'cristal', 'Elementos', 'elemento', false, true, 166, '{}'::jsonb),
  ('1134285341059203133', 'default', '《:spider_web:poeira:spider_web:》', 'poeira', 'Elementos', 'elemento', false, true, 167, '{}'::jsonb),
  ('1134285342699180092', 'default', '《:mount_fuji:pedra:mount_fuji:》', 'pedra', 'Elementos', 'elemento', false, true, 168, '{}'::jsonb),
  ('1134285343722582086', 'default', '《:ocean:onda:ocean:》', 'onda', 'Elementos', 'elemento', false, true, 169, '{}'::jsonb),
  ('1134285344813109248', 'default', '《:bone:osso:bone:》', 'osso', 'Elementos', 'elemento', false, true, 170, '{}'::jsonb),
  ('1134285346792804352', 'default', '━━━━━━▣━━◤Vila◢━━▣━━━━━━', 'Vila', 'Vila', 'separador', true, true, 171, '{"separator_for":"Vila"}'::jsonb),
  ('1134285347753295932', 'default', '《:leaves:vila da folha:leaves:》', 'vila da folha', 'Vila', 'vila', false, true, 172, '{}'::jsonb),
  ('1157452981722169467', 'default', '《:drop_of_blood:vila do sangue:drop_of_blood:》', 'vila do sangue', 'Vila', 'vila', false, true, 173, '{}'::jsonb),
  ('1134285348848025672', 'default', '《:desert:Vila da Areia:desert:》', 'Vila da Areia', 'Vila', 'vila', false, true, 174, '{}'::jsonb),
  ('1134285350014029926', 'default', '《:mount_fuji:vila da pedra:mount_fuji:》', 'vila da pedra', 'Vila', 'vila', false, true, 175, '{}'::jsonb),
  ('1134285350861287504', 'default', '《:fog:Vila da névoa:fog:》', 'Vila da névoa', 'Vila', 'vila', false, true, 176, '{}'::jsonb),
  ('1134285351708532766', 'default', '《:cloud_rain:Vila da Chuva:cloud_rain:》', 'Vila da Chuva', 'Vila', 'vila', false, true, 177, '{}'::jsonb),
  ('1134285352971014264', 'default', '《:cloud:vila da nuvem:cloud:》', 'vila da nuvem', 'Vila', 'vila', false, true, 178, '{}'::jsonb),
  ('1134285356313870478', 'default', '《:homes:Sem vila fixa:homes:》', 'Sem vila fixa', 'Vila', 'vila', false, true, 179, '{}'::jsonb),
  ('1134285366510223420', 'default', '━━━━▣━━◤Hp e chakra◢━━▣━━━━━', 'Hp e chakra', 'HP e Chakra', 'separador', true, true, 180, '{"separator_for":"HP e Chakra"}'::jsonb),
  ('1134501072505929778', 'default', '2000 :heart: / 1000 :cyclone:', '2.000 HP / 1.000 Chakra', 'HP e Chakra', 'hp_chakra', false, true, 181, '{"max_hp":2000,"max_chakra":1000}'::jsonb),
  ('1134636706398740540', 'default', '3200 :heart: / 1600 :cyclone:', '3.200 HP / 1.600 Chakra', 'HP e Chakra', 'hp_chakra', false, true, 182, '{"max_hp":3200,"max_chakra":1600}'::jsonb),
  ('1134636800854458539', 'default', '4000 :heart: / 2000 :cyclone:', '4.000 HP / 2.000 Chakra', 'HP e Chakra', 'hp_chakra', false, true, 183, '{"max_hp":4000,"max_chakra":2000}'::jsonb),
  ('1134636876234510447', 'default', '7200 :heart: / 3600 :cyclone:', '7.200 HP / 3.600 Chakra', 'HP e Chakra', 'hp_chakra', false, true, 184, '{"max_hp":7200,"max_chakra":3600}'::jsonb),
  ('1134830504043090053', 'default', '8000 :heart: / 4000 :cyclone:', '8.000 HP / 4.000 Chakra', 'HP e Chakra', 'hp_chakra', false, true, 185, '{"max_hp":8000,"max_chakra":4000}'::jsonb),
  ('1134830590034718730', 'default', '11200 :heart: / 5600 :cyclone:', '11.200 HP / 5.600 Chakra', 'HP e Chakra', 'hp_chakra', false, true, 186, '{"max_hp":11200,"max_chakra":5600}'::jsonb),
  ('1134830704199471255', 'default', '12000 :heart:/ 6000 :cyclone:', '12.000 HP / 6.000 Chakra', 'HP e Chakra', 'hp_chakra', false, true, 187, '{"max_hp":12000,"max_chakra":6000}'::jsonb),
  ('1134830754266894396', 'default', '12000 :heart:/ 6000 :cyclone:', '12.000 HP / 6.000 Chakra', 'HP e Chakra', 'hp_chakra', false, true, 188, '{"max_hp":12000,"max_chakra":6000}'::jsonb),
  ('1134830801700257802', 'default', '12000 :heart:/ 6000 :cyclone:', '12.000 HP / 6.000 Chakra', 'HP e Chakra', 'hp_chakra', false, true, 189, '{"max_hp":12000,"max_chakra":6000}'::jsonb),
  ('1134830850731679875', 'default', '19200 :heart:/ 9600 :cyclone:', '19.200 HP / 9.600 Chakra', 'HP e Chakra', 'hp_chakra', false, true, 190, '{"max_hp":19200,"max_chakra":9600}'::jsonb),
  ('1134830882566443028', 'default', '20K :heart:/ 10K :cyclone:', '20.000 HP / 10.000 Chakra', 'HP e Chakra', 'hp_chakra', false, true, 191, '{"max_hp":20000,"max_chakra":10000}'::jsonb),
  ('1134831068088914000', 'default', '23.2K :heart: / 11.6K :cyclone:', '23.200 HP / 11.600 Chakra', 'HP e Chakra', 'hp_chakra', false, true, 192, '{"max_hp":23200,"max_chakra":11600}'::jsonb),
  ('1134831143271809045', 'default', '24K :heart:/ 12K :cyclone:', '24.000 HP / 12.000 Chakra', 'HP e Chakra', 'hp_chakra', false, true, 193, '{"max_hp":24000,"max_chakra":12000}'::jsonb),
  ('1134831170627059723', 'default', '27.2K :heart:/ 13.6K :cyclone:', '27.200 HP / 13.600 Chakra', 'HP e Chakra', 'hp_chakra', false, true, 194, '{"max_hp":27200,"max_chakra":13600}'::jsonb),
  ('1134831240051179602', 'default', '28K :heart:/ 14K :cyclone:', '28.000 HP / 14.000 Chakra', 'HP e Chakra', 'hp_chakra', false, true, 195, '{"max_hp":28000,"max_chakra":14000}'::jsonb),
  ('1134831298775625778', 'default', '31.2K :heart:/ 15.6K :cyclone:', '31.200 HP / 15.600 Chakra', 'HP e Chakra', 'hp_chakra', false, true, 196, '{"max_hp":31200,"max_chakra":15600}'::jsonb),
  ('1134831342559965235', 'default', '32K :heart:/ 16K :cyclone:', '32.000 HP / 16.000 Chakra', 'HP e Chakra', 'hp_chakra', false, true, 197, '{"max_hp":32000,"max_chakra":16000}'::jsonb),
  ('1134285391319547976', 'default', '━━━━▣━━◤Reencarnações◢━━▣━━━━━', 'Reencarnações', 'Reencarnações', 'separador', true, true, 198, '{"separator_for":"Reencarnações"}'::jsonb),
  ('1134285392347136131', 'default', '《:sunny:Reencarnação de Ashura:sunny: 》', 'Reencarnação de Ashura', 'Reencarnações', 'reencarnacao', false, true, 199, '{}'::jsonb),
  ('1134285393328607393', 'default', '《:crescent_moon:Reencarnação de Indra:crescent_moon:》', 'Reencarnação de Indra', 'Reencarnações', 'reencarnacao', false, true, 200, '{}'::jsonb),
  ('1476211894426796112', 'default', '━━━━━━▣━━◤Raça◢━━▣━━━━━━', 'Raça', 'Raça', 'separador', true, true, 201, '{"separator_for":"Raça"}'::jsonb),
  ('1476212093781938217', 'default', '《 :adult: Humano / Shinobi :ninja: 》', 'Humano / Shinobi', 'Raça', 'raca', false, true, 202, '{}'::jsonb),
  ('1476212301257244772', 'default', '《 :snake: Humano Cobra 》', 'Humano Cobra', 'Raça', 'raca', false, true, 203, '{}'::jsonb),
  ('1476213406888366212', 'default', '《 :crescent_moon: Raça Otsutsuki 》', 'Raça Otsutsuki', 'Raça', 'raca', false, true, 204, '{}'::jsonb),
  ('1476213325850349618', 'default', '《 :fish: Humano Peixe 》', 'Humano Peixe', 'Raça', 'raca', false, true, 205, '{}'::jsonb),
  ('1476213125484380180', 'default', '《 :gear: Mecha 》', 'Mecha', 'Raça', 'raca', false, true, 206, '{}'::jsonb),
  ('1476213585267920980', 'default', '《 :drop_of_blood: Wendigo 》', 'Wendigo', 'Raça', 'raca', false, true, 207, '{}'::jsonb),
  ('1476213982183428106', 'default', '《 :bust_in_silhouette: Marionete 》', 'Marionete', 'Raça', 'raca', false, true, 208, '{}'::jsonb),
  ('1468269950266376203', 'default', '━━━▣━━◤Limit Break◢━━▣━━━', 'Limit Break', 'Limit Break', 'separador', true, true, 209, '{"separator_for":"Limit Break"}'::jsonb),
  ('1468270291523211365', 'default', '《 :star: Limit Broken I :star: 》', 'Limit Broken I', 'Limit Break', 'limit_break', false, true, 210, '{"tier":1}'::jsonb),
  ('1468270462235840635', 'default', '《 :star: Limit Broken II :star: 》', 'Limit Broken II', 'Limit Break', 'limit_break', false, true, 211, '{"tier":2}'::jsonb),
  ('1468270663138807838', 'default', '《 :star2: Unlimited :star2: 》', 'Unlimited', 'Limit Break', 'limit_break', false, true, 212, '{"tier":3}'::jsonb),
  ('1134285394310078536', 'default', '━━━━▣━━◤Cargos extra◢━━▣━━━━━', 'Cargos extra', 'Cargos extras', 'separador', true, true, 213, '{"separator_for":"Cargos extras"}'::jsonb),
  ('1134285395698405477', 'default', '《:white_check_mark:Registrado:white_check_mark:》', 'Registrado', 'Cargos extras', 'status', false, true, 214, '{"hide_from_character_profile":true}'::jsonb),
  ('1134285399733321859', 'default', '《:bellhop:Notificados de Mudanças:bellhop:》', 'Notificados de Mudanças', 'Cargos extras', 'notificacao', false, true, 215, '{"hide_from_character_profile":true}'::jsonb),
  ('1134285401536872448', 'default', '《:joystick:Chamar pro Rp :joystick:》', 'Chamar pro Rp', 'Cargos extras', 'notificacao', false, true, 216, '{"hide_from_character_profile":true}'::jsonb),
  ('1398512179631882300', 'default', '[ Vejam essa Cena incrível ]', '[ Vejam essa Cena incrível ]', 'Cargos extras', 'nao_classificado', false, true, 217, '{"ambiguous":true}'::jsonb),
  ('1134285403021643836', 'default', '《:top:boost de 80% XP:top:》', 'boost de 80% XP', 'Cargos extras', 'beneficio', false, true, 218, '{}'::jsonb),
  ('1134285404028293230', 'default', '《:video_game:Chamar Pra Jooja:video_game:》', 'Chamar Pra Jooja', 'Cargos extras', 'notificacao', false, true, 219, '{"hide_from_character_profile":true}'::jsonb),
  ('1134285345823928441', 'default', '《 :eyes: Notificados de Sneak 》', 'Notificados de Sneak', 'Cargos extras', 'notificacao', false, true, 220, '{"hide_from_character_profile":true}'::jsonb),
  ('1507026116723081236', 'default', 'Testers', 'Testers', 'Cargos extras', 'status', false, true, 221, '{"hide_from_character_profile":true}'::jsonb),
  ('1134285406188343306', 'default', 'Silenciado', 'Silenciado', 'Cargos extras', 'moderacao', false, true, 222, '{"hide_from_character_profile":true}'::jsonb),
  ('1134285407278874705', 'default', 'Muted', 'Muted', 'Cargos extras', 'moderacao', false, true, 223, '{"hide_from_character_profile":true}'::jsonb),
  ('1134495404231249943', 'default', 'Loritta', 'Loritta', 'Bots', 'bot', false, true, 224, '{"hide_from_character_profile":true}'::jsonb),
  ('1134500794574581842', 'default', 'Zira', 'Zira', 'Bots', 'bot', false, true, 225, '{"hide_from_character_profile":true}'::jsonb),
  ('1134500588349038635', 'default', 'UnbelievaBoat', 'UnbelievaBoat', 'Bots', 'bot', false, true, 226, '{"hide_from_character_profile":true}'::jsonb),
  ('1134501187761217739', 'default', 'GiveawayBot', 'GiveawayBot', 'Bots', 'bot', false, true, 227, '{"hide_from_character_profile":true}'::jsonb),
  ('1134546377444171829', 'default', 'Vortex Bot', 'Vortex Bot', 'Bots', 'bot', false, true, 228, '{"hide_from_character_profile":true}'::jsonb),
  ('1137041767691198525', 'default', '《Marcado Pelo Hiraishin》', 'Marcado Pelo Hiraishin', 'Cargos extras', 'nao_classificado', false, true, 229, '{"ambiguous":true}'::jsonb),
  ('1182425648854224897', 'default', 'the boys. :moyai:', 'the boys.', 'Cargos extras', 'nao_classificado', false, true, 230, '{"ambiguous":true}'::jsonb),
  ('1138984626535276676', 'default', 'rollem', 'rollem', 'Bots', 'bot', false, true, 231, '{"hide_from_character_profile":true}'::jsonb),
  ('1142473752043597826', 'default', 'Jockie Music', 'Jockie Music', 'Bots', 'bot', false, true, 232, '{"hide_from_character_profile":true}'::jsonb),
  ('1149896493302558763', 'default', 'QuickVids', 'QuickVids', 'Bots', 'bot', false, true, 233, '{"hide_from_character_profile":true}'::jsonb),
  ('1150521144768733335', 'default', 'Server Booster', 'Server Booster', 'Cargos extras', 'beneficio', false, true, 234, '{}'::jsonb),
  ('1153080526253588510', 'default', 'Mudae', 'Mudae', 'Bots', 'bot', false, true, 235, '{"hide_from_character_profile":true}'::jsonb),
  ('1181313205222523040', 'default', 'Jockie Music (1)', 'Jockie Music (1)', 'Bots', 'bot', false, true, 236, '{"hide_from_character_profile":true}'::jsonb),
  ('1188948394182447144', 'default', 'Sea Coyotes :fox:', 'Sea Coyotes', 'Cargos extras', 'nao_classificado', false, true, 237, '{"ambiguous":true}'::jsonb),
  ('1429820296113688748', 'default', 'Lava chicken :poultry_leg::fire::fire:', 'Lava chicken', 'Cargos extras', 'nao_classificado', false, true, 238, '{"ambiguous":true}'::jsonb),
  ('1442699067607220365', 'default', '[ Vencedor do 1⁰ Torneio Shinobi ]', '[ Vencedor do 1⁰ Torneio Shinobi ]', 'Eventos e conquistas', 'conquista', false, true, 239, '{}'::jsonb),
  ('1483223943308513532', 'default', '[ Vencedor do 2⁰ Torneio Shinobi ]', '[ Vencedor do 2⁰ Torneio Shinobi ]', 'Eventos e conquistas', 'conquista', false, true, 240, '{}'::jsonb),
  ('1444000952825938075', 'default', 'Tupperbox', 'Tupperbox', 'Bots', 'bot', false, true, 241, '{"hide_from_character_profile":true}'::jsonb),
  ('1477120734336647370', 'default', 'Make it a Quote', 'Make it a Quote', 'Bots', 'bot', false, true, 242, '{"hide_from_character_profile":true}'::jsonb),
  ('1480083518779293801', 'default', 'Medal', 'Medal', 'Bots', 'bot', false, true, 243, '{"hide_from_character_profile":true}'::jsonb),
  ('1505939659832954894', 'default', 'Hakuja', 'Hakuja', 'Bots', 'bot', false, true, 244, '{"hide_from_character_profile":true}'::jsonb),
  ('1532396274194841800', 'default', 'Visualizador de Cargo', 'Visualizador de Cargo', 'Bots', 'bot', false, true, 245, '{"hide_from_character_profile":true}'::jsonb),
  ('1579175757366952169', 'default', 'Receita Federal', 'Receita Federal', 'Cargos extras', 'nao_classificado', false, true, 246, '{"ambiguous":true}'::jsonb)
on conflict (discord_role_id) do update set
  name = excluded.name,
  display_name = excluded.display_name,
  category = excluded.category,
  functional_category = excluded.functional_category,
  is_separator = excluded.is_separator,
  source_order = excluded.source_order,
  metadata = excluded.metadata,
  updated_at = now();

-- ---------- 10. Associações iniciais inequívocas (idempotentes) ----------
insert into public.role_unlocks (
  discord_role_id, resource_type, resource_id, permission_type,
  requirement_group, requirement_mode, is_active, notes
) values
  ('1134285258888589323', 'ficha', 'ficha:especialidade:taijutsu', 'access', 'default', 'any', true, 'Libera ficha e técnicas de Taijutsu'),
  ('1134285260486615050', 'ficha', 'ficha:especialidade:ninjutsu', 'access', 'default', 'any', true, 'Libera ficha e técnicas de Ninjutsu'),
  ('1134285261069635605', 'ficha', 'ficha:especialidade:genjutsu', 'access', 'default', 'any', true, 'Libera ficha e técnicas de Genjutsu'),
  ('1134285262726385795', 'ficha', 'ficha:especialidade:kinjutsu', 'access', 'default', 'any', true, 'Libera ficha e técnicas de Kinjutsu'),
  ('1134285264269881506', 'ficha', 'ficha:especialidade:jutsu-medico', 'access', 'default', 'any', true, 'Libera ficha e técnicas de Jutsu Médico'),
  ('1134285265305870458', 'ficha', 'ficha:especialidade:marionetes', 'access', 'default', 'any', true, 'Libera ficha e técnicas de Marionetes'),
  ('1137782250818261053', 'ficha', 'ficha:especialidade:espadachim', 'access', 'default', 'any', true, 'Kenjutsu libera a ficha de Espadachim'),
  ('1398510506809102346', 'habilidade', 'habilidade:ki', 'access', 'default', 'any', true, 'Libera recursos do estilo Ki'),
  ('1398510888524189696', 'habilidade', 'habilidade:8-portoes-internos', 'access', 'default', 'any', true, 'Libera ficha/recursos dos 8 Portões Internos'),
  ('1398511189465632809', 'habilidade', 'habilidade:7-portoes-celestiais', 'access', 'default', 'any', true, 'Libera ficha/recursos dos 7 Portões Celestiais'),
  ('1134285190458511491', 'cla', 'cla:uchiha', 'access', 'default', 'any', true, 'Recursos hereditários do clã Uchiha'),
  ('1134285189342838898', 'cla', 'cla:uzumaki', 'access', 'default', 'any', true, 'Recursos hereditários do clã Uzumaki'),
  ('1134285191335137381', 'cla', 'cla:hyuuga', 'access', 'default', 'any', true, 'Recursos hereditários do clã Hyuuga'),
  ('1134285193881067654', 'cla', 'cla:senju', 'access', 'default', 'any', true, 'Recursos hereditários do clã Senju'),
  ('1134285187014987777', 'cla', 'cla:otsutsuki', 'access', 'default', 'any', true, 'Recursos hereditários do clã Otsutsuki'),
  ('1134285208301076520', 'cla', 'cla:kaguya', 'access', 'default', 'any', true, 'Recursos hereditários do clã Kaguya'),
  ('1134285216899412080', 'cla', 'cla:yuki', 'access', 'default', 'any', true, 'Recursos hereditários do clã Yuki'),
  ('1134285215855038495', 'cla', 'cla:chinoike', 'access', 'default', 'any', true, 'Recursos hereditários do clã Chinoike'),
  ('1134285207126675528', 'cla', 'cla:nara', 'access', 'default', 'any', true, 'Recursos hereditários do clã Nara'),
  ('1134285201858637874', 'cla', 'cla:aburame', 'access', 'default', 'any', true, 'Recursos hereditários do clã Aburame'),
  ('1134285204010320032', 'cla', 'cla:akimichi', 'access', 'default', 'any', true, 'Recursos hereditários do clã Akimichi'),
  ('1134285204844974183', 'cla', 'cla:inuzuka', 'access', 'default', 'any', true, 'Recursos hereditários do clã Inuzuka'),
  ('1134285211090305054', 'cla', 'cla:yamanaka', 'access', 'default', 'any', true, 'Recursos hereditários do clã Yamanaka'),
  ('1134285218900082739', 'cla', 'cla:hozuki', 'access', 'default', 'any', true, 'Recursos hereditários do clã Hozuki'),
  ('1134285266610298950', 'dojutsu', 'dojutsu:sharingan-1', 'access', 'default', 'any', true, 'Dōjutsu individual: Sharingan 1'),
  ('1134285267658887269', 'dojutsu', 'dojutsu:sharingan-2', 'access', 'default', 'any', true, 'Dōjutsu individual: Sharingan 2'),
  ('1134285268858458112', 'dojutsu', 'dojutsu:sharingan-3', 'access', 'default', 'any', true, 'Dōjutsu individual: Sharingan 3'),
  ('1134285269953167360', 'dojutsu', 'dojutsu:mangekyou', 'access', 'default', 'any', true, 'Dōjutsu individual: Mangekyou'),
  ('1134285270922051664', 'dojutsu', 'dojutsu:mangekyou-eterno', 'access', 'default', 'any', true, 'Dōjutsu individual: Mangekyou Eterno'),
  ('1134285271903510640', 'dojutsu', 'dojutsu:byakugan', 'access', 'default', 'any', true, 'Dōjutsu individual: Byakugan'),
  ('1134285273841283164', 'dojutsu', 'dojutsu:rinnegan', 'access', 'default', 'any', true, 'Dōjutsu individual: Rinnegan'),
  ('1134285274898239658', 'dojutsu', 'dojutsu:rinnegan-6-tomoes', 'access', 'default', 'any', true, 'Dōjutsu individual: Rinnegan 6 tomoes'),
  ('1134285275779043359', 'dojutsu', 'dojutsu:jogan', 'access', 'default', 'any', true, 'Dōjutsu individual: Jogan'),
  ('1134285276806656051', 'dojutsu', 'dojutsu:tenseigan', 'access', 'default', 'any', true, 'Dōjutsu individual: Tenseigan'),
  ('1134285278601826397', 'dojutsu', 'dojutsu:ketsuryugan', 'access', 'default', 'any', true, 'Dōjutsu individual: Ketsuryugan'),
  ('1134285279486820402', 'dojutsu', 'dojutsu:tsukuyomi', 'access', 'default', 'any', true, 'Dōjutsu individual: Tsukuyomi'),
  ('1134285280417951836', 'dojutsu', 'dojutsu:kagutsuchi', 'access', 'default', 'any', true, 'Dōjutsu individual: Kagutsuchi'),
  ('1134285281273597992', 'dojutsu', 'dojutsu:kamui', 'access', 'default', 'any', true, 'Dōjutsu individual: Kamui'),
  ('1134285282116644924', 'dojutsu', 'dojutsu:kotoamatsukami', 'access', 'default', 'any', true, 'Dōjutsu individual: Kotoamatsukami'),
  ('1134285294351425646', 'transformacao', 'jinchuuriki:tsusagi', 'access', 'default', 'any', true, 'Recursos de Jinchuuriki (Tsusagi 0 caudas)'),
  ('1134285295978815568', 'transformacao', 'jinchuuriki:shukaku', 'access', 'default', 'any', true, 'Recursos de Jinchuuriki (Shukaku 1 cauda)'),
  ('1134285297622974525', 'transformacao', 'jinchuuriki:matatabi', 'access', 'default', 'any', true, 'Recursos de Jinchuuriki (Matatabi 2 caudas)'),
  ('1134285299002916925', 'transformacao', 'jinchuuriki:isobu', 'access', 'default', 'any', true, 'Recursos de Jinchuuriki (Isobu 3 caudas)'),
  ('1134285299854360647', 'transformacao', 'jinchuuriki:son-goku', 'access', 'default', 'any', true, 'Recursos de Jinchuuriki (Son Goku 4 caudas)'),
  ('1134285300621901886', 'transformacao', 'jinchuuriki:kokuo', 'access', 'default', 'any', true, 'Recursos de Jinchuuriki (Kokuo 5 caudas)'),
  ('1134285302257696778', 'transformacao', 'jinchuuriki:saiken', 'access', 'default', 'any', true, 'Recursos de Jinchuuriki (Saiken 6 caudas)'),
  ('1134285303583080589', 'transformacao', 'jinchuuriki:chomei', 'access', 'default', 'any', true, 'Recursos de Jinchuuriki (Chomei 7 caudas)'),
  ('1134285304627470336', 'transformacao', 'jinchuuriki:gyuki', 'access', 'default', 'any', true, 'Recursos de Jinchuuriki (Gyūki 8 Caudas)'),
  ('1134285305571184640', 'transformacao', 'jinchuuriki:kurama', 'access', 'default', 'any', true, 'Recursos de Jinchuuriki (Kurama 9 caudas)'),
  ('1134285285656641586', 'transformacao', 'sennin:sannin-da-madeira', 'access', 'default', 'any', true, 'Modo Sennin: Sannin da Madeira'),
  ('1134285286281584742', 'transformacao', 'sennin:sannin-da-lesma', 'access', 'default', 'any', true, 'Modo Sennin: Sannin da lesma'),
  ('1134285287476965416', 'transformacao', 'sennin:sannin-do-sapo', 'access', 'default', 'any', true, 'Modo Sennin: Sannin do sapo'),
  ('1134285288194183209', 'transformacao', 'sennin:sannin-da-cobra', 'access', 'default', 'any', true, 'Modo Sennin: Sannin da cobra'),
  ('1144031689505513492', 'transformacao', 'sennin:sennin-de-macacos', 'access', 'default', 'any', true, 'Modo Sennin: sennin de macacos'),
  ('1134285307810955436', 'elemento', 'elemento:fogo', 'access', 'default', 'any', true, 'Técnicas do elemento Fogo'),
  ('1134285308893073460', 'elemento', 'elemento:agua', 'access', 'default', 'any', true, 'Técnicas do elemento Água'),
  ('1134285310042316890', 'elemento', 'elemento:terra', 'access', 'default', 'any', true, 'Técnicas do elemento Terra'),
  ('1134285310881185863', 'elemento', 'elemento:raio', 'access', 'default', 'any', true, 'Técnicas do elemento Raio'),
  ('1134285311971700736', 'elemento', 'elemento:vento', 'access', 'default', 'any', true, 'Técnicas do elemento Vento'),
  ('1134285313234190437', 'elemento', 'elemento:yin', 'access', 'default', 'any', true, 'Técnicas do elemento yin'),
  ('1134285313968181259', 'elemento', 'elemento:yang', 'access', 'default', 'any', true, 'Técnicas do elemento yang'),
  ('1134285315377483816', 'elemento', 'elemento:yin-e-yang', 'access', 'default', 'any', true, 'Técnicas do elemento yin e yang'),
  ('1134285316644147291', 'elemento', 'elemento:gelo', 'access', 'default', 'any', true, 'Técnicas do elemento Gelo'),
  ('1134285317311041648', 'elemento', 'elemento:madeira', 'access', 'default', 'any', true, 'Técnicas do elemento Madeira'),
  ('1134285318535778404', 'elemento', 'elemento:calor', 'access', 'default', 'any', true, 'Técnicas do elemento Calor'),
  ('1134285319647273010', 'elemento', 'elemento:areia-branca', 'access', 'default', 'any', true, 'Técnicas do elemento Areia Branca'),
  ('1134285320876212254', 'elemento', 'elemento:luz', 'access', 'default', 'any', true, 'Técnicas do elemento luz'),
  ('1134285321908015214', 'elemento', 'elemento:lava', 'access', 'default', 'any', true, 'Técnicas do elemento lava'),
  ('1134285322826567680', 'elemento', 'elemento:vapor', 'access', 'default', 'any', true, 'Técnicas do elemento vapor'),
  ('1134285323631874120', 'elemento', 'elemento:grama', 'access', 'default', 'any', true, 'Técnicas do elemento Grama'),
  ('1134285324848205834', 'elemento', 'elemento:sombras', 'access', 'default', 'any', true, 'Técnicas do elemento Sombras'),
  ('1134285325791920248', 'elemento', 'elemento:acido', 'access', 'default', 'any', true, 'Técnicas do elemento ácido'),
  ('1134285327905853541', 'elemento', 'elemento:velocidade', 'access', 'default', 'any', true, 'Técnicas do elemento velocidade'),
  ('1134285329088643153', 'elemento', 'elemento:explosao', 'access', 'default', 'any', true, 'Técnicas do elemento explosão'),
  ('1134285330179182623', 'elemento', 'elemento:areia', 'access', 'default', 'any', true, 'Técnicas do elemento areia'),
  ('1134285331164827759', 'elemento', 'elemento:tempestade', 'access', 'default', 'any', true, 'Técnicas do elemento tempestade'),
  ('1134285332091772948', 'elemento', 'elemento:chama-infernal', 'access', 'default', 'any', true, 'Técnicas do elemento chama infernal'),
  ('1134285333182300190', 'elemento', 'elemento:papel', 'access', 'default', 'any', true, 'Técnicas do elemento Papel'),
  ('1134285334537052180', 'elemento', 'elemento:sangue', 'access', 'default', 'any', true, 'Técnicas do elemento sangue'),
  ('1134285335484964874', 'elemento', 'elemento:radiacao', 'access', 'default', 'any', true, 'Técnicas do elemento radiação'),
  ('1134285336302866442', 'elemento', 'elemento:som', 'access', 'default', 'any', true, 'Técnicas do elemento som'),
  ('1134285337418547240', 'elemento', 'elemento:tufao', 'access', 'default', 'any', true, 'Técnicas do elemento tufão'),
  ('1163559669428666378', 'elemento', 'elemento:salmoura', 'access', 'default', 'any', true, 'Técnicas do elemento Salmoura'),
  ('1134285338597150870', 'elemento', 'elemento:escuridao', 'access', 'default', 'any', true, 'Técnicas do elemento escuridão'),
  ('1134285339494727771', 'elemento', 'elemento:magnetismo', 'access', 'default', 'any', true, 'Técnicas do elemento magnetismo'),
  ('1134285340518125608', 'elemento', 'elemento:cristal', 'access', 'default', 'any', true, 'Técnicas do elemento cristal'),
  ('1134285341059203133', 'elemento', 'elemento:poeira', 'access', 'default', 'any', true, 'Técnicas do elemento poeira'),
  ('1134285342699180092', 'elemento', 'elemento:pedra', 'access', 'default', 'any', true, 'Técnicas do elemento pedra'),
  ('1134285343722582086', 'elemento', 'elemento:onda', 'access', 'default', 'any', true, 'Técnicas do elemento onda'),
  ('1134285344813109248', 'elemento', 'elemento:osso', 'access', 'default', 'any', true, 'Técnicas do elemento osso'),
  ('1134285243331903538', 'patente', 'patente:estudante-da-academia', 'access', 'default', 'any', true, 'Requisito de patente: Estudante da academia'),
  ('1134285244346929233', 'patente', 'patente:gennin', 'access', 'default', 'any', true, 'Requisito de patente: Gennin'),
  ('1134285245114499073', 'patente', 'patente:chunnin', 'access', 'default', 'any', true, 'Requisito de patente: Chunnin'),
  ('1134285247027085454', 'patente', 'patente:jounnin', 'access', 'default', 'any', true, 'Requisito de patente: Jounnin'),
  ('1134285247962423356', 'patente', 'patente:jounnin-de-elite', 'access', 'default', 'any', true, 'Requisito de patente: Jounnin de elite'),
  ('1134285249862443048', 'patente', 'patente:anbu', 'access', 'default', 'any', true, 'Requisito de patente: Anbu'),
  ('1134285250516750388', 'patente', 'patente:capitao-anbu', 'access', 'default', 'any', true, 'Requisito de patente: Capitão Anbu'),
  ('1134285251846352906', 'patente', 'patente:nukenin-procurado', 'access', 'default', 'any', true, 'Requisito de patente: Nukenin Procurado'),
  ('1134285252957847672', 'patente', 'patente:renegado', 'access', 'default', 'any', true, 'Requisito de patente: Renegado'),
  ('1468270291523211365', 'progressao', 'limit-break:1', 'access', 'default', 'any', true, 'Limit Broken I'),
  ('1468270462235840635', 'progressao', 'limit-break:2', 'access', 'default', 'any', true, 'Limit Broken II'),
  ('1468270663138807838', 'progressao', 'limit-break:unlimited', 'access', 'default', 'any', true, 'Unlimited'),
  ('1134285162738372731', 'admin', 'admin:painel', 'owner', 'default', 'any', true, 'DONO: governança total e políticas de segurança'),
  ('1134285163463983177', 'admin', 'admin:painel', 'manage', 'default', 'any', true, 'ADM: gestão de associações, jogadores e moderação'),
  ('1134285166848790569', 'admin', 'admin:painel', 'read', 'default', 'any', true, 'Mod: consulta de cargos, históricos e moderação')
on conflict (discord_role_id, resource_type, resource_id, permission_type, requirement_group) do nothing;
