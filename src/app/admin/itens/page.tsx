"use client";

import { Sons } from "@/lib/sons";
import { EditorItem } from "./EditorItem";
import { useDeferredValue, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useApp } from "@/context/AppContext";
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
import { estoqueIlimitado, ligadoNaVenda, CATEGORIAS, formatarRyo, RARIDADE_LABEL } from "@/lib/format";
import { atualizarItemRapidoAction } from "@/app/admin/actions";
import type { Categoria, ItemLoja } from "@/types";

type FiltroEstoque = "todos" | "baixo" | "esgotado" | "oculto";

/** O interruptor da lista: aparece ou não no site. A venda no Iro muda pelo editor. */
const visivelNoSite = (i: ItemLoja) => (i.ativoCatalogo ?? i.ativo) !== false;

export default function AdminItensPage() {
  const { itens, mostrarToast } = useApp();
  const params = useSearchParams();
  const router = useRouter();

  const [edicao, setEdicao] = useState<{ item: ItemLoja | null } | null>(null);
  // Itens com troca de visibilidade em andamento (evita duas chamadas no clique duplo).
  const [alternando, setAlternando] = useState<ReadonlySet<number>>(() => new Set());
  const [busca, setBusca] = useState("");
  const buscaDiferida = useDeferredValue(busca);
  const [filtroCat, setFiltroCat] = useState<"todas" | Categoria>("todas");
  const [filtroEstoque, setFiltroEstoque] = useState<FiltroEstoque>(() => {
    const e = params.get("estoque");
    return e === "esgotado" || e === "baixo" || e === "oculto" ? e : "todos";
  });

  // Preço e estoque vêm do bot Iro; aqui a staff só mostra ou esconde o item na loja.
  const alternarVisibilidade = async (item: ItemLoja, ativo: boolean) => {
    const aplicar = async (valor: boolean) => {
      let r: Awaited<ReturnType<typeof atualizarItemRapidoAction>>;
      try {
        r = await atualizarItemRapidoAction({ itemId: item.id, ativo: valor });
      } catch {
        mostrarToast("Falha de conexão com o servidor. Confira a internet e tente de novo.", { erro: true });
        return false;
      }
      if (!r.ok) {
        mostrarToast(r.mensagem, { erro: true });
        return false;
      }
      router.refresh();
      return true;
    };
    const anterior = visivelNoSite(item);
    if (alternando.has(item.id)) return;
    setAlternando((s) => new Set(s).add(item.id));
    let ok = false;
    try {
      ok = await aplicar(ativo);
    } finally {
      setAlternando((s) => {
        const n = new Set(s);
        n.delete(item.id);
        return n;
      });
    }
    if (!ok) return;
    mostrarToast(`Visibilidade atualizada: ${item.nome}`, {
      acao: {
        label: "Desfazer",
        onClick: () => {
          void aplicar(anterior).then((ok) => {
            if (ok) mostrarToast(`Desfeito: ${item.nome}`);
          });
        },
      },
    });
  };

  const filtrados = useMemo(
    () =>
      itens.filter((i) => {
        if (!contemBusca(buscaDiferida, i.nome, i.categoria, i.descricao)) return false;
        if (filtroCat !== "todas" && i.categoria !== filtroCat) return false;
        if (filtroEstoque === "esgotado") return i.estoque === 0;
        if (filtroEstoque === "baixo")
          return i.estoque !== null && i.estoque > 0 && i.estoque <= 3;
        if (filtroEstoque === "oculto") return !ligadoNaVenda(i);
        return true;
      }),
    [buscaDiferida, filtroCat, filtroEstoque, itens],
  );

  const colunas: ColunaStaff<ItemLoja>[] = [
    {
      chave: "item",
      titulo: "Item",
      ordenar: (a, b) => a.nome.localeCompare(b.nome, "pt-BR"),
      renderizar: (i) => (
        <span className="stf-item-cel" style={{ opacity: !ligadoNaVenda(i) ? 0.55 : 1 }}>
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
              {i.foraDeVenda ? <Selo tom="neutro">Fora de venda</Selo> : null}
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
      renderizar: (i) => (
        <span className="num">{i.preco > 0 ? formatarRyo(i.preco) : "Indisponível"}</span>
      ),
    },
    {
      chave: "estoque",
      titulo: "Estoque",
      alinhamento: "right",
      largura: "7.5rem",
      ordenar: (a, b) => (a.estoque ?? 999_999) - (b.estoque ?? 999_999),
      renderizar: (i) => (
        <span className="num">{estoqueIlimitado(i.estoque) ? "∞" : i.estoque}</span>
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
            checked={visivelNoSite(i)}
            disabled={alternando.has(i.id)}
            aria-label={`Mostrar ${i.nome} na loja`}
            onChange={(e) => void alternarVisibilidade(i, e.target.checked)}
          />
        </label>
      ),
    },
    {
      chave: "editar",
      titulo: "Ações",
      renderizar: (item) => (
        <button type="button" className="stf-btn sec sm" onClick={(e) => {
          e.stopPropagation();
          setEdicao({ item });
        }}>Editar</button>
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
        <button type="button" className="stf-btn sm" onClick={() => setEdicao({ item: null })}>+ Novo item</button>
      </div>

      <Resultado mostrando={filtrados.length} total={itens.length} nome="itens" />

      <TabelaStaff
        legenda="Catálogo de itens da Loja SW3 (importado do bot Iro). Selecione um item para ver a página dele."
        colunas={colunas}
        linhas={filtrados}
        chave={(i) => i.id}
        aoAbrir={(i) => router.push(`/loja/${encodeURIComponent(i.slug)}`)}
        rotuloAbrir={(i) => `Abrir a página de ${i.nome}`}
        vazio={
          itens.length === 0 ? (
            <Vazio titulo="Nenhum item na loja ainda">
              O catálogo é importado da loja do Iro. Quando o bot ganhar itens novos, eles aparecem aqui.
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

      {edicao && <EditorItem item={edicao.item} fechar={() => setEdicao(null)} concluido={(mensagem) => {
        setEdicao(null);
        Sons.tocar("ui_sucesso");
        mostrarToast(mensagem);
        router.refresh();
      }} />}
    </div>
  );
}
