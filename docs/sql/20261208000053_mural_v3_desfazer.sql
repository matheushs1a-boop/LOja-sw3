-- =============================================================================
-- DESFAZER da 0053 (mural v3). Rode só se precisar voltar atrás.
-- NÃO apaga dados: as colunas e tabelas novas (mural_config, mural_post_imagens,
-- mural_denuncias, mural_suspensoes, itens.negociavel) e o bucket ficam no banco,
-- sem uso. Remove só o que muda comportamento (policies, funções novas, job do
-- pg_cron) e devolve mural_feed()/mural_publicar() como eram antes.
-- Depois rode o git revert do commit do mural e publique.
-- =============================================================================

select cron.unschedule(jobid) from cron.job where jobname = 'mural_expirar_posts';

drop policy if exists "mural: visibilidade, prazo e ocultos" on public.mural_posts;
drop policy if exists "mural-imagens: autor envia na própria pasta" on storage.objects;
drop policy if exists "mural-imagens: autor ou staff apaga" on storage.objects;

-- mural_feed() original.
create or replace function public.mural_feed()
returns table(id bigint, autor_id uuid, tipo public.mural_tipo, titulo text, texto text,
              fixado boolean, created_at timestamptz, autor text)
language sql stable security definer set search_path to ''
as $function$
  select m.id, m.autor_id, m.tipo, m.titulo, m.texto, m.fixado, m.created_at,
         case
           when nullif(p.discord_username, '') is not null then '@' || p.discord_username
           when (select auth.uid()) is not null then p.nome_ninja
           else null
         end
  from (
    select m.id, m.autor_id, m.tipo, m.titulo, m.texto, m.fixado, m.created_at
    from public.mural_posts m
    where m.status = 'publicado'
    order by m.fixado desc, m.created_at desc
    limit 40
  ) m
  join public.profiles p on p.id = m.autor_id
  order by m.fixado desc, m.created_at desc;
$function$;

-- mural_publicar() original.
create or replace function public.mural_publicar(p_tipo public.mural_tipo, p_titulo text, p_texto text)
returns bigint language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_uid    uuid := auth.uid();
  v_staff  boolean := public.is_moderador();
  v_status public.mural_status;
  v_id     bigint;
  v_tit    text := trim(coalesce(p_titulo, ''));
  v_txt    text := trim(coalesce(p_texto, ''));
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord para anunciar.';
  end if;
  if p_tipo = 'aviso' and not v_staff then
    raise exception 'sem_permissao' using detail = 'Só a staff pode publicar avisos.';
  end if;
  if char_length(v_tit) < 3 then
    raise exception 'titulo_obrigatorio' using detail = 'Dê um título ao anúncio (mínimo 3 caracteres).';
  end if;
  if char_length(v_txt) < 3 then
    raise exception 'texto_obrigatorio' using detail = 'Escreva os detalhes do anúncio.';
  end if;
  if not v_staff and (select count(*) from public.mural_posts
                       where autor_id = v_uid and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'limite_de_posts' using detail = 'Você publicou muitos anúncios. Tente de novo em uma hora.';
  end if;
  v_status := case
    when v_staff then 'publicado'
    when (select mural_requer_aprovacao from public.loja_config) then 'pendente'
    else 'publicado' end;
  insert into public.mural_posts (autor_id, tipo, titulo, texto, status)
  values (v_uid, p_tipo, left(v_tit, 60), left(v_txt, 400), v_status)
  returning id into v_id;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, 'mural_publicado', 'mural_posts', v_id::text,
          jsonb_build_object('tipo', p_tipo, 'titulo', left(v_tit, 60), 'status', v_status));
  return v_id;
end $function$;

drop function if exists public.mural_feed_v3(boolean, integer);
drop function if exists public.mural_publicar_v3(jsonb);
drop function if exists public.mural_editar_v3(bigint, jsonb);
drop function if exists public.mural_encerrar(bigint);
drop function if exists public.mural_staff_ocultar(bigint, boolean);
drop function if exists public.mural_imagens_definir(bigint, text[]);
drop function if exists public.mural_imagens_orfas(integer);
drop function if exists public.mural_imagens_marcar_apagadas(bigint[]);
drop function if exists public.mural_denunciar(bigint, text, text);
drop function if exists public.mural_denuncia_resolver(bigint, text, integer, text);
drop function if exists public.mural_config_salvar(jsonb);
drop function if exists public.staff_item_negociavel(bigint, boolean);
drop function if exists public.mural_calcular_prazo(jsonb, boolean);
drop function if exists public.mural_validar_cargos(jsonb);
drop function if exists public.mural_pode_ver(public.mural_status, boolean, timestamptz, timestamptz, text, text[], uuid);
drop function if exists public.mural_tem_cargo(text[]);
