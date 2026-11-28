\set ON_ERROR_STOP 1
\set QUIET 1
create or replace function pg_temp.esperar_erro(p_sql text, p_codigo text) returns void language plpgsql as $$
begin execute p_sql; raise exception 'FALHOU: esperava erro "%" em: %', p_codigo, p_sql;
exception when others then if sqlerrm like 'FALHOU:%' then raise; end if;
  if position(p_codigo in sqlerrm) = 0 then raise exception 'FALHOU: esperava "%" mas veio "%" em: %', p_codigo, sqlerrm, p_sql; end if; end $$;
create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond,false) then raise exception 'FALHOU: %', msg; end if; raise notice 'ok  %', msg; end $$;
grant execute on function pg_temp.esperar_erro(text,text), pg_temp.ok(boolean,text) to anon, authenticated, service_role;
\set A '00000000-0000-0000-0000-0000000000a1'
\set ADM '00000000-0000-0000-0000-00000000000a'

begin; set local role anon;
select pg_temp.ok((select count(*) from item_tecnicas) = 4, 'visitante vê as técnicas do exemplo');
select pg_temp.ok((select count(*) from item_notas) = 3, 'visitante vê as notas do exemplo');
select pg_temp.ok((select descricao_longa from itens where slug='lamina-da-lua-rubra') like '%marca lunar%', 'descrição longa legível');
commit;

begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select pg_temp.esperar_erro($$insert into item_notas (item_id, rotulo, valor) values (1, 'Criador', 'eu')$$, 'row-level security');
update itens set descricao_longa = 'hack' where id = 1;
select pg_temp.ok((select count(*) from itens where id = 1 and descricao_longa = 'hack') = 0, 'jogador não muda descrição (update ignorado/bloqueado)');
select pg_temp.esperar_erro($$insert into storage.objects (bucket_id, name) values ('item-midia', '1/x.png')$$, 'row-level security');
select pg_temp.esperar_erro($$select item_reordenar('item_notas', 1, array[1]::bigint[])$$, 'sem_permissao');
commit;

begin; set local role authenticated; set local request.jwt.claim.sub = :'ADM';
\set LAM '(select id from itens where slug=''lamina-da-lua-rubra'')'
insert into item_notas (item_id, rotulo, valor, cor) values (:LAM, 'Limite', '1 por ninja', 'dourado');
select pg_temp.esperar_erro(format($$insert into item_notas (item_id, rotulo, valor, cor) values (%s, 'X', 'Y', 'rosa-choque')$$, :LAM), 'check constraint');
insert into item_tecnicas (item_id, nome, descricao, tags, stats, midia_path, midia_tipo)
  select :LAM, 'Golpe teste', 'Descrição teste', array['Área'], '[{"rotulo":"Dano","valor":"5"}]', :LAM || '/0b6a3d62-8a0e-4c1e-9a55-3f2a1c9d7e10.gif', 'imagem';
select pg_temp.esperar_erro(format($$insert into item_tecnicas (item_id, nome, descricao, stats) values (%s, 'Ruim', 'stats demais', '[{"rotulo":"a","valor":"1"},{"rotulo":"b","valor":"1"},{"rotulo":"c","valor":"1"},{"rotulo":"d","valor":"1"},{"rotulo":"e","valor":"1"}]')$$, :LAM), 'check constraint');
select pg_temp.esperar_erro(format($$insert into item_tecnicas (item_id, nome, descricao, stats) values (%s, 'Ruim', 'campo extra', '[{"rotulo":"a","valor":"1","x":"<script>"}]')$$, :LAM), 'check constraint');
select pg_temp.esperar_erro(format($$insert into item_tecnicas (item_id, nome, descricao, midia_path, midia_tipo) values (%s, 'Ruim', 'url externa', 'https://evil.com/x.gif', 'imagem')$$, :LAM), 'check constraint');
select pg_temp.esperar_erro(format($$insert into item_tecnicas (item_id, nome, descricao, midia_path, midia_tipo) values (%s, 'Ruim', 'pasta de outro item', '999999/0b6a3d62-8a0e-4c1e-9a55-3f2a1c9d7e10.gif', 'imagem')$$, :LAM), 'check constraint');
select pg_temp.esperar_erro(format($$insert into item_tecnicas (item_id, nome, descricao, midia_path, midia_tipo) values (%s, 'Ruim', 'tipo errado', '%s/0b6a3d62-8a0e-4c1e-9a55-3f2a1c9d7e10.mp4', 'imagem')$$, :LAM, :LAM), 'check constraint');
select pg_temp.esperar_erro(format($$insert into item_tecnicas (item_id, nome, descricao, tags) values (%s, 'Ruim', 'tag nula', array[null]::text[])$$, :LAM), 'check constraint');
select pg_temp.esperar_erro(format($$insert into item_tecnicas (item_id, nome, descricao, tags) values (%s, 'Ruim', 'tag duplicada', array['Área','área'])$$, :LAM), 'check constraint');
select pg_temp.esperar_erro(format($$insert into item_tecnicas (item_id, nome, descricao, stats) values (%s, 'Ruim', 'valor objeto', '[{"rotulo":"Dano","valor":{"a":1}}]')$$, :LAM), 'check constraint');
select pg_temp.esperar_erro(format($$insert into item_tecnicas (item_id, nome, descricao, stats) values (%s, 'Ruim', 'rótulo vazio', '[{"rotulo":"   ","valor":"1"}]')$$, :LAM), 'check constraint');
select pg_temp.esperar_erro(format($$update itens set descricao_longa = '   ' where id = %s$$, :LAM), 'check constraint');
select pg_temp.esperar_erro(format($$insert into item_tecnicas (item_id, nome, descricao, tags) values (%s, 'Ruim', 'tag longa', array['%s'])$$, :LAM, repeat('x', 30)), 'check constraint');
select pg_temp.esperar_erro(format($$select item_reordenar('item_tecnicas', %s, array[1,1]::bigint[])$$, :LAM), 'lista_invalida');
select pg_temp.esperar_erro(format($$select item_reordenar('item_tecnicas', %s, (select array_agg(id) from item_tecnicas where item_id = %s))$$, :LAM, :LAM), 'lista_desatualizada');
select pg_temp.esperar_erro(format($$select item_reordenar('item_tecnicas', %s, (select (array_agg(id))[1:2] from item_tecnicas where item_id = %s and aba = 'base'))$$, :LAM, :LAM), 'lista_desatualizada');
select pg_temp.ok(item_reordenar('item_tecnicas', :LAM, (select array_agg(id order by id desc) from item_tecnicas where item_id = :LAM and aba = 'base')) = 4, 'reordenar a aba inteira devolve 4');
select pg_temp.ok((select nome from item_tecnicas where item_id = :LAM and aba='base' order by ordem limit 1) = 'Golpe teste', 'reordenar coloca a última primeiro');
insert into storage.objects (bucket_id, name) values ('item-midia', '7/abc.gif');
select pg_temp.ok((select count(*) from audit_log where alvo_tabela in ('item_notas','item_tecnicas')) >= 2, 'edições da página do item vão para auditoria');
select pg_temp.ok((select count(*) from audit_log where alvo_tabela = 'item_tecnicas' and acao = 'update') = 0, 'reordenar não gera 1 linha de auditoria por técnica');
select pg_temp.ok((select count(*) from audit_log where acao = 'reordenar') = 1, 'reordenar gera 1 linha resumida');
commit;

-- item desativado esconde a página para o público
begin; set local role authenticated; set local request.jwt.claim.sub = :'ADM';
update itens set ativo = false where slug = 'lamina-da-lua-rubra';
commit;
begin; set local role anon;
select pg_temp.ok((select count(*) from item_tecnicas) = 0, 'técnicas de item inativo ficam ocultas');
commit;
-- jogador não vê nem chama a limpeza de órfãos
begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select pg_temp.esperar_erro($$select * from midias_orfas()$$, 'permission denied');
commit;
update storage.objects set created_at = now() - interval '2 days';
begin; set local role service_role;
select pg_temp.ok((select count(*) from midias_orfas()) = 1, 'arquivo sem técnica aparece como órfão');
commit;
\echo TESTES_PAGINA_ITEM_PASSARAM
