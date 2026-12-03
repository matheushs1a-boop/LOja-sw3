-- =====================================================================
-- Loja SW3 — 0016: loja em tempo real
-- Quando algo da loja muda, avisa os sites abertos pelo Realtime (broadcast).
-- O aviso não leva dado nenhum: cada site relê pela própria sessão (RLS).
-- Não usa tabela-contador: uma linha disputada por todas as transações
-- poderia travar compras e escritas do bot Iro.
-- =====================================================================
begin;

create or replace function public.avisar_loja_mudou()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform realtime.send('{}'::jsonb, 'mudou', 'loja-sw3', false);
  exception when others then
    -- O aviso nunca pode impedir uma compra nem uma escrita do bot.
    raise warning 'avisar_loja_mudou: %', sqlerrm;
  end;
  return null;
end $$;
revoke execute on function public.avisar_loja_mudou() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['leth_shop_stock', 'itens', 'categorias', 'eventos', 'item_notas', 'item_tecnicas'] loop
    execute format('drop trigger if exists loja_tempo_real on public.%I', t);
    execute format(
      'create trigger loja_tempo_real after insert or update or delete or truncate on public.%I
         for each statement execute function public.avisar_loja_mudou()', t);
  end loop;
end $$;

commit;
