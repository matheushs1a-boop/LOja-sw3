-- =====================================================================
-- Loja SW3 — 0028: Gestão de timers individuais de missões por jogador
--   * Cada jogador tem seu próprio registro/timer em missoes_jogador.
--   * Staff pode consultar, ajustar (definir prazo exato) ou zerar/liberar
--     o timer de qualquer missão individualmente para um jogador, além de
--     cancelar uma missão em andamento (com ou sem recarga).
-- =====================================================================

begin;

-- Lista todas as missões ativas com o estado e timer individual de UM jogador.
create or replace function public.staff_timers_missoes_jogador(p_jogador uuid)
returns table (
  missao_id     bigint,
  titulo        text,
  tipo          public.missao_tipo,
  rank          char(1),
  estado        text,
  disponivel_em timestamptz,
  iniciada_em   timestamptz,
  registro_id   bigint
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode consultar timers individuais.';
  end if;

  return query
  select m.id,
         m.titulo,
         m.tipo,
         m.rank,
         case
           when u.status = 'em_andamento' then 'em_andamento'
           when u.status = 'aguardando' and coalesce(mx.max_disp, u.disponivel_em) > now() then 'aguardando'
           when coalesce(mx.max_disp, u.disponivel_em) > now() then 'recarga'
           else 'disponivel'
         end as estado,
         case
           when coalesce(mx.max_disp, u.disponivel_em) > now()
             then coalesce(mx.max_disp, u.disponivel_em)
           else null
         end as disponivel_em,
         u.iniciada_em,
         u.id as registro_id
    from public.missoes m
    left join lateral (
      select x.*
        from public.missoes_jogador x
       where x.jogador_id = p_jogador
         and x.missao_id = m.id
       order by x.iniciada_em desc, x.id desc
       limit 1
    ) u on true
    left join lateral (
      select max(x.disponivel_em) as max_disp
        from public.missoes_jogador x
       where x.jogador_id = p_jogador
         and x.missao_id = m.id
         and x.status in ('aguardando', 'concluida', 'abandonada')
    ) mx on true
   where m.ativa
   order by m.tipo, m.ordem, m.id;
end;
$$;

-- Define (ou zera) o timer individual de UMA missão para UM jogador.
-- p_disponivel_em NULL ou <= now() → zera/libera a recarga imediatamente só para esse jogador.
-- p_disponivel_em > now()          → define o novo prazo individual só para esse jogador.
create or replace function public.staff_definir_timer_missao(
  p_jogador       uuid,
  p_missao        bigint,
  p_disponivel_em timestamptz default null
)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  v_m         public.missoes%rowtype;
  v_ultimo    public.missoes_jogador%rowtype;
  v_agora     timestamptz := now();
  v_alvo      timestamptz;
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

  if p_disponivel_em is null or p_disponivel_em <= v_agora then
    -- Zera qualquer recarga futura dessa missão apenas para este jogador.
    update public.missoes_jogador
       set disponivel_em = v_agora
     where jogador_id = p_jogador
       and missao_id = p_missao
       and disponivel_em > v_agora;

    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
    values (
      auth.uid(),
      'missao_timer_zerado',
      'missoes_jogador',
      p_missao::text,
      jsonb_build_object('jogador_id', p_jogador, 'missao_id', p_missao, 'missao', v_m.titulo)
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

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (
    auth.uid(),
    'missao_timer_definido',
    'missoes_jogador',
    p_missao::text,
    jsonb_build_object(
      'jogador_id', p_jogador,
      'missao_id', p_missao,
      'missao', v_m.titulo,
      'disponivel_em', v_alvo
    )
  );
  return v_alvo;
end;
$$;

-- Cancela uma missão em andamento de um jogador (com ou sem iniciar recarga).
create or replace function public.staff_cancelar_missao_jogador(
  p_jogador     uuid,
  p_com_recarga boolean default false
)
returns void
language plpgsql security definer set search_path = ''
as $$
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

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (
    auth.uid(),
    'missao_cancelada_staff',
    'missoes_jogador',
    v_r.id::text,
    jsonb_build_object('jogador_id', p_jogador, 'missao_id', v_r.missao_id, 'com_recarga', p_com_recarga)
  );
end;
$$;

revoke execute on function
  public.staff_timers_missoes_jogador(uuid),
  public.staff_definir_timer_missao(uuid, bigint, timestamptz),
  public.staff_cancelar_missao_jogador(uuid, boolean)
from public, anon, authenticated;

grant execute on function
  public.staff_timers_missoes_jogador(uuid),
  public.staff_definir_timer_missao(uuid, bigint, timestamptz),
  public.staff_cancelar_missao_jogador(uuid, boolean)
to authenticated;

commit;
