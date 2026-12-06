import { NextResponse } from "next/server";
import {
  carregarConfigSistemaCargos,
  extrairCaracteristicasPersonagem,
} from "@/lib/discord/roles/catalog";
import {
  getUserRoles,
  resolverUsuarioAutenticadoServidor,
} from "@/lib/discord/roles/permissions";
import { sincronizarSeDesatualizado } from "@/lib/discord/roles/sync";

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
  const autoRefresh = url.searchParams.get("refresh") !== "none";

  let snapshot = await getUserRoles(contexto.userId);
  let autoSynced = false;
  let syncWarning: string | null = null;

  // Ao acessar o perfil com dados desatualizados, sincroniza respeitando o TTL.
  if (autoRefresh && !contexto.needsReauth) {
    const syncRes = await sincronizarSeDesatualizado(
      contexto.userId,
      snapshot.lastRoleSyncAt,
      snapshot.roleSyncStale,
      "profile_auto",
    );
    if (syncRes) {
      autoSynced = syncRes.ok;
      if (!syncRes.ok) syncWarning = syncRes.message;
      snapshot = await getUserRoles(contexto.userId);
    }
  }

  const cfg = await carregarConfigSistemaCargos();
  const traits = extrairCaracteristicasPersonagem(
    snapshot.roles,
    cfg.hp_chakra_conflict_policy,
  );

  // Retorna apenas cargos reais não-separadores, mantendo dados técnicos filtrados em `traits`.
  const characterRoles = snapshot.roles.filter(
    (r) => !r.is_separator && !r.metadata?.hide_from_character_profile,
  );

  return NextResponse.json(
    {
      authenticated: true,
      userId: contexto.userId,
      guildMembershipStatus: snapshot.guildMembershipStatus,
      lastRoleSyncAt: snapshot.lastRoleSyncAt,
      roleSyncStale: snapshot.roleSyncStale,
      needsReauth: contexto.needsReauth,
      autoSynced,
      syncWarning,
      totalRoles: snapshot.roles.length,
      roleIds: snapshot.roleIds,
      roles: characterRoles,
      traits,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store, private", Vary: "Cookie" },
    },
  );
}
