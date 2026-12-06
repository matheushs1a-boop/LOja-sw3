import { NextResponse } from "next/server";
import {
  canAccessResource,
  getUnlockedResources,
  resolverUsuarioAutenticadoServidor,
} from "@/lib/discord/roles/permissions";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const contexto = await resolverUsuarioAutenticadoServidor();
  if (!contexto) {
    return NextResponse.json(
      { authenticated: false, erro: "Autenticação necessária." },
      { status: 401, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  const url = new URL(request.url);
  const resourceId = url.searchParams.get("resource_id")?.trim();
  const resourceType = url.searchParams.get("resource_type")?.trim();

  if (resourceId) {
    const check = await canAccessResource(contexto.userId, resourceId, {
      requireFreshSync: true,
    });
    return NextResponse.json(
      {
        authenticated: true,
        allowed: check.allowed,
        reason: check.reason,
        syncStale: check.syncStale,
        resource: check.resource,
      },
      {
        status: check.allowed ? 200 : 403,
        headers: { "Cache-Control": "no-store, private", Vary: "Cookie" },
      },
    );
  }

  const { snapshot, resources, adminPolicy } = await getUnlockedResources(contexto.userId, {
    requireFreshSync: false,
  });

  // Oculta recursos internos de administração para jogadores comuns.
  const visiveis = resources.filter((r) => {
    if (r.resource_type === "admin" && !adminPolicy.isStaff) return false;
    if (resourceType && r.resource_type !== resourceType) return false;
    return true;
  });

  return NextResponse.json(
    {
      authenticated: true,
      guildMembershipStatus: snapshot.guildMembershipStatus,
      lastRoleSyncAt: snapshot.lastRoleSyncAt,
      roleSyncStale: snapshot.roleSyncStale,
      needsReauth: contexto.needsReauth,
      unlockedCount: visiveis.filter((r) => r.unlocked).length,
      totalCount: visiveis.length,
      resources: visiveis,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store, private", Vary: "Cookie" },
    },
  );
}
