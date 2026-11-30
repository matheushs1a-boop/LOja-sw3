"use client";

import { useEffect, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { SwIcon } from "@/components/Icons";
import { TabelaStaff, type ColunaStaff } from "@/components/staff/Tabela";
import {
  CampoBusca,
  CampoSelect,
  Filtros,
  Resultado,
  Selo,
  Vazio,
  contemBusca,
} from "@/components/staff/ui";
import {
  CATEGORIAS,
  formatarRyo,
  OPCOES_ICONE,
  RARIDADE_LABEL,
  slugDe,
} from "@/lib/format";
import { atualizarItemRapidoAction } from "@/app/admin/actions";
import type { Categoria, IconeItemId, ItemLoja, Raridade } from "@/types";

interface ErrosItemForm {
  nome?: string;
  preco?: string;
  estoque?: string;
  desconto?: string;
}

type FiltroEstoque = "todos" | "baixo" | "esgotado" | "oculto";

export default function AdminItensPage() {
  const { modoSupabase, itens, salvarItemMock, mostrarToast } = useApp();
  const params = useSearchParams();
  const router = useRouter();

  const [busca, setBusca] = useState("");
  const [filtroCat, setFiltroCat] = useState<"todas" | Categoria>("todas");
  const [filtroEstoque, setFiltroEstoque] = useState<FiltroEstoque>(() => {
    const e = params.get("estoque");
    return e === "esgotado" || e === "baixo" || e === "oculto" ? e : "todos";
  });

  const [sheetAberto, setSheetAberto] = useState(false);
  const [editando, setEditando] = useState<ItemLoja | null>(null);

  const [nome, setNome] = useState("");
  const [categoria, setCategoria] = useState<Categoria>("Upgrades");
  const [raridade, setRaridade] = useState<Raridade>("comum");
  const [preco, setPreco] = useState("500");
  const [estoque, setEstoque] = useState("10");
  const [descontoEvento, setDescontoEvento] = useState("");
  const [icone, setIcone] = useState<IconeItemId>("kunai");
  const [descricao, setDescricao] = useState("");
  const [erros, setErros] = useState<ErrosItemForm>({});

  const abrirNovo = () => {
    if (modoSupabase) return;
    setEditando(null);
    setNome("");
    setCategoria("Upgrades");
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

  const editarParam = params.get("editar");
  useEffect(() => {
    if (!editarParam) return;
    const alvo = itens.find((i) => String(i.id) === editarParam);
    if (alvo) abrirEdicao(alvo);
  }, [editarParam]); // eslint-disable-line react-hooks/exhaustive-deps

  const fecharSheet = () => {
    setSheetAberto(false);
    if (params.get("editar")) router.replace("/admin/itens", { scroll: false });
  };

  const editarInline = async (
    item: ItemLoja,
    mudanca: { preco?: number; estoque?: number | null; ativo?: boolean },
    rotulo: string,
  ) => {
    const anterior = { preco: item.preco, estoque: item.estoque, ativo: item.ativo ?? true };
    const aplicar = async (vals: { preco: number; estoque: number | null; ativo: boolean }) => {
      if (modoSupabase) {
        const r = await atualizarItemRapidoAction({
          itemId: item.id,
          ativo: vals.ativo,
        });
        if (!r.ok) {
          mostrarToast(r.mensagem, { erro: true });
          return false;
        }
        router.refresh();
        return true;
      }
      salvarItemMock({
        id: item.id,
        slug: item.slug,
        nome: item.nome,
        categoria: item.categoria,
        raridade: item.raridade,
        preco: vals.preco,
        estoque: vals.estoque,
        icone: item.icone,
        descricao: item.descricao,
        descontoEvento: item.descontoEvento,
        ativo: vals.ativo,
      });
      return true;
    };

    const proximo = {
      preco: mudanca.preco !== undefined ? Math.max(0, mudanca.preco) : item.preco,
      estoque: mudanca.estoque !== undefined ? mudanca.estoque : item.estoque,
      ativo: mudanca.ativo !== undefined ? mudanca.ativo : (item.ativo ?? true),
    };
    const ok = await aplicar(proximo);
    if (!ok) return;
    mostrarToast(`${rotulo} atualizado: ${item.nome}`, {
      acao: {
        label: "Desfazer",
        onClick: () => {
          void aplicar(anterior).then((desfeito) => {
            if (desfeito) mostrarToast(`Desfeito: ${item.nome}`);
          });
        },
      },
    });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const proxErros: ErrosItemForm = {};
    const precoNum = modoSupabase && editando ? editando.preco : parseInt(preco, 10);
    const estoqueVazio = estoque.trim() === "";
    const estoqueNum = estoqueVazio ? null : parseInt(estoque, 10);
    const descontoNum = descontoEvento ? parseInt(descontoEvento, 10) : 0;

    if (nome.trim().length < 2)
      proxErros.nome = "Informe o nome do item (mín. 2 caracteres).";
    if (!(modoSupabase && editando) && (!Number.isFinite(precoNum) || precoNum <= 0)) {
      proxErros.preco = "Informe um preço maior que zero.";
    }
    if (
      estoqueNum !== null &&
      (!Number.isFinite(estoqueNum) || estoqueNum < 0)
    ) {
      proxErros.estoque =
        "O estoque não pode ser negativo (vazio = ilimitado).";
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
      ativo: editando?.ativo ?? true,
    });
    fecharSheet();
  };

  const filtrados = itens.filter((i) => {
    if (!contemBusca(busca, i.nome, i.categoria, i.descricao)) return false;
    if (filtroCat !== "todas" && i.categoria !== filtroCat) return false;
    if (filtroEstoque === "esgotado") return i.estoque === 0;
    if (filtroEstoque === "baixo")
      return i.estoque !== null && i.estoque > 0 && i.estoque <= 3;
    if (filtroEstoque === "oculto") return i.ativo === false;
    return true;
  });

  const colunas: ColunaStaff<ItemLoja>[] = [
    {
      chave: "item",
      titulo: "Item",
      ordenar: (a, b) => a.nome.localeCompare(b.nome, "pt-BR"),
      renderizar: (i) => (
        <span className="stf-item-cel" style={{ opacity: i.ativo === false ? 0.55 : 1 }}>
          <span
            className="irow-ic"
            style={{ "--rc": `var(--${i.raridade})` } as CSSProperties}
          >
            <SwIcon name={i.icone} className="i" />
          </span>
          <span className="stf-ninja">
            <b>
              {i.nome}{" "}
              {i.estoque === 0 ? (
                <Selo tom="perigo">Esgotado</Selo>
              ) : i.estoque !== null && i.estoque <= 3 ? (
                <Selo tom="alerta">Baixo</Selo>
              ) : null}
            </b>
            <small>{RARIDADE_LABEL[i.raridade]}</small>
          </span>
        </span>
      ),
    },
    {
      chave: "categoria",
      titulo: "Categoria",
      largura: "10rem",
      ocultarNoCelular: true,
      ordenar: (a, b) => a.categoria.localeCompare(b.categoria, "pt-BR"),
      renderizar: (i) => i.categoria,
    },
    {
      chave: "preco",
      titulo: "Preço (両)",
      alinhamento: "right",
      largura: "8.5rem",
      ordenar: (a, b) => a.preco - b.preco,
      renderizar: (i) => modoSupabase ? (
        <span className="num">{i.preco > 0 ? formatarRyo(i.preco) : "Indisponível"}</span>
      ) : (
        <input
          type="number"
          inputMode="numeric"
          min={0}
          defaultValue={i.preco}
          key={`p-${i.id}-${i.preco}`}
          className="stf-inline-num num"
          aria-label={`Preço de ${i.nome}`}
          onClick={(e) => e.stopPropagation()}
          onBlur={(e) => {
            const v = parseInt(e.target.value, 10);
            if (Number.isFinite(v) && v >= 0 && v !== i.preco) {
              void editarInline(i, { preco: v }, "Preço");
            }
          }}
        />
      ),
    },
    {
      chave: "estoque",
      titulo: "Estoque",
      alinhamento: "right",
      largura: "7.5rem",
      ordenar: (a, b) => (a.estoque ?? 999_999) - (b.estoque ?? 999_999),
      renderizar: (i) => modoSupabase ? (
        <span className="num">{i.estoque === null ? "∞" : i.estoque}</span>
      ) : (
        <input
          type="number"
          inputMode="numeric"
          min={0}
          placeholder="∞"
          defaultValue={i.estoque === null ? "" : i.estoque}
          key={`e-${i.id}-${i.estoque ?? "inf"}`}
          className="stf-inline-num num sm"
          aria-label={`Estoque de ${i.nome} (vazio = ilimitado)`}
          onClick={(e) => e.stopPropagation()}
          onBlur={(e) => {
            const bruto = e.target.value.trim();
            const novo = bruto === "" ? null : Math.max(0, parseInt(bruto, 10) || 0);
            if (novo !== i.estoque) {
              void editarInline(i, { estoque: novo }, "Estoque");
            }
          }}
        />
      ),
    },
    {
      chave: "ativo",
      titulo: "Na loja",
      alinhamento: "right",
      largura: "6.5rem",
      renderizar: (i) => (
        <label className="sw3-alternar" onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            checked={i.ativo !== false}
            aria-label={`Mostrar ${i.nome} na loja`}
            onChange={(e) => void editarInline(i, { ativo: e.target.checked }, "Visibilidade")}
          />
        </label>
      ),
    },
  ];

  return (
    <div className="stf-pilha">
      <div className="stf-sec-cab">
        <Filtros rotulo="Filtrar itens da loja">
          <CampoBusca
            id="busca-item"
            rotulo="Buscar item"
            placeholder="Buscar item"
            valor={busca}
            aoMudar={setBusca}
          />
          <CampoSelect
            id="f-cat"
            rotulo="Categoria"
            valor={filtroCat}
            aoMudar={setFiltroCat}
            opcoes={[
              { valor: "todas", rotulo: "Todas" },
              ...CATEGORIAS.map((c) => ({ valor: c, rotulo: c })),
            ]}
          />
          <CampoSelect
            id="f-est"
            rotulo="Estoque"
            valor={filtroEstoque}
            aoMudar={setFiltroEstoque}
            opcoes={[
              { valor: "todos", rotulo: "Todo o estoque" },
              { valor: "baixo", rotulo: "Estoque baixo (≤ 3)" },
              { valor: "esgotado", rotulo: "Esgotados" },
              { valor: "oculto", rotulo: "Ocultos da loja" },
            ]}
          />
        </Filtros>
        {modoSupabase ? null : (
          <button type="button" className="stf-btn sm" onClick={abrirNovo}>
            Novo item
          </button>
        )}
      </div>

      <Resultado mostrando={filtrados.length} total={itens.length} nome="itens" />

      <TabelaStaff
        legenda="Catálogo de itens da Loja SW3. Selecione um item para editar."
        colunas={colunas}
        linhas={filtrados}
        chave={(i) => i.id}
        aoAbrir={abrirEdicao}
        rotuloAbrir={(i) => `Editar ${i.nome}`}
        vazio={
          itens.length === 0 ? (
            <Vazio
              titulo="Nenhum item cadastrado"
              acao={modoSupabase ? undefined : { rotulo: "Cadastrar primeiro item", onClick: abrirNovo }}
            >
              {modoSupabase
                ? "O catálogo é importado da loja do Iro."
                : "Adicione armas, pergaminhos ou equipamentos para aparecerem na vitrine."}
            </Vazio>
          ) : (
            <Vazio
              titulo="Nenhum item com esses filtros"
              acao={{
                rotulo: "Limpar filtros",
                onClick: () => {
                  setBusca("");
                  setFiltroCat("todas");
                  setFiltroEstoque("todos");
                },
              }}
            />
          )
        }
      />

      <BottomSheet
        aberto={sheetAberto}
        tituloId="editorItemTitulo"
        onFechar={fecharSheet}
        className="stf-sheet"
      >
        <h2 id="editorItemTitulo" className="stf-h2" style={{ marginBottom: 14 }}>
          {editando ? "Editar item" : "Novo item"}
        </h2>

        <form className="stf-form" onSubmit={handleSubmit} noValidate>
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

          <div className="stf-form-linha">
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

          <div className="stf-form-linha">
            <label htmlFor="item-preco">
              {modoSupabase && editando ? "Preço no Iro (S Ryō)" : "Preço (S Ryō)"}
              <input
                id="item-preco"
                type="number"
                inputMode="numeric"
                min={1}
                readOnly={modoSupabase && Boolean(editando)}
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
              {modoSupabase && editando ? "Estoque no Iro" : "Estoque (vazio = ilimitado)"}
              <input
                id="item-estoque"
                type="number"
                inputMode="numeric"
                min={0}
                readOnly={modoSupabase && Boolean(editando)}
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

          <div className="stf-form-linha">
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

          <div className="stf-acoes">
            <button
              type="button"
              className="stf-btn sec"
              onClick={fecharSheet}
            >
              Cancelar
            </button>
            <button type="submit" className="stf-btn">
              {editando ? "Salvar alterações" : "Cadastrar item"}
            </button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
