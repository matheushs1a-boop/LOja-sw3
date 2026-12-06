begin;

-- Mantém o extrato contábil para os limites de ajuste e o vínculo com a compra.
alter table public.ryo_transacoes add column ocultada_em timestamptz;
create policy "extrato: linhas visíveis" on public.ryo_transacoes as restrictive
  for select to authenticated using (ocultada_em is null);

create function public.staff_ocultar_transacao(p_id bigint)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_staff() then raise exception 'sem_permissao'; end if;
  update public.ryo_transacoes set ocultada_em = now() where id = p_id and ocultada_em is null;
  if found then
    insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id)
    values (auth.uid(), 'extrato_ocultado', 'ryo_transacoes', p_id::text);
  end if;
end;
$$;

create function public.staff_alterar_nota(p_id bigint, p_texto text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_antes public.player_notes%rowtype;
begin
  if not public.is_staff() then raise exception 'sem_permissao'; end if;
  select * into v_antes from public.player_notes where id = p_id for update;
  if not found then raise exception 'nota_nao_encontrada'; end if;
  if p_texto is null then
    delete from public.player_notes where id = p_id;
  else
    update public.player_notes set texto = btrim(p_texto) where id = p_id;
  end if;
  insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
  values (auth.uid(), case when p_texto is null then 'nota_excluida' else 'nota_editada' end,
    'player_notes', p_id::text, to_jsonb(v_antes),
    case when p_texto is not null then jsonb_build_object('texto', btrim(p_texto)) end);
end;
$$;

create function public.staff_excluir_missao(p_id bigint)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_staff() then raise exception 'sem_permissao'; end if;
  perform 1 from public.missoes where id = p_id for update;
  if not found then raise exception 'missao_nao_encontrada'; end if;

  if exists (select 1 from public.missoes_jogador where missao_id = p_id)
     or exists (select 1 from public.combates where missao_id = p_id) then
    update public.missoes set ativa = false where id = p_id;
    return false;
  end if;
  delete from public.missoes where id = p_id;
  return true;
end;
$$;

create function public.staff_salvar_item_iro(
  p_id bigint, p_codigo text, p_nome text, p_descricao text, p_categoria text,
  p_raridade public.raridade, p_preco integer, p_estoque integer
)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  v_id bigint;
  v_codigo text;
  v_categoria public.categorias%rowtype;
  v_staff text;
begin
  if not public.is_staff() then raise exception 'sem_permissao'; end if;
  if p_preco is null or p_preco not between 1 and 10000000
     or p_estoque is null or p_estoque not between 0 and 999999 then
    raise exception 'dados_invalidos' using detail = 'Confira o preço e o estoque.';
  end if;
  select * into v_categoria from public.categorias where nome = p_categoria;
  if not found then raise exception 'categoria_invalida'; end if;
  v_staff := public.iro_discord_id(auth.uid());

  if p_id is null then
    if p_codigo is null or p_codigo !~ '^[0-9]{3}$' or p_codigo = '000' then
      raise exception 'codigo_invalido' using detail = 'Use um código Iro de 001 a 999.';
    end if;
    insert into public.leth_shop_stock (item_id, nome, quantidade, valor, atualizado_por)
    values (p_codigo, btrim(p_nome), p_estoque, p_preco, v_staff)
    on conflict (item_id) do nothing;
    if not found then
      raise exception 'codigo_existente' using detail = 'Esse código já pertence a um item do Iro.';
    end if;
    -- O trigger do Iro pode já ter importado a nova linha.
    insert into public.itens (nome, slug, categoria_id, raridade, descricao, preco, estoque, icone, leth_item_id)
    values (btrim(p_nome), public.iro_slug(p_codigo, p_nome), v_categoria.id, p_raridade,
      p_descricao, p_preco, p_estoque, v_categoria.icone, p_codigo)
    on conflict (leth_item_id) do update set
      nome = excluded.nome, categoria_id = excluded.categoria_id, raridade = excluded.raridade,
      descricao = excluded.descricao, icone = excluded.icone
    returning id into v_id;
  else
    select leth_item_id into v_codigo from public.itens where id = p_id for update;
    if v_codigo is null then raise exception 'item_iro_nao_encontrado'; end if;
    update public.leth_shop_stock set valor = p_preco, quantidade = p_estoque,
      atualizado_em = now(), atualizado_por = v_staff where item_id = v_codigo;
    if not found then raise exception 'item_iro_nao_encontrado'; end if;
    update public.itens set nome = btrim(p_nome), categoria_id = v_categoria.id,
      descricao = p_descricao, raridade = p_raridade, preco = p_preco, estoque = p_estoque
    where id = p_id returning id into v_id;
  end if;
  return v_id;
end;
$$;

create function public.staff_mudar_venda_iro(p_id bigint, p_ativo boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_codigo text;
begin
  if not public.is_staff() then raise exception 'sem_permissao'; end if;
  select leth_item_id into v_codigo from public.itens where id = p_id for update;
  if not found then raise exception 'item_nao_encontrado'; end if;
  if v_codigo is not null then
    update public.leth_shop_stock set ativo = p_ativo, atualizado_em = now(),
      atualizado_por = public.iro_discord_id(auth.uid()) where item_id = v_codigo;
  end if;
  update public.itens set ativo = p_ativo where id = p_id;
end;
$$;

create table public.arquivo_shinobi (
  id text primary key check (char_length(id) between 1 and 64),
  ficha jsonb check (ficha is null or (jsonb_typeof(ficha) = 'object' and (ficha->>'id') is not distinct from id))
);
alter table public.arquivo_shinobi enable row level security;
grant select on public.arquivo_shinobi to anon, authenticated;
grant insert, update on public.arquivo_shinobi to authenticated;
create policy "arquivo: leitura pública" on public.arquivo_shinobi for select to anon, authenticated using (true);
create policy "arquivo: staff inclui" on public.arquivo_shinobi for insert to authenticated with check ((select public.is_staff()));
create policy "arquivo: staff edita" on public.arquivo_shinobi for update to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));
create trigger audit_arquivo_shinobi after insert or update on public.arquivo_shinobi
  for each row execute function public.audit_trigger();

revoke execute on function public.staff_ocultar_transacao(bigint), public.staff_alterar_nota(bigint, text),
  public.staff_excluir_missao(bigint),
  public.staff_salvar_item_iro(bigint, text, text, text, text, public.raridade, integer, integer),
  public.staff_mudar_venda_iro(bigint, boolean) from public, anon, authenticated;
grant execute on function public.staff_ocultar_transacao(bigint), public.staff_alterar_nota(bigint, text),
  public.staff_excluir_missao(bigint),
  public.staff_salvar_item_iro(bigint, text, text, text, text, public.raridade, integer, integer),
  public.staff_mudar_venda_iro(bigint, boolean) to authenticated;

commit;
