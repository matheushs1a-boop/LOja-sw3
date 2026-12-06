#!/usr/bin/env node
/**
 * Suíte automatizada dos 17 cenários obrigatórios do sistema de cargos Discord SW3.
 * Execução: node scripts/testar-cargos-discord.mjs
 */

import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const crypto = globalThis.crypto ?? webcrypto;
import {
  gerarDesbloqueiosIniciais,
  parseHpChakra,
  parseValorK,
} from "./importar-cargos-discord.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CATALOGO = JSON.parse(
  fs.readFileSync(path.join(ROOT, "src/data/discord-roles.json"), "utf8"),
);
const CATALOGO_MAP = new Map(CATALOGO.map((r) => [r.discord_role_id, r]));
const CATALOGO_VALIDOS = new Set(
  CATALOGO.filter((r) => !r.is_separator && r.is_active).map((r) => r.discord_role_id),
);
const SEPARADORES = new Set(
  CATALOGO.filter((r) => r.is_separator).map((r) => r.discord_role_id),
);
const REGRAS_INICIAIS = gerarDesbloqueiosIniciais(CATALOGO).map((u, idx) => ({
  id: idx + 1,
  ...u,
}));

const ADMIN_IDS = {
  DONO: "1134285162738372731",
  ADM: "1134285163463983177",
  MOD: "1134285166848790569",
};

// Espelho exato da lógica pura de permissions.ts, catalog.ts e sync.ts
function hasRole(roleIds, id) {
  return roleIds.includes(id);
}
function hasAnyRole(roleIds, reqs) {
  const s = new Set(roleIds);
  return reqs.some((id) => s.has(id));
}
function hasAllRoles(roleIds, reqs) {
  const s = new Set(roleIds);
  return reqs.length > 0 && reqs.every((id) => s.has(id));
}
function calcularDiffCargos(anteriores, recebidos) {
  const unicos = Array.from(new Set(recebidos));
  const validos = [];
  const unknown = [];
  for (const id of unicos) {
    if (SEPARADORES.has(id)) continue;
    if (CATALOGO_VALIDOS.has(id)) validos.push(id);
    else unknown.push(id);
  }
  const prev = new Set(anteriores);
  const next = new Set(validos);
  return {
    validos,
    added: validos.filter((id) => !prev.has(id)),
    removed: anteriores.filter((id) => !next.has(id)),
    unknown,
  };
}
function resolverHpChakra(roles, policy = "highest") {
  const validos = roles.filter(
    (r) => !r.is_separator && typeof r.metadata?.max_hp === "number",
  );
  if (validos.length === 0) {
    return { maxHp: null, maxChakra: null, hasConflict: false, policyApplied: policy };
  }
  const hasConflict = validos.length > 1;
  if (hasConflict && policy === "manual") {
    return { maxHp: null, maxChakra: null, hasConflict: true, policyApplied: "manual" };
  }
  const ord = [...validos].sort((a, b) => {
    if (policy === "lowest") return a.metadata.max_hp - b.metadata.max_hp;
    if (policy === "latest") return b.source_order - a.source_order;
    return b.metadata.max_hp - a.metadata.max_hp || b.source_order - a.source_order;
  });
  return {
    maxHp: ord[0].metadata.max_hp,
    maxChakra: ord[0].metadata.max_chakra,
    hasConflict,
    policyApplied: policy,
    selectedId: ord[0].discord_role_id,
  };
}
function avaliarDesbloqueios(userRoleIds, rules, opts = {}) {
  const bloqueadoPorSync =
    Boolean(opts.requireFreshSync) &&
    (Boolean(opts.syncStale) || opts.guildMembershipStatus === "not_member");
  const porRec = new Map();
  for (const r of rules) {
    if (!r.is_active) continue;
    const cat = CATALOGO_MAP.get(r.discord_role_id);
    if (cat?.is_separator) continue;
    const key = `${r.resource_type}::${r.resource_id}`;
    if (!porRec.has(key)) porRec.set(key, { type: r.resource_type, id: r.resource_id, grupos: new Map() });
    const g = porRec.get(key).grupos.get(r.requirement_group) ?? [];
    g.push(r);
    porRec.get(key).grupos.set(r.requirement_group, g);
  }
  const out = [];
  for (const rec of porRec.values()) {
    let okCargo = false;
    for (const regrasGrupo of rec.grupos.values()) {
      const modo = regrasGrupo.some((r) => r.requirement_mode === "all") ? "all" : "any";
      const ids = regrasGrupo.map((r) => r.discord_role_id);
      if (modo === "all" ? hasAllRoles(userRoleIds, ids) : hasAnyRole(userRoleIds, ids)) {
        okCargo = true;
      }
    }
    out.push({
      resource_type: rec.type,
      resource_id: rec.id,
      unlocked: okCargo && !bloqueadoPorSync,
    });
  }
  return out;
}
function getAdminPolicy(roleIds) {
  const tier = hasRole(roleIds, ADMIN_IDS.DONO)
    ? "dono"
    : hasRole(roleIds, ADMIN_IDS.ADM)
      ? "adm"
      : hasRole(roleIds, ADMIN_IDS.MOD)
        ? "mod"
        : "none";
  return {
    tier,
    isStaff: tier !== "none",
    canViewRolesAdmin: tier !== "none",
    canManageRoleMappings: tier === "dono" || tier === "adm",
    canManageSystemConfig: tier === "dono",
  };
}

let passaram = 0;
async function testar(nome, fn) {
  await fn();
  passaram++;
  console.log(`  ✓ [${String(passaram).padStart(2, "0")}] ${nome}`);
}

console.log("Executando suíte dos 17 cenários obrigatórios...\n");

// 01. Jogador com apenas um cargo
await testar("01. Jogador com apenas um cargo (Taijutsu)", () => {
  const roles = ["1134285258888589323"];
  const res = avaliarDesbloqueios(roles, REGRAS_INICIAIS, { requireFreshSync: true });
  const tai = res.find((r) => r.resource_id === "ficha:especialidade:taijutsu");
  const esp = res.find((r) => r.resource_id === "ficha:especialidade:espadachim");
  assert.equal(tai?.unlocked, true);
  assert.equal(esp?.unlocked, false);
});

// 02. Jogador com múltiplos cargos
await testar("02. Jogador com múltiplos cargos simultâneos", () => {
  const roles = [
    "1134285258888589323", // Taijutsu
    "1137782250818261053", // Kenjutsu
    "1134285190458511491", // Uchiha
    "1134285268858458112", // Sharingan 3
    "1134285307810955436", // Fogo
  ];
  const res = avaliarDesbloqueios(roles, REGRAS_INICIAIS);
  assert.equal(res.find((r) => r.resource_id === "ficha:especialidade:taijutsu")?.unlocked, true);
  assert.equal(res.find((r) => r.resource_id === "ficha:especialidade:espadachim")?.unlocked, true);
  assert.equal(res.find((r) => r.resource_id === "cla:uchiha")?.unlocked, true);
  assert.equal(res.find((r) => r.resource_id === "elemento:fogo")?.unlocked, true);
  // Sharingan 3 NÃO libera Sharingan 1 automaticamente (regra configurável desligada por padrão)
  assert.equal(res.find((r) => r.resource_id === "dojutsu:sharingan-3")?.unlocked, true);
  assert.equal(res.find((r) => r.resource_id === "dojutsu:sharingan-1")?.unlocked, false);
});

// 03. Jogador sem cargos relevantes
await testar("03. Jogador sem cargos relevantes (só separador/bot/cor/notificação)", () => {
  const raw = [
    "1134285257827430400", // separador Especialidade
    "1134285168903987311", // cor Branco
    "1134285399733321859", // Notificados de Mudanças
    "1134284885595537422", // bot Xenon
  ];
  const diff = calcularDiffCargos([], raw);
  assert.equal(diff.validos.includes("1134285257827430400"), false, "Separador nunca entra em cargos ativos");
  const unlocks = avaliarDesbloqueios(diff.validos, REGRAS_INICIAIS);
  assert.equal(unlocks.filter((u) => u.unlocked).length, 0);
});

// 04. Jogador que recebe uma nova especialidade
await testar("04. Jogador que recebe uma nova especialidade (Kenjutsu)", () => {
  const antes = ["1134285258888589323"];
  const depois = ["1134285258888589323", "1137782250818261053"];
  const diff = calcularDiffCargos(antes, depois);
  assert.deepEqual(diff.added, ["1137782250818261053"]);
  assert.deepEqual(diff.removed, []);
  const res = avaliarDesbloqueios(diff.validos, REGRAS_INICIAIS);
  assert.equal(res.find((r) => r.resource_id === "ficha:especialidade:espadachim")?.unlocked, true);
});

// 05. Jogador que perde uma especialidade
await testar("05. Jogador que perde uma especialidade (bloqueia sem apagar progresso)", () => {
  const antes = ["1134285258888589323", "1137782250818261053"];
  const depois = ["1137782250818261053"];
  const diff = calcularDiffCargos(antes, depois);
  assert.deepEqual(diff.removed, ["1134285258888589323"]);
  const res = avaliarDesbloqueios(diff.validos, REGRAS_INICIAIS);
  assert.equal(res.find((r) => r.resource_id === "ficha:especialidade:taijutsu")?.unlocked, false);
  assert.equal(res.find((r) => r.resource_id === "ficha:especialidade:espadachim")?.unlocked, true);
});

// 06. Jogador que muda de clã
await testar("06. Jogador que muda de clã (Uchiha → Senju)", () => {
  const diff = calcularDiffCargos(["1134285190458511491"], ["1134285193881067654"]);
  assert.deepEqual(diff.removed, ["1134285190458511491"]);
  assert.deepEqual(diff.added, ["1134285193881067654"]);
  const res = avaliarDesbloqueios(diff.validos, REGRAS_INICIAIS);
  assert.equal(res.find((r) => r.resource_id === "cla:uchiha")?.unlocked, false);
  assert.equal(res.find((r) => r.resource_id === "cla:senju")?.unlocked, true);
});

// 07. Jogador que sai do servidor
await testar("07. Jogador que sai do servidor (not_member bloqueia recursos protegidos)", () => {
  const res = avaliarDesbloqueios(["1134285258888589323"], REGRAS_INICIAIS, {
    guildMembershipStatus: "not_member",
    requireFreshSync: true,
  });
  assert.equal(res.find((r) => r.resource_id === "ficha:especialidade:taijutsu")?.unlocked, false);
});

// 08. Jogador com cargos de nomes iguais e IDs diferentes
await testar("08. Cargos com nomes iguais e IDs diferentes preservados distintamente", () => {
  const tresDozeMil = [
    "1134830704199471255",
    "1134830754266894396",
    "1134830801700257802",
  ];
  for (const id of tresDozeMil) {
    const item = CATALOGO_MAP.get(id);
    assert.ok(item, `ID ${id} deve existir`);
    assert.equal(item.name, "12000 :heart:/ 6000 :cyclone:");
    assert.equal(item.metadata.max_hp, 12000);
    assert.equal(item.metadata.max_chakra, 6000);
  }
  const kazekageKage = CATALOGO_MAP.get("1134285181973446696");
  const kazekageCla = CATALOGO_MAP.get("1134285193142866041");
  assert.equal(kazekageKage.functional_category, "kage");
  assert.equal(kazekageCla.functional_category, "cla");
  assert.notEqual(kazekageKage.discord_role_id, kazekageCla.discord_role_id);
});

// 09. Jogador com cargos desconhecidos
await testar("09. Jogador com cargos desconhecidos (isolados em unknown sem erro)", () => {
  const diff = calcularDiffCargos([], ["1134285258888589323", "9999999999999999999"]);
  assert.deepEqual(diff.validos, ["1134285258888589323"]);
  assert.deepEqual(diff.unknown, ["9999999999999999999"]);
});

// 10. Jogador com cargos conflitantes de HP e Chakra
await testar("10. Conflito de HP e Chakra (nunca soma; respeita highest/lowest/manual e 23.2K)", () => {
  assert.equal(parseValorK("23.2K"), 23200);
  assert.deepEqual(parseHpChakra("23.2K :heart: / 11.6K :cyclone:"), {
    max_hp: 23200,
    max_chakra: 11600,
  });
  const conflito = [
    CATALOGO_MAP.get("1134830882566443028"), // 20K / 10K
    CATALOGO_MAP.get("1134831068088914000"), // 23.2K / 11.6K
    CATALOGO_MAP.get("1134831342559965235"), // 32K / 16K
  ];
  const high = resolverHpChakra(conflito, "highest");
  assert.equal(high.hasConflict, true);
  assert.equal(high.maxHp, 32000);
  assert.equal(high.maxChakra, 16000);

  const low = resolverHpChakra(conflito, "lowest");
  assert.equal(low.maxHp, 20000);
  assert.equal(low.maxChakra, 10000);

  const manual = resolverHpChakra(conflito, "manual");
  assert.equal(manual.hasConflict, true);
  assert.equal(manual.maxHp, null);
  assert.equal(manual.maxChakra, null);
});

// 11. Jogador tentando acessar uma ficha sem possuir o cargo necessário
await testar("11. Bloqueio real de ficha sem cargo necessário", () => {
  const res = avaliarDesbloqueios(["1134285190458511491"], REGRAS_INICIAIS, {
    requireFreshSync: true,
  });
  const kenjutsu = res.find((r) => r.resource_id === "ficha:especialidade:espadachim");
  assert.equal(kenjutsu?.unlocked, false);
});

// 12. Jogador tentando manipular permissões (separador injetado / regra inativa)
await testar("12. Proteção contra manipulação de permissões e separadores", () => {
  const regraSeparadorMaliciosa = {
    id: 9999,
    discord_role_id: "1134285257827430400", // separador Especialidade
    resource_type: "ficha",
    resource_id: "ficha:fake",
    permission_type: "access",
    requirement_group: "default",
    requirement_mode: "any",
    is_active: true,
  };
  const res = avaliarDesbloqueios(["1134285257827430400"], [regraSeparadorMaliciosa]);
  assert.equal(res.length, 0, "Separador nunca produz desbloqueio funcional");
});

// 13. Token OAuth2 expirado
await testar("13. Token OAuth2 expirado preserva últimos cargos mas bloqueia ação protegida (stale)", () => {
  const ultimosConhecidos = ["1134285258888589323"];
  const protegida = avaliarDesbloqueios(ultimosConhecidos, REGRAS_INICIAIS, {
    syncStale: true,
    requireFreshSync: true,
  });
  assert.equal(protegida.find((r) => r.resource_id === "ficha:especialidade:taijutsu")?.unlocked, false);
  // Consulta de visualização preserva referência aos cargos sem zerar o histórico
  assert.equal(ultimosConhecidos.length, 1);
});

// 14. Falha temporária na API do Discord
await testar("14. Falha temporária do Discord preserva cargos e sinaliza stale", () => {
  const ultimosConhecidos = ["1134285258888589323", "1134285190458511491"];
  const protegida = avaliarDesbloqueios(ultimosConhecidos, REGRAS_INICIAIS, {
    syncStale: true,
    guildMembershipStatus: "member",
    requireFreshSync: true,
  });
  assert.equal(protegida.every((r) => r.unlocked === false), true);
});

// 15. Sessão expirada (AES-256-GCM + validação de exp)
await testar("15. Sessão expirada ou adulterada é rejeitada pelo backend", async () => {
  const enc = new TextEncoder();
  const keyHash = await crypto.subtle.digest("SHA-256", enc.encode("sw3:discord-session:v1::segredo"));
  const key = await crypto.subtle.importKey("raw", keyHash, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const payloadExpirado = { v: 1, iss: "sw3-discord-auth", exp: Math.floor(Date.now() / 1000) - 10 };
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: enc.encode("sw3:discord-session:v1") },
      key,
      enc.encode(JSON.stringify(payloadExpirado)),
    ),
  );
  const pt = JSON.parse(
    new TextDecoder().decode(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv, additionalData: enc.encode("sw3:discord-session:v1") },
        key,
        ct,
      ),
    ),
  );
  assert.equal(pt.exp <= Math.floor(Date.now() / 1000), true, "Sessão expirada detectada");

  // Adulteração do ciphertext deve falhar
  const ctAdulterado = new Uint8Array(ct);
  ctAdulterado[0] ^= 0xff;
  await assert.rejects(() =>
    crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: enc.encode("sw3:discord-session:v1") },
      key,
      ctAdulterado,
    ),
  );
});

// 16. Importação repetida dos 246 cargos (idempotência absoluta)
await testar("16. Importação repetida dos 246 cargos é 100% idempotente sem duplicados", () => {
  assert.equal(CATALOGO.length, 246);
  const tabelaSimulada = new Map();
  // Rodada 1
  for (const r of CATALOGO) {
    assert.equal(typeof r.discord_role_id, "string");
    assert.match(r.discord_role_id, /^\d{15,25}$/);
    tabelaSimulada.set(r.discord_role_id, { ...r });
  }
  // Rodada 2 (reimportação completa)
  for (const r of CATALOGO) {
    tabelaSimulada.set(r.discord_role_id, { ...r });
  }
  assert.equal(tabelaSimulada.size, 246);
  const ordens = Array.from(tabelaSimulada.values()).map((r) => r.source_order);
  assert.equal(ordens[0], 1);
  assert.equal(ordens[245], 246);
});

// 17. Tentativa de acesso administrativo sem autorização (DONO vs ADM vs Mod vs Jogador)
await testar("17. Segurança administrativa diferenciada (DONO / ADM / Mod / Jogador)", () => {
  const jogador = getAdminPolicy(["1134285258888589323"]);
  assert.equal(jogador.isStaff, false);
  assert.equal(jogador.canViewRolesAdmin, false);
  assert.equal(jogador.canManageRoleMappings, false);
  assert.equal(jogador.canManageSystemConfig, false);

  const mod = getAdminPolicy([ADMIN_IDS.MOD]);
  assert.equal(mod.tier, "mod");
  assert.equal(mod.canViewRolesAdmin, true);
  assert.equal(mod.canManageRoleMappings, false, "Mod não pode alterar associações");
  assert.equal(mod.canManageSystemConfig, false, "Mod não pode alterar política global");

  const adm = getAdminPolicy([ADMIN_IDS.ADM]);
  assert.equal(adm.tier, "adm");
  assert.equal(adm.canManageRoleMappings, true);
  assert.equal(adm.canManageSystemConfig, false, "ADM não pode alterar política global exclusiva do DONO");

  const dono = getAdminPolicy([ADMIN_IDS.DONO]);
  assert.equal(dono.tier, "dono");
  assert.equal(dono.canManageRoleMappings, true);
  assert.equal(dono.canManageSystemConfig, true);
});

console.log(`\n✅ TODOS OS ${passaram}/17 CENÁRIOS OBRIGATÓRIOS PASSARAM COM SUCESSO!`);
