-- =====================================================================
-- Loja SW3 — 0005: página do item
--   * descrição longa (editada pela staff, ao lado do card de compra)
--   * notas do item (as "caixas verdes": Criador, Limite, Requisito...)
--   * técnicas/comandos do item ou kekkei genkai (seção com abas)
--   * bucket de mídia (imagem/GIF/vídeo curto de cada técnica)
-- Autor: Claude. NÃO altere sem aprovação.
-- =====================================================================

-- ---------- Descrição longa ----------
-- Texto em Markdown simples (negrito, itálico, listas, títulos ###).
-- O front DEVE renderizar sem HTML cru (ex.: react-markdown sem rehype-raw).
alter table public.itens
  add column descricao_longa text check (char_length(descricao_longa) <= 8000 and btrim(descricao_longa) <> '');  -- vazio = null

-- ---------- Notas do item (caixas verdes) ----------
create table public.item_notas (
  id        bigint generated always as identity primary key,
  item_id   bigint not null references public.itens (id) on delete cascade,
  rotulo    text not null check (char_length(btrim(rotulo)) between 1 and 30),   -- ex.: "Criador"
  valor     text not null check (char_length(btrim(valor)) between 1 and 80),    -- ex.: "Raiden"
  cor       text not null default 'verde'
            check (cor in ('verde', 'azul', 'roxo', 'dourado', 'vermelho', 'cinza')),
  ordem     smallint not null default 0 check (ordem >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger item_notas_updated before update on public.item_notas
  for each row execute function public.set_updated_at();
create index item_notas_item_idx on public.item_notas (item_id, ordem);

-- ---------- Técnicas (moveset) ----------
create or replace function public.stats_validos(p jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select p is not null
     and jsonb_typeof(p) = 'array'
     and jsonb_array_length(p) <= 4
     and not exists (
       select 1 from jsonb_array_elements(p) e
       where jsonb_typeof(e) <> 'object'
          or (select count(*) from jsonb_object_keys(e)) <> 2
          or jsonb_typeof(e -> 'rotulo') is distinct from 'string'
          or jsonb_typeof(e -> 'valor')  is distinct from 'string'
          or char_length(btrim(e ->> 'rotulo')) not between 1 and 20
          or char_length(btrim(e ->> 'valor'))  not between 1 and 30
     )
$$;

create or replace function public.tags_validas(p text[])
returns boolean language sql immutable set search_path = '' as $$
  select p is not null
     and coalesce(array_ndims(p), 1) = 1
     and coalesce(array_length(p, 1), 0) <= 8
     and array_position(p, null) is null
     and not exists (select 1 from unnest(p) t where char_length(btrim(t)) not between 1 and 24)
     and (select count(distinct lower(btrim(t))) from unnest(p) t) = coalesce(array_length(p, 1), 0)
$$;

create table public.item_tecnicas (
  id          bigint generated always as identity primary key,
  item_id     bigint not null references public.itens (id) on delete cascade,
  aba         text not null default 'base' check (aba in ('base', 'despertar', 'finalizacao')),
  nome        text not null check (char_length(nome) between 2 and 60),
  tipo        text not null default 'especial'
              check (tipo in ('basico', 'especial', 'variante', 'passiva', 'combo', 'ultimate')),
  descricao   text not null check (char_length(descricao) between 3 and 1500),
  -- Caminho DENTRO do bucket item-midia (não a URL). A URL pública é montada na leitura.
  midia_path  text check (midia_path ~ '^[0-9]+/[0-9a-f-]{36}\.(png|jpg|jpeg|webp|gif|mp4|webm)$'),
  midia_tipo  text check (midia_tipo in ('imagem', 'video')),
  tags        text[] not null default '{}' check (public.tags_validas(tags)),
  -- até 4 pares exibidos no rodapé do card: [{"rotulo":"Dano","valor":"15"}, ...]
  stats       jsonb not null default '[]'::jsonb check (public.stats_validos(stats)),
  ordem       smallint not null default 0 check (ordem >= 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check ((midia_path is null) = (midia_tipo is null)),
  check (midia_path is null or split_part(midia_path, '/', 1) = item_id::text),
  check (midia_path is null or (midia_tipo = 'video') = (midia_path ~ '\.(mp4|webm)$')),
  check (char_length(btrim(nome)) >= 2 and char_length(btrim(descricao)) >= 3)
);
create index item_tecnicas_item_idx on public.item_tecnicas (item_id, aba, ordem);
create trigger item_tecnicas_updated before update on public.item_tecnicas
  for each row execute function public.set_updated_at();

-- ---------- RLS: leitura pública (se o item está ativo), escrita só staff ----------
alter table public.item_notas    enable row level security;
alter table public.item_tecnicas enable row level security;

create policy "item_notas: leitura" on public.item_notas for select to anon, authenticated
  using (public.is_staff() or exists (select 1 from public.itens i where i.id = item_id and i.ativo));
create policy "item_notas: staff escreve" on public.item_notas for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy "item_tecnicas: leitura" on public.item_tecnicas for select to anon, authenticated
  using (public.is_staff() or exists (select 1 from public.itens i where i.id = item_id and i.ativo));
create policy "item_tecnicas: staff escreve" on public.item_tecnicas for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

create trigger audit_item_notas    after insert or update or delete on public.item_notas    for each row execute function public.audit_trigger();
create trigger audit_item_tecnicas after insert or update or delete on public.item_tecnicas for each row execute function public.audit_trigger();

-- ---------- Auditoria: ignora mudanças só de ordem feitas pelo item_reordenar (ele grava 1 linha resumida) ----------
create or replace function public.audit_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and (
       (current_setting('sw3.sistema', true) = '1'
        and (to_jsonb(new) - 'estoque' - 'usos' - 'updated_at') = (to_jsonb(old) - 'estoque' - 'usos' - 'updated_at'))
    or (current_setting('sw3.reordenando', true) = '1'
        and (to_jsonb(new) - 'ordem' - 'updated_at') = (to_jsonb(old) - 'ordem' - 'updated_at'))) then
    return new;
  end if;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), lower(tg_op), tg_table_name,
          (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'id',
          case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

-- ---------- Reordenar (arrastar e soltar no editor) ----------
-- p_ids = lista COMPLETA e ordenada:
--   item_notas    → todas as notas do item
--   item_tecnicas → todas as técnicas de UMA aba do item
create or replace function public.item_reordenar(p_tabela text, p_item_id bigint, p_ids bigint[])
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_total  integer;
  v_abas   integer;
  v_n      integer := coalesce(array_length(p_ids, 1), 0);
  v_upd    integer;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode reordenar.';
  end if;
  if p_tabela not in ('item_notas', 'item_tecnicas') then
    raise exception 'tabela_invalida' using detail = 'Tabela inválida.';
  end if;
  if v_n = 0 or array_position(p_ids, null) is not null
     or (select count(distinct x) from unnest(p_ids) x) <> v_n then
    raise exception 'lista_invalida' using detail = 'Lista de ordem inválida. Recarregue a página.';
  end if;

  if p_tabela = 'item_notas' then
    select count(*) filter (where id = any (p_ids)), count(*) into v_upd, v_total
      from public.item_notas where item_id = p_item_id;
    v_abas := 1;
  else
    select count(distinct aba) into v_abas from public.item_tecnicas where item_id = p_item_id and id = any (p_ids);
    select count(*) into v_total from public.item_tecnicas
     where item_id = p_item_id
       and aba = (select aba from public.item_tecnicas where id = p_ids[1] and item_id = p_item_id);
    select count(*) into v_upd from public.item_tecnicas where item_id = p_item_id and id = any (p_ids);
  end if;
  if v_abas <> 1 or v_upd <> v_n or v_total <> v_n then
    raise exception 'lista_desatualizada' using detail = 'A lista mudou enquanto você editava. Recarregue a página.';
  end if;

  perform set_config('sw3.reordenando', '1', true);
  execute format(
    'update public.%I t set ordem = x.pos - 1
       from unnest($1) with ordinality as x(id, pos)
      where t.id = x.id and t.item_id = $2', p_tabela)
  using p_ids, p_item_id;
  get diagnostics v_upd = row_count;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (auth.uid(), 'reordenar', p_tabela, p_item_id::text, jsonb_build_object('ids', p_ids));
  return v_upd;
end $$;
revoke execute on function public.item_reordenar(text, bigint, bigint[]) from public, anon;
grant execute on function public.item_reordenar(text, bigint, bigint[]) to authenticated;
-- (a assinatura agora retorna integer: quantas linhas foram reordenadas)
grant execute on function public.stats_validos(jsonb), public.tags_validas(text[]) to anon, authenticated, service_role;

-- ---------- Storage: mídia das técnicas ----------
-- Bucket público para leitura. Só a staff envia, troca ou apaga.
-- Limite de 8 MB; apenas imagem (png/jpg/webp/gif) e vídeo curto (mp4/webm).
-- Caminho esperado: item-midia/<item_id>/<uuid>.<ext>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('item-midia', 'item-midia', true, 8388608,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'])
on conflict (id) do nothing;

create policy "item-midia: leitura pública" on storage.objects for select to anon, authenticated
  using (bucket_id = 'item-midia');
create policy "item-midia: staff envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'item-midia' and public.is_staff());
create policy "item-midia: staff altera" on storage.objects for update to authenticated
  using (bucket_id = 'item-midia' and public.is_staff());
create policy "item-midia: staff apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'item-midia' and public.is_staff());

-- ---------- Limpeza de mídia órfã ----------
-- Regra: o front NUNCA apaga arquivos na hora (isso quebraria o "Desfazer").
-- Um job agendado (service_role) chama esta função e apaga do bucket os caminhos
-- retornados: arquivos sem técnica apontando para eles, criados há mais de p_horas.
-- Cobre: upload cancelado, mídia trocada/removida, técnica ou item excluído.
create or replace function public.midias_orfas(p_horas integer default 24)
returns setof text language sql stable security definer set search_path = public as $$
  select o.name from storage.objects o
   where o.bucket_id = 'item-midia'
     and o.created_at < now() - make_interval(hours => greatest(p_horas, 1))
     and not exists (select 1 from public.item_tecnicas t where t.midia_path = o.name)
$$;
revoke execute on function public.midias_orfas(integer) from public, anon, authenticated;
grant execute on function public.midias_orfas(integer) to service_role;

-- ---------- Exemplo (pode apagar): técnicas da Lâmina da Lua Rubra ----------
update public.itens set descricao_longa =
'Forjada sob a última lua vermelha, a lâmina absorve o chakra de quem a empunha.

### Como funciona
- Cada golpe acumula **1 marca lunar** no alvo (máx. 3).
- Com 3 marcas, a próxima técnica especial causa **dano dobrado**.

*Item único: só existe uma no servidor.*'
where slug = 'lamina-da-lua-rubra';

insert into public.item_notas (item_id, rotulo, valor, cor, ordem)
select i.id, v.rotulo, v.valor, v.cor, v.ordem
from public.itens i, (values
  ('Criador',   'Raiden',             'verde',   0),
  ('Requisito', 'Rank Chūnin',        'azul',    1),
  ('Observação','Não pode ser trocado','vermelho',2)
) as v(rotulo, valor, cor, ordem)
where i.slug = 'lamina-da-lua-rubra';

insert into public.item_tecnicas (item_id, aba, nome, tipo, descricao, tags, stats, ordem)
select i.id, v.aba, v.nome, v.tipo, v.descricao, v.tags, v.stats::jsonb, v.ordem
from public.itens i, (values
  ('base', 'Corte crescente', 'basico',
   'Um corte horizontal rápido. Aplica 1 marca lunar no alvo.',
   array['Rápido'], '[{"rotulo":"Dano","valor":"8"},{"rotulo":"Chakra","valor":"0"},{"rotulo":"Recarga","valor":"Nenhuma"}]', 0),
  ('base', 'Eclipse rubro', 'especial',
   'Usada durante a preparação de outro golpe, cancela o ataque sem atraso e deixa a técnica pronta de novo. Serve para enganar o oponente.',
   array['Sem armadura', 'Finta'], '[{"rotulo":"Dano","valor":"Nenhum"},{"rotulo":"Chakra","valor":"10"},{"rotulo":"Recarga","valor":"1 turno"}]', 1),
  ('base', 'Eclipse rubro: arremesso', 'variante',
   'Se houver um objeto por perto, o golpe o arremessa contra o alvo. Diferente da versão normal, esta gasta chakra extra.',
   array['Imbloqueável', 'Sem armadura', 'Ignora derrubada', 'Projétil'], '[{"rotulo":"Dano","valor":"15 (objeto)"},{"rotulo":"Chakra","valor":"20"},{"rotulo":"Recarga","valor":"2 turnos"}]', 2),
  ('despertar', 'Maré de sangue', 'ultimate',
   'Consome todas as marcas lunares e libera uma onda em área. O dano aumenta 10 por marca consumida.',
   array['Imbloqueável', 'Área', 'Ignora esquiva'], '[{"rotulo":"Dano","valor":"30 + 10/marca"},{"rotulo":"Chakra","valor":"50"},{"rotulo":"Recarga","valor":"1 por cena"}]', 0)
) as v(aba, nome, tipo, descricao, tags, stats, ordem)
where i.slug = 'lamina-da-lua-rubra';
