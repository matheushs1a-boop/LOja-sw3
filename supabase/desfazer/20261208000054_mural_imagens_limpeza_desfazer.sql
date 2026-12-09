-- DESFAZER da 0054: volta as duas funções da 0053. A coluna arquivo_apagado_em fica (sem uso).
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

revoke all on function public.mural_imagens_orfas(integer) from public, anon, authenticated;
revoke all on function public.mural_imagens_marcar_apagadas(bigint[]) from public, anon, authenticated;
