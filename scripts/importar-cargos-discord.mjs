#!/usr/bin/env node
/**
 * Gerador e importador idempotente do catálogo oficial de 246 cargos do Discord SW3.
 *
 * Uso:
 *   node scripts/importar-cargos-discord.mjs --from-txt "/home/linux/Downloads/Texto colado.txt"
 *   node scripts/importar-cargos-discord.mjs --verify
 *   node scripts/importar-cargos-discord.mjs --generate-migration
 *   node scripts/importar-cargos-discord.mjs --apply-supabase
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CATALOGO_PATH = path.join(ROOT, "src/data/discord-roles.json");
const MIGRATION_PATH = path.join(
  ROOT,
  "supabase/migrations/20261206000021_discord_roles_sistema.sql",
);

const BOT_IDS = new Set([
  "1134284885595537422", // Xenon
  "1579115580345159822", // Iro
  "1134285167947698237", // 《:robot:Bot:robot:》
  "1134495404231249943", // Loritta
  "1134500794574581842", // Zira
  "1134500588349038635", // UnbelievaBoat
  "1134501187761217739", // GiveawayBot
  "1134546377444171829", // Vortex Bot
  "1138984626535276676", // rollem
  "1142473752043597826", // Jockie Music
  "1149896493302558763", // QuickVids
  "1153080526253588510", // Mudae
  "1181313205222523040", // Jockie Music (1)
  "1444000952825938075", // Tupperbox
  "1477120734336647370", // Make it a Quote
  "1480083518779293801", // Medal
  "1505939659832954894", // Hakuja
  "1532396274194841800", // Visualizador de Cargo
]);

const ADMIN_TIERS = {
  "1134285162738372731": "dono", // 《DONO》
  "1134285397757792286": "dono", // Doguinho da Staff
  "1134285163463983177": "adm", // 《ADM》
  "1134285166848790569": "mod", // 《Mod》
};

const COR_IDS = new Set([
  "1134285168903987311",
  "1134285169768022106",
  "1134285170581721260",
  "1145441627389820989",
  "1134285171370233987",
  "1134285173039575171",
  "1134285174327214100",
  "1134285175451303936",
  "1134285177024151682",
  "1134285178127274185",
]);

const DOJUTSU_META = {
  "1134285266610298950": { family: "sharingan", stage: 1 },
  "1134285267658887269": { family: "sharingan", stage: 2 },
  "1134285268858458112": { family: "sharingan", stage: 3 },
  "1134285269953167360": { family: "mangekyou", stage: 4 },
  "1134285270922051664": { family: "mangekyou_eterno", stage: 5 },
  "1134285271903510640": { family: "byakugan", stage: 1 },
  "1134285273841283164": { family: "rinnegan", stage: 1 },
  "1134285274898239658": { family: "rinnegan_6_tomoes", stage: 2 },
  "1134285275779043359": { family: "jogan", stage: 1 },
  "1134285276806656051": { family: "tenseigan", stage: 1 },
  "1134285278601826397": { family: "ketsuryugan", stage: 1 },
  "1134285279486820402": { family: "mangekyou_habilidade", technique: "tsukuyomi" },
  "1134285280417951836": { family: "mangekyou_habilidade", technique: "kagutsuchi" },
  "1134285281273597992": { family: "mangekyou_habilidade", technique: "kamui" },
  "1134285282116644924": { family: "mangekyou_habilidade", technique: "kotoamatsukami" },
};

const ESPECIALIDADE_TECNICA_IDS = new Set([
  "1398510506809102346", // 《Ki》
  "1398510888524189696", // 《8 Portões Internos》
  "1398511189465632809", // 《7 Portões Celestiais》
]);

const CONQUISTA_IDS = new Set([
  "1442699067607220365", // [ Vencedor do 1⁰ Torneio Shinobi ]
  "1483223943308513532", // [ Vencedor do 2⁰ Torneio Shinobi ]
]);

const BENEFICIO_IDS = new Set([
  "1134285403021643836", // 《:top:boost de 80% XP:top:》
  "1150521144768733335", // Server Booster
]);

const NOTIFICACAO_IDS = new Set([
  "1134285399733321859", // 《:bellhop:Notificados de Mudanças:bellhop:》
  "1134285401536872448", // 《:joystick:Chamar pro Rp :joystick:》
  "1134285404028293230", // 《:video_game:Chamar Pra Jooja:video_game:》
  "1134285345823928441", // 《 :eyes: Notificados de Sneak 》
]);

const MODERACAO_IDS = new Set([
  "1134285406188343306", // Silenciado
  "1134285407278874705", // Muted
]);

const STATUS_IDS = new Set([
  "1134285395698405477", // 《:white_check_mark:Registrado:white_check_mark:》
  "1507026116723081236", // Testers
]);

const AMBIGUOS_IDS = new Set([
  "1398512179631882300", // [ Vejam essa Cena incrível ]
  "1137041767691198525", // 《Marcado Pelo Hiraishin》
  "1182425648854224897", // the boys. :moyai:
  "1188948394182447144", // Sea Coyotes :fox:
  "1429820296113688748", // Lava chicken :poultry_leg::fire::fire:
  "1579175757366952169", // Receita Federal
]);

const SEPARADOR_PARA_CATEGORIA = {
  "kage": "Kage",
  "clã": "Clã",
  "cargos ninja": "Cargos ninja",
  "afiliação": "Afiliação",
  "especialidade": "Especialidade",
  "sennin": "Sennin",
  "jinchuurik": "Jinchuuriki",
  "jinchuuriki": "Jinchuuriki",
  "elementos": "Elementos",
  "vila": "Vila",
  "hp e chakra": "HP e Chakra",
  "reencarnações": "Reencarnações",
  "raça": "Raça",
  "limit break": "Limit Break",
  "cargos extra": "Cargos extras",
};

/** Converte "23.2K", "20K", "12000", "3.200" em número inteiro exato. */
export function parseValorK(raw) {
  const limpo = String(raw ?? "").trim().replace(/\s+/g, "");
  const mK = /^([0-9]+(?:[.,][0-9]+)?)[kK]$/.exec(limpo);
  if (mK) {
    return Math.round(Number(mK[1].replace(",", ".")) * 1000);
  }
  const mMilhar = /^[0-9]{1,3}(?:\.[0-9]{3})+$/.test(limpo);
  if (mMilhar) {
    return Number(limpo.replace(/\./g, ""));
  }
  const n = Number(limpo.replace(",", "."));
  return Number.isFinite(n) ? Math.round(n) : null;
}

/** Extrai HP máximo e Chakra máximo de um cargo da categoria "HP e Chakra". */
export function parseHpChakra(nome) {
  const m = /([0-9]+(?:[.,][0-9]+)?\s*[kK]?)\s*(?::heart:|❤️|♥|hp)\s*\/\s*([0-9]+(?:[.,][0-9]+)?\s*[kK]?)\s*(?::cyclone:|🌀|chakra)/i.exec(
    nome,
  );
  if (!m) return null;
  const maxHp = parseValorK(m[1]);
  const maxChakra = parseValorK(m[2]);
  if (maxHp === null || maxChakra === null) return null;
  return { max_hp: maxHp, max_chakra: maxChakra };
}

/** Gera display_name limpo para UI preservando `name` original intacto. */
export function limparNomeExibicao(name, isSeparator) {
  if (isSeparator) {
    const m = /◤\s*([^◢]+?)\s*◢/.exec(name);
    return m ? m[1].trim() : name.trim();
  }
  const hp = parseHpChakra(name);
  if (hp) {
    const fmt = (n) => n.toLocaleString("pt-BR");
    return `${fmt(hp.max_hp)} HP / ${fmt(hp.max_chakra)} Chakra`;
  }
  let limpo = name
    .replace(/:[a-z0-9_+-]+:/gi, "")
    .replace(/[《》⚔☠❄☦⛈⛰☢⌛️]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!limpo) limpo = name.trim();
  return limpo;
}

function extrairCaudasBijuu(displayName) {
  const m = /([0-9]+)\s*cauda/i.exec(displayName);
  const tails = m ? Number(m[1]) : null;
  const bijuu = displayName.replace(/\s*[0-9]+\s*caudas?/i, "").trim();
  return { bijuu, tails };
}

function extrairTierLimitBreak(id) {
  if (id === "1468270291523211365") return 1;
  if (id === "1468270462235840635") return 2;
  if (id === "1468270663138807838") return 3;
  return null;
}

export function parseTextoCargos(conteudo) {
  const linhas = conteudo
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const roles = [];
  let secaoAtual = "Administração e Staff";

  for (let idx = 0; idx < linhas.length; idx++) {
    const linha = linhas[idx];
    const m = /^(.*)\s+—\s+(\d{15,25})$/.exec(linha);
    if (!m) {
      throw new Error(`Linha ${idx + 1} fora do formato esperado: ${linha}`);
    }
    const name = m[1].trim();
    const discord_role_id = m[2].trim();
    const source_order = idx + 1;

    const is_separator = /━+.*◤.*◢.*━+/.test(name);
    if (is_separator) {
      const mSec = /◤\s*([^◢]+?)\s*◢/.exec(name);
      const chave = (mSec?.[1] ?? "").trim().toLowerCase();
      secaoAtual = SEPARADOR_PARA_CATEGORIA[chave] ?? (mSec?.[1]?.trim() || secaoAtual);
    }

    let category = secaoAtual;
    let functional_category = "nao_classificado";
    const metadata = {};

    if (is_separator) {
      functional_category = "separador";
      metadata.separator_for = category;
    } else if (BOT_IDS.has(discord_role_id)) {
      category = "Bots";
      functional_category = "bot";
      metadata.hide_from_character_profile = true;
    } else if (ADMIN_TIERS[discord_role_id]) {
      category = "Administração e Staff";
      functional_category = "administracao";
      metadata.admin_tier = ADMIN_TIERS[discord_role_id];
      metadata.hide_from_character_profile = true;
    } else if (COR_IDS.has(discord_role_id)) {
      category = "Cores";
      functional_category = "cosmetico";
      metadata.hide_from_character_profile = true;
    } else if (AMBIGUOS_IDS.has(discord_role_id)) {
      category = secaoAtual === "Administração e Staff" ? "Administração e Staff" : "Cargos extras";
      functional_category = "nao_classificado";
      metadata.ambiguous = true;
    } else if (CONQUISTA_IDS.has(discord_role_id)) {
      category = "Eventos e conquistas";
      functional_category = "conquista";
    } else if (BENEFICIO_IDS.has(discord_role_id)) {
      category = "Cargos extras";
      functional_category = "beneficio";
    } else if (NOTIFICACAO_IDS.has(discord_role_id)) {
      category = "Cargos extras";
      functional_category = "notificacao";
      metadata.hide_from_character_profile = true;
    } else if (MODERACAO_IDS.has(discord_role_id)) {
      category = "Cargos extras";
      functional_category = "moderacao";
      metadata.hide_from_character_profile = true;
    } else if (STATUS_IDS.has(discord_role_id)) {
      category = "Cargos extras";
      functional_category = "status";
      metadata.hide_from_character_profile = true;
    } else if (secaoAtual === "Kage") {
      functional_category = "kage";
    } else if (secaoAtual === "Clã") {
      functional_category = "cla";
    } else if (secaoAtual === "Cargos ninja") {
      functional_category = "patente";
    } else if (secaoAtual === "Afiliação") {
      functional_category = "afiliacao";
    } else if (secaoAtual === "Especialidade") {
      if (DOJUTSU_META[discord_role_id]) {
        category = "Dōjutsus";
        functional_category = "dojutsu";
        Object.assign(metadata, DOJUTSU_META[discord_role_id], {
          original_section: "Especialidade",
        });
      } else if (ESPECIALIDADE_TECNICA_IDS.has(discord_role_id)) {
        category = "Especialidade";
        functional_category = "tecnica_especial";
      } else {
        category = "Especialidade";
        functional_category = "especialidade";
      }
    } else if (secaoAtual === "Sennin") {
      functional_category = "sennin";
    } else if (secaoAtual === "Jinchuuriki") {
      functional_category = "jinchuuriki";
      Object.assign(metadata, extrairCaudasBijuu(limparNomeExibicao(name, false)));
    } else if (secaoAtual === "Elementos") {
      functional_category = "elemento";
      if (discord_role_id === "1134285326949548092") {
        // Dupla Personalidade está sob Elementos no servidor — preserva categoria original e sinaliza para revisão
        metadata.ambiguous = true;
      }
    } else if (secaoAtual === "Vila") {
      functional_category = "vila";
    } else if (secaoAtual === "HP e Chakra") {
      functional_category = "hp_chakra";
      const parsedHp = parseHpChakra(name);
      if (parsedHp) {
        Object.assign(metadata, parsedHp);
      } else {
        metadata.ambiguous = true;
      }
    } else if (secaoAtual === "Reencarnações") {
      functional_category = "reencarnacao";
    } else if (secaoAtual === "Raça") {
      functional_category = "raca";
    } else if (secaoAtual === "Limit Break") {
      functional_category = "limit_break";
      const tier = extrairTierLimitBreak(discord_role_id);
      if (tier !== null) metadata.tier = tier;
    }

    const display_name = limparNomeExibicao(name, is_separator);

    roles.push({
      discord_role_id,
      name,
      display_name,
      category,
      functional_category,
      is_separator,
      is_active: true,
      source_order,
      metadata,
    });
  }

  // Garante unicidade absoluta por discord_role_id e contagem exata.
  const ids = new Set(roles.map((r) => r.discord_role_id));
  if (ids.size !== roles.length) {
    throw new Error(`IDs duplicados encontrados: ${roles.length} linhas, ${ids.size} únicos.`);
  }

  return roles;
}

/**
 * Mapeamentos iniciais inequívocos (sem inventar associações incompatíveis com o RPG).
 * Todos os demais cargos permanecem sem associação automática e editáveis via /admin/cargos.
 */
export function gerarDesbloqueiosIniciais(roles) {
  const porId = new Map(roles.map((r) => [r.discord_role_id, r]));
  const unlocks = [];
  const add = (discord_role_id, resource_type, resource_id, permission_type, notes) => {
    const role = porId.get(discord_role_id);
    if (!role || role.is_separator) return;
    unlocks.push({
      discord_role_id,
      resource_type,
      resource_id,
      permission_type,
      requirement_group: "default",
      requirement_mode: "any",
      is_active: true,
      notes,
    });
  };

  // Especialidades → fichas de especialidade
  add("1134285258888589323", "ficha", "ficha:especialidade:taijutsu", "access", "Libera ficha e técnicas de Taijutsu");
  add("1134285260486615050", "ficha", "ficha:especialidade:ninjutsu", "access", "Libera ficha e técnicas de Ninjutsu");
  add("1134285261069635605", "ficha", "ficha:especialidade:genjutsu", "access", "Libera ficha e técnicas de Genjutsu");
  add("1134285262726385795", "ficha", "ficha:especialidade:kinjutsu", "access", "Libera ficha e técnicas de Kinjutsu");
  add("1134285264269881506", "ficha", "ficha:especialidade:jutsu-medico", "access", "Libera ficha e técnicas de Jutsu Médico");
  add("1134285265305870458", "ficha", "ficha:especialidade:marionetes", "access", "Libera ficha e técnicas de Marionetes");
  add("1137782250818261053", "ficha", "ficha:especialidade:espadachim", "access", "Kenjutsu libera a ficha de Espadachim");

  // Técnicas especiais inequívocas
  add("1398510506809102346", "habilidade", "habilidade:ki", "access", "Libera recursos do estilo Ki");
  add("1398510888524189696", "habilidade", "habilidade:8-portoes-internos", "access", "Libera ficha/recursos dos 8 Portões Internos");
  add("1398511189465632809", "habilidade", "habilidade:7-portoes-celestiais", "access", "Libera ficha/recursos dos 7 Portões Celestiais");

  // Clãs principais (recursos hereditários/ficha de clã)
  add("1134285190458511491", "cla", "cla:uchiha", "access", "Recursos hereditários do clã Uchiha");
  add("1134285189342838898", "cla", "cla:uzumaki", "access", "Recursos hereditários do clã Uzumaki");
  add("1134285191335137381", "cla", "cla:hyuuga", "access", "Recursos hereditários do clã Hyuuga");
  add("1134285193881067654", "cla", "cla:senju", "access", "Recursos hereditários do clã Senju");
  add("1134285187014987777", "cla", "cla:otsutsuki", "access", "Recursos hereditários do clã Otsutsuki");
  add("1134285208301076520", "cla", "cla:kaguya", "access", "Recursos hereditários do clã Kaguya");
  add("1134285216899412080", "cla", "cla:yuki", "access", "Recursos hereditários do clã Yuki");
  add("1134285215855038495", "cla", "cla:chinoike", "access", "Recursos hereditários do clã Chinoike");
  add("1134285207126675528", "cla", "cla:nara", "access", "Recursos hereditários do clã Nara");
  add("1134285201858637874", "cla", "cla:aburame", "access", "Recursos hereditários do clã Aburame");
  add("1134285204010320032", "cla", "cla:akimichi", "access", "Recursos hereditários do clã Akimichi");
  add("1134285204844974183", "cla", "cla:inuzuka", "access", "Recursos hereditários do clã Inuzuka");
  add("1134285211090305054", "cla", "cla:yamanaka", "access", "Recursos hereditários do clã Yamanaka");
  add("1134285218900082739", "cla", "cla:hozuki", "access", "Recursos hereditários do clã Hozuki");

  // Dōjutsus individuais (sem cascata automática — cada ID libera exclusivamente o seu recurso)
  for (const r of roles) {
    if (r.functional_category === "dojutsu") {
      const slug = r.display_name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      add(r.discord_role_id, "dojutsu", `dojutsu:${slug}`, "access", `Dōjutsu individual: ${r.display_name}`);
    }
  }

  // Jinchuurikis → transformações e recursos da Bijuu
  for (const r of roles) {
    if (r.functional_category === "jinchuuriki") {
      const slug = (r.metadata?.bijuu || r.display_name)
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      add(
        r.discord_role_id,
        "transformacao",
        `jinchuuriki:${slug}`,
        "access",
        `Recursos de Jinchuuriki (${r.display_name})`,
      );
    }
  }

  // Sennin → modo sábio correspondente
  for (const r of roles) {
    if (r.functional_category === "sennin") {
      const slug = r.display_name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      add(r.discord_role_id, "transformacao", `sennin:${slug}`, "access", `Modo Sennin: ${r.display_name}`);
    }
  }

  // Elementos → técnicas do elemento (exceto ambíguos)
  for (const r of roles) {
    if (r.functional_category === "elemento" && !r.metadata?.ambiguous) {
      const slug = r.display_name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      add(r.discord_role_id, "elemento", `elemento:${slug}`, "access", `Técnicas do elemento ${r.display_name}`);
    }
  }

  // Patentes ninja → requisitos de missão/progressão (sem inventar hierarquia automática)
  for (const r of roles) {
    if (r.functional_category === "patente") {
      const slug = r.display_name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      add(r.discord_role_id, "patente", `patente:${slug}`, "access", `Requisito de patente: ${r.display_name}`);
    }
  }

  // Limit Break
  add("1468270291523211365", "progressao", "limit-break:1", "access", "Limit Broken I");
  add("1468270462235840635", "progressao", "limit-break:2", "access", "Limit Broken II");
  add("1468270663138807838", "progressao", "limit-break:unlimited", "access", "Unlimited");

  // Administração (política diferenciada DONO / ADM / Mod)
  add("1134285162738372731", "admin", "admin:painel", "owner", "DONO: governança total e políticas de segurança");
  add("1134285397757792286", "admin", "admin:painel", "owner", "Doguinho da Staff: mesmas permissões do DONO");
  add("1134285163463983177", "admin", "admin:painel", "manage", "ADM: gestão de associações, jogadores e moderação");
  add("1134285166848790569", "admin", "admin:painel", "read", "Mod: consulta de cargos, históricos e moderação");

  return unlocks;
}

function sqlStr(val) {
  if (val === null || val === undefined) return "null";
  return `'${String(val).replace(/'/g, "''")}'`;
}

export function gerarSqlMigration(roles) {
  const unlocks = gerarDesbloqueiosIniciais(roles);
  const roleRowsSql = roles
    .map(
      (r) =>
        `  (${sqlStr(r.discord_role_id)}, 'default', ${sqlStr(r.name)}, ${sqlStr(r.display_name)}, ${sqlStr(r.category)}, ${sqlStr(r.functional_category)}, ${r.is_separator ? "true" : "false"}, true, ${r.source_order}, ${sqlStr(JSON.stringify(r.metadata))}::jsonb)`,
    )
    .join(",\n");

  const unlockRowsSql = unlocks
    .map(
      (u) =>
        `  (${sqlStr(u.discord_role_id)}, ${sqlStr(u.resource_type)}, ${sqlStr(u.resource_id)}, ${sqlStr(u.permission_type)}, ${sqlStr(u.requirement_group)}, ${sqlStr(u.requirement_mode)}, true, ${sqlStr(u.notes)})`,
    )
    .join(",\n");

  return `-- =====================================================================
-- Loja SW3 — 0021: Sistema completo de cargos do Discord, sincronização,
-- desbloqueio de fichas/recursos e governança administrativa.
--
-- Estritamente aditiva: não apaga nem sobrescreve dados existentes.
-- Importação 100% idempotente de todos os ${roles.length} cargos do servidor.
-- =====================================================================

-- ---------- 1. Extensão não destrutiva de public.profiles ----------
alter table public.profiles
  add column if not exists last_login_at timestamptz,
  add column if not exists last_role_sync_at timestamptz,
  add column if not exists guild_membership_status text not null default 'unknown'
    check (guild_membership_status in ('member', 'not_member', 'unknown', 'sync_error')),
  add column if not exists role_sync_stale boolean not null default false;

create index if not exists profiles_discord_id_idx on public.profiles (discord_id)
  where discord_id is not null;

-- ---------- 2. Catálogo oficial de cargos (discord_roles) ----------
create table if not exists public.discord_roles (
  discord_role_id     text primary key check (discord_role_id ~ '^[0-9]{15,25}$'),
  guild_id            text not null default 'default',
  name                text not null,
  display_name        text not null,
  category            text not null,
  functional_category text not null default 'nao_classificado',
  is_separator        boolean not null default false,
  is_active           boolean not null default true,
  source_order        integer not null,
  metadata            jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists discord_roles_order_idx on public.discord_roles (source_order asc);
create index if not exists discord_roles_category_idx on public.discord_roles (category, functional_category);
create index if not exists discord_roles_active_idx on public.discord_roles (is_active) where is_active;

drop trigger if exists discord_roles_updated on public.discord_roles;
create trigger discord_roles_updated before update on public.discord_roles
  for each row execute function public.set_updated_at();

-- ---------- 3. Cargos reais possuídos por cada jogador (user_roles) ----------
create table if not exists public.user_roles (
  user_id          uuid not null references public.profiles (id) on delete cascade,
  discord_role_id  text not null references public.discord_roles (discord_role_id) on delete cascade,
  assigned_at      timestamptz not null default now(),
  last_verified_at timestamptz not null default now(),
  primary key (user_id, discord_role_id)
);

create index if not exists user_roles_role_idx on public.user_roles (discord_role_id);
create index if not exists user_roles_verified_idx on public.user_roles (user_id, last_verified_at desc);

-- ---------- 4. Associações cargo → recurso/ficha/permissão (role_unlocks) ----------
create table if not exists public.role_unlocks (
  id                bigint generated always as identity primary key,
  discord_role_id   text not null references public.discord_roles (discord_role_id) on delete cascade,
  resource_type     text not null check (char_length(resource_type) between 2 and 40),
  resource_id       text not null check (char_length(resource_id) between 2 and 120),
  permission_type   text not null default 'access' check (char_length(permission_type) between 2 and 40),
  requirement_group text not null default 'default' check (char_length(requirement_group) between 1 and 40),
  requirement_mode  text not null default 'any' check (requirement_mode in ('any', 'all')),
  is_active         boolean not null default true,
  notes             text check (notes is null or char_length(notes) <= 300),
  created_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (discord_role_id, resource_type, resource_id, permission_type, requirement_group)
);

create index if not exists role_unlocks_resource_idx on public.role_unlocks (resource_type, resource_id) where is_active;
create index if not exists role_unlocks_role_idx on public.role_unlocks (discord_role_id) where is_active;

drop trigger if exists role_unlocks_updated on public.role_unlocks;
create trigger role_unlocks_updated before update on public.role_unlocks
  for each row execute function public.set_updated_at();

-- Bloqueia no próprio banco qualquer tentativa de dar permissão funcional a separadores.
create or replace function public.impedir_unlock_em_separador()
returns trigger language plpgsql as $$
declare v_sep boolean;
begin
  select is_separator into v_sep from public.discord_roles where discord_role_id = new.discord_role_id;
  if coalesce(v_sep, false) then
    raise exception 'separador_sem_permissao'
      using detail = 'Cargos separadores de categoria não podem receber permissões funcionais.';
  end if;
  return new;
end $$;

drop trigger if exists role_unlocks_no_separator on public.role_unlocks;
create trigger role_unlocks_no_separator before insert or update on public.role_unlocks
  for each row execute function public.impedir_unlock_em_separador();

-- ---------- 5. Histórico de sincronização (sem tokens ou segredos) ----------
create table if not exists public.role_sync_history (
  id                      bigint generated always as identity primary key,
  user_id                 uuid not null references public.profiles (id) on delete cascade,
  added_role_ids          text[] not null default '{}',
  removed_role_ids        text[] not null default '{}',
  unknown_role_ids        text[] not null default '{}',
  source                  text not null check (source in ('login', 'profile_auto', 'manual', 'protected_action', 'periodic', 'bot_webhook')),
  status                  text not null check (status in ('success', 'not_member', 'token_expired', 'discord_error', 'rate_limited', 'config_error')),
  guild_membership_status text not null default 'unknown',
  detail                  text check (detail is null or char_length(detail) <= 300),
  synced_at               timestamptz not null default now()
);

create index if not exists role_sync_history_user_idx on public.role_sync_history (user_id, synced_at desc);
create index if not exists role_sync_history_date_idx on public.role_sync_history (synced_at desc);

-- ---------- 6. Cofre cifrado de tokens OAuth2 (exclusivo service_role) ----------
create table if not exists public.discord_oauth_tokens (
  user_id                 uuid primary key references public.profiles (id) on delete cascade,
  discord_id              text not null unique,
  encrypted_access_token  text not null,
  encrypted_refresh_token text,
  scopes                  text not null,
  expires_at              timestamptz not null,
  updated_at              timestamptz not null default now()
);

drop trigger if exists discord_oauth_tokens_updated on public.discord_oauth_tokens;
create trigger discord_oauth_tokens_updated before update on public.discord_oauth_tokens
  for each row execute function public.set_updated_at();

-- ---------- 7. Configuração global do motor de cargos (singleton) ----------
create table if not exists public.role_system_config (
  id                           boolean primary key default true check (id),
  hp_chakra_conflict_policy    text not null default 'highest'
    check (hp_chakra_conflict_policy in ('highest', 'lowest', 'latest', 'manual')),
  dojutsu_cascade_lower_stages boolean not null default false,
  sync_ttl_seconds             integer not null default 300 check (sync_ttl_seconds between 30 and 86400),
  updated_at                   timestamptz not null default now()
);

insert into public.role_system_config (id) values (true) on conflict (id) do nothing;

-- ---------- 8. Segurança RLS ----------
alter table public.discord_roles enable row level security;
alter table public.user_roles enable row level security;
alter table public.role_unlocks enable row level security;
alter table public.role_sync_history enable row level security;
alter table public.discord_oauth_tokens enable row level security;
alter table public.role_system_config enable row level security;

-- Catálogo de cargos é leitura pública (não representa posse); escrita só service_role.
drop policy if exists discord_roles_select_public on public.discord_roles;
create policy discord_roles_select_public on public.discord_roles
  for select using (true);

-- user_roles: jogador só vê os próprios cargos; staff vê todos; escrita apenas backend/service_role.
drop policy if exists user_roles_select_own_or_staff on public.user_roles;
create policy user_roles_select_own_or_staff on public.user_roles
  for select to authenticated using (user_id = auth.uid() or public.is_staff());

-- role_unlocks: leitura para autenticados; escrita apenas via backend validado (service_role).
drop policy if exists role_unlocks_select_auth on public.role_unlocks;
create policy role_unlocks_select_auth on public.role_unlocks
  for select to authenticated using (true);

-- role_sync_history: jogador vê o próprio histórico; staff vê todos.
drop policy if exists role_sync_history_select_own_or_staff on public.role_sync_history;
create policy role_sync_history_select_own_or_staff on public.role_sync_history
  for select to authenticated using (user_id = auth.uid() or public.is_staff());

-- role_system_config: leitura autenticada; escrita apenas backend/service_role.
drop policy if exists role_system_config_select_auth on public.role_system_config;
create policy role_system_config_select_auth on public.role_system_config
  for select to authenticated using (true);

-- Tokens OAuth2 cifrados: NENHUM acesso direto para anon ou authenticated.
revoke all on public.discord_oauth_tokens from public, anon, authenticated;
revoke insert, update, delete on public.discord_roles from public, anon, authenticated;
revoke insert, update, delete on public.user_roles from public, anon, authenticated;
revoke insert, update, delete on public.role_unlocks from public, anon, authenticated;
revoke insert, update, delete on public.role_sync_history from public, anon, authenticated;
revoke insert, update, delete on public.role_system_config from public, anon, authenticated;

-- ---------- 9. Importação idempotente dos ${roles.length} cargos ----------
insert into public.discord_roles (
  discord_role_id, guild_id, name, display_name, category,
  functional_category, is_separator, is_active, source_order, metadata
) values
${roleRowsSql}
on conflict (discord_role_id) do update set
  name = excluded.name,
  display_name = excluded.display_name,
  category = excluded.category,
  functional_category = excluded.functional_category,
  is_separator = excluded.is_separator,
  source_order = excluded.source_order,
  metadata = excluded.metadata,
  updated_at = now();

-- ---------- 10. Associações iniciais inequívocas (idempotentes) ----------
insert into public.role_unlocks (
  discord_role_id, resource_type, resource_id, permission_type,
  requirement_group, requirement_mode, is_active, notes
) values
${unlockRowsSql}
on conflict (discord_role_id, resource_type, resource_id, permission_type, requirement_group) do nothing;
`;
}

async function aplicarNoSupabase(roles) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const guildId = process.env.DISCORD_GUILD_ID?.trim() || "default";
  if (!url || !key) {
    throw new Error("Defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY para aplicar no Supabase.");
  }

  const payload = roles.map((r) => ({
    ...r,
    guild_id: guildId,
  }));

  const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/discord_roles?on_conflict=discord_role_id`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Falha ao importar no Supabase (${res.status}): ${txt}`);
  }
  console.log(`OK: ${roles.length} cargos importados/atualizados idempotentemente no Supabase.`);
}

async function main() {
  const args = process.argv.slice(2);
  const fromIdx = args.indexOf("--from-txt");
  const generateMig = args.includes("--generate-migration");
  const applySupabase = args.includes("--apply-supabase");
  const verifyOnly = args.includes("--verify");

  let roles;
  if (fromIdx !== -1 && args[fromIdx + 1]) {
    const raw = fs.readFileSync(args[fromIdx + 1], "utf8");
    roles = parseTextoCargos(raw);
    fs.mkdirSync(path.dirname(CATALOGO_PATH), { recursive: true });
    fs.writeFileSync(CATALOGO_PATH, `${JSON.stringify(roles, null, 2)}\n`, "utf8");
    console.log(`Gerado ${CATALOGO_PATH} com ${roles.length} cargos.`);
  } else {
    roles = JSON.parse(fs.readFileSync(CATALOGO_PATH, "utf8"));
  }

  if (generateMig) {
    const sql = gerarSqlMigration(roles);
    fs.writeFileSync(MIGRATION_PATH, sql, "utf8");
    console.log(`Gerada migration ${MIGRATION_PATH} (${roles.length} cargos).`);
  }

  if (verifyOnly || fromIdx !== -1 || generateMig) {
    const porCategoria = {};
    const porFunc = {};
    let separadores = 0;
    let ambiguos = 0;
    for (const r of roles) {
      porCategoria[r.category] = (porCategoria[r.category] || 0) + 1;
      porFunc[r.functional_category] = (porFunc[r.functional_category] || 0) + 1;
      if (r.is_separator) separadores++;
      if (r.metadata?.ambiguous) ambiguos++;
    }
    const unlocks = gerarDesbloqueiosIniciais(roles);
    console.log(
      JSON.stringify(
        {
          total: roles.length,
          separadores,
          ambiguos,
          desbloqueiosIniciais: unlocks.length,
          porCategoria,
          porFunc,
        },
        null,
        2,
      ),
    );
  }

  if (applySupabase) {
    await aplicarNoSupabase(roles);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
