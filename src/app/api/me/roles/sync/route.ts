import { NextResponse } from "next/server";
import {
  resolverOrigemApp,
  validarOrigemRequisicao,
} from "@/lib/discord/config";
import {
  carregarConfigSistemaCargos,
  extrairCaracteristicasPersonagem,
} from "@/lib/discord/roles/catalog";
import {
  getUnlockedResources,
  resolverUsuarioAutenticadoServidor,
} from "@/lib/discord/roles/permissions";
import { syncDiscordRoles } from "@/lib/discord/roles/sync";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const origem = resolverOrigemApp(request);
  if (!validarOrigemRequisicao(request, origem)) {
    return NextResponse.json(
      { ok: false, erro: "Origem não autorizada." },
      { status: 403, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  const contexto = await resolverUsuarioAutenticadoServidor();
  if (!contexto) {
    return NextResponse.json(
      { ok: false, erro: "Faça login com o Discord para sincronizar seus cargos." },
      { status: 401, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  const resultado = await syncDiscordRoles(contexto.userId, { source: "manual" });
  const [{ snapshot, resources, adminPolicy }, cfg] = await Promise.all([
    getUnlockedResources(contexto.userId, { requireFreshSync: false }),
    carregarConfigSistemaCargos(),
  ]);

  const traits = extrairCaracteristicasPersonagem(
    snapshot.roles,
    cfg.hp_chakra_conflict_policy,
  );

  const statusHttp = resultado.ok
    ? 200
    : resultado.status === "rate_limited"
      ? 429
      : resultado.status === "token_expired"
        ? 401
        : 502;

  return NextResponse.json(
    {
      ok: resultado.ok,
      status: resultado.status,
      message: resultado.message,
      needsReauth: Boolean(resultado.needsReauth || contexto.needsReauth),
      retryAfterSec: resultado.retryAfterSec,
      addedRoleIds: resultado.addedRoleIds,
      removedRoleIds: resultado.removedRoleIds,
      unknownRoleIds: resultado.unknownRoleIds,
      guildMembershipStatus: snapshot.guildMembershipStatus,
      lastRoleSyncAt: snapshot.lastRoleSyncAt,
      roleSyncStale: snapshot.roleSyncStale,
      traits,
      resources: resources.filter((r) => r.resource_type !== "admin" || adminPolicy.isStaff),
    },
    {
      status: statusHttp,
      headers: { "Cache-Control": "no-store, private", Vary: "Cookie" },
    },
  );
}
