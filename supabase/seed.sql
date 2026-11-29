-- =====================================================================
-- Loja SW3 — seed.sql (apenas ambiente local / desenvolvimento)
-- Nunca rodar em produção: produção começa vazia e é preenchida pela Staff.
-- =====================================================================

insert into public.categorias (nome, slug, kanji, icone, ordem) values
  ('Armas',        'armas',        '武', 'kunai',   1),
  ('Pergaminhos',  'pergaminhos',  '巻', 'scroll',  2),
  ('Jutsus',       'jutsus',       '術', 'shuriken',3),
  ('Equipamentos', 'equipamentos', '具', 'vest',    4),
  ('Consumíveis',  'consumiveis',  '薬', 'flask',   5)
on conflict (slug) do nothing;

insert into public.eventos (nome, descricao, inicio, fim, desconto_pct)
select v.nome, v.descricao, v.inicio, v.fim, v.desconto_pct
from (values
  ('Festival da Lua Rubra', 'Até 30% de desconto em itens lendários. Um item único por ninja.', now(), now() + interval '3 days', 0),
  ('Semana do Genin', '10% de desconto em itens comuns para quem entrou no servidor este mês.', now() + interval '5 days', now() + interval '12 days', 10)
) as v(nome, descricao, inicio, fim, desconto_pct)
where not exists (select 1 from public.eventos e where e.nome = v.nome);

insert into public.itens (nome, slug, descricao, categoria_id, raridade, preco, desconto_pct, estoque, limite_por_jogador, evento_id, icone)
select v.nome, v.slug, v.descricao, c.id, v.raridade::public.raridade, v.preco, v.dsc, v.estoque, v.limite,
       case when v.evento then (select id from public.eventos where nome = 'Festival da Lua Rubra' limit 1) end, v.icone
from (values
  ('Kunai de aço negro',      'kunai-aco-negro',        'Lâmina leve e equilibrada. A arma padrão de todo genin.',            'armas',        'comum',    350,   0, 42,   null::int, false, 'kunai'),
  ('Shuriken gêmea',          'shuriken-gemea',         'Par de shurikens que volta para quem lançou.',                       'armas',        'raro',     1200,  0, 15,   null,      false, 'shuriken'),
  ('Pergaminho de selamento', 'pergaminho-selamento',   'Sela um objeto ou uma invocação por uma cena.',                      'pergaminhos',  'raro',     1800,  0, 8,    null,      false, 'scroll'),
  ('Dragão de brasa',         'dragao-de-brasa',        'Jutsu de fogo de alto custo de chakra. Exige rank Chūnin.',          'jutsus',       'epico',    4800, 20, 3,    null,      false, 'flame'),
  ('Máscara do corvo',        'mascara-do-corvo',       'Esconde sua identidade e dá +1 em furtividade.',                     'equipamentos', 'epico',    3600,  0, 5,    null,      false, 'mask'),
  ('Elixir de chakra',        'elixir-de-chakra',       'Recupera parte do chakra durante um combate.',                       'consumiveis',  'comum',    250,   0, 99,   null,      false, 'flask'),
  ('Lâmina da lua rubra',     'lamina-da-lua-rubra',    'Item único do festival. Existe apenas uma no servidor.',             'armas',        'lendario', 15000,30, 1,    1,         true,  'sword'),
  ('Pergaminho de invocação', 'pergaminho-de-invocacao','Pacto com uma criatura à sua escolha. A staff aprova a criatura.',   'pergaminhos',  'lendario', 9000,  0, 2,    1,         false, 'spiral'),
  ('Colete tático',           'colete-tatico',          'Proteção básica com bolsos para ferramentas.',                       'equipamentos', 'comum',    600,   0, 3,    null,      false, 'vest'),
  ('Pílula do soldado',       'pilula-do-soldado',      'Restaura o vigor por três turnos.',                                  'consumiveis',  'raro',     900,   0, 0,    null,      false, 'pill')
) as v(nome, slug, descricao, cat, raridade, preco, dsc, estoque, limite, evento, icone)
join public.categorias c on c.slug = v.cat
on conflict (slug) do nothing;

insert into public.cupons (codigo, desconto_pct, fim, usos_max, usos_por_jogador) values
  ('LUARUBRA', 10, now() + interval '3 days', 200, 1),
  ('NOVATO',    5, null,                      null, 1)
on conflict (codigo) do nothing;
