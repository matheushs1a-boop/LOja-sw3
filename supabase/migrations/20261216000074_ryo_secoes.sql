-- =====================================================================
-- Loja SW3 — 0074: seções da Loja de Ryō editáveis pela staff
--
-- Até aqui as seções (Item, Substância, Suporte) eram fixas no código. Agora ficam em
-- ryo_secoes: a staff cria, renomeia, muda a cor, reordena e remove, e escolhe quais
-- categorias do bot entram em cada seção. Só muda a exibição no site: o bot e os itens
-- (leth_shop_stock.categoria) não são tocados. Categoria sem seção vai para a seção padrão
-- (ou "Outros", se não houver padrão).
-- Desfazer: supabase/desfazer/20261216000074_ryo_secoes_desfazer.sql
-- =====================================================================
begin;

create table if not exists public.ryo_secoes (
  id          bigint generated always as identity primary key,
  nome        text not null check (char_length(btrim(nome)) between 1 and 30),
  cor         text not null default '#D9402B' check (cor ~ '^#[0-9A-Fa-f]{6}$'),
  -- chaves das categorias do bot (sem acento, minúsculas, sem o "s" final de cada palavra)
  categorias  text[] not null default '{}' check (coalesce(array_length(categorias, 1), 0) <= 50),
  padrao      boolean not null default false,
  ordem       smallint not null default 0 check (ordem >= 0),
  updated_at  timestamptz not null default now()
);
create unique index if not exists ryo_secoes_nome_uq on public.ryo_secoes (lower(btrim(nome)));
create unique index if not exists ryo_secoes_padrao_uq on public.ryo_secoes (padrao) where padrao;

alter table public.ryo_secoes enable row level security;
revoke all on public.ryo_secoes from public, anon, authenticated;
grant select on public.ryo_secoes to authenticated;
drop policy if exists ryo_secoes_staff_le on public.ryo_secoes;
create policy ryo_secoes_staff_le on public.ryo_secoes for select to authenticated using ((select public.is_moderador()));

-- As três seções de hoje (decisão de 15/12), para nada mudar na tela ao aplicar.
insert into public.ryo_secoes (nome, cor, categorias, padrao, ordem)
select * from (values
  ('Item', '#D9402B', array['arma ninja', 'armadura', 'upgrade', 'taijutsu', 'item', 'outro'], true, 0),
  ('Substância', '#2F8F6B', array['consumivel', 'substancia'], false, 1),
  ('Suporte', '#6B3FA0', array['tecnica', 'suporte'], false, 2)
) v
where not exists (select 1 from public.ryo_secoes);

create or replace function public.ryo_categoria_chave(p text)
returns text language sql immutable set search_path = '' as $$
  -- igual a chaveCategoria() do site: sem acento, minúsculas, sem o "s" final de cada palavra
  select btrim(regexp_replace(regexp_replace(public.ryo_sem_acento(p), 's\M', '', 'g'), '\s+', ' ', 'g'))
$$;

create or replace function public.ryo_secoes_lista()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_moderador() then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'cor', cor, 'categorias', to_jsonb(categorias),
                                        'padrao', padrao, 'ordem', ordem) order by ordem, id)
      from public.ryo_secoes), '[]'::jsonb) end
$$;
revoke all on function public.ryo_secoes_lista() from public, anon;
grant execute on function public.ryo_secoes_lista() to authenticated;

create or replace function public.staff_ryo_secao_salvar(p_id bigint, p_nome text, p_cor text, p_categorias text[], p_padrao boolean)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_nome text := regexp_replace(btrim(coalesce(p_nome, '')), '\s+', ' ', 'g'); v_cats text[]; v_n int;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff edita a Loja de Ryō.';
  end if;
  if v_nome = '' or char_length(v_nome) > 30 then
    raise exception 'dados_invalidos' using detail = 'Nome da seção: de 1 a 30 caracteres.';
  end if;
  if p_cor is null or p_cor !~ '^#[0-9A-Fa-f]{6}$' then
    raise exception 'dados_invalidos' using detail = 'Cor inválida.';
  end if;
  select coalesce(array_agg(distinct public.ryo_categoria_chave(c)) filter (where btrim(c) <> ''), '{}')
    into v_cats from unnest(coalesce(p_categorias, '{}')) c;
  if exists (select 1 from public.ryo_secoes where lower(btrim(nome)) = lower(v_nome) and id is distinct from p_id) then
    raise exception 'dados_invalidos' using detail = 'Já existe uma seção com esse nome.';
  end if;
  -- Uma categoria fica numa seção só: sai das outras.
  update public.ryo_secoes set categorias = array(select x from unnest(categorias) x where x <> all (v_cats)), updated_at = now()
   where id is distinct from p_id and categorias && v_cats;
  if coalesce(p_padrao, false) then
    update public.ryo_secoes set padrao = false where padrao and id is distinct from p_id;
  end if;
  if p_id is null then
    select count(*) into v_n from public.ryo_secoes;
    if v_n >= 20 then
      raise exception 'dados_invalidos' using detail = 'Máximo de 20 seções.';
    end if;
    insert into public.ryo_secoes (nome, cor, categorias, padrao, ordem)
    values (v_nome, p_cor, v_cats, coalesce(p_padrao, false), v_n) returning id into v_id;
  else
    update public.ryo_secoes set nome = v_nome, cor = p_cor, categorias = v_cats, padrao = coalesce(p_padrao, false), updated_at = now()
     where id = p_id returning id into v_id;
    if v_id is null then
      raise exception 'nao_encontrado' using detail = 'Seção não encontrada. Recarregue a página.';
    end if;
  end if;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (auth.uid(), 'ryo_secao_salvar', 'ryo_secoes', v_id::text,
          jsonb_build_object('nome', v_nome, 'cor', p_cor, 'categorias', v_cats, 'padrao', coalesce(p_padrao, false)));
  return v_id;
end $$;
revoke all on function public.staff_ryo_secao_salvar(bigint, text, text, text[], boolean) from public, anon;
grant execute on function public.staff_ryo_secao_salvar(bigint, text, text, text[], boolean) to authenticated;

create or replace function public.staff_ryo_secao_remover(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare v public.ryo_secoes%rowtype;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff edita a Loja de Ryō.';
  end if;
  delete from public.ryo_secoes where id = p_id returning * into v;
  if v.id is not null then
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes)
    values (auth.uid(), 'ryo_secao_remover', 'ryo_secoes', p_id::text, to_jsonb(v));
  end if;
end $$;
revoke all on function public.staff_ryo_secao_remover(bigint) from public, anon;
grant execute on function public.staff_ryo_secao_remover(bigint) to authenticated;

create or replace function public.staff_ryo_secoes_ordem(p_ids bigint[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff edita a Loja de Ryō.';
  end if;
  update public.ryo_secoes s set ordem = o.pos - 1, updated_at = now()
    from unnest(p_ids) with ordinality as o(id, pos) where s.id = o.id;
end $$;
revoke all on function public.staff_ryo_secoes_ordem(bigint[]) from public, anon;
grant execute on function public.staff_ryo_secoes_ordem(bigint[]) to authenticated;

notify pgrst, 'reload schema';
commit;
