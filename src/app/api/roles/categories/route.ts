import { NextResponse } from "next/server";
import { carregarCatalogoCargos } from "@/lib/discord/roles/catalog";

export const dynamic = "force-dynamic";

export async function GET() {
  const { roles, fromDatabase } = await carregarCatalogoCargos();

  const porCategoria = new Map<
    string,
    { category: string; total: number; nonSeparators: number; separators: number }
  >();
  const porFuncional = new Map<string, number>();

  for (const r of roles) {
    const atual = porCategoria.get(r.category) ?? {
      category: r.category,
      total: 0,
      nonSeparators: 0,
      separators: 0,
    };
    atual.total += 1;
    if (r.is_separator) atual.separators += 1;
    else atual.nonSeparators += 1;
    porCategoria.set(r.category, atual);

    porFuncional.set(
      r.functional_category,
      (porFuncional.get(r.functional_category) ?? 0) + 1,
    );
  }

  return NextResponse.json(
    {
      totalRoles: roles.length,
      fromDatabase,
      categories: Array.from(porCategoria.values()),
      functionalCategories: Array.from(porFuncional.entries()).map(
        ([functional_category, count]) => ({ functional_category, count }),
      ),
    },
    {
      status: 200,
      headers: { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600" },
    },
  );
}
