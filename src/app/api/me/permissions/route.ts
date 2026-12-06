import { NextResponse } from "next/server";
import {
  getAdminPolicy,
  getUserRoles,
  resolverUsuarioAutenticadoServidor,
} from "@/lib/discord/roles/permissions";

export const dynamic = "force-dynamic";

export async function GET() {
  const contexto = await resolverUsuarioAutenticadoServidor();
  if (!contexto) {
    return NextResponse.json(
      { authenticated: false, erro: "Autenticação necessária." },
      { status: 401, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  const snapshot = await getUserRoles(contexto.userId);
  const adminPolicy = getAdminPolicy(snapshot.roleIds, snapshot.dbCargo ?? contexto.dbCargo);

  return NextResponse.json(
    {
      authenticated: true,
      userId: contexto.userId,
      guildMembershipStatus: snapshot.guildMembershipStatus,
      lastRoleSyncAt: snapshot.lastRoleSyncAt,
      roleSyncStale: snapshot.roleSyncStale,
      needsReauth: contexto.needsReauth,
      roleIds: snapshot.roleIds,
      adminPolicy,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store, private", Vary: "Cookie" },
    },
  );
}
