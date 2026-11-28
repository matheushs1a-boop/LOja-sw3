-- =====================================================================
-- Loja SW3 — 0002: segurança (helpers, RLS, permissões de coluna)
-- Regra de ouro: o navegador NUNCA escreve direto em saldo, compras,
-- inventário, extrato, notas ou mural. Isso só acontece pelas funções
-- do arquivo 0003, que validam tudo no servidor.
-- =====================================================================

-- ---------- Helpers ----------
create or replace function public.meu_cargo()
returns public.cargo language sql stable security definer set search_path = public as $$
  select cargo from public.profiles where id = auth.uid()
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select cargo in ('admin', 'dono') from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_dono()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select cargo = 'dono' from public.profiles where id = auth.uid()), false)
$$;

-- ---------- Liga RLS em tudo ----------
alter table public.profiles       enable row level security;
alter table public.categorias     enable row level security;
alter table public.eventos        enable row level security;
alter table public.itens          enable row level security;
alter table public.cupons         enable row level security;
alter table public.cupom_usos     enable row level security;
alter table public.compras        enable row level security;
alter table public.inventario     enable row level security;
alter table public.ryo_transacoes enable row level security;
alter table public.player_notes   enable row level security;
alter table public.mural_posts    enable row level security;
alter table public.loja_config    enable row level security;
alter table public.audit_log      enable row level security;

-- ---------- profiles ----------
create policy "perfil: ver o próprio ou staff vê todos" on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_staff());
create policy "perfil: editar o próprio" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
-- Jogador só pode mudar estas colunas. ryo, cargo, rank etc. ficam bloqueados.
revoke update on public.profiles from authenticated, anon;
grant update (nome_ninja, tema_modo, tema_cor) on public.profiles to authenticated;
revoke insert, delete on public.profiles from authenticated, anon;

grant select on public.perfis_publicos to anon, authenticated;

-- ---------- Catálogo: leitura pública, escrita só staff ----------
create policy "categorias: leitura" on public.categorias for select to anon, authenticated using (true);
create policy "categorias: staff escreve" on public.categorias for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy "eventos: leitura dos ativos" on public.eventos for select to anon, authenticated
  using (ativo or public.is_staff());
create policy "eventos: staff escreve" on public.eventos for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy "itens: leitura dos ativos" on public.itens for select to anon, authenticated
  using (ativo or public.is_staff());
create policy "itens: staff escreve" on public.itens for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- Cupons: jogador não lista códigos. Valida pela função validar_cupom().
create policy "cupons: staff" on public.cupons for all to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy "cupom_usos: staff lê" on public.cupom_usos for select to authenticated using (public.is_staff());

-- ---------- Dados do jogador: só leitura (próprio ou staff) ----------
create policy "compras: ver as minhas" on public.compras for select to authenticated
  using (jogador_id = auth.uid() or public.is_staff());
create policy "inventario: ver o meu" on public.inventario for select to authenticated
  using (jogador_id = auth.uid() or public.is_staff());
create policy "extrato: ver o meu" on public.ryo_transacoes for select to authenticated
  using (jogador_id = auth.uid() or public.is_staff());
-- (Sem políticas de insert/update/delete = bloqueado. Escrita só via funções.)

-- ---------- Notas: só staff lê. Escrita via funções. ----------
create policy "notas: staff lê" on public.player_notes for select to authenticated using (public.is_staff());

-- ---------- Mural ----------
create policy "mural: ver publicados, os meus, ou tudo se staff" on public.mural_posts
  for select to anon, authenticated
  using (status = 'publicado' or autor_id = auth.uid() or public.is_staff());
create policy "mural: apagar o meu" on public.mural_posts
  for delete to authenticated using (autor_id = auth.uid() or public.is_staff());

-- ---------- Config e auditoria ----------
create policy "config: leitura" on public.loja_config for select to anon, authenticated using (true);
create policy "config: dono altera" on public.loja_config for update to authenticated
  using (public.is_dono()) with check (public.is_dono());
create policy "auditoria: staff lê" on public.audit_log for select to authenticated using (public.is_staff());

-- ---------- Auditoria automática das ações de staff no catálogo ----------
create or replace function public.audit_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (
    auth.uid(),
    lower(tg_op),
    tg_table_name,
    coalesce((case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'id', null),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

create trigger audit_itens      after insert or update or delete on public.itens      for each row execute function public.audit_trigger();
create trigger audit_categorias after insert or update or delete on public.categorias for each row execute function public.audit_trigger();
create trigger audit_eventos    after insert or update or delete on public.eventos    for each row execute function public.audit_trigger();
create trigger audit_cupons     after insert or update or delete on public.cupons     for each row execute function public.audit_trigger();
create trigger audit_config     after update on public.loja_config                    for each row execute function public.audit_trigger();
