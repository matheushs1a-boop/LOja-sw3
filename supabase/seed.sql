-- =====================================================================
-- Loja SW3 — seed.sql
-- Só o mínimo para o site funcionar. NENHUM jogador, item, compra,
-- evento, cupom, missão ou anúncio: produção começa vazia e é
-- preenchida pela staff e pelo bot Iro.
--
-- Raridades: são o tipo enum public.raridade (comum, raro, epico, lendario),
-- criado na migration 0001; não precisam de seed.
-- Categorias: as mesmas do bot Iro, já criadas pela migration 0012.
-- Este arquivo só as garante de novo (idempotente) caso alguém apague.
-- =====================================================================

insert into public.categorias (nome, slug, kanji, icone, ordem) values
  ('Genética',     'genetica',     '血', 'spiral',   1),
  ('Espada',       'espada',       '剣', 'sword',    2),
  ('Estilo de Luta', 'estilo-de-luta', '拳', 'vest',   3),
  ('Armas Ninjas', 'armas-ninjas', '武', 'kunai',    4),
  ('Elementais',   'elementais',   '術', 'flame',    5),
  ('Arte Sábia',   'arte-sabia',   '仙', 'scroll',   6),
  ('Bijuus',       'bijuus',       '尾', 'spiral',   7),
  ('Upgrades',     'upgrades',     '昇', 'pill',     8)
on conflict (slug) do nothing;
