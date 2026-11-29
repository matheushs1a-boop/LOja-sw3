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
select pg_temp.ok((select count(*) from ninja_fichas) = (select count(*) from profiles), 'todo perfil tem ficha');
insert into auth.users (id, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000c3', '{"name":"novato"}');
select pg_temp.ok(exists(select 1 from ninja_fichas where jogador_id = '00000000-0000-0000-0000-0000000000c3'), 'jogador novo ganha ficha sozinho');

begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select pg_temp.ok((select count(*) from fichas_publicas) >= 4, 'jogador vê as fichas de todos');
select pg_temp.ok((select missoes_total from fichas_publicas where jogador_id = auth.uid()) = 0, 'total de missões calculado');
update ninja_fichas set taijutsu = 5 where jogador_id = auth.uid();
select pg_temp.ok((select taijutsu from ninja_fichas where jogador_id = auth.uid()) = 1, 'jogador NÃO muda os próprios atributos');
select pg_temp.esperar_erro($$insert into ninja_fichas (jogador_id) values (gen_random_uuid())$$, 'permission denied');
select pg_temp.esperar_erro($$select ryo from fichas_publicas$$, 'does not exist');
commit;

begin; set local role anon;
select pg_temp.esperar_erro($$select * from fichas_publicas$$, 'permission denied');
commit;

begin; set local role authenticated; set local request.jwt.claim.sub = :'ADM';
update ninja_fichas set taijutsu = 3.5, kenjutsu = 4.5, ninjutsu = 3, genjutsu = 2, rank = 'Chūnin', especialidade = 'Kenjutsu',
  elementos = array['fogo','vento'], equipe = 'Esquadrão Corvo', missoes_b = 9, missoes_d = 31 where jogador_id = :'A';
select pg_temp.ok((select atualizado_por from ninja_fichas where jogador_id = :'A') = :'ADM', 'registra quem editou');
select pg_temp.esperar_erro(format($$update ninja_fichas set taijutsu = 4.3 where jogador_id = %L$$, :'A'), 'check constraint');
select pg_temp.esperar_erro(format($$update ninja_fichas set genjutsu = 6 where jogador_id = %L$$, :'A'), 'check constraint');
select pg_temp.esperar_erro(format($$update ninja_fichas set elementos = array['madeira'] where jogador_id = %L$$, :'A'), 'check constraint');
select pg_temp.esperar_erro(format($$update ninja_fichas set rank = 'Hokage' where jogador_id = %L$$, :'A'), 'check constraint');
select pg_temp.esperar_erro(format($$update ninja_fichas set retrato_path = '%s/0b6a3d62-8a0e-4c1e-9a55-3f2a1c9d7e10.png' where jogador_id = %L$$, :'B', :'A'), 'check constraint');
update ninja_fichas set retrato_path = :'A' || '/0b6a3d62-8a0e-4c1e-9a55-3f2a1c9d7e10.png' where jogador_id = :'A';
insert into storage.objects (bucket_id, name) values ('retratos', :'A' || '/0b6a3d62-8a0e-4c1e-9a55-3f2a1c9d7e10.png');
select pg_temp.ok((select count(*) from audit_log where alvo_tabela = 'ninja_fichas') >= 2, 'edições da ficha vão para a auditoria');
commit;

begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
select pg_temp.esperar_erro($$insert into storage.objects (bucket_id, name) values ('retratos', 'x/y.png')$$, 'row-level security');
commit;

begin; set local role service_role;
select pg_temp.ok((bot_perfil('333') -> 'atributos' ->> 'kenjutsu')::numeric = 4.5, 'bot lê os atributos da ficha');
select pg_temp.ok((bot_perfil('333') ->> 'rank') = 'Chūnin', 'bot lê o rank da ficha');
commit;
\echo TESTES_FICHA_PASSARAM
