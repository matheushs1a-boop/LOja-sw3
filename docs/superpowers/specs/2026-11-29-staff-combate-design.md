# Área da staff reorganizada + aba Combate — design

Data: 2026-11-29 · Alvo: app Next.js (`src/app/admin/*`) + Supabase. O protótipo `loja-sw3.html` não muda.

## Intenção
A staff precisa abrir o painel e saber em segundos o que exige ação, e conduzir lutas de missão ao vivo
(Boss + participantes com HP/Chakra/Escudo) sem planilha paralela, com tudo auditado e protegido no banco.

## Objetivos
1. Visão geral = "o que precisa da minha atenção agora": pendências acionáveis (notas pendentes, entregas de missão
   aguardando, itens esgotados) com o botão que resolve, depois os números do dia; cada número abre a aba dele.
2. Tabelas com busca, filtros, ordenação e estado vazio com ação, em Jogadores, Missões, Itens e Auditoria.
3. Jogadores: painel lateral (perfil, saldo, inventário, notas, histórico) com ações rápidas; todo ajuste de saldo
   confirma "antes → depois" com motivo obrigatório.
4. Aba Combate (só staff): seletor de combate ativo, Boss em destaque, grade de fichas compactas, dano/cura em lote,
   valor exato e ±1/±5, log lateral, desfazer, Inconsciente esmaecido, encerrar com resumo e pagamento.
5. Fila de missões da staff ligada aos dados reais (hoje é mock mesmo com Supabase).

## Não-objetivos
- Não mexer no fluxo individual de missão (iniciar/entregar/desistir/avaliar/recarga).
- Não portar as "Missões do Mural" do protótipo para o banco.
- Nenhuma biblioteca nova.

## Anti-objetivos (falha mesmo que funcione)
- Jogador conseguir ler ou alterar qualquer dado de combate por fora da UI.
- Pagamento em dobro (dois cliques, dois membros da staff ao mesmo tempo).
- Remover função existente (notas, itens, missões, auditoria, saldo).

## Abordagens consideradas
- **A. Combate em tabelas próprias ligado a `missoes` (escolhida pelo dono).** Isola a luta do fluxo individual;
  recompensa sai ao encerrar.
- B. Participar = iniciar a missão individual. Descartada: pagaria em dobro com `avaliar_missao` e a recarga
  bloquearia novas lutas.
- C. Levar as Missões do Mural ao banco e pendurar o combate nelas. Descartada pelo dono: escopo bem maior.

## Banco (migration `20261129000011_combate.sql`)
- `ninja_fichas` + `hp_max` (padrão 100, 1–99999), `chakra_max` (100, 0–99999), `escudo_max` (0, 0–99999);
  `grant update` dessas colunas — a política existente já restringe update à staff.
- `combates`: `missao_id → missoes`, `status` (`inscricoes` | `em_andamento` | `encerrado`), `boss_nome`,
  `boss_imagem_url`, `boss_hp_max`, `boss_hp`, `recompensa_ryo` (por participante), `aberto_por/em`,
  `encerrado_por/em`, `resumo jsonb`. Índice único: um combate não encerrado por missão.
- `combate_participantes`: PK `(combate_id, jogador_id)` (entra uma vez), `hp/hp_max`, `chakra/chakra_max`,
  `escudo/escudo_max` copiados cheios da ficha na entrada, `inscrito_em`, `recompensa_paga`.
  Inconsciente = `hp = 0` (derivado; nunca sai da lista).
- `combate_eventos` (log): `autor_id`, `alvo_jogador` (null = Boss), `acao`, `lote` uuid, `antes`/`depois` jsonb,
  `desfeito_em`. Um lote agrupa o dano em lote; desfazer reverte o lote inteiro.
- Transação de Ryō do pagamento usa tipo novo `combate` no enum `transacao_tipo`.

## Acesso (RLS + RPC)
- SELECT nas três tabelas: só `is_staff()`. Sem INSERT/UPDATE/DELETE para `authenticated`/`anon`.
- RPCs `security definer` com `is_staff()` checado dentro: `combate_abrir`, `combate_fechar_inscricoes`,
  `combate_aplicar(combate, alvos uuid[], incluir_boss, recurso, delta)`, `combate_desfazer(combate)`,
  `combate_encerrar(combate, pagar uuid[])`.
- Jogador: `combates_abertos_para_mim()` (só `combate_id, missao_id, ja_inscrito`) e `combate_participar(combate)`
  (só com status `inscricoes`).
- Toda RPC grava `audit_log`.
- Rota `/admin/combate` sob o layout que já valida cargo no servidor; server actions chamam `getStaffContext`.
- Realtime: as três tabelas entram em `supabase_realtime`; postgres_changes respeita a RLS (só staff recebe).

## Regras de combate
- Dano em HP consome Escudo primeiro, o resto vai ao HP; todos os valores ficam entre 0 e o máximo.
- Recursos aplicáveis: HP (dano/cura), Chakra (±), Escudo (±). Boss só tem HP.
- Status automático: > 50% "Pronto", 26–50% "Ferido", 1–25% "Crítico", 0 "Inconsciente".
- Desfazer: último lote não desfeito do combate; recusa se algum alvo mudou depois (conflito).
- Encerrar: resumo (participantes, quem caiu, HP final do Boss); todos marcados para receber (inclusive
  inconscientes), staff desmarca quem quiser; confirmação; idempotente via trava de linha + status.

## Decisões do builder (marcadas como chamadas do Claude)
- Pagamento do combate não conta no teto diário de ajuste (igual à recompensa de missão).
- Admin não paga a si mesmo ao encerrar; só o dono pode.
- Imagem do Boss por URL (sem upload novo) nesta versão.
- Visual: fonte de quadrinho só em títulos de página/seção e nome do Boss; resto Zen Kaku Gothic (já carregada)
  com `tabular-nums`; escala de espaço 4px; uma sombra; bordas grossas só no contêiner e nas fichas.
- Ficha de combate: componente novo `FichaCombate` (o `sw3-ficha.html` não foi encontrado); se o arquivo chegar,
  ajusta-se só o visual.

## Verificação
Roteiro do pedido: jogador não vê aba e rota/RPC bloqueadas; staff abre combate com 3 participantes, dano em lote,
desfazer, derruba um, encerra e paga; tudo na auditoria; 360px e 1440px. Testes SQL novos em
`supabase/tests/07_combate.sql` no mesmo padrão dos existentes; `npm run typecheck` e `npm run build`.
