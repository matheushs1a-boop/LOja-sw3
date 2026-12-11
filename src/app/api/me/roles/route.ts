import { NextResponse } from "next/server";
import { carregarCartaoPlayer } from "@/lib/discord/roles/cartao";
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

  const leituraInicial = autoRefresh ? await getUserRoles(contexto.userId) : null;
  let snapshotReutilizavel = leituraInicial ?? undefined;
  let autoSynced = false;
  let syncWarning: string | null = null;

  // Ao acessar o perfil com dados desatualizados, sincroniza respeitando o TTL.
  if (leituraInicial && !contexto.needsReauth) {
    const syncRes = await sincronizarSeDesatualizado(
      contexto.userId,
      leituraInicial.lastRoleSyncAt,
      leituraInicial.roleSyncStale,
      "profile_auto",
    );
    if (syncRes) {
      snapshotReutilizavel = undefined;
      autoSynced = syncRes.ok;
      if (!syncRes.ok) syncWarning = syncRes.message;
    }
  }

  const { cartao, snapshot, traits, resources, adminPolicy } = await carregarCartaoPlayer(contexto.userId, snapshotReutilizavel);

  const headers = { "Cache-Control": "no-store, private", Vary: "Cookie" };
  if (url.searchParams.get("visao") === "cartao") {
    return NextResponse.json({ cartao, needsReauth: contexto.needsReauth }, { headers });
  }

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
      cartao,
      resources: resources.filter((r) => r.resource_type !== "admin" || adminPolicy.isStaff),
    },
    {
      status: 200,
      headers,
    },
  );
}
