"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/bootstrap";
import type { Resultado } from "@/lib/supabase/erros";

const schemaTema = z
  .object({
    modo: z.enum(["escuro", "claro", "sistema"]),
    cor: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/),
  })
  .strict();

/**
 * Persiste tema_modo e tema_cor no cookie `sw3-tema` (padrão { modo: 'claro', cor: '#F4641E' })
 * e, quando logado no Supabase, em public.profiles (migration 0007_tema_trinity_padrao.sql).
 */
export async function salvarTema(
  entrada: unknown,
): Promise<Resultado<{ modo: "escuro" | "claro" | "sistema"; cor: string }>> {
  const parsed = schemaTema.safeParse(entrada);
  if (!parsed.success) {
    return {
      ok: false,
      campo: "cor",
      mensagem: "Use o formato #RRGGBB, ex.: #F4641E.",
    };
  }

  const modo = parsed.data.modo;
  const cor = parsed.data.cor.toUpperCase();

  (await cookies()).set("sw3-tema", encodeURIComponent(JSON.stringify({ modo, cor })), {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    httpOnly: false,
  });

  if (isSupabaseConfigured()) {
    try {
      const supabase = await createServerSupabase();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { data, error } = await supabase
          .from("profiles")
          .update({ tema_modo: modo, tema_cor: cor })
          .eq("id", user.id)
          .select("id");

        if (error || !data || data.length === 0) {
          return { ok: false, mensagem: "Não foi possível salvar o tema." };
        }
      }
    } catch {
      return { ok: false, mensagem: "Não foi possível salvar o tema." };
    }
  }

  return { ok: true, data: { modo, cor } };
}
