import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/sincronizacao.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { atualizarVitrine, mesclarDados } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
);

function item(id, extras = {}) {
  return { id, preco: 10, estoque: 4, ativo: true, ativoCatalogo: true, ...extras };
}

function linha(item_id, quantidade, a_venda = true) {
  return { item_id, valor: "10", quantidade, a_venda };
}

test("atualização de estoque mantém detalhes e referências dos itens intactos", () => {
  const detalhes = [{ nome: "Técnica de teste" }];
  const atual = { itens: [item(1, { tecnicas: detalhes }), item(2)], eventos: [] };
  const novos = atualizarVitrine(atual, [linha(1, 2), linha(2, 4)]);
  assert.equal(novos[0].estoque, 2);
  assert.equal(novos[0].tecnicas, detalhes);
  assert.equal(novos[1], atual.itens[1]);
});

test("estoque não reativa item fora de venda, desativado ou de evento encerrado", () => {
  const atual = {
    itens: [item(1), item(2, { ativoCatalogo: false }), item(3, { eventoId: 5 }), item(4)],
    eventos: [{
      id: "5", habilitado: true, inicioIso: "2000-01-01T00:00:00Z",
      fimIso: "2001-01-01T00:00:00Z", descontoPct: 20,
    }],
  };
  const novos = atualizarVitrine(atual, [linha(1, 10, false), linha(2, 10), linha(3, 10)]);
  assert.deepEqual(novos.map((i) => i.ativo), [false, false, false, false]);
  assert.equal(novos[3].estoque, 0);
  assert.equal(novos[2].descontoEvento, undefined);
});

test("estoque aplica desconto do evento ativo e mantém dados do perfil isolados", () => {
  const inicial = {
    autenticado: true,
    usuarioAtual: { id: "jogador-1", ryo: 15 },
    itens: [item(1, { eventoId: 5, descontoPct: 10 })],
    eventos: [{
      id: "5", habilitado: true, inicioIso: "2000-01-01T00:00:00Z",
      fimIso: "2100-01-01T00:00:00Z", descontoPct: 20,
    }],
  };
  const atualizado = atualizarVitrine(inicial, [linha(1, 2)]);
  assert.equal(atualizado[0].ativo, true);
  assert.equal(atualizado[0].descontoEvento, 20);
  const outraConta = { ...inicial, usuarioAtual: { id: "jogador-2", ryo: 90 } };
  assert.equal(mesclarDados(inicial, outraConta), inicial);
});

test("estoque parcial não zera os itens fora do aviso e trata remoção no item alvo", () => {
  const atual = { itens: [item(1), item(2), item(3)], eventos: [] };
  const novos = atualizarVitrine(atual, [linha(1, 8)], [1, 3]);
  assert.equal(novos[0].estoque, 8);
  assert.equal(novos[1], atual.itens[1]);
  assert.equal(novos[2].estoque, 0);
  assert.equal(novos[2].ativo, false);
});

test("normaliza os IDs de estoque e rejeita chaves inesperadas", async () => {
  const { idsEstoque } = await import(
    `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
  );
  assert.deepEqual(idsEstoque([13, 2, 13]), [2, 13]);
  assert.equal(idsEstoque(Array.from({ length: 65 }, (_, i) => i + 1)), null);
  assert.equal(idsEstoque([0]), null);
  assert.equal(idsEstoque(["13"]), null);
  assert.equal(idsEstoque([Infinity]), null);
});
