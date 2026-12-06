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
    nivel: z.enum(["sutil", "harmonica", "imersiva"]).optional(),
    kana: z.boolean().optional(),
  })
  .strict();

/**
 * Persiste tema_modo e tema_cor no cookie `sw3-tema` (preservando nivel e kana)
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
  const store = await cookies();

  // Preserva nivel e kana do cookie anterior quando não forem enviados explicitamente.
  let nivelPrev: "sutil" | "harmonica" | "imersiva" = "harmonica";
  let kanaPrev = true;
  try {
    const raw = store.get("sw3-tema")?.value;
    if (raw) {
      const prev = JSON.parse(decodeURIComponent(raw)) as {
        nivel?: string;
        kana?: boolean;
      };
      if (prev.nivel === "sutil" || prev.nivel === "imersiva" || prev.nivel === "harmonica") {
        nivelPrev = prev.nivel;
      }
      if (prev.kana === false) kanaPrev = false;
    }
  } catch {
    // ignora cookie malformado
  }

  const payloadCookie = {
    modo,
    cor,
    nivel: parsed.data.nivel ?? nivelPrev,
    kana: parsed.data.kana ?? kanaPrev,
  };

  store.set("sw3-tema", encodeURIComponent(JSON.stringify(payloadCookie)), {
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
