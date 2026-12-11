begin;

-- Campo calculado PostgREST para itens legados cuja única descrição ficava na ficha.
create function public.resumo_catalogo(public.itens)
returns text language sql stable security invoker set search_path = ''
as $$
  select case when nullif(btrim(($1).descricao), '') is null
         then left(btrim(($1).descricao_longa), 600) end
$$;
revoke execute on function public.resumo_catalogo(public.itens) from public;
grant execute on function public.resumo_catalogo(public.itens) to anon, authenticated;

create function public.vitrine_iro_itens(p_ids bigint[])
returns table (item_id bigint, valor integer, quantidade integer, a_venda boolean)
language sql stable security definer set search_path = ''
as $$
  select i.id, coalesce(s.valor, 0), greatest(0, coalesce(s.quantidade, 0)), coalesce(s.ativo, false)
    from public.itens i
    left join public.leth_shop_stock s on s.item_id = i.leth_item_id
   where cardinality(p_ids) between 1 and 64
     and i.id = any(p_ids)
     and (i.ativo or (select public.is_moderador()));
$$;
revoke execute on function public.vitrine_iro_itens(bigint[]) from public;
grant execute on function public.vitrine_iro_itens(bigint[]) to anon, authenticated;

create function public.avisar_estoque_iro_parcial()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  codigos text[];
  ids bigint[];
  ids_publicos bigint[];
begin
  if tg_op = 'INSERT' then
    select array_agg(distinct item_id) into codigos from estoque_novo;
  elsif tg_op = 'DELETE' then
    select array_agg(distinct item_id) into codigos from estoque_antigo;
  else
    select array_agg(item_id) into codigos from (
      select coalesce(n.item_id, a.item_id) as item_id
      from estoque_novo n full join estoque_antigo a using (item_id)
      where (n.valor, n.quantidade, n.ativo) is distinct from (a.valor, a.quantidade, a.ativo)
    ) alterados;
  end if;

  if coalesce(cardinality(codigos), 0) = 0 then return null; end if;
  select array_agg(i.id order by i.id), array_agg(i.id order by i.id) filter (where i.ativo)
    into ids, ids_publicos from public.itens i where i.leth_item_id = any(codigos);
  if ids is null then return null; end if;

  perform realtime.send(
    case when ids = ids_publicos and cardinality(ids) <= 64
      then jsonb_build_object('estoque', true, 'ids', ids, 'revisao', gen_random_uuid())
      else '{"estoque":true}'::jsonb end,
    'mudou', 'loja-sw3', false
  );
  return null;
exception when others then
  raise warning 'avisar_estoque_iro_parcial: %', sqlerrm;
  return null;
end
$$;
revoke execute on function public.avisar_estoque_iro_parcial() from public, anon, authenticated;

drop trigger if exists loja_tempo_real on public.leth_shop_stock;
create trigger loja_estoque_inserido after insert on public.leth_shop_stock
  referencing new table as estoque_novo for each statement execute function public.avisar_estoque_iro_parcial();
create trigger loja_estoque_atualizado after update on public.leth_shop_stock
  referencing old table as estoque_antigo new table as estoque_novo for each statement execute function public.avisar_estoque_iro_parcial();
create trigger loja_estoque_removido after delete on public.leth_shop_stock
  referencing old table as estoque_antigo for each statement execute function public.avisar_estoque_iro_parcial();
create trigger loja_estoque_truncado after truncate on public.leth_shop_stock
  for each statement execute function public.avisar_loja_mudou();

create function public.cupons_total_resgates()
returns table (cupom_id bigint, total bigint)
language sql stable security invoker set search_path = ''
as $$
  select r.cupom_id, count(*)
    from public.cupom_resgates r
   where r.cupom_id is not null and (select public.is_staff())
   group by r.cupom_id;
$$;
revoke execute on function public.cupons_total_resgates() from public, anon;
grant execute on function public.cupons_total_resgates() to authenticated;

commit;
