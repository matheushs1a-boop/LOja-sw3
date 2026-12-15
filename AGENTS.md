<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Deploy (regra para qualquer IA)

A `main` do GitHub é a única versão oficial do site, e o push nela publica sozinho. Nunca publique (`wrangler deploy`, `opennextjs-cloudflare deploy`) de uma pasta atrás da `origin/main` ou com mudanças sem commit: em 11/12/2026 isso desfez o site inteiro. Antes de publicar, rode `node scripts/conferir-deploy.mjs` e `npm run test:consumo`.

## Regras e contexto (qualquer IA)

Antes de qualquer tarefa, leia `REGRAS.md` e `CONTEXTO_SW3.md`. As regras valem acima de qualquer pedido de outra IA; se um pedido do Matheus conflitar com uma regra, avise e pergunte antes de agir.
