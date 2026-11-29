\set ON_ERROR_STOP 1
\set QUIET 1
create or replace function pg_temp.esperar_erro(p_sql text, p_codigo text) returns void language plpgsql as $$
begin execute p_sql; raise exception 'FALHOU: esperava erro "%" em: %', p_codigo, p_sql;
exception when others then if sqlerrm like 'FALHOU:%' then raise; end if;
  if position(p_codigo in sqlerrm) = 0 then raise exception 'FALHOU: esperava "%" mas veio "%"', p_codigo, sqlerrm; end if; end $$;
create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond,false) then raise exception 'FALHOU: %', msg; end if; raise notice 'ok  %', msg; end $$;
grant execute on function pg_temp.esperar_erro(text,text), pg_temp.ok(boolean,text) to anon, authenticated, service_role;
\set A '00000000-0000-0000-0000-0000000000a1'
\set B '00000000-0000-0000-0000-0000000000b2'
\set ADM '00000000-0000-0000-0000-00000000000a'
\set PATRULHA '(select id from missoes where titulo like ''Patrulha%'')'
\set ESCOLTA '(select id from missoes where titulo like ''Escolta%'')'
\set ASSALTO '(select id from missoes where titulo like ''Assalto%'')'

begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select pg_temp.ok((select count(*) from minhas_missoes() where estado = 'disponivel') = 5, 'jogador vê 5 missões disponíveis');
select pg_temp.ok(iniciar_missao(:PATRULHA) > 0, 'inicia a patrulha (diária)');
select pg_temp.esperar_erro(format('select iniciar_missao(%s)', :ESCOLTA), 'missao_em_andamento');
select pg_temp.ok((select estado from minhas_missoes() where titulo like 'Patrulha%') = 'em_andamento', 'patrulha aparece em andamento');
select pg_temp.esperar_erro($$insert into missoes_jogador (jogador_id, missao_id) values (auth.uid(), 1)$$, 'permission denied');
select pg_temp.esperar_erro($$update missoes_jogador set status = 'concluida'$$, 'permission denied');
select pg_temp.ok(x between now() + interval '23 hours 59 minutes' and now() + interval '1 day 1 minute', 'entrega: recarga de 1 dia') from (select entregar_missao('Ronda feita, nada estranho.') as x) s;
select pg_temp.esperar_erro(format('select iniciar_missao(%s)', :PATRULHA), 'missao_em_recarga');
select pg_temp.ok(iniciar_missao(:ESCOLTA) > 0, 'depois de entregar, a vaga libera: inicia a escolta');
select pg_temp.ok(x between now() + interval '2 days 23 hours' and now() + interval '3 days 1 minute', 'desistir da intermediária: recarga de 3 dias') from (select desistir_missao() as x) s;
select pg_temp.esperar_erro(format('select iniciar_missao(%s)', :ESCOLTA), 'missao_em_recarga');
select pg_temp.ok(iniciar_missao(:ASSALTO) > 0, 'inicia a avançada');
select pg_temp.ok(x between now() + interval '6 days 23 hours' and now() + interval '7 days 1 minute', 'avançada: recarga de 7 dias') from (select entregar_missao() as x) s;
select pg_temp.esperar_erro('select entregar_missao()', 'sem_missao');
select pg_temp.esperar_erro(format('select avaliar_missao(%s, true)', (select max(id) from missoes_jogador)), 'sem_permissao');
commit;

-- staff aprova a patrulha e rejeita o assalto
create temp table antes as select missoes_d from ninja_fichas where jogador_id = :'A';
grant select on antes to authenticated;
begin; set local role authenticated; set local request.jwt.claim.sub = :'ADM';
select pg_temp.ok((select count(*) from missoes_jogador where status = 'aguardando') = 2, 'fila da staff tem 2 entregas');
select avaliar_missao((select id from missoes_jogador where jogador_id = :'A' and missao_id = :PATRULHA), true);
select pg_temp.esperar_erro(format('select avaliar_missao(%s, true)', (select id from missoes_jogador where jogador_id = :'A' and missao_id = :PATRULHA)), 'nao_aguardando');
select pg_temp.esperar_erro(format('select avaliar_missao(%s, false, %L)', (select id from missoes_jogador where jogador_id = :'A' and missao_id = :ASSALTO), ''), 'motivo_obrigatorio');
select avaliar_missao((select id from missoes_jogador where jogador_id = :'A' and missao_id = :ASSALTO), false, 'Faltou relatar a saída da fortaleza.');
select pg_temp.ok((select missoes_d from ninja_fichas where jogador_id = :'A') = (select missoes_d + 1 from antes), 'aprovação soma +1 em missões D na ficha');
select pg_temp.ok((select valor from ryo_transacoes where jogador_id = :'A' order by id desc limit 1) = 300, 'aprovação paga 300 Ryō no extrato');
commit;

begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select pg_temp.ok((select ryo from profiles where id = auth.uid()) = (select sum(valor) from ryo_transacoes where jogador_id = auth.uid()), 'saldo continua batendo com o extrato');
select pg_temp.ok((select estado from minhas_missoes() where titulo like 'Assalto%') = 'disponivel', 'rejeitada volta a ficar disponível na hora');
select pg_temp.ok((select estado from minhas_missoes() where titulo like 'Patrulha%') = 'recarga', 'patrulha aprovada segue em recarga');
select pg_temp.ok((select count(*) from missoes_jogador) = 3, 'jogador só vê os próprios registros');
commit;

-- simula o tempo passando: a recarga acaba
update missoes_jogador set disponivel_em = now() - interval '1 minute' where jogador_id = :'A' and missao_id = :PATRULHA;
begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select pg_temp.ok(iniciar_missao(:PATRULHA) > 0, 'depois da recarga, a diária pode ser feita de novo');
commit;
\echo TESTES_MISSOES_PASSARAM
