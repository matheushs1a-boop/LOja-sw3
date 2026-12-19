import { NextResponse } from "next/server";
import { z } from "zod";
import {
  resolverOrigemApp,
  validarOrigemRequisicao,
} from "@/lib/discord/config";
import {
  carregarCatalogoCargos,
  carregarConfigSistemaCargos,
  carregarRegrasDesbloqueio,
} from "@/lib/discord/roles/catalog";
import { invalidarCacheCargos } from "@/lib/discord/roles/catalog";
import { verificarPermissaoAdminServidor } from "@/lib/discord/roles/permissions";

const ROLE_UNLOCK_COLS =
  "id, discord_role_id, resource_type, resource_id, permission_type, requirement_group, requirement_mode, is_active, notes, created_by, created_at, updated_at";
import { supabaseBridgeDisponivel } from "@/lib/discord/supabase-bridge";
import { createServiceSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const criarMappingSchema = z
  .object({
    discord_role_id: z.string().trim().regex(/^\d{15,25}$/, "ID do cargo Discord inválido."),
    resource_type: z
      .string()
      .trim()
      .min(2)
      .max(40)
      .regex(/^[a-z0-9_-]+$/i, "Tipo de recurso inválido."),
    resource_id: z
      .string()
      .trim()
      .min(2)
      .max(120)
      .regex(/^[a-z0-9:._-]+$/i, "Identificador de recurso inválido."),
    permission_type: z
      .string()
      .trim()
      .min(2)
      .max(40)
      .regex(/^[a-z0-9_-]+$/i)
      .default("access"),
    requirement_group: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .regex(/^[a-z0-9_-]+$/i)
      .default("default"),
    requirement_mode: z.enum(["any", "all"]).default("any"),
    is_active: z.boolean().default(true),
    notes: z.string().trim().max(300).nullable().optional(),
  })
  .strict();

const configSchema = z
  .object({
    hp_chakra_conflict_policy: z.enum(["highest", "lowest", "latest", "manual"]).optional(),
    dojutsu_cascade_lower_stages: z.boolean().optional(),
    sync_ttl_seconds: z.number().int().min(30).max(86400).optional(),
  })
  .strict();

export async function GET() {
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

  const [mappings, systemConfig] = await Promise.all([
    carregarRegrasDesbloqueio(false),
    carregarConfigSistemaCargos(),
  ]);

  return NextResponse.json(
    { policy, systemConfig, mappings },
    { status: 200, headers: { "Cache-Control": "no-store, private" } },
  );
}

export async function POST(request: Request) {
  const origem = resolverOrigemApp(request);
  if (!validarOrigemRequisicao(request, origem)) {
    return NextResponse.json(
      { erro: "Origem não autorizada." },
      { status: 403, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  const { autorizado, contexto, policy } = await verificarPermissaoAdminServidor();
  if (!contexto) {
    return NextResponse.json(
      { erro: "Autenticação necessária." },
      { status: 401, headers: { "Cache-Control": "no-store, private" } },
    );
  }
  if (!autorizado || !policy.canManageRoleMappings) {
    return NextResponse.json(
      { erro: "Apenas ADM ou DONO podem criar associações de cargos." },
      { status: 403, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  if (!supabaseBridgeDisponivel()) {
    return NextResponse.json(
      { erro: "Configure SUPABASE_SERVICE_ROLE_KEY na Cloudflare Workers." },
      { status: 503, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { erro: "Corpo JSON inválido." },
      { status: 400, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  const parsed = criarMappingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { erro: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  const { roles } = await carregarCatalogoCargos();
  const cargo = roles.find((r) => r.discord_role_id === parsed.data.discord_role_id);
  if (!cargo) {
    return NextResponse.json(
      { erro: "Cargo não encontrado no catálogo oficial." },
      { status: 404, headers: { "Cache-Control": "no-store, private" } },
    );
  }
  if (cargo.is_separator) {
    return NextResponse.json(
      { erro: "Cargos separadores de categoria não podem receber permissões funcionais." },
      { status: 400, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  // Apenas DONO pode criar associações do tipo admin.
  if (parsed.data.resource_type.toLowerCase() === "admin" && !policy.canManageSystemConfig) {
    return NextResponse.json(
      { erro: "Apenas DONO pode configurar permissões administrativas." },
      { status: 403, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  const service = createServiceSupabase();
  const atorId = contexto.userId.startsWith("discord:") ? null : contexto.userId;

  const { data, error } = await service
    .from("role_unlocks")
    .insert({
      discord_role_id: parsed.data.discord_role_id,
      resource_type: parsed.data.resource_type.toLowerCase(),
      resource_id: parsed.data.resource_id.toLowerCase(),
      permission_type: parsed.data.permission_type.toLowerCase(),
      requirement_group: parsed.data.requirement_group.toLowerCase(),
      requirement_mode: parsed.data.requirement_mode,
      is_active: parsed.data.is_active,
      notes: parsed.data.notes ?? null,
      created_by: atorId,
    })
    .select(ROLE_UNLOCK_COLS)
    .single();

  if (error) {
    const status = error.code === "23505" ? 409 : 400;
    return NextResponse.json(
      {
        erro:
          error.code === "23505"
            ? "Essa associação de cargo e recurso já existe."
            : "Não foi possível salvar a associação (verifique se a migration 0021 foi aplicada).",
      },
      { status, headers: { "Cache-Control": "no-store, private", Vary: "Cookie" } },
    );
  }

  invalidarCacheCargos();
  await service.from("audit_log").insert({
    ator_id: atorId,
    acao: "role_mapping_create",
    alvo_tabela: "role_unlocks",
    alvo_id: String(data.id),
    dados_depois: data,
  });

  return NextResponse.json(
    { ok: true, mapping: data },
    { status: 201, headers: { "Cache-Control": "no-store, private", Vary: "Cookie" } },
  );
}

/** Atualiza política global de conflitos HP/Chakra e Dōjutsu (exclusivo DONO). */
export async function PATCH(request: Request) {
  const origem = resolverOrigemApp(request);
  if (!validarOrigemRequisicao(request, origem)) {
    return NextResponse.json(
      { erro: "Origem não autorizada." },
      { status: 403, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  const { autorizado, contexto, policy } = await verificarPermissaoAdminServidor();
  if (!contexto) {
    return NextResponse.json(
      { erro: "Autenticação necessária." },
      { status: 401, headers: { "Cache-Control": "no-store, private" } },
    );
  }
  if (!autorizado || !policy.canManageSystemConfig) {
    return NextResponse.json(
      { erro: "Apenas DONO pode alterar políticas globais do motor de cargos." },
      { status: 403, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  if (!supabaseBridgeDisponivel()) {
    return NextResponse.json(
      { erro: "Configure SUPABASE_SERVICE_ROLE_KEY na Cloudflare Workers." },
      { status: 503, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { erro: "Corpo JSON inválido." },
      { status: 400, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  const parsed = configSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { erro: "Configuração inválida." },
      { status: 400, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  const service = createServiceSupabase();
  // Guarda como estava, para a auditoria mostrar o antes.
  const { data: anterior } = await service
    .from("role_system_config")
    .select("hp_chakra_conflict_policy, dojutsu_cascade_lower_stages, sync_ttl_seconds, updated_at")
    .eq("id", true)
    .maybeSingle();
  const { data, error } = await service
    .from("role_system_config")
    .upsert({ id: true, ...parsed.data }, { onConflict: "id" })
    .select("hp_chakra_conflict_policy, dojutsu_cascade_lower_stages, sync_ttl_seconds, updated_at")
    .single();

  if (error) {
    return NextResponse.json(
      { erro: "Não foi possível salvar a política global." },
      { status: 400, headers: { "Cache-Control": "no-store, private", Vary: "Cookie" } },
    );
  }

  invalidarCacheCargos();
  const atorId = contexto.userId.startsWith("discord:") ? null : contexto.userId;
  await service.from("audit_log").insert({
    ator_id: atorId,
    acao: "role_system_config_update",
    alvo_tabela: "role_system_config",
    alvo_id: "true",
    dados_antes: anterior,
    dados_depois: data,
  });

  return NextResponse.json(
    { ok: true, systemConfig: data },
    { status: 200, headers: { "Cache-Control": "no-store, private", Vary: "Cookie" } },
  );
}
