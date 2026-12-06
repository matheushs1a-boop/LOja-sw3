import type { CorTemaHex, ModoTema, NivelAdaptacao, PreferenciasTema } from "@/types";
import { gerarPaleta, normalizarCorHex, normalizarNivel } from "@/lib/tema/paleta";

// Padrão Ninja Trinity (migration 20261128000007_tema_trinity_padrao.sql)
export const TEMA_PADRAO: PreferenciasTema = {
  mode: "claro",
  cor: "#F4641E",
  nivel: "harmonica",
  kana: true,
};

export const NIVEIS_ADAPTACAO: { id: NivelAdaptacao; label: string; descricao: string }[] = [
  { id: "sutil", label: "Sutil", descricao: "A cor muda botões, filtros, abas e detalhes principais." },
  { id: "harmonica", label: "Harmônica", descricao: "Adapta também topo, títulos, retícula, mural, rodapé e fundo noturno." },
  { id: "imersiva", label: "Imersiva", descricao: "Tinge todo o ambiente com a cor escolhida mantendo contraste WCAG AA." },
];

export const MODOS_TEMA: {
  id: ModoTema;
  label: string;
  descricao: string;
}[] = [
  {
    id: "claro",
    label: "Claro",
    descricao: "Papel mangá claro com tinta nítida e adaptação de cor.",
  },
  {
    id: "escuro",
    label: "Escuro",
    descricao: "Obsidiana noturna de alto contraste com bordas iluminadas.",
  },
  {
    id: "sistema",
    label: "Sistema",
    descricao: "Acompanha automaticamente o tema do aparelho.",
  },
];

// Atalhos na ordem exata do protótipo loja-sw3.html
export const CORES_ATALHO: {
  id: string;
  label: string;
  hex: CorTemaHex;
}[] = [
  { id: "trinity", label: "Laranja Trinity", hex: "#F4641E" },
  { id: "redemoinho", label: "Azul redemoinho", hex: "#0A64C3" },
  { id: "torii", label: "Torii carmesim", hex: "#B83227" },
  { id: "pergaminho", label: "Pergaminho", hex: "#4F6D63" },
  { id: "vermelho", label: "Sharingan", hex: "#D72F2A" },
  { id: "verde", label: "Esmeralda", hex: "#1FA35B" },
  { id: "ciano", label: "Ciano relâmpago", hex: "#0EA5B7" },
  { id: "azul", label: "Azul real", hex: "#2F7BEA" },
  { id: "indigo", label: "Índigo noturno", hex: "#525CEB" },
  { id: "roxo", label: "Roxo Rinne", hex: "#8B4FE6" },
  { id: "rosa", label: "Rosa Sakura", hex: "#E0457B" },
  { id: "dourado", label: "Dourado Hokage", hex: "#D99B16" },
  { id: "ambar", label: "Âmbar fogo", hex: "#E5761A" },
  { id: "grafite", label: "Grafite ANBU", hex: "#64748B" },
];

const MODOS_VALIDOS = new Set<string>(MODOS_TEMA.map((m) => m.id));
const COOKIE_NAME = "sw3-tema";
const CHAVE_ULTIMO = "sw3:tema:ultimo";

export function chaveTemaUsuario(usuarioId: string): string {
  return `sw3:tema:${usuarioId}`;
}

export function resolverModoEfetivo(mode: ModoTema): "escuro" | "claro" {
  if (mode === "claro") return "claro";
  if (mode === "escuro") return "escuro";
  if (typeof window !== "undefined") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "escuro"
      : "claro";
  }
  return "claro";
}

export function lerTemaCookieBrowser(): PreferenciasTema | null {
  if (typeof document === "undefined") return null;
  try {
    const raw = document.cookie
      .split("; ")
      .find((x) => x.startsWith(`${COOKIE_NAME}=`));
    if (!raw) return null;
    const parsed = JSON.parse(
      decodeURIComponent(raw.slice(COOKIE_NAME.length + 1)),
    ) as { modo?: string; mode?: string; cor?: string; accent?: string; kana?: boolean; nivel?: string };
    const m = parsed.modo ?? parsed.mode;
    const mode: ModoTema =
      m && MODOS_VALIDOS.has(m) ? (m as ModoTema) : TEMA_PADRAO.mode;
    const cor = normalizarCorHex(parsed.cor ?? parsed.accent);
    const kana = parsed.kana !== false;
    return { mode, cor, kana, nivel: normalizarNivel(parsed.nivel) };
  } catch {
    return null;
  }
}

export function lerTemaSalvo(usuarioId: string): PreferenciasTema {
  if (typeof window === "undefined") return TEMA_PADRAO;
  const doCookie = lerTemaCookieBrowser();
  if (doCookie) return doCookie;
  try {
    const bruto =
      window.localStorage.getItem(chaveTemaUsuario(usuarioId)) ??
      window.localStorage.getItem(CHAVE_ULTIMO);
    if (!bruto) return TEMA_PADRAO;
    const parsed = JSON.parse(bruto) as {
      modo?: string;
      mode?: string;
      cor?: string;
      accent?: string;
      kana?: boolean;
      nivel?: string;
    };
    const m = parsed.modo ?? parsed.mode;
    const mode: ModoTema =
      m && MODOS_VALIDOS.has(m) ? (m as ModoTema) : TEMA_PADRAO.mode;
    const cor = normalizarCorHex(parsed.cor ?? parsed.accent);
    const kana = parsed.kana !== false;
    return { mode, cor, kana, nivel: normalizarNivel(parsed.nivel) };
  } catch {
    return TEMA_PADRAO;
  }
}

export function salvarTemaUsuario(
  usuarioId: string,
  prefs: PreferenciasTema,
): void {
  if (typeof window === "undefined") return;
  const payload = {
    modo: prefs.mode,
    cor: normalizarCorHex(prefs.cor),
    nivel: normalizarNivel(prefs.nivel),
    kana: prefs.kana !== false,
  };
  try {
    const json = JSON.stringify(payload);
    window.localStorage.setItem(chaveTemaUsuario(usuarioId), json);
    window.localStorage.setItem(CHAVE_ULTIMO, json);
    document.cookie = `${COOKIE_NAME}=${encodeURIComponent(json)}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // Ignora caso o navegador bloqueie cookies/localStorage
  }
}

export function aplicarTemaNoDocumento(prefs: PreferenciasTema) {
  if (typeof document === "undefined") return null;
  const modoEfetivo = resolverModoEfetivo(prefs.mode);
  const nivel = normalizarNivel(prefs.nivel);
  const paleta = gerarPaleta(prefs.cor, modoEfetivo, nivel);
  const root = document.documentElement;
  root.setAttribute("data-adapt", nivel);
  root.setAttribute("data-mode", modoEfetivo);
  root.classList.toggle("sem-kana", prefs.kana === false);

  for (const [k, v] of Object.entries(paleta)) {
    if (k.startsWith("--")) {
      root.style.setProperty(k, v);
    }
  }

  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (meta) {
    meta.content = paleta["--top-bg"] ?? (modoEfetivo === "escuro" ? "#11131A" : "#F26954");
  }

  return paleta;
}

/**
 * Script inline executado no <head> ANTES da primeira pintura (sem FOUC / sem "piscar"),
 * incluindo cálculo síncrono da paleta SW3Paleta para modo "sistema".
 */
export const SCRIPT_TEMA_PRE_PINTURA = `(function(){try{var cl=function(v,a,b){return Math.min(b,Math.max(a,v))};var h2r=function(h){h=h.replace("#","");return[0,2,4].map(function(i){return parseInt(h.slice(i,i+2),16)})};var r2h=function(c){return"#"+c.map(function(v){return cl(Math.round(v),0,255).toString(16).padStart(2,"0")}).join("").toUpperCase()};var r2hsl=function(c){var r=c[0]/255,g=c[1]/255,b=c[2]/255,M=Math.max(r,g,b),m=Math.min(r,g,b),l=(M+m)/2,h=0,s=0;if(M!==m){var d=M-m;s=l>.5?d/(2-M-m):d/(M+m);h=M===r?(g-b)/d+(g<b?6:0):M===g?(b-r)/d+2:(r-g)/d+4;h*=60}return[h,s*100,l*100]};var hsl2r=function(h,s,l){s/=100;l/=100;var k=function(n){return(n+h/30)%12},a=s*Math.min(l,1-l),f=function(n){return l-a*Math.max(-1,Math.min(k(n)-3,9-k(n),1))};return[f(0)*255,f(8)*255,f(4)*255]};var lum=function(c){var x=c.map(function(v){v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)});return .2126*x[0]+.7152*x[1]+.0722*x[2]};var ctr=function(a,b){var x=lum(h2r(a)),y=lum(h2r(b));return(Math.max(x,y)+.05)/(Math.min(x,y)+.05)};var hsl=function(h,s,l){return r2h(hsl2r(((h%360)+360)%360,cl(s,0,100),cl(l,0,100)))};var aj=function(h,s,l,f,mn,st){for(var i=0;i<70;i++){var c=hsl(h,s,l);if(ctr(c,f)>=mn)return c;l=cl(l+st,3,97)}return hsl(h,s,l)};var ck=document.cookie.split("; ").find(function(x){return x.indexOf("sw3-tema=")===0});var p=ck?JSON.parse(decodeURIComponent(ck.slice(9))):null;if(!p){var u=localStorage.getItem("sw3:tema:ultimo");p=u?JSON.parse(u):{}}var raw=p.modo||p.mode||"claro";var cor=/^#[0-9a-f]{6}$/i.test(p.cor||"")?p.cor.toUpperCase():"#F4641E";var nv=["sutil","harmonica","imersiva"].indexOf(p.nivel)>=0?p.nivel:"harmonica";var m=raw==="sistema"?(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"escuro":"claro"):(raw==="escuro"?"escuro":"claro");var el=document.documentElement;el.setAttribute("data-mode",m);el.setAttribute("data-adapt",nv);el.classList.toggle("sem-kana",p.kana===false);if(raw==="sistema"||!el.style.getPropertyValue("--heading")){var H=r2hsl(h2r(cor)),h=H[0],sEff=cl(H[1],0,96),lB=cl(H[2],32,62);var onA=ctr("#FFFFFF",hsl(h,sEff,lB))>=ctr("#1C120A",hsl(h,sEff,lB))?"#FFFFFF":"#1C120A";for(var i=0;i<45&&ctr(onA,hsl(h,sEff,lB))<4.5;i++)lB=cl(lB+(onA==="#FFFFFF"?-1:1),8,92);var acc=hsl(h,sEff,lB),acc2=hsl(h,sEff,cl(lB+(onA==="#FFFFFF"?-8:8),8,92)),rgb=h2r(acc).join(", "),bg,sf,sf3,pa,ln,ol,sb,tx,tx2,tx3,tb,tt,bb,fb,kb,kt,dc,as,sc;if(m==="escuro"){var sB=nv==="sutil"?Math.min(sEff*.08,7):nv==="imersiva"?Math.min(sEff*.34,30):Math.min(sEff*.2,18),hB=nv==="sutil"?222:h;bg=hsl(hB,sB,7.5);sf=hsl(hB,Math.min(sB+3,34),12.5);pa=hsl(hB,Math.min(sB+4,36),16.5);sf3=hsl(hB,Math.min(sB+5,38),21.5);ol=aj(hB,Math.min(sB+12,38),34,bg,2.8,2);ln=aj(hB,Math.min(sB+8,32),28,sf,1.8,2);sb="#040507";tx="#F6F4EF";tx2="#D4CFC7";tx3="#A39E95";tb=hsl(hB,Math.min(sB+10,38),11);tt="#F6F4EF";bb=hsl(hB,Math.min(sB+12,38),11.5);fb=hsl(hB,Math.min(sB+14,40),10);kb=hsl(h,Math.min(sB+18,46),16);kt="#F6F4EF";dc="rgba("+rgb+", "+(nv==="sutil"?.11:nv==="imersiva"?.25:.17)+")";as=hsl(h,Math.min(sEff*.48,44),20);sc="rgba(4, 5, 8, 0.78)"}else if(nv==="sutil"||(nv==="harmonica"&&cor==="#F4641E")){bg="#FEE8B1";sf="#FFF6DE";pa="#FFF8E6";sf3="#FFF1CD";ln="#E2C08E";ol="#2B1505";sb="#2B1505";tx="#2B1505";tx2="#5B3218";tx3="#6E4A2C";tb="#F26954";tt="#2B1505";bb="#7A2B23";fb="#7A2B23";kb="#FEB557";kt="#2B1505";dc="rgba("+rgb+", 0.25)";as=hsl(h,Math.min(sEff*.62,54),88);sc="rgba(26, 16, 10, 0.50)"}else{var sBa=nv==="imersiva"?Math.min(sEff*.62,54):Math.min(sEff*.44,38);bg=hsl(h,sBa,nv==="imersiva"?87.5:91);sf=hsl(h,Math.min(sBa*.72,34),96);pa=hsl(h,Math.min(sBa*.55,26),98.5);sf3=hsl(h,Math.min(sBa*.85,42),nv==="imersiva"?89.5:93);ln=hsl(h,Math.min(sBa*.65,34),75);ol=hsl(h,Math.min(sEff*.35,28),13);sb=ol;tx=ol;tx2=aj(h,Math.min(sEff*.32,26),27,sf,7,-2);tx3=aj(h,Math.min(sEff*.26,22),36,sf,4.7,-2);var lT=nv==="imersiva"?lB:54,sT=cl(sEff*.86,32,84);tb=hsl(h,sT,lT);tt=ctr("#FFFFFF",tb)>=ctr(ol,tb)?"#FFFFFF":ol;tb=aj(h,sT,lT,tt,4.5,tt==="#FFFFFF"?-2:2);bb=hsl(h,cl(sEff*.52,24,52),27);fb=hsl(h,cl(sEff*.5,22,48),22);kb=hsl(h,cl(sEff*.72,32,76),77);kt=ol;dc="rgba("+rgb+", "+(nv==="imersiva"?.3:.23)+")";as=hsl(h,Math.min(sEff*.62,54),88);sc="rgba(26, 16, 10, 0.50)"}var aL=aj(h,Math.min(sEff,92),72,m==="escuro"?sf:"#2B1505",4.8,2),aT=m==="claro"?aj(h,sEff,Math.min(lB,44),bg,4.5,-2):aL,aB=ctr(acc,pa)>=3?acc:aj(h,sEff,lB,pa,3,m==="claro"?-2:2),hd=m==="escuro"?aj(h,Math.min(sEff,94),68,bg,5.2,2):aj(h,Math.min(sEff,94),cl(lB,36,56),bg,3.1,-2),hs=m==="escuro"?"#040507":ol;var V={"--acc":acc,"--acc-2":acc2,"--acc-l":aL,"--acc-t":aT,"--acc-b":aB,"--acc-soft":as,"--on-acc":onA,"--accent":acc,"--accent-2":acc2,"--accent-rgb":rgb,"--heading":hd,"--heading-stroke":hs,"--bg":bg,"--surface":sf,"--surface-3":sf3,"--paper":pa,"--paper-2":sf3,"--line":ln,"--outline":ol,"--ol":ol,"--sombra":sb,"--text":tx,"--text-2":tx2,"--text-3":tx3,"--txt":tx,"--txt-2":tx2,"--txt-3":tx3,"--top-bg":tb,"--top-text":tt,"--board-bg":bb,"--footer-bg":fb,"--ticket-bg":kb,"--ticket-text":kt,"--dot-color":dc,"--scrim":sc};for(var k in V)el.style.setProperty(k,V[k]);var mt=document.querySelector('meta[name="theme-color"]');if(mt)mt.setAttribute("content",tb)}}catch(e){}})();`;
