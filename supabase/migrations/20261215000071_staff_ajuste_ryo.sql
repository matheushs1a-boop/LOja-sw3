-- =====================================================================
-- Loja SW3 — 0071: a staff adiciona/remove Ryō (moeda do bot) de um ou vários players
--
-- Ryō é a variável `ryo` do bot (player_vars.vars ->> 'ryo'). NÃO é S Ryō (player_status.sryo)
-- nem S Token: esta função nunca lê nem grava essas duas.
--
-- Regras (as mesmas do ajustar_ryo de S Ryō, para não abrir brecha nova):
--   * só a staff do site (is_moderador: admin, dono, staff/Mod);
--   * só o dono ajusta a própria conta ou a de ADM/dono; Mod não ajusta outro Mod;
--   * motivo obrigatório; valor inteiro, diferente de zero, até 10.000.000 por player;
--   * teto diário por autor (não vale para o dono) = loja_config.teto_ajuste_ryo_diario × 100
--     (1 S Ryō = 100 Ryō no bot); teto 0 = sem limite, igual ao S Ryō;
--   * tudo ou nada: se um player falhar (sem Discord, saldo insuficiente…), ninguém recebe;
--   * p_lote é a chave contra clique duplo: o mesmo lote devolve o resultado já gravado;
--   * remover mais do que o player tem é recusado (o bot zeraria em silêncio).
-- Registro: ryo_ajustes (quem, quanto, quando, saldo antes/depois, motivo) + audit_log.
-- Desfazer: supabase/desfazer/20261215000071_staff_ajuste_ryo_desfazer.sql
-- =====================================================================
begin;

create table if not exists public.ryo_ajustes (
  id           bigint generated always as identity primary key,
  lote         uuid not null,
  jogador_id   uuid not null references public.profiles (id) on delete cascade,
  autor_id     uuid references public.profiles (id) on delete set null,
  valor        numeric not null check (valor <> 0),
  saldo_antes  numeric not null,
  saldo_depois numeric not null check (saldo_depois >= 0),
  motivo       text not null check (char_length(motivo) between 3 and 200),
  created_at   timestamptz not null default now(),
  unique (lote, jogador_id)
);
create index if not exists ryo_ajustes_jogador_idx on public.ryo_ajustes (jogador_id, created_at desc);
create index if not exists ryo_ajustes_autor_idx on public.ryo_ajustes (autor_id, created_at desc);

alter table public.ryo_ajustes enable row level security;
revoke all on public.ryo_ajustes from public, anon, authenticated;
grant select on public.ryo_ajustes to authenticated;
drop policy if exists ryo_ajustes_ler on public.ryo_ajustes;
create policy ryo_ajustes_ler on public.ryo_ajustes for select to authenticated
  using (jogador_id = (select auth.uid()) or (select public.is_moderador()));

create or replace function public.staff_ajustar_ryo(
  p_jogadores uuid[],
  p_valor     bigint,
  p_motivo    text,
  p_lote      uuid
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_is_dono boolean := public.is_dono();
  v_is_adm  boolean := public.is_adm();
  v_ids     uuid[];
  v_motivo  text := btrim(coalesce(p_motivo, ''));
  v_teto    numeric;
  v_hoje    numeric;
  v_alvo    record;
  v_did     text;
  v_antes   numeric;
  v_depois  numeric;
  v_res     jsonb := '[]'::jsonb;
begin
  if v_uid is null or not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode ajustar Ryō.';
  end if;
  if p_lote is null then
    raise exception 'dados_invalidos' using detail = 'Pedido sem identificador. Recarregue a página e tente de novo.';
  end if;

  -- Clique duplo / reenvio: o mesmo lote devolve o que já foi feito, sem ajustar de novo.
  if exists (select 1 from public.ryo_ajustes where lote = p_lote) then
    if exists (select 1 from public.ryo_ajustes where lote = p_lote and autor_id is distinct from v_uid) then
      raise exception 'dados_invalidos' using detail = 'Identificador de pedido já usado.';
    end if;
    return (
      select jsonb_build_object(
               'lote', p_lote, 'idempotente', true, 'jogadores', count(*), 'total', sum(a.valor),
               'resultados', jsonb_agg(jsonb_build_object(
                 'jogador_id', a.jogador_id, 'nome', pf.nome_ninja,
                 'antes', a.saldo_antes, 'depois', a.saldo_depois) order by pf.nome_ninja))
        from public.ryo_ajustes a join public.profiles pf on pf.id = a.jogador_id
       where a.lote = p_lote);
  end if;

  if p_valor is null or p_valor = 0 or abs(p_valor) > 10000000 then
    raise exception 'valor_invalido' using detail = 'Use um valor inteiro diferente de zero e até 10.000.000 Ryō.';
  end if;
  if char_length(v_motivo) < 3 then
    raise exception 'motivo_obrigatorio' using detail = 'Diga o motivo. Ele fica no histórico da staff e do player.';
  end if;
  v_ids := (select array_agg(distinct x order by x) from unnest(p_jogadores) x where x is not null);
  if v_ids is null or cardinality(v_ids) = 0 then
    raise exception 'dados_invalidos' using detail = 'Escolha pelo menos um player.';
  end if;
  if cardinality(v_ids) > 50 then
    raise exception 'dados_invalidos' using detail = 'No máximo 50 players por vez.';
  end if;

  if not v_is_dono then
    select teto_ajuste_ryo_diario * 100 into v_teto from public.loja_config where id = true;
    select coalesce(sum(abs(valor)), 0) into v_hoje
      from public.ryo_ajustes
     where autor_id = v_uid
       and created_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
    if coalesce(v_teto, 0) > 0 and v_hoje + abs(p_valor) * cardinality(v_ids) > v_teto then
      raise exception 'teto_diario_atingido'
        using detail = format('Limite diário de ajustes de Ryō (%s) atingido. Peça ao dono.', public.iro_texto(v_teto));
    end if;
  end if;

  perform set_config('sw3.sistema', '1', true);

  -- 1ª volta: trava os perfis (ordem fixa por id) e confere permissão e Discord de todos.
  for v_alvo in
    select p.id, p.cargo::text as cargo, p.nome_ninja
      from public.profiles p where p.id = any (v_ids) order by p.id for update
  loop
    if not v_is_dono and (v_alvo.id = v_uid or v_alvo.cargo in ('admin', 'dono')) then
      raise exception 'sem_permissao' using detail = format('Só o dono pode ajustar o Ryō de %s.', v_alvo.nome_ninja);
    end if;
    if not v_is_adm and v_alvo.cargo = 'staff' then
      raise exception 'sem_permissao' using detail = format('A staff não ajusta o Ryō de outro membro da staff (%s).', v_alvo.nome_ninja);
    end if;
    perform public.iro_discord_id(v_alvo.id);  -- sem Discord ligado = erro, e nada é gravado
  end loop;
  if (select count(*) from public.profiles where id = any (v_ids)) <> cardinality(v_ids) then
    raise exception 'jogador_nao_encontrado' using detail = 'Um dos players escolhidos não existe mais.';
  end if;

  -- 2ª volta: ajusta o saldo do bot de cada um.
  for v_alvo in select p.id, p.nome_ninja from public.profiles p where p.id = any (v_ids) order by p.id loop
    v_did := public.iro_discord_id(v_alvo.id);
    perform public.iro_garantir_jogador(v_did);
    select public.iro_valor(vars ->> 'ryo') into v_antes from public.player_vars where user_id = v_did for update;
    v_antes := coalesce(v_antes, 0);
    if v_antes + p_valor < 0 then
      raise exception 'saldo_insuficiente'
        using detail = format('%s tem %s Ryō: não dá para remover %s.', v_alvo.nome_ninja,
                              public.iro_texto(v_antes), public.iro_texto(abs(p_valor)));
    end if;
    v_depois := public.iro_somar_var(v_did, 'ryo', p_valor);

    insert into public.ryo_ajustes (lote, jogador_id, autor_id, valor, saldo_antes, saldo_depois, motivo)
    values (p_lote, v_alvo.id, v_uid, p_valor, v_antes, v_depois, left(v_motivo, 200));
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
    values (v_uid, 'ajuste_ryo_bot', 'player_vars', v_alvo.id::text,
            jsonb_build_object('ryo', v_antes),
            jsonb_build_object('ryo', v_depois, 'valor', p_valor, 'motivo', v_motivo, 'lote', p_lote));
    v_res := v_res || jsonb_build_object('jogador_id', v_alvo.id, 'nome', v_alvo.nome_ninja,
                                         'antes', v_antes, 'depois', v_depois);
  end loop;

  return jsonb_build_object('lote', p_lote, 'jogadores', cardinality(v_ids),
                            'total', p_valor * cardinality(v_ids), 'resultados', v_res);
end $$;
revoke all on function public.staff_ajustar_ryo(uuid[], bigint, text, uuid) from public, anon;
grant execute on function public.staff_ajustar_ryo(uuid[], bigint, text, uuid) to authenticated;

-- Saldo de Ryō de vários players (painel da staff). Só leitura, só staff.
create or replace function public.staff_saldos_ryo(p_jogadores uuid[])
returns table (jogador_id uuid, ryo numeric)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(public.iro_valor(v.vars ->> 'ryo'), 0)
    from public.profiles p
    left join public.player_vars v on v.user_id = p.discord_id
   where public.is_moderador() and p.id = any (p_jogadores[1:200]);
$$;
revoke all on function public.staff_saldos_ryo(uuid[]) from public, anon;
grant execute on function public.staff_saldos_ryo(uuid[]) to authenticated;

commit;
