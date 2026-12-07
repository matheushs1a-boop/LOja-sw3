begin;

create table if not exists public.ajustes_capacidades_jogador (
  jogador_id uuid not null references public.profiles(id) on delete cascade,
  tipo text not null check (tipo in ('cargo', 'ficha', 'titulo', 'kekkei')),
  alvo text not null check (char_length(alvo) between 1 and 120),
  ativo boolean not null,
  primary key (jogador_id, tipo, alvo)
);

alter table public.ajustes_capacidades_jogador enable row level security;
revoke all on public.ajustes_capacidades_jogador from anon, authenticated;
grant select, insert, update, delete on public.ajustes_capacidades_jogador to authenticated, service_role;

drop policy if exists "ADM e dono gerenciam ajustes da loja" on public.ajustes_capacidades_jogador;
create policy "ADM e dono gerenciam ajustes da loja"
  on public.ajustes_capacidades_jogador for all to authenticated
  using (exists (select 1 from public.profiles where id = (select auth.uid()) and cargo in ('admin', 'dono')))
  with check (exists (select 1 from public.profiles where id = (select auth.uid()) and cargo in ('admin', 'dono')));

drop trigger if exists audit_ajustes_capacidades_jogador on public.ajustes_capacidades_jogador;
create trigger audit_ajustes_capacidades_jogador
  after insert or update or delete on public.ajustes_capacidades_jogador
  for each row execute function public.audit_trigger();

notify pgrst, 'reload schema';
commit;
