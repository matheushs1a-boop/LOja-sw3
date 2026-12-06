begin;

alter table public.missoes
  add column recompensa_tipo text not null default 'sryo'
    check (recompensa_tipo in ('xp', 'sryo', 'stoken')),
  add column recompensa_valor integer not null default 0
    check (recompensa_valor between 0 and 1000000);

update public.missoes set recompensa_valor = recompensa_ryo;

alter table public.missoes_jogador
  add column codigo_conclusao text;

-- Código de conclusão: 5 dígitos (00000–99999), tirado dos bits aleatórios de um UUID v4.
create or replace function public.missao_novo_codigo()
returns text language sql volatile set search_path = '' as $$
  select lpad(((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint) % 100000)::text, 5, '0')
$$;
revoke all on function public.missao_novo_codigo() from public, anon, authenticated;

-- Preserva missões que já estavam em andamento quando a migração for aplicada.
update public.missoes_jogador
   set codigo_conclusao = public.missao_novo_codigo()
 where status = 'em_andamento' and codigo_conclusao is null;

revoke execute on function public.entregar_missao(text) from authenticated;

create or replace function public.iniciar_missao(p_missao bigint)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_m public.missoes%rowtype;
  v_ate timestamptz;
  v_id bigint;
  v_codigo text;
begin
  if v_uid is null then raise exception 'nao_autenticado' using detail = 'Entre com o Discord para fazer missões.'; end if;
  perform 1 from public.profiles where id = v_uid for update;
  select * into v_m from public.missoes where id = p_missao and ativa;
  if not found then raise exception 'missao_indisponivel' using detail = 'Esta missão não está mais disponível.'; end if;
  if exists (select 1 from public.missoes_jogador where jogador_id = v_uid and status = 'em_andamento') then
    raise exception 'missao_em_andamento' using detail = 'Você já está em uma missão. Entregue ou desista dela antes de começar outra.';
  end if;
  select max(disponivel_em) into v_ate from public.missoes_jogador
   where jogador_id = v_uid and missao_id = p_missao and status in ('aguardando', 'concluida', 'abandonada');
  if v_ate > now() then
    raise exception 'missao_em_recarga' using detail = format('Esta missão volta em %s.', to_char(v_ate at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI'));
  end if;
  v_codigo := public.missao_novo_codigo();
  begin
    insert into public.missoes_jogador (jogador_id, missao_id, codigo_conclusao)
    values (v_uid, p_missao, v_codigo) returning id into v_id;
  exception when unique_violation then
    raise exception 'missao_em_andamento' using detail = 'Você já está em uma missão. Entregue ou desista dela antes de começar outra.';
  end;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, 'missao_iniciada', 'missoes_jogador', v_id::text, jsonb_build_object('missao', v_m.titulo));
  return v_id;
end $$;

drop function if exists public.minhas_missoes();
create function public.minhas_missoes()
returns table (
  id bigint, titulo text, descricao text, tipo public.missao_tipo, rank char(1), recompensa_ryo integer,
  estado text, disponivel_em timestamptz, iniciada_em timestamptz, registro_id bigint,
  recompensa_tipo text, recompensa_valor integer
)
language sql stable security definer set search_path = public as $$
  select m.id, m.titulo, m.descricao, m.tipo, m.rank,
         case when m.recompensa_tipo = 'sryo' then m.recompensa_valor else 0 end,
         case when u.status = 'em_andamento' then 'em_andamento'
              when u.status = 'aguardando' and u.disponivel_em > now() then 'aguardando'
              when u.disponivel_em > now() then 'recarga'
              else 'disponivel' end,
         case when u.disponivel_em > now() then u.disponivel_em end,
         u.iniciada_em, u.id, m.recompensa_tipo, m.recompensa_valor
  from public.missoes m
  left join lateral (
    select * from public.missoes_jogador x
    where x.jogador_id = auth.uid() and x.missao_id = m.id
    order by x.iniciada_em desc limit 1
  ) u on true
  where m.ativa and auth.uid() is not null
  order by m.tipo, m.ordem, m.id
$$;
grant execute on function public.minhas_missoes() to authenticated;

drop function if exists public.quadro_missoes();
create function public.quadro_missoes()
returns table (
  id bigint, titulo text, descricao text, tipo public.missao_tipo, rank char(1), recompensa_ryo integer,
  recompensa_tipo text, recompensa_valor integer
)
language sql stable security definer set search_path = public as $$
  select m.id, m.titulo, m.descricao, m.tipo, m.rank,
         case when m.recompensa_tipo = 'sryo' then m.recompensa_valor else 0 end,
         m.recompensa_tipo, m.recompensa_valor
  from public.missoes m where m.ativa order by m.tipo, m.ordem, m.id
$$;
revoke all on function public.quadro_missoes() from public;
grant execute on function public.quadro_missoes() to anon, authenticated;

create or replace function public.concluir_missao_codigo(p_codigo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_r public.missoes_jogador%rowtype;
  v_m public.missoes%rowtype;
  v_did text;
  v_saldo numeric;
  v_ate timestamptz;
begin
  if v_uid is null then raise exception 'nao_autenticado' using detail = 'Entre com o Discord para concluir a missão.'; end if;
  select * into v_r from public.missoes_jogador
   where jogador_id = v_uid and status = 'em_andamento' for update;
  if not found then raise exception 'sem_missao' using detail = 'Você não tem missão em andamento.'; end if;
  if upper(btrim(coalesce(p_codigo, ''))) <> v_r.codigo_conclusao then
    return jsonb_build_object('ok', false, 'mensagem', 'Código inválido. Confira com a Staff e tente novamente.');
  end if;

  select * into v_m from public.missoes where id = v_r.missao_id for update;
  v_did := public.iro_discord_id(v_uid);
  if v_m.recompensa_valor > 0 then
    if v_m.recompensa_tipo = 'xp' then
      update public.player_status
         set xp = public.iro_texto(public.iro_valor(xp) + v_m.recompensa_valor)
       where user_id = v_did;
      if not found then raise exception 'jogador_iro_nao_encontrado' using detail = 'Não foi possível localizar seus dados do bot.'; end if;
      v_saldo := public.iro_valor((select xp from public.player_status where user_id = v_did));
    else
      v_saldo := public.iro_creditar(v_uid, case when v_m.recompensa_tipo = 'stoken' then 's_token' else 'sryo' end, v_m.recompensa_valor);
      insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, autor_id, moeda)
      values (v_uid, v_m.recompensa_valor, greatest(0, trunc(v_saldo))::bigint, 'missao',
        left('Missão: ' || v_m.titulo, 200), null, case when v_m.recompensa_tipo = 'stoken' then 's_token' else 'sryo' end);
    end if;
  end if;

  v_ate := now() + public.missao_recarga(v_m.tipo);
  update public.missoes_jogador
     set status = 'concluida', entregue_em = now(), avaliada_em = now(), disponivel_em = v_ate,
         codigo_conclusao = null
   where id = v_r.id;
  execute format('update public.ninja_fichas set %I = %I + 1 where jogador_id = $1',
                 'missoes_' || lower(v_m.rank), 'missoes_' || lower(v_m.rank)) using v_uid;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, 'missao_concluida_codigo', 'missoes_jogador', v_r.id::text,
    jsonb_build_object('missao', v_m.titulo, 'recompensa_tipo', v_m.recompensa_tipo, 'recompensa_valor', v_m.recompensa_valor));
  return jsonb_build_object('ok', true, 'tipo', v_m.recompensa_tipo, 'valor', v_m.recompensa_valor, 'disponivel_em', v_ate);
end $$;
revoke all on function public.concluir_missao_codigo(text) from public, anon;
grant execute on function public.concluir_missao_codigo(text) to authenticated;

commit;
