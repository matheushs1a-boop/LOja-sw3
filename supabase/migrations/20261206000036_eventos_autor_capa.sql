-- 0036 · Eventos: autoria e envio da imagem de capa.
--
-- A tabela public.eventos já tem tudo que o editor usa (0001 + colunas visuais da 0027:
-- recompensa, requisito, local_rp, detalhes, kanji, thumb, thumb_img). Falta só:
--
-- 1. criado_por: quem criou o evento (preenchido pelo banco com a sessão, nunca pelo navegador).
-- 2. Storage: a capa enviada pelo editor vai para item-midia/eventos/<uuid>.<ext>.
--    As políticas de envio só aceitavam pasta numérica (<item_id>/), então o envio de
--    capa de evento era recusado pelo banco.
--
-- Não muda o desconto (continua 0–90%, mesma regra do comprar_item) nem quem pode escrever
-- em eventos (políticas "eventos: staff escreve" da 0010 e, se aplicada, a da 0032).

begin;

alter table public.eventos
  add column if not exists criado_por uuid references public.profiles (id) on delete set null default auth.uid();

-- Ninguém escolhe o autor pelo navegador: no insert o banco grava a sessão atual
-- e no update mantém o autor original.
create or replace function public.eventos_definir_autor()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.criado_por := auth.uid();
  else
    new.criado_por := old.criado_por;
  end if;
  return new;
end $$;
revoke all on function public.eventos_definir_autor() from public, anon, authenticated;

drop trigger if exists eventos_autor on public.eventos;
create trigger eventos_autor before insert or update on public.eventos
  for each row execute function public.eventos_definir_autor();

create index if not exists eventos_criado_por_idx on public.eventos (criado_por);

-- Capa de evento: pasta "eventos/" no bucket item-midia, só para a staff.
-- Aplicar depois da 0032 (usa public.is_moderador(): ADM, DONO e o cargo staff).
drop policy if exists "item-midia: staff envia capa de evento" on storage.objects;
create policy "item-midia: staff envia capa de evento" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'item-midia'
    and (storage.foldername(name))[1] = 'eventos'
    and (select public.is_moderador())
  );

commit;
