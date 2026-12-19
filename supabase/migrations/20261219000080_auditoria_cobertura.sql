-- 0080 · Cobertura da auditoria: autor, estado anterior e motivo que faltavam.
-- Só muda o que cada função grava em audit_log. Regras, retornos e permissões são os mesmos.
-- Vale daqui para frente; registros antigos não são alterados.
-- conta_anonimizada continua sem o nome antigo de propósito (é o que a anonimização apaga).
-- Desfazer: supabase/desfazer/20261219000080_auditoria_cobertura_desfazer.sql

begin;

CREATE OR REPLACE FUNCTION public.audit_trigger()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_linha jsonb;
begin
  -- A 0081 grava um registro só, com motivo e ligação ao original.
  if current_setting('sw3.retrocedendo', true) = '1' then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and (
       (current_setting('sw3.sistema', true) = '1'
        and (to_jsonb(new) - 'estoque' - 'usos' - 'updated_at') = (to_jsonb(old) - 'estoque' - 'usos' - 'updated_at'))
    or (current_setting('sw3.reordenando', true) = '1'
        and (to_jsonb(new) - 'ordem' - 'updated_at') = (to_jsonb(old) - 'ordem' - 'updated_at'))) then
    return new;
  end if;
  v_linha := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), lower(tg_op), tg_table_name,
          coalesce(v_linha ->> 'id', v_linha ->> 'jogador_id'),
          case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end);
  return coalesce(new, old);
end $function$;

CREATE OR REPLACE FUNCTION public.mural_encerrar(p_post bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_m public.mural_posts%rowtype;
begin
  select * into v_m from public.mural_posts where id = p_post for update;
  if not found or (v_m.autor_id <> auth.uid() and not public.is_moderador()) then
    raise exception 'post_nao_encontrado' using detail = 'Anúncio não encontrado.';
  end if;
  update public.mural_posts set encerrado_em = coalesce(encerrado_em, now()) where id = p_post;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'mural_encerrado', 'mural_posts', p_post::text,
          jsonb_build_object('titulo', v_m.titulo, 'encerrado_em', v_m.encerrado_em),
          jsonb_build_object('titulo', v_m.titulo, 'encerrado_em', coalesce(v_m.encerrado_em, now()), 'jogador_id', v_m.autor_id));
end $function$;

CREATE OR REPLACE FUNCTION public.avaliar_missao(p_registro bigint, p_aprovar boolean, p_motivo text DEFAULT NULL::text, p_recompensa_override integer DEFAULT NULL::integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid   uuid := auth.uid();
  v_r     public.missoes_jogador%rowtype;
  v_m     public.missoes%rowtype;
  v_rec   integer;
  v_saldo numeric;
begin
  if not public.is_staff() then raise exception 'sem_permissao' using detail = 'Só a staff avalia missões.'; end if;
  select * into v_r from public.missoes_jogador where id = p_registro for update;
  if not found or v_r.status <> 'aguardando' then
    raise exception 'nao_aguardando' using detail = 'Esta entrega já foi avaliada ou não existe.';
  end if;
  if v_r.jogador_id = v_uid and not public.is_dono() then
    raise exception 'sem_permissao' using detail = 'Peça a outro membro da staff para avaliar a sua missão.';
  end if;
  select * into v_m from public.missoes where id = v_r.missao_id;
  v_rec := coalesce(p_recompensa_override, v_m.recompensa_ryo);
  if v_rec < 0 or v_rec > 1000000 then
    raise exception 'valor_invalido' using detail = 'A recompensa precisa ficar entre 0 e 1.000.000 S Ryō.';
  end if;

  if p_aprovar then
    update public.missoes_jogador set status = 'concluida', avaliada_em = now(), avaliada_por = v_uid where id = v_r.id;
    if v_rec > 0 then
      if to_regprocedure('public.iro_creditar(uuid, text, numeric)') is not null then
        v_saldo := public.iro_creditar(v_r.jogador_id, 'sryo', v_rec);
      else
        update public.profiles set ryo = ryo + v_rec where id = v_r.jogador_id returning ryo into v_saldo;
      end if;
      insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, autor_id)
      values (v_r.jogador_id, v_rec, greatest(0, trunc(v_saldo))::bigint, 'missao', left('Missão: ' || v_m.titulo, 200), v_uid);
    end if;
    execute format('update public.ninja_fichas set %I = %I + 1 where jogador_id = $1',
                   'missoes_' || lower(v_m.rank), 'missoes_' || lower(v_m.rank)) using v_r.jogador_id;
  else
    if char_length(btrim(coalesce(p_motivo, ''))) < 3 then
      raise exception 'motivo_obrigatorio' using detail = 'Diga ao jogador por que a entrega foi rejeitada.';
    end if;
    update public.missoes_jogador
       set status = 'rejeitada', avaliada_em = now(), avaliada_por = v_uid, motivo = left(btrim(p_motivo), 200), disponivel_em = now()
     where id = v_r.id;
  end if;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, case when p_aprovar then 'missao_aprovada' else 'missao_rejeitada' end, 'missoes_jogador', v_r.id::text,
          jsonb_build_object('status', v_r.status),
          jsonb_build_object('status', case when p_aprovar then 'concluida' else 'rejeitada' end, 'jogador_id', v_r.jogador_id, 'missao', v_m.titulo, 'recompensa', case when p_aprovar then v_rec else 0 end,
                             'recompensa_original', v_m.recompensa_ryo, 'motivo', p_motivo));
end $function$;

CREATE OR REPLACE FUNCTION public.avaliar_missao(p_registro bigint, p_aprovar boolean, p_motivo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_r   public.missoes_jogador%rowtype;
  v_m   public.missoes%rowtype;
  v_saldo numeric;
begin
  if not public.is_staff() then raise exception 'sem_permissao' using detail = 'Só a staff avalia missões.'; end if;
  select * into v_r from public.missoes_jogador where id = p_registro for update;
  if not found or v_r.status <> 'aguardando' then
    raise exception 'nao_aguardando' using detail = 'Esta entrega já foi avaliada ou não existe.';
  end if;
  if v_r.jogador_id = v_uid and not public.is_dono() then
    raise exception 'sem_permissao' using detail = 'Peça a outro membro da staff para avaliar a sua missão.';
  end if;
  select * into v_m from public.missoes where id = v_r.missao_id;

  if p_aprovar then
    update public.missoes_jogador set status = 'concluida', avaliada_em = now(), avaliada_por = v_uid where id = v_r.id;
    if v_m.recompensa_ryo > 0 then
      v_saldo := public.iro_creditar(v_r.jogador_id, 'sryo', v_m.recompensa_ryo);
      insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, autor_id, moeda)
      values (v_r.jogador_id, v_m.recompensa_ryo, greatest(0, trunc(v_saldo))::bigint, 'missao',
              left('Missão: ' || v_m.titulo, 200), v_uid, 'sryo');
    end if;
    execute format('update public.ninja_fichas set %I = %I + 1 where jogador_id = $1',
                   'missoes_' || lower(v_m.rank), 'missoes_' || lower(v_m.rank)) using v_r.jogador_id;
  else
    if char_length(btrim(coalesce(p_motivo, ''))) < 3 then
      raise exception 'motivo_obrigatorio' using detail = 'Diga ao jogador por que a entrega foi rejeitada.';
    end if;
    update public.missoes_jogador
       set status = 'rejeitada', avaliada_em = now(), avaliada_por = v_uid, motivo = left(btrim(p_motivo), 200), disponivel_em = now()
     where id = v_r.id;
  end if;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, case when p_aprovar then 'missao_aprovada' else 'missao_rejeitada' end, 'missoes_jogador', v_r.id::text,
          jsonb_build_object('status', v_r.status),
          jsonb_build_object('status', case when p_aprovar then 'concluida' else 'rejeitada' end, 'jogador_id', v_r.jogador_id, 'missao', v_m.titulo, 'recompensa', case when p_aprovar then v_m.recompensa_ryo else 0 end, 'motivo', p_motivo));
end $function$;

CREATE OR REPLACE FUNCTION public.desistir_missao()
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_r   public.missoes_jogador%rowtype;
  v_ate timestamptz;
begin
  if v_uid is null then raise exception 'nao_autenticado' using detail = 'Entre com o Discord.'; end if;
  select * into v_r from public.missoes_jogador where jogador_id = v_uid and status = 'em_andamento' for update;
  if not found then raise exception 'sem_missao' using detail = 'Você não está em nenhuma missão.'; end if;
  v_ate := now() + public.missao_recarga((select tipo from public.missoes where id = v_r.missao_id));
  update public.missoes_jogador set status = 'abandonada', disponivel_em = v_ate where id = v_r.id;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, 'missao_abandonada', 'missoes_jogador', v_r.id::text,
          jsonb_build_object('status', v_r.status),
          jsonb_build_object('status', 'abandonada', 'jogador_id', v_uid, 'missao', (select titulo from public.missoes where id = v_r.missao_id)));
  return v_ate;
end $function$;

CREATE OR REPLACE FUNCTION public.entregar_missao(p_relato text DEFAULT NULL::text)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_r   public.missoes_jogador%rowtype;
  v_ate timestamptz;
begin
  if v_uid is null then raise exception 'nao_autenticado' using detail = 'Entre com o Discord.'; end if;
  select * into v_r from public.missoes_jogador where jogador_id = v_uid and status = 'em_andamento' for update;
  if not found then raise exception 'sem_missao' using detail = 'Você não está em nenhuma missão.'; end if;
  v_ate := now() + public.missao_recarga((select tipo from public.missoes where id = v_r.missao_id));
  update public.missoes_jogador
     set status = 'aguardando', entregue_em = now(), disponivel_em = v_ate, relato = left(nullif(btrim(p_relato), ''), 600)
   where id = v_r.id;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, 'missao_entregue', 'missoes_jogador', v_r.id::text,
          jsonb_build_object('status', v_r.status),
          jsonb_build_object('status', 'aguardando', 'jogador_id', v_uid, 'missao', (select titulo from public.missoes where id = v_r.missao_id)));
  return v_ate;
end $function$;

CREATE OR REPLACE FUNCTION public.item_reordenar(p_tabela text, p_item_id bigint, p_ids bigint[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_total  integer;
  v_abas   integer;
  v_n      integer := coalesce(array_length(p_ids, 1), 0);
  v_upd    integer;
  v_antes  jsonb;
begin
  if not public.is_moderador() then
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

  execute format('select jsonb_agg(t.nome order by t.ordem, t.id) from (select id, ordem, %s as nome from public.%I where item_id = $1 and id = any ($2)) t',
                 case when p_tabela = 'item_notas' then 'rotulo' else 'nome' end, p_tabela)
    into v_antes using p_item_id, p_ids;
  perform set_config('sw3.reordenando', '1', true);
  execute format(
    'update public.%I t set ordem = x.pos - 1
       from unnest($1) with ordinality as x(id, pos)
      where t.id = x.id and t.item_id = $2', p_tabela)
  using p_ids, p_item_id;
  get diagnostics v_upd = row_count;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'reordenar', p_tabela, p_item_id::text,
          jsonb_build_object('ordem', v_antes),
          jsonb_build_object('ids', p_ids, 'item', (select nome from public.itens where id = p_item_id), 'ordem',
            case when p_tabela = 'item_notas'
                 then (select jsonb_agg(n.rotulo order by n.ordem, n.id) from public.item_notas n where n.item_id = p_item_id and n.id = any (p_ids))
                 else (select jsonb_agg(n.nome order by n.ordem, n.id) from public.item_tecnicas n where n.item_id = p_item_id and n.id = any (p_ids)) end));
  return v_upd;
end $function$;

CREATE OR REPLACE FUNCTION public.mural_config_salvar(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_antes jsonb;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff configura o mural.';
  end if;
  select to_jsonb(c) - 'id' - 'updated_at' into v_antes from public.mural_config c where id for update;
  update public.mural_config set
    limite_ativos_por_player = coalesce((p ->> 'limite_ativos_por_player')::int, limite_ativos_por_player),
    sem_limite_so_staff = coalesce((p ->> 'sem_limite_so_staff')::boolean, sem_limite_so_staff),
    max_imagens = coalesce((p ->> 'max_imagens')::int, max_imagens),
    convite_troca_min = coalesce((p ->> 'convite_troca_min')::int, convite_troca_min),
    troca_desconexao_seg = coalesce((p ->> 'troca_desconexao_seg')::int, troca_desconexao_seg),
    max_trocas_abertas = coalesce((p ->> 'max_trocas_abertas')::int, max_trocas_abertas),
    updated_at = now()
  where id;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'mural_config', 'mural_config', 'true', v_antes,
          (select to_jsonb(c) - 'id' - 'updated_at' from public.mural_config c where id));
end $function$;

CREATE OR REPLACE FUNCTION public.mural_denuncia_resolver(p_denuncia bigint, p_acao text, p_horas integer DEFAULT NULL::integer, p_nota text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_d public.mural_denuncias%rowtype;
  v_autor uuid;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff resolve denúncias.';
  end if;
  select * into v_d from public.mural_denuncias where id = p_denuncia for update;
  if not found then
    raise exception 'nao_encontrado' using detail = 'Denúncia não encontrada.';
  end if;
  select autor_id into v_autor from public.mural_posts where id = v_d.post_id;
  if p_acao = 'remover' then
    update public.mural_posts set status = 'removido', moderado_por = auth.uid() where id = v_d.post_id;
  elsif p_acao = 'suspender' then
    if p_horas is null or p_horas not between 1 and 8760 then
      raise exception 'dados_invalidos' using detail = 'Informe a suspensão em horas (1 a 8760).';
    end if;
    insert into public.mural_suspensoes (jogador_id, ate, motivo, por)
    values (v_autor, now() + make_interval(hours => p_horas), coalesce(p_nota, v_d.motivo), auth.uid())
    on conflict (jogador_id) do update set ate = excluded.ate, motivo = excluded.motivo, por = excluded.por, created_at = now();
  elsif p_acao = 'avisar' then
    insert into public.player_notes (jogador_id, texto, tipo, status, autor_id)
    values (v_autor, left('Aviso do mural: ' || coalesce(p_nota, v_d.motivo), 300), 'mural', 'pendente', auth.uid());
  elsif p_acao <> 'descartar' then
    raise exception 'dados_invalidos' using detail = 'Ação inválida.';
  end if;
  update public.mural_denuncias
     set status = case when p_acao = 'descartar' then 'descartada' else 'resolvida' end,
         acao = p_acao, resolvido_por = auth.uid(), resolvido_em = now()
   where id = p_denuncia;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'mural_denuncia_' || p_acao, 'mural_denuncias', p_denuncia::text,
          jsonb_build_object('status', v_d.status),
          jsonb_build_object('status', case when p_acao = 'descartar' then 'descartada' else 'resolvida' end,
                             'post', v_d.post_id, 'horas', p_horas, 'jogador_id', v_autor,
                             'titulo', (select titulo from public.mural_posts where id = v_d.post_id),
                             'motivo', coalesce(p_nota, v_d.motivo)));
end $function$;

CREATE OR REPLACE FUNCTION public.mural_staff_ocultar(p_post bigint, p_oculto boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_antes public.mural_posts%rowtype;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff oculta anúncios.';
  end if;
  select * into v_antes from public.mural_posts where id = p_post for update;
  update public.mural_posts
     set oculto = coalesce(p_oculto, true),
         oculto_por = case when coalesce(p_oculto, true) then auth.uid() end,
         oculto_em = case when coalesce(p_oculto, true) then now() end
   where id = p_post;
  if not found then
    raise exception 'post_nao_encontrado' using detail = 'Anúncio não encontrado.';
  end if;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'mural_ocultado', 'mural_posts', p_post::text, jsonb_build_object('oculto', v_antes.oculto),
          jsonb_build_object('oculto', coalesce(p_oculto, true), 'titulo', v_antes.titulo, 'jogador_id', v_antes.autor_id));
end $function$;

CREATE OR REPLACE FUNCTION public.staff_cancelar_missao_jogador(p_jogador uuid, p_com_recarga boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_r   public.missoes_jogador%rowtype;
  v_ate timestamptz;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode cancelar a missão de um jogador.';
  end if;

  select * into v_r
    from public.missoes_jogador
   where jogador_id = p_jogador
     and status = 'em_andamento'
   for update;

  if not found then
    raise exception 'sem_missao' using detail = 'Este jogador não tem missão em andamento.';
  end if;

  if p_com_recarga then
    v_ate := now() + public.missao_recarga((select tipo from public.missoes where id = v_r.missao_id));
  else
    v_ate := now();
  end if;

  update public.missoes_jogador
     set status = 'abandonada',
         disponivel_em = v_ate,
         avaliada_em = now(),
         avaliada_por = auth.uid()
   where id = v_r.id;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (
    auth.uid(),
    'missao_cancelada_staff',
    'missoes_jogador',
    v_r.id::text,
    jsonb_build_object('status', v_r.status),
    jsonb_build_object('status', 'abandonada', 'jogador_id', p_jogador, 'missao_id', v_r.missao_id, 'com_recarga', p_com_recarga,
                       'missao', (select titulo from public.missoes where id = v_r.missao_id))
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.staff_definir_timer_missao(p_jogador uuid, p_missao bigint, p_disponivel_em timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_m         public.missoes%rowtype;
  v_ultimo    public.missoes_jogador%rowtype;
  v_agora     timestamptz := now();
  v_alvo      timestamptz;
  v_antes     timestamptz;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode ajustar timers de missões.';
  end if;

  perform 1 from public.profiles where id = p_jogador for update;
  if not found then
    raise exception 'jogador_nao_encontrado' using detail = 'Jogador não encontrado.';
  end if;

  select * into v_m from public.missoes where id = p_missao;
  if not found then
    raise exception 'missao_nao_encontrada' using detail = 'Missão não encontrada.';
  end if;

  select max(disponivel_em) into v_antes from public.missoes_jogador
   where jogador_id = p_jogador and missao_id = p_missao and disponivel_em > v_agora;

  if p_disponivel_em is null or p_disponivel_em <= v_agora then
    -- Zera qualquer recarga futura dessa missão apenas para este jogador.
    update public.missoes_jogador
       set disponivel_em = v_agora
     where jogador_id = p_jogador
       and missao_id = p_missao
       and disponivel_em > v_agora;

    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
    values (
      auth.uid(),
      'missao_timer_zerado',
      'missoes_jogador',
      p_missao::text,
      jsonb_build_object('disponivel_em', v_antes),
      jsonb_build_object('jogador_id', p_jogador, 'missao_id', p_missao, 'missao', v_m.titulo, 'disponivel_em', null)
    );
    return null;
  end if;

  if p_disponivel_em > v_agora + interval '365 days' then
    raise exception 'dados_invalidos' using detail = 'Use um prazo de até 365 dias.';
  end if;

  v_alvo := p_disponivel_em;

  select * into v_ultimo
    from public.missoes_jogador
   where jogador_id = p_jogador
     and missao_id = p_missao
   order by iniciada_em desc, id desc
   limit 1
   for update;

  if found and v_ultimo.status = 'em_andamento' then
    raise exception 'missao_em_andamento'
      using detail = 'Este jogador está com a missão em andamento agora. Cancele-a antes de definir um timer de recarga.';
  end if;

  -- Garante que nenhum registro antigo mantenha um prazo maior do que o novo timer escolhido.
  update public.missoes_jogador
     set disponivel_em = v_alvo
   where jogador_id = p_jogador
     and missao_id = p_missao
     and disponivel_em > v_alvo;

  if found and v_ultimo.status in ('aguardando', 'concluida', 'abandonada') then
    update public.missoes_jogador
       set disponivel_em = v_alvo
     where id = v_ultimo.id;
  else
    insert into public.missoes_jogador (
      jogador_id, missao_id, status, relato, entregue_em, avaliada_em, avaliada_por, disponivel_em
    ) values (
      p_jogador, p_missao, 'concluida', 'Timer individual definido pela staff',
      v_agora, v_agora, auth.uid(), v_alvo
    );
  end if;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (
    auth.uid(),
    'missao_timer_definido',
    'missoes_jogador',
    p_missao::text,
    jsonb_build_object('disponivel_em', v_antes),
    jsonb_build_object(
      'jogador_id', p_jogador,
      'missao_id', p_missao,
      'missao', v_m.titulo,
      'disponivel_em', v_alvo
    )
  );
  return v_alvo;
end;
$function$;

CREATE OR REPLACE FUNCTION public.staff_garganta_salvar_item(p_id bigint DEFAULT NULL::bigint, p_nome text DEFAULT ''::text, p_descricao text DEFAULT ''::text, p_moeda text DEFAULT 'sryo'::text, p_preco integer DEFAULT 0, p_estoque integer DEFAULT NULL::integer, p_raridade raridade DEFAULT 'epico'::raridade, p_efeito_texto text DEFAULT 'normal'::text, p_imagem_url text DEFAULT NULL::text, p_ativo boolean DEFAULT true, p_ordem integer DEFAULT 0)
 RETURNS garganta_itens
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_row public.garganta_itens%rowtype;
  v_antes public.garganta_itens%rowtype;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Apenas a staff pode editar a Garganta.';
  end if;

  if trim(coalesce(p_nome, '')) = '' then
    raise exception 'nome_invalido' using detail = 'Informe o nome do item.';
  end if;

  if p_id is null then
    insert into public.garganta_itens (nome, descricao, moeda, preco, estoque, raridade, efeito_texto, imagem_url, ativo, ordem)
    values (
      trim(p_nome),
      coalesce(trim(p_descricao), ''),
      coalesce(p_moeda, 'sryo'),
      greatest(0, coalesce(p_preco, 0)),
      p_estoque,
      coalesce(p_raridade, 'epico'),
      coalesce(p_efeito_texto, 'normal'),
      nullif(trim(coalesce(p_imagem_url, '')), ''),
      coalesce(p_ativo, true),
      coalesce(p_ordem, 0)
    )
    returning * into v_row;

    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
    values (auth.uid(), 'garganta_item_criado', 'garganta_itens', v_row.id::text, to_jsonb(v_row));
  else
    select * into v_antes from public.garganta_itens where id = p_id for update;
    update public.garganta_itens
       set nome         = trim(p_nome),
           descricao    = coalesce(trim(p_descricao), ''),
           moeda        = coalesce(p_moeda, 'sryo'),
           preco        = greatest(0, coalesce(p_preco, 0)),
           estoque      = p_estoque,
           raridade     = coalesce(p_raridade, 'epico'),
           efeito_texto = coalesce(p_efeito_texto, 'normal'),
           imagem_url   = nullif(trim(coalesce(p_imagem_url, '')), ''),
           ativo        = coalesce(p_ativo, true),
           ordem        = coalesce(p_ordem, 0),
           updated_at   = now()
     where id = p_id
    returning * into v_row;

    if not found then
      raise exception 'item_inexistente' using detail = 'Item da Garganta não encontrado.';
    end if;

    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
    values (auth.uid(), 'garganta_item_editado', 'garganta_itens', v_row.id::text, to_jsonb(v_antes), to_jsonb(v_row));
  end if;

  return v_row;
end;
$function$;

CREATE OR REPLACE FUNCTION public.staff_garganta_excluir_item(p_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_antes public.garganta_itens%rowtype;
  v_depois public.garganta_itens%rowtype;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Apenas a staff pode excluir itens do Mercado Negro.';
  end if;

  select * into v_antes from public.garganta_itens where id = p_id for update;
  update public.garganta_itens
     set arquivado = true,
         ativo = false,
         recompensa = false,
         updated_at = now()
   where id = p_id
  returning * into v_depois;
  if not found then
    raise exception 'item_inexistente' using detail = 'Item do Mercado Negro não encontrado.';
  end if;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'garganta_item_arquivado', 'garganta_itens', p_id::text, to_jsonb(v_antes), to_jsonb(v_depois));
end;
$function$;

CREATE OR REPLACE FUNCTION public.staff_item_negociavel(p_item bigint, p_negociavel boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_antes public.itens%rowtype;
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff define se o item é negociável.';
  end if;
  select * into v_antes from public.itens where id = p_item for update;
  update public.itens set negociavel = coalesce(p_negociavel, true) where id = p_item;
  if not found then
    raise exception 'item_nao_encontrado' using detail = 'Item não encontrado.';
  end if;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'item_negociavel', 'itens', p_item::text, jsonb_build_object('nome', v_antes.nome, 'negociavel', v_antes.negociavel),
          jsonb_build_object('nome', v_antes.nome, 'negociavel', coalesce(p_negociavel, true)));
end $function$;

CREATE OR REPLACE FUNCTION public.staff_ocultar_transacao(p_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.ryo_transacoes%rowtype;
begin
  if not public.is_staff() then raise exception 'sem_permissao'; end if;
  update public.ryo_transacoes set ocultada_em = now() where id = p_id and ocultada_em is null returning * into v;
  if found then
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
    values (auth.uid(), 'extrato_ocultado', 'ryo_transacoes', p_id::text,
            jsonb_build_object('oculto', false),
            jsonb_build_object('oculto', true, 'jogador_id', v.jogador_id, 'moeda', v.moeda, 'valor', v.valor, 'lancamento', v.motivo));
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.staff_ryo_item_descricao(p_item_id text, p_texto text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_antes text; v_texto text := nullif(btrim(coalesce(p_texto, '')), '');
begin
  perform public.ryo_item_travar(p_item_id);
  if char_length(coalesce(p_texto, '')) > 8000 then
    raise exception 'dados_invalidos' using detail = 'A descrição pode ter até 8000 caracteres.';
  end if;
  select descricao_longa into v_antes from public.ryo_item_detalhes where item_id = p_item_id;
  insert into public.ryo_item_detalhes (item_id, descricao_longa, atualizado_em, atualizado_por)
  values (p_item_id, case when v_texto is null then null else p_texto end, now(), auth.uid())
  on conflict (item_id) do update
     set descricao_longa = excluded.descricao_longa, atualizado_em = now(), atualizado_por = auth.uid();
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'ryo_item_descricao', 'ryo_item_detalhes', p_item_id,
          jsonb_build_object('descricao_longa', v_antes),
          jsonb_build_object('descricao_longa', case when v_texto is not null then p_texto end,
                             'item', (select nome from public.leth_shop_stock where item_id = p_item_id)));
end $function$;

CREATE OR REPLACE FUNCTION public.staff_ryo_item_nota_salvar(p_item_id text, p_id bigint, p_rotulo text, p_valor text, p_cor text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id bigint; v_n integer; v_antes jsonb;
begin
  perform public.ryo_item_travar(p_item_id);
  if p_id is null then
    select count(*) into v_n from public.ryo_item_notas where item_id = p_item_id;
    if v_n >= 30 then
      raise exception 'dados_invalidos' using detail = 'Cada item pode ter até 30 notas.';
    end if;
    insert into public.ryo_item_notas (item_id, rotulo, valor, cor, ordem)
    values (p_item_id, btrim(p_rotulo), btrim(p_valor), p_cor, v_n)
    returning id into v_id;
  else
    select jsonb_build_object('rotulo', rotulo, 'valor', valor, 'cor', cor) into v_antes
      from public.ryo_item_notas where id = p_id and item_id = p_item_id for update;
    update public.ryo_item_notas set rotulo = btrim(p_rotulo), valor = btrim(p_valor), cor = p_cor, updated_at = now()
     where id = p_id and item_id = p_item_id
    returning id into v_id;
    if v_id is null then
      raise exception 'nao_encontrado' using detail = 'Nota não encontrada (pode ter sido apagada). Recarregue a página.';
    end if;
  end if;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'ryo_item_nota', 'ryo_item_notas', p_item_id,
          v_antes,
          jsonb_build_object('item', (select nome from public.leth_shop_stock where item_id = p_item_id), 'nota_id', v_id, 'rotulo', btrim(p_rotulo), 'valor', btrim(p_valor), 'cor', p_cor));
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.staff_ryo_item_tecnica_salvar(p_item_id text, p_id bigint, p_dados jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id bigint; v_n integer; v_antes jsonb; v_url text; v_tipo_midia text;
begin
  perform public.ryo_item_travar(p_item_id);
  if jsonb_typeof(p_dados) is distinct from 'object'
     or jsonb_typeof(coalesce(p_dados -> 'tags', '[]')) <> 'array'
     or jsonb_typeof(coalesce(p_dados -> 'requisitos', '[]')) <> 'array' then
    raise exception 'dados_invalidos' using detail = 'Confira os dados da técnica.';
  end if;
  v_url := nullif(btrim(coalesce(p_dados ->> 'midia_url', '')), '');
  v_tipo_midia := case when v_url is null then null
                       when v_url ~* '\.(mp4|webm)(\?.*)?$' then 'video'
                       else coalesce(nullif(p_dados ->> 'midia_tipo', ''), 'imagem') end;
  if p_id is null then
    select count(*) into v_n from public.ryo_item_tecnicas where item_id = p_item_id;
    if v_n >= 200 then
      raise exception 'dados_invalidos' using detail = 'Cada item pode ter até 200 técnicas.';
    end if;
    insert into public.ryo_item_tecnicas (item_id, aba, aba_rotulo, nome, tipo, descricao, comando, condicoes,
                                          requisitos, detalhes, midia_url, midia_tipo, tags, stats, ordem)
    values (p_item_id, btrim(p_dados ->> 'aba'), nullif(btrim(coalesce(p_dados ->> 'aba_rotulo', '')), ''),
            btrim(p_dados ->> 'nome'), p_dados ->> 'tipo', btrim(p_dados ->> 'descricao'),
            nullif(btrim(coalesce(p_dados ->> 'comando', '')), ''), nullif(btrim(coalesce(p_dados ->> 'condicoes', '')), ''),
            coalesce(array(select jsonb_array_elements_text(p_dados -> 'requisitos')), '{}'),
            nullif(p_dados ->> 'detalhes', ''), v_url, v_tipo_midia,
            coalesce(array(select jsonb_array_elements_text(p_dados -> 'tags')), '{}'),
            coalesce(p_dados -> 'stats', '[]'), v_n)
    returning id into v_id;
  else
    select to_jsonb(t) into v_antes from public.ryo_item_tecnicas t where id = p_id and item_id = p_item_id for update;
    update public.ryo_item_tecnicas
       set aba = btrim(p_dados ->> 'aba'), aba_rotulo = nullif(btrim(coalesce(p_dados ->> 'aba_rotulo', '')), ''),
           nome = btrim(p_dados ->> 'nome'), tipo = p_dados ->> 'tipo', descricao = btrim(p_dados ->> 'descricao'),
           comando = nullif(btrim(coalesce(p_dados ->> 'comando', '')), ''),
           condicoes = nullif(btrim(coalesce(p_dados ->> 'condicoes', '')), ''),
           requisitos = coalesce(array(select jsonb_array_elements_text(p_dados -> 'requisitos')), '{}'),
           detalhes = nullif(p_dados ->> 'detalhes', ''), midia_url = v_url, midia_tipo = v_tipo_midia,
           tags = coalesce(array(select jsonb_array_elements_text(p_dados -> 'tags')), '{}'),
           stats = coalesce(p_dados -> 'stats', '[]'), updated_at = now()
     where id = p_id and item_id = p_item_id
    returning id into v_id;
    if v_id is null then
      raise exception 'nao_encontrado' using detail = 'Técnica não encontrada (pode ter sido apagada). Recarregue a página.';
    end if;
  end if;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'ryo_item_tecnica', 'ryo_item_tecnicas', p_item_id,
          v_antes,
          (select to_jsonb(t) from public.ryo_item_tecnicas t where id = v_id)
            || jsonb_build_object('item', (select nome from public.leth_shop_stock where item_id = p_item_id)));
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.staff_ryo_secao_salvar(p_id bigint, p_nome text, p_cor text, p_categorias text[], p_padrao boolean)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id bigint; v_nome text := regexp_replace(btrim(coalesce(p_nome, '')), '\s+', ' ', 'g'); v_cats text[]; v_n int; v_antes jsonb;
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
    select jsonb_build_object('nome', nome, 'cor', cor, 'categorias', categorias, 'padrao', padrao) into v_antes
      from public.ryo_secoes where id = p_id for update;
    update public.ryo_secoes set nome = v_nome, cor = p_cor, categorias = v_cats, padrao = coalesce(p_padrao, false), updated_at = now()
     where id = p_id returning id into v_id;
    if v_id is null then
      raise exception 'nao_encontrado' using detail = 'Seção não encontrada. Recarregue a página.';
    end if;
  end if;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'ryo_secao_salvar', 'ryo_secoes', v_id::text,
          v_antes,
          jsonb_build_object('nome', v_nome, 'cor', p_cor, 'categorias', v_cats, 'padrao', coalesce(p_padrao, false)));
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.staff_spin_dar_extra(p_jogador uuid, p_qtd integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_total integer; v_antes integer;
begin
  if not public.is_staff() then
    raise exception 'acesso_negado' using errcode = '42501', detail = 'Área restrita à staff.';
  end if;
  if p_qtd is null or p_qtd not between 1 and 20 then
    raise exception 'qtd_invalida' using detail = 'Dê de 1 a 20 spins por vez.';
  end if;
  if not exists (select 1 from public.profiles where id = p_jogador) then
    raise exception 'jogador_nao_encontrado' using detail = 'Jogador não encontrado.';
  end if;
  insert into public.spin_clas_jogador (jogador_id, extras) values (p_jogador, 0) on conflict do nothing;
  select extras into v_antes from public.spin_clas_jogador where jogador_id = p_jogador for update;
  update public.spin_clas_jogador
     set extras = least(100, extras + p_qtd), atualizado_em = now()
   where jogador_id = p_jogador
   returning extras into v_total;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
    values (auth.uid(), 'spin_cla_extra', 'spin_clas_jogador', p_jogador::text,
            jsonb_build_object('extras', v_antes),
            jsonb_build_object('jogador_id', p_jogador, 'qtd', p_qtd, 'extras', v_total));
  return v_total;
end;
$function$;

CREATE OR REPLACE FUNCTION public.nota_mudar_status(p_nota bigint, p_status nota_status)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_antes public.player_notes%rowtype;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode mudar notas.';
  end if;
  select * into v_antes from public.player_notes where id = p_nota for update;
  if not found then
    raise exception 'nota_nao_encontrada' using detail = 'Nota não encontrada.';
  end if;
  if v_antes.status = p_status then
    return;
  end if;
  update public.player_notes
     set status = p_status, status_por = auth.uid(), status_em = now()
   where id = p_nota;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), 'nota_status', 'player_notes', p_nota::text,
          jsonb_build_object('status', v_antes.status), jsonb_build_object('status', p_status, 'jogador_id', v_antes.jogador_id, 'texto', v_antes.texto));
end $function$;

CREATE OR REPLACE FUNCTION public.conceder_recompensas(p_jogador uuid, p_lista jsonb, p_origem text, p_motivo text, p_autor uuid DEFAULT NULL::uuid, p_lote uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_motivo  text := left(btrim(coalesce(p_motivo, '')), 200);
  v_entrega bigint;
  v_e       jsonb;
  v_tipo    text;
  v_valor   bigint;
  v_id      bigint;
  v_qtd     integer;
  v_esf     smallint;
  v_moeda   text;
  v_saldo   numeric;
  v_xp_tot  bigint := 0;
  v_xp      jsonb;
  v_did     text;
  v_atual   numeric;
  v_ok      jsonb := '[]'::jsonb;
  v_pend    jsonb := '[]'::jsonb;
  v_rp      text[] := '{}';
  v_lb      public.lootbox_tipos%rowtype;
  v_ja      integer;
  v_pessoas integer;
begin
  if char_length(v_motivo) < 3 then v_motivo := 'Recompensa'; end if;
  if p_origem not in ('staff', 'cupom', 'missao', 'combate', 'evento', 'lootbox', 'sistema') then
    raise exception 'origem_invalida' using detail = 'Origem de recompensa inválida.';
  end if;
  if p_lista is null or jsonb_typeof(p_lista) <> 'array' or jsonb_array_length(p_lista) = 0 then
    return jsonb_build_object('entrega_id', null, 'entregues', '[]'::jsonb, 'pendentes', '[]'::jsonb);
  end if;
  perform 1 from public.profiles where id = p_jogador for update;
  if not found then
    raise exception 'jogador_nao_encontrado' using detail = 'Jogador não encontrado.';
  end if;

  insert into public.recompensas_entregas (jogador_id, autor_id, origem, motivo, recompensas, lote)
  values (p_jogador, p_autor, p_origem, v_motivo, p_lista, p_lote)
  returning id into v_entrega;

  for v_e in select value from jsonb_array_elements(p_lista) limit 20 loop
    v_tipo := v_e->>'tipo';
    v_valor := case when (v_e->>'valor') ~ '^[0-9]{1,7}$' then (v_e->>'valor')::bigint else 0 end;
    if v_valor <= 0 then
      v_pend := v_pend || jsonb_build_array(v_e || '{"motivo":"valor inválido"}');
      continue;
    end if;

    if v_tipo in ('sryo', 'stoken') then
      v_valor := least(v_valor, 1000000);
      v_moeda := case when v_tipo = 'stoken' then 's_token' else 'sryo' end;
      v_saldo := public.iro_creditar(p_jogador, v_moeda, v_valor);
      insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, autor_id, moeda)
      values (p_jogador, v_valor, greatest(0, trunc(v_saldo))::bigint,
              (case p_origem when 'missao' then 'missao' when 'combate' then 'combate' else 'staff_credito' end)::public.transacao_tipo,
              v_motivo, p_autor, v_moeda);
      v_ok := v_ok || jsonb_build_array(jsonb_build_object('tipo', v_tipo, 'valor', v_valor));

    elsif v_tipo = 'xp' then
      v_xp_tot := v_xp_tot + least(v_valor, 1000000);

    elsif v_tipo = 'item' then
      v_id := case when (v_e->>'item_id') ~ '^[0-9]{1,18}$' then (v_e->>'item_id')::bigint end;
      if v_id is not null and public.iro_entregar_item_interno(p_jogador, v_id, least(v_valor, 999)::integer, v_motivo) then
        v_ok := v_ok || jsonb_build_array(jsonb_build_object('tipo', 'item', 'item_id', v_id, 'valor', least(v_valor, 999),
                  'nome', coalesce(v_e->>'nome', (select nome from public.itens where id = v_id))));
      else
        v_pend := v_pend || jsonb_build_array(v_e || '{"motivo":"sem estoque no bot"}');
      end if;

    elsif v_tipo = 'lootbox' then
      v_id := case when (v_e->>'lootbox_id') ~ '^[0-9]{1,18}$' then (v_e->>'lootbox_id')::bigint end;
      select * into v_lb from public.lootbox_tipos where id = v_id for update;
      if not found or not v_lb.ativa or (v_lb.valida_ate is not null and now() >= v_lb.valida_ate) then
        v_pend := v_pend || jsonb_build_array(v_e || '{"motivo":"lootbox inativa ou vencida"}');
        continue;
      end if;
      select count(*) into v_ja from public.lootbox_jogador where lootbox_id = v_lb.id and jogador_id = p_jogador;
      v_qtd := least(v_valor, 50)::integer;
      if v_lb.limite_por_jogador is not null then
        v_qtd := greatest(0, least(v_qtd, v_lb.limite_por_jogador - v_ja));
      end if;
      if v_lb.limite_global is not null and v_ja = 0 and v_qtd > 0 then
        select count(distinct jogador_id) into v_pessoas from public.lootbox_jogador where lootbox_id = v_lb.id;
        if v_pessoas >= v_lb.limite_global then v_qtd := 0; end if;
      end if;
      v_esf := case when (v_e->>'esferas') ~ '^[1-8]$' then (v_e->>'esferas')::smallint else null end;
      if v_qtd > 0 then
        insert into public.lootbox_jogador (jogador_id, lootbox_id, origem, entrega_id, esferas)
        select p_jogador, v_lb.id, p_origem, v_entrega, v_esf from generate_series(1, v_qtd);
        v_ok := v_ok || jsonb_build_array(jsonb_build_object('tipo', 'lootbox', 'lootbox_id', v_lb.id,
                  'valor', v_qtd, 'esferas', coalesce(v_esf, v_lb.esferas),
                  'nome', v_lb.nome, 'cor', v_lb.cor, 'raridade', v_lb.raridade));
      end if;
      if v_qtd < v_valor then
        v_pend := v_pend || jsonb_build_array(jsonb_build_object('tipo', 'lootbox', 'lootbox_id', v_lb.id,
                  'nome', v_lb.nome, 'valor', v_valor - v_qtd, 'motivo', 'limite da lootbox atingido'));
      end if;

    elsif v_tipo = 'rp' and char_length(btrim(coalesce(v_e->>'nome', ''))) >= 2 then
      v_rp := v_rp || format('%s× %s', least(v_valor, 1000000), left(btrim(v_e->>'nome'), 60));
      v_ok := v_ok || jsonb_build_array(jsonb_build_object('tipo', 'rp', 'nome', left(btrim(v_e->>'nome'), 60),
                'valor', least(v_valor, 1000000), 'manual', true));

    else
      v_pend := v_pend || jsonb_build_array(v_e || '{"motivo":"tipo desconhecido"}');
    end if;
  end loop;

  if v_xp_tot > 0 then
    v_did := public.iro_discord_id(p_jogador);
    perform public.iro_garantir_jogador(v_did);
    select public.iro_valor(xp) into v_atual from public.player_status where user_id = v_did for update;
    v_xp := public.iro_definir_xp(v_did, coalesce(v_atual, 0) + v_xp_tot);
    v_ok := v_ok || jsonb_build_array(jsonb_build_object('tipo', 'xp', 'valor', v_xp_tot));
  end if;

  if cardinality(v_rp) > 0 then
    insert into public.player_notes (jogador_id, tipo, texto, autor_id)
    values (p_jogador, 'recompensa', left(format('Entregar no RP: %s (%s)', array_to_string(v_rp, ', '), v_motivo), 300), p_autor);
  end if;
  if jsonb_array_length(v_pend) > 0 then
    insert into public.player_notes (jogador_id, tipo, texto, autor_id)
    values (p_jogador, 'recompensa', left(format('Recompensa não entregue (%s): %s', v_motivo,
      (select string_agg(coalesce(p->>'valor', '?') || '× ' || coalesce(p->>'nome', p->>'tipo') || ' — ' || coalesce(p->>'motivo', ''), '; ')
         from jsonb_array_elements(v_pend) p)), 300), p_autor);
  end if;

  update public.recompensas_entregas
     set resultado = jsonb_build_object('entregues', v_ok, 'pendentes', v_pend)
              || case when v_xp is null then '{}'::jsonb else jsonb_build_object('xp', v_xp) end
   where id = v_entrega;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (coalesce(p_autor, auth.uid()), 'recompensa_concedida', 'recompensas_entregas', v_entrega::text,
          jsonb_build_object('jogador_id', p_jogador, 'origem', p_origem, 'motivo', v_motivo,
                             'entregues', v_ok, 'pendentes', v_pend));
  return jsonb_build_object('entrega_id', v_entrega, 'entregues', v_ok, 'pendentes', v_pend)
      || case when v_xp is null then '{}'::jsonb else jsonb_build_object('xp', v_xp) end;
end $function$;

notify pgrst, 'reload schema';
commit;
