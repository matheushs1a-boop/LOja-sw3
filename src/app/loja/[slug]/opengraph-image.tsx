import { ImageResponse } from "next/og";
import { createServerSupabase } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/bootstrap";
import { CORES_SEMANTICAS, formatarRyo, RARIDADE_KANJI, RARIDADE_LABEL } from "@/lib/format";
import type { Raridade } from "@/types";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const COR_RARIDADE: Record<Raridade, string> = {
  comum: CORES_SEMANTICAS.raridadeComum,
  raro: CORES_SEMANTICAS.raridadeRaro,
  epico: CORES_SEMANTICAS.raridadeEpico,
  lendario: CORES_SEMANTICAS.raridadeLendario,
};

export default async function OpenGraphImage({ params }: { params: Promise<{ slug: string }> }) {
  const slug = decodeURIComponent((await params).slug);
  let nome = "Item da Loja SW3";
  let raridade: Raridade = "comum";
  let preco = "Shinobi World 3";
  let categoria = "Catálogo";

  if (isSupabaseConfigured()) {
    try {
      const supabase = await createServerSupabase();
      const { data } = await supabase
        .from("itens")
        .select("nome, raridade, preco, desconto_pct, categorias ( nome )")
        .eq("slug", slug)
        .eq("ativo", true)
        .maybeSingle();

      if (data) {
        nome = String(data.nome);
        const r = String(data.raridade ?? "comum");
        if (r === "comum" || r === "raro" || r === "epico" || r === "lendario") raridade = r;
        const catRel = Array.isArray(data.categorias) ? data.categorias[0] : data.categorias;
        if (catRel?.nome) categoria = String(catRel.nome);
        const base = Number(data.preco ?? 0);
        const desc = Number(data.desconto_pct ?? 0);
        const final = desc > 0 ? Math.max(0, Math.round(base * (1 - desc / 100))) : base;
        if (final > 0) preco = `両 ${formatarRyo(final)} Ryō`;
      }
    } catch {
      // Mantém metadados padrão se o banco estiver indisponível
    }
  }

  const cor = COR_RARIDADE[raridade];

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 48,
          background: "#FEE8B1",
          color: "#2B1505",
          border: "16px solid #2B1505",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              background: "#F26954",
              color: "#2B1505",
              padding: "10px 22px",
              borderRadius: 14,
              border: "4px solid #2B1505",
              fontWeight: 900,
              fontSize: 28,
            }}
          >
            SW3 · NINJA TRINITY
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              background: cor,
              color: raridade === "lendario" ? "#2B1505" : "#FFFFFF",
              padding: "10px 22px",
              borderRadius: 14,
              border: "4px solid #2B1505",
              fontWeight: 900,
              fontSize: 26,
            }}
          >
            {RARIDADE_KANJI[raridade]} {RARIDADE_LABEL[raridade].toUpperCase()}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 14,
            background: "#FFF6DE",
            padding: 36,
            borderRadius: 20,
            border: "5px solid #2B1505",
          }}
        >
          <div style={{ fontSize: 26, fontWeight: 700, color: "#6E4A2C" }}>{categoria}</div>
          <div style={{ fontSize: 64, fontWeight: 900, lineHeight: 1.08 }}>{nome}</div>
          <div style={{ fontSize: 36, fontWeight: 800, color: "#F4641E" }}>{preco}</div>
        </div>

        <div style={{ fontSize: 22, fontWeight: 700, color: "#5B3218" }}>
          Loja do RPG Shinobi World 3 no Discord · Moeda fictícia
        </div>
      </div>
    ),
    { ...size },
  );
}
