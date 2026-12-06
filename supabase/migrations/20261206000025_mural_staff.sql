begin;

-- Expõe apenas os logins vinculados a publicações abertas no mural.
create function public.mural_autores_publicados(p_posts bigint[])
returns table (post_id bigint, discord_username text)
language sql stable security definer set search_path = ''
as $$
  select m.id, p.discord_username
  from public.mural_posts m
  join public.profiles p on p.id = m.autor_id
  where m.status = 'publicado' and m.id = any(p_posts)
    and cardinality(p_posts) <= 40;
$$;
revoke execute on function public.mural_autores_publicados(bigint[]) from public, anon, authenticated;
grant execute on function public.mural_autores_publicados(bigint[]) to anon, authenticated;

create function public.mural_editar_staff(
  p_post bigint, p_tipo public.mural_tipo, p_titulo text, p_texto text
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_antes public.mural_posts%rowtype;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode editar publicações.';
  end if;
  if p_tipo is null or p_titulo is null or p_texto is null
     or char_length(btrim(p_titulo)) not between 3 and 60
     or char_length(btrim(p_texto)) not between 3 and 400 then
    raise exception 'dados_invalidos' using detail = 'Confira o título e os detalhes.';
  end if;

  select * into v_antes from public.mural_posts
  where id = p_post and status = 'publicado' for update;
  if not found then
    raise exception 'post_nao_encontrado' using detail = 'Anúncio não encontrado.';
  end if;

  update public.mural_posts
  set tipo = p_tipo, titulo = btrim(p_titulo), texto = btrim(p_texto)
  where id = p_post;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'mural_editado', 'mural_posts', p_post::text,
    jsonb_build_object('tipo', v_antes.tipo, 'titulo', v_antes.titulo, 'texto', v_antes.texto),
    jsonb_build_object('tipo', p_tipo, 'titulo', btrim(p_titulo), 'texto', btrim(p_texto)));
end;
$$;
revoke execute on function public.mural_editar_staff(bigint, public.mural_tipo, text, text) from public, anon, authenticated;
grant execute on function public.mural_editar_staff(bigint, public.mural_tipo, text, text) to authenticated;

commit;
