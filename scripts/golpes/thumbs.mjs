// Thumbs enviadas pelo dono do servidor (PROMPTS/GOLPES/*.zip e IMAGENS/kkg_thumb.zip).
// Regra: o nome que aparece no comando (título, gatilho, rodapé, pasta e, por último, a descrição)
// escolhe a thumb. Ex.: "Katori" em qualquer um desses → thumb do Katori.
// Arquivos sem nome útil ("325_Sem_Titulo.PNG") casam pelo nome do arquivo no link do bot.
import fs from "node:fs";
import path from "node:path";

export const normalizar = (s) =>
  (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");

/** Palavras que identificam cada thumb (já sem acento/espaço). A primeira é a principal.
 *  Mantida à mão para evitar falso positivo: "Katon ryu" não pode casar com Katon comum. */
export const APELIDOS = {
  // Kenjutsu
  "Ken/Ashura ryu": ["asuraryu", "ashuraryu", "asurayu", "laminacarmesim"],
  "Ken/Atomic ken": ["atomicken"],
  "Ken/Chizume ryu": ["chizumeryu", "chizume"],
  "Ken/Doton ryu": ["dotonryu"],
  "Ken/Futon ryu": ["futonryu"],
  "Ken/Gan ryu": ["ganryu"],
  "Ken/Hiten mitsurugi ryu": ["hitenmitsurugi", "hitenryu"],
  "Ken/Ikazushi ryu": ["ikazushiryu", "ikazuchiryu", "ikazuchi"],
  "Ken/Indra ryu": ["indraryu"],
  "Ken/Itoryu": ["itoryu"],
  "Ken/Kagerenjin ryu": ["kagerenjin"],
  "Ken/Kamisatsu ryu": ["kamisatsu"],
  "Ken/Katon ryu": ["katonryu"],
  "Ken/Koryu heiho": ["koryuheiho"],
  "Ken/Niten ganryu": ["nitenganryu"],
  "Ken/Niten ichi ryu": ["nitenichiryu", "nitenichi"],
  "Ken/Nitoryu": ["nitoryu"],
  "Ken/Raiton ryu": ["raitonryu"],
  "Ken/Rogami ryu": ["rogamiryu", "rogami"],
  "Ken/Sanjuurokuryu": ["sanjuurokuryu"],
  "Ken/Santoryu": ["santoryu"],
  "Ken/Saru no Ranbu": ["sarunoranbu", "ranbu"],
  "Ken/Senko no flash": ["senkonoflash", "senko"],
  "Ken/Shichitoryu": ["shichitoryu"],
  "Ken/Shin’en tsuki ryu": ["shinentsuki"],
  "Ken/Suiton ryu": ["suitonryu"],
  "Ken/Tenshin shoten katori shinto ryu": ["katori"],
  "Ken/Tetsu no ken": ["tetsunoken", "tetsuno", "metalbat"],
  "Ken/Yagyu shinkage ryu": ["yagyushinkage", "yagyu"],
  "Ken/Yomi no ken": ["yominoken"],
  // Kekkei Genkai (gatilho do bot ou nome em português usado no título)
  "kkg_thumb/Bakuton": ["bakuton"],
  "kkg_thumb/Futton": ["futton", "vapor"],
  "kkg_thumb/Gekiton": ["gekiton"],
  "kkg_thumb/Guraton": ["guraton", "guragan"],
  "kkg_thumb/Haton": ["haton"],
  "kkg_thumb/Hyoton": ["hyoton"],
  "kkg_thumb/Jinton": ["jinton"],
  "kkg_thumb/Jiton": ["jiton", "magnetismo"],
  "kkg_thumb/Kamiton": ["kamiton", "papel"],
  "kkg_thumb/Kemuriton": ["kemuriton"],
  "kkg_thumb/Kinzokuton": ["kinzokuton"],
  "kkg_thumb/Kōton": ["koton"],
  "kkg_thumb/Mokuton": ["mokuton"],
  "kkg_thumb/Nogyo ( Liberação de Plantas)": ["liberacaodeplantas"],
  "kkg_thumb/Ranton": ["ranton"],
  "kkg_thumb/Salmoura": ["salmoura"],
  "kkg_thumb/Shakuton": ["shakuton"],
  "kkg_thumb/Shikotsumyaku": ["shikotsumyaku"],
  "kkg_thumb/shouton": ["shouton", "shoton"],
  "kkg_thumb/Taiton": ["taiton"],
  "kkg_thumb/Yoroiton": ["yoroiton"],
  "kkg_thumb/Yoton": ["yoton"],
  "kkg_thumb/Zushiton": ["zushiton", "zushi"],
  // Clãs
  "clan_thumb/Aburame_Symbol": ["aburame"],
  "clan_thumb/Akasuna": ["akasuna"],
  "clan_thumb/Akimichi": ["akimichi"],
  "clan_thumb/Bakurei": ["bakurei"],
  "clan_thumb/Funato": ["funato"],
  "clan_thumb/Haruno_Symbol": ["haruno"],
  "clan_thumb/Hatake_Symbol": ["hatake"],
  "clan_thumb/Hebi": ["hebi"],
  "clan_thumb/Hoshigaki": ["hoshigaki"],
  "clan_thumb/Hozuki": ["hozuki", "houzuki"],
  "clan_thumb/Hyuuga": ["hyuuga", "hyuga"],
  "clan_thumb/Iburi": ["iburi"],
  "clan_thumb/Inuzuka_Icone": ["inuzuka"],
  "clan_thumb/Izuno_Symbol": ["izuno"],
  "clan_thumb/Jashin": ["jashin"],
  "clan_thumb/Juugo": ["juugo", "jugo"],
  "clan_thumb/Kagetsu_Symbol": ["kagetsu"],
  "clan_thumb/Kaguya": ["kaguya"],
  "clan_thumb/Kamizuru": ["kamizuru"],
  "clan_thumb/Konihata": ["konihata"],
  "clan_thumb/Kurama": [], // "Kurama" também é a Kyuubi: casar só com confirmação
  "clan_thumb/Lee": [], // "lee" aparece dentro de outras palavras: casar só com confirmação
  "clan_thumb/Momochi_clan_symbol": ["momochi"],
  "clan_thumb/Nara_Symbol": ["nara"],
  "clan_thumb/Otsukisuki": ["otsutsuki", "otsukisuki"],
  "clan_thumb/Sarutobi_Symbol": ["sarutobi"],
  "clan_thumb/Senju_Icone": ["senju"],
  "clan_thumb/Shiin": ["shiin"],
  "clan_thumb/Terumi_SymbolII": ["terumi"],
  "clan_thumb/Tsuchigumo": ["tsuchigumo"],
  "clan_thumb/Uchiha": ["uchiha"],
  "clan_thumb/Uzumaki": ["uzumaki"],
  "clan_thumb/Yamanaka_Symbol": ["yamanaka"],
  "clan_thumb/Yuki_Symbole": [], // "yuki" aparece em muitos nomes: casar só com confirmação
  // Clãs fanmade
  "clan_fanmade_thumb/Dharma": ["dharma"],
  "clan_fanmade_thumb/Getsuga": ["getsuga"],
  "clan_fanmade_thumb/Ikuchi": ["ikuchi"],
  "clan_fanmade_thumb/Kakura": ["kakura"],
  "clan_fanmade_thumb/Kure": ["kure"],
  "clan_fanmade_thumb/mikazushi": ["mikazushi", "mikazuki"],
  "clan_fanmade_thumb/Nogyo": ["nogyo"], // o !nogyo do bot está na pasta CLAN FANMADE
  "clan_fanmade_thumb/Raiju": ["raiju"],
  "clan_fanmade_thumb/tabiki": ["tabiki"],
  "clan_fanmade_thumb/Yamazaki": ["yamazaki"],
  // Genérica: só quando nada mais casou e o comando é de Kenjutsu
  "Ken/Kenjutsu": [], // só quando o título ou o gatilho é exatamente "Kenjutsu" (ver escolherThumb)
  // Dobras: arquivos sem nome; identificadas pelo símbolo do elemento na imagem
  "Dobras/latest 5": ["dobrafogo", "dobra de fogo"],
  "Dobras/latest": ["dobraraio", "dobra de raio"],
  "Dobras/latest 3": ["dobrarterra", "dobraterra", "dobra de terra"],
  "Dobras/latest 4": ["dobrawater", "dobraagua", "dobra de agua"],
  "Dobras/latest 2": ["dobravento", "dobra de vento"],
};
/** Thumbs reconhecidas pela imagem (não pelo nome do arquivo): aparecem no relatório para confirmar. */
export const PELA_IMAGEM = new Set(["Dobras/latest 5", "Dobras/latest", "Dobras/latest 3", "Dobras/latest 4", "Dobras/latest 2"]);

/** Palavras curtas que só valem no título/gatilho/pasta (na descrição dão falso positivo). */
export const SO_FORTE = new Set(["nara", "hebi", "papel", "vapor", "zushi", "senko", "ranbu", "kure", "dharma", "koton"]);

/** Nomes de arquivo genéricos que não servem para casar pelo link. */
const GENERICOS = new Set(["latest", "image", "image2", "images", "300", "81", "284"]);

export function carregarThumbs(pasta) {
  const arquivos = [];
  const andar = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== "__MACOSX") andar(p); }
      else if (/\.(png|webp|svg|jpe?g|gif)$/i.test(e.name) && !e.name.startsWith("._")) arquivos.push(path.relative(pasta, p));
    }
  };
  andar(pasta);
  const porChave = new Map(); // "Ken/Katon ryu" → "Ken/Katon ryu.PNG"
  const porArquivo = new Map(); // "325semtitulo" → "Taijutsu/325_Sem_Titulo.PNG"
  for (const a of arquivos) {
    const semExt = a.replace(/\.[^.]+$/, "");
    porChave.set(semExt, a);
    const base = normalizar(path.basename(semExt));
    if (!GENERICOS.has(base)) porArquivo.set(base, a);
  }
  const semApelido = [...porChave.keys()].filter((k) => !(k in APELIDOS) && !/Sem_Titulo|picsart|^(Taijutsu|Dobras)\//i.test(k));
  return { arquivos, porChave, porArquivo, semApelido };
}

/** Escolhe a thumb do comando. `fontes` em ordem de prioridade: [{ nome, texto, forte }]. */
const semAcento = (x) => (x ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const cacheRe = new Map();
/** "katonryu" casa "Katon Ryu", "katon-ryu" e "!katonryu", mas não "senjutsu" para "senju". */
function reApelido(ap) {
  if (!cacheRe.has(ap)) {
    const corpo = [...ap.replace(/\s+/g, "")].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s\\-_'’.]*");
    cacheRe.set(ap, new RegExp(`(?<![a-z0-9])${corpo}(?![a-z0-9])`));
  }
  return cacheRe.get(ap);
}
export function porLinkDoBot(th, urlBot) {
  if (!urlBot) return null;
  let nome = urlBot.split("?")[0].split("/").pop() ?? "";
  try { nome = decodeURIComponent(nome); } catch { /* mantém */ }
  const base = normalizar(nome.replace(/\.[a-z0-9]+$/i, ""));
  return th.porArquivo.has(base) ? { arquivo: th.porArquivo.get(base), origem: "mesmo arquivo do link do bot" } : null;
}

export function escolherThumb(th, fontes, urlBot, aspecto) {
  // 1) Nome nas fontes fortes (título, gatilho, rodapé, pasta, arquivo)
  // 2) Nome do arquivo no link da thumb do bot (as "Sem_Titulo")
  // 3) Nome na descrição
  // 4) Genérica de Kenjutsu
  const procurar = (forte) => {
    for (const f of fontes.filter((x) => x.forte === forte)) {
      const t = semAcento(f.texto);
      let melhor = null;
      if (forte && (f.nome === "título" || f.nome === "gatilho") && /(?<![a-z0-9])!?kenjutsu(?![a-z0-9])/.test(t) && normalizar(f.texto).replace(/!?ken\b/g, "").length <= 12) {
        melhor = { chave: "Ken/Kenjutsu", ap: "kenjutsu" };
      }
      for (const [chave, aps] of Object.entries(APELIDOS)) {
        for (const ap of aps) {
          if (!forte && SO_FORTE.has(ap)) continue;
          if (ap && reApelido(ap).test(t) && (!melhor || ap.length > melhor.ap.length)) melhor = { chave, ap };
        }
      }
      if (melhor && th.porChave.has(melhor.chave)) return { arquivo: th.porChave.get(melhor.chave), origem: `${PELA_IMAGEM.has(melhor.chave) ? "identificada pela imagem; " : ""}nome "${melhor.ap}" em ${f.nome}` };
    }
    return null;
  };
  const link = porLinkDoBot(th, urlBot);
  const forte = procurar(true);
  if (forte) return link && link.arquivo !== forte.arquivo ? { ...forte, conflito: link.arquivo } : forte;
  if (link) return link;
  const fraco = procurar(false);
  if (fraco) return fraco;
  if (aspecto === "kenjutsu" && th.porChave.has("Ken/Kenjutsu")) return { arquivo: th.porChave.get("Ken/Kenjutsu"), origem: "genérica de Kenjutsu" };
  return null;
}
