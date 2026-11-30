# Staff reorganizada + aba Combate — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Painel da staff orientado a pendências, tabelas filtráveis, painel lateral do jogador e aba Combate ao vivo protegida no banco.

**Architecture:** Migration 0011 cria `combates`, `combate_participantes`, `combate_eventos` + RPCs `security definer`; server actions em `src/app/admin/combate/actions.ts` checam staff e chamam as RPCs; a página `/admin/combate` (client) lê via Supabase browser com RLS e assina o Realtime. Sem Supabase, roda com estado local (mock) para prévia.

**Tech Stack:** Next.js 14 App Router, React 18, TypeScript, Supabase (supabase-js 2.49 com Realtime), Zod, CSS em `globals.css`.

**Spec:** `docs/superpowers/specs/2026-11-29-staff-combate-design.md`

## Global Constraints
- Paleta em variáveis: creme #fdeccb, papel #fff6e2, marrom #2b1a0e, madeira #7a4a24, laranja #e8561c, vermelho #c8281c; HP #d9342a, Chakra #1f6fd1, Escudo #d9a21b.
- Fonte de quadrinho (`NarutoText`) só em título de página, nome de seção e nome do Boss. Resto `--font-ui`, números `tabular-nums`.
- Espaço em múltiplos de 4px; uma sombra (`--adm-sombra`); borda grossa só no contêiner e nos cards de ficha.
- pt-BR, sentence case, sem caixa alta espaçada. Responsivo 360px; foco visível; `prefers-reduced-motion`.
- Sem bibliotecas novas. Nenhuma função existente removida.

## Review Focus
- Dois membros da staff clicam "Encerrar" ao mesmo tempo → paga uma vez só (trava `for update` + status).
- Dano maior que Escudo + HP → HP para em 0, nunca negativo; cura não passa do máximo.
- Desfazer depois que outra pessoa mudou o mesmo alvo → recusa com mensagem, não sobrescreve.
- Jogador chamando `combate_aplicar` ou lendo `combates` direto → erro de permissão / 0 linhas.
- Jogador clicando "Participar" duas vezes ou depois de inscrições fechadas → idempotente / erro claro.

---

### Task 1: Migration 0011 + testes SQL
**Files:** Create `supabase/migrations/20261129000011_combate.sql`, `supabase/tests/07_combate.sql`; Modify `supabase/tests/00_supabase_stub.sql` (foldername + publicação realtime), `supabase/README.md`.
**Produces:** RPCs `combate_abrir(p_missao bigint, p_boss_nome text, p_boss_imagem text, p_boss_hp_max int, p_recompensa int) → bigint`, `combate_fechar_inscricoes(p_combate bigint)`, `combate_participar(p_combate bigint) → boolean`, `combates_abertos_para_mim() → table(combate_id, missao_id, status, ja_inscrito)`, `combate_aplicar(p_combate bigint, p_alvos uuid[], p_boss boolean, p_recurso text, p_delta int) → uuid (lote)`, `combate_desfazer(p_combate bigint) → uuid`, `combate_encerrar(p_combate bigint, p_pagar uuid[]) → jsonb`.
- [ ] Escrever `07_combate.sql` cobrindo: jogador não lê combates; jogador não chama aplicar; participar 2x = 1 linha; escudo absorve antes do HP; HP não fica negativo; desfazer lote inteiro; desfazer em conflito; encerrar paga só marcados; encerrar 2x = erro; auditoria tem as ações.
- [ ] Rodar (PGlite) e ver falhar; implementar migration; rodar e passar.

### Task 2: Tipos + server actions + dados reais da fila
**Files:** Modify `src/types/index.ts`; Create `src/app/admin/combate/actions.ts`, `src/lib/combate.ts` (regras puras: aplicar dano, status); Modify `src/app/missoes/actions.ts` (fila real `carregarFilaMissoes`, `participarCombateAction`, `combatesAbertosAction`).
- [ ] `src/lib/combate.ts`: `aplicarRecurso(estado, recurso, delta)` e `statusVida(hp, hpMax)` iguais às regras SQL (usadas no mock e na UI).
- [ ] typecheck.

### Task 3: Componentes base de UI
**Files:** Create `src/components/admin/{Tabela.tsx,PainelLateral.tsx,Confirmar.tsx,Badge.tsx}`, `src/components/FichaCombate.tsx`, `src/components/BarraRecurso.tsx`; Modify `src/app/globals.css` (bloco `/* ===== STAFF v2 ===== */`).

### Task 4: Layout, Visão geral, Jogadores, Missões, Itens, Auditoria
**Files:** Modify `src/app/admin/AdminLayoutContent.tsx`, `src/components/AdminSubnav.tsx`, `src/app/admin/page.tsx`, `src/app/admin/jogadores/page.tsx`, `src/app/admin/missoes/page.tsx`, `src/app/admin/itens/page.tsx` (só busca/filtros por cima), `src/app/admin/auditoria/page.tsx`; `src/lib/supabase/bootstrap.ts` (auditoria com ator_id/alvo para filtros).

### Task 5: Aba Combate + Participar
**Files:** Create `src/app/admin/combate/page.tsx`; Modify `src/components/PergaminhoMissaoModal.tsx` / `src/app/missoes/page.tsx` (botão Participar).

### Task 6: Verificação
- [ ] `npm run typecheck`, `npm run lint`, `npm run build`; SQL 07 verde; navegador em 360px e 1440px (modo mock).
