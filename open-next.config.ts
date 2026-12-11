import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Sem cache incremental (ISR) persistente: o site lê tudo ao vivo do Supabase.
const config = defineCloudflareConfig();

// `npm run build` agora gera o pacote da Cloudflare (o painel pode usar esse comando).
// O Next em si é compilado pelo script `build:next`, chamado aqui pelo OpenNext.
config.buildCommand = "npm run build:next -- --webpack";

export default config;
