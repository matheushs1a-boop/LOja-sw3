\set ON_ERROR_STOP 1
\set QUIET 1
create or replace function pg_temp.esperar_erro(p_sql text, p_codigo text) returns void language plpgsql as $$
begin execute p_sql; raise exception 'FALHOU: esperava erro "%" em: %', p_codigo, p_sql;
exception when others then if sqlerrm like 'FALHOU:%' then raise; end if;
  if position(p_codigo in sqlerrm) = 0 then raise exception 'FALHOU: esperava "%" mas veio "%"', p_codigo, sqlerrm; end if; end $$;
create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond,false) then raise exception 'FALHOU: %', msg; end if; raise notice 'ok  %', msg; end $$;
grant execute on function pg_temp.esperar_erro(text,text), pg_temp.ok(boolean,text) to authenticated;
\set A '00000000-0000-0000-0000-0000000000a1'
begin; set local role authenticated; set local request.jwt.claim.sub = :'A';
update profiles set tema_cor = '#1491eb', tema_modo = 'claro' where id = auth.uid();
select pg_temp.ok((select tema_cor from profiles where id = auth.uid()) = '#1491EB', 'jogador salva cor livre (normalizada em maiúsculas)');
select pg_temp.esperar_erro($$update profiles set tema_cor = 'azul-bebe' where id = auth.uid()$$, 'check constraint');
select pg_temp.esperar_erro($$update profiles set tema_cor = '#12345' where id = auth.uid()$$, 'check constraint');
select pg_temp.esperar_erro($$update profiles set tema_cor = 'url(javascript:x)' where id = auth.uid()$$, 'check constraint');
commit;
select pg_temp.ok((select count(*) from profiles where tema_cor !~ '^#[0-9A-F]{6}$') = 0, 'nomes antigos convertidos para hex');
\echo TESTES_TEMA_PASSARAM
