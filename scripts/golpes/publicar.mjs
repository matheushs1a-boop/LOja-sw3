#!/usr/bin/env node
// Gera os dados do site a partir de data/golpes/golpes.json.
//
// Uso: node scripts/golpes/publicar.mjs [--thumbs PROMPTS/GOLPES --thumbs "IMAGENS/kkg_thumb(1).zip"]
//
// - Publica só comandos ativos, com golpes e sem nome impróprio.
// - Thumbs: copia as imagens enviadas para public/golpes/thumbs (192px, webp quando há ImageMagick).
// - GIF: link de anexo do Discord (expirado) ou de site bloqueado vira null → o card mostra "Sem imagem".
// - Escreve src/data/golpes/{catalogo,estilos,hosts}.json.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
const opt = (n) => args.flatMap((a, i) => (a === `--${n}` ? [args[i + 1]] : []));
const entradasThumbs = opt("thumbs").length ? opt("thumbs") : ["PROMPTS/GOLPES", "IMAGENS/kkg_thumb(1).zip"];
const origem = JSON.parse(fs.readFileSync("data/golpes/golpes.json", "utf8"));

const DIR_THUMBS = "public/golpes/thumbs";
const DIR_DADOS = "src/data/golpes";
fs.mkdirSync(DIR_THUMBS, { recursive: true });
fs.mkdirSync(DIR_DADOS, { recursive: true });

// Sites de imagem bloqueados (conteúdo impróprio). O golpe fica sem imagem.
const HOSTS_BLOQUEADOS = new Set(["ahegao.b-cdn.net"]);
const RE_DISCORD_ANEXO = /^https?:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\//i;
const RE_IMPROPRIO = /impróprio/;

function linkSeguro(url) {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (RE_DISCORD_ANEXO.test(url)) return null; // expirado (404)
    if (/discordapp\.net$/.test(u.hostname)) return null;
    if (HOSTS_BLOQUEADOS.has(u.hostname)) return null;
    u.protocol = "https:";
    return u.toString();
  } catch {
    return null;
  }
}

// ---------- Thumbs ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sw3-pub-"));
for (const e of entradasThumbs) {
  const zips = fs.statSync(e).isDirectory() ? fs.readdirSync(e).filter((f) => f.endsWith(".zip")).map((f) => path.join(e, f)) : [e];
  for (const z of zips) execFileSync("unzip", ["-oq", z, "-d", tmp], { stdio: "ignore" });
}
let temMagick = true;
try { execFileSync("convert", ["-version"], { stdio: "ignore" }); } catch { temMagick = false; }

const slugArquivo = (s) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const thumbsFeitas = new Map();
function publicarThumb(arquivo) {
  if (!arquivo) return null;
  if (thumbsFeitas.has(arquivo)) return thumbsFeitas.get(arquivo);
  const fonte = path.join(tmp, arquivo);
  if (!fs.existsSync(fonte)) { thumbsFeitas.set(arquivo, null); return null; }
  const base = slugArquivo(arquivo);
  let destino;
  if (temMagick && !/\.svg$/i.test(arquivo)) {
    try {
      destino = `${base}.webp`;
      execFileSync("convert", [`${fonte}[0]`, "-background", "none", "-resize", "192x192>", "-quality", "86", path.join(DIR_THUMBS, destino)], { stdio: "ignore" });
    } catch {
      destino = `${base}${path.extname(arquivo).toLowerCase()}`;
      fs.copyFileSync(fonte, path.join(DIR_THUMBS, destino));
    }
  } else {
    destino = `${base}${path.extname(arquivo).toLowerCase()}`;
    fs.copyFileSync(fonte, path.join(DIR_THUMBS, destino));
  }
  const url = `/golpes/thumbs/${destino}`;
  thumbsFeitas.set(arquivo, url);
  return url;
}

// ---------- Limpeza de textos para exibição ----------
/** "[] Arte Ninja" → "Arte Ninja"; "!clavis" → "Clavis". */
function limparNome(nome) {
  let n = (nome ?? "").replace(/\[\s*\]/g, "").replace(/\(\s*\)/g, "").replace(/\s{2,}/g, " ").trim();
  n = n.replace(/^[^\p{L}\p{N}?]+/u, "").replace(/[\s\-–:|]+$/u, "");
  if (!n.includes("[")) n = n.replace(/\]+$/, "").trim();
  if (!n.includes("(")) n = n.replace(/\)+$/, "").trim();
  if (!n) return null;
  return n.charAt(0).toUpperCase() + n.slice(1);
}
/** Só mensagens de $onlyif que dizem um requisito (as outras são mensagens de erro do bot). */
const RE_REQUISITO = /precisa|requer|necess|apenas|somente|exclusiv|especialismo|cargo|rank|n[ií]vel|desbloque/i;
function limparRequisito(r) {
  if (!r || !RE_REQUISITO.test(r)) return null;
  return r.replace(/^[^\p{L}]+/u, "").trim() || null;
}

// ---------- Estilos (com mesclagem de semelhantes + 1 thumb única por estilo) ----------
const hosts = new Set();
const candidatosPorThumb = new Map();
const arquivosThumbsUsados = new Set();
let semImagem = 0, comImagem = 0;

function extrairResumoEstilo(golpes, requisito) {
  for (const g of golpes) {
    const ab = g.secoes?.find((s) => s.titulo === "Descrição");
    const txt = ab?.itens?.find((t) => t && t.trim().length > 8) ?? g.secoes?.[0]?.itens?.[0];
    if (txt) {
      const limpo = txt.replace(/\s+/g, " ").trim();
      return limpo.length > 180 ? `${limpo.slice(0, 177).trim()}…` : limpo;
    }
  }
  if (requisito) return requisito;
  return null;
}

const normBase = (s) =>
  (s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(estilo|style|liberacao|modo|arte|ninja|sequencial|sequencia|w\.?i\.?p\.?|completo|\d+)\b/g, "")
    .replace(/[^a-z0-9]+/g, "");

// Sub-comandos/variantes que pertencem claramente ao mesmo estilo do dono da thumb
const MESCLAR_NO_DONO = {
  asurayu: new Set([
    "botaoquarto", "botaoquinto", "botaosegundo", "botaosetimo", "botaosexta",
    "botaoterceiro", "laminacarmesim", "botaodecima", "botaooitavo", "botaonona", "botaodecimaprimeira",
  ]),
  katori: new Set(["mikiri", "deflect"]),
  kenichi: new Set(["kenichij"]),
  kata: new Set(["estiloniko"]),
  combat: new Set(["chute", "combo", "combo2"]),
  nika: new Set(["nikka"]),
  juugo: new Set(["modojuugo"]),
  zushi: new Set(["zushiilimitado"]),
  tremor: new Set(["guragan"]),
  akimichi: new Set(["borboleta"]),
  uchiha: new Set(["susanoo"]),
  hyuuga: new Set(["tenseigan2", "tenseigan3"]),
  ocultar: new Set(["instintom"]),
  ranbu: new Set(["zoeira"]),
  rokushiki: new Set(["kamishiki"]),
};

const DONO_PREFERIDO_POR_THUMB = {
  "/golpes/thumbs/ken-ashura-ryu.webp": "asurayu",
  "/golpes/thumbs/ken-kenjutsu.webp": "kenjutsu",
  "/golpes/thumbs/clan-fanmade-thumb-kure.webp": "kure",
  "/golpes/thumbs/kkg-thumb-salmoura.webp": "salmoura",
  "/golpes/thumbs/kkg-thumb-hyoton.webp": "hyoton",
  "/golpes/thumbs/taijutsu-316-sem-titulo.webp": "combat",
  "/golpes/thumbs/clan-thumb-uchiha.webp": "uchiha",
  "/golpes/thumbs/taijutsu-462-sem-titulo.webp": "rokushiki",
  "/golpes/thumbs/clan-thumb-senju-icone.webp": "nika",
  "/golpes/thumbs/clan-thumb-hyuuga.webp": "hyuuga",
  "/golpes/thumbs/ken-tenshin-shoten-katori-shinto-ryu.webp": "katori",
  "/golpes/thumbs/ken-chizume-ryu.webp": "chizumeryu",
  "/golpes/thumbs/clan-thumb-akimichi.svg": "akimichi",
  "/golpes/thumbs/clan-thumb-kaguya.webp": "osso",
  "/golpes/thumbs/taijutsu-331-sem-titulo-1.webp": "kenichi",
  "/golpes/thumbs/kkg-thumb-jiton.webp": "magnetismo",
  "/golpes/thumbs/taijutsu-325-sem-titulo.webp": "kata",
  "/golpes/thumbs/kkg-thumb-guraton.webp": "tremor",
  "/golpes/thumbs/ken-ikazushi-ryu.webp": "ikazuchi",
  "/golpes/thumbs/clan-thumb-momochi-clan-symbol.webp": "ocultar",
  "/golpes/thumbs/clan-thumb-juugo.webp": "juugo",
  "/golpes/thumbs/kkg-thumb-zushiton.webp": "zushi",
  "/golpes/thumbs/ken-saru-no-ranbu.webp": "ranbu",
};

function pontuarDono(cand) {
  const pref = DONO_PREFERIDO_POR_THUMB[cand.icone];
  if (pref && cand.id === pref) return 10000;
  let pts = 0;
  const orig = (cand._iconeOrigem || "").toLowerCase();
  if (/gen[eé]rica/.test(orig)) pts -= 80;
  else if (/t[ií]tulo|gatilho|rodap[eé]|arquivo/.test(orig)) pts += 120;
  else if (/pasta/.test(orig)) pts += 60;
  else if (/descri/.test(orig)) pts += 10;
  if (cand.gatilhos.length > 0) pts += 30;
  if (/^botao/.test(cand.id)) pts -= 90;
  pts += Math.min(40, cand.golpes.length * 2);
  return pts;
}

function saoSemelhantes(dono, outro) {
  const explícitos = MESCLAR_NO_DONO[dono.id];
  if (explícitos && explícitos.has(outro.id)) return true;
  const bd = normBase(dono.nome);
  const bo = normBase(outro.nome);
  if (bd.length >= 4 && bo.length >= 4 && (bd === bo || bd.includes(bo) || bo.includes(bd))) return true;
  if (/^botao/.test(outro.id) && /sequenc/i.test(outro.nome)) return true;
  return false;
}

for (const c of origem.comandos) {
  if (!c.ativo || !c.golpes.length || c.a_revisar.some((r) => RE_IMPROPRIO.test(r))) continue;
  // Regra estrita: publicar apenas comandos que tenham thumb registrada E informação real no JSON.
  const iconeUrl = c.icone ? publicarThumb(c.icone.arquivo) : null;
  if (!iconeUrl) continue;
  if (c.icone?.arquivo) arquivosThumbsUsados.add(c.icone.arquivo);
  const golpes = c.golpes.map((g) => {
    if (g.icone?.arquivo) arquivosThumbsUsados.add(g.icone.arquivo);
    const gif = linkSeguro(g.gif_url);
    const descTemTexto = Boolean(
      (g.secoes && g.secoes.some((s) => s.itens && s.itens.some((t) => t && t.trim()))) ||
      (g.descricao_html && g.descricao_html.trim())
    );
    const falhasGolpe = [];
    if (!gif) falhasGolpe.push(g.gif_url ? "GIF falhando (link expirado ou indisponível)" : "GIF falhando (ausente)");
    if (!descTemTexto) falhasGolpe.push("Descrição falhando");
    for (const r of g.a_revisar ?? []) {
      if (/cita dano|cita gasto|sem nome|sem descri|fórmula/i.test(r)) falhasGolpe.push(r);
    }
    return {
      numero: g.numero,
      comando: g.comando_exemplo,
      nome: limparNome(g.nome) ?? limparNome(g.titulo_original) ?? "Falhando (golpe sem nome)",
      emoji: g.emoji,
      tipo: g.tipo,
      rank: g.rank,
      cor: g.cor,
      html: g.descricao_html,
      secoes: g.secoes,
      dano: g.dano_base,
      danoTexto: g.dano_texto,
      danoNota: g.dano_nota,
      gasto: g.gasto,
      cooldown: g.cooldown,
      gif,
      gifFalhando: !gif,
      descFalhando: !descTemTexto,
      falhas: [...new Set(falhasGolpe)],
      tags: g.tags,
      requisitos: g.requisitos.map(limparRequisito).filter((r) => r && r !== limparRequisito(c.requisito)),
      condicoes: g.condicoes,
      aspecto: g.aspecto,
      icone: g.icone ? publicarThumb(g.icone.arquivo) : null,
    };
  });
  if (golpes.every((g) => g.descFalhando)) continue;
  const cand = {
    id: c.id,
    nome: limparNome(c.nome_estilo) ?? limparNome(c.gatilhos[0]) ?? c.id,
    gatilhos: [...c.gatilhos],
    aspecto: c.aspecto ?? "outros",
    subAspecto: c.sub_aspecto,
    rank: c.rank_max,
    requisito: limparRequisito(c.requisito),
    cor: c.cor,
    icone: iconeUrl,
    _iconeOrigem: c.icone?.origem || "",
    golpes,
  };
  if (!candidatosPorThumb.has(iconeUrl)) candidatosPorThumb.set(iconeUrl, []);
  candidatosPorThumb.get(iconeUrl).push(cand);
}

// ---------- Classificação automática em abas de variação (ex.: Kata Água/Fogo, Dobra Terra/Lava/Metal, Argila, Susanoo...) ----------
const NOMES_VAR_BONITOS = {
  lava: "Lava",
  terra: "Terra",
  metal: "Metal",
  agua: "Água",
  adamantine: "Adamantino",
  flamejante: "Flamejante",
  redirecionado: "Redirecionamento",
  flamewater: "Combinações",
  flameadm: "Combinações",
  redirectionwater: "Combinações",
  redirectionflame: "Combinações",
  argila: "Argila",
  metallica: "Metálica",
  ashura: "Ashura",
  ladoshiki: "Lado Isshiki",
  ladokaguya: "Lado Kaguya",
  defesaranbu: "Defensiva",
  ataqueranbu: "Ofensiva",
  equilibrioranbu: "Equilíbrio",
  papel: "Modo Papel",
  marca: "Marca",
  raaagggee: "Fúria",
  muta: "Mutação",
};

function normChaveVar(s) {
  return (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function rotuloBonitoVar(raw) {
  const k = normChaveVar(raw);
  if (NOMES_VAR_BONITOS[k]) return NOMES_VAR_BONITOS[k];
  const limpo = String(raw || "").trim();
  return limpo ? limpo.charAt(0).toUpperCase() + limpo.slice(1) : "Variação";
}

function classificarAbasDoEstilo(estiloId, golpes) {
  // 1. Extrai candidato de variação por golpe (condição de variável/arg ou sub-comando mesclado)
  const varCand = golpes.map((g) => {
    const cond = g.condicoes || "";
    const mVar = cond.match(/\$getuservar\[([^\]]+)\]\s*==\s*([a-z0-9_À-ú-]+)/i);
    if (mVar) {
      const k = normChaveVar(mVar[1]);
      const v = normChaveVar(mVar[2]);
      if (k === "mododois" || k === "modotres" || k === "modo2") {
        if (v && v !== "1" && v !== "true" && !/^\d+$/.test(v)) return { id: `var-${v}`, label: rotuloBonitoVar(mVar[2]) };
      } else if (v === "1" || v === "true") {
        return { id: `var-${normChaveVar(rotuloBonitoVar(mVar[1]))}`, label: rotuloBonitoVar(mVar[1]) };
      }
    }
    const mArg = cond.match(/\$message\[2\]\s*==\s*([a-z0-9_À-ú-]+)/i);
    if (mArg) {
      const k = normChaveVar(mArg[1]);
      return { id: `var-${k}`, label: rotuloBonitoVar(mArg[1]) };
    }
    // Sub-comandos mesclados com identidade clara
    const cmd0 = (g.comando || "").split(/\s+/)[0].toLowerCase();
    if (estiloId === "asurayu" && (!cmd0.startsWith("!asurayu") || /^bot[aã]o/i.test(g.comando || ""))) {
      return { id: "var-sequencial", label: "Sequencial" };
    }
    if (estiloId === "uchiha" && cmd0 === "!susanoo") return { id: "var-susanoo", label: "Susanoo" };
    if (estiloId === "rokushiki" && cmd0 === "!kamishiki") return { id: "var-kamishiki", label: "Kamishiki" };
    if (estiloId === "zushi" && cmd0 === "!zushiilimitado") return { id: "var-mugen", label: "Mugen-Zushiton" };
    if (estiloId === "hyuuga" && cmd0.startsWith("!tenseigan")) return { id: "var-tenseigan", label: "Tenseigan" };
    if (estiloId === "kenichi" && cmd0 === "!kenichij") return { id: "var-kenichij", label: "Kenichi J" };
    if (estiloId === "juugo" && cmd0 === "!modojuugo") return { id: "var-modojuugo", label: "Modo Juugo" };
    if (estiloId === "katori" && (cmd0 === "!deflect" || cmd0 === "!mikiri")) return { id: "var-contra", label: "Contra-ataques" };
    return null;
  });

  // Conta frequência de cada variação para só criar aba quando houver grupo real (>= 2 golpes ou >= 2 variações distintas)
  const freq = new Map();
  for (const vc of varCand) {
    if (!vc) continue;
    freq.set(vc.id, (freq.get(vc.id) ?? 0) + 1);
  }
  const abasValidas = new Set([...freq.entries()].filter(([, n]) => n >= 2).map(([k]) => k));
  // Se houver várias variações de 1 golpe que pertencem a um estilo multi-variação como Kata, mantém Combinações
  if (abasValidas.size === 0 && freq.size >= 2) {
    for (const [k, n] of freq.entries()) if (n >= 1) abasValidas.add(k);
  }

  return golpes.map((g, idx) => {
    const vc = varCand[idx];
    if (vc && abasValidas.has(vc.id)) {
      return { ...g, aba: vc.id, abaLabel: vc.label };
    }
    if (g.tipo === "Finalizador") return { ...g, aba: "finalizadores", abaLabel: "Finalizadores" };
    if (g.tipo === "Modo") return { ...g, aba: "modos", abaLabel: "Modos" };
    return { ...g, aba: "base", abaLabel: "Base" };
  });
}

const estilos = [];
let mescladosCount = 0;
let descartadosThumbRepetida = 0;

for (const [, grupo] of candidatosPorThumb.entries()) {
  grupo.sort((a, b) => pontuarDono(b) - pontuarDono(a));
  const dono = grupo[0];
  const golpesCombinados = [...dono.golpes];
  const gatilhosSet = new Set(dono.gatilhos);

  for (const outro of grupo.slice(1)) {
    if (saoSemelhantes(dono, outro)) {
      mescladosCount++;
      for (const gt of outro.gatilhos) gatilhosSet.add(gt);
      for (const g of outro.golpes) {
        const jaTem = golpesCombinados.some(
          (ex) => ex.comando === g.comando && ex.nome === g.nome,
        );
        if (!jaTem) golpesCombinados.push(g);
      }
      if (!dono.rank && outro.rank) dono.rank = outro.rank;
      if (!dono.requisito && outro.requisito) dono.requisito = outro.requisito;
      if (!dono.cor && outro.cor) dono.cor = outro.cor;
    } else {
      descartadosThumbRepetida++;
    }
  }

  for (const g of golpesCombinados) {
    if (g.gif) { hosts.add(new URL(g.gif).hostname); comImagem++; } else semImagem++;
  }
  const golpesComAbas = classificarAbasDoEstilo(dono.id, golpesCombinados);
  const gifsFalhando = golpesComAbas.filter((g) => g.gifFalhando).length;
  const falhasEstilo = [];
  if (gifsFalhando > 0) falhasEstilo.push(`${gifsFalhando} GIF${gifsFalhando > 1 ? "s" : ""} falhando`);

  let nomeFinal = dono.nome.replace(/\s*\(W\.I\.P\)\s*/i, "").replace(/[\s—–-]+$/, "").trim();
  if (dono.icone === "/golpes/thumbs/ken-yomi-no-ken.webp" && /^no ken$/i.test(nomeFinal)) nomeFinal = "Yomi no Ken";

  estilos.push({
    id: dono.id,
    nome: nomeFinal,
    gatilhos: [...gatilhosSet],
    aspecto: dono.aspecto,
    subAspecto: dono.subAspecto,
    rank: dono.rank,
    requisito: dono.requisito,
    cor: dono.cor,
    icone: dono.icone,
    falhando: falhasEstilo.length > 0,
    falhas: falhasEstilo,
    gifsFalhando,
    resumo: extrairResumoEstilo(golpesComAbas, dono.requisito),
    golpes: golpesComAbas,
  });
}

// Thumbs sem comando/informação no JSON e comandos sem thumb ficam de fora (removidos).
const thumbsSemComando = 0;

estilos.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

const catalogo = estilos.map(({ golpes, ...e }) => ({
  ...e,
  totalGolpes: golpes.length,
  tipos: [...new Set(golpes.map((g) => g.tipo))],
  busca: [e.nome, ...e.gatilhos, ...golpes.map((g) => g.nome)].join(" "),
}));

// ---------- Mapeamento para a Loja (substitui os 11 itens mock) ----------
function categoriaLojaDe(e) {
  const txt = `${e.nome} ${e.subAspecto || ""} ${(e.gatilhos || []).join(" ")}`.toLowerCase();
  const ic = (e.icone || "").toLowerCase();
  if (/bijuu|shukaku|matatabi|isobu|son goku|kokuo|saiken|chomei|gyuki|kurama|kyuubi|sanbi|jinch/.test(txt)) return "Bijuus";
  if (ic.includes("/ken-")) return "Espada";
  if (ic.includes("/taijutsu-")) return "Taijutsu";
  if (ic.includes("/dobras-")) return "Elementais";
  if (ic.includes("/kkg-thumb-") || ic.includes("/clan-")) return "Genética";
  if (/s[aá]bi[oa]|senjutsu|sennin|eremita|gamaru|katsuyu|hakuja|enma/.test(txt)) return "Arte Sábia";
  if (e.aspecto === "taijutsu") return "Taijutsu";
  if (e.aspecto === "kekkei_genkai") return "Genética";
  if (e.aspecto === "kenjutsu") return "Espada";
  if (e.aspecto === "ninjutsu") return "Elementais";
  if (e.aspecto === "modo" || e.aspecto === "kinjutsu") return "Arte Sábia";
  return "Upgrades";
}
function iconeFallbackDe(cat) {
  switch (cat) {
    case "Genética": return "spiral";
    case "Espada": return "sword";
    case "Taijutsu": return "vest";
    case "Armas Ninjas": return "kunai";
    case "Elementais": return "flame";
    case "Arte Sábia": return "scroll";
    case "Bijuus": return "mask";
    default: return "pill";
  }
}
function raridadeDe(rank, totalGolpes) {
  const r = (rank || "").toUpperCase().replace(/RYO$/, "");
  if (["SSS", "SS", "S+"].includes(r)) return "lendario";
  if (["S", "A", "A+"].includes(r)) return "epico";
  if (["B", "C"].includes(r) || totalGolpes >= 6) return "raro";
  return "comum";
}
const PRECO_POR_RAR = { comum: 200, raro: 350, epico: 550, lendario: 850 };

const itensLoja = estilos.map((e, idx) => {
  const categoria = categoriaLojaDe(e);
  const raridade = raridadeDe(e.rank, e.golpes.length);
  const semDadosZip = e.golpes.length === 0;
  return {
    id: idx + 1,
    slug: e.id,
    estiloId: e.id,
    nome: e.nome,
    categoria,
    raridade,
    preco: PRECO_POR_RAR[raridade],
    estoque: null,
    limitePorJogador: null,
    eventoNome: null,
    icone: iconeFallbackDe(categoria),
    imagemUrl: e.icone,
    descricao: e.resumo || "Falhando",
    descricaoLonga: semDadosZip ? null : (e.resumo || null),
    ativo: true,
    aspecto: e.aspecto,
    gatilhos: e.gatilhos,
    rank: e.rank,
    requisito: e.requisito,
    cor: e.cor,
    totalGolpes: e.golpes.length,
    falhando: e.falhando,
    falhas: e.falhas,
    gifsFalhando: e.gifsFalhando,
    semDadosZip,
  };
});

fs.writeFileSync(path.join(DIR_DADOS, "estilos.json"), JSON.stringify(estilos));
fs.writeFileSync(path.join(DIR_DADOS, "catalogo.json"), JSON.stringify(catalogo));
fs.writeFileSync(path.join(DIR_DADOS, "itens-loja.json"), JSON.stringify(itensLoja));
fs.writeFileSync(path.join(DIR_DADOS, "hosts.json"), JSON.stringify([...hosts].sort(), null, 1));

// Bundle leve para o loja-sw3.html abrir direto via file:// (sem erro de CORS)
const estilosById = Object.fromEntries(estilos.map((e) => [e.id, e]));
fs.writeFileSync(
  path.join("public", "golpes", "dados-loja.js"),
  `window.SW3_LOJA_DADOS = ${JSON.stringify({ itens: itensLoja, estilosById })};\n`,
);

console.log(JSON.stringify({
  estilos: estilos.length,
  mesclados: mescladosCount,
  descartadosThumbRepetida,
  golpes: estilos.reduce((n, e) => n + e.golpes.length, 0),
  comImagem,
  semImagem,
  thumbsPublicadas: [...thumbsFeitas.values()].filter(Boolean).length,
  hosts: hosts.size,
  webp: temMagick,
}, null, 2));
