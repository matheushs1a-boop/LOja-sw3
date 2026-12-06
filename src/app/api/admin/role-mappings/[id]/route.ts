import { NextResponse } from "next/server";
import { z } from "zod";
import {
  resolverOrigemApp,
  validarOrigemRequisicao,
} from "@/lib/discord/config";
import { invalidarCacheCargos } from "@/lib/discord/roles/catalog";
import { verificarPermissaoAdminServidor } from "@/lib/discord/roles/permissions";

const ROLE_UNLOCK_COLS =
  "id, discord_role_id, resource_type, resource_id, permission_type, requirement_group, requirement_mode, is_active, notes, created_by, created_at, updated_at";
import { supabaseBridgeDisponivel } from "@/lib/discord/supabase-bridge";
import { createServiceSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const patchMappingSchema = z
  .object({
    permission_type: z
      .string()
      .trim()
      .min(2)
      .max(40)
      .regex(/^[a-z0-9_-]+$/i)
      .optional(),
    requirement_group: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .regex(/^[a-z0-9_-]+$/i)
      .optional(),
    requirement_mode: z.enum(["any", "all"]).optional(),
    is_active: z.boolean().optional(),
    notes: z.string().trim().max(300).nullable().optional(),
  })
  .strict();

function parseMappingId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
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
      { erro: "Apenas ADM ou DONO podem alterar associações de cargos." },
      { status: 403, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  if (!supabaseBridgeDisponivel()) {
    return NextResponse.json(
      { erro: "Configure SUPABASE_SERVICE_ROLE_KEY na Cloudflare Workers." },
      { status: 503, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  const { id: rawId } = await context.params;
  const id = parseMappingId(rawId);
  if (!id) {
    return NextResponse.json(
      { erro: "ID de associação inválido." },
      { status: 400, headers: { "Cache-Control": "no-store, private" } },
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

  const parsed = patchMappingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { erro: "Dados de atualização inválidos." },
      { status: 400, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  const service = createServiceSupabase();
  const { data: antes } = await service
    .from("role_unlocks")
    .select(ROLE_UNLOCK_COLS)
    .eq("id", id)
    .maybeSingle();

  if (!antes) {
    return NextResponse.json(
      { erro: "Associação não encontrada." },
      { status: 404, headers: { "Cache-Control": "no-store, private", Vary: "Cookie" } },
    );
  }

  if (antes.resource_type === "admin" && !policy.canManageSystemConfig) {
    return NextResponse.json(
      { erro: "Apenas DONO pode modificar associações administrativas." },
      { status: 403, headers: { "Cache-Control": "no-store, private", Vary: "Cookie" } },
    );
  }

  const { data: depois, error } = await service
    .from("role_unlocks")
    .update(parsed.data)
    .eq("id", id)
    .select(ROLE_UNLOCK_COLS)
    .single();

  if (error) {
    return NextResponse.json(
      { erro: "Não foi possível atualizar a associação." },
      { status: 400, headers: { "Cache-Control": "no-store, private", Vary: "Cookie" } },
    );
  }

  invalidarCacheCargos();
  const atorId = contexto.userId.startsWith("discord:") ? null : contexto.userId;
  await service.from("audit_log").insert({
    ator_id: atorId,
    acao: "role_mapping_update",
    alvo_tabela: "role_unlocks",
    alvo_id: String(id),
    dados_antes: antes,
    dados_depois: depois,
  });

  return NextResponse.json(
    { ok: true, mapping: depois },
    { status: 200, headers: { "Cache-Control": "no-store, private", Vary: "Cookie" } },
  );
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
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
      { erro: "Apenas ADM ou DONO podem remover associações de cargos." },
      { status: 403, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  if (!supabaseBridgeDisponivel()) {
    return NextResponse.json(
      { erro: "Configure SUPABASE_SERVICE_ROLE_KEY na Cloudflare Workers." },
      { status: 503, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  const { id: rawId } = await context.params;
  const id = parseMappingId(rawId);
  if (!id) {
    return NextResponse.json(
      { erro: "ID de associação inválido." },
      { status: 400, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  const service = createServiceSupabase();
  const { data: antes } = await service
    .from("role_unlocks")
    .select(ROLE_UNLOCK_COLS)
    .eq("id", id)
    .maybeSingle();

  if (!antes) {
    return NextResponse.json(
      { erro: "Associação não encontrada." },
      { status: 404, headers: { "Cache-Control": "no-store, private", Vary: "Cookie" } },
    );
  }

  if (antes.resource_type === "admin" && !policy.canManageSystemConfig) {
    return NextResponse.json(
      { erro: "Apenas DONO pode remover associações administrativas." },
      { status: 403, headers: { "Cache-Control": "no-store, private", Vary: "Cookie" } },
    );
  }

  const { error } = await service.from("role_unlocks").delete().eq("id", id);
  if (!error) invalidarCacheCargos();
  if (error) {
    return NextResponse.json(
      { erro: "Não foi possível remover a associação." },
      { status: 400, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  const atorId = contexto.userId.startsWith("discord:") ? null : contexto.userId;
  await service.from("audit_log").insert({
    ator_id: atorId,
    acao: "role_mapping_delete",
    alvo_tabela: "role_unlocks",
    alvo_id: String(id),
    dados_antes: antes,
  });

  return NextResponse.json(
    { ok: true, id },
    { status: 200, headers: { "Cache-Control": "no-store, private" } },
  );
}
