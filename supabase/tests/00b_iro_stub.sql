-- Réplica local da estrutura do bot Iro (lida do irobrain em 29/11/2026). NÃO rodar no Supabase.
create table public.player_status (user_id text primary key, username text, display_name text, updated_at timestamptz not null default now(),
 alignment text,alignmenttitulo text,cchextra1 text,cchextra2 text,cchextrag text,cdanextra1 text,cdanextra2 text,cdanextrag text,chakra text,chakra_maximo text,chakra_maximo_base text,chakraeremitaativo text,chakraextra text,chakrasabio text,chpextra1 text,chpextra2 text,chpextrag text,clan text,corbarrastatus text,danoextra text,defesa text,defesamax text,defextra1 text,defextra2 text,defextrag text,doces text,essencias text,fotodorgshinobi text,hp text,hp_maximo text,hp_maximo_base text,hpextra text,metadechakramax text,modo1 text,modo2 text,modo3 text,mododois text,modog text,modogigante text,modotres text,modoum text,nivel text,nome text,olho text,raca text,racadesc text,rolldef text,rolldefadd text,rollofe text,rollofeadd text,s_token text,sryo text,subs text,umquartochakramax text,xp text,xpboost text);
create table public.player_vars (user_id text primary key references public.player_status(user_id) on delete cascade, vars jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
create table public.leth_shop_stock (item_id text primary key, nome text not null, quantidade integer not null default 0 check (quantidade >= 0), valor numeric not null default 0, ativo boolean not null default true, vendidos integer not null default 0, entregues integer not null default 0, atualizado_em timestamptz not null default now(), atualizado_por text, created_at timestamptz not null default now());
create table public.leth_shop_log (id bigint generated always as identity primary key, codigo text not null, tipo text not null check (tipo = any (array['compra','entrega','remocao','estoque'])), user_id text, staff_id text, item_id text not null, item_nome text not null, quantidade integer not null, valor_total numeric not null default 0, pago_sryo numeric not null default 0, pago_stoken numeric not null default 0, estoque_antes integer, estoque_depois integer, created_at timestamptz not null default now(), obs text);
create function public.cc_touch() returns trigger language plpgsql set search_path to '' as $$ begin new.updated_at = now(); return new; end $$;
create trigger player_status_touch before update on public.player_status for each row execute function public.cc_touch();
create trigger player_vars_touch before update on public.player_vars for each row execute function public.cc_touch();
create function public.cc_merge_player_vars(p_patches jsonb) returns void language plpgsql set search_path to '' as $$
begin
  insert into public.player_status (user_id) select k from jsonb_object_keys(p_patches) as k on conflict (user_id) do nothing;
  insert into public.player_vars (user_id, vars) select t.key, t.value from jsonb_each(p_patches) as t
  on conflict (user_id) do update set vars = public.player_vars.vars || excluded.vars;
end $$;
alter table public.player_status enable row level security;
alter table public.player_vars enable row level security;
alter table public.leth_shop_stock enable row level security;
alter table public.leth_shop_log enable row level security;
-- Permissões iguais às do irobrain: jogador e status fechados; tabelas da loja com grant, mas RLS sem política.
revoke all on public.player_status, public.player_vars, public.leth_shop_stock, public.leth_shop_log from anon, authenticated;
grant all on public.leth_shop_stock, public.leth_shop_log to anon, authenticated;
revoke execute on function public.cc_merge_player_vars(jsonb) from public, anon, authenticated;
grant execute on function public.cc_merge_player_vars(jsonb) to service_role;

-- Catálogo real da loja do bot (leth_shop_stock em 29/11/2026)
insert into public.leth_shop_stock (item_id, nome, quantidade, valor, ativo) values
  ('001', 'otsukisuki', 0, 1000, true),
  ('002', 'Choose Clan', 98, 500, true),
  ('003', 'Jashin', 0, 1000, true),
  ('004', 'Fanmande Choose', 99, 800, true),
  ('005', 'Tubo Celulas', 98, 200, true),
  ('006', 'ittoryu', 99, 200, true),
  ('007', 'nitoryu', 99, 200, true),
  ('008', 'santoryu', 0, 0, false),
  ('009', 'niten ichi ryu', 99, 250, true),
  ('010', 'gan ryu', 99, 250, true),
  ('011', 'shin''en tsuki-ryu', 99, 300, true),
  ('012', 'yagyu shinkage ryu', 99, 300, true),
  ('013', 'hiten mitsurugi ryu', 99, 300, true),
  ('014', 'kagerenjin ryu', 0, 0, false),
  ('015', 'ikazuchi ryu', 0, 0, false),
  ('016', 'chizume ryu', 0, 0, false),
  ('017', 'shichitoryu', 99, 400, true),
  ('018', 'rogami ryu', 99, 400, true),
  ('019', 'Katori shinto ryu', 99, 600, true),
  ('020', 'Niten gan ryu', 0, 0, false),
  ('021', 'Yomi no ken', 99, 500, true),
  ('022', 'kamisatsu ryu', 99, 500, true),
  ('023', 'sanjuurokuryu', 99, 600, true),
  ('024', 'katon ryu', 99, 200, true),
  ('025', 'suiton ryu', 99, 200, true),
  ('026', 'raiton ryu', 99, 200, true),
  ('027', 'futon ryu', 99, 200, true),
  ('028', 'doton ryu', 99, 200, true),
  ('029', 'asura ryu', 99, 500, true),
  ('030', 'indra ryu', 99, 500, true),
  ('031', 'koryu heiho (raijuro)', 99, 200, true),
  ('032', 'koryu heiho (daichi)', 99, 200, true),
  ('033', 'koryu heiho (shiro)', 99, 200, true),
  ('034', 'koryu heiho (gama)', 99, 200, true),
  ('035', 'senko flash', 99, 300, true),
  ('036', 'atomic no ken', 99, 300, true),
  ('037', 'tetsu no ken', 99, 300, true),
  ('038', 'saru no ranbu', 0, 0, false),
  ('039', 'Punho forte', 0, 0, false),
  ('040', 'Punho gentil', 0, 0, false),
  ('041', 'Jeet kune do', 99, 200, true),
  ('042', 'RE taekwondo', 99, 250, true),
  ('043', 'Kyokushin karate', 99, 250, true),
  ('044', 'Ssamu Taekkyeon', 98, 250, true),
  ('045', 'Kaiwan', 99, 250, true),
  ('046', 'Niko', 99, 350, true),
  ('047', 'Raishin', 99, 350, true),
  ('048', 'Kure', 99, 350, true),
  ('049', 'Hakuto Shinken', 99, 450, true),
  ('050', 'Ryūsoken', 99, 450, true),
  ('051', 'Soryū', 99, 450, true),
  ('052', 'Ryusui gensai ken', 99, 450, true),
  ('053', 'Baki-dōu', 99, 500, true),
  ('054', 'Estilo Kenichi', 99, 600, true),
  ('055', 'Ansatsuken', 0, 0, false),
  ('056', 'Hakuda', 0, 0, false),
  ('057', 'Muay-bōran', 99, 470, true),
  ('058', 'Kami-te', 99, 300, true),
  ('059', 'Primal', 99, 300, true),
  ('060', 'Rokushiki', 99, 400, true),
  ('061', 'Imperium kata', 0, 0, false),
  ('062', 'Fang and coil', 0, 0, false),
  ('063', 'True Ryūsoken', 0, 0, false),
  ('064', 'Black leg', 0, 0, false),
  ('065', 'Combat Style', 99, 0, false),
  ('066', 'hiramekarei', 1, 150, true),
  ('067', 'Bashosen', 1, 300, true),
  ('068', 'benihisago', 1, 300, true),
  ('069', 'Kohaku no Johei', 1, 300, true),
  ('070', 'Kokinjo', 1, 300, true),
  ('071', 'shichiseiken', 1, 300, true),
  ('072', 'Pergaminho KKG', 99, 500, true),
  ('073', 'Pergaminho Elementar', 99, 450, true),
  ('074', 'gagamaru', 1, 300, true),
  ('075', 'katsuyu', 1, 300, true),
  ('076', 'hakuja', 1, 300, true),
  ('077', 'enma', 1, 300, true),
  ('078', 'shukaku', 0, 500, true),
  ('079', 'matatabi', 0, 500, true),
  ('080', 'isobu', 0, 500, true),
  ('081', 'songoku', 0, 500, true),
  ('082', 'kokuo', 0, 500, true),
  ('083', 'saiken', 0, 550, true),
  ('084', 'choumei', 0, 600, true),
  ('085', 'gyuuki', 0, 650, true),
  ('086', 'kurama', 0, 750, true),
  ('087', 'prodigio', 99, 300, true),
  ('088', 'colirio', 99, 30, true),
  ('089', 'pilula spec', 0, 400, true),
  ('090', 'soro spec', 0, 750, true),
  ('091', 'pilula mudar kkg', 0, 100, true),
  ('092', 'Slot de Arte Ninja', 99, 200, true),
  ('093', 'UP de Arte Ninja', 99, 50, true);
