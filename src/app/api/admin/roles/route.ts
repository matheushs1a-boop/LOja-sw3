import { NextResponse } from "next/server";
import {
  carregarCatalogoCargos,
  carregarConfigSistemaCargos,
  carregarRegrasDesbloqueio,
} from "@/lib/discord/roles/catalog";
import { verificarPermissaoAdminServidor } from "@/lib/discord/roles/permissions";
import { supabaseBridgeDisponivel } from "@/lib/discord/supabase-bridge";
import { createServiceSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { autorizado, contexto, policy } = await verificarPermissaoAdminServidor();
  if (!contexto) {
    return NextResponse.json(
      { erro: "Autenticação necessária." },
      { status: 401, headers: { "Cache-Control": "no-store, private" } },
    );
  }
  if (!autorizado || !policy.canViewRolesAdmin) {
    return NextResponse.json(
      { erro: "Acesso administrativo negado." },
      { status: 403, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  const url = new URL(request.url);
  const q = url.searchParams.get("q")?.trim().toLowerCase() ?? "";
  const category = url.searchParams.get("category")?.trim().toLowerCase() ?? "";
  const filter = url.searchParams.get("filter")?.trim().toLowerCase() ?? "all";
  const includePlayers = url.searchParams.get("include_players") !== "false";
  const includeHistory = url.searchParams.get("include_history") !== "false";

  const [{ roles, fromDatabase }, unlocks, systemConfig] = await Promise.all([
    carregarCatalogoCargos(),
    carregarRegrasDesbloqueio(false),
    carregarConfigSistemaCargos(),
  ]);

  const unlocksPorCargo = new Map<string, number>();
  for (const u of unlocks) {
    unlocksPorCargo.set(u.discord_role_id, (unlocksPorCargo.get(u.discord_role_id) ?? 0) + 1);
  }

  const rolesComInfo = roles
    .map((r) => ({
      ...r,
      unlockCount: unlocksPorCargo.get(r.discord_role_id) ?? 0,
      mapped: (unlocksPorCargo.get(r.discord_role_id) ?? 0) > 0,
    }))
    .filter((r) => {
      if (category && r.category.toLowerCase() !== category) return false;
      if (filter === "unmapped" && (r.mapped || r.is_separator)) return false;
      if (filter === "mapped" && !r.mapped) return false;
      if (filter === "separators" && !r.is_separator) return false;
      if (filter === "ambiguous" && !r.metadata?.ambiguous) return false;
      if (q) {
        const alvo = `${r.name} ${r.display_name} ${r.discord_role_id} ${r.category} ${r.functional_category}`.toLowerCase();
        if (!alvo.includes(q)) return false;
      }
      return true;
    });

  let players: Array<{
    id: string;
    nome: string;
    discordId: string | null;
    discordUsername: string | null;
    guildMembershipStatus: string;
    lastRoleSyncAt: string | null;
    roleSyncStale: boolean;
    roleIds: string[];
  }> = [];
  let syncHistory: Array<{
    id: number;
    userId: string;
    playerName: string;
    addedRoleIds: string[];
    removedRoleIds: string[];
    unknownRoleIds: string[];
    source: string;
    status: string;
    guildMembershipStatus: string;
    detail: string | null;
    syncedAt: string;
  }> = [];

  if (supabaseBridgeDisponivel()) {
    try {
      const service = createServiceSupabase();
      const [perfisRes, userRolesRes, histRes] = await Promise.all([
        includePlayers || includeHistory
          ? service
              .from("profiles")
              .select(
                "id, nome_ninja, discord_id, discord_username, guild_membership_status, last_role_sync_at, role_sync_stale",
              )
              .order("nome_ninja", { ascending: true })
          : Promise.resolve({ data: [] }),
        includePlayers
          ? service.from("user_roles").select("user_id, discord_role_id")
          : Promise.resolve({ data: [] }),
        includeHistory
          ? service
              .from("role_sync_history")
              .select(
                "id, user_id, added_role_ids, removed_role_ids, unknown_role_ids, source, status, guild_membership_status, detail, synced_at",
              )
              .order("synced_at", { ascending: false })
              .limit(60)
          : Promise.resolve({ data: [] }),
      ]);

      const nomesPorId = new Map<string, string>();
      const cargosPorJogador = new Map<string, string[]>();
      for (const ur of userRolesRes.data ?? []) {
        const uid = String(ur.user_id);
        const lista = cargosPorJogador.get(uid) ?? [];
        lista.push(String(ur.discord_role_id));
        cargosPorJogador.set(uid, lista);
      }

      for (const pf of perfisRes.data ?? []) {
        nomesPorId.set(String(pf.id), String(pf.nome_ninja ?? "Ninja"));
      }

      if (includePlayers) {
        players = (perfisRes.data ?? []).map((pf) => ({
          id: String(pf.id),
          nome: String(pf.nome_ninja ?? "Ninja"),
          discordId: pf.discord_id ? String(pf.discord_id) : null,
          discordUsername: pf.discord_username ? String(pf.discord_username) : null,
          guildMembershipStatus: String(pf.guild_membership_status ?? "unknown"),
          lastRoleSyncAt: pf.last_role_sync_at ? String(pf.last_role_sync_at) : null,
          roleSyncStale: Boolean(pf.role_sync_stale),
          roleIds: cargosPorJogador.get(String(pf.id)) ?? [],
        }));
      }

      if (includeHistory) {
        syncHistory = (histRes.data ?? []).map((h) => ({
          id: Number(h.id),
          userId: String(h.user_id),
          playerName: nomesPorId.get(String(h.user_id)) ?? "Jogador",
          addedRoleIds: Array.isArray(h.added_role_ids) ? h.added_role_ids.map(String) : [],
          removedRoleIds: Array.isArray(h.removed_role_ids) ? h.removed_role_ids.map(String) : [],
          unknownRoleIds: Array.isArray(h.unknown_role_ids) ? h.unknown_role_ids.map(String) : [],
          source: String(h.source),
          status: String(h.status),
          guildMembershipStatus: String(h.guild_membership_status ?? "unknown"),
          detail: h.detail ? String(h.detail) : null,
          syncedAt: String(h.synced_at),
        }));
      }
    } catch {
      // Tabelas da migration 0021 podem ainda estar pendentes de aplicação.
    }
  }

  return NextResponse.json(
    {
      policy,
      fromDatabase,
      systemConfig,
      stats: {
        totalRoles: roles.length,
        separators: roles.filter((r) => r.is_separator).length,
        mappedRoles: roles.filter((r) => !r.is_separator && (unlocksPorCargo.get(r.discord_role_id) ?? 0) > 0).length,
        unmappedRoles: roles.filter((r) => !r.is_separator && (unlocksPorCargo.get(r.discord_role_id) ?? 0) === 0).length,
        ambiguousRoles: roles.filter((r) => Boolean(r.metadata?.ambiguous)).length,
        totalMappings: unlocks.length,
      },
      roles: rolesComInfo,
      players,
      syncHistory,
    },
    { status: 200, headers: { "Cache-Control": "no-store, private" } },
  );
}
