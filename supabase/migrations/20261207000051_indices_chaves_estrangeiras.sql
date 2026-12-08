-- 0051 · Índices que faltavam em chaves estrangeiras e históricos (só ADITIVO).
--
-- Status: AGUARDANDO CONFIRMAÇÃO DO DONO. Não aplicar antes do "pode aplicar".
--
-- Por quê:
--   * Colunas com FK "on delete set null" sem índice obrigam o Postgres a varrer a
--     tabela inteira quando a linha referenciada é apagada (ex.: apagar uma entrega
--     de recompensa varre lootbox_jogador e cupom_resgates inteiros).
--   * O histórico de lootboxes abertas do jogador filtra por jogador_id e ordena
--     por recebida_em; hoje só existe o índice parcial das fechadas.
--
-- Nada é removido ou alterado. "if not exists" deixa o arquivo seguro para rodar
-- de novo. Em tabelas pequenas (o caso hoje) cada índice leva milissegundos.

create index if not exists lootbox_jogador_historico_idx
  on public.lootbox_jogador (jogador_id, recebida_em desc);

create index if not exists lootbox_jogador_entrega_idx
  on public.lootbox_jogador (entrega_id)
  where entrega_id is not null;

create index if not exists cupom_resgates_entrega_idx
  on public.cupom_resgates (entrega_id)
  where entrega_id is not null;

create index if not exists recompensas_entregas_autor_idx
  on public.recompensas_entregas (autor_id)
  where autor_id is not null;

create index if not exists lootbox_premios_item_idx
  on public.lootbox_premios (item_id)
  where item_id is not null;

create index if not exists spin_clas_jogador_cla_idx
  on public.spin_clas_jogador (cla_id)
  where cla_id is not null;

create index if not exists spin_clas_historico_cla_idx
  on public.spin_clas_historico (cla_id)
  where cla_id is not null;
