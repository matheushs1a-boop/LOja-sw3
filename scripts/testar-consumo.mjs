// Orçamento de consumo do Supabase (Etapa 4 do prompt de otimização, dezembro de 2026).
// Roda com `npm run test:consumo` e precisa passar antes de todo deploy.
// Falha se voltar algum padrão que causou o alarme de 4,31 GB de egress:
// recarga automática da página, atualização com menos de 60 s ou com a aba oculta,
// select("*") novo, cabeçalho de login do proxy aceito do navegador.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { mock, test } from "node:test";
import ts from "typescript";

const RAIZ = new URL("..", import.meta.url).pathname;
const SRC = join(RAIZ, "src");

function arquivos(dir) {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) return arquivos(caminho);
    return /\.(ts|tsx)$/.test(nome) ? [caminho] : [];
  });
}
const FONTES = arquivos(SRC).map((caminho) => ({ caminho: relative(RAIZ, caminho), texto: readFileSync(caminho, "utf8") }));
const ler = (rel) => readFileSync(join(RAIZ, rel), "utf8");

async function importarTs(rel) {
  const { outputText } = ts.transpileModule(ler(rel), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}

// ---------------------------------------------------------------- cenários (c), (d), (e)
function ambienteFalso() {
  const ouvintes = new Map();
  const doc = {
    visibilityState: "visible",
    addEventListener: (t, f) => ouvintes.set(t, [...(ouvintes.get(t) ?? []), f]),
    removeEventListener: (t, f) => ouvintes.set(t, (ouvintes.get(t) ?? []).filter((g) => g !== f)),
  };
  globalThis.document = doc;
  globalThis.window = globalThis;
  return {
    ocultar() { doc.visibilityState = "hidden"; (ouvintes.get("visibilitychange") ?? []).forEach((f) => f()); },
    mostrar() { doc.visibilityState = "visible"; (ouvintes.get("visibilitychange") ?? []).forEach((f) => f()); },
  };
}

test("(c) painel parado e visível: no máximo 1 leitura por minuto", async () => {
  mock.timers.enable({ apis: ["setInterval", "Date"] });
  try {
    ambienteFalso();
    const { atualizarPeriodicamente } = await importarTs("src/lib/atualizacao-periodica.ts");
    let leituras = 0;
    const desligar = atualizarPeriodicamente(() => { leituras++; }, 15_000); // pede 15 s: sobe para 60 s
    for (let s = 0; s < 300; s++) mock.timers.tick(1_000);
    desligar();
    assert.ok(leituras <= 6, `5 min visível fez ${leituras} leituras (limite 6)`);
  } finally {
    mock.timers.reset();
  }
});

test("(d) aba oculta por 5 min: 0 leituras", async () => {
  mock.timers.enable({ apis: ["setInterval", "Date"] });
  try {
    const amb = ambienteFalso();
    const { atualizarPeriodicamente } = await importarTs("src/lib/atualizacao-periodica.ts");
    let leituras = 0;
    const desligar = atualizarPeriodicamente(() => { leituras++; }, 60_000, { imediato: false });
    amb.ocultar();
    for (let s = 0; s < 300; s++) mock.timers.tick(1_000);
    desligar();
    assert.equal(leituras, 0);
  } finally {
    mock.timers.reset();
  }
});

test("(e) voltar à aba depois de 10 s não lê; depois de 2 min lê uma vez", async () => {
  mock.timers.enable({ apis: ["setInterval", "Date"] });
  try {
    const amb = ambienteFalso();
    const { atualizarPeriodicamente } = await importarTs("src/lib/atualizacao-periodica.ts");
    let leituras = 0;
    const desligar = atualizarPeriodicamente(() => { leituras++; }, 60_000);
    assert.equal(leituras, 1);
    amb.ocultar(); mock.timers.tick(10_000); amb.mostrar();
    assert.equal(leituras, 1, "voltar depois de 10 s não pode ler");
    amb.ocultar(); mock.timers.tick(120_000); amb.mostrar();
    assert.equal(leituras, 2, "voltar depois de 2 min lê uma vez");
    desligar();
  } finally {
    mock.timers.reset();
  }
});

// ---------------------------------------------------------------- regras do código
test("nenhuma recarga da página inteira no foco da janela", () => {
  const comFoco = FONTES.filter((f) => /addEventListener\(\s*["']focus["']/.test(f.texto));
  assert.deepEqual(comFoco.map((f) => f.caminho), [], "use visibilitychange com limite de tempo");
  const reload = FONTES.filter((f) => /location\.reload\(/.test(f.texto)).map((f) => f.caminho);
  // Só recargas disparadas por uma ação do jogador (e a troca de versão do site, uma vez).
  const permitidos = new Set([
    "src/lib/versao-nova.ts",          // site publicado de novo: recarrega uma vez para a versão nova
    "src/components/BannerFestival.tsx", // depois de resgatar um cupom
    "src/components/ModalCompra.tsx",    // compra sem resposta (rede caiu): mostra o saldo real
    "src/components/ModalGiro.tsx",      // fechar o modal depois de girar
  ]);
  assert.deepEqual(reload.filter((c) => !permitidos.has(c)), [], "location.reload() novo: precisa de motivo e aprovação");
});

test("volta à aba do AppContext: nada antes de 2 min, página inteira só depois de 15 min", () => {
  const app = ler("src/context/AppContext.tsx");
  assert.match(app, /VOLTA_LEVE_MS = 120_000/);
  assert.match(app, /VOLTA_COMPLETA_MS = 15 \* 60_000/);
  const sinc = ler("src/lib/sincronizacao.ts");
  const intervalo = Number(/INTERVALO_SYNC_MS = ([\d_]+)/.exec(sinc)?.[1].replaceAll("_", ""));
  assert.ok(intervalo >= 60_000, `INTERVALO_SYNC_MS = ${intervalo} (mínimo 60 000)`);
});

test("setInterval que lê dados usa atualizarPeriodicamente", () => {
  // Timers só visuais (relógio, animação, áudio) não leem o banco e ficam de fora.
  const leDados = /Action\(|fetch\(|\.rpc\(|\.from\(|carregar\w+\(/;
  const visuais = new Set([
    "src/components/Countdown.tsx", "src/lib/musica.ts", "src/components/MissoesAtivasLoja.tsx",
    "src/app/missoes/page.tsx", "src/components/garganta/FendaGarganta.tsx", "src/components/garganta/FendaViva.tsx",
    "src/components/garganta/GargantaHorrorLayer.tsx", "src/context/AppContext.tsx",
  ]);
  const suspeitos = FONTES.filter((f) => /setInterval\(/.test(f.texto) && leDados.test(f.texto) && !visuais.has(f.caminho))
    .map((f) => f.caminho);
  assert.deepEqual(suspeitos, [], "troque o setInterval por atualizarPeriodicamente (mín. 60 s, pausa oculta)");
});

test("sem select(\"*\") novo", () => {
  const permitidos = new Set(["src/lib/supabase/bootstrap.ts"]); // garganta_itens: produção sem as colunas da 0048
  const achados = FONTES.filter((f) => /\.select\(\s*["']\*["']\s*\)/.test(f.texto) && !permitidos.has(f.caminho))
    .map((f) => f.caminho);
  assert.deepEqual(achados, [], "selecione só as colunas usadas");
});

test("Realtime da Garganta só relê itens para quem está dentro dela", () => {
  const app = ler("src/context/AppContext.tsx");
  assert.match(app, /if \(!precisaItensGargantaRef\.current\) \{\s*itensGargantaDesatualizadosRef\.current = true;/);
});

test("proxy nunca aceita o cabeçalho de login vindo do navegador", () => {
  const proxy = ler("src/proxy.ts");
  for (const cab of ["CABECALHO_UID", "CABECALHO_EMAIL", "CABECALHO_ASSINATURA"]) {
    assert.match(proxy, new RegExp(`headers\\.delete\\(${cab}\\)`), `proxy precisa apagar ${cab}`);
  }
});

test("assinatura do proxy: sem segredo no isolate ou diferente, não confia", async () => {
  const mod = await importarTs("src/lib/supabase/usuario-proxy.ts");
  delete globalThis.__sw3SegredoProxy;
  assert.equal(mod.assinaturaValida("qualquer"), false);
  const segredo = mod.segredoProxy();
  assert.equal(segredo.length, 64);
  assert.equal(mod.assinaturaValida(segredo), true);
  assert.equal(mod.assinaturaValida(segredo.slice(0, -1) + (segredo.endsWith("0") ? "1" : "0")), false);
  assert.equal(mod.assinaturaValida(null), false);
});

test("sincronização parcial não volta a Garganta à foto do carregamento", () => {
  // Regressão achada na revisão de 11/12: o efeito em [initialData] reaplicava a Garganta a cada
  // compra/estoque, a fenda sumia e quem estava dentro era expulso.
  const app = ler("src/context/AppContext.tsx");
  const efeitos = app.split("useEffect(").slice(1).map((e) => e.slice(0, e.indexOf("}, [") + 40));
  const doInitialData = efeitos.find((e) => /\}, \[initialData\]\);/.test(e));
  assert.ok(doInitialData, "efeito de initialData não encontrado");
  assert.doesNotMatch(doInitialData, /setGarganta(Config|Itens)\(/);
  assert.match(app, /\}, \[gargantaServidor\]\);/);
});

// Regressões de 11/12: uma publicação feita de pasta antiga tirou estas três coisas do ar.
test("Modo Staff começa ligado para quem é staff", () => {
  const app = ler("src/context/AppContext.tsx");
  assert.match(app, /\[modoStaffLigado, setModoStaffLigado\] = useState\(true\)/);
});

test("Novo anúncio abre a página /mural/novo", () => {
  assert.match(ler("src/app/mural/MuralCliente.tsx"), /<Link href="\/mural\/novo"/);
  assert.ok(statSync(join(SRC, "app/mural/novo/page.tsx")).isFile());
});

test("a rotina agendada das imagens do mural continua no Worker", () => {
  assert.match(ler("wrangler.jsonc"), /"main": "worker-sw3\.mjs"/);
  assert.match(ler("wrangler.jsonc"), /"crons": \[/);
});
