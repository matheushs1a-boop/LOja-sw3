begin;

-- Mantém o tópico e evento legados. O único campo novo informa o escopo da leitura.
create or replace function public.avisar_loja_mudou()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  begin
    perform realtime.send(
      case when tg_table_name = 'leth_shop_stock'
        then '{"estoque":true}'::jsonb
        else '{}'::jsonb
      end,
      'mudou', 'loja-sw3', false
    );
  exception when others then
    raise warning 'avisar_loja_mudou: %', sqlerrm;
  end;
  return null;
end
$$;

revoke execute on function public.avisar_loja_mudou() from public, anon, authenticated;

commit;
