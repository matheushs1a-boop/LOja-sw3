-- Desfaz a 0064: devolve o SELECT da tabela inteira (reabre a falha S1; usar só em emergência).

begin;

revoke select (id, jogador_id, missao_id, status, relato, motivo, iniciada_em, entregue_em,
               avaliada_em, avaliada_por, disponivel_em, tentativas_codigo)
  on public.missoes_jogador from authenticated;
grant select on public.missoes_jogador to authenticated;

commit;
