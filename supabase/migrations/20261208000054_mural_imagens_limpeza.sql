-- =============================================================================
-- 0054 · Mural: marca de "arquivo já apagado do Storage" nas imagens.
-- Corrige a 0053: mural_imagens_orfas() devolvia também as imagens já apagadas,
-- e a limpeza agendada repetiria as mesmas para sempre.
-- Só soma: 1 coluna nova (nula) e 2 funções com a MESMA assinatura.
-- O bot Iro não usa nada daqui.
-- Desfazer: supabase/desfazer/20261208000054_mural_imagens_limpeza_desfazer.sql
-- =============================================================================

alter table public.mural_post_imagens add column if not exists arquivo_apagado_em timestamptz;

-- Só as que ainda têm arquivo no bucket e não devem mais aparecer.
create or replace function public.mural_imagens_orfas(p_limite integer default 100)
returns table(id bigint, path text) language sql stable security definer set search_path to ''
as $function$
  select i.id, i.path
  from public.mural_post_imagens i
  join public.mural_posts m on m.id = i.post_id
  where i.arquivo_apagado_em is null
    and (i.removida_em is not null
         or m.status in ('apagado', 'removido')
         or m.encerrado_em is not null
         or (m.expires_at is not null and m.expires_at <= now()))
  order by i.id
  limit least(greatest(coalesce(p_limite, 100), 1), 500);
$function$;

create or replace function public.mural_imagens_marcar_apagadas(p_ids bigint[])
returns void language sql security definer set search_path to ''
as $function$
  update public.mural_post_imagens
     set removida_em = coalesce(removida_em, now()),
         arquivo_apagado_em = coalesce(arquivo_apagado_em, now())
   where id = any (p_ids);
$function$;

-- Continuam só para o service_role (a rotina agendada da Cloudflare).
revoke all on function public.mural_imagens_orfas(integer) from public, anon, authenticated;
revoke all on function public.mural_imagens_marcar_apagadas(bigint[]) from public, anon, authenticated;
