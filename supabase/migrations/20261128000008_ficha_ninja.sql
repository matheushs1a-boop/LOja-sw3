-- =====================================================================
-- Loja SW3 — 0008: ficha ninja (cartão de informações de cada jogador)
-- Cada jogador tem UMA ficha, criada automaticamente. Todos os jogadores logados podem
-- ver as fichas (são públicas no RP); só a staff edita. Saldo e inventário continuam privados.
-- profiles.vila / cla / rank ficam como legado: a fonte da verdade passa a ser ninja_fichas.
-- =====================================================================
create table public.ninja_fichas (
  jogador_id      uuid primary key references public.profiles (id) on delete cascade,
  vila            text not null default 'Vento Cinzento' check (char_length(btrim(vila)) between 2 and 30),
  kanji_vila      text check (char_length(kanji_vila) <= 4),
  cla             text check (char_length(btrim(cla)) between 2 and 30),
  rank            text not null default 'Genin'
                  check (rank in ('Estudante','Genin','Chūnin','Jōnin','Jōnin especial','ANBU','Sannin','Kage')),
  especialidade   text check (especialidade in ('Taijutsu','Kenjutsu','Ninjutsu','Genjutsu')),
  elementos       text[] not null default '{}'
                  check (elementos <@ array['fogo','agua','terra','vento','raio'] and coalesce(array_length(elementos,1),0) <= 5),
  equipe          text check (char_length(btrim(equipe)) between 2 and 40),
  observacao      text check (char_length(observacao) <= 120),
  -- atributos de 0 a 5, em passos de 0,5 (estilo databook)
  taijutsu        numeric(2,1) not null default 1 check (taijutsu between 0 and 5 and taijutsu * 2 = trunc(taijutsu * 2)),
  kenjutsu        numeric(2,1) not null default 1 check (kenjutsu between 0 and 5 and kenjutsu * 2 = trunc(kenjutsu * 2)),
  ninjutsu        numeric(2,1) not null default 1 check (ninjutsu between 0 and 5 and ninjutsu * 2 = trunc(ninjutsu * 2)),
  genjutsu        numeric(2,1) not null default 1 check (genjutsu between 0 and 5 and genjutsu * 2 = trunc(genjutsu * 2)),
  missoes_s       integer not null default 0 check (missoes_s between 0 and 9999),
  missoes_a       integer not null default 0 check (missoes_a between 0 and 9999),
  missoes_b       integer not null default 0 check (missoes_b between 0 and 9999),
  missoes_c       integer not null default 0 check (missoes_c between 0 and 9999),
  missoes_d       integer not null default 0 check (missoes_d between 0 and 9999),
  -- caminho no bucket 'retratos': <jogador_id>/<uuid>.<ext>
  retrato_path    text check (retrato_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(png|jpg|jpeg|webp)$'),
  atualizado_por  uuid references public.profiles (id) on delete set null,
  updated_at      timestamptz not null default now(),
  check (retrato_path is null or split_part(retrato_path, '/', 1) = jogador_id::text)
);
create index ninja_fichas_equipe_idx on public.ninja_fichas (equipe);
create trigger ninja_fichas_updated before update on public.ninja_fichas
  for each row execute function public.set_updated_at();

-- quem editou por último (sempre o usuário da sessão)
create or replace function public.ficha_autor()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.atualizado_por := auth.uid();
  return new;
end $$;
create trigger ninja_fichas_autor before update on public.ninja_fichas
  for each row execute function public.ficha_autor();
create trigger audit_ninja_fichas after insert or update or delete on public.ninja_fichas
  for each row execute function public.audit_trigger();

-- ficha criada junto com o perfil (e para quem já existe)
create or replace function public.criar_ficha()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.ninja_fichas (jogador_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_profile_created after insert on public.profiles
  for each row execute function public.criar_ficha();
insert into public.ninja_fichas (jogador_id, vila, cla, rank)
select id, coalesce(nullif(btrim(vila), ''), 'Vento Cinzento'),
       case when char_length(btrim(cla)) >= 2 then cla end,
       case when rank in ('Estudante','Genin','Chūnin','Jōnin','Jōnin especial','ANBU','Sannin','Kage') then rank else 'Genin' end
from public.profiles on conflict do nothing;

-- RLS: logados leem todas; só staff altera (insert/delete só pelo sistema)
alter table public.ninja_fichas enable row level security;
create policy "fichas: logados leem" on public.ninja_fichas for select to authenticated using (true);
create policy "fichas: staff edita" on public.ninja_fichas for update to authenticated
  using (public.is_staff()) with check (public.is_staff());
revoke insert, delete on public.ninja_fichas from anon, authenticated;
revoke all on public.ninja_fichas from anon;

-- Visão pronta para a tela: ficha + nome público + total de missões
create view public.fichas_publicas with (security_invoker = true) as
  select f.*, p.nome_ninja, p.discord_username, p.avatar_url,
         f.missoes_s + f.missoes_a + f.missoes_b + f.missoes_c + f.missoes_d as missoes_total
  from public.ninja_fichas f join public.perfis_publicos p on p.id = f.jogador_id;
grant select on public.fichas_publicas to authenticated;

-- Bucket dos retratos: leitura pública, só staff envia (2 MB, png/jpg/webp)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('retratos', 'retratos', true, 2097152, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;
create policy "retratos: leitura" on storage.objects for select to anon, authenticated using (bucket_id = 'retratos');
create policy "retratos: staff envia" on storage.objects for insert to authenticated with check (bucket_id = 'retratos' and public.is_staff());
create policy "retratos: staff altera" on storage.objects for update to authenticated using (bucket_id = 'retratos' and public.is_staff());
create policy "retratos: staff apaga" on storage.objects for delete to authenticated using (bucket_id = 'retratos' and public.is_staff());

-- Retratos órfãos entram na mesma limpeza diária da mídia
create or replace function public.retratos_orfaos(p_horas integer default 24)
returns setof text language sql stable security definer set search_path = public as $$
  select o.name from storage.objects o
   where o.bucket_id = 'retratos'
     and o.created_at < now() - make_interval(hours => greatest(p_horas, 1))
     and not exists (select 1 from public.ninja_fichas f where f.retrato_path = o.name)
$$;
revoke execute on function public.retratos_orfaos(integer) from public, anon, authenticated;
grant execute on function public.retratos_orfaos(integer) to service_role;

-- O bot passa a ler o rank e os atributos da ficha
create or replace function public.bot_perfil(p_discord_id text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'nome_ninja', p.nome_ninja, 'ryo', p.ryo, 'rank', f.rank, 'vila', f.vila, 'cla', f.cla,
    'atributos', jsonb_build_object('taijutsu', f.taijutsu, 'kenjutsu', f.kenjutsu, 'ninjutsu', f.ninjutsu, 'genjutsu', f.genjutsu),
    'missoes', jsonb_build_object('S', f.missoes_s, 'A', f.missoes_a, 'B', f.missoes_b, 'C', f.missoes_c, 'D', f.missoes_d),
    'inventario', coalesce((select jsonb_agg(jsonb_build_object('item', i.nome, 'raridade', i.raridade, 'quantidade', inv.quantidade) order by i.nome)
                            from public.inventario inv join public.itens i on i.id = inv.item_id
                            where inv.jogador_id = p.id), '[]'::jsonb))
  from public.profiles p left join public.ninja_fichas f on f.jogador_id = p.id
  where p.discord_id = p_discord_id
$$;
revoke execute on function public.bot_perfil(text) from public, anon, authenticated;
grant execute on function public.bot_perfil(text) to service_role;
