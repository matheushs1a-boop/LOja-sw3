"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente do Supabase no navegador (Realtime). Devolve `null` quando as variáveis
 * NEXT_PUBLIC_SUPABASE_* não foram embutidas no build: a tela mostra o aviso de
 * "sem conexão com o banco" em vez de quebrar a página inteira.
 */
export function createBrowserSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createBrowserClient(url, key);
}
