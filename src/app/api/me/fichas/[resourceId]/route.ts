import { NextResponse } from "next/server";
import {
  canAccessResource,
  resolverUsuarioAutenticadoServidor,
} from "@/lib/discord/roles/permissions";
import { sincronizarSeDesatualizado } from "@/lib/discord/roles/sync";
import { getUserRoles } from "@/lib/discord/roles/permissions";

export const dynamic = "force-dynamic";

/**
 * Endpoint protegido de exemplo real para acesso a fichas exclusivas por cargo.
 * Valida a permissão definitivamente no backend antes de liberar o recurso.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ resourceId: string }> },
) {
  const contexto = await resolverUsuarioAutenticadoServidor();
  if (!contexto) {
    return NextResponse.json(
      { allowed: false, erro: "Autenticação necessária para acessar fichas protegidas." },
      { status: 401, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  const { resourceId: rawId } = await context.params;
  const resourceId = decodeURIComponent(rawId ?? "").trim();
  if (!resourceId || resourceId.length > 120) {
    return NextResponse.json(
      { allowed: false, erro: "Identificador de recurso inválido." },
      { status: 400, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  // Antes de operação protegida, tenta validar cargos atualizados se o TTL expirou.
  const snap = await getUserRoles(contexto.userId);
  if (!contexto.needsReauth) {
    await sincronizarSeDesatualizado(
      contexto.userId,
      snap.lastRoleSyncAt,
      snap.roleSyncStale,
      "protected_action",
    );
  }

  const check = await canAccessResource(contexto.userId, resourceId, {
    requireFreshSync: true,
  });

  if (!check.allowed) {
    return NextResponse.json(
      {
        allowed: false,
        syncStale: check.syncStale,
        reason: check.reason,
        resource: check.resource,
      },
      { status: 403, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  return NextResponse.json(
    {
      allowed: true,
      syncStale: check.syncStale,
      resource: check.resource,
    },
    { status: 200, headers: { "Cache-Control": "no-store, private" } },
  );
}
