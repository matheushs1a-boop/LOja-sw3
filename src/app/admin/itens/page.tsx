"use client";

import { useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import { TabelaAdmin } from "@/components/TabelaAdmin";
import type { ColunaTabelaAdmin } from "@/components/TabelaAdmin";
import {
  CATEGORIAS,
  formatarRyo,
  OPCOES_ICONE,
  RARIDADE_LABEL,
  slugDe,
} from "@/lib/format";
import type { Categoria, IconeItemId, ItemLoja, Raridade } from "@/types";

interface ErrosItemForm {
  nome?: string;
  preco?: string;
  estoque?: string;
  desconto?: string;
}

export default function AdminItensPage() {
  const { itens, salvarItemMock } = useApp();
  const [sheetAberto, setSheetAberto] = useState(false);
  const [editando, setEditando] = useState<ItemLoja | null>(null);

  const [nome, setNome] = useState("");
  const [categoria, setCategoria] = useState<Categoria>("Armas");
  const [raridade, setRaridade] = useState<Raridade>("comum");
  const [preco, setPreco] = useState("500");
  const [estoque, setEstoque] = useState("10");
  const [descontoEvento, setDescontoEvento] = useState("");
  const [icone, setIcone] = useState<IconeItemId>("kunai");
  const [descricao, setDescricao] = useState("");
  const [erros, setErros] = useState<ErrosItemForm>({});

  const abrirNovo = () => {
    setEditando(null);
    setNome("");
    setCategoria("Armas");
    setRaridade("comum");
    setPreco("500");
    setEstoque("10");
    setDescontoEvento("");
    setIcone("kunai");
    setDescricao("");
    setErros({});
    setSheetAberto(true);
  };

  const abrirEdicao = (item: ItemLoja) => {
    setEditando(item);
    setNome(item.nome);
    setCategoria(item.categoria);
    setRaridade(item.raridade);
    setPreco(String(item.preco));
    setEstoque(item.estoque === null ? "" : String(item.estoque));
    setDescontoEvento(item.descontoEvento ? String(item.descontoEvento) : "");
    setIcone(item.icone);
    setDescricao(item.descricao);
    setErros({});
    setSheetAberto(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const proxErros: ErrosItemForm = {};
    const precoNum = parseInt(preco, 10);
    const estoqueVazio = estoque.trim() === "";
    const estoqueNum = estoqueVazio ? null : parseInt(estoque, 10);
    const descontoNum = descontoEvento ? parseInt(descontoEvento, 10) : 0;

    if (nome.trim().length < 2)
      proxErros.nome = "Informe o nome do item (mín. 2 caracteres).";
    if (!Number.isFinite(precoNum) || precoNum <= 0) {
      proxErros.preco = "Informe um preço maior que zero.";
    }
    if (
      estoqueNum !== null &&
      (!Number.isFinite(estoqueNum) || estoqueNum < 0)
    ) {
      proxErros.estoque = "O estoque não pode ser negativo (vazio = ilimitado).";
    }
    if (!Number.isFinite(descontoNum) || descontoNum < 0 || descontoNum > 90) {
      proxErros.desconto = "O desconto deve ficar entre 0% e 90%.";
    }

    if (
      proxErros.nome ||
      proxErros.preco ||
      proxErros.estoque ||
      proxErros.desconto
    ) {
      setErros(proxErros);
      return;
    }

    salvarItemMock({
      id: editando?.id,
      slug: editando?.slug ?? slugDe(nome),
      nome: nome.trim(),
      categoria,
      raridade,
      preco: precoNum,
      estoque: estoqueNum,
      icone,
      descricao: descricao.trim() || "Item oficial da Loja SW3.",
      descontoEvento: descontoNum > 0 ? descontoNum : undefined,
      ativo: true,
    });
    setSheetAberto(false);
  };

  const colunas: ColunaTabelaAdmin<ItemLoja>[] = [
    {
      chave: "item",
      titulo: "Item",
      renderizar: (i) => (
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span
            className="irow-ic"
            style={{ "--rc": `var(--${i.raridade})` } as CSSProperties}
          >
            <SwIcon name={i.icone} className="i" />
          </span>
          <div>
            <b>{i.nome}</b>
            <small style={{ display: "block", color: "var(--txt-3)" }}>
              {i.categoria}, {RARIDADE_LABEL[i.raridade].toLowerCase()}
            </small>
          </div>
        </div>
      ),
    },
    {
      chave: "preco",
      titulo: "Preço",
      alinhamento: "right",
      renderizar: (i) => (
        <div style={{ fontVariantNumeric: "tabular-nums" }}>
          <b>両 {formatarRyo(i.preco)}</b>
          {i.descontoEvento ? (
            <small style={{ display: "block", color: "var(--gold)" }}>
              −{i.descontoEvento}% no evento
            </small>
          ) : null}
        </div>
      ),
    },
    {
      chave: "estoque",
      titulo: "Estoque",
      alinhamento: "right",
      renderizar: (i) => (
        <span
          style={{
            color: i.estoque === 0 ? "var(--err)" : "var(--txt-2)",
            fontWeight: i.estoque === 0 ? 700 : 400,
          }}
        >
          {i.estoque === null
            ? "Ilimitado"
            : i.estoque === 0
              ? "Esgotado"
              : `${i.estoque} un.`}
        </span>
      ),
    },
  ];

  return (
    <>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          marginBottom: 12,
          flexWrap: "wrap",
        }}
      >
        <p className="note-s">Toque em um item da tabela para editar.</p>
        <button type="button" className="btn sm" onClick={abrirNovo}>
          <NarutoText>Novo item</NarutoText>
        </button>
      </div>

      <TabelaAdmin
        caption="Catálogo de itens da Loja SW3"
        colunas={colunas}
        linhas={itens}
        getRowKey={(i) => i.id}
        onClickLinha={abrirEdicao}
        vazioTitulo="Nenhum item cadastrado"
        vazioDescricao="Use o botão acima para adicionar o primeiro item."
      />

      <BottomSheet
        aberto={sheetAberto}
        tituloId="editorItemTitulo"
        onFechar={() => setSheetAberto(false)}
      >
        <h2 id="editorItemTitulo" style={{ marginBottom: 14 }}>
          <NarutoText>{editando ? "Editar item" : "Novo item"}</NarutoText>
        </h2>

        <form className="form" onSubmit={handleSubmit} noValidate>
          <label htmlFor="item-nome">
            Nome do item
            <input
              id="item-nome"
              data-focus=""
              maxLength={60}
              placeholder="Ex.: Katana da névoa"
              value={nome}
              aria-invalid={erros.nome ? "true" : undefined}
              aria-describedby={erros.nome ? "erro-item-nome" : undefined}
              onChange={(e) => {
                setNome(e.target.value);
                if (erros.nome) setErros((p) => ({ ...p, nome: undefined }));
              }}
            />
            {erros.nome ? (
              <span id="erro-item-nome" className="field-err" role="alert">
                {erros.nome}
              </span>
            ) : null}
          </label>

          <div className="form-row">
            <label htmlFor="item-cat">
              Categoria
              <select
                id="item-cat"
                value={categoria}
                onChange={(e) => setCategoria(e.target.value as Categoria)}
              >
                {CATEGORIAS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label htmlFor="item-rar">
              Raridade
              <select
                id="item-rar"
                value={raridade}
                onChange={(e) => setRaridade(e.target.value as Raridade)}
              >
                {(Object.entries(RARIDADE_LABEL) as [Raridade, string][]).map(
                  ([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ),
                )}
              </select>
            </label>
          </div>

          <div className="form-row">
            <label htmlFor="item-preco">
              Preço (Ryō)
              <input
                id="item-preco"
                type="number"
                inputMode="numeric"
                min={1}
                value={preco}
                aria-invalid={erros.preco ? "true" : undefined}
                aria-describedby={erros.preco ? "erro-item-preco" : undefined}
                onChange={(e) => {
                  setPreco(e.target.value);
                  if (erros.preco)
                    setErros((p) => ({ ...p, preco: undefined }));
                }}
              />
              {erros.preco ? (
                <span id="erro-item-preco" className="field-err" role="alert">
                  {erros.preco}
                </span>
              ) : null}
            </label>

            <label htmlFor="item-estoque">
              Estoque
              <input
                id="item-estoque"
                type="number"
                inputMode="numeric"
                min={0}
                value={estoque}
                aria-invalid={erros.estoque ? "true" : undefined}
                aria-describedby={
                  erros.estoque ? "erro-item-estoque" : undefined
                }
                onChange={(e) => {
                  setEstoque(e.target.value);
                  if (erros.estoque)
                    setErros((p) => ({ ...p, estoque: undefined }));
                }}
              />
              {erros.estoque ? (
                <span id="erro-item-estoque" className="field-err" role="alert">
                  {erros.estoque}
                </span>
              ) : null}
            </label>
          </div>

          <div className="form-row">
            <label htmlFor="item-icone">
              Ícone
              <select
                id="item-icone"
                value={icone}
                onChange={(e) => setIcone(e.target.value as IconeItemId)}
              >
                {OPCOES_ICONE.map((op) => (
                  <option key={op.id} value={op.id}>
                    {op.label}
                  </option>
                ))}
              </select>
            </label>

            <label htmlFor="item-desconto">
              Desconto evento (%)
              <input
                id="item-desconto"
                type="number"
                inputMode="numeric"
                min={0}
                max={90}
                placeholder="0"
                value={descontoEvento}
                aria-invalid={erros.desconto ? "true" : undefined}
                aria-describedby={
                  erros.desconto ? "erro-item-desconto" : undefined
                }
                onChange={(e) => {
                  setDescontoEvento(e.target.value);
                  if (erros.desconto)
                    setErros((p) => ({ ...p, desconto: undefined }));
                }}
              />
              {erros.desconto ? (
                <span
                  id="erro-item-desconto"
                  className="field-err"
                  role="alert"
                >
                  {erros.desconto}
                </span>
              ) : null}
            </label>
          </div>

          <label htmlFor="item-desc">
            Descrição
            <textarea
              id="item-desc"
              rows={3}
              maxLength={240}
              placeholder="Efeitos, requisitos de rank ou regras no RP"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
            />
          </label>

          <div className="acts" style={{ marginTop: 4 }}>
            <button
              type="button"
              className="btn sec"
              onClick={() => setSheetAberto(false)}
            >
              <NarutoText>Cancelar</NarutoText>
            </button>
            <button type="submit" className="btn">
              <NarutoText>
                {editando ? "Salvar alterações" : "Cadastrar item"}
              </NarutoText>
            </button>
          </div>
        </form>
      </BottomSheet>
    </>
  );
}
