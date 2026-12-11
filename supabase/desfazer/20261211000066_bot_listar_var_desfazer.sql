-- Desfaz a 0066. Rodar só DEPOIS de voltar o bot para a versão sem cc_listar_var
-- (o bot com o diff cai no caminho antigo sozinho se a função sumir, então é seguro).
drop function if exists public.cc_listar_var(text);
