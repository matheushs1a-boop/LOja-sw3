-- Atualização pontual do catálogo e estoque compartilhados com o bot Iro.
-- Executar no projeto irobrain; as quantidades abaixo substituem o estoque atual.
begin;

create temporary table estoque_importado (
  item_id text primary key,
  nome text not null,
  quantidade integer not null,
  valor integer not null
) on commit drop;

insert into estoque_importado (item_id, nome, quantidade, valor) values
  ('001', 'otsukisuki', 0, 1000),
  ('002', 'Choose Clan', 99, 500),
  ('003', 'Jashin', 0, 1000),
  ('004', 'Fanmande Choose', 99, 800),
  ('005', 'Tubo Celulas', 99, 200),
  ('006', 'ittoryu', 99, 200),
  ('007', 'nitoryu', 99, 200),
  ('008', 'santoryu', 0, 0),
  ('009', 'niten ichi ryu', 99, 250),
  ('010', 'gan ryu', 99, 250),
  ('011', 'shin''en tsuki-ryu', 99, 300),
  ('012', 'yagyu shinkage ryu', 99, 300),
  ('013', 'hiten mitsurugi ryu', 99, 300),
  ('014', 'kagerenjin ryu', 0, 0),
  ('015', 'ikazuchi ryu', 0, 0),
  ('016', 'chizume ryu', 0, 0),
  ('017', 'shichitoryu', 99, 400),
  ('018', 'rogami ryu', 99, 400),
  ('019', 'Katori shinto ryu', 99, 600),
  ('020', 'Niten gan ryu', 0, 0),
  ('021', 'Yomi no ken', 99, 500),
  ('022', 'kamisatsu ryu', 99, 500),
  ('023', 'sanjuurokuryu', 99, 600),
  ('024', 'katon ryu', 99, 200),
  ('025', 'suiton ryu', 99, 200),
  ('026', 'raiton ryu', 99, 200),
  ('027', 'futon ryu', 99, 200),
  ('028', 'doton ryu', 99, 200),
  ('029', 'asura ryu', 99, 500),
  ('030', 'indra ryu', 99, 500),
  ('031', 'koryu heiho (raijuro)', 99, 200),
  ('032', 'koryu heiho (daichi)', 99, 200),
  ('033', 'koryu heiho (shiro)', 99, 200),
  ('034', 'koryu heiho (gama)', 99, 200),
  ('035', 'senko flash', 99, 300),
  ('036', 'atomic no ken', 99, 300),
  ('037', 'tetsu no ken', 99, 300),
  ('038', 'saru no ranbu', 0, 0),
  ('039', 'Punho forte', 0, 0),
  ('040', 'Punho gentil', 0, 0),
  ('041', 'Jeet kune do', 99, 200),
  ('042', 'RE taekwondo', 99, 250),
  ('043', 'Kyokushin karate', 99, 250),
  ('044', 'Ssamu Taekkyeon', 99, 250),
  ('045', 'Kaiwan', 99, 250),
  ('046', 'Niko', 99, 350),
  ('047', 'Raishin', 99, 350),
  ('048', 'Kure', 99, 350),
  ('049', 'Hakuto Shinken', 99, 450),
  ('050', 'Ryūsoken', 99, 450),
  ('051', 'Soryū', 99, 450),
  ('052', 'Ryusui gensai ken', 99, 450),
  ('053', 'Baki-dōu', 99, 500),
  ('054', 'Estilo Kenichi', 99, 600),
  ('055', 'Ansatsuken', 0, 0),
  ('056', 'Hakuda', 0, 0),
  ('057', 'Muay-bōran', 99, 470),
  ('058', 'Kami-te', 99, 300),
  ('059', 'Primal', 99, 300),
  ('060', 'Rokushiki', 99, 400),
  ('061', 'Imperium kata', 0, 0),
  ('062', 'Fang and coil', 0, 0),
  ('063', 'True Ryūsoken', 0, 0),
  ('064', 'Black leg', 0, 0),
  ('065', 'Combat Style', 99, 0),
  ('066', 'hiramekarei', 1, 150),
  ('067', 'Bashosen', 1, 300),
  ('068', 'benihisago', 1, 300),
  ('069', 'Kohaku no Johei', 1, 300),
  ('070', 'Kokinjo', 1, 300),
  ('071', 'shichiseiken', 1, 300),
  ('072', 'Pergaminho KKG', 99, 500),
  ('073', 'Pergaminho Elementar', 99, 450),
  ('074', 'gagamaru', 1, 300),
  ('075', 'katsuyu', 1, 300),
  ('076', 'hakuja', 1, 300),
  ('077', 'enma', 1, 300),
  ('078', 'shukaku', 0, 500),
  ('079', 'matatabi', 0, 500),
  ('080', 'isobu', 0, 500),
  ('081', 'songoku', 0, 500),
  ('082', 'kokuo', 0, 500),
  ('083', 'saiken', 0, 550),
  ('084', 'choumei', 0, 600),
  ('085', 'gyuuki', 0, 650),
  ('086', 'kurama', 0, 750),
  ('087', 'prodigio', 99, 300),
  ('088', 'colirio', 99, 30),
  ('089', 'pilula spec', 0, 400),
  ('090', 'soro spec', 0, 750),
  ('091', 'pilula mudar kkg', 0, 100),
  ('092', 'Slot de Arte Ninja', 99, 200),
  ('093', 'UP de Arte Ninja', 99, 50);

-- Preserva os controles de disponibilidade, os contadores e o histórico existentes.
insert into public.leth_shop_stock as atual (item_id, nome, quantidade, valor, ativo)
select item_id, nome, quantidade, valor, valor > 0
from estoque_importado
on conflict (item_id) do update set
  nome = excluded.nome,
  quantidade = excluded.quantidade,
  valor = excluded.valor,
  atualizado_em = now()
where (atual.nome, atual.quantidade, atual.valor)
  is distinct from (excluded.nome, excluded.quantidade, excluded.valor);

-- Mantém os nomes de vitrine, as páginas e os demais metadados definidos pela staff.
update public.itens i
set preco = greatest(1, e.valor),
    estoque = e.quantidade
from estoque_importado e
where i.leth_item_id = e.item_id
  and (i.preco, i.estoque) is distinct from (greatest(1, e.valor), e.quantidade);

insert into public.itens (nome, slug, categoria_id, raridade, preco, estoque, icone, ativo, leth_item_id)
select left(initcap(e.nome), 60),
       public.iro_slug(e.item_id, e.nome),
       c.id,
       (case when e.valor <= 200 then 'comum' when e.valor <= 350 then 'raro'
             when e.valor <= 550 then 'epico' else 'lendario' end)::public.raridade,
       greatest(1, e.valor),
       e.quantidade,
       c.icone,
       true,
       e.item_id
from estoque_importado e
join public.categorias c on c.slug = public.iro_categoria_do_item(e.item_id)
on conflict (leth_item_id) do nothing;

do $$
begin
  if exists (
    select 1
    from estoque_importado e
    left join public.leth_shop_stock s using (item_id)
    left join public.itens i on i.leth_item_id = e.item_id
    where i.id is null
       or (s.nome, s.quantidade, s.valor) is distinct from (e.nome, e.quantidade, e.valor)
  ) then
    raise exception 'A importação do estoque 001–093 ficou incompleta.';
  end if;
end $$;

commit;
