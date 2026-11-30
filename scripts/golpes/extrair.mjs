#!/usr/bin/env node
// Extrator dos custom commands do BDFD → golpes.json, sistema.json e relatorio.md.
//
// Uso:
//   node scripts/golpes/extrair.mjs --comandos <export.zip|pasta> --thumbs <pasta|zip> [--thumbs ...] [--saida data/golpes]
//
// Regras: nada é inventado. Todo número, nome e efeito sai do código do bot.
// Quando o código é ambíguo, o campo fica vazio e o motivo vai para "a_revisar".
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { argumentos, avaliar, blocosIf, chamadas, chaveDoBloco, lets, primeira, ramosElse, resolverLets } from "./bdfd.mjs";
import { carregarThumbs, escolherThumb, normalizar, porLinkDoBot } from "./thumbs.mjs";

// ---------- Argumentos ----------
const args = process.argv.slice(2);
const opt = (n) => args.flatMap((a, i) => (a === `--${n}` ? [args[i + 1]] : []));
const [entradaComandos] = opt("comandos");
const entradasThumbs = opt("thumbs");
const saida = opt("saida")[0] ?? "data/golpes";
if (!entradaComandos) {
  console.error("Informe --comandos <export.zip|pasta>.");
  process.exit(1);
}

function pastaDe(entrada) {
  if (fs.statSync(entrada).isDirectory()) return entrada;
  const destino = fs.mkdtempSync(path.join(os.tmpdir(), "sw3-golpes-"));
  execFileSync("unzip", ["-oq", entrada, "-d", destino, "-x", "__MACOSX/*"], { stdio: "ignore" });
  return destino;
}
function pastaThumbs(entradas) {
  const destino = fs.mkdtempSync(path.join(os.tmpdir(), "sw3-thumbs-"));
  for (const e of entradas) {
    const zips = fs.statSync(e).isDirectory()
      ? fs.readdirSync(e).filter((f) => f.endsWith(".zip")).map((f) => path.join(e, f))
      : [e];
    for (const z of zips) {
      try { execFileSync("unzip", ["-oq", z, "-d", destino, "-x", "__MACOSX/*"], { stdio: "ignore" }); }
      catch { execFileSync("unzip", ["-oq", z, "-d", destino], { stdio: "ignore" }); }
    }
  }
  return destino;
}

// ---------- Utilidades de texto ----------
const fmt = (n) => (Number.isInteger(n) ? n.toLocaleString("pt-BR") : n.toLocaleString("pt-BR", { maximumFractionDigits: 2 }));
const semAcento = (s) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const RE_EMOJI = /(\p{Extended_Pictographic}(️|‍\p{Extended_Pictographic})*|:[a-z0-9_]+:)/gu;

const SHORTCODES = {
  cyclone: "🌀", boom: "💥", unlock: "🔓", lock: "🔒", lizard: "🦎", warning: "⚠️", fire: "🔥", zap: "⚡",
  shield: "🛡️", drop_of_blood: "🩸", skull: "💀", dash: "💨", sparkles: "✨", crossed_swords: "⚔️", dagger: "🗡️",
  heart: "❤️", star: "⭐", x: "❌", white_check_mark: "✅", eyes: "👀", punch: "👊", anger: "💢", droplet: "💧",
  snowflake: "❄️", ocean: "🌊", wind_blowing_face: "🌬️", rock: "🪨", sun: "☀️", crescent_moon: "🌙", dragon: "🐉",
  snake: "🐍", fox: "🦊", wolf: "🐺", hourglass: "⌛", stopwatch: "⏱️", dart: "🎯", muscle: "💪", brain: "🧠",
  hearts: "♥️", heartpulse: "💗", broken_heart: "💔", cloud_tornado: "🌪️", tornado: "🌪️", ice_cube: "🧊",
  mag: "🔍", scroll: "📜", gem: "💎", trident: "🔱", crown: "👑", ghost: "👻", knife: "🔪", bow_and_arrow: "🏹",
};
const trocarShortcodes = (s) => s.replace(/:([a-z0-9_]+):/g, (t, k) => SHORTCODES[k] ?? t);

/** Limpa a formatação do Discord para texto puro (títulos, nomes, itens). */
function limpar(s) {
  return trocarShortcodes(s ?? "")
    .replace(/<a?:([a-z0-9_]+):\d+>/gi, "")
    .replace(/```[a-z]*\n?/gi, "")
    .replace(/^\s*-#\s*/gm, "")
    .replace(/^\s*#{1,3}\s*/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/\*\*|__|~~|\|\||`/g, "")
    .replace(/(^|\s)[*_](\S[^*_]*?)[*_](?=\s|$|[.,:;!?])/g, "$1$2")
    .replace(/\*+/g, "")
    .replace(/\s+-\s+$/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

// ---------- Expressões do bot dentro do texto ----------
function trocarExpressoes(texto, vars, revisar) {
  let out = "", i = 0;
  while (i < texto.length) {
    const m = /\$[a-zA-Z_][a-zA-Z0-9_]*/y;
    m.lastIndex = i;
    const r = texto[i] === "$" ? m.exec(texto) : null;
    if (!r) { out += texto[i++]; continue; }
    let fim = i + r[0].length, args = null;
    if (texto[fim] === "[") {
      let prof = 0, j = fim;
      for (; j < texto.length; j++) {
        if (texto[j] === "[") prof++;
        else if (texto[j] === "]" && --prof === 0) break;
      }
      args = texto.slice(fim + 1, j);
      fim = j + 1;
    }
    const expr = texto.slice(i, fim);
    const nome = r[0].slice(1).toLowerCase();
    let troca;
    const v = avaliar(expr, vars);
    if (v) troca = `${fmt(Math.round(v.valor * 100) / 100)}${v.usaExtra ? " × dano extra" : ""}`;
    else if (nome === "let" || /^(resetrandom|customemoji|deletein|deletecommand|nomention|allowmention|suppresserrors|var|setuservar|increaseuservar|initvar)$/.test(nome)) troca = "";
    else if (/^(if|else|elseif|endif)$/.test(nome)) { troca = ""; revisar.add("texto muda conforme uma condição do bot"); }
    else if (nome === "message") troca = "‹valor digitado no comando›";
    else if (nome === "numberseparator" && args) troca = trocarExpressoes(argumentos(args)[0], vars, revisar);
    else if (nome === "getuservar" && args) troca = /^chakra$/i.test(args.split(";")[0]) ? "‹chakra atual›" : `‹${limpar(args.split(";")[0])} do jogador›`;
    else if (/^(username|nickname|authorid|author)$/.test(nome)) troca = "‹jogador›";
    else if (/^mentioned|^user/.test(nome)) troca = "‹alvo›";
    else if (nome === "random" && args) {
      const [a, b] = argumentos(args);
      troca = `aleatório de ${a} a ${b}`;
    } else if (/^random/.test(nome)) troca = "‹aleatório›";
    else if (/^(round|divide|multi|sum|sub|get|dano|danototal)$/.test(nome)) {
      troca = "‹valor calculado pelo bot›";
      revisar.add(`expressão sem valor fixo: ${expr.slice(0, 80)}`);
    } else {
      troca = "";
      if (!/^(thumb|cor|image\d*)$/.test(nome)) revisar.add(`trecho do bot no texto: ${expr.slice(0, 60)}`);
    }
    out += troca;
    i = fim;
  }
  return out;
}

// ---------- Markdown do Discord → HTML ----------
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function inline(s) {
  return esc(trocarShortcodes(s).replace(/<a?:([a-z0-9_]+):\d+>/gi, ""))
    .replace(/``([^`]+?)``/g, "<code>$1</code>")
    .replace(/`([^`]+?)`/g, "<code>$1</code>")
    .replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/__(.+?)__/g, "<u>$1</u>")
    .replace(/(^|[\s(])\*(\S.*?)\*(?=[\s).,:;!?]|$)/g, "$1<em>$2</em>")
    .replace(/(^|[\s(])_(\S.*?)_(?=[\s).,:;!?]|$)/g, "$1<em>$2</em>")
    .replace(/~~(.+?)~~/g, "<s>$1</s>")
    .replace(/\|\|(.+?)\|\|/g, '<span class="spoiler">$1</span>');
}
function paraHtml(texto) {
  const out = [];
  let emCodigo = false, lista = false;
  const fecharLista = () => { if (lista) { out.push("</ul>"); lista = false; } };
  for (const bruta of texto.split("\n")) {
    const l = bruta.trimEnd();
    if (/^\s*```/.test(l)) {
      fecharLista();
      if (emCodigo) { out.push("</pre>"); emCodigo = false; }
      else { out.push("<pre>"); emCodigo = true; const resto = l.replace(/^\s*```[a-z]*\s*/i, ""); if (resto) out.push(esc(resto)); }
      if (emCodigo && /```\s*$/.test(l.replace(/^\s*```/, ""))) { out.push("</pre>"); emCodigo = false; }
      continue;
    }
    if (emCodigo) { out.push(esc(l)); continue; }
    const t = l.trim();
    if (!t || t === "_ _" || t === "** **") { fecharLista(); continue; }
    let m;
    if ((m = t.match(/^-#\s*(.*)$/))) { fecharLista(); out.push(`<p class="sub">${inline(m[1])}</p>`); }
    else if ((m = t.match(/^(#{1,3})\s+(?:-\s*)?(.*)$/))) { fecharLista(); out.push(`<h4>${esc(limpar(m[2]).replace(/[:\s]+$/, ""))}</h4>`); }
    else if ((m = t.match(/^>\s?(.*)$/))) { fecharLista(); out.push(`<p class="q">${inline(m[1])}</p>`); }
    else if ((m = t.match(/^[-*•]\s+(.*)$/)) && /\*\*|__/.test(m[1]) && /:\s*(\*\*|__)*\s*$/.test(m[1]) && limpar(m[1]).length <= 45) { fecharLista(); out.push(`<h4>${esc(limpar(m[1]).replace(/[:.\s]+$/, ""))}</h4>`); }
    else if ((m = t.match(/^[-*•]\s+(.*)$/))) { if (!lista) { out.push("<ul>"); lista = true; } out.push(`<li>${inline(m[1])}</li>`); }
    else { fecharLista(); out.push(`<p>${inline(t)}</p>`); }
  }
  if (emCodigo) out.push("</pre>");
  fecharLista();
  return out.join("\n");
}

/** Seções ("Efeitos Ofensivos", "Passivas Únicas"...) e o texto de abertura. */
function secoes(texto) {
  const res = [];
  let atual = { titulo: "Descrição", itens: [] };
  for (const bruta of texto.split("\n")) {
    if (/^\s*```/.test(bruta)) continue;
    const t = limpar(bruta);
    if (!t || t === "_ _") continue;
    const marcado = /\*\*|__|^\s*#|^\s*-\s/.test(bruta);
    const cab = t.replace(/^[-–•\s]+/, "");
    if (marcado && /[:.]$/.test(cab) && cab.length <= 45 && !/\d{2,}/.test(cab) && !/^\[/.test(cab)) {
      if (atual.itens.length) res.push(atual);
      atual = { titulo: cab.replace(/[:.]+$/, "").trim(), itens: [] };
      continue;
    }
    atual.itens.push(cab);
  }
  if (atual.itens.length) res.push(atual);
  return res;
}

// ---------- Efeitos, tipo, cooldown ----------
function tagsDoTexto(texto) {
  const t = semAcento(texto);
  const tags = new Set();
  if (/\b(stun|atordoa\w*)\b/.test(t)) tags.add("Stun");
  if (/sangramento|sangra\b|sangrar/.test(t)) tags.add("Sangramento");
  if (/queimadura|\bburn\b|queima\b/.test(t)) tags.add("Queimadura");
  if (/veneno|envenen/.test(t)) tags.add("Veneno");
  if (/paralis/.test(t)) tags.add("Paralisia");
  if (/ignora\w*\s+(a\s+|toda\s+a\s+|toda\s+)?defesa/.test(t)) tags.add("Ignora defesa");
  if (/dano em area|em area\b|area de efeito|\baoe\b/.test(t)) tags.add("Dano em área");
  for (const m of t.matchAll(/roll(?:s)? defensiv\w*[^.\n]{0,40}?(?:diminu\w*|cai\w*|reduz\w*|perde\w*)\s*(?:em\s*)?`?(\d+)`?/g)) tags.add(`-${m[1]} no roll defensivo`);
  for (const m of t.matchAll(/\+\s*`?(\d+)`?\s*(?:nos|no) rolls?/g)) tags.add(`+${m[1]} nos rolls`);
  if (/(\d+)\s*%\s*(?:a\s+)?mais\s+(?:de\s+)?dano|aument\w*[^.\n]{0,20}dano|buff\w*[^.\n]{0,30}dano/.test(t)) tags.add("Buff de dano");
  if (/\+\s*`?\d+`?\s*de defesa|defesa (extra|adicional)/.test(t)) tags.add("Defesa extra");
  if (/\bmodo\s*2\b|modo dois/.test(t)) tags.add("Modo 2");
  return [...tags];
}
function buffsDoCodigo(corpo) {
  const tags = [];
  const re = /\$setuservar\[\s*(danoextra|defesa|rollofeadd|rolldefadd|modo2|mododois|modo\d*)\s*;\s*([\s\S]{0,120}?)\](?:\]|\s|$)/gi;
  let m;
  while ((m = re.exec(corpo))) {
    const v = m[1].toLowerCase(), expr = m[2];
    const soma = expr.match(/\$sum\[\$getuservar\[[a-z0-9]+\]\s*;\s*([\d.]+)/i);
    const n = soma && Number(soma[1]) !== 0 ? Number(soma[1]) : null;
    if (v === "danoextra" && n !== null) tags.push(`+${fmt(Math.round(n * 100))}% de dano`);
    else if (v === "defesa" && n !== null) tags.push(`+${fmt(n)} de defesa`);
    else if (v === "rollofeadd" && n !== null) tags.push(`+${fmt(n)} no roll ofensivo`);
    else if (v === "rolldefadd" && n !== null) tags.push(`+${fmt(n)} no roll defensivo`);
    else if (/^modo/.test(v) && !/^\s*-?0\s*$/.test(expr) && !/\$sub/.test(expr)) tags.push(v === "modo2" || v === "mododois" ? "Modo 2" : "Ativa modo");
  }
  for (const m of corpo.matchAll(/\$increaseuservar\[\s*(hpextra|chakraextra|defesa|danoextra|rollofeadd|rolldefadd)\s*;\s*([\d.]+)\s*\]/gi)) {
    const v = m[1].toLowerCase(), n = Number(m[2]);
    if (!n) continue;
    tags.push({ hpextra: `+${fmt(n)} de HP extra`, chakraextra: `+${fmt(n)} de chakra extra`, defesa: `+${fmt(n)} de defesa`, danoextra: `+${fmt(Math.round(n * 100))}% de dano`, rollofeadd: `+${fmt(n)} no roll ofensivo`, rolldefadd: `+${fmt(n)} no roll defensivo` }[v]);
  }
  return [...new Set(tags)];
}
function tipoDoGolpe(nome, chave, corpo) {
  const n = semAcento(`${nome} ${chave ?? ""}`);
  if (/\bult\b|ultimate|finaliza/.test(n)) return "Finalizador";
  if (/passiva/.test(n)) return "Passiva";
  if (/\bmodo\b|transforma|despertar|manto|awaken|sennin|forma verdadeira/.test(n)) return "Modo";
  if (/\$setuservar\[\s*(modo2|mododois|modo\d*)\s*;\s*(?!0\s*\])(?!\$sub)/i.test(corpo)) return "Modo";
  return "Golpe";
}
function cooldownDoTexto(texto) {
  const t = limpar(texto);
  const pads = [
    /(?:apenas |somente |só )?(?:uma|duas|tr[eê]s|\d+)\s*(?:vez|vezes|x)\s*(?:por|a cada)\s*(?:batalha|luta|combate|raid|turno|evento)/i,
    /a cada\s*\d+\s*turnos?(?:\s*(?:seus|próprios))?/i,
    /\d+\s*turnos?\s*de\s*(?:recarga|cooldown|cd)/i,
    /(?:cooldown|recarga|cd)\s*(?:de)?\s*:?\s*\d+\s*turnos?/i,
  ];
  const achados = [];
  for (const p of pads) {
    const m = t.match(p);
    if (m && !achados.some((a) => a.includes(m[0]))) achados.push(m[0].replace(/\s+/g, " ").trim());
  }
  return achados.length ? achados.join(" · ") : null;
}

// ---------- Gasto ----------
function gastosDoCodigo(corpo, vars = {}) {
  const g = { chakra: [], hp: [] };
  const re = /\$setuservar\[\s*(chakra|hp|vida)\s*;\s*\$sub\[\s*\$getuservar\[\s*\1\s*\]\s*;\s*([^\]]+?)\s*\]/gi;
  let m;
  while ((m = re.exec(corpo))) {
    const alvo = m[1].toLowerCase() === "chakra" ? "chakra" : "hp";
    let v = m[2].trim();
    const ref = v.match(/^\$(?:get\[)?([a-z0-9_]+)\]?$/i);
    if (ref && vars[ref[1].toLowerCase()] !== undefined) v = String(vars[ref[1].toLowerCase()]).trim();
    g[alvo].push(/^\d+(\.\d+)?$/.test(v) ? Number(v) : v);
  }
  return g;
}
function gastoDoTexto(texto) {
  const t = limpar(texto);
  const ch = t.match(/chakra\s*(?:gasto|consumido|usado|custo)\s*:?\s*([\d.]+)(?!\s*%)/i) ?? t.match(/(?:gasto|custo)\s*(?:de\s*)?chakra\s*:?\s*([\d.]+)/i);
  const hp = t.match(/(?:hp|vida)\s*(?:gast[oa]|consumid[oa]|perdid[oa])\s*:?\s*([\d.]+)/i);
  const num = (s) => Number(s.replace(/\./g, ""));
  return { chakra: ch ? num(ch[1]) : null, hp: hp ? num(hp[1]) : null };
}

// ---------- Aspecto ----------
const ASPECTOS = [
  ["kinjutsu", /kinjutsu|shinjutsu|arte proibida|artes proibidas/],
  ["kekkei_genkai", /kekkei|genkai|exclusivo|\bcla\b|\bclan\b|\bclas\b|sabakuton|mokuton|chinoike|uzumaki|uchiha|hyuu?ga|byakugan|sharingan|rinnegan|tenseigan|hyoton|yoton|shouton|bakuton|jinton|jiton|futton|ranton|kemuriton|kinzokuton|shakuton|guraton|zushiton|koton|shikotsumyaku|otsutsuki|kaguya|dojutsu|doujutsu|nara\b|akimichi|inuzuka|aburame|yamanaka|juugo|hozuki|tsuchigumo/],
  ["kenjutsu", /kenjutsu|espada|lamina|katana|\bken\b|arsenal|ferramenta|\bitens?\b|\barma\b|armas|bastao|glaive|\bryu\b|ryu\s*:/],
  ["modo", /modo sabio|sennin|\bsabio\b|modo 2|\bmanto\b|despertar|bijuu|awakening|transforma|\bmodo\b/],
  ["taijutsu", /taijutsu|portoes|portao|rokushiki|ryusui|\bki\b|\bkata\b|chute|\bsoco|punho|kung fu|karate|taekwondo|muay|boxe|capoeira/],
  ["ninjutsu", /ninjutsu|katon|suiton|raiton|doton|fuu?ton|goroton|elemento|liberacao|\bjutsu|dobra/],
];
export const ROTULO_ASPECTO = {
  taijutsu: "Taijutsu", ninjutsu: "Ninjutsu", kekkei_genkai: "Kekkei Genkai / Clã", kenjutsu: "Kenjutsu / Itens",
  modo: "Modos / Transformações", kinjutsu: "Kinjutsu / Shinjutsu",
};
function aspectoDe(fontes) {
  for (const f of fontes) {
    const t = semAcento(f.texto);
    if (!t.trim()) continue;
    for (const [a, re] of ASPECTOS) if (re.test(t)) return { aspecto: a, fonte: f.nome };
  }
  return null;
}
const parteDoRodape = (footer) => limpar(footer ?? "").split(/[•/|]/)[0].replace(/chakra restante.*$/i, "").trim();
const rankDoRodape = (footer) => {
  const m = limpar(footer ?? "").match(/rank\s*[-:]?\s*([A-Za-z]+\+?|-)/i);
  return m && m[1] !== "-" ? m[1] : null;
};

// ---------- Sistema / impróprio ----------
const PASTAS_SISTEMA = new Set(["SISTEMA", "STATUS", "LOOT", "RAID", "MISSAO", "HP", "DANO", "DANO EXTRA", "CHAKRA", "DESATIVAR MODOS", "SRYO", "MINIONS", "COISA DO BONECO", "DEFAULT", "AWAKENING", "QUICKTIMES", "JOKENPO", "MOLDES"]);
const RE_SISTEMA_CONTEM = /(add|sub|set|reset|zerar|aplicar)(hp|chakra|ryo|sryo|token|minion|dano|def|contador|status|turno|volts|mel|bolha)|contador|status|^loot|^loja|^informacao/i;
const RE_SISTEMA = /^!?(add|sub|set|reset|somar|subtrair|zerar|aplicar|setar|lb|leaderboard|loja|pagar|adm|admin|raid|loot|missao|status|rst|rs\b|desativar|dm[12gt]?\b|equipar|teste|idteste|narrativa)|contador|setdef|statusbase|mudarcor|^\/\^/i;
const RE_IMPROPRIO = /sexo|\bsex\b|comicu|darorabo|caliente|porn|nude|fleshofmen/i;

// ---------- Discord ----------
const RE_DISCORD = /^https?:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\//i;
const RE_DISCORD_PROXY = /^https?:\/\/images-ext-\d+\.discordapp\.net\/external\/[^/]+\/(?:%3F[^/]*\/)?(https?)\/(.+)$/i;
/** Link de proxy do Discord → link original (recuperável). Link de anexo → expira (sem como baixar). */
function tratarLink(url, registro, onde) {
  if (!url) return null;
  url = url.trim();
  const px = url.match(RE_DISCORD_PROXY);
  if (px) {
    let original = `${px[1]}://${px[2]}`;
    // proxies podem estar aninhados
    while (RE_DISCORD_PROXY.test(original)) { const p2 = original.match(RE_DISCORD_PROXY); original = `${p2[1]}://${p2[2]}`; }
    try { original = decodeURIComponent(original); } catch { /* mantém */ }
    original = original.replace(/\?(width|height|format)=.*$/i, "");
    registro.push({ onde, url, situacao: "proxy", original });
    return original;
  }
  if (RE_DISCORD.test(url)) {
    registro.push({ onde, url, situacao: /[?&]ex=/.test(url) ? "expira" : "anexo" });
    return url;
  }
  if (!/^https?:\/\//i.test(url)) return null;
  return url;
}

// ---------- Leitura ----------
const pastaComandos = pastaDe(entradaComandos);
const arquivos = fs.readdirSync(pastaComandos).filter((f) => f.endsWith(".json")).sort();
const th = entradasThumbs.length ? carregarThumbs(pastaThumbs(entradasThumbs)) : { arquivos: [], porChave: new Map(), porArquivo: new Map(), semApelido: [] };
const docs = arquivos.map((f) => ({ arquivo: f, ...JSON.parse(fs.readFileSync(path.join(pastaComandos, f), "utf8")) }));

// Botões declarados em comandos de texto: id → { token do comando, rótulo }
const botoes = new Map();
for (const d of docs) {
  if (d.ttype === "button") continue;
  for (const c of chamadas(d.code ?? "", "button")) {
    const [rotulo, , id] = argumentos(c.conteudo).map((s) => s?.trim());
    if (id) {
      const k = id.toLowerCase();
      if (!botoes.has(k)) botoes.set(k, []);
      botoes.get(k).push({ token: d.token, rotulo: limpar(rotulo ?? "") });
    }
  }
}

const slug = (s) => normalizar(s).slice(0, 40) || "comando";
const usados = new Set();
const idUnico = (base) => { let id = base, n = 2; while (usados.has(id)) id = `${base}-${n++}`; usados.add(id); return id; };

const linksDiscord = [];

const RE_RAMO_ERRO = /j[aá]\s+(est[aá]\s+)?ativ|n[aã]o\s+(pode|est[aá]\s+ativ|tem\b)|sem\s+chakra|insuficiente|precisa\s+(ativar|estar)|desativad[oa]!/i;
/** Escolhe o trecho que descreve o golpe (para botões com resultado aleatório, o ramo com dano). */
function corpoPrincipal(corpo) {
  const internos = blocosIf(corpo);
  let fora = corpo;
  for (const b of [...internos].reverse()) fora = fora.slice(0, b.ini) + fora.slice(b.fim);
  const temEmbed = (t) => primeira(t, "title") || primeira(t, "description");
  if (primeira(fora, "title")) return { corpo, condicao: null };
  const ramos = internos.flatMap((b) => ramosElse(b.corpo).map((corpoRamo, i) => ({ ...b, corpo: corpoRamo, cond: i ? `não (${b.cond})` : b.cond })));
  const erro = (t) => RE_RAMO_ERRO.test(limpar(primeira(t, "title")?.conteudo ?? "") + " " + (primeira(t, "description")?.conteudo ?? "").slice(0, 300));
  const comTitulo = ramos.filter((b) => temEmbed(b.corpo) && !erro(b.corpo));
  if (!comTitulo.length) return { corpo, condicao: null };
  if (comTitulo.length === 1 && !primeira(fora, "description")) return { corpo: fora + "\n" + comTitulo[0].corpo, condicao: null };
  const escolhido = comTitulo.find((b) => /\$let\[\s*dano\s*;/i.test(b.corpo)) ?? comTitulo.sort((a, b) => b.corpo.length - a.corpo.length)[0];
  return { corpo: fora + "\n" + escolhido.corpo, condicao: comTitulo.length > 1 ? `resultado varia (${comTitulo.length} desfechos); mostrado: ${limpar(escolhido.cond).slice(0, 60)}` : null };
}

function extrairGolpe({ corpo: corpoBruto, varsTopo, chave, extra, nomeMenu, gatilho, comandoId, rotuloBotao, nomeReserva = null }) {
  const revisar = new Set();
  const { corpo, condicao } = corpoPrincipal(corpoBruto);
  const vars = { ...varsTopo, ...lets(corpo) };
  const r = (s) => resolverLets(s, vars);

  const tituloBruto = r(primeira(corpo, "title")?.conteudo ?? "");
  const tituloLimpo = limpar(tituloBruto);
  const emojis = [...new Set((trocarShortcodes(tituloBruto).match(RE_EMOJI) ?? []).filter((e) => !e.startsWith(":")))];
  const tituloSemEmoji = tituloLimpo.replace(RE_EMOJI, "").replace(/^[\s\-–:|]+|[\s\-–:|]+$/g, "").replace(/\s{2,}/g, " ");
  // "RE Taekwondo: Recoiless Baek Rok" → nome do golpe é a parte depois do ":" se o menu não disser
  const nome = nomeMenu || rotuloBotao || (tituloSemEmoji.includes(":") ? tituloSemEmoji.split(":").slice(1).join(":").trim() : tituloSemEmoji) || nomeReserva || null;
  if (!nome) revisar.add("sem nome (sem $title e fora do menu)");

  const corRaw = r(primeira(corpo, "color")?.conteudo ?? "").trim();
  const cor = /^#?[0-9a-f]{6}$/i.test(corRaw) ? `#${corRaw.replace("#", "").toLowerCase()}` : null;

  // Dano
  const danoBruto = vars.dano ?? null;
  let dano_base = null, dano_texto = null;
  if (danoBruto !== null) {
    if (/^\d+(\.\d+)?$/.test(danoBruto.trim())) dano_base = Number(danoBruto);
    else {
      const v = avaliar(danoBruto, vars);
      if (v && !v.usaExtra) dano_base = Math.round(v.valor);
      else {
        const rnd = danoBruto.match(/^\$random\[\s*(\d+)\s*;\s*(\d+)\s*\]$/i);
        dano_texto = rnd ? `${fmt(Number(rnd[1]))} a ${fmt(Number(rnd[2]))} (aleatório)` : limpar(trocarExpressoes(danoBruto, vars, revisar));
      }
    }
  }
  const varsTexto = { ...vars, __dano: dano_base ?? undefined };

  const descBruta = r(primeira(corpo, "description")?.conteudo ?? "");
  const descTexto = trocarExpressoes(descBruta, varsTexto, revisar);
  if (dano_base === null && dano_texto === null) {
    const m = limpar(descTexto).match(/\bdano\b([^:\n]{0,25}):\s*([^\n]{1,40})/i);
    if (m && /\d/.test(m[2])) dano_texto = `${m[1].trim() ? `${m[1].trim()}: ` : ""}${m[2].trim()}`.replace(/^\(|\)$/g, "");
  }

  // Gasto
  const gc = gastosDoCodigo(corpo, vars);
  const gt = gastoDoTexto(descTexto);
  const gasto = { chakra: null, hp: null, outro: null };
  for (const alvo of ["chakra", "hp"]) {
    const vals = [...new Set(gc[alvo])];
    if (vals.length === 1) gasto[alvo] = vals[0];
    else if (vals.length > 1) {
      gasto[alvo] = gt[alvo] !== null && vals.includes(gt[alvo]) ? gt[alvo] : vals[0];
      gasto.outro = `${alvo === "chakra" ? "Chakra" : "HP"} varia conforme o modo: ${vals.map((v) => (typeof v === "number" ? fmt(v) : v)).join(" ou ")}`;
    } else if (gt[alvo] !== null) gasto[alvo] = gt[alvo];
    if (typeof gasto[alvo] === "string") { revisar.add(`gasto de ${alvo} é fórmula: ${gasto[alvo]}`); gasto.outro = `${alvo}: ${limpar(trocarExpressoes(gasto[alvo], varsTexto, revisar))}`; gasto[alvo] = null; }
  }

  const imagem = tratarLink(r(primeira(corpo, "image")?.conteudo ?? "").trim() || null, linksDiscord, `${comandoId} ${chave ?? ""}`.trim());
  const thumb = r(primeira(corpo, "thumbnail")?.conteudo ?? "").trim() || null;
  const footer = r(primeira(corpo, "footer")?.conteudo ?? "");
  const requisitos = chamadas(corpo, "onlyif").map((c) => limpar(argumentos(c.conteudo).slice(1).join(";"))).filter(Boolean);

  const tipo = tipoDoGolpe(nome ?? "", chave, corpo);
  const tags = [...new Set([...buffsDoCodigo(corpo), ...tagsDoTexto(descTexto)])];
  const cooldown = cooldownDoTexto(descTexto);
  const rank = rankDoRodape(footer);

  if (!descBruta.trim()) revisar.add("sem descrição");
  if (!imagem) revisar.add("sem GIF/imagem");
  if (tipo === "Golpe" && dano_base === null && dano_texto === null && /\bdano\s*(dado|causado|efetuado|base|total)?\s*[:=]/i.test(limpar(descTexto))) revisar.add("cita dano mas o valor não está no código");
  if (tipo !== "Passiva" && gasto.chakra === null && gasto.hp === null && !gasto.outro && /chakra gasto|gasto/i.test(descTexto)) revisar.add("cita gasto mas o valor não foi lido");

  const condicoes = [extra ? limpar(extra) : null, condicao].filter(Boolean).join(" · ") || null;
  return {
    numero: chave === null ? null : /^\d+$/.test(chave) ? Number(chave) : chave,
    comando_exemplo: rotuloBotao ? `botão "${rotuloBotao}"` : chave === null ? gatilho : `${gatilho} ${chave}`,
    nome,
    titulo_original: tituloSemEmoji || null,
    emoji: emojis,
    tipo,
    rank,
    cor,
    descricao_html: paraHtml(descTexto),
    secoes: secoes(descTexto),
    dano_base,
    dano_texto,
    dano_nota: dano_base !== null && /danototal/i.test(corpo) ? "× dano extra" : null,
    gasto,
    cooldown,
    gif_url: imagem,
    tags,
    requisitos,
    condicoes,
    _footer: footer,
    _thumb: thumb,
    a_revisar: [...revisar],
  };
}

function nomesDoMenu(desc) {
  const mapa = new Map();
  const linhas = limpar(desc).split("\n").map((l) => l.trim()).filter(Boolean);
  for (let i = 0; i < linhas.length; i++) {
    const m = linhas[i].match(/^!?[^\s(]+(?:\s*\|\s*!?[^\s(]+)*\s+([^\s(]+)\s*(?:\((.+?)\)?)?\s*$/);
    if (!m || !/^!/.test(linhas[i])) continue;
    let nome = m[2]?.replace(/\)$/, "").trim() ?? null;
    if (!nome && /^\(.+\)$/.test(linhas[i + 1] ?? "")) nome = linhas[i + 1].slice(1, -1).trim();
    mapa.set(m[1].toLowerCase(), nome);
  }
  return mapa;
}

const comandos = [];
const sistema = [];
const botoesOrfaos = [];
const porToken = new Map();

for (const d of docs) {
  const code = d.code ?? "";
  const gatilhos = d.ttype === "button" ? [] : (d.tword ?? "").split("|").map((s) => s.trim()).filter(Boolean);
  const principal = gatilhos[0] ?? d.tword ?? d.filename;
  const pasta = (d.folder ?? "").trim();
  const base = {
    arquivo: d.arquivo,
    id: idUnico(slug(d.ttype === "button" ? `botao-${d.tword}` : principal.replace(/^!/, "")) ),
    gatilhos,
    tipo: d.ttype || "desconhecido",
    pasta,
    ativo: d.status !== false,
    nome_arquivo: d.filename,
  };

  // Sistema?
  const nomeNorm = `${d.tword} ${d.filename}`;
  let motivoSistema = null;
  if (!code.trim()) motivoSistema = "código vazio";
  else if (d.ttype === "library" || !d.tword) motivoSistema = "biblioteca/sem gatilho";
  else if (PASTAS_SISTEMA.has(pasta)) motivoSistema = `pasta ${pasta}`;
  else if (RE_SISTEMA.test(d.tword.replace(/^!/, "")) || RE_SISTEMA_CONTEM.test(d.tword.replace(/^!/, ""))) motivoSistema = "gatilho de sistema (add/set/sub/status…)";

  const blocos = blocosIf(code);
  const topo = (() => { let s = code; for (const b of [...blocos].reverse()) s = s.slice(0, b.ini) + s.slice(b.fim); return s; })();
  const varsTopo = lets(topo);
  const blocosGolpe = blocos.map((b) => ({ b, k: chaveDoBloco(b.cond) })).filter((x) => x.k);
  const menu = blocosGolpe.find((x) => x.k.chave === "");
  const menuDesc = menu ? resolverLets(primeira(menu.b.corpo, "description")?.conteudo ?? "", { ...varsTopo, ...lets(menu.b.corpo) }) : "";
  const nomes = nomesDoMenu(menuDesc);

  const golpes = [];
  const comandoId = base.id;
  if (blocosGolpe.some((x) => x.k.chave !== "")) {
    for (const { b, k } of blocosGolpe) {
      if (k.chave === "") continue;
      const corpo = topo.split(/\$if\[/i)[0].includes("$onlyif") ? b.corpo : b.corpo; // $onlyif do topo é lido à parte
      golpes.push(extrairGolpe({ corpo, varsTopo, chave: k.chave.replace(/^\$?/, ""), extra: k.extra, nomeMenu: nomes.get(k.chave.toLowerCase()) ?? null, gatilho: principal, comandoId }));
    }
  } else if (primeira(code, "title") || primeira(code, "description")) {
    const rotuloBotao = d.ttype === "button" ? botoes.get((d.tword ?? "").toLowerCase())?.[0]?.rotulo ?? null : null;
    golpes.push(extrairGolpe({ corpo: code, varsTopo: {}, chave: null, extra: null, nomeMenu: null, gatilho: principal, comandoId, rotuloBotao, nomeReserva: d.filename }));
  }

  // Dados do comando
  const menuTitulo = menu ? limpar(resolverLets(primeira(menu.b.corpo, "title")?.conteudo ?? "", varsTopo)) : null;
  const menuFooter = menu ? resolverLets(primeira(menu.b.corpo, "footer")?.conteudo ?? "", varsTopo) : "";
  const menuCor = menu ? resolverLets(primeira(menu.b.corpo, "color")?.conteudo ?? "", { ...varsTopo, ...lets(menu.b.corpo) }).trim() : "";
  const requisitoTopo = chamadas(topo, "onlyif").map((c) => limpar(argumentos(c.conteudo).slice(1).join(";"))).filter(Boolean);
  const thumbUrl = (resolverLets(varsTopo.thumb ?? "", varsTopo) || (menu && resolverLets(primeira(menu.b.corpo, "thumbnail")?.conteudo ?? "", varsTopo)) || golpes.find((g) => g._thumb)?._thumb || "").trim() || null;
  const footerRef = menuFooter || golpes.find((g) => g._footer)?._footer || "";
  const doTitulo = (t) => {
    if (!t) return null;
    const [antes, ...depois] = t.split(":");
    const resto = depois.join(":").trim();
    return /^(modo\s+)?(ativad|ativo|ativou|liberad|despertad|status)/i.test(antes.trim()) && resto ? resto : antes;
  };
  const nomeEstilo = (menuTitulo || doTitulo(golpes[0]?.titulo_original) || (/^untitled$/i.test(d.filename ?? "") ? null : d.filename) || principal).replace(RE_EMOJI, "").replace(/^[\s\-–:|]+|[\s\-–:|]+$/g, "").trim();
  const requisito = requisitoTopo[0] ?? golpes.find((g) => g.requisitos.length)?.requisitos[0] ?? null;

  const chavesGolpe = blocosGolpe.map((x) => x.k.chave.toLowerCase()).filter(Boolean);
  if (!motivoSistema && chavesGolpe.length && chavesGolpe.every((k) => /^(add|sub|set|reset|remove|zerar|ver|info|menu)$/.test(k))) motivoSistema = "contador (add/sub/set)";
  const temBotao = chamadas(code, "button").length > 0;
  if (!motivoSistema && !golpes.length && !temBotao) motivoSistema = "sem golpe nem menu de botões no código";

  if (motivoSistema && (d.ttype !== "button" || RE_SISTEMA_CONTEM.test(d.tword ?? "") || /^\/\^/.test(d.tword ?? ""))) {
    sistema.push({ ...base, nome: nomeEstilo, motivo: motivoSistema });
    porToken.set(d.token, { sistema: true, id: base.id });
    continue;
  }

  // Aspecto (prioridade: rodapé > requisito > título > gatilho > pasta > thumb)
  const textoDesc = [menuDesc, ...golpes.map((g) => g.secoes.flatMap((s) => s.itens).join(" "))].join(" ");
  const fontesThumb = [
    { nome: "título", texto: nomeEstilo, forte: true },
    { nome: "gatilho", texto: gatilhos.join(" "), forte: true },
    { nome: "rodapé", texto: parteDoRodape(footerRef), forte: true },
    { nome: "pasta", texto: pasta, forte: true },
    { nome: "arquivo", texto: d.filename, forte: true },
    { nome: "descrição", texto: textoDesc, forte: false },
  ];
  const asp = aspectoDe([
    { nome: "rodapé", texto: parteDoRodape(footerRef) },
    { nome: "requisito", texto: requisito ?? "" },
    { nome: "título", texto: nomeEstilo },
    { nome: "gatilho", texto: gatilhos.join(" ").replace(/!/g, " ") },
    { nome: "pasta", texto: pasta },
  ]);
  const icone = escolherThumb(th, fontesThumb, thumbUrl, asp?.aspecto);
  let aspecto = asp?.aspecto ?? null, aspectoFonte = asp?.fonte ?? null;
  // Rodapé genérico "Ninjutsu" mas gatilho/título/pasta de Kekkei Genkai → Kekkei Genkai
  if (aspecto === "ninjutsu" && aspectoFonte === "rodapé") {
    const kg = aspectoDe([
      { nome: "título", texto: nomeEstilo },
      { nome: "gatilho", texto: gatilhos.join(" ").replace(/!/g, " ") },
      { nome: "pasta", texto: pasta },
    ].map((f) => ({ ...f, texto: ASPECTOS.find(([a]) => a === "kekkei_genkai")[1].test(semAcento(f.texto)) ? f.texto : "" })));
    if (kg?.aspecto === "kekkei_genkai") { aspecto = "kekkei_genkai"; aspectoFonte = `${kg.fonte} (rodapé dizia Ninjutsu)`; }
  }
  if (!aspecto && icone) {
    const grupo = icone.arquivo.split("/")[0];
    aspecto = { Ken: "kenjutsu", kkg_thumb: "kekkei_genkai", clan_thumb: "kekkei_genkai", clan_fanmade_thumb: "kekkei_genkai", Taijutsu: "taijutsu", Dobras: "ninjutsu" }[grupo] ?? null;
    if (aspecto) aspectoFonte = "thumb";
  }
  if (!aspecto && golpes.length && golpes.filter((g) => g.tipo === "Modo").length * 2 >= golpes.length) { aspecto = "modo"; aspectoFonte = "tipo dos golpes"; }
  const subAspecto = icone && /^(Ken|kkg_thumb|clan_thumb|clan_fanmade_thumb)\//.test(icone.arquivo)
    ? path.basename(icone.arquivo).replace(/\.[^.]+$/, "").replace(/_(Symbol\w*|Icone|clan_symbol)$/i, "").replace(/\s*\(.*\)\s*$/, "").trim()
    : null;

  const ranks = golpes.map((g) => g.rank).filter(Boolean);
  const ORDEM_RANK = ["E", "D", "C", "B", "A", "S", "SS", "SSS"];
  const valorRank = (r) => { const b = r.toUpperCase().replace(/RYO$/, "").replace(/\+$/, ""); const i = ORDEM_RANK.indexOf(b); return i < 0 ? -1 : i; };
  const rankMax = ranks.sort((a, b) => valorRank(b) - valorRank(a))[0] ?? rankDoRodape(menuFooter) ?? null;

  const revisarCmd = [];
  if (!aspecto) revisarCmd.push("aspecto não identificado");
  else if (aspectoFonte === "pasta" || aspectoFonte === "thumb" || aspectoFonte === "tipo dos golpes") revisarCmd.push(`aspecto deduzido pela ${aspectoFonte}`);
  if (!base.ativo) revisarCmd.push("comando desativado");
  if (RE_IMPROPRIO.test(nomeNorm) || RE_IMPROPRIO.test(nomeEstilo)) revisarCmd.push("nome impróprio ou de piada");
  if (!icone) revisarCmd.push("sem thumb correspondente nas imagens enviadas");

  const cmd = {
    ...base,
    nome_estilo: nomeEstilo,
    icone: icone ? { arquivo: icone.arquivo, origem: icone.origem, ...(icone.conflito ? { conflito_com_link_do_bot: icone.conflito } : {}) } : null,
    icone_bot: thumbUrl ? tratarLink(thumbUrl, linksDiscord, `${base.id} (thumb)`) : null,
    cor: /^#?[0-9a-f]{6}$/i.test(menuCor) ? `#${menuCor.replace("#", "").toLowerCase()}` : golpes.find((g) => g.cor)?.cor ?? null,
    aspecto,
    aspecto_fonte: aspectoFonte,
    sub_aspecto: subAspecto,
    rank_max: rankMax,
    requisito,
    golpes: golpes.map(({ _footer, _thumb, ...g }) => {
      const ga = aspectoDe([{ nome: "rodapé", texto: parteDoRodape(_footer) }]);
      const proprio = _thumb && _thumb !== thumbUrl ? porLinkDoBot(th, _thumb) : null;
      return { ...g, aspecto: ga && ga.aspecto !== aspecto ? ga.aspecto : null, icone: proprio && proprio.arquivo !== icone?.arquivo ? proprio : null };
    }),
    a_revisar: revisarCmd,
  };
  if (d.ttype === "button") cmd._botao = (d.tword ?? "").toLowerCase();
  comandos.push(cmd);
  porToken.set(d.token, { sistema: false, cmd });
}

// Botões: viram golpes do comando que os cria
const finais = [];
for (const c of comandos) {
  if (!c._botao) { finais.push(c); continue; }
  const donos = (botoes.get(c._botao) ?? []).map((b) => ({ ...b, alvo: porToken.get(b.token) })).filter((b) => b.alvo);
  const dono = donos.find((b) => !b.alvo.sistema)?.alvo.cmd;
  if (dono && c.golpes.length) {
    for (const g of c.golpes) {
      dono.golpes.push({ ...g, numero: g.numero ?? `botão ${donos[0].rotulo || c.gatilhos[0] || c._botao}`, a_revisar: [...g.a_revisar, ...(donos.length > 1 ? ["botão usado por mais de um comando"] : [])] });
    }
    continue;
  }
  if (donos.some((b) => b.alvo.sistema)) {
    sistema.push({ arquivo: c.arquivo, id: c.id, gatilhos: [], tipo: "button", pasta: c.pasta, ativo: c.ativo, nome: c.nome_estilo, motivo: "botão de comando de sistema" });
    continue;
  }
  botoesOrfaos.push(c.id);
  delete c._botao;
  c.a_revisar.push("botão sem comando de origem (nenhum $button usa este id)");
  finais.push(c);
}
for (const c of finais) delete c._botao;

// ---------- Saída ----------
fs.mkdirSync(saida, { recursive: true });
const totalGolpes = finais.reduce((n, c) => n + c.golpes.length, 0);
const porAspecto = {};
for (const c of finais) {
  const k = c.aspecto ?? "sem_aspecto";
  porAspecto[k] ??= { comandos: 0, golpes: 0, ativos: 0 };
  porAspecto[k].comandos++;
  porAspecto[k].golpes += c.golpes.length;
  if (c.ativo) porAspecto[k].ativos++;
}
const meta = {
  gerado_em: new Date().toISOString(),
  fonte: path.basename(entradaComandos),
  arquivos_lidos: docs.length,
  comandos: finais.length,
  golpes: totalGolpes,
  sistema: sistema.length,
  por_aspecto: porAspecto,
};
fs.writeFileSync(path.join(saida, "golpes.json"), JSON.stringify({ ...meta, comandos: finais }, null, 2));
fs.writeFileSync(path.join(saida, "sistema.json"), JSON.stringify({ gerado_em: meta.gerado_em, comandos: sistema }, null, 2));

// Thumbs: copia as usadas com nome estável (id do comando) para a pasta de saída
const usadasThumb = new Map();
for (const c of finais) {
  if (c.icone) usadasThumb.set(c.icone.arquivo, [...(usadasThumb.get(c.icone.arquivo) ?? []), c.id]);
  for (const g of c.golpes) if (g.icone) usadasThumb.set(g.icone.arquivo, [...(usadasThumb.get(g.icone.arquivo) ?? []), `${c.id} ${g.numero}`]);
}
const naoUsadas = th.arquivos.filter((a) => !usadasThumb.has(a));

// ---------- Relatório ----------
const L = [];
const linha = (s = "") => L.push(s);
linha("# Relatório do extrator de golpes");
linha();
linha(`Gerado em ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} a partir de \`${meta.fonte}\` (${docs.length} arquivos).`);
linha();
linha(`- Comandos de golpe: **${finais.length}** (${finais.filter((c) => c.ativo).length} ativos), com **${totalGolpes}** golpes.`);
linha(`- Comandos de sistema (fora da wiki): **${sistema.length}**.`);
linha(`- Thumbs enviadas: ${th.arquivos.length}; usadas: ${usadasThumb.size}; sem comando: ${naoUsadas.length}.`);
linha();
linha("## Totais por aspecto");
linha();
linha("| Aspecto | Comandos | Ativos | Golpes |");
linha("| --- | ---: | ---: | ---: |");
for (const [k, v] of Object.entries(porAspecto).sort((a, b) => b[1].golpes - a[1].golpes)) linha(`| ${ROTULO_ASPECTO[k] ?? "Sem aspecto (revisar)"} | ${v.comandos} | ${v.ativos} | ${v.golpes} |`);
linha();

linha("## A revisar");
linha();
const cmdsRevisar = finais.filter((c) => c.a_revisar.length || c.golpes.some((g) => g.a_revisar.length));
linha(`${cmdsRevisar.length} comandos têm algo para conferir. Os motivos mais comuns:`);
linha();
const contagem = {};
for (const c of finais) {
  for (const r of c.a_revisar) contagem[r.replace(/:.*/, "")] = (contagem[r.replace(/:.*/, "")] ?? 0) + 1;
  for (const g of c.golpes) for (const r of g.a_revisar) contagem[`golpe: ${r.replace(/:.*/, "")}`] = (contagem[`golpe: ${r.replace(/:.*/, "")}`] ?? 0) + 1;
}
for (const [k, n] of Object.entries(contagem).sort((a, b) => b[1] - a[1])) linha(`- ${k}: ${n}`);
linha();

const secaoLista = (titulo, itens) => {
  linha(`### ${titulo} (${itens.length})`);
  linha();
  if (!itens.length) linha("Nenhum.");
  for (const i of itens) linha(`- ${i}`);
  linha();
};
const rot = (c) => `\`${c.gatilhos.join(" / ") || c.id}\` ${c.nome_estilo} (pasta ${c.pasta || "—"})`;
secaoLista("Comandos desativados (não publicar)", finais.filter((c) => !c.ativo).map(rot));
secaoLista("Nome impróprio ou de piada (decida se publica)", finais.filter((c) => c.a_revisar.includes("nome impróprio ou de piada")).map(rot));
secaoLista("Aspecto não identificado", finais.filter((c) => !c.aspecto).map(rot));
secaoLista("Aspecto deduzido só pela pasta ou pela thumb", finais.filter((c) => ["pasta", "thumb", "tipo dos golpes"].includes(c.aspecto_fonte)).map((c) => `${rot(c)} → ${ROTULO_ASPECTO[c.aspecto]} (pela ${c.aspecto_fonte})`));
secaoLista("Botões sem comando de origem", finais.filter((c) => c.a_revisar.some((r) => r.startsWith("botão sem"))).map(rot));
secaoLista(
  "Golpes de ataque sem dano no código",
  finais.flatMap((c) => c.golpes.filter((g) => g.a_revisar.includes("cita dano mas o valor não está no código")).map((g) => `${rot(c)}: ${g.comando_exemplo} (${g.nome ?? "sem nome"})`)),
);
secaoLista(
  "Golpes que citam gasto mas o valor não foi lido",
  finais.flatMap((c) => c.golpes.filter((g) => g.a_revisar.includes("cita gasto mas o valor não foi lido")).map((g) => `${rot(c)}: ${g.comando_exemplo} (${g.nome ?? "sem nome"})`)),
);
secaoLista(
  "Golpes sem nome",
  finais.flatMap((c) => c.golpes.filter((g) => !g.nome).map((g) => `${rot(c)}: ${g.comando_exemplo}`)),
);

linha("## Thumbs");
linha();
linha("Regra: o nome no título, gatilho, rodapé ou pasta escolhe a thumb; depois o mesmo arquivo do link do bot; depois o nome na descrição; por último a genérica de Kenjutsu.");
linha();
secaoLista("Comandos sem thumb correspondente", finais.filter((c) => !c.icone).map(rot));
secaoLista("Thumbs enviadas que nenhum comando usou", naoUsadas.map((a) => `\`${a}\``));
secaoLista(
  "Thumbs escolhidas só pela descrição (confira)",
  finais.filter((c) => c.icone?.origem.includes("descrição")).map((c) => `${rot(c)} → \`${c.icone.arquivo}\` (${c.icone.origem})`),
);
secaoLista("Thumbs genéricas de Kenjutsu", finais.filter((c) => c.icone?.origem === "genérica de Kenjutsu").map(rot));
secaoLista(
  "Nome escolheu uma thumb, mas o bot usa outra das suas imagens (decida qual vale)",
  finais.filter((c) => c.icone?.conflito_com_link_do_bot).map((c) => `${rot(c)} → pelo nome: \`${c.icone.arquivo}\`; no bot: \`${c.icone.conflito_com_link_do_bot}\``),
);
secaoLista("Thumbs reconhecidas pela imagem, não pelo nome do arquivo (confirme)", finais.filter((c) => c.icone?.origem.startsWith("identificada pela imagem")).map((c) => `${rot(c)} → \`${c.icone.arquivo}\``));
secaoLista("Golpes com thumb própria (diferente da do estilo)", finais.flatMap((c) => c.golpes.filter((g) => g.icone).map((g) => `${g.comando_exemplo} → \`${g.icone.arquivo}\``)));

linha("## Links do Discord");
linha();
const expira = linksDiscord.filter((l) => l.situacao !== "proxy");
const proxy = linksDiscord.filter((l) => l.situacao === "proxy");
linha(`- **${expira.length}** links de anexo do Discord (\`cdn.discordapp.com\`/\`media.discordapp.net\`). Testamos uma amostra e eles já devolvem **404**: expiraram e não dá para baixar. Eles precisam ser reenviados (ou renovados pelo bot no Discord) antes de ir para o Supabase Storage.`);
linha(`- **${proxy.length}** links de proxy do Discord (\`images-ext\`). O link original foi recuperado e já está no JSON.`);
linha();
const porCmd = {};
for (const l of expira) { const k = l.onde.split(" ")[0]; porCmd[k] = (porCmd[k] ?? 0) + 1; }
linha("Comandos com mais links expirados:");
linha();
for (const [k, n] of Object.entries(porCmd).sort((a, b) => b[1] - a[1]).slice(0, 40)) linha(`- \`${k}\`: ${n}`);
linha();

linha("## Sistema (fora da wiki)");
linha();
const porMotivo = {};
for (const s of sistema) (porMotivo[s.motivo] ??= []).push(s.gatilhos[0] ?? s.id);
for (const [m, l] of Object.entries(porMotivo).sort((a, b) => b[1].length - a[1].length)) linha(`- **${m}** (${l.length}): ${l.slice(0, 30).join(", ")}${l.length > 30 ? "…" : ""}`);
linha();

fs.writeFileSync(path.join(saida, "relatorio.md"), L.join("\n"));
fs.writeFileSync(path.join(saida, "links-discord.json"), JSON.stringify(linksDiscord, null, 2));
console.log(JSON.stringify(meta, null, 2));
