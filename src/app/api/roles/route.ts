import { NextResponse } from "next/server";
import { carregarCatalogoCargos } from "@/lib/discord/roles/catalog";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = url.searchParams.get("q")?.trim().toLowerCase() ?? "";
  const category = url.searchParams.get("category")?.trim().toLowerCase() ?? "";
  const functional = url.searchParams.get("functional_category")?.trim().toLowerCase() ?? "";
  const includeSeparators = url.searchParams.get("include_separators") === "true";

  const { roles, fromDatabase } = await carregarCatalogoCargos();

  const filtrados = roles.filter((r) => {
    if (!includeSeparators && r.is_separator) return false;
    if (category && r.category.toLowerCase() !== category) return false;
    if (functional && r.functional_category.toLowerCase() !== functional) return false;
    if (q) {
      const alvo = `${r.name} ${r.display_name} ${r.discord_role_id} ${r.category}`.toLowerCase();
      if (!alvo.includes(q)) return false;
    }
    return true;
  });

  return NextResponse.json(
    {
      total: filtrados.length,
      catalogTotal: roles.length,
      fromDatabase,
      roles: filtrados,
    },
    {
      status: 200,
      headers: { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600" },
    },
  );
}
