-- =====================================================================
-- Loja SW3 — Teste 08: ponte com o bot Iro (migration 0012)
-- Banco NOVO: stubs 00 e 00b, migrations 0001 a 0012 e depois 0022 para a opção de pagamento em S Token.
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1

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

\set DONO '00000000-0000-0000-0000-0000000000d1'
\set ADM  '00000000-0000-0000-0000-0000000000a1'
\set A    '00000000-0000-0000-0000-0000000000a2'
\set B    '00000000-0000-0000-0000-0000000000b2'
\set X    '00000000-0000-0000-0000-0000000000e1'
\set DA   '700000000000000003'
\set DB   '700000000000000004'

insert into auth.users (id, raw_user_meta_data) values
  (:'DONO', '{"provider_id":"700000000000000001","name":"dono","full_name":"Kage Dono"}'),
  (:'ADM',  '{"provider_id":"700000000000000002","name":"adm","full_name":"Sensei Adm"}'),
  (:'A',    '{"provider_id":"700000000000000003","name":"kaito","full_name":"Kaito Hayabusa"}'),
  (:'B',    '{"provider_id":"700000000000000004","name":"novato","full_name":"Novato Sem Bot"}'),
  (:'X',    '{"name":"sem_discord","full_name":"Perfil Sem Discord"}');
update profiles set cargo = 'dono'  where id = :'DONO';
update profiles set cargo = 'admin' where id = :'ADM';

-- Jogador A já existe no bot: 1000 S Ryō, 300 S Token, 2 Tubos de Células e outras variáveis do bot.
insert into player_status (user_id, sryo, s_token, hp, hp_maximo, chakra_maximo, defesa) values (:'DA', '1000', '300', '2000', '2200', '1100', '500');
insert into player_vars (user_id, vars) values
  (:'DA', '{"leth_shop_005":"2","leth_shop_canal":"1566398684424572979","cargo_humano":"1","quebroulimite1":"true"}');

-- ---------- 1. Catálogo importado do bot ----------
select pg_temp.ok((select count(*) from itens) = 93, '93 itens importados do bot');
select pg_temp.ok((select count(*) from itens where leth_item_id is null) = 0, 'todo item está ligado ao bot');
select pg_temp.ok((select count(*) from categorias) = 8, '8 categorias da loja do bot');
select pg_temp.ok((select nome from itens where leth_item_id = '089') = 'Pílula da Especialidade', 'nome de vitrine do 089');
select pg_temp.ok((select c.slug from itens i join categorias c on c.id = i.categoria_id where i.leth_item_id = '044') = 'taijutsu', '044 em Taijutsu');
select pg_temp.ok((select c.slug from itens i join categorias c on c.id = i.categoria_id where i.leth_item_id = '086') = 'bijuus', 'Kurama em Bijuus');
select pg_temp.ok((select slug from itens where leth_item_id = '011') = '011-shin-en-tsuki-ryu', 'slug sem acento nem apóstrofo');
select pg_temp.ok(not exists (select 1 from cupons where codigo in ('LUARUBRA', 'NOVATO')), 'cupons de exemplo removidos');
select pg_temp.ok(not exists (select 1 from missoes where titulo = 'Patrulha do portão leste'), 'missões de exemplo removidas');
select pg_temp.ok(not exists (select 1 from eventos where nome = 'Festival da Lua Rubra'), 'eventos de exemplo removidos');
select pg_temp.ok(not exists (select 1 from information_schema.columns where table_name = 'profiles' and column_name = 'ryo'), 'profiles.ryo não existe mais');

-- ---------- 2. Leitura: vitrine pública, saldo e inventário próprios ----------
begin; set local role anon;
select pg_temp.ok((select count(*) from vitrine_iro()) = 93, 'anon vê preço e estoque do bot');
select pg_temp.ok((select valor = 200 and quantidade = 98 and a_venda from vitrine_iro() where leth_item_id = '005'), '005: 200, 98 em estoque, à venda');
select pg_temp.ok((select not a_venda from vitrine_iro() where leth_item_id = '008'), '008 (valor 0) indisponível');
select pg_temp.esperar_erro($$select * from inventario$$, 'permission denied');
select pg_temp.esperar_erro($$select * from saldos()$$, 'permission denied');
select pg_temp.esperar_erro($$select comprar_item(1)$$, 'permission denied');
commit;

begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select pg_temp.ok((select sryo = 1000 and s_token = 300 from saldos()), 'A vê o próprio saldo do bot');
select pg_temp.ok((select count(*) from saldos()) = 1, 'A não vê saldo dos outros');
select pg_temp.ok((select quantidade from inventario where leth_item_id = '005') = 2, 'A vê 2 Tubos no inventário');
select pg_temp.ok((select count(*) from inventario) = 1, 'variáveis que não são item ficam de fora');
select pg_temp.esperar_erro($$select * from player_status$$, 'permission denied');
select pg_temp.esperar_erro($$select * from player_vars$$, 'permission denied');
select pg_temp.ok((select count(*) from leth_shop_stock) = 0, 'RLS do bot esconde o estoque cru');
select pg_temp.ok((select count(*) from leth_shop_log) = 0, 'RLS do bot esconde o histórico');
update leth_shop_stock set quantidade = 999;
select pg_temp.esperar_erro($$insert into leth_shop_log (codigo, tipo, item_id, item_nome, quantidade) values ('HACK00', 'compra', '005', 'x', 1)$$, 'row-level security');
select pg_temp.esperar_erro($$select cc_merge_player_vars('{"1":{"x":"1"}}')$$, 'permission denied');
commit;

begin; set local role authenticated; set local request.jwt.claim.sub = :'B';
select pg_temp.ok((select sryo = 0 and s_token = 0 from saldos()), 'B sem linha no bot tem saldo 0');
select pg_temp.ok((select count(*) from inventario) = 0, 'B não vê o inventário de A');
commit;

begin; set local role authenticated; set local request.jwt.claim.sub = :'ADM';
select pg_temp.ok((select count(*) from saldos()) = 5, 'staff vê todos os saldos');
select pg_temp.ok((select count(*) from inventario where jogador_id = :'A') = 1, 'staff vê o inventário de A');
commit;

-- ---------- 3. Compra paga só com S Ryō ----------
begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select pg_temp.ok((select (r ->> 'pago_sryo')::int = 400 and (r ->> 'pago_stoken')::int = 0 and (r ->> 'saldo')::int = 600
                     and (r ->> 'codigo') ~ '^[0-9A-F]{6}$'
                   from (select comprar_item((select id from itens where leth_item_id = '005'), 2) r) x), 'compra 2x005 = 400 S Ryō');
commit;
select pg_temp.ok((select sryo = '600' and s_token = '300' and hp = '2000' from player_status where user_id = :'DA'), 'saldo em texto inteiro e o resto do status intacto');
select pg_temp.ok((select quantidade = 96 and vendidos = 2 from leth_shop_stock where item_id = '005'), 'estoque do bot 98 → 96 e vendidos +2 (o update do jogador não fez nada)');
select pg_temp.ok((select vars ->> 'leth_shop_005' = '4' and vars ->> 'leth_shop_compras' = '1'
                     and vars ->> 'leth_shop_gasto_sryo' = '400' and vars ->> 'leth_shop_gasto_stoken' = '0'
                     and vars ->> 'leth_shop_canal' = '1566398684424572979' and vars ->> 'cargo_humano' = '1'
                     and vars ->> 'quebroulimite1' = 'true'
                   from player_vars where user_id = :'DA'), 'inventário e contadores somados sem apagar as outras variáveis');
select pg_temp.ok((select count(*) = 1 and bool_and(tipo = 'compra' and user_id = :'DA' and item_id = '005' and item_nome = 'Tubo Celulas'
                     and quantidade = 2 and valor_total = 400 and pago_sryo = 400 and pago_stoken = 0
                     and estoque_antes = 98 and estoque_depois = 96 and staff_id is null)
                   from leth_shop_log), 'linha de compra no histórico do bot');
select pg_temp.ok((select count(*) = 1 and bool_and(valor = -400 and moeda = 'sryo' and saldo_apos = 600) from ryo_transacoes where jogador_id = :'A'), 'extrato do site com a moeda');
select pg_temp.ok((select count(*) from player_notes where jogador_id = :'A' and tipo = 'entrega' and texto like '%código%') = 1, 'nota de entrega para a staff com o código');

-- Com saldo suficiente em ambas as moedas, a escolha de S Token preserva o S Ryō.
begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select pg_temp.ok((select (r ->> 'pago_sryo')::int = 0 and (r ->> 'pago_stoken')::int = 200
                     and (r ->> 'saldo')::int = 600 and (r ->> 'saldo_stoken')::int = 100
                   from (select comprar_item((select id from itens where leth_item_id = '005'), 1, null, null, -1) r) x), 'S Token selecionado mesmo com saldo em S Ryō');
select pg_temp.esperar_erro(format($$select comprar_item(%s, 1, null, null, -1)$$, (select id from itens where leth_item_id = '005')), 'saldo_insuficiente');
rollback;

-- ---------- 4. Compra que completa com S Token (automático) ----------
begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select pg_temp.ok((select (r ->> 'pago_sryo')::int = 600 and (r ->> 'pago_stoken')::int = 200
                   from (select comprar_item((select id from itens where leth_item_id = '092'), 4) r) x), '4x092 = 800: 600 S Ryō + 200 S Token');
commit;
select pg_temp.ok((select sryo = '0' and s_token = '100' from player_status where user_id = :'DA'), 'saldos 0 e 100 (sem "-0")');
select pg_temp.ok((select count(*) from ryo_transacoes where jogador_id = :'A') = 3, 'uma linha de extrato por moeda');

-- ---------- 5. Divisão escolhida e recusas ----------
begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select pg_temp.esperar_erro(format($$select comprar_item(%s, 1, null, null, 60)$$, (select id from itens where leth_item_id = '093')), 'pagamento_invalido');
select pg_temp.esperar_erro(format($$select comprar_item(%s, 1, null, null, 0)$$, (select id from itens where leth_item_id = '093')), 'saldo_insuficiente');
select pg_temp.ok((select (comprar_item((select id from itens where leth_item_id = '093'), 1, null, null, 50) ->> 'pago_stoken')::int = 50), '093 pago só com S Token');
select pg_temp.esperar_erro(format($$select comprar_item(%s)$$, (select id from itens where leth_item_id = '001')), 'sem_estoque');
select pg_temp.esperar_erro(format($$select comprar_item(%s)$$, (select id from itens where leth_item_id = '008')), 'item_indisponivel');
select pg_temp.esperar_erro(format($$select comprar_item(%s, 2)$$, (select id from itens where leth_item_id = '066')), 'sem_estoque');
select pg_temp.esperar_erro(format($$select comprar_item(%s)$$, (select id from itens where leth_item_id = '005')), 'saldo_insuficiente');
select pg_temp.esperar_erro(format($$select comprar_item(%s, 0)$$, (select id from itens where leth_item_id = '005')), 'quantidade_invalida');
commit;
select pg_temp.ok((select s_token = '50' from player_status where user_id = :'DA'), 'S Token 100 → 50');

-- B não tem linha no bot e não tem saldo: a compra falha e não sobra nada no banco do bot.
begin; set local role authenticated; set local request.jwt.claim.sub = :'B';
select pg_temp.esperar_erro(format($$select comprar_item(%s)$$, (select id from itens where leth_item_id = '088')), 'saldo_insuficiente');
commit;
select pg_temp.ok(not exists (select 1 from player_status where user_id = :'DB'), 'compra recusada não cria linha no bot');

-- Perfil sem Discord não compra.
begin; set local role authenticated; set local request.jwt.claim.sub = :'X';
select pg_temp.esperar_erro(format($$select comprar_item(%s)$$, (select id from itens where leth_item_id = '088')), 'sem_discord');
commit;

-- ---------- 6. Se qualquer etapa falha, nada muda (nunca paga sem receber) ----------
update player_status set sryo = '1000' where user_id = :'DA';
create temp table antes as
  select (select sryo from player_status where user_id = :'DA') sryo,
         (select vars from player_vars where user_id = :'DA') vars,
         (select quantidade from leth_shop_stock where item_id = '088') qtd,
         (select count(*) from compras) compras;
alter table leth_shop_log add constraint teste_falha check (obs is distinct from 'Compra pelo site') not valid;
begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select pg_temp.esperar_erro(format($$select comprar_item(%s)$$, (select id from itens where leth_item_id = '088')), 'teste_falha');
commit;
alter table leth_shop_log drop constraint teste_falha;
select pg_temp.ok((select a.sryo = p.sryo and a.vars = v.vars and a.qtd = s.quantidade and a.compras = (select count(*) from compras)
                   from antes a, player_status p, player_vars v, leth_shop_stock s
                   where p.user_id = :'DA' and v.user_id = :'DA' and s.item_id = '088'), 'falha no histórico desfaz estoque, inventário e cobrança');

-- ---------- 7. Idempotência ----------
begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
create temp table r1 as select comprar_item((select id from itens where leth_item_id = '088'), 1, null, '11111111-1111-4111-8111-111111111111') r;
create temp table r2 as select comprar_item((select id from itens where leth_item_id = '088'), 1, null, '11111111-1111-4111-8111-111111111111') r;
select pg_temp.ok((select (r1.r ->> 'compra_id') = (r2.r ->> 'compra_id') and (r2.r ->> 'idempotente')::boolean from r1, r2), 'mesma chave devolve a mesma compra');
commit;
select pg_temp.ok((select sryo = '970' from player_status where user_id = :'DA'), 'cobrou uma vez só (30)');
select pg_temp.ok((select count(*) from leth_shop_log where item_id = '088') = 1, 'uma linha no histórico do bot');

-- ---------- 8. Staff ajusta saldo ----------
begin; set local role authenticated; set local request.jwt.claim.sub = :'ADM';
select pg_temp.ok(ajustar_ryo(:'A', 30, 'Bônus de evento') = 1000, 'admin dá 30 S Ryō');
select pg_temp.ok(ajustar_ryo(:'A', 10, 'Bônus de evento', 's_token') = 60, 'admin dá 10 S Token');
select pg_temp.esperar_erro(format($$select ajustar_ryo(%L, -5000, 'Tirar demais')$$, :'A'), 'saldo_insuficiente');
select pg_temp.esperar_erro(format($$select ajustar_ryo(%L, 10, 'Moeda errada', 'ouro')$$, :'A'), 'moeda_invalida');
select pg_temp.esperar_erro(format($$select ajustar_ryo(%L, 10, 'Para mim')$$, :'ADM'), 'sem_permissao');
commit;
begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select pg_temp.esperar_erro(format($$select ajustar_ryo(%L, 10, 'Eu mesmo')$$, :'A'), 'sem_permissao');
commit;
select pg_temp.ok((select sryo = '1000' and s_token = '60' from player_status where user_id = :'DA'), 'ajustes gravados no bot');

-- ---------- 9. Staff entrega e remove item (como o !entregar do bot) ----------
begin; set local role authenticated; set local request.jwt.claim.sub = :'ADM';
select pg_temp.ok(inventario_ajustar(:'B', (select id from itens where leth_item_id = '005'), 1, 'Prêmio do torneio') = 1, 'entrega 1 Tubo para B');
select pg_temp.ok(inventario_ajustar(:'A', (select id from itens where leth_item_id = '005'), -1, 'Usou no RP') = 3, 'remove 1 Tubo de A');
select pg_temp.esperar_erro(format($$select inventario_ajustar(%L, %s, -9, 'Demais')$$, :'A', (select id from itens where leth_item_id = '005')), 'estoque_insuficiente');
select pg_temp.esperar_erro(format($$select inventario_ajustar(%L, %s, 1, 'Sem estoque')$$, :'B', (select id from itens where leth_item_id = '001')), 'sem_estoque');
commit;
select pg_temp.ok((select vars ->> 'leth_shop_005' = '1' and vars ->> 'leth_shop_entregas' = '1' from player_vars where user_id = :'DB'), 'B ganhou linha no bot com o item');
select pg_temp.ok((select quantidade = 95 and entregues = 1 from leth_shop_stock where item_id = '005'), 'entrega tira do estoque do bot');
select pg_temp.ok((select count(*) from leth_shop_log where tipo = 'entrega' and staff_id = '700000000000000002' and user_id = :'DB') = 1, 'histórico de entrega com a staff');
select pg_temp.ok((select count(*) from leth_shop_log where tipo = 'remocao' and user_id = :'DA' and estoque_antes = estoque_depois) = 1, 'remoção não devolve estoque');

-- ---------- 10. Estorno devolve cada moeda ----------
begin; set local role authenticated; set local request.jwt.claim.sub = :'ADM';
select pg_temp.ok(compra_estornar((select id from compras where pago_stoken = 200), 'Comprou errado') = 1600, 'estorno devolve 600 S Ryō');
select pg_temp.esperar_erro(format($$select compra_estornar(%s, 'De novo')$$, (select id from compras where pago_stoken = 200)), 'compra_ja_estornada');
commit;
select pg_temp.ok((select sryo = '1600' and s_token = '260' from player_status where user_id = :'DA'), 'S Token também volta (+200)');
select pg_temp.ok((select vars ->> 'leth_shop_092' = '0' and vars ->> 'leth_shop_gasto_stoken' = '50' from player_vars where user_id = :'DA'), 'item e contadores desfeitos');
select pg_temp.ok((select quantidade = 99 and vendidos = 0 from leth_shop_stock where item_id = '092'), 'estoque do 092 volta');
begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select pg_temp.ok(not exists (select 1 from inventario where leth_item_id = '092'), 'item com 0 some do inventário');
commit;

-- ---------- 11. Recompensa de missão cai no S Ryō do bot ----------
insert into missoes (titulo, descricao, tipo, rank, recompensa_ryo) values ('Missão teste ponte', 'Relatar a ponte do rio.', 'diaria', 'D', 300);
begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select iniciar_missao((select id from missoes where titulo = 'Missão teste ponte'));
select entregar_missao('Feito.');
commit;
begin; set local role authenticated; set local request.jwt.claim.sub = :'ADM';
select avaliar_missao((select id from missoes_jogador where jogador_id = :'A' and status = 'aguardando'), true);
commit;
select pg_temp.ok((select sryo = '1900' from player_status where user_id = :'DA'), 'missão aprovada paga 300 S Ryō no bot');

-- ---------- 12. Recompensa de combate cai no S Ryō do bot ----------
begin; set local role authenticated; set local request.jwt.claim.sub = :'ADM';
create temp table cmb as select combate_abrir((select id from missoes where titulo = 'Missão teste ponte'), 'Boss Teste', null, 500, 250) id;
commit;
begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select combate_participar((select id from cmb));
commit;
begin; set local role authenticated; set local request.jwt.claim.sub = :'ADM';
select combate_encerrar((select id from cmb), array[:'A']::uuid[]);
commit;
select pg_temp.ok((select sryo = '2150' from player_status where user_id = :'DA'), 'combate paga 250 S Ryō no bot');

-- ---------- 13. Cupom: as tentativas erradas contam no limite ----------
insert into cupons (codigo, desconto_pct) values ('PONTE10', 10);
begin; set local role authenticated; set local request.jwt.claim.sub = :'B';
select pg_temp.ok((select validar_cupom('ponte10') ->> 'valido')::boolean, 'cupom válido');
select pg_temp.ok(not (select validar_cupom('NAOEXISTE') ->> 'valido')::boolean, 'cupom errado responde sem erro');
select validar_cupom('ERRADO' || g) from generate_series(1, 8) g;
select pg_temp.esperar_erro($$select validar_cupom('PONTE10')$$, 'muitas_tentativas');
commit;
begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select pg_temp.ok((select (comprar_item((select id from itens where leth_item_id = '005'), 1, 'PONTE10') ->> 'total')::int = 180), 'cupom de 10% sobre o preço do bot');
commit;
select pg_temp.ok((select valor_total = 180 and pago_sryo = 180 from leth_shop_log where tipo = 'compra' order by id desc limit 1), 'histórico do bot com o valor pago');

-- ---------- 14. Bot (service_role) e importação de itens novos ----------
begin; set local role service_role;
select pg_temp.ok((select (bot_perfil(:'DA') ->> 'ryo')::int = 1970), 'bot_perfil lê o S Ryō do bot');
select pg_temp.ok((select jsonb_array_length(bot_perfil(:'DA') -> 'inventario')) = 3, 'bot_perfil lista o inventário do bot');
select pg_temp.ok(bot_ajustar_ryo(:'DA', 30, 'Teste da rota do bot') = 2000, 'bot_ajustar_ryo grava no bot');
commit;
insert into leth_shop_stock (item_id, nome, quantidade, valor) values ('094', 'item novo do bot', 5, 120);
begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select pg_temp.esperar_erro($$select iro_importar_catalogo()$$, 'sem_permissao');
commit;
begin; set local role authenticated; set local request.jwt.claim.sub = :'ADM';
select pg_temp.ok(iro_importar_catalogo() = 1, 'staff importa o item novo');
select pg_temp.ok(iro_importar_catalogo() = 0, 'importar de novo não duplica');
commit;
select pg_temp.ok((select nome = 'Item Novo Do Bot' and slug = '094-item-novo-do-bot' from itens where leth_item_id = '094'), 'nome e slug do item novo');

-- ---------- 15. Formato: nada de casas decimais, vazio ou NaN no bot ----------
select pg_temp.ok(not exists (select 1 from player_status where sryo !~ '^-?[0-9]+$' or s_token !~ '^-?[0-9]+$'), 'saldos do bot sempre inteiros em texto');
select pg_temp.ok(not exists (select 1 from player_vars, jsonb_each_text(vars) e(k, v)
                              where k like 'leth_shop_%' and k <> 'leth_shop_canal' and v !~ '^[0-9]+$'), 'variáveis da loja sempre inteiras em texto');

\echo TESTES_PONTE_IRO_PASSARAM
