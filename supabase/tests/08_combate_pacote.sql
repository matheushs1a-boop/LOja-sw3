-- Testes do pacote SW3 (0013): passivas ocultas filtradas no banco, visão do jogador,
-- turnos/ordem no banco, desfazer completo e anotações internas da staff.
\set ON_ERROR_STOP 1
\set QUIET 1

create or replace function pg_temp.esperar_erro(p_sql text, p_codigo text) returns void language plpgsql as $$
begin execute p_sql; raise exception 'FALHOU: esperava erro "%" em: %', p_codigo, p_sql;
exception when others then if sqlerrm like 'FALHOU:%' then raise; end if;
  if position(p_codigo in sqlerrm) = 0 then raise exception 'FALHOU: esperava "%" mas veio "%"', p_codigo, sqlerrm; end if; end $$;
create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond,false) then raise exception 'FALHOU: %', msg; end if; raise notice 'ok  %', msg; end $$;
grant execute on function pg_temp.esperar_erro(text,text), pg_temp.ok(boolean,text) to anon, authenticated, service_role;

\set J1 '00000000-0000-0000-0000-0000000d0001'
\set J2 '00000000-0000-0000-0000-0000000d0002'
\set ST '00000000-0000-0000-0000-0000000d00aa'
\set MISSAO '(select id from missoes where ativa = true order by id limit 1)'
\set CMB '(select id from cmb_p)'

insert into auth.users (id, raw_user_meta_data) values
  (:'J1', '{"provider_id":"d1","name":"kaito_p"}'),
  (:'J2', '{"provider_id":"d2","name":"mei_p"}'),
  (:'ST', '{"provider_id":"d3","name":"hana_staff"}');
update profiles set cargo = 'admin' where id = :'ST';

create temp table cmb_p (id bigint);
grant select on cmb_p to authenticated;

-- 1. Staff abre combate, adiciona passiva oculta + visível e nota interna
begin; set local role authenticated; set local request.jwt.claim.sub = :'ST';
select combate_abrir(:MISSAO, 'Renegado da Lua', null, 600, 1500);
commit;
insert into cmb_p select max(id) from combates;

begin; set local role authenticated; set local request.jwt.claim.sub = :'ST';
select combate_salvar_passiva(:CMB, null, 'Pele de pedra', 'Reduz dano em 20%.', false);
select combate_salvar_passiva(:CMB, null, 'SEGREDO_OCULTO', 'TEXTO_SECRETO_DO_BOSS', true);
select staff_salvar_anotacao_jogador(:'J1', 'Nota confidencial da staff');
commit;

-- 2. J1 entra no combate; J2 NÃO participa
begin; set local role authenticated; set local request.jwt.claim.sub = :'J1';
select pg_temp.ok(combate_participar(:CMB), 'J1 entra com fallback da ficha base');
commit;

-- 3. J1 lê visão do jogador: passiva oculta NÃO traz nome nem descrição; J1 não lê tabela direta nem anotações
begin; set local role authenticated; set local request.jwt.claim.sub = :'J1';
select pg_temp.ok((select count(*) from combate_passivas) = 0, 'J1 não lê combate_passivas direto');
select pg_temp.ok((select count(*) from staff_anotacoes_jogador) = 0, 'J1 não lê anotações internas da staff');
select pg_temp.ok(
  position('SEGREDO_OCULTO' in combate_visao_jogador(:CMB)::text) = 0
  and position('TEXTO_SECRETO_DO_BOSS' in combate_visao_jogador(:CMB)::text) = 0,
  'Passiva oculta NUNCA aparece no JSON da visão do jogador'
);
select pg_temp.ok(
  position('Pele de pedra' in combate_visao_jogador(:CMB)::text) > 0,
  'Passiva revelada aparece na visão do jogador'
);
commit;

-- 4. J2 (fora do combate) não consegue ver o combate
begin; set local role authenticated; set local request.jwt.claim.sub = :'J2';
select pg_temp.ok(combate_visao_jogador(:CMB) is null, 'Jogador fora da luta não lê o combate');
commit;

-- 5. Staff altera turnos, revela passiva, aplica dano (marca 50%) e desfaz
begin; set local role authenticated; set local request.jwt.claim.sub = :'ST';
select combate_atualizar_turnos(:CMB, array[:'J1', 'boss'], 1, 1, 1, true, 'Vez do Boss', 'boss', true);
select pg_temp.ok((select vez_atual from combates where id = :CMB) = 1, 'turno salvo no banco');
select combate_desfazer(:CMB);
select pg_temp.ok((select vez_atual from combates where id = :CMB) = 0, 'desfazer restaura turno e ordem');
select combate_aplicar(:CMB, '{}'::uuid[], true, 'hp', -350);
select pg_temp.ok(
  exists (select 1 from combate_eventos where combate_id = :CMB and texto like '%50%%'),
  'marco de 50% do Boss registrado automaticamente'
);
commit;
