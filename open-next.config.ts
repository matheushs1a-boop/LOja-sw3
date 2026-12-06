import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Sem cache incremental (ISR) persistente: o site lê tudo ao vivo do Supabase.
export default defineCloudflareConfig();
