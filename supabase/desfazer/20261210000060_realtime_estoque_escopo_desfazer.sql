-- Desfaz a 0060 (aplicada em produção em 10/12/2026 pelo Codex): avisar_loja_mudou volta
-- à versão da 0016, com o aviso vazio. Rodar depois do desfazer da 0062, se for desfazer as duas.
-- O site entende o aviso vazio (relê o catálogo), então isto não quebra a loja.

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

commit;
