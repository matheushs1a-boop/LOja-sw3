-- =====================================================================
-- Loja SW3 — 0012: ponte com o bot Iro (mesmo Supabase: irobrain)
--
-- Regra: o bot Iro é a fonte da verdade de saldo, preço, estoque e inventário
-- (PROMPTS/Iro_contexto_site_loja_e_status.md). O site não guarda cópia:
--   * Saldo ......... player_status.sryo e player_status.s_token (texto, inteiro sem casas)
--   * Preço/estoque . leth_shop_stock.valor e leth_shop_stock.quantidade
--   * Inventário .... player_vars.vars ->> 'leth_shop_<id>'
--   * Histórico ..... leth_shop_log (o site grava a mesma linha que o bot grava)
-- O jogador do site é ligado ao do bot por profiles.discord_id = player_status.user_id.
--
-- Esta migration NÃO altera a estrutura, as permissões nem os dados existentes das
-- tabelas do bot. Só lê, e escreve nelas pelas RPCs abaixo, numa transação única,
-- com "select ... for update" na linha do jogador e na do item.
--
-- Também:
--   * remove os dados de exemplo das migrations 0004, 0005 e 0009 (itens, cupons, eventos, missões);
--   * troca as categorias pelas da loja do bot e importa os 93 itens de leth_shop_stock;
--   * corrige validar_cupom: as tentativas erradas agora contam no limite de 10 a cada 10 min.
-- =====================================================================

-- ---------- 0. Pré-requisito: as tabelas do bot precisam existir ----------
do $$ begin
  if to_regclass('public.player_status') is null or to_regclass('public.player_vars') is null
     or to_regclass('public.leth_shop_stock') is null or to_regclass('public.leth_shop_log') is null then
    raise exception 'tabelas_do_bot_ausentes'
      using detail = 'Aplique no banco do bot Iro (player_status, player_vars, leth_shop_stock e leth_shop_log).';
  end if;
end $$;

-- ---------- 1. Conversão de números do bot ----------
-- O bot guarda tudo como texto. Não numérico (vazio, null, "NaN", "nenhum") vale 0, como no bot.
create or replace function public.iro_valor(p text)
returns numeric language sql immutable set search_path = '' as $$
  select case when btrim(coalesce(p, '')) ~ '^-?[0-9]+([.,][0-9]+)?$'
              then replace(btrim(p), ',', '.')::numeric else 0 end
$$;

-- Número → texto no formato do bot: inteiro sem casas ("900", nunca "900.0", "-0" ou vazio).
create or replace function public.iro_texto(p numeric)
returns text language sql immutable set search_path = '' as $$
  select case when p is null then '0'
              when p = trunc(p) then trunc(p)::bigint::text
              else rtrim(rtrim(p::text, '0'), '.') end
$$;

-- Discord ID do jogador do site (erro claro se o perfil não veio do Discord).
create or replace function public.iro_discord_id(p_jogador uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare v text;
begin
  select discord_id into v from public.profiles where id = p_jogador;
  if not found then
    raise exception 'jogador_nao_encontrado' using detail = 'Jogador não encontrado.';
  end if;
  if v is null or v !~ '^[0-9]{5,25}$' then
    raise exception 'sem_discord' using detail = 'Este perfil não está ligado a uma conta do Discord.';
  end if;
  return v;
end $$;

-- Garante as linhas do jogador nas tabelas do bot (jogador novo não tem linha).
create or replace function public.iro_garantir_jogador(p_discord_id text)
returns void language sql security definer set search_path = public as $$
  insert into public.player_status (user_id) values (p_discord_id) on conflict (user_id) do nothing;
  insert into public.player_vars (user_id) values (p_discord_id) on conflict (user_id) do nothing;
$$;

-- Crédito/débito em S Ryō ('sryo') ou S Token ('s_token'). Trava a linha e grava só a coluna da moeda.
-- Devolve o saldo novo. Recusa saldo negativo.
create or replace function public.iro_creditar(p_jogador uuid, p_moeda text, p_delta numeric)
returns numeric language plpgsql security definer set search_path = public as $$
declare
  v_did    text := public.iro_discord_id(p_jogador);
  v_ps     public.player_status%rowtype;
  v_antes  numeric;
  v_depois numeric;
begin
  if p_moeda not in ('sryo', 's_token') then
    raise exception 'moeda_invalida' using detail = 'Moeda inválida. Use S Ryō ou S Token.';
  end if;
  if p_delta is null or p_delta <> trunc(p_delta) then
    raise exception 'valor_invalido' using detail = 'Use um valor inteiro.';
  end if;
  perform public.iro_garantir_jogador(v_did);
  select * into v_ps from public.player_status where user_id = v_did for update;
  v_antes := public.iro_valor(case p_moeda when 'sryo' then v_ps.sryo else v_ps.s_token end);
  v_depois := v_antes + p_delta;
  if v_depois < 0 then
    raise exception 'saldo_insuficiente'
      using detail = format('O jogador tem só %s %s.', public.iro_texto(v_antes), case p_moeda when 'sryo' then 'S Ryō' else 'S Token' end);
  end if;
  if p_delta <> 0 then
    if p_moeda = 'sryo' then
      update public.player_status set sryo = public.iro_texto(v_depois) where user_id = v_did;
    else
      update public.player_status set s_token = public.iro_texto(v_depois) where user_id = v_did;
    end if;
  end if;
  return v_depois;
end $$;

-- Soma p_delta numa variável numérica do jsonb vars (sem sobrescrever o resto). Nunca fica negativa.
-- Devolve o valor novo. O UPDATE lê e grava a mesma linha de uma vez (sem perder escrita do bot).
create or replace function public.iro_somar_var(p_discord_id text, p_nome text, p_delta numeric)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_novo numeric;
begin
  if p_nome is null or p_nome <> lower(p_nome) or p_nome !~ '^[a-z0-9_]+$' then
    raise exception 'variavel_invalida' using detail = 'Nome de variável do bot inválido (use minúsculas).';
  end if;
  perform public.iro_garantir_jogador(p_discord_id);
  update public.player_vars
     set vars = vars || jsonb_build_object(p_nome,
                 public.iro_texto(greatest(0, public.iro_valor(vars ->> p_nome) + p_delta)))
   where user_id = p_discord_id
  returning public.iro_valor(vars ->> p_nome) into v_novo;
  return v_novo;
end $$;

-- Código de 6 caracteres hexadecimais do histórico (ex.: A1B2C3), igual ao do bot.
create or replace function public.iro_codigo()
returns text language sql volatile set search_path = '' as $$
  select upper(left(md5(gen_random_uuid()::text), 6))
$$;

-- iro_valor e iro_texto são puras e a view de inventário chama iro_valor com o papel de quem consulta.
grant execute on function public.iro_valor(text), public.iro_texto(numeric) to anon, authenticated, service_role;
revoke execute on function public.iro_discord_id(uuid),
  public.iro_garantir_jogador(text), public.iro_creditar(uuid, text, numeric),
  public.iro_somar_var(text, text, numeric), public.iro_codigo()
from public, anon, authenticated;

-- ---------- 2. Remove os dados de exemplo (nada disso existe no bot) ----------
delete from public.item_tecnicas;
delete from public.item_notas;
delete from public.itens;
delete from public.cupons where codigo in ('LUARUBRA', 'NOVATO');
delete from public.eventos where nome in ('Festival da Lua Rubra', 'Semana do Genin');
delete from public.missoes
 where titulo in ('Patrulha do portão leste', 'Entrega de pergaminhos', 'Escolta do mercador',
                  'Ninjas renegados na floresta', 'Assalto à fortaleza da névoa')
   and not exists (select 1 from public.missoes_jogador mj where mj.missao_id = missoes.id)
   and not exists (select 1 from public.combates c where c.missao_id = missoes.id);
delete from public.categorias;

-- ---------- 3. Catálogo ligado ao bot ----------
-- itens guarda só a vitrine (nome bonito, descrição, imagem, raridade, técnicas).
-- Preço, estoque e se está à venda vêm sempre de leth_shop_stock (ver vitrine_iro()).
alter table public.itens
  add column if not exists leth_item_id text unique check (leth_item_id ~ '^[0-9]{3}$');
comment on column public.itens.leth_item_id is 'ID do item no bot Iro (leth_shop_stock.item_id). Preço e estoque vêm de lá.';
comment on column public.itens.preco is 'Só referência. O preço cobrado é leth_shop_stock.valor.';
comment on column public.itens.estoque is 'Só referência. O estoque real é leth_shop_stock.quantidade.';

insert into public.categorias (nome, slug, kanji, icone, ordem) values
  ('Genética',     'genetica',     '血', 'spiral',   1),
  ('Espada',       'espada',       '剣', 'sword',    2),
  ('Taijutsu',     'taijutsu',     '拳', 'vest',     3),
  ('Armas Ninjas', 'armas-ninjas', '武', 'kunai',    4),
  ('Elementais',   'elementais',   '術', 'flame',    5),
  ('Arte Sábia',   'arte-sabia',   '仙', 'scroll',   6),
  ('Bijuus',       'bijuus',       '尾', 'spiral',   7),
  ('Upgrades',     'upgrades',     '昇', 'pill',     8);

-- Categoria pela faixa de ID da loja do bot (a staff pode trocar depois).
create or replace function public.iro_categoria_do_item(p_item_id text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_item_id between '001' and '005' then 'genetica'
    when p_item_id between '006' and '037' then 'espada'
    when p_item_id between '038' and '065' then 'taijutsu'
    when p_item_id between '066' and '071' then 'armas-ninjas'
    when p_item_id between '072' and '073' then 'elementais'
    when p_item_id between '074' and '077' then 'arte-sabia'
    when p_item_id between '078' and '086' then 'bijuus'
    else 'upgrades' end
$$;
revoke execute on function public.iro_categoria_do_item(text) from public, anon, authenticated;

create or replace function public.iro_slug(p_item_id text, p_nome text)
returns text language sql immutable set search_path = '' as $$
  select p_item_id || coalesce('-' || nullif(trim(both '-' from regexp_replace(
           lower(translate(p_nome, 'áàâãäāéèêëíìîïóòôõöōúùûüūçñ', 'aaaaaaeeeeiiiioooooouuuuucn')),
           '[^a-z0-9]+', '-', 'g')), ''), '')
$$;
revoke execute on function public.iro_slug(text, text) from public, anon, authenticated;

-- Importa os itens do bot com nomes de vitrine (o nome técnico continua em leth_shop_stock.nome).
insert into public.itens (nome, slug, categoria_id, raridade, preco, estoque, icone, ativo, leth_item_id)
select left(coalesce(n.nome, initcap(btrim(s.nome))), 60),
       public.iro_slug(s.item_id, coalesce(n.nome, s.nome)),
       c.id,
       (case when s.valor <= 200 then 'comum' when s.valor <= 350 then 'raro'
             when s.valor <= 550 then 'epico' else 'lendario' end)::public.raridade,
       greatest(1, least(2147483647, round(s.valor)))::integer,
       greatest(0, s.quantidade),
       c.icone,
       true,
       s.item_id
  from public.leth_shop_stock s
  left join (values
  ('001','Otsukisuki'),('002','Escolher Clã'),('003','Jashin'),('004','Fanmade à Escolha'),('005','Tubo de Células'),
  ('006','Ittōryū'),('007','Nitōryū'),('008','Santōryū'),('009','Niten Ichi-ryū'),('010','Gan-ryū'),
  ('011','Shin''en Tsuki-ryū'),('012','Yagyū Shinkage-ryū'),('013','Hiten Mitsurugi-ryū'),('014','Kagerenjin-ryū'),
  ('015','Ikazuchi-ryū'),('016','Chizume-ryū'),('017','Shichitōryū'),('018','Rōgami-ryū'),('019','Katori Shintō-ryū'),
  ('020','Niten Gan-ryū'),('021','Yomi no Ken'),('022','Kamisatsu-ryū'),('023','Sanjūrokuryū'),('024','Katon-ryū'),
  ('025','Suiton-ryū'),('026','Raiton-ryū'),('027','Fūton-ryū'),('028','Doton-ryū'),('029','Asura-ryū'),('030','Indra-ryū'),
  ('031','Koryū Heihō (Raijūrō)'),('032','Koryū Heihō (Daichi)'),('033','Koryū Heihō (Shiro)'),('034','Koryū Heihō (Gama)'),
  ('035','Senkō Flash'),('036','Atomic no Ken'),('037','Tetsu no Ken'),('038','Saru no Ranbu'),('039','Punho Forte'),
  ('040','Punho Gentil'),('041','Jeet Kune Do'),('042','RE Taekwondo'),('043','Kyokushin Karate'),('044','Ssamu Taekkyeon'),
  ('045','Kaiwan'),('046','Niko'),('047','Raishin'),('048','Kure'),('049','Hakuto Shinken'),('050','Ryūsoken'),
  ('051','Sōryū'),('052','Ryūsui Gansai Ken'),('053','Baki-dō'),('054','Estilo Kenichi'),('055','Ansatsuken'),
  ('056','Hakuda'),('057','Muay Bōran'),('058','Kami-te'),('059','Primal'),('060','Rokushiki'),('061','Imperium Kata'),
  ('062','Fang and Coil'),('063','True Ryūsoken'),('064','Black Leg'),('065','Combat Style'),('066','Hiramekarei'),
  ('067','Bashōsen'),('068','Benihisago'),('069','Kohaku no Jōhei'),('070','Kōkinjō'),('071','Shichiseiken'),
  ('072','Pergaminho de Kekkei Genkai'),('073','Pergaminho Elementar'),('074','Gamaru'),('075','Katsuyu'),
  ('076','Hakuja'),('077','Enma'),('078','Shukaku'),('079','Matatabi'),('080','Isobu'),('081','Son Gokū'),
  ('082','Kokuō'),('083','Saiken'),('084','Chōmei'),('085','Gyūki'),('086','Kurama'),('087','Prodígio'),
  ('088','Colírio'),('089','Pílula da Especialidade'),('090','Soro da Especialidade'),
  ('091','Pílula de Troca Equivalente'),('092','Slot de Arte Ninja'),('093','UP de Arte Ninja')
  ) as n(item_id, nome) on n.item_id = s.item_id
  join public.categorias c on c.slug = public.iro_categoria_do_item(s.item_id)
 where s.item_id ~ '^[0-9]{3}$'
   and char_length(btrim(s.nome)) >= 2
   and not exists (select 1 from public.itens i where i.leth_item_id = s.item_id);

-- Itens que o bot ganhar depois: a staff roda iro_importar_catalogo() (nome = nome do bot com iniciais maiúsculas).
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
     and char_length(btrim(s.nome)) >= 2
     and not exists (select 1 from public.itens i where i.leth_item_id = s.item_id)
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.iro_importar_catalogo() from public, anon;
grant execute on function public.iro_importar_catalogo() to authenticated, service_role;

-- Preço, estoque e disponibilidade ao vivo (dado público da loja, sem nada do jogador).
create or replace function public.vitrine_iro()
returns table (item_id bigint, leth_item_id text, valor numeric, quantidade integer, a_venda boolean)
language sql stable security definer set search_path = public as $$
  select i.id, s.item_id, s.valor, s.quantidade, (s.ativo and s.valor > 0)
    from public.itens i
    join public.leth_shop_stock s on s.item_id = i.leth_item_id
   where i.ativo or public.is_staff()
$$;
revoke execute on function public.vitrine_iro() from public;
grant execute on function public.vitrine_iro() to anon, authenticated;

-- ---------- 4. Saldo: sai de profiles.ryo, passa a ser o do bot ----------
-- Se algum perfil tiver saldo no site, a migration para (nada pode sumir sem aviso).
do $$ begin
  if exists (select 1 from public.profiles where ryo <> 0) then
    raise exception 'saldo_no_site'
      using detail = 'Há perfis com Ryō guardado no site. Migre esses saldos para o bot antes de aplicar.';
  end if;
end $$;

-- Funções antigas que liam profiles.ryo (são recriadas abaixo).
drop function if exists public.bot_perfil(text);
drop function if exists public.ajustar_ryo(uuid, bigint, text);
alter table public.profiles drop column ryo;

-- Saldos (S Ryō e S Token). Jogador vê o próprio; staff vê todos.
create or replace function public.saldos(p_jogadores uuid[] default null)
returns table (jogador_id uuid, sryo numeric, s_token numeric)
language sql stable security definer set search_path = public as $$
  select p.id, public.iro_valor(ps.sryo), public.iro_valor(ps.s_token)
    from public.profiles p
    left join public.player_status ps on ps.user_id = p.discord_id
   where (p.id = (select auth.uid()) or (select public.is_staff()))
     and (p_jogadores is null or p.id = any (p_jogadores))
$$;
revoke execute on function public.saldos(uuid[]) from public, anon;
grant execute on function public.saldos(uuid[]) to authenticated;

-- Extrato do site passa a dizer a moeda de cada lançamento.
alter table public.ryo_transacoes
  add column if not exists moeda text not null default 'sryo' check (moeda in ('sryo', 's_token'));

-- ---------- 5. Inventário: vem do jsonb do bot (leth_shop_<id>) ----------
-- A tabela do site some; no lugar dela, uma view com as mesmas colunas, filtrada por dono/staff.
drop table public.inventario;
create view public.inventario as
  select p.id as jogador_id,
         i.id as item_id,
         public.iro_valor(e.value #>> '{}')::integer as quantidade,
         pv.updated_at,
         i.nome, i.slug, i.raridade, i.icone, i.leth_item_id
    from public.profiles p
    join public.player_vars pv on pv.user_id = p.discord_id
    cross join lateral jsonb_each(pv.vars) as e(chave, value)
    join public.itens i on i.leth_item_id = substr(e.chave, 11)
   where e.chave ~ '^leth_shop_[0-9]{3}$'
     and public.iro_valor(e.value #>> '{}') >= 1
     and (p.id = (select auth.uid()) or (select public.is_staff()));
comment on view public.inventario is 'Inventário do bot Iro (player_vars.vars leth_shop_<id>). Só leitura; escrita pelas RPCs.';
revoke all on public.inventario from anon, authenticated;
grant select on public.inventario to authenticated;

-- ---------- 6. Compras guardam como foram pagas ----------
alter table public.compras
  add column if not exists pago_sryo   bigint not null default 0 check (pago_sryo >= 0),
  add column if not exists pago_stoken bigint not null default 0 check (pago_stoken >= 0),
  add column if not exists leth_codigo text;

-- ---------- 7. COMPRA (mesma ordem do bot, numa transação só) ----------
drop function if exists public.comprar_item(bigint, integer, text, uuid);
create or replace function public.comprar_item(
  p_item_id     bigint,
  p_quantidade  integer default 1,
  p_cupom       text default null,
  p_chave       uuid default null,
  p_pago_stoken bigint default null   -- null = paga com S Ryō e completa com S Token
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid        uuid := auth.uid();
  v_perfil     public.profiles%rowtype;
  v_item       public.itens%rowtype;
  v_evento     public.eventos%rowtype;
  v_cupom      public.cupons%rowtype;
  v_existente  public.compras%rowtype;
  v_ps         public.player_status%rowtype;
  v_stock      public.leth_shop_stock%rowtype;
  v_did        text;
  v_chave_inv  text;
  v_desc_item  integer;
  v_desc_cupom integer := 0;
  v_unit       bigint;
  v_total      bigint;
  v_ja         bigint;
  v_compra     bigint;
  v_sryo       numeric;
  v_stk        numeric;
  v_pago_sryo  bigint;
  v_pago_stk   bigint;
  v_codigo     text := public.iro_codigo();
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord para comprar.';
  end if;
  if p_quantidade is null or p_quantidade < 1 or p_quantidade > 99 then
    raise exception 'quantidade_invalida' using detail = 'Escolha uma quantidade entre 1 e 99.';
  end if;

  -- Travas sempre na mesma ordem: perfil → item do site → jogador do bot → estoque do bot → cupom.
  select * into v_perfil from public.profiles where id = v_uid for update;
  if not found then
    raise exception 'perfil_nao_encontrado' using detail = 'Seu perfil ainda não foi criado. Saia e entre de novo.';
  end if;
  v_did := public.iro_discord_id(v_uid);

  -- Idempotência: a mesma chave devolve a compra já feita, sem cobrar de novo.
  if p_chave is not null then
    select * into v_existente from public.compras where jogador_id = v_uid and chave = p_chave;
    if found then
      select * into v_ps from public.player_status where user_id = v_did;
      return jsonb_build_object(
        'compra_id', v_existente.id,
        'preco_unit', greatest(1, v_existente.total / greatest(1, v_existente.quantidade)),
        'total', v_existente.total,
        'pago_sryo', v_existente.pago_sryo, 'pago_stoken', v_existente.pago_stoken,
        'saldo', public.iro_valor(v_ps.sryo), 'saldo_stoken', public.iro_valor(v_ps.s_token),
        'codigo', v_existente.leth_codigo,
        'idempotente', true);
    end if;
  end if;

  select * into v_item from public.itens where id = p_item_id for update;
  if not found or not v_item.ativo or v_item.leth_item_id is null then
    raise exception 'item_indisponivel' using detail = 'Este item não está mais à venda.';
  end if;

  v_desc_item := v_item.desconto_pct;
  if v_item.evento_id is not null then
    select * into v_evento from public.eventos where id = v_item.evento_id;
    if not found or not v_evento.ativo or now() < v_evento.inicio or now() >= v_evento.fim then
      raise exception 'fora_do_evento' using detail = 'Este item só pode ser comprado durante o evento.';
    end if;
    v_desc_item := greatest(v_desc_item, v_evento.desconto_pct);
  end if;

  perform public.iro_garantir_jogador(v_did);
  select * into v_ps from public.player_status where user_id = v_did for update;
  perform 1 from public.player_vars where user_id = v_did for update;

  select * into v_stock from public.leth_shop_stock where item_id = v_item.leth_item_id for update;
  if not found or not v_stock.ativo or v_stock.valor <= 0 then
    raise exception 'item_indisponivel' using detail = 'Este item não está à venda no momento.';
  end if;
  if v_stock.quantidade <= 0 then
    raise exception 'sem_estoque' using detail = 'Este item esgotou.';
  end if;
  if p_quantidade > v_stock.quantidade then
    raise exception 'sem_estoque' using detail = format('Só restam %s unidade(s).', v_stock.quantidade);
  end if;

  if v_item.limite_por_jogador is not null then
    select coalesce(sum(quantidade), 0) into v_ja
      from public.compras where jogador_id = v_uid and item_id = p_item_id and not estornada;
    if v_ja + p_quantidade > v_item.limite_por_jogador then
      raise exception 'limite_atingido'
        using detail = format('Cada ninja pode comprar no máximo %s deste item.', v_item.limite_por_jogador);
    end if;
  end if;

  if nullif(trim(p_cupom), '') is not null then
    select * into v_cupom from public.cupons where codigo = upper(trim(p_cupom)) for update;
    if not found or not v_cupom.ativo
       or (v_cupom.inicio is not null and now() < v_cupom.inicio)
       or (v_cupom.fim is not null and now() >= v_cupom.fim)
       or (v_cupom.usos_max is not null and v_cupom.usos >= v_cupom.usos_max) then
      raise exception 'cupom_invalido' using detail = 'Este cupom não existe ou já expirou.';
    end if;
    if (select count(*) from public.cupom_usos where cupom_id = v_cupom.id and jogador_id = v_uid) >= v_cupom.usos_por_jogador then
      raise exception 'cupom_ja_usado' using detail = 'Você já usou este cupom o máximo de vezes.';
    end if;
    v_desc_cupom := v_cupom.desconto_pct;
  end if;

  -- Preço do bot (S Ryō e S Token valem 1 para 1), com os descontos do site.
  v_unit  := greatest(1, round(v_stock.valor * (100 - v_desc_item) / 100.0 * (100 - v_desc_cupom) / 100.0));
  v_total := v_unit * p_quantidade;

  -- Divisão do pagamento: pago_sryo + pago_stoken = total, e cada saldo cobre a sua parte.
  v_sryo := public.iro_valor(v_ps.sryo);
  v_stk  := public.iro_valor(v_ps.s_token);
  if p_pago_stoken is null then
    v_pago_sryo := least(greatest(trunc(v_sryo), 0), v_total)::bigint;
    v_pago_stk  := v_total - v_pago_sryo;
  else
    if p_pago_stoken < 0 or p_pago_stoken > v_total then
      raise exception 'pagamento_invalido' using detail = format('A parte em S Token precisa ficar entre 0 e %s.', v_total);
    end if;
    v_pago_stk  := p_pago_stoken;
    v_pago_sryo := v_total - v_pago_stk;
  end if;
  if v_pago_sryo > v_sryo or v_pago_stk > v_stk then
    raise exception 'saldo_insuficiente' using detail = case
      when p_pago_stoken is null then format('Faltam %s. Você tem %s S Ryō e %s S Token.',
             public.iro_texto(v_total - greatest(v_sryo, 0) - greatest(v_stk, 0)), public.iro_texto(v_sryo), public.iro_texto(v_stk))
      when v_pago_sryo > v_sryo then format('Faltam %s S Ryō para essa divisão.', public.iro_texto(v_pago_sryo - v_sryo))
      else format('Faltam %s S Token para essa divisão.', public.iro_texto(v_pago_stk - v_stk)) end;
  end if;

  perform set_config('sw3.sistema', '1', true);

  -- 1) estoque do bot
  update public.leth_shop_stock
     set quantidade = quantidade - p_quantidade, vendidos = vendidos + p_quantidade
   where item_id = v_stock.item_id;

  -- 2) item no inventário do bot  3) cobrança  4) contadores
  v_chave_inv := 'leth_shop_' || v_stock.item_id;
  perform public.iro_somar_var(v_did, v_chave_inv, p_quantidade);
  if v_pago_sryo > 0 then
    update public.player_status set sryo = public.iro_texto(v_sryo - v_pago_sryo) where user_id = v_did;
  end if;
  if v_pago_stk > 0 then
    update public.player_status set s_token = public.iro_texto(v_stk - v_pago_stk) where user_id = v_did;
  end if;
  perform public.iro_somar_var(v_did, 'leth_shop_compras', 1);
  perform public.iro_somar_var(v_did, 'leth_shop_gasto_sryo', v_pago_sryo);
  perform public.iro_somar_var(v_did, 'leth_shop_gasto_stoken', v_pago_stk);

  -- 5) histórico do bot
  insert into public.leth_shop_log (codigo, tipo, user_id, item_id, item_nome, quantidade, valor_total,
                                    pago_sryo, pago_stoken, estoque_antes, estoque_depois, obs)
  values (v_codigo, 'compra', v_did, v_stock.item_id, v_stock.nome, p_quantidade, v_total,
          v_pago_sryo, v_pago_stk, v_stock.quantidade, v_stock.quantidade - p_quantidade, 'Compra pelo site');

  -- Registros do site (extrato, cupom, nota de entrega para a staff, auditoria)
  insert into public.compras (jogador_id, item_id, quantidade, preco_unit, desconto_item_pct, cupom_id, desconto_cupom_pct,
                              total, chave, pago_sryo, pago_stoken, leth_codigo)
  values (v_uid, p_item_id, p_quantidade, greatest(1, round(v_stock.valor))::integer, v_desc_item, v_cupom.id, v_desc_cupom,
          v_total, p_chave, v_pago_sryo, v_pago_stk, v_codigo)
  returning id into v_compra;

  if v_pago_sryo > 0 then
    insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, compra_id, moeda)
    values (v_uid, -v_pago_sryo, greatest(0, trunc(v_sryo - v_pago_sryo))::bigint, 'compra',
            left(format('Compra: %s (%sx)', v_item.nome, p_quantidade), 200), v_compra, 'sryo');
  end if;
  if v_pago_stk > 0 then
    insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, compra_id, moeda)
    values (v_uid, -v_pago_stk, greatest(0, trunc(v_stk - v_pago_stk))::bigint, 'compra',
            left(format('Compra: %s (%sx)', v_item.nome, p_quantidade), 200), v_compra, 's_token');
  end if;

  if v_cupom.id is not null then
    update public.cupons set usos = usos + 1 where id = v_cupom.id;
    insert into public.cupom_usos (cupom_id, jogador_id, compra_id) values (v_cupom.id, v_uid, v_compra);
  end if;

  insert into public.player_notes (jogador_id, texto, tipo, compra_id)
  values (v_uid, left(format('Entregar %s (%sx) no RP · código %s', v_item.nome, p_quantidade, v_codigo), 300), 'entrega', v_compra);

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, 'compra', 'compras', v_compra::text,
          jsonb_build_object('item', v_item.nome, 'leth_item_id', v_stock.item_id, 'quantidade', p_quantidade,
                             'total', v_total, 'pago_sryo', v_pago_sryo, 'pago_stoken', v_pago_stk,
                             'cupom', v_cupom.codigo, 'codigo', v_codigo));

  return jsonb_build_object(
    'compra_id', v_compra, 'preco_unit', v_unit, 'total', v_total,
    'pago_sryo', v_pago_sryo, 'pago_stoken', v_pago_stk,
    'saldo', v_sryo - v_pago_sryo, 'saldo_stoken', v_stk - v_pago_stk,
    'codigo', v_codigo);
end $$;

-- ---------- 8. Staff: ajustar inventário (entrega e remoção, como no bot) ----------
-- Entrega (+): sai do estoque do bot, entra no inventário, soma leth_shop_entregas. Histórico 'entrega'.
-- Remoção (−): sai do inventário. Histórico 'remocao'. O estoque não volta.
create or replace function public.inventario_ajustar(
  p_jogador uuid,
  p_item    bigint,
  p_delta   integer,
  p_motivo  text
) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_item   public.itens%rowtype;
  v_stock  public.leth_shop_stock%rowtype;
  v_did    text;
  v_staff  text;
  v_chave  text;
  v_antes  integer;
  v_depois integer;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode ajustar o inventário.';
  end if;
  if p_delta is null or p_delta = 0 or abs(p_delta) > 999 then
    raise exception 'quantidade_invalida' using detail = 'Informe uma variação diferente de zero (até 999).';
  end if;
  if char_length(v_motivo) < 3 then
    raise exception 'motivo_obrigatorio' using detail = 'Informe o motivo do ajuste de inventário.';
  end if;
  select * into v_item from public.itens where id = p_item;
  if not found or v_item.leth_item_id is null then
    raise exception 'item_indisponivel' using detail = 'Item não encontrado no catálogo do bot.';
  end if;
  v_did := public.iro_discord_id(p_jogador);
  select discord_id into v_staff from public.profiles where id = v_uid;
  v_chave := 'leth_shop_' || v_item.leth_item_id;

  perform public.iro_garantir_jogador(v_did);
  perform 1 from public.player_status where user_id = v_did for update;
  select public.iro_valor(vars ->> v_chave)::integer into v_antes from public.player_vars where user_id = v_did for update;
  v_depois := v_antes + p_delta;
  if v_depois < 0 then
    raise exception 'estoque_insuficiente' using detail = format('O jogador tem apenas %s unidade(s) deste item.', v_antes);
  end if;

  select * into v_stock from public.leth_shop_stock where item_id = v_item.leth_item_id for update;
  if not found then
    raise exception 'item_indisponivel' using detail = 'Item não encontrado no estoque do bot.';
  end if;

  if p_delta > 0 then
    if v_stock.quantidade < p_delta then
      raise exception 'sem_estoque' using detail = format('O estoque do bot tem só %s unidade(s) deste item.', v_stock.quantidade);
    end if;
    update public.leth_shop_stock
       set quantidade = quantidade - p_delta, entregues = entregues + p_delta
     where item_id = v_stock.item_id;
    perform public.iro_somar_var(v_did, 'leth_shop_entregas', 1);
  end if;
  perform public.iro_somar_var(v_did, v_chave, p_delta);

  insert into public.leth_shop_log (codigo, tipo, user_id, staff_id, item_id, item_nome, quantidade,
                                    estoque_antes, estoque_depois, obs)
  values (public.iro_codigo(), case when p_delta > 0 then 'entrega' else 'remocao' end, v_did, v_staff,
          v_stock.item_id, v_stock.nome, abs(p_delta), v_stock.quantidade,
          case when p_delta > 0 then v_stock.quantidade - p_delta else v_stock.quantidade end,
          left('Site: ' || v_motivo, 200));

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, 'inventario_ajuste', 'inventario', p_jogador::text || ':' || p_item::text,
          jsonb_build_object('quantidade', v_antes),
          jsonb_build_object('quantidade', v_depois, 'delta', p_delta, 'motivo', left(v_motivo, 200),
                             'leth_item_id', v_stock.item_id));
  return v_depois;
end $$;

-- ---------- 9. Staff: estornar compra feita pelo site ----------
create or replace function public.compra_estornar(
  p_compra bigint,
  p_motivo text
) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_uid      uuid := auth.uid();
  v_motivo   text := btrim(coalesce(p_motivo, ''));
  v_c        public.compras%rowtype;
  v_item     public.itens%rowtype;
  v_stock    public.leth_shop_stock%rowtype;
  v_did      text;
  v_staff    text;
  v_chave    text;
  v_tem      integer;
  v_tirar    integer;
  v_sryo     numeric;
  v_stk      numeric;
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode estornar compras.';
  end if;
  if char_length(v_motivo) < 3 then
    raise exception 'motivo_obrigatorio' using detail = 'Informe o motivo do estorno.';
  end if;

  select * into v_c from public.compras where id = p_compra for update;
  if not found then
    raise exception 'compra_nao_encontrada' using detail = 'Compra não encontrada.';
  end if;
  if v_c.estornada then
    raise exception 'compra_ja_estornada' using detail = 'Esta compra já foi estornada.';
  end if;

  perform 1 from public.profiles where id = v_c.jogador_id for update;
  select * into v_item from public.itens where id = v_c.item_id for update;
  v_did := public.iro_discord_id(v_c.jogador_id);
  select discord_id into v_staff from public.profiles where id = v_uid;
  v_chave := 'leth_shop_' || v_item.leth_item_id;

  perform public.iro_garantir_jogador(v_did);
  perform 1 from public.player_status where user_id = v_did for update;
  select public.iro_valor(vars ->> v_chave)::integer into v_tem from public.player_vars where user_id = v_did for update;
  select * into v_stock from public.leth_shop_stock where item_id = v_item.leth_item_id for update;

  perform set_config('sw3.sistema', '1', true);

  -- Tira do inventário o que o jogador ainda tem (até a quantidade comprada) e devolve ao estoque.
  v_tirar := least(coalesce(v_tem, 0), v_c.quantidade);
  if v_tirar > 0 then
    perform public.iro_somar_var(v_did, v_chave, -v_tirar);
  end if;
  if v_stock.item_id is not null then
    update public.leth_shop_stock
       set quantidade = quantidade + v_c.quantidade, vendidos = greatest(0, vendidos - v_c.quantidade)
     where item_id = v_stock.item_id;
  end if;

  -- Devolve cada moeda pelo que foi pago e desfaz os contadores
  v_sryo := public.iro_creditar(v_c.jogador_id, 'sryo', v_c.pago_sryo);
  v_stk  := public.iro_creditar(v_c.jogador_id, 's_token', v_c.pago_stoken);
  perform public.iro_somar_var(v_did, 'leth_shop_compras', -1);
  perform public.iro_somar_var(v_did, 'leth_shop_gasto_sryo', -v_c.pago_sryo);
  perform public.iro_somar_var(v_did, 'leth_shop_gasto_stoken', -v_c.pago_stoken);

  insert into public.leth_shop_log (codigo, tipo, user_id, staff_id, item_id, item_nome, quantidade,
                                    estoque_antes, estoque_depois, obs)
  values (public.iro_codigo(), 'remocao', v_did, v_staff, coalesce(v_stock.item_id, v_item.leth_item_id),
          coalesce(v_stock.nome, v_item.nome), greatest(v_tirar, 1), v_stock.quantidade, v_stock.quantidade + v_c.quantidade,
          left(format('Estorno pelo site da compra %s (devolvidos %s S Ryō e %s S Token): %s',
                      coalesce(v_c.leth_codigo, '#' || v_c.id), v_c.pago_sryo, v_c.pago_stoken, v_motivo), 300));

  if v_c.pago_sryo > 0 then
    insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, compra_id, autor_id, moeda)
    values (v_c.jogador_id, v_c.pago_sryo, greatest(0, trunc(v_sryo))::bigint, 'estorno',
            left(format('Estorno: %s (%sx) — %s', v_item.nome, v_c.quantidade, v_motivo), 200), v_c.id, v_uid, 'sryo');
  end if;
  if v_c.pago_stoken > 0 then
    insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, compra_id, autor_id, moeda)
    values (v_c.jogador_id, v_c.pago_stoken, greatest(0, trunc(v_stk))::bigint, 'estorno',
            left(format('Estorno: %s (%sx) — %s', v_item.nome, v_c.quantidade, v_motivo), 200), v_c.id, v_uid, 's_token');
  end if;

  update public.compras set estornada = true, estornada_em = now(), estornada_por = v_uid where id = v_c.id;

  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, 'compra_estornada', 'compras', v_c.id::text,
          jsonb_build_object('total', v_c.total, 'quantidade', v_c.quantidade, 'estornada', false),
          jsonb_build_object('pago_sryo', v_c.pago_sryo, 'pago_stoken', v_c.pago_stoken, 'saldo', v_sryo,
                             'saldo_stoken', v_stk, 'motivo', left(v_motivo, 200), 'estornada', true));
  return trunc(v_sryo)::bigint;
end $$;

-- ---------- 10. Staff: ajustar S Ryō ou S Token (mesmas travas anti-abuso da 0010) ----------
create or replace function public.ajustar_ryo(p_jogador uuid, p_valor bigint, p_motivo text, p_moeda text default 'sryo')
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_uid         uuid := auth.uid();
  v_is_dono     boolean := public.is_dono();
  v_alvo_cargo  public.cargo;
  v_depois      numeric;
  v_teto        bigint;
  v_hoje        bigint;
  v_motivo      text := trim(coalesce(p_motivo, ''));
begin
  if not public.is_staff() then
    raise exception 'sem_permissao' using detail = 'Só a staff pode ajustar o saldo.';
  end if;
  if p_moeda is null or p_moeda not in ('sryo', 's_token') then
    raise exception 'moeda_invalida' using detail = 'Moeda inválida. Use S Ryō ou S Token.';
  end if;
  if p_valor is null or p_valor = 0 or abs(p_valor) > 10000000 then
    raise exception 'valor_invalido' using detail = 'Use um valor diferente de zero e até 10.000.000.';
  end if;
  if char_length(v_motivo) < 3 then
    raise exception 'motivo_obrigatorio' using detail = 'Diga o motivo. Ele aparece no histórico da staff.';
  end if;

  select cargo into v_alvo_cargo from public.profiles where id = p_jogador for update;
  if not found then
    raise exception 'jogador_nao_encontrado' using detail = 'Jogador não encontrado.';
  end if;
  if not v_is_dono and (p_jogador = v_uid or v_alvo_cargo in ('admin', 'dono')) then
    raise exception 'sem_permissao' using detail = 'Apenas o dono pode ajustar o saldo de membros da staff.';
  end if;

  if not v_is_dono then
    select teto_ajuste_ryo_diario into v_teto from public.loja_config where id = true;
    select coalesce(sum(abs(valor)), 0) into v_hoje
      from public.ryo_transacoes
     where autor_id = v_uid
       and tipo in ('staff_credito', 'staff_debito')
       and created_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
    if v_teto > 0 and (v_hoje + abs(p_valor)) > v_teto then
      raise exception 'teto_diario_atingido'
        using detail = format('Limite diário de ajustes de saldo (%s) atingido. Peça ao dono.', v_teto);
    end if;
  end if;

  v_depois := public.iro_creditar(p_jogador, p_moeda, p_valor);

  insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, autor_id, moeda)
  values (p_jogador, p_valor, greatest(0, trunc(v_depois))::bigint,
          case when p_valor > 0 then 'staff_credito' else 'staff_debito' end::public.transacao_tipo,
          left(v_motivo, 200), v_uid, p_moeda);
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (v_uid, 'ajuste_ryo', 'player_status', p_jogador::text,
          jsonb_build_object(p_moeda, v_depois - p_valor),
          jsonb_build_object(p_moeda, v_depois, 'valor', p_valor, 'motivo', v_motivo));
  return trunc(v_depois)::bigint;
end $$;
revoke execute on function public.ajustar_ryo(uuid, bigint, text, text) from public, anon;
grant execute on function public.ajustar_ryo(uuid, bigint, text, text) to authenticated;

-- ---------- 11. Recompensas de missão e de combate caem no S Ryō do bot ----------
create or replace function public.avaliar_missao(p_registro bigint, p_aprovar boolean, p_motivo text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_r   public.missoes_jogador%rowtype;
  v_m   public.missoes%rowtype;
  v_saldo numeric;
begin
  if not public.is_staff() then raise exception 'sem_permissao' using detail = 'Só a staff avalia missões.'; end if;
  select * into v_r from public.missoes_jogador where id = p_registro for update;
  if not found or v_r.status <> 'aguardando' then
    raise exception 'nao_aguardando' using detail = 'Esta entrega já foi avaliada ou não existe.';
  end if;
  if v_r.jogador_id = v_uid and not public.is_dono() then
    raise exception 'sem_permissao' using detail = 'Peça a outro membro da staff para avaliar a sua missão.';
  end if;
  select * into v_m from public.missoes where id = v_r.missao_id;

  if p_aprovar then
    update public.missoes_jogador set status = 'concluida', avaliada_em = now(), avaliada_por = v_uid where id = v_r.id;
    if v_m.recompensa_ryo > 0 then
      v_saldo := public.iro_creditar(v_r.jogador_id, 'sryo', v_m.recompensa_ryo);
      insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, autor_id, moeda)
      values (v_r.jogador_id, v_m.recompensa_ryo, greatest(0, trunc(v_saldo))::bigint, 'missao',
              left('Missão: ' || v_m.titulo, 200), v_uid, 'sryo');
    end if;
    execute format('update public.ninja_fichas set %I = %I + 1 where jogador_id = $1',
                   'missoes_' || lower(v_m.rank), 'missoes_' || lower(v_m.rank)) using v_r.jogador_id;
  else
    if char_length(btrim(coalesce(p_motivo, ''))) < 3 then
      raise exception 'motivo_obrigatorio' using detail = 'Diga ao jogador por que a entrega foi rejeitada.';
    end if;
    update public.missoes_jogador
       set status = 'rejeitada', avaliada_em = now(), avaliada_por = v_uid, motivo = left(btrim(p_motivo), 200), disponivel_em = now()
     where id = v_r.id;
  end if;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_depois)
  values (v_uid, case when p_aprovar then 'missao_aprovada' else 'missao_rejeitada' end, 'missoes_jogador', v_r.id::text,
          jsonb_build_object('missao', v_m.titulo, 'recompensa', case when p_aprovar then v_m.recompensa_ryo else 0 end, 'motivo', p_motivo));
end $$;

-- combate_encerrar: o corpo é o da 0011, trocando só o crédito (profiles.ryo → iro_creditar).
do $$
declare
  v_def  text := pg_get_functiondef('public.combate_encerrar(bigint, uuid[])'::regprocedure);
  v_novo text;
begin
  v_novo := replace(v_def,
    'update public.profiles set ryo = ryo + v_c.recompensa_ryo where id = v_p.jogador_id returning ryo into v_saldo;',
    'v_saldo := public.iro_creditar(v_p.jogador_id, ''sryo'', v_c.recompensa_ryo);');
  if v_novo = v_def then
    raise exception 'combate_encerrar_inesperado' using detail = 'O corpo de combate_encerrar mudou; revise a 0012.';
  end if;
  execute v_novo;
end $$;

-- ---------- 12. Funções do bot (service_role) passam a ler as tabelas do bot ----------
create or replace function public.bot_ajustar_ryo(p_discord_id text, p_valor bigint, p_motivo text)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_id     uuid;
  v_depois numeric;
  v_motivo text := trim(coalesce(p_motivo, ''));
begin
  if p_valor is null or p_valor = 0 or abs(p_valor) > 10000000 then
    raise exception 'valor_invalido' using detail = 'Use um valor diferente de zero e até 10.000.000.';
  end if;
  if char_length(v_motivo) < 3 then
    raise exception 'motivo_obrigatorio' using detail = 'Informe o motivo.';
  end if;
  select id into v_id from public.profiles where discord_id = p_discord_id;
  if not found then
    raise exception 'jogador_nao_encontrado' using detail = 'Esse usuário do Discord ainda não entrou no site.';
  end if;
  v_depois := public.iro_creditar(v_id, 'sryo', p_valor);
  insert into public.ryo_transacoes (jogador_id, valor, saldo_apos, tipo, motivo, moeda)
  values (v_id, p_valor, greatest(0, trunc(v_depois))::bigint,
          case when p_valor > 0 then 'bot_credito' else 'bot_debito' end::public.transacao_tipo, left('Bot: ' || v_motivo, 200), 'sryo');
  insert into public.audit_log (acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values ('bot_ajuste_ryo', 'player_status', v_id::text, jsonb_build_object('sryo', v_depois - p_valor),
          jsonb_build_object('sryo', v_depois, 'valor', p_valor, 'motivo', v_motivo));
  return trunc(v_depois)::bigint;
end $$;
revoke execute on function public.bot_ajustar_ryo(text, bigint, text) from public, anon, authenticated;
grant execute on function public.bot_ajustar_ryo(text, bigint, text) to service_role;

create or replace function public.bot_perfil(p_discord_id text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'nome_ninja', p.nome_ninja,
    'ryo', public.iro_valor(ps.sryo),
    's_token', public.iro_valor(ps.s_token),
    'rank', f.rank, 'vila', f.vila, 'cla', f.cla,
    'atributos', jsonb_build_object('taijutsu', f.taijutsu, 'kenjutsu', f.kenjutsu, 'ninjutsu', f.ninjutsu, 'genjutsu', f.genjutsu),
    'missoes', jsonb_build_object('S', f.missoes_s, 'A', f.missoes_a, 'B', f.missoes_b, 'C', f.missoes_c, 'D', f.missoes_d),
    'inventario', coalesce((
      select jsonb_agg(jsonb_build_object('item', i.nome, 'raridade', i.raridade,
                                          'quantidade', public.iro_valor(pv.vars ->> ('leth_shop_' || i.leth_item_id)))
                       order by i.nome)
        from public.player_vars pv
        join public.itens i on public.iro_valor(pv.vars ->> ('leth_shop_' || i.leth_item_id)) >= 1
       where pv.user_id = p.discord_id), '[]'::jsonb))
  from public.profiles p
  left join public.ninja_fichas f on f.jogador_id = p.id
  left join public.player_status ps on ps.user_id = p.discord_id
  where p.discord_id = p_discord_id
$$;
revoke execute on function public.bot_perfil(text) from public, anon, authenticated;
grant execute on function public.bot_perfil(text) to service_role;

-- ---------- 13. validar_cupom: a tentativa errada também conta no limite ----------
-- Antes, o erro de cupom inválido desfazia o registro da tentativa, então o limite nunca disparava
-- para códigos errados. Agora o resultado vem no retorno ({valido:false, erro, mensagem}) e a
-- tentativa fica gravada. Só o limite atingido continua sendo erro.
create or replace function public.validar_cupom(p_codigo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_cod text := upper(btrim(coalesce(p_codigo, '')));
  v     public.cupons%rowtype;
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com o Discord para usar cupons.';
  end if;
  if (select count(*) from public.cupom_tentativas
       where jogador_id = v_uid and created_at > now() - interval '10 minutes') >= 10 then
    raise exception 'muitas_tentativas' using detail = 'Muitas tentativas de cupom. Aguarde alguns minutos.';
  end if;

  insert into public.cupom_tentativas (jogador_id, codigo) values (v_uid, left(v_cod, 32));

  select * into v from public.cupons where codigo = v_cod;
  if not found or not v.ativo
     or (v.inicio is not null and now() < v.inicio)
     or (v.fim is not null and now() >= v.fim)
     or (v.usos_max is not null and v.usos >= v.usos_max) then
    return jsonb_build_object('valido', false, 'erro', 'cupom_invalido', 'mensagem', 'Este cupom não existe ou já expirou.');
  end if;
  if (select count(*) from public.cupom_usos where cupom_id = v.id and jogador_id = v_uid) >= v.usos_por_jogador then
    return jsonb_build_object('valido', false, 'erro', 'cupom_ja_usado', 'mensagem', 'Você já usou este cupom o máximo de vezes.');
  end if;
  return jsonb_build_object('valido', true, 'codigo', v.codigo, 'desconto_pct', v.desconto_pct, 'fim', v.fim);
end $$;

-- ---------- 14. Permissões ----------
revoke execute on function public.comprar_item(bigint, integer, text, uuid, bigint),
  public.inventario_ajustar(uuid, bigint, integer, text), public.compra_estornar(bigint, text),
  public.avaliar_missao(bigint, boolean, text), public.combate_encerrar(bigint, uuid[]),
  public.validar_cupom(text)
from public, anon;
grant execute on function public.comprar_item(bigint, integer, text, uuid, bigint),
  public.inventario_ajustar(uuid, bigint, integer, text), public.compra_estornar(bigint, text),
  public.avaliar_missao(bigint, boolean, text), public.combate_encerrar(bigint, uuid[]),
  public.validar_cupom(text)
to authenticated;
