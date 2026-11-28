-- Testes das regras da Loja SW3. Rodar num banco de TESTE (com 00_supabase_stub.sql).
\set ON_ERROR_STOP 1
\set QUIET 1

-- helper: espera um erro com certa mensagem (código)
create or replace function pg_temp.esperar_erro(p_sql text, p_codigo text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FALHOU: esperava erro "%" em: %', p_codigo, p_sql;
exception when others then
  if sqlerrm like 'FALHOU:%' then raise; end if;
  if position(p_codigo in sqlerrm) = 0 then
    raise exception 'FALHOU: esperava "%" mas veio "%" em: %', p_codigo, sqlerrm, p_sql;
  end if;
end $$;
grant execute on function pg_temp.esperar_erro(text, text) to anon, authenticated, service_role;

create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FALHOU: %', msg; end if;
  raise notice 'ok  %', msg;
end $$;
grant execute on function pg_temp.ok(boolean, text) to anon, authenticated, service_role;

-- Usuários (entram via "Discord")
insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000d', '{"provider_id":"111","name":"matheus","full_name":"Matheus","custom_claims":{"global_name":"Matheus Dono"}}'),
  ('00000000-0000-0000-0000-00000000000a', '{"provider_id":"222","name":"raiden","full_name":"Raiden"}'),
  ('00000000-0000-0000-0000-0000000000a1', '{"provider_id":"333","name":"kaito","custom_claims":{"global_name":"Kaito Hayabusa"}}'),
  ('00000000-0000-0000-0000-0000000000b2', '{"provider_id":"444","name":"x"}');
update public.profiles set cargo = 'dono'  where discord_id = '111';
update public.profiles set cargo = 'admin' where discord_id = '222';

select pg_temp.ok((select nome_ninja from profiles where discord_id = '333') = 'Kaito Hayabusa', 'perfil criado com nome do Discord');
select pg_temp.ok((select nome_ninja from profiles where discord_id = '444') = 'Ninja sem nome', 'nome curto vira "Ninja sem nome"');

\set A '00000000-0000-0000-0000-0000000000a1'
\set B '00000000-0000-0000-0000-0000000000b2'
\set ADM '00000000-0000-0000-0000-00000000000a'
\set DONO '00000000-0000-0000-0000-00000000000d'

-- ===== Jogador A sem saldo / tentativas de burlar =====
begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select pg_temp.esperar_erro($$select comprar_item((select id from itens where slug='kunai-aco-negro'))$$, 'saldo_insuficiente');
select pg_temp.esperar_erro($$update profiles set ryo = 999999 where id = auth.uid()$$, 'permission denied');
select pg_temp.esperar_erro($$update profiles set cargo = 'dono' where id = auth.uid()$$, 'permission denied');
select pg_temp.esperar_erro($$insert into compras (jogador_id,item_id,quantidade,preco_unit,total) values (auth.uid(),1,1,1,0)$$, 'row-level security');
select pg_temp.esperar_erro($$insert into inventario values (auth.uid(),1,5)$$, 'row-level security');
select pg_temp.esperar_erro($$select ajustar_ryo(auth.uid(), 5000, 'eu mesmo')$$, 'sem_permissao');
select pg_temp.esperar_erro($$select bot_ajustar_ryo('333', 5000, 'hack')$$, 'permission denied');
select pg_temp.esperar_erro($$select comprar_item(1, 0)$$, 'quantidade_invalida');
update profiles set nome_ninja = 'Kaito' where id = auth.uid();
select pg_temp.ok((select nome_ninja from profiles where id = auth.uid()) = 'Kaito', 'jogador muda o próprio nome');
select pg_temp.ok((select count(*) from cupons) = 0, 'jogador não lista cupons');
select pg_temp.ok((select count(*) from profiles) = 1, 'jogador só vê o próprio perfil');
select pg_temp.ok((select count(*) from perfis_publicos) = 4, 'perfis públicos visíveis (sem saldo)');
commit;

-- ===== Admin dá Ryō =====
begin; set local role authenticated; set local request.jwt.claim.sub = :'ADM';
select pg_temp.esperar_erro(format($$select ajustar_ryo(%L, 20000, '')$$, :'A'), 'motivo_obrigatorio');
select pg_temp.esperar_erro(format($$select ajustar_ryo(%L, 1000, 'pra mim')$$, :'ADM'), 'sem_permissao');
select pg_temp.esperar_erro(format($$select ajustar_ryo(%L, -1, 'tirar')$$, :'A'), 'saldo_insuficiente');
select pg_temp.ok(ajustar_ryo(:'A', 20000, 'Missão rank B') = 20000, 'admin dá 20.000 para A');
select pg_temp.ok(ajustar_ryo(:'B', 500, 'Boas-vindas') = 500, 'admin dá 500 para B');
select pg_temp.esperar_erro(format($$select definir_cargo(%L, 'admin')$$, :'A'), 'sem_permissao');
commit;

-- ===== Compras do jogador A =====
begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select pg_temp.ok((comprar_item((select id from itens where slug='kunai-aco-negro'), 3) ->> 'total')::int = 1050, 'kunai x3 = 1.050');
select pg_temp.ok((select ryo from profiles where id = auth.uid()) = 18950, 'saldo 18.950');
select pg_temp.ok((select quantidade from inventario where jogador_id = auth.uid()) = 3, 'inventário tem 3 kunais');
-- evento 30% + cupom 10%: 15000 * 0,7 * 0,9 = 9450
select pg_temp.ok((comprar_item((select id from itens where slug='lamina-da-lua-rubra'), 1, ' luarubra ') ->> 'total')::int = 9450, 'lâmina com evento + cupom = 9.450');
select pg_temp.ok((select ryo from profiles where id = auth.uid()) = 9500, 'saldo 9.500');
select pg_temp.esperar_erro($$select comprar_item((select id from itens where slug='lamina-da-lua-rubra'))$$, 'sem_estoque');
select pg_temp.esperar_erro($$select comprar_item((select id from itens where slug='elixir-de-chakra'), 1, 'LUARUBRA')$$, 'cupom_ja_usado');
select pg_temp.esperar_erro($$select comprar_item((select id from itens where slug='elixir-de-chakra'), 1, 'NAOEXISTE')$$, 'cupom_invalido');
select pg_temp.esperar_erro($$select comprar_item((select id from itens where slug='pilula-do-soldado'))$$, 'sem_estoque');
select pg_temp.ok((comprar_item((select id from itens where slug='pergaminho-de-invocacao')) ->> 'total')::int = 9000, 'pergaminho de invocação 9.000');
select pg_temp.ok((select ryo from profiles where id = auth.uid()) = 500, 'saldo 500');
select pg_temp.ok((select count(*) from compras) = 3, 'A vê as 3 compras dele');
select pg_temp.ok((select count(*) from player_notes) = 0, 'jogador não vê notas da staff');
select pg_temp.ok((select ryo from profiles where id = auth.uid()) = (select sum(valor) from ryo_transacoes where jogador_id = auth.uid()), 'saldo = soma do extrato');
select pg_temp.ok((select (validar_cupom('novato') ->> 'desconto_pct')::int) = 5, 'validar_cupom NOVATO = 5%');
-- mural
select pg_temp.esperar_erro($$select mural_publicar('aviso', 'Aviso falso', 'texto')$$, 'sem_permissao');
select pg_temp.ok(mural_publicar('venda', 'Vendo kunai', 'Três kunais, 300 Ryō') > 0, 'jogador publica venda');
commit;

-- Limite por jogador e jogador B
begin; set local role authenticated; set local request.jwt.claim.sub = :'B';
select pg_temp.ok((select count(*) from compras) = 0, 'B não vê compras de A');
select pg_temp.esperar_erro($$select comprar_item((select id from itens where slug='colete-tatico'))$$, 'saldo_insuficiente');
commit;

-- ===== Staff: notas, moderação, auditoria =====
begin; set local role authenticated; set local request.jwt.claim.sub = :'ADM';
select pg_temp.ok((select count(*) from player_notes where jogador_id = :'A' and status = 'pendente' and tipo = 'entrega') = 3, '3 notas de entrega pendentes para A');
select nota_mudar_status((select min(id) from player_notes where jogador_id = :'A'), 'feito');
select pg_temp.ok((select status_por from player_notes where id = (select min(id) from player_notes where jogador_id = :'A')) = :'ADM', 'nota marcada como feito por quem clicou');
select pg_temp.ok(nota_criar(:'A', 'Gerar ficha do jutsu', 'ficha') > 0, 'admin cria nota');
select pg_temp.ok((select count(*) from audit_log where acao in ('ajuste_ryo','compra','nota_status','nota_criada')) >= 7, 'auditoria registrou as ações');
select pg_temp.ok((select count(*) from audit_log where alvo_tabela = 'itens' and acao = 'update' and ator_id is not null) = 0, 'compras não poluem a auditoria de itens');
update itens set preco = 400 where slug = 'kunai-aco-negro';
select pg_temp.ok((select count(*) from audit_log where alvo_tabela = 'itens' and acao = 'update' and ator_id is not null) = 1, 'staff editando item é auditado');
commit;

begin; set local role authenticated; set local request.jwt.claim.sub = :'DONO';
select definir_cargo(:'B', 'admin');
select pg_temp.esperar_erro(format($$select definir_cargo(%L, 'jogador')$$, :'DONO'), 'ultimo_dono');
select definir_cargo(:'B', 'jogador');
commit;

-- ===== Visitante sem login =====
begin; set local role anon;
select pg_temp.ok((select count(*) from itens) = 10, 'visitante vê o catálogo');
select pg_temp.ok((select count(*) from mural_posts) = 1, 'visitante vê o mural publicado');
select pg_temp.esperar_erro($$select comprar_item(1)$$, 'permission denied');
commit;
begin; set local role authenticated; set local request.jwt.claim.sub = :'ADM';
update itens set ativo = false where slug = 'colete-tatico';
commit;
begin; set local role anon;
select pg_temp.ok((select count(*) from itens) = 9, 'item inativo some do catálogo público');
commit;

-- ===== Bot (service_role) =====
begin; set local role service_role;
select pg_temp.ok(bot_ajustar_ryo('444', 1000, 'evento no Discord') = 1500, 'bot dá Ryō pelo ID do Discord');
select pg_temp.ok((bot_perfil('333') -> 'inventario') @> '[{"item":"Kunai de aço negro","quantidade":3}]', 'bot lê inventário');
select pg_temp.esperar_erro($$select bot_ajustar_ryo('999', 10, 'ninguém')$$, 'jogador_nao_encontrado');
commit;

\echo TODOS_OS_TESTES_PASSARAM
