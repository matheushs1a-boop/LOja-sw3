-- 0056: o feed do mural não devolve mais anúncios apagados/removidos.
--
-- Bug: mural_pode_ver libera tudo para quem é moderador, então o
-- mural_feed_v3(p_so_restritos => true) da staff trazia de volta os anúncios
-- já apagados (o filtro "status <> 'publicado'" os puxava para a lista). No
-- site eles reapareciam depois de "Anúncio apagado" e não dava para editar
-- (mural_editar_v3/mural_editar_staff recusam anúncio apagado), além de
-- ocuparem as 60 vagas do feed restrito.
--
-- O site já filtra esses status (bootstrap.ts); esta migration tira a carga do
-- feed. Mesma assinatura e mesmas regras de visibilidade da 0053.
create or replace function public.mural_feed_v3(p_so_restritos boolean default false, p_limite integer default 60)
returns table(
  id bigint, autor_id uuid, tipo public.mural_tipo, titulo text, texto text, fixado boolean,
  created_at timestamptz, editado_em timestamptz, de_staff boolean, expires_at timestamptz,
  encerrado_em timestamptz, visibilidade text, interacao text, pode_interagir boolean,
  oculto boolean, status public.mural_status,
  autor_nome text, autor_discord text, autor_discord_id text, autor_avatar text,
  autor_foto_ficha text, autor_cla text, autor_rank text, autor_cargo text,
  imagens text[])
language sql stable security definer set search_path to ''
as $function$
  select m.id, m.autor_id, m.tipo, m.titulo, m.texto, m.fixado,
         m.created_at, m.editado_em, m.de_staff, m.expires_at,
         m.encerrado_em, m.visibilidade, m.interacao,
         (select auth.uid()) is not null and (m.interacao = 'todos' or public.is_moderador()
            or m.autor_id = (select auth.uid()) or public.mural_tem_cargo(m.interacao_cargos)),
         m.oculto, m.status,
         p.nome_ninja, nullif(p.discord_username, ''), p.discord_id, p.avatar_url,
         nullif(ps.fotodorgshinobi, ''), coalesce(nullif(ps.clan, ''), p.cla), p.rank, p.cargo::text,
         coalesce((select array_agg(i.path order by i.ordem) from public.mural_post_imagens i
                   where i.post_id = m.id and i.removida_em is null), '{}')
  from public.mural_posts m
  join public.profiles p on p.id = m.autor_id
  left join public.player_status ps on ps.user_id = p.discord_id
  where public.mural_pode_ver(m.status, m.oculto, m.encerrado_em, m.expires_at, m.visibilidade, m.visivel_cargos, m.autor_id)
    and m.status not in ('apagado', 'removido')
    and (not coalesce(p_so_restritos, false) or m.visibilidade <> 'todos'
         or m.oculto or m.status <> 'publicado' or m.encerrado_em is not null)
  order by m.fixado desc, m.created_at desc
  limit least(greatest(coalesce(p_limite, 60), 1), 100);
$function$;
grant execute on function public.mural_feed_v3(boolean, integer) to anon, authenticated;
