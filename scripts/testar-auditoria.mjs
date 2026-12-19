import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/auditoria.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const aud = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
);

test("parsearAcaoAuditoria extrai acao, tabela e alvoId", () => {
  assert.deepEqual(aud.parsearAcaoAuditoria("update em itens #14"), {
    acaoCodigo: "update",
    alvoTabela: "itens",
    alvoId: "14",
  });
  assert.deepEqual(aud.parsearAcaoAuditoria("compra_ryo em compras_ryo #99"), {
    acaoCodigo: "compra_ryo",
    alvoTabela: "compras_ryo",
    alvoId: "99",
  });
  assert.deepEqual(aud.parsearAcaoAuditoria("garganta_aberta em garganta_config"), {
    acaoCodigo: "garganta_aberta",
    alvoTabela: "garganta_config",
    alvoId: null,
  });
});

test("formatarDataHoraAuditoria converte UTC para horário de Brasília (UTC-3, D1)", () => {
  const agora = Date.parse("2026-12-19T13:30:05Z");
  const dt = aud.formatarDataHoraAuditoria("2026-12-19T13:24:05Z", agora);
  assert.equal(dt.data, "19/12/2026");
  assert.equal(dt.hora, "10:24:05");
  assert.equal(dt.completa, "19/12/2026 às 10:24:05 (Brasília)");
  assert.equal(dt.relativa, "há 6 min");
});

test("compra na Loja mostra quem comprou, item, quantidade, valor em S Ryō + S Token e recibo (E2)", () => {
  const analise = aud.analisarMudancaAuditoria({
    acaoCodigo: "compra",
    alvoTabela: "compras",
    alvoId: "482",
    autor: "Naruto",
    dadosAntes: null,
    dadosDepois: {
      item: "Katana Relâmpago",
      quantidade: 2,
      total: 700,
      pago_sryo: 500,
      pago_stoken: 2,
      cupom: "NINJA10",
      codigo: "SW3-AB12",
    },
  });
  assert.equal(analise.modo, "evento");
  assert.deepEqual(
    analise.destaques.map((d) => [d.rotulo, d.valor]),
    [
      ["Quem comprou", "Naruto"],
      ["Item", "Katana Relâmpago"],
      ["Quantidade", "2x"],
      ["Valor pago", "500 S Ryō + 2 S Token"],
      ["Cupom", "NINJA10"],
      ["Recibo", "SW3-AB12"],
    ],
  );
});

test("compra na Loja de Ryō usa moeda Ryō e não S Ryō (E2)", () => {
  const analise = aud.analisarMudancaAuditoria({
    acaoCodigo: "compra_ryo",
    alvoTabela: "compras_ryo",
    alvoId: "19",
    autor: "Sasuke",
    dadosAntes: null,
    dadosDepois: {
      item: "Pílula de Chakra",
      quantidade: 1,
      total_ryo: 15000,
      codigo: "RYO-77",
    },
  });
  const valorPago = analise.destaques.find((d) => d.rotulo === "Valor pago");
  assert.equal(valorPago?.valor, "15.000 Ryō");
  assert.equal(aud.categoriaVisualAuditoria("compra_ryo", "compras_ryo", "compras").rotulo, "Compra Ryō");
});

test("ajuste de saldo distingue S Ryō, S Token e Ryō do bot com variação +/- (E2)", () => {
  const uuid = "11111111-2222-3333-4444-555555555555";
  const ctx = {
    jogadoresPorId: new Map([[uuid, { nome: "Kakashi", usuario: "kakashi" }]]),
  };

  const sryo = aud.analisarMudancaAuditoria({
    acaoCodigo: "ajuste_ryo",
    alvoTabela: "player_status",
    alvoId: uuid,
    autor: "Matheus",
    dadosAntes: { sryo: 1000 },
    dadosDepois: { sryo: 1500, valor: 500, motivo: "Evento de natal" },
    ctx,
  });
  assert.equal(aud.descreverAcaoAuditoria("ajuste_ryo", "player_status", { sryo: 1000 }, { sryo: 1500 }), "Ajustou saldo de S Ryō");
  assert.equal(sryo.destaques.find((d) => d.rotulo === "Jogador")?.valor, "Kakashi (@kakashi)");
  assert.equal(sryo.destaques.find((d) => d.rotulo === "S Ryō")?.valor, "1.000 → 1.500 S Ryō");
  assert.equal(sryo.destaques.find((d) => d.rotulo === "Variação")?.valor, "+500 S Ryō");

  const ryoBot = aud.analisarMudancaAuditoria({
    acaoCodigo: "ajuste_ryo_bot",
    alvoTabela: "player_vars",
    alvoId: "999888777",
    autor: "Matheus",
    dadosAntes: { ryo: 20000 },
    dadosDepois: { ryo: 15000, motivo: "Correção" },
    ctx,
  });
  assert.equal(ryoBot.destaques.find((d) => d.rotulo === "Ryō")?.valor, "20.000 → 15.000 Ryō");
  assert.equal(ryoBot.destaques.find((d) => d.rotulo === "Variação")?.valor, "-5.000 Ryō");
});

test("edição de item separa campos alterados dos inalterados e ignora updated_at no diff", () => {
  const analise = aud.analisarMudancaAuditoria({
    acaoCodigo: "update",
    alvoTabela: "itens",
    alvoId: "14",
    autor: "Matheus",
    dadosAntes: {
      id: 14,
      nome: "Katana Relâmpago",
      preco: 500,
      estoque: 10,
      ativo: true,
      updated_at: "2026-12-18T10:00:00Z",
    },
    dadosDepois: {
      id: 14,
      nome: "Katana Relâmpago",
      preco: 650,
      estoque: 8,
      ativo: false,
      updated_at: "2026-12-19T12:00:00Z",
    },
  });
  assert.equal(analise.modo, "edicao");
  assert.deepEqual(analise.alteracoes.map((c) => c.chave), ["preco", "estoque", "ativo"]);
  assert.equal(analise.alteracoes[0].antes, "500 S Ryō");
  assert.equal(analise.alteracoes[0].depois, "650 S Ryō");
  assert.equal(analise.alteracoes[0].deltaTexto, "+150 S Ryō");
  assert.equal(analise.alteracoes[1].deltaTexto, "-2");
  assert.equal(analise.alteracoes[2].antes, "Sim");
  assert.equal(analise.alteracoes[2].depois, "Não");
  assert.ok(analise.inalterados.some((c) => c.chave === "nome"));
  // Campo técnico não aparece em lugar nenhum.
  const todos = [...analise.alteracoes, ...analise.inalterados, ...analise.registrados].map((c) => c.chave);
  assert.ok(!todos.includes("updated_at") && !todos.includes("id"));
});

test("exclusão mostra como era antes e gerarResumoTextoAuditoria inclui data, autor e diff", () => {
  const analise = aud.analisarMudancaAuditoria({
    acaoCodigo: "garganta_item_arquivado",
    alvoTabela: "garganta_itens",
    alvoId: "3",
    autor: "Matheus",
    dadosAntes: { nome: "Orbe Sombrio", moeda: "stoken", preco: 5 },
    dadosDepois: null,
  });
  assert.equal(analise.modo, "exclusao");
  assert.equal(analise.removidos.find((c) => c.chave === "preco")?.valor, "5 S Token");

  const texto = aud.gerarResumoTextoAuditoria({
    id: "901",
    dataHora: "19/12/2026 às 10:24:05 (Brasília)",
    autor: "Matheus",
    tituloAcao: "Arquivou item na Garganta",
    alvo: "Orbe Sombrio (#3)",
    analise,
  });
  assert.match(texto, /\[Auditoria SW3 #901\] Arquivou item na Garganta/);
  assert.match(texto, /Quando: 19\/12\/2026 às 10:24:05 \(Brasília\)/);
  assert.match(texto, /Preço: 5 S Token/);
});

const linha = (extra) => ({
  id: "1", horario: "", criadoEmIso: "2026-12-19T21:12:40Z", staff: "Matheus", staffCargo: "admin", acao: extra.acaoCodigo,
  tipo: "item", local: "painel", alvoTabela: null, alvoId: "1", ...extra,
});

test("cartão da compra: frase, moeda certa, cupom e situação", () => {
  const compra = (estornadas) => linha({
    staff: "Kaito", jogador: "Kaito", acaoCodigo: "compra", alvoTabela: "compras", local: "loja",
    depois: { item: "Kunai Explosiva", quantidade: 2, cupom: "NINJA10" },
    compra: { quantidade: 2, estornadas, sryo: 300, stoken: 0, codigo: "13B8A0", imagem: null },
  });
  const c = aud.montarCartaoAuditoria(compra(0));
  assert.equal(c.titulo, "Compra · Loja de S Ryō");
  assert.equal(c.frase, "Kaito comprou 2x Kunai Explosiva");
  assert.deepEqual(c.linhas, ["Pagou 300 S Ryō · Cupom: NINJA10 · Código: 13B8A0"]);
  assert.equal(c.situacao.rotulo, "Normal");
  assert.equal(aud.montarCartaoAuditoria(compra(1)).situacao.rotulo, "Estornada em parte (1 de 2)");
  assert.equal(aud.montarCartaoAuditoria(compra(2)).situacao.rotulo, "Estornada");
  assert.equal(aud.textoPago(300, 2), "300 S Ryō + 2 S Token");
  assert.equal(aud.textoPago(null, null, 50), "50 Ryō");
});

test("cartão da edição: só o que mudou, em português", () => {
  const c = aud.montarCartaoAuditoria(linha({
    acaoCodigo: "update", alvoTabela: "itens", antes: { nome: "Kunai Explosiva", preco: 200, estoque: 10, updated_at: "x" },
    depois: { nome: "Kunai Explosiva", preco: 150, estoque: 25, updated_at: "y" },
  }));
  assert.equal(c.titulo, "Item editado · Painel › Itens");
  assert.equal(c.frase, "Matheus alterou Kunai Explosiva");
  assert.deepEqual(c.mudancas.map((m) => `${m.rotulo}: ${m.antes} → ${m.depois}`), ["Preço: 200 S Ryō → 150 S Ryō", "Estoque: 10 → 25"]);
});

test("registro antigo sem estado anterior avisa em vez de inventar", () => {
  const c = aud.montarCartaoAuditoria(linha({ acaoCodigo: "update", alvoTabela: "itens", antes: null, depois: { nome: "Katana", preco: 9 } }));
  assert.equal(c.semAnterior, true);
  assert.equal(c.mudancas.length, 0);
  assert.equal(aud.linhaCsvAuditoria(linha({ acaoCodigo: "update", alvoTabela: "itens", depois: { preco: 9 } }))[9], "Valor anterior não registrado");
});

test("lista, prêmio e objeto nunca viram JSON", () => {
  for (const v of [[{ tipo: "xp", valor: 10000 }, { nome: "Kunai", qtd: 2 }], { a: { b: [1, { c: true }] } }, [], {}]) {
    assert.doesNotMatch(aud.formatarValorCampoAuditoria("qualquer", v), /[{}[\]"]/);
  }
  assert.equal(aud.formatarValorCampoAuditoria("recompensas_extras", [{ tipo: "xp", valor: 10000 }]), "10.000 XP");
});

test("CSV tem uma célula por coluna do cabeçalho", () => {
  const l = aud.linhaCsvAuditoria(linha({ acaoCodigo: "update", alvoTabela: "itens", antes: { preco: 1 }, depois: { preco: 2 }, motivo: "erro" }));
  assert.equal(l.length, aud.CABECALHO_CSV_AUDITORIA.length);
  assert.equal(l[1], "18:12:40");
  assert.equal(l[8], "erro");
});

test("imagem aparece pelo nome do arquivo", () => {
  assert.equal(aud.formatarValorCampoAuditoria("imagem_url", "https://x.supabase.co/storage/itens/kunai.png?v=2"), "kunai.png");
  assert.equal(aud.formatarValorCampoAuditoria("imagem_url", "data:image/png;base64,AAAA"), "Imagem enviada");
  assert.equal(aud.formatarValorCampoAuditoria("imagem_url", null), "Vazio");
});

test("lista antiga, sem dados, não afirma valor nenhum", () => {
  const c = aud.montarCartaoAuditoria({ id: "1", horario: "", staff: "Kaito", acao: "compra", acaoCodigo: "compra", alvoTabela: "compras", tipo: "compras" });
  assert.deepEqual([c.linhas, c.mudancas, c.semAnterior, c.situacao], [[], [], false, null]);
});

test("compra com duas moedas não mostra total somado", () => {
  const a = aud.analisarMudancaAuditoria({
    acaoCodigo: "compra", alvoTabela: "compras", alvoId: "1", autor: "Kaito", dadosAntes: null,
    dadosDepois: { item: "Kunai", total: 450, pago_sryo: 446, pago_stoken: 4 },
  });
  assert.ok(!a.registrados.some((c) => c.chave === "total"));
});
