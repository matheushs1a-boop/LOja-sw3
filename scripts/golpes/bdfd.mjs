// Leitura do código BDFD (BotDesigner for Discord): blocos $if, chamadas $func[...] e expressões.
// Só lê texto; nunca executa nada do bot.

/** Fim do conteúdo de `$func[` a partir de `ini` (logo após o "["), respeitando colchetes aninhados.
 *  O BDFD aceita colchete sem fechar; se aparecer uma linha começando com outra função de bloco
 *  antes do fechamento, paramos ali e avisamos. */
const PARADAS = /^\s*\$(image|footer|endif|title|color|thumbnail|else|description|onlyif|addfield|author)\b/i;
export function fimDoArgumento(code, ini) {
  let prof = 1;
  for (let i = ini; i < code.length; i++) {
    const c = code[i];
    if (c === "[") prof++;
    else if (c === "]") {
      prof--;
      if (prof === 0) return { fim: i, aberto: false };
    } else if (c === "\n" && prof === 1 && PARADAS.test(code.slice(i + 1, i + 40))) {
      return { fim: i, aberto: true };
    }
  }
  return { fim: code.length, aberto: true };
}

/** Todas as chamadas `$nome[...]` (sem diferenciar maiúsculas). */
export function chamadas(code, nome) {
  const out = [];
  const re = new RegExp(`\\$${nome}\\[`, "gi");
  let m;
  while ((m = re.exec(code))) {
    const ini = m.index + m[0].length;
    const { fim, aberto } = fimDoArgumento(code, ini);
    out.push({ conteudo: code.slice(ini, fim), aberto, pos: m.index });
    re.lastIndex = fim;
  }
  return out;
}
export const primeira = (code, nome) => chamadas(code, nome)[0] ?? null;

/** Divide os argumentos de uma chamada por ";" no nível zero. */
export function argumentos(s) {
  const out = [];
  let prof = 0, atual = "";
  for (const c of s) {
    if (c === "[") prof++;
    if (c === "]") prof--;
    if (c === ";" && prof === 0) { out.push(atual); atual = ""; continue; }
    atual += c;
  }
  out.push(atual);
  return out;
}

/** Blocos $if de nível zero: { cond, corpo, ini, fim }. Considera $if/$elseif/$endif aninhados. */
export function blocosIf(code) {
  const re = /\$(if|endif)\b(\[)?/gi;
  const blocos = [];
  let prof = 0, atual = null, m;
  while ((m = re.exec(code))) {
    const tipo = m[1].toLowerCase();
    if (tipo === "if") {
      if (!m[2]) continue;
      const ini = m.index + m[0].length;
      const { fim } = fimDoArgumento(code, ini);
      if (prof === 0) atual = { cond: code.slice(ini, fim), corpoIni: fim + 1, ini: m.index };
      prof++;
      re.lastIndex = fim;
    } else {
      if (prof === 0) continue;
      prof--;
      if (prof === 0 && atual) {
        blocos.push({ cond: atual.cond, corpo: code.slice(atual.corpoIni, m.index), ini: atual.ini, fim: m.index + m[0].length });
        atual = null;
      }
    }
  }
  return blocos;
}

/** Condição de golpe: "$message[1]==N" (ou $tolowercase[$message[1]]==x). Devolve a chave e o resto. */
export function chaveDoBloco(cond) {
  const re = /^\s*(?:\$tolowercase\[)?\$message\[1\]\]?\s*==\s*([^&|]*?)\s*(?:(&&|\|\|)(.*))?$/i;
  const m = cond.match(re);
  if (!m) return null;
  return { chave: m[1].trim(), extra: m[3] ? m[3].trim() : null };
}

/** Variáveis $let do trecho (o último valor vence, como no bot). */
export function lets(code) {
  const v = {};
  for (const c of chamadas(code, "let")) {
    const [k, ...resto] = argumentos(c.conteudo);
    if (k) v[k.trim().toLowerCase()] = resto.join(";").trim();
  }
  return v;
}

/** Troca $thumb, $get[thumb], $cor… pelos valores de $let. */
export function resolverLets(s, vars) {
  if (!s) return s;
  return s
    .replace(/\$get\[([a-z0-9_]+)\]/gi, (t, k) => (k.toLowerCase() in vars && !/dano/.test(k.toLowerCase()) ? vars[k.toLowerCase()] : t))
    .replace(/\$([a-z][a-z0-9_]*)\b(?!\[)/gi, (t, k) => {
      const kk = k.toLowerCase();
      if (/^dano/.test(kk)) return t;
      return kk in vars ? vars[kk] : t;
    });
}

// ---------- Avaliação de expressões numéricas (dano) ----------
// Calcula $round/$divide/$multi/$sum/$sub com o dano base, assumindo dano extra = 1,
// e avisa se a conta usa o dano total (que no bot é multiplicado pelo dano extra).
export function avaliar(expr, vars) {
  let usaExtra = false;
  const num = (s) => {
    s = s.trim();
    if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
    const ns = s.match(/^\$numberseparator\[([\s\S]*)\]$/i);
    if (ns) return num(argumentos(ns[1])[0]);
    const m = s.match(/^\$(round|divide|multi|sum|sub|floor|ceil|truncate)\[([\s\S]*)\]$/i);
    if (m) {
      const a = argumentos(m[2]).map(num);
      if (a.some((x) => x === null || Number.isNaN(x))) return null;
      switch (m[1].toLowerCase()) {
        case "round": return Math.round(a[0]);
        case "floor": return Math.floor(a[0]);
        case "truncate": return Math.trunc(a[0]);
        case "ceil": return Math.ceil(a[0]);
        case "divide": return a.reduce((x, y) => x / y);
        case "multi": return a.reduce((x, y) => x * y);
        case "sum": return a.reduce((x, y) => x + y);
        case "sub": return a.reduce((x, y) => x - y);
      }
    }
    const g = s.match(/^\$(?:get\[)?([a-z0-9_]+)\]?$/i);
    if (g) {
      const k = g[1].toLowerCase();
      if (k === "danototal") { usaExtra = true; return vars.__dano ?? null; }
      if (k in vars) return num(vars[k]);
    }
    if (/^\$getuservar\[danoextra\]$/i.test(s)) { usaExtra = true; return 1; }
    return null;
  };
  const v = num(expr);
  return v === null ? null : { valor: v, usaExtra };
}

/** Divide o corpo de um $if em [ramo do if, ramo do $else] (só o $else do nível zero). */
export function ramosElse(corpo) {
  const re = /\$(if|endif|else)\b(\[)?/gi;
  let prof = 0, m;
  while ((m = re.exec(corpo))) {
    const t = m[1].toLowerCase();
    if (t === "if" && m[2]) prof++;
    else if (t === "endif") prof--;
    else if (t === "else" && prof === 0 && !m[2]) return [corpo.slice(0, m.index), corpo.slice(m.index + m[0].length)];
  }
  return [corpo];
}
