-- =====================================================================
-- Loja SW3 — 0068: Loja de Ryo do bot Iro no site (aba própria)
--
-- No bot (leth_shop.py, 14/12/2026) os itens da Loja de Ryo são linhas de
-- leth_shop_stock com moeda = 'ryo' (IDs 900+), pagos com a variável de
-- usuário `ryo` (player_vars.vars ->> 'ryo'). Eles têm usos por unidade,
-- requisitos (level/cargo), prazo de venda e imagem.
--
-- Regra do site: as duas lojas NÃO se misturam.
--   * A loja de S-Ryo continua na tabela `itens` (cupons, descontos, eventos).
--   * Item de Ryo nunca entra em `itens` (importação e vínculo recusados).
--   * A aba Ryo lê direto do bot (loja_ryo) e compra por comprar_item_ryo,
--     com a mesma ordem e as mesmas regras do transacao() do bot.
--   * No site, a aba Ryo mostra e vende só itens com ID 1000 ou maior.
--   * Compras em Ryo ficam em compras_ryo, fora do extrato de S-Ryo/S-Token.
-- =====================================================================
begin;

-- ---------- 1. Item de Ryo nunca vai para a loja de S-Ryo ----------
create or replace function public.iro_importar_item_novo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.item_id !~ '^[0-9]{3}$' or char_length(btrim(new.nome)) < 2
     or lower(coalesce(new.moeda, 'sryo')) = 'ryo' then
    return null;
  end if;
  begin
    insert into public.itens (nome, slug, categoria_id, raridade, preco, estoque, icone, ativo, leth_item_id)
    select left(initcap(btrim(new.nome)), 60), public.iro_slug(new.item_id, new.nome), c.id,
           (case when new.valor <= 200 then 'comum' when new.valor <= 350 then 'raro'
                 when new.valor <= 550 then 'epico' else 'lendario' end)::public.raridade,
           greatest(1, least(2147483647, round(new.valor)))::integer, greatest(0, new.quantidade),
           c.icone, true, new.item_id
      from public.categorias c
     where c.slug = public.iro_categoria_do_item(new.item_id)
    on conflict do nothing;
  exception when others then
    -- Nunca pode impedir o bot de criar o item.
    raise warning 'iro_importar_item_novo(%): %', new.item_id, sqlerrm;
  end;
  return null;
end $$;
revoke execute on function public.iro_importar_item_novo() from public, anon, authenticated;

create or replace function public.iro_importar_catalogo()
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  if auth.uid() is not null and not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode importar o catálogo do bot.';
  end if;
  insert into public.itens (nome, slug, categoria_id, raridade, preco, estoque, icone, ativo, leth_item_id)
  select left(initcap(btrim(s.nome)), 60), public.iro_slug(s.item_id, s.nome), c.id,
         (case when s.valor <= 200 then 'comum' when s.valor <= 350 then 'raro'
               when s.valor <= 550 then 'epico' else 'lendario' end)::public.raridade,
         greatest(1, least(2147483647, round(s.valor)))::integer, greatest(0, s.quantidade), c.icone, true, s.item_id
    from public.leth_shop_stock s
    join public.categorias c on c.slug = public.iro_categoria_do_item(s.item_id)
   where s.item_id ~ '^[0-9]{3}$'
     and lower(coalesce(s.moeda, 'sryo')) <> 'ryo'
     and char_length(btrim(s.nome)) >= 2
     and not exists (select 1 from public.itens i where i.leth_item_id = s.item_id)
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Vincular um item da loja de S-Ryo a um item de Ryo do bot é recusado.
create or replace function public.itens_sem_item_ryo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.leth_item_id is not null and exists (
       select 1 from public.leth_shop_stock s
        where s.item_id = new.leth_item_id and lower(coalesce(s.moeda, 'sryo')) = 'ryo') then
    raise exception 'item_de_ryo'
      using detail = format('O item %s é da Loja de Ryo do bot: ele aparece só na aba Ryo.', new.leth_item_id);
  end if;
  return new;
end $$;
revoke execute on function public.itens_sem_item_ryo() from public, anon, authenticated;

drop trigger if exists itens_sem_item_ryo on public.itens;
create trigger itens_sem_item_ryo before insert or update of leth_item_id on public.itens
  for each row execute function public.itens_sem_item_ryo();

-- ---------- 2. Histórico das compras em Ryo (separado do extrato de S-Ryo) ----------
create table if not exists public.compras_ryo (
  id           bigint generated always as identity primary key,
  jogador_id   uuid not null references public.profiles (id) on delete cascade,
  leth_item_id text not null,
  item_nome    text not null,
  quantidade   integer not null check (quantidade between 1 and 99),
  preco_unit   numeric not null check (preco_unit > 0),
  total        numeric not null check (total > 0),
  saldo_apos   numeric not null check (saldo_apos >= 0),
  chave        uuid,
  leth_codigo  text not null,
  created_at   timestamptz not null default now(),
  unique (jogador_id, chave)
);
create index if not exists compras_ryo_jogador_idx on public.compras_ryo (jogador_id, created_at desc);

alter table public.compras_ryo enable row level security;
revoke all on public.compras_ryo from anon, authenticated;
grant select on public.compras_ryo to authenticated;
drop policy if exists compras_ryo_ler on public.compras_ryo;
create policy compras_ryo_ler on public.compras_ryo for select to authenticated
  using (jogador_id = (select auth.uid()) or (select public.is_staff()));

-- ---------- 3. Vitrine da Loja de Ryo (pública) ----------
-- Mesmo filtro do bot: some da vitrine o item excluído ou com o prazo vencido (oculto()).
-- Inativo ou valor 0 aparece como "Indisponível". Estoque de 80 a 99 = infinito.
create or replace function public.loja_ryo()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.item_id,
           'nome', btrim(s.nome),
           'descricao', s.descricao,
           'valor', s.valor,
           'quantidade', s.quantidade,
           'infinito', s.quantidade between 80 and 99,
           'a_venda', s.ativo and s.valor > 0,
           'usos', coalesce(s.usos, 1),
           'disponivel_ate', s.disponivel_ate,
           'imagem', nullif(btrim(s.imagem), ''),
           'categoria', coalesce(nullif(btrim(s.categoria), ''), 'Outros'),
           'requisitos', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'tipo', split_part(p, ':', 1),
                      'valor', split_part(p, ':', 2),
                      'nome', r.display_name) order by o)
               from unnest(string_to_array(coalesce(s.requisitos, ''), ',')) with ordinality as u(p, o)
               left join public.discord_roles r
                 on split_part(p, ':', 1) = 'cargo' and r.discord_role_id = split_part(p, ':', 2)
              where p like '%:%'), '[]'::jsonb)
         ) order by char_length(s.item_id), s.item_id), '[]'::jsonb)
    from public.leth_shop_stock s
   where lower(coalesce(s.moeda, 'sryo')) = 'ryo'
     and s.item_id ~ '^[0-9]{4,9}$' and s.item_id::bigint >= 1000   -- só a partir do ID 1000
     and not s.excluido
     and (s.disponivel_ate is null or s.disponivel_ate > now())
     and char_length(btrim(s.nome)) > 0;
$$;
revoke all on function public.loja_ryo() from public;
grant execute on function public.loja_ryo() to anon, authenticated;

-- Saldo de Ryo, S-Ryo (para o aviso de conversão) e nível do jogador logado.
create or replace function public.meu_ryo()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_did text;
  v_ryo numeric;
  v_ps  public.player_status%rowtype;
begin
  if auth.uid() is null then
    return null;
  end if;
  begin
    v_did := public.iro_discord_id(auth.uid());
  exception when others then
    return null;
  end;
  select public.iro_valor(vars ->> 'ryo') into v_ryo from public.player_vars where user_id = v_did;
  select * into v_ps from public.player_status where user_id = v_did;
  return jsonb_build_object(
    'ryo', coalesce(v_ryo, 0),
    'sryo', coalesce(public.iro_valor(v_ps.sryo), 0),
    'nivel', coalesce(public.iro_valor(v_ps.nivel), 0));
end $$;
revoke all on function public.meu_ryo() from public, anon;
grant execute on function public.meu_ryo() to authenticated;

-- ---------- 4. Compra em Ryo (espelho do transacao() do leth_shop.py) ----------
create or replace function public.comprar_item_ryo(
  p_item_id    text,
  p_quantidade integer default 1,
  p_chave      uuid default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid      uuid := auth.uid();
  v_did      text;
  v_existente public.compras_ryo%rowtype;
  v_stock    public.leth_shop_stock%rowtype;
  v_ps       public.player_status%rowtype;
  v_vars     jsonb;
  v_infinito boolean;
  v_antes    integer;
  v_depois   integer;
  v_unit     numeric;
  v_total    numeric;
  v_ryo      numeric;
  v_faltam   text[] := '{}';
  v_req      text;
  v_tipo     text;
  v_valor    text;
  v_nome     text;
  v_compra   bigint;
  v_codigo   text := public.iro_codigo();
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord para comprar.';
  end if;
  if p_item_id is null or p_item_id !~ '^[0-9]{4,9}$' or p_item_id::bigint < 1000 then
    raise exception 'item_indisponivel' using detail = 'Este item não existe na Loja de Ryo.';
  end if;
  if p_quantidade is null or p_quantidade < 1 or p_quantidade > 99 then
    raise exception 'quantidade_invalida' using detail = 'Escolha uma quantidade entre 1 e 99.';
  end if;

  -- Travas na mesma ordem do comprar_item: perfil → jogador do bot → estoque do bot.
  perform 1 from public.profiles where id = v_uid for update;
  if not found then
    raise exception 'perfil_nao_encontrado' using detail = 'Seu perfil ainda não foi criado. Saia e entre de novo.';
  end if;
  v_did := public.iro_discord_id(v_uid);

  -- Idempotência: a mesma chave devolve a compra já feita, sem cobrar de novo.
  if p_chave is not null then
    select * into v_existente from public.compras_ryo where jogador_id = v_uid and chave = p_chave;
    if found then
      return jsonb_build_object(
        'compra_id', v_existente.id, 'item_id', v_existente.leth_item_id, 'nome', v_existente.item_nome,
        'quantidade', v_existente.quantidade, 'total', v_existente.total,
        'saldo_ryo', v_existente.saldo_apos, 'codigo', v_existente.leth_codigo, 'idempotente', true);
    end if;
  end if;

  perform public.iro_garantir_jogador(v_did);
  select * into v_ps from public.player_status where user_id = v_did for update;
  select vars into v_vars from public.player_vars where user_id = v_did for update;

  select * into v_stock from public.leth_shop_stock where item_id = p_item_id for update;
  if not found or v_stock.excluido or lower(coalesce(v_stock.moeda, 'sryo')) <> 'ryo' then
    raise exception 'item_indisponivel' using detail = 'Este item não existe na Loja de Ryo.';
  end if;
  v_nome := btrim(v_stock.nome);
  if v_stock.disponivel_ate is not null and v_stock.disponivel_ate <= now() then
    raise exception 'item_indisponivel' using detail = format('%s não está mais disponível.', v_nome);
  end if;

  -- Requisitos (todos obrigatórios): level pelo nível do bot, cargo pelos cargos do Discord sincronizados no site.
  foreach v_req in array string_to_array(coalesce(v_stock.requisitos, ''), ',') loop
    continue when position(':' in v_req) = 0;
    v_tipo := btrim(split_part(v_req, ':', 1));
    v_valor := btrim(split_part(v_req, ':', 2));
    if v_tipo = 'level' then
      if coalesce(public.iro_valor(v_ps.nivel), 0) < coalesce(nullif(v_valor, '')::numeric, 0) then
        v_faltam := v_faltam || format('Level %s', v_valor);
      end if;
    elsif not exists (select 1 from public.user_roles ur where ur.user_id = v_uid and ur.discord_role_id = v_valor) then
      v_faltam := v_faltam || coalesce((select 'cargo ' || display_name from public.discord_roles where discord_role_id = v_valor),
                                       'um cargo do Discord');
    end if;
  end loop;
  if cardinality(v_faltam) > 0 then
    raise exception 'requisitos' using detail = 'Requisitos não cumpridos: ' || array_to_string(v_faltam, ', ')
      || '. Se você já cumpre, compre pelo bot (!shop).';
  end if;

  if not v_stock.ativo or v_stock.valor <= 0 then
    raise exception 'item_indisponivel' using detail = format('%s não está à venda.', v_nome);
  end if;
  v_antes := v_stock.quantidade;
  v_infinito := v_antes between 80 and 99;
  if v_antes <= 0 then
    raise exception 'sem_estoque' using detail = format('%s está esgotado.', v_nome);
  end if;
  if p_quantidade > v_antes and not v_infinito then
    raise exception 'sem_estoque' using detail = format('Só restam %s de %s.', v_antes, v_nome);
  end if;

  v_unit := v_stock.valor;
  v_total := v_unit * p_quantidade;
  v_ryo := public.iro_valor(v_vars ->> 'ryo');
  if v_ryo < v_total then
    raise exception 'saldo_insuficiente'
      using detail = format('Ryo insuficiente: custa %s e você tem %s. Converta S-Ryo no Discord com !converter.',
                            public.iro_texto(v_total), public.iro_texto(greatest(v_ryo, 0)));
  end if;
  v_depois := case when v_infinito then v_antes else v_antes - p_quantidade end;

  perform set_config('sw3.sistema', '1', true);

  -- 1) estoque  2) item entregue  3) cobrança em Ryo  4) contadores (mesma ordem do bot)
  update public.leth_shop_stock
     set quantidade = v_depois, vendidos = vendidos + p_quantidade,
         atualizado_em = now(), atualizado_por = v_did
   where item_id = v_stock.item_id;
  perform public.iro_somar_var(v_did, 'leth_shop_' || v_stock.item_id, p_quantidade);
  perform public.iro_somar_var(v_did, 'ryo', -v_total);
  perform public.iro_somar_var(v_did, 'leth_shop_compras', 1);
  perform public.iro_somar_var(v_did, 'leth_shop_gasto_ryo', v_total);

  -- 5) histórico do bot: o !historico lê "moeda=ryo" no obs e mostra o total em Ryo.
  insert into public.leth_shop_log (codigo, tipo, user_id, item_id, item_nome, quantidade, valor_total,
                                    pago_sryo, pago_stoken, estoque_antes, estoque_depois, obs)
  values (v_codigo, 'compra', v_did, v_stock.item_id, v_nome, p_quantidade, v_total,
          0, 0, v_antes, v_depois, format('moeda=ryo %s · compra pelo site', public.iro_texto(v_total)));

  insert into public.compras_ryo (jogador_id, leth_item_id, item_nome, quantidade, preco_unit, total, saldo_apos, chave, leth_codigo)
  values (v_uid, v_stock.item_id, v_nome, p_quantidade, v_unit, v_total, v_ryo - v_total, p_chave, v_codigo)
  returning id into v_compra;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, 'compra_ryo', 'compras_ryo', v_compra::text,
          jsonb_build_object('item', v_nome, 'leth_item_id', v_stock.item_id, 'quantidade', p_quantidade,
                             'total_ryo', v_total, 'codigo', v_codigo));

  return jsonb_build_object(
    'compra_id', v_compra, 'item_id', v_stock.item_id, 'nome', v_nome, 'quantidade', p_quantidade,
    'total', v_total, 'saldo_ryo', v_ryo - v_total, 'codigo', v_codigo);
end $$;
revoke all on function public.comprar_item_ryo(text, integer, uuid) from public, anon;
grant execute on function public.comprar_item_ryo(text, integer, uuid) to authenticated;

commit;
