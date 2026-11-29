-- =====================================================================
-- Loja SW3 — Teste 06: correções da auditoria (migration 0010)
-- Rodar após 00_supabase_stub.sql, migrations 0001..0010 e testes 01..05.
-- =====================================================================
\set ON_ERROR_STOP on

do $$
declare
  v_dono   uuid := '00000000-0000-0000-0000-000000000001';
  v_admin  uuid := '00000000-0000-0000-0000-000000000002';
  v_jog    uuid := '00000000-0000-0000-0000-000000000003';
  v_item   bigint;
  v_chave  uuid := gen_random_uuid();
  v_r1     jsonb;
  v_r2     jsonb;
  v_compra bigint;
  v_post   bigint;
  v_qtd    integer;
  v_saldo  bigint;
  v_ok     boolean;
begin
  -- Garante usuários de teste
  insert into auth.users (id, raw_user_meta_data) values
    (v_dono,  '{"provider_id":"t-dono","name":"dono_sw3","full_name":"Kage Matheus"}'::jsonb),
    (v_admin, '{"provider_id":"t-admin","name":"adm_sw3","full_name":"Sensei Ren"}'::jsonb),
    (v_jog,   '{"provider_id":"t-jog","name":"kaito_rp","full_name":"Kaito Hyuga"}'::jsonb)
  on conflict (id) do nothing;

  update public.profiles set cargo = 'dono', ryo = 50000 where id = v_dono;
  update public.profiles set cargo = 'admin', ryo = 10000 where id = v_admin;
  update public.profiles set cargo = 'jogador', ryo = 10000 where id = v_jog;

  select id into v_item from public.itens where ativo and estoque is not null and estoque >= 5 order by id limit 1;
  if v_item is null then
    insert into public.itens (nome, slug, categoria_id, preco, estoque)
    values ('Kunai Teste 06', 'kunai-teste-06', (select id from public.categorias limit 1), 300, 20)
    returning id into v_item;
  end if;

  -- 1. Idempotência em comprar_item
  perform set_config('request.jwt.claims', json_build_object('sub', v_jog, 'role', 'authenticated')::text, true);
  v_r1 := public.comprar_item(v_item, 2, null, v_chave);
  v_r2 := public.comprar_item(v_item, 2, null, v_chave);
  if (v_r1 ->> 'compra_id') <> (v_r2 ->> 'compra_id') or coalesce((v_r2 ->> 'idempotente')::boolean, false) is false then
    raise exception 'FALHA: compra idempotente cobrou duas vezes';
  end if;
  v_compra := (v_r1 ->> 'compra_id')::bigint;

  -- 2. inventario_ajustar (reduzir sem negativar)
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  v_qtd := public.inventario_ajustar(v_jog, v_item, -1, 'Consumido em missão de teste');
  if v_qtd < 0 then raise exception 'FALHA: inventario negativo'; end if;

  v_ok := false;
  begin
    perform public.inventario_ajustar(v_jog, v_item, -999, 'Tentativa negativa');
  exception when others then
    v_ok := (sqlerrm = 'estoque_insuficiente');
  end;
  if not v_ok then raise exception 'FALHA: deveria impedir inventario negativo'; end if;

  -- 3. compra_estornar (estorna 1x e recusa 2ª vez)
  v_saldo := public.compra_estornar(v_compra, 'Teste de estorno completo');
  if not exists (select 1 from public.compras where id = v_compra and estornada) then
    raise exception 'FALHA: compra nao marcada como estornada';
  end if;
  if not exists (select 1 from public.ryo_transacoes where compra_id = v_compra and tipo = 'estorno') then
    raise exception 'FALHA: estorno sem lancamento no extrato';
  end if;
  v_ok := false;
  begin
    perform public.compra_estornar(v_compra, 'Segundo estorno indevido');
  exception when others then
    v_ok := (sqlerrm = 'compra_ja_estornada');
  end;
  if not v_ok then raise exception 'FALHA: permitiu estornar compra duas vezes'; end if;

  -- 4. Soft delete no mural continua contando no limite + grava auditoria
  perform set_config('request.jwt.claims', json_build_object('sub', v_jog, 'role', 'authenticated')::text, true);
  v_post := public.mural_publicar('venda', 'Kunai rara de teste', 'Detalhes da venda para teste 06');
  perform public.mural_apagar_meu(v_post);
  if (select status from public.mural_posts where id = v_post) <> 'apagado' then
    raise exception 'FALHA: mural_apagar_meu nao aplicou soft delete';
  end if;

  -- 5. nome_ninja bloqueia invisíveis e reservados
  if public.nome_ninja_valido('Admin') or public.nome_ninja_valido('Staff') or public.nome_ninja_valido(E'K\u200Baito') then
    raise exception 'FALHA: nome_ninja_valido aceitou nome proibido';
  end if;
  if not public.nome_ninja_valido('Kaito da Folha') then
    raise exception 'FALHA: nome_ninja_valido rejeitou nome valido';
  end if;

  -- 6. Admin não ajusta Ryō de outro membro da staff nem estoura teto diário
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin
    perform public.ajustar_ryo(v_dono, 100, 'Tentativa admin em dono');
  exception when others then
    v_ok := (sqlerrm = 'sem_permissao');
  end;
  if not v_ok then raise exception 'FALHA: admin ajustou saldo de outro staff'; end if;

  v_ok := false;
  begin
    perform public.ajustar_ryo(v_jog, 60000, 'Acima do teto diario padrao');
  exception when others then
    v_ok := (sqlerrm = 'teto_diario_atingido');
  end;
  if not v_ok then raise exception 'FALHA: admin ultrapassou teto diario de Ryo'; end if;

  -- 7. Rate limit em validar_cupom (10 tentativas em 10 min)
  perform set_config('request.jwt.claims', json_build_object('sub', v_jog, 'role', 'authenticated')::text, true);
  delete from public.cupom_tentativas where jogador_id = v_jog;
  for i in 1..10 loop
    begin perform public.validar_cupom('NAOEXISTE' || i); exception when others then null; end;
  end loop;
  v_ok := false;
  begin
    perform public.validar_cupom('NAOEXISTE11');
  exception when others then
    v_ok := (sqlerrm = 'muitas_tentativas');
  end;
  if not v_ok then raise exception 'FALHA: validar_cupom sem rate limit'; end if;

  raise notice 'TESTE_06_CORRECOES_OK';
end $$;
