begin;

alter table public.cupons
  add column if not exists arquivado_em timestamptz;

alter table public.cupons
  drop constraint if exists cupons_arquivados_inativos;
alter table public.cupons
  add constraint cupons_arquivados_inativos check (arquivado_em is null or not ativo);

-- O retorno booleano mantém a compatibilidade com o painel anterior.
create or replace function public.staff_excluir_cupom(p_id bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cupom public.cupons%rowtype;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode excluir cupons.';
  end if;

  select * into v_cupom from public.cupons where id = p_id for update;
  if not found then
    return true;
  end if;

  if v_cupom.arquivado_em is not null then
    return false;
  end if;

  if v_cupom.usos > 0
     or exists (select 1 from public.compras where cupom_id = p_id)
     or exists (select 1 from public.cupom_usos where cupom_id = p_id)
     or exists (select 1 from public.cupom_resgates where cupom_id = p_id) then
    update public.cupons set ativo = false, arquivado_em = clock_timestamp() where id = p_id;
    return false;
  end if;

  delete from public.cupons where id = p_id;
  return true;
end;
$$;

revoke all on function public.staff_excluir_cupom(bigint) from public, anon;
grant execute on function public.staff_excluir_cupom(bigint) to authenticated;

commit;
