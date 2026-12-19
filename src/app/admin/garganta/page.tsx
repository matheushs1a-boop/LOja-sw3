"use client";

import "@/components/garganta/garganta-global.css";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { TextoCorrompido } from "@/components/garganta/TextoCorrompido";
import { MoedaRyo } from "@/components/MoedaRyo";
import { Selo, Vazio } from "@/components/staff/ui";
import { formatarRyo } from "@/lib/format";
import {
  ABAS_GARGANTA,
  descreverPosicaoGarganta,
  DISCRECAO_META,
  EFEITO_TEXTO_META,
  estaGargantaAtiva,
  INTENSIDADE_META,
  RARIDADE_GARGANTA_LABEL,
  rotuloAbaGarganta,
} from "@/lib/garganta";
import type {
  GargantaAbaAlvo,
  GargantaDiscrecao,
  GargantaEfeitoTexto,
  GargantaIntensidade,
  GargantaItem,
  GargantaMoeda,
  Raridade,
} from "@/types";

const DURACOES = [
  { valor: "0", rotulo: "Sem limite (fecha manual)" },
  { valor: "15", rotulo: "15 minutos" },
  { valor: "30", rotulo: "30 minutos" },
  { valor: "60", rotulo: "1 hora" },
  { valor: "120", rotulo: "2 horas" },
];

const MSG_REDE = "Falha de conexão. Confira a internet e tente de novo.";

export default function AdminGargantaPage() {
  const {
    itens,
    gargantaConfig,
    gargantaItens,
    gargantaTabelaAusente,
    salvarConfigGarganta,
    spawnarGargantaAleatoria,
    selarGarganta,
    salvarItemGarganta,
    excluirItemGarganta,
    entrarNaGarganta,
    mostrarToast,
  } = useApp();

  // Controles do portal / atmosfera
  const [abaEscolha, setAbaEscolha] = useState<"aleatoria" | GargantaAbaAlvo>("aleatoria");
  const [duracaoMin, setDuracaoMin] = useState("0");
  const [discrecao, setDiscrecao] = useState<GargantaDiscrecao>(gargantaConfig.discrecao);
  const [intensidade, setIntensidade] = useState<GargantaIntensidade>(gargantaConfig.intensidade);
  const [titulo, setTitulo] = useState(gargantaConfig.titulo);
  const [subtitulo, setSubtitulo] = useState(gargantaConfig.subtitulo);
  const [posX, setPosX] = useState(String(gargantaConfig.posX));
  const [posY, setPosY] = useState(String(gargantaConfig.posY));
  const [ocupado, setOcupado] = useState(false);

  // Modal de edição/criação de item da Garganta
  const [sheetAberto, setSheetAberto] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [itemNome, setItemNome] = useState("");
  const [itemDesc, setItemDesc] = useState("");
  const [itemMoeda, setItemMoeda] = useState<GargantaMoeda>("sryo");
  const [itemPreco, setItemPreco] = useState("666");
  const [itemEstoque, setItemEstoque] = useState("3");
  const [itemRaridade, setItemRaridade] = useState<Raridade>("epico");
  const [itemEfeito, setItemEfeito] = useState<GargantaEfeitoTexto>("frenetico");
  const [itemImagem, setItemImagem] = useState("");
  const [itemAtivo, setItemAtivo] = useState(true);
  const [itemOrdem, setItemOrdem] = useState("0");
  const [erroForm, setErroForm] = useState<string | null>(null);

  useEffect(() => {
    setDiscrecao(gargantaConfig.discrecao);
    setIntensidade(gargantaConfig.intensidade);
    setTitulo(gargantaConfig.titulo);
    setSubtitulo(gargantaConfig.subtitulo);
    setPosX(String(gargantaConfig.posX));
    setPosY(String(gargantaConfig.posY));
  }, [gargantaConfig]);

  const ativaAgora = estaGargantaAtiva(gargantaConfig);

  const handleSpawnAleatorio = async () => {
    setOcupado(true);
    try {
      const minutos = Number(duracaoMin) || null;
      const res = await spawnarGargantaAleatoria({
        abaForcada: abaEscolha === "aleatoria" ? null : abaEscolha,
        duracaoMinutos: minutos,
      });
      if (!res.ok) {
        mostrarToast(res.erro ?? "Não foi possível abrir a Garganta.", { erro: true });
      }
    } catch {
      mostrarToast(MSG_REDE, { erro: true });
    } finally {
      setOcupado(false);
    }
  };

  const handleSelar = async () => {
    setOcupado(true);
    try {
      const res = await selarGarganta();
      if (!res.ok) {
        mostrarToast(res.erro ?? "Não foi possível selar a Garganta.", { erro: true });
      }
    } catch {
      mostrarToast(MSG_REDE, { erro: true });
    } finally {
      setOcupado(false);
    }
  };

  const handleSalvarAtmosfera = async (e: FormEvent) => {
    e.preventDefault();
    setOcupado(true);
    try {
      const x = Math.max(4, Math.min(94, Math.round(Number(posX) || 90)));
      const y = Math.max(14, Math.min(88, Math.round(Number(posY) || 74)));
      const res = await salvarConfigGarganta(
        {
          ...gargantaConfig,
          abaAlvo: abaEscolha === "aleatoria" ? gargantaConfig.abaAlvo : abaEscolha,
          posX: x,
          posY: y,
          discrecao,
          intensidade,
          titulo: titulo.trim() || "A GARGANTA",
          subtitulo: subtitulo.trim(),
        },
        { mensagem: "Configurações da Garganta salvas." },
      );
      if (!res.ok) {
        mostrarToast(res.erro ?? "Erro ao salvar configurações.", { erro: true });
      }
    } catch {
      mostrarToast(MSG_REDE, { erro: true });
    } finally {
      setOcupado(false);
    }
  };

  const abrirNovoItem = () => {
    setEditId(null);
    setItemNome("");
    setItemDesc("");
    setItemMoeda("sryo");
    setItemPreco("1000");
    setItemEstoque("3");
    setItemRaridade("epico");
    setItemEfeito("frenetico");
    setItemImagem("");
    setItemAtivo(true);
    setItemOrdem(String(gargantaItens.length + 1));
    setErroForm(null);
    setSheetAberto(true);
  };

  const abrirEditarItem = (item: GargantaItem) => {
    setEditId(item.id);
    setItemNome(item.nome);
    setItemDesc(item.descricao);
    setItemMoeda(item.moeda);
    setItemPreco(String(item.preco));
    setItemEstoque(item.estoque === null ? "" : String(item.estoque));
    setItemRaridade(item.raridade);
    setItemEfeito(item.efeitoTexto);
    setItemImagem(item.imagemUrl ?? "");
    setItemAtivo(item.ativo);
    setItemOrdem(String(item.ordem));
    setErroForm(null);
    setSheetAberto(true);
  };

  const handleSalvarItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!itemNome.trim()) {
      setErroForm("Digite o nome do item.");
      return;
    }
    const precoNum = Math.max(0, Math.round(Number(itemPreco) || 0));
    const estoqueNum =
      itemEstoque.trim() === ""
        ? null
        : Math.max(0, Math.round(Number(itemEstoque) || 0));
    const ordemNum = Math.max(0, Math.round(Number(itemOrdem) || 0));

    setOcupado(true);
    try {
      const res = await salvarItemGarganta({
        id: editId,
        nome: itemNome.trim(),
        descricao: itemDesc.trim(),
        moeda: itemMoeda,
        preco: precoNum,
        estoque: estoqueNum,
        raridade: itemRaridade,
        efeitoTexto: itemEfeito,
        imagemUrl: itemImagem.trim() || null,
        ativo: itemAtivo,
        ordem: ordemNum,
      });
      if (!res.ok) {
        setErroForm(res.erro ?? "Não foi possível salvar o item.");
        return;
      }
      setSheetAberto(false);
    } catch {
      setErroForm(MSG_REDE);
    } finally {
      setOcupado(false);
    }
  };

  const handleExcluirItem = async (item: GargantaItem) => {
    if (!window.confirm(`Excluir "${item.nome}" da Garganta? Isso não pode ser desfeito.`)) return;
    setOcupado(true);
    try {
      const res = await excluirItemGarganta(item.id);
      if (!res.ok) {
        mostrarToast(res.erro ?? "Não foi possível remover o item.", { erro: true });
      }
    } catch {
      mostrarToast("Não foi possível remover o item. Confira sua conexão e tente de novo.", { erro: true });
    } finally {
      setOcupado(false);
    }
  };

  const handleAlternarAtivo = async (item: GargantaItem) => {
    setOcupado(true);
    try {
      const res = await salvarItemGarganta({ ...item, ativo: !item.ativo });
      if (!res.ok) {
        mostrarToast(
          res.erro ?? (item.ativo ? "Não foi possível ocultar o item." : "Não foi possível ativar o item."),
          { erro: true },
        );
      }
    } catch {
      mostrarToast("Não foi possível alterar o item. Confira sua conexão e tente de novo.", { erro: true });
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="stf-pilha">
      {gargantaTabelaAusente ? (
        <div className="stf-atencao-card laranja" role="alert">
          <strong>A Garganta ainda não existe no banco</strong>
          <p>
            Rode a migration <code>supabase/migrations/20261202000015_garganta.sql</code> no SQL Editor do
            Supabase. Até lá, nada do que for feito aqui fica salvo.
          </p>
        </div>
      ) : null}

      {/* Card principal de controle do portal / rachadura */}
      <section className="stf-sec gg-adm-hero" aria-labelledby="gg-adm-portal">
        <div className="stf-sec-cab">
          <div>
            <h2 id="gg-adm-portal" className="stf-h2">
              Portal da Garganta (Rachadura Escondida)
            </h2>
            <p className="stf-meta">
              Spawne uma rachadura dimensional negra escondida em alguma aba. Quem encontrar e
              clicar entra automaticamente no Mercado Negro em preto e branco.
            </p>
          </div>
          <Selo tom={ativaAgora ? "perigo" : "neutro"}>
            {ativaAgora ? "FENDA ABERTA" : "SELADA"}
          </Selo>
        </div>

        <div className="gg-adm-status-box">
          <div className="gg-adm-status-info">
            {ativaAgora ? (
              <>
                <p className="gg-adm-onde">
                  Escondida na aba:{" "}
                  <strong>
                    {rotuloAbaGarganta(gargantaConfig.abaAlvo)} ({gargantaConfig.abaAlvo})
                  </strong>
                </p>
                <p className="stf-meta">
                  Posição: {descreverPosicaoGarganta(gargantaConfig.posX, gargantaConfig.posY)} ·
                  Discrição: {DISCRECAO_META[gargantaConfig.discrecao].rotulo} · Terror:{" "}
                  {INTENSIDADE_META[gargantaConfig.intensidade].rotulo}
                  {gargantaConfig.expiraEm
                    ? ` · Expira em ${new Date(gargantaConfig.expiraEm).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}`
                    : " · Sem prazo"}
                </p>
              </>
            ) : (
              <>
                <p className="gg-adm-onde">
                  Nenhuma rachadura ativa para os jogadores no momento.
                </p>
                <p className="stf-meta">
                  Clique em <b>Spawnar Garganta Aleatoriamente</b> para abrir a fenda em uma aba
                  escondida agora.
                </p>
              </>
            )}
          </div>

          <div className="gg-adm-controles-spawn">
            <label className="stf-campo">
              <span className="stf-campo-r">Aba onde esconder</span>
              <select
                value={abaEscolha}
                onChange={(e) => setAbaEscolha(e.target.value as "aleatoria" | GargantaAbaAlvo)}
              >
                <option value="aleatoria">🎲 Aleatória (qualquer aba)</option>
                {ABAS_GARGANTA.map((a) => (
                  <option key={a.valor} value={a.valor}>
                    {a.rotulo} ({a.valor})
                  </option>
                ))}
              </select>
            </label>

            <label className="stf-campo">
              <span className="stf-campo-r">Duração</span>
              <select value={duracaoMin} onChange={(e) => setDuracaoMin(e.target.value)}>
                {DURACOES.map((d) => (
                  <option key={d.valor} value={d.valor}>
                    {d.rotulo}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="stf-acoes">
            <button
              type="button"
              className="stf-btn gg-adm-btn-spawn"
              disabled={ocupado}
              onClick={() => void handleSpawnAleatorio()}
            >
              {ativaAgora ? "⚡ Mudar lugar da Garganta" : "🕳️ Spawnar Garganta Aleatoriamente"}
            </button>

            {ativaAgora ? (
              <>
                <Link href={gargantaConfig.abaAlvo} className="stf-btn sec">
                  Ir para {rotuloAbaGarganta(gargantaConfig.abaAlvo)} (ver rachadura)
                </Link>
                <button
                  type="button"
                  className="stf-btn perigo"
                  disabled={ocupado}
                  onClick={() => void handleSelar()}
                >
                  Selar Garganta
                </button>
              </>
            ) : null}

            <button
              type="button"
              className="stf-btn fantasma"
              onClick={() => entrarNaGarganta({ previewStaff: true })}
            >
              👁️ Pré-visualizar Loja Negra
            </button>
          </div>
        </div>
      </section>

      {/* Configurações de aparência / terror */}
      <section className="stf-sec" aria-labelledby="gg-adm-atmos">
        <div className="stf-sec-cab">
          <div>
            <h2 id="gg-adm-atmos" className="stf-h2">
              Atmosfera e Esconderijo
            </h2>
            <p className="stf-meta">
              Ajuste o título, o nível de horror em preto e branco e o quão escondida a rachadura
              fica na tela.
            </p>
          </div>
        </div>

        <form className="gg-adm-form-grid" onSubmit={(e) => void handleSalvarAtmosfera(e)}>
          <label className="stf-campo">
            <span className="stf-campo-r">Título da Loja Negra</span>
            <input
              type="text"
              maxLength={80}
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="A GARGANTA"
            />
          </label>

          <label className="stf-campo">
            <span className="stf-campo-r">Intensidade do Terror</span>
            <select
              value={intensidade}
              onChange={(e) => setIntensidade(e.target.value as GargantaIntensidade)}
            >
              {(Object.keys(INTENSIDADE_META) as GargantaIntensidade[]).map((k) => (
                <option key={k} value={k}>
                  {INTENSIDADE_META[k].rotulo} — {INTENSIDADE_META[k].descricao}
                </option>
              ))}
            </select>
          </label>

          <label className="stf-campo gg-adm-span2">
            <span className="stf-campo-r">Mensagem / Sussurro do Banner</span>
            <input
              type="text"
              maxLength={220}
              value={subtitulo}
              onChange={(e) => setSubtitulo(e.target.value)}
              placeholder="algo rasgou o céu. não encare os olhos por tempo demais."
            />
          </label>

          <label className="stf-campo">
            <span className="stf-campo-r">Discrição da Rachadura</span>
            <select
              value={discrecao}
              onChange={(e) => setDiscrecao(e.target.value as GargantaDiscrecao)}
            >
              {(Object.keys(DISCRECAO_META) as GargantaDiscrecao[]).map((k) => (
                <option key={k} value={k}>
                  {DISCRECAO_META[k].rotulo}
                </option>
              ))}
            </select>
          </label>

          <div className="gg-adm-coords">
            <label className="stf-campo">
              <span className="stf-campo-r">Posição X (4–94%)</span>
              <input
                type="number"
                min={4}
                max={94}
                value={posX}
                onChange={(e) => setPosX(e.target.value)}
              />
            </label>
            <label className="stf-campo">
              <span className="stf-campo-r">Posição Y (14–88%)</span>
              <input
                type="number"
                min={14}
                max={88}
                value={posY}
                onChange={(e) => setPosY(e.target.value)}
              />
            </label>
          </div>

          <div className="gg-adm-span2 stf-acoes">
            <button type="submit" className="stf-btn" disabled={ocupado}>
              Salvar configurações
            </button>
          </div>
        </form>
      </section>

      {/* Catálogo de itens do Mercado Negro */}
      <section className="stf-sec" aria-labelledby="gg-adm-itens">
        <div className="stf-sec-cab">
          <div>
            <h2 id="gg-adm-itens" className="stf-h2">
              Itens do Mercado Negro ({gargantaItens.length})
            </h2>
            <p className="stf-meta">
              Configure preços, estoque e quais itens terão texto borrado ou corrupção frenética
              (&ldquo;Pão, pA0, B4O&rdquo;).
            </p>
          </div>
          <button type="button" className="stf-btn" onClick={abrirNovoItem}>
            + Novo item da Garganta
          </button>
        </div>

        {gargantaItens.length === 0 ? (
          <Vazio
            titulo="Nenhum item cadastrado na Garganta"
            acao={{ rotulo: "Criar primeiro item", onClick: abrirNovoItem }}
          >
            Adicione itens clandestinos que só aparecem quando um jogador entra pela fenda.
          </Vazio>
        ) : (
          <div className="gg-adm-lista">
            {gargantaItens.map((item) => (
              <article
                key={item.id}
                className={`gg-adm-item${!item.ativo ? " is-off" : ""}`}
              >
                <div className="gg-adm-item-head">
                  <div>
                    <div className="gg-adm-item-badges">
                      <Selo tom={item.ativo ? "ok" : "neutro"}>
                        {item.ativo ? "Ativo" : "Oculto"}
                      </Selo>
                      <Selo tom={item.efeitoTexto === "frenetico" ? "perigo" : item.efeitoTexto === "borrado" ? "alerta" : "neutro"}>
                        {EFEITO_TEXTO_META[item.efeitoTexto].rotulo}
                      </Selo>
                      <Selo tom="info">{RARIDADE_GARGANTA_LABEL[item.raridade]}</Selo>
                    </div>

                    <h3 className="stf-h3 gg-adm-item-nome">
                      {item.nome}
                      {item.efeitoTexto !== "normal" ? (
                        <span className="gg-adm-preview-inline" title="Prévia ao vivo do efeito">
                          <TextoCorrompido texto={item.nome} modo={item.efeitoTexto} />
                        </span>
                      ) : null}
                    </h3>
                    <p className="stf-meta">{item.descricao || "Sem descrição."}</p>
                  </div>

                  <div className="gg-adm-item-preco">
                    <strong style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <MoedaRyo token={item.moeda === "stoken"} />
                      {formatarRyo(item.preco)}{" "}
                      {item.moeda === "stoken" ? "S Token" : "S Ryō"}
                    </strong>
                    <span>
                      Estoque: {item.estoque === null ? "Ilimitado" : item.estoque}
                    </span>
                  </div>
                </div>

                <div className="stf-acoes">
                  <button
                    type="button"
                    className="stf-btn sec sm"
                    onClick={() => abrirEditarItem(item)}
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    className="stf-btn fantasma sm"
                    disabled={ocupado}
                    onClick={() => void handleAlternarAtivo(item)}
                  >
                    {item.ativo ? "Ocultar" : "Ativar"}
                  </button>
                  <button
                    type="button"
                    className="stf-btn perigo sm"
                    disabled={ocupado}
                    onClick={() => void handleExcluirItem(item)}
                  >
                    Excluir
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* BottomSheet de criação / edição de item */}
      <BottomSheet
        aberto={sheetAberto}
        tituloId="gg-sheet-titulo"
        onFechar={() => setSheetAberto(false)}
      >
        <div className="sh-hd">
          <h2 id="gg-sheet-titulo" className="stf-h2">
            {editId ? "Editar item da Garganta" : "Novo item da Garganta"}
          </h2>
          <button
            type="button"
            className="x"
            onClick={() => setSheetAberto(false)}
            aria-label="Fechar"
          >
            ✕
          </button>
        </div>
        <div className="sh-bd">
        <form className="stf-pilha" onSubmit={(e) => void handleSalvarItem(e)}>
          {erroForm ? (
            <p className="stf-atencao-card vermelho" role="alert">
              {erroForm}
            </p>
          ) : null}

          <label className="stf-campo">
            <span className="stf-campo-r">Puxar do catálogo da Loja SW3 (opcional)</span>
            <select
              defaultValue=""
              onChange={(e) => {
                const cid = Number(e.target.value);
                const base = itens.find((x) => x.id === cid);
                if (!base) return;
                setItemNome(base.nome);
                setItemDesc(base.descricao);
                setItemPreco(String(base.preco));
                setItemRaridade(base.raridade);
                setItemImagem(base.imagemUrl ?? "");
              }}
            >
              <option value="">— Criar item exclusivo da Garganta —</option>
              {[...itens]
                .sort((a, b) => a.nome.localeCompare(b.nome))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome} ({c.categoria} · {formatarRyo(c.preco)} S Ryō)
                  </option>
                ))}
            </select>
          </label>

          <label className="stf-campo">
            <span className="stf-campo-r">Nome do item</span>
            <input
              type="text"
              maxLength={80}
              required
              value={itemNome}
              onChange={(e) => setItemNome(e.target.value)}
              placeholder="Ex.: Pão, Olho do Vazio, Máscara Rachada..."
            />
          </label>

          <label className="stf-campo">
            <span className="stf-campo-r">Efeito de Texto (Corrupção)</span>
            <select
              value={itemEfeito}
              onChange={(e) => setItemEfeito(e.target.value as GargantaEfeitoTexto)}
            >
              {(Object.keys(EFEITO_TEXTO_META) as GargantaEfeitoTexto[]).map((k) => (
                <option key={k} value={k}>
                  {EFEITO_TEXTO_META[k].rotulo}
                </option>
              ))}
            </select>
          </label>

          {/* Prévia ao vivo do efeito de texto no estilo P&B */}
          <div className="gg-adm-glitch-preview">
            <small>PRÉVIA NA LOJA NEGRA:</small>
            <div className="gg-adm-glitch-box">
              <TextoCorrompido
                texto={itemNome.trim() || "Pão"}
                modo={itemEfeito}
              />
            </div>
          </div>

          <label className="stf-campo">
            <span className="stf-campo-r">Descrição</span>
            <textarea
              rows={3}
              maxLength={500}
              value={itemDesc}
              onChange={(e) => setItemDesc(e.target.value)}
              placeholder="Texto assustador ou enigmático que aparece no card..."
            />
          </label>

          <div className="gg-adm-coords">
            <label className="stf-campo">
              <span className="stf-campo-r">Moeda</span>
              <select
                value={itemMoeda}
                onChange={(e) => setItemMoeda(e.target.value as GargantaMoeda)}
              >
                <option value="sryo">S Ryō</option>
                <option value="stoken">S Token</option>
              </select>
            </label>

            <label className="stf-campo">
              <span className="stf-campo-r">Preço</span>
              <input
                type="number"
                min={0}
                max={100000000}
                value={itemPreco}
                onChange={(e) => setItemPreco(e.target.value)}
              />
            </label>
          </div>

          <div className="gg-adm-coords">
            <label className="stf-campo">
              <span className="stf-campo-r">Estoque (vazio = ilimitado)</span>
              <input
                type="number"
                min={0}
                max={999999}
                value={itemEstoque}
                onChange={(e) => setItemEstoque(e.target.value)}
                placeholder="∞"
              />
            </label>

            <label className="stf-campo">
              <span className="stf-campo-r">Nível / Raridade</span>
              <select
                value={itemRaridade}
                onChange={(e) => setItemRaridade(e.target.value as Raridade)}
              >
                <option value="comum">常 Fenda (Comum)</option>
                <option value="raro">稀 Sombra (Raro)</option>
                <option value="epico">極 Abismo (Épico)</option>
                <option value="lendario">伝 Proibido (Lendário)</option>
              </select>
            </label>
          </div>

          <div className="gg-adm-coords">
            <label className="stf-campo">
              <span className="stf-campo-r">URL da imagem (opcional)</span>
              <input
                type="text"
                maxLength={400}
                value={itemImagem}
                onChange={(e) => setItemImagem(e.target.value)}
                placeholder="https://... (deixe vazio para sigilo da fenda)"
              />
            </label>

            <label className="stf-campo">
              <span className="stf-campo-r">Ordem</span>
              <input
                type="number"
                min={0}
                max={9999}
                value={itemOrdem}
                onChange={(e) => setItemOrdem(e.target.value)}
              />
            </label>
          </div>

          <label className="stf-check">
            <input
              type="checkbox"
              checked={itemAtivo}
              onChange={(e) => setItemAtivo(e.target.checked)}
            />
            <span>Item visível na Loja Negra</span>
          </label>

          <div className="stf-acoes">
            <button type="submit" className="stf-btn" disabled={ocupado}>
              {editId ? "Salvar alterações" : "Adicionar à Garganta"}
            </button>
            <button
              type="button"
              className="stf-btn sec"
              onClick={() => setSheetAberto(false)}
            >
              Cancelar
            </button>
          </div>
        </form>
        </div>
      </BottomSheet>
    </div>
  );
}
