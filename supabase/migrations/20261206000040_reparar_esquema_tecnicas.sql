-- Completa o esquema de técnicas exigido pelas RPCs de importação e restauração.
-- Alguns bancos receberam as RPCs da 0032 sem as alterações de tabela da 0027.

begin;

alter table public.itens
  add column if not exists tecnicas_gerenciadas boolean not null default false;

comment on column public.itens.tecnicas_gerenciadas is
  'Quando true, a página do item usa exclusivamente item_tecnicas (já importadas/editadas pela staff) e não duplica o JSON estático do catálogo.';

-- Funções de validação ampliadas para comportar golpes existentes do bot e novas técnicas
create or replace function public.stats_validos(p jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select p is not null
     and jsonb_typeof(p) = 'array'
     and jsonb_array_length(p) <= 6
     and not exists (
       select 1 from jsonb_array_elements(p) e
       where jsonb_typeof(e) <> 'object'
          or (select count(*) from jsonb_object_keys(e)) <> 2
          or jsonb_typeof(e -> 'rotulo') is distinct from 'string'
          or jsonb_typeof(e -> 'valor')  is distinct from 'string'
          or char_length(btrim(e ->> 'rotulo')) not between 1 and 30
          or char_length(btrim(e ->> 'valor'))  not between 1 and 80
     )
$$;

create or replace function public.tags_validas(p text[])
returns boolean language sql immutable set search_path = '' as $$
  select p is not null
     and coalesce(array_ndims(p), 1) = 1
     and coalesce(array_length(p, 1), 0) <= 12
     and array_position(p, null) is null
     and not exists (select 1 from unnest(p) t where char_length(btrim(t)) not between 1 and 40)
     and (select count(distinct lower(btrim(t))) from unnest(p) t) = coalesce(array_length(p, 1), 0)
$$;

-- O PostgreSQL representa o IN antigo como = ANY em pg_get_constraintdef.
-- Remova pelo nome as restrições do esquema original (0005).
alter table public.item_tecnicas
  drop constraint if exists item_tecnicas_aba_check,
  drop constraint if exists item_tecnicas_nome_check,
  drop constraint if exists item_tecnicas_descricao_check,
  drop constraint if exists item_tecnicas_check,
  drop constraint if exists item_tecnicas_check3;

alter table public.item_tecnicas
  add column if not exists aba_rotulo  text,
  add column if not exists comando     text,
  add column if not exists condicoes   text,
  add column if not exists requisitos  text[] not null default '{}',
  add column if not exists detalhes    text,
  add column if not exists midia_url   text;

alter table public.item_tecnicas
  drop constraint if exists item_tecnicas_aba_len,
  drop constraint if exists item_tecnicas_aba_rotulo_len,
  drop constraint if exists item_tecnicas_nome_len,
  drop constraint if exists item_tecnicas_descricao_len,
  drop constraint if exists item_tecnicas_comando_len,
  drop constraint if exists item_tecnicas_condicoes_len,
  drop constraint if exists item_tecnicas_detalhes_len,
  drop constraint if exists item_tecnicas_midia_url_chk,
  drop constraint if exists item_tecnicas_midia_coerencia;

alter table public.item_tecnicas
  add constraint item_tecnicas_aba_len check (char_length(btrim(aba)) between 1 and 32),
  add constraint item_tecnicas_aba_rotulo_len check (aba_rotulo is null or char_length(btrim(aba_rotulo)) between 1 and 40),
  add constraint item_tecnicas_nome_len check (char_length(btrim(nome)) between 2 and 100),
  add constraint item_tecnicas_descricao_len check (char_length(btrim(descricao)) between 1 and 4000),
  add constraint item_tecnicas_comando_len check (comando is null or char_length(btrim(comando)) between 1 and 60),
  add constraint item_tecnicas_condicoes_len check (condicoes is null or char_length(btrim(condicoes)) <= 300),
  add constraint item_tecnicas_detalhes_len check (detalhes is null or char_length(detalhes) <= 8000),
  add constraint item_tecnicas_midia_url_chk check (midia_url is null or midia_url ~ '^https://.+'),
  add constraint item_tecnicas_midia_coerencia check (
    (midia_path is null and midia_url is null and midia_tipo is null)
    or (midia_tipo in ('imagem', 'video') and (midia_path is not null or midia_url is not null))
  );

notify pgrst, 'reload schema';

commit;
