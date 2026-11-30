-- Testes do combate ao vivo (0011). Autocontido: cria os próprios usuários.
\set ON_ERROR_STOP 1
\set QUIET 1
create or replace function pg_temp.esperar_erro(p_sql text, p_codigo text) returns void language plpgsql as $$
begin execute p_sql; raise exception 'FALHOU: esperava erro "%" em: %', p_codigo, p_sql;
exception when others then if sqlerrm like 'FALHOU:%' then raise; end if;
  if position(p_codigo in sqlerrm) = 0 then raise exception 'FALHOU: esperava "%" mas veio "%"', p_codigo, sqlerrm; end if; end $$;
create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond,false) then raise exception 'FALHOU: %', msg; end if; raise notice 'ok  %', msg; end $$;
grant execute on function pg_temp.esperar_erro(text,text), pg_temp.ok(boolean,text) to anon, authenticated, service_role;

\set J1 '00000000-0000-0000-0000-0000000c0001'
\set J2 '00000000-0000-0000-0000-0000000c0002'
\set J3 '00000000-0000-0000-0000-0000000c0003'
\set ST '00000000-0000-0000-0000-0000000c00aa'
\set ST2 '00000000-0000-0000-0000-0000000c00bb'
\set ESCOLTA '(select id from missoes where titulo like ''Escolta%'')'
\set CMB '(select id from cmb)'

insert into auth.users (id, raw_user_meta_data) values
  (:'J1', '{"provider_id":"c1","name":"hana"}'),
  (:'J2', '{"provider_id":"c2","name":"ryu"}'),
  (:'J3', '{"provider_id":"c3","name":"mei"}'),
  (:'ST', '{"provider_id":"c4","name":"staffa"}'),
  (:'ST2', '{"provider_id":"c5","name":"staffb"}');
update profiles set cargo = 'admin' where id in (:'ST', :'ST2');
-- Simula a tabela do bot Iro (no Supabase real ela já existe; só service_role acessa)
create table if not exists public.player_status (user_id text primary key, hp_maximo text, chakra_maximo text, defesa text);
alter table public.player_status enable row level security;
revoke all on public.player_status from anon, authenticated;
insert into public.player_status (user_id, hp_maximo, chakra_maximo, defesa) values
  ('c1', '120', '80', '20'),      -- J1
  ('c2', '100', '100', '-0'),     -- J2: "-0" do bot vira 0
  ('c3', '100.0', '100', 'nenhum'), -- J3: decimal e texto não numérico
  ('c4', '100', '100', '0');      -- ST (staff também pode lutar)
\set J4 '00000000-0000-0000-0000-0000000c0004'
insert into auth.users (id, raw_user_meta_data) values (:'J4', '{"provider_id":"c9","name":"semstatus"}');
create temp table saldo_antes as select id, ryo from profiles where id in (:'J1', :'J2', :'J3');
grant select on saldo_antes to authenticated;
create temp table cmb (id bigint);
grant select on cmb to authenticated;

select pg_temp.ok(iro_num('900') = 900 and iro_num('1.6') = 2 and iro_num('-0') = 0 and iro_num('NaN') is null and iro_num('') is null, 'iro_num converte o texto do bot');

-- ---------- jogador não abre combate ----------
begin; set local role authenticated; set local request.jwt.claim.sub = :'J1';
select pg_temp.esperar_erro(format($$select combate_abrir(%s, 'Boss', null, 500, 100)$$, :ESCOLTA), 'sem_permissao');
select pg_temp.esperar_erro(format($$select * from staff_status_bot('%s')$$, :'J1'), 'sem_permissao');
select pg_temp.esperar_erro('select count(*) from player_status', 'permission denied');
commit;

-- ---------- staff abre ----------
begin; set local role authenticated; set local request.jwt.claim.sub = :'ST';
select pg_temp.ok(combate_abrir(:ESCOLTA, 'Rei das Cinzas', 'https://exemplo.com/boss.png', 500, 1000) > 0, 'staff abre combate');
select pg_temp.esperar_erro(format($$select combate_abrir(%s, 'Outro', null, 100, 0)$$, :ESCOLTA), 'combate_ja_aberto');
select pg_temp.esperar_erro(format($$select combate_abrir(%s, 'Boss X', null, 0, 0)$$, :ESCOLTA), 'valor_invalido');
commit;
insert into cmb select max(id) from combates;

-- ---------- jogadores entram ----------
begin; set local role authenticated; set local request.jwt.claim.sub = :'J1';
select pg_temp.ok((select count(*) from combates_abertos_para_mim() where not ja_inscrito) = 1, 'jogador vê combate aberto, ainda sem inscrição');
select pg_temp.ok(combate_participar(:CMB), 'J1 participa');
select pg_temp.ok(not combate_participar(:CMB), 'J1 participa de novo: idempotente (false)');
select pg_temp.ok((select ja_inscrito from combates_abertos_para_mim()), 'aparece como inscrito');
select pg_temp.ok((select count(*) from combates) = 0, 'jogador não lê a tabela combates');
select pg_temp.ok((select count(*) from combate_participantes) = 0, 'jogador não lê participantes');
select pg_temp.ok((select count(*) from combate_eventos) = 0, 'jogador não lê o log');
select pg_temp.esperar_erro(format($$select combate_aplicar(%s, array['%s']::uuid[], false, 'hp', -10)$$, :CMB, :'J1'), 'sem_permissao');
select pg_temp.esperar_erro(format($$select combate_encerrar(%s, '{}')$$, :CMB), 'sem_permissao');
select pg_temp.esperar_erro($$update combate_participantes set hp = 999$$, 'permission denied');
select pg_temp.esperar_erro($$insert into combate_eventos (combate_id, acao) values (1, 'dano')$$, 'permission denied');
commit;
begin; set local role authenticated; set local request.jwt.claim.sub = :'J2'; select combate_participar(:CMB); commit;
begin; set local role authenticated; set local request.jwt.claim.sub = :'J3'; select combate_participar(:CMB); commit;
begin; set local role authenticated; set local request.jwt.claim.sub = :'J4';
select pg_temp.esperar_erro(format('select combate_participar(%s)', :CMB), 'sem_status');
commit;

-- ---------- staff conduz ----------
begin; set local role authenticated; set local request.jwt.claim.sub = :'ST';
select pg_temp.ok((select count(*) from combate_participantes where combate_id = :CMB) = 3, '3 participantes');
select pg_temp.ok((select hp = 120 and hp_max = 120 and escudo = 20 and chakra = 80 from combate_participantes where jogador_id = :'J1'), 'J1 entra cheio com os máximos do bot');
select pg_temp.ok((select hp = 100 and escudo_max = 0 from combate_participantes where jogador_id = :'J3'), 'J3: "100.0" e "nenhum" viram 100 e 0');
select pg_temp.ok((select hp_max = 120 and escudo_max = 20 from staff_status_bot(:'J1')), 'staff lê os máximos do bot');
select combate_fechar_inscricoes(:CMB);
select pg_temp.ok((select status from combates where id = :CMB) = 'em_andamento', 'inscrições fechadas');
commit;
begin; set local role authenticated; set local request.jwt.claim.sub = :'J1';
select pg_temp.ok((select count(*) from combates_abertos_para_mim()) = 1, 'ainda listado para o inscrito');
commit;

begin; set local role authenticated; set local request.jwt.claim.sub = :'ST';
-- dano em lote: 30 em J1 (escudo 20 → 0, hp 120 → 110) e J2 (escudo 0, hp 100 → 70)
select combate_aplicar(:CMB, array[:'J1', :'J2']::uuid[], false, 'hp', -30);
select pg_temp.ok((select escudo = 0 and hp = 110 from combate_participantes where jogador_id = :'J1'), 'escudo absorve antes do HP');
select pg_temp.ok((select hp = 70 from combate_participantes where jogador_id = :'J2'), 'sem escudo, dano vai ao HP');
select pg_temp.ok((select count(*) from combate_eventos where combate_id = :CMB and acao = 'dano') = 2, 'log: 2 eventos do lote');
-- desfazer o lote inteiro
select combate_desfazer(:CMB);
select pg_temp.ok((select escudo = 20 and hp = 120 from combate_participantes where jogador_id = :'J1'), 'desfazer restaura J1');
select pg_temp.ok((select hp = 100 from combate_participantes where jogador_id = :'J2'), 'desfazer restaura J2');
select pg_temp.esperar_erro(format('select combate_desfazer(%s)', :CMB), 'nada_para_desfazer');
-- boss, cura acima do máximo, dano acima do total
select combate_aplicar(:CMB, '{}'::uuid[], true, 'hp', -200);
select pg_temp.ok((select boss_hp from combates where id = :CMB) = 300, 'boss toma dano');
select combate_aplicar(:CMB, array[:'J2']::uuid[], false, 'hp', 50);
select pg_temp.ok((select hp from combate_participantes where jogador_id = :'J2') = 100, 'cura não passa do máximo');
select combate_aplicar(:CMB, array[:'J3']::uuid[], false, 'hp', -999);
select pg_temp.ok((select hp from combate_participantes where jogador_id = :'J3') = 0, 'HP para em zero (Inconsciente)');
select combate_aplicar(:CMB, array[:'J1']::uuid[], false, 'chakra', -30);
select pg_temp.ok((select chakra from combate_participantes where jogador_id = :'J1') = 50, 'chakra gasto');
select pg_temp.esperar_erro(format($$select combate_aplicar(%s, array['%s']::uuid[], false, 'mana', -1)$$, :CMB, :'J1'), 'recurso_invalido');
select pg_temp.esperar_erro(format($$select combate_aplicar(%s, array['%s']::uuid[], false, 'hp', -1)$$, :CMB, :'ST'), 'alvo_invalido');
commit;

-- conflito: ST aplica, ST2 muda o mesmo alvo, ST tenta desfazer o primeiro lote... (desfazer pega o último lote = o de ST2, ok)
begin; set local role authenticated; set local request.jwt.claim.sub = :'ST';
select combate_aplicar(:CMB, array[:'J2']::uuid[], false, 'hp', -10);
commit;
-- outro staff muda o valor por fora do lote (simula corrida: altera direto como superusuário)
update combate_participantes set hp = 55 where jogador_id = :'J2';
begin; set local role authenticated; set local request.jwt.claim.sub = :'ST2';
select pg_temp.esperar_erro(format('select combate_desfazer(%s)', :CMB), 'desfazer_conflito');
commit;
update combate_participantes set hp = 90 where jogador_id = :'J2';

-- ---------- encerrar ----------
begin; set local role authenticated; set local request.jwt.claim.sub = :'ST';
select pg_temp.esperar_erro(format($$select combate_encerrar(%s, array['%s']::uuid[])$$, :CMB, :'ST'), 'alvo_invalido');
select pg_temp.ok((combate_encerrar(:CMB, array[:'J1', :'J3']::uuid[]) ->> 'pagos')::int = 2, 'encerra pagando J1 e J3 (J3 caído também recebe)');
select pg_temp.esperar_erro(format($$select combate_encerrar(%s, '{}')$$, :CMB), 'combate_encerrado');
select pg_temp.esperar_erro(format($$select combate_aplicar(%s, '{}'::uuid[], true, 'hp', -1)$$, :CMB), 'combate_encerrado');
select pg_temp.ok((select p.ryo - a.ryo from profiles p join saldo_antes a using (id) where p.id = :'J1') = 1000, 'J1 recebeu 1000');
select pg_temp.ok((select p.ryo - a.ryo from profiles p join saldo_antes a using (id) where p.id = :'J2') = 0, 'J2 desmarcado não recebeu');
select pg_temp.ok((select count(*) from ryo_transacoes where tipo = 'combate' and jogador_id = :'J3') = 1, 'extrato do J3 tem a recompensa');
select pg_temp.ok((select recompensa_paga from combate_participantes where jogador_id = :'J1') = 1000, 'participante marcado como pago');
select pg_temp.ok((select resumo ->> 'boss_hp' from combates where id = :CMB)::int = 300, 'resumo guarda HP final do Boss');
select pg_temp.ok((select count(*) from audit_log where acao in ('combate_aberto','combate_participou','combate_inscricoes_fechadas','combate_alteracao','combate_desfeito','combate_encerrado','combate_pagamento')) >= 10, 'auditoria registra o ciclo');
select pg_temp.ok((select ninja_fichas.missoes_b from ninja_fichas where jogador_id = :'J1') = 0, 'combate não mexe nas missões da ficha');
commit;

-- mesma missão pode abrir novo combate depois de encerrar
begin; set local role authenticated; set local request.jwt.claim.sub = :'ST2';
select pg_temp.ok(combate_abrir(:ESCOLTA, 'Segundo boss', null, 100, 50) > 0, 'novo combate após encerrar');
commit;
truncate cmb; insert into cmb select max(id) from combates;
-- staff que participa não paga a si mesmo
begin; set local role authenticated; set local request.jwt.claim.sub = :'ST';
select combate_participar(:CMB);
select pg_temp.esperar_erro(format($$select combate_encerrar(%s, array['%s']::uuid[])$$, :CMB, :'ST'), 'sem_permissao');
commit;
