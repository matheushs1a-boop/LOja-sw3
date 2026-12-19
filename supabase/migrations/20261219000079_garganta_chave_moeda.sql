-- 0079 · Compra da Garganta: a chave única (0078) passa a levar a moeda escolhida (0048).
-- Depende de: 0048 e 0078. Desfazer: supabase/desfazer/20261219000079_pacote_pendentes_desfazer.sql
begin;

-- A 0078 recria a versão de 2 parâmetros; com a 0048 ela ficaria ambígua com a de 3.
drop function if exists public.garganta_comprar(bigint, integer);

create or replace function public.operacao_unica(p_chave uuid, p_operacao text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_op  public.operacoes_unicas%rowtype;
  v_res jsonb;
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord para continuar.';
  end if;
  if p_chave is null or p_args is null then
    raise exception 'chave_invalida' using detail = 'Operação inválida. Recarregue a página.';
  end if;

  insert into public.operacoes_unicas (ator_id, chave, operacao, args)
  values (v_uid, p_chave, p_operacao, p_args) on conflict do nothing;
  if not found then
    select * into v_op from public.operacoes_unicas where ator_id = v_uid and chave = p_chave;
    if v_op.operacao <> p_operacao or v_op.args <> p_args then
      raise exception 'chave_reutilizada' using detail = 'Os dados mudaram. Recarregue a página e tente de novo.';
    end if;
    return case when jsonb_typeof(v_op.resultado) = 'object'
      then v_op.resultado || '{"idempotente": true}'::jsonb else v_op.resultado end;
  end if;

  v_res := case p_operacao
    when 'ajustar_ryo' then to_jsonb(public.ajustar_ryo(
      p_jogador => (p_args ->> 'p_jogador')::uuid, p_valor => (p_args ->> 'p_valor')::bigint,
      p_motivo => p_args ->> 'p_motivo', p_moeda => coalesce(p_args ->> 'p_moeda', 'sryo')))
    when 'staff_ajustar_xp' then public.staff_ajustar_xp(
      p_jogador => (p_args ->> 'p_jogador')::uuid, p_modo => p_args ->> 'p_modo',
      p_valor => (p_args ->> 'p_valor')::bigint, p_motivo => p_args ->> 'p_motivo')
    when 'inventario_ajustar' then to_jsonb(public.inventario_ajustar(
      p_jogador => (p_args ->> 'p_jogador')::uuid, p_item => (p_args ->> 'p_item')::bigint,
      p_delta => (p_args ->> 'p_delta')::integer, p_motivo => p_args ->> 'p_motivo'))
    when 'garganta_comprar' then public.garganta_comprar(
      p_item_id => (p_args ->> 'p_item_id')::bigint, p_quantidade => (p_args ->> 'p_quantidade')::integer,
      p_moeda => p_args ->> 'p_moeda')
  end;
  if v_res is null then
    raise exception 'operacao_invalida' using detail = 'Operação inválida.';
  end if;

  update public.operacoes_unicas set resultado = v_res where ator_id = v_uid and chave = p_chave;
  delete from public.operacoes_unicas where ator_id = v_uid and criado_em < now() - interval '30 days';
  return v_res;
end $$;
revoke all on function public.operacao_unica(uuid, text, jsonb) from public, anon;
grant execute on function public.operacao_unica(uuid, text, jsonb) to authenticated, service_role;

notify pgrst, 'reload schema';

commit;
