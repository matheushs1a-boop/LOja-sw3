"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Countdown } from "@/components/Countdown";
import { TextoCorrompido } from "@/components/garganta/TextoCorrompido";
import { PainelAbismoStaff } from "@/components/garganta/PainelAbismoStaff";
import { SombraEntidadeTeste } from "@/components/garganta-teste/SombraEntidadeTeste";
import { ParedesFrasesTeste } from "@/components/garganta-teste/ParedesFrasesTeste";
import {
  CardItemGargantaTeste,
  itemGargantaExpirado,
  type GargantaItemTeste,
} from "@/components/garganta-teste/CardItemGargantaTeste";
import { EditorItemGargantaTeste } from "@/components/garganta-teste/EditorItemGargantaTeste";
import { formatarRyo } from "@/lib/format";
import {
  ABISMO_PRESETS,
  type AbismoPrefs,
} from "@/lib/garganta-abismo-config";
import {
  FRASES_PAREDES_PADRAO,
  carregarFrasesCustomTeste,
  salvarFrasesCustomTeste,
} from "@/lib/garganta-frases-teste";
import { motorSons, tocar } from "@/lib/sons-teste";
import type { ExpressaoSombra } from "@/lib/garganta-eventos";
import "./garganta-teste.css";

const CHAVE_ITENS_TESTE = "sw3-garganta-itens-teste-v1";

const ITENS_DEMO_INICIAIS: GargantaItemTeste[] = [
  {
    id: 901,
    nome: "Fragmento do Vazio",
    descricao: "Uma lasca silenciosa de chakra corrompido que pulsa no escuro.",
    categoria: "Mercado Negro",
    moeda: "sryo",
    preco: 1200,
    precoStoken: null,
    estoque: 3,
    limitePorJogador: 1,
    raridade: "epico",
    efeitoTexto: "borrado",
    imagemUrl: null,
    ativo: true,
    arquivado: false,
    validaAte: null,
    podeRecompensa: true,
    ordem: 1,
  },
  {
    id: 902,
    nome: "Selamento Proibido",
    descricao: "Pergaminho rasgado cujos kanjis mudam quando ninguém olha.",
    categoria: "Arte Sábia",
    moeda: "sryo",
    preco: 2500,
    precoStoken: 5,
    estoque: 1,
    limitePorJogador: 1,
    raridade: "lendario",
    efeitoTexto: "frenetico",
    imagemUrl: null,
    ativo: true,
    arquivado: false,
    validaAte: null,
    podeRecompensa: true,
    ordem: 2,
  },
];

function carregarItensTeste(): GargantaItemTeste[] {
  if (typeof window === "undefined") return ITENS_DEMO_INICIAIS;
  try {
    const raw = window.localStorage.getItem(CHAVE_ITENS_TESTE);
    if (!raw) return ITENS_DEMO_INICIAIS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return ITENS_DEMO_INICIAIS;
    return parsed as GargantaItemTeste[];
  } catch {
    return ITENS_DEMO_INICIAIS;
  }
}

function salvarItensTeste(itens: GargantaItemTeste[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CHAVE_ITENS_TESTE, JSON.stringify(itens));
  } catch {
    // ignore
  }
}

export interface LojaNegraTesteProps {
  saldoSryo: number;
  saldoStoken: number;
  modoStaff: boolean;
  onSair: () => void;
  onAviso?: (msg: string, erro?: boolean) => void;
}

/**
 * Cópia de TESTE completa da página do Mercado Negro ("A Garganta · SW3"):
 * - SEM botões de luz ("Acender/Apagar a luz") e SEM botão de som na tela (sempre escura; som só nos Ajustes).
 * - Barra superior corrigida (320px até desktop sem cortes ou sobreposição), mantendo apenas "Abismo" e "Fechar os olhos · Sair".
 * - Criatura central redesenhada (entidade original com fendas brancas muito iluminadas + névoa + partículas).
 * - Frases nas paredes variando a cada visita (>= 36 frases, localStorage sem repetir, troca periódica + gestão staff).
 * - Modo STAFF completo para criar, editar, duplicar, ocultar e arquivar itens com prévia ao vivo e tentáculos SVG em cada card.
 */
export function LojaNegraTeste({
  saldoSryo,
  saldoStoken,
  modoStaff,
  onSair,
  onAviso,
}: LojaNegraTesteProps) {
  const [itens, setItens] = useState<GargantaItemTeste[]>(ITENS_DEMO_INICIAIS);
  const [frasesExtras, setFrasesExtras] = useState<string[]>([]);
  const [mostrarOcultos, setMostrarOcultos] = useState(false);

  const [prefsAbismo, setPrefsAbismo] = useState<AbismoPrefs>(ABISMO_PRESETS.padrao);
  const [painelAbismoAberto, setPainelAbismoAberto] = useState(false);

  const [editorAberto, setEditorAberto] = useState(false);
  const [editandoItem, setEditandoItem] = useState<GargantaItemTeste | null>(null);
  const [duplicando, setDuplicando] = useState(false);

  const [modalFrasesAberto, setModalFrasesAberto] = useState(false);
  const [novaFrase, setNovaFrase] = useState("");

  const [selecionado, setSelecionado] = useState<GargantaItemTeste | null>(null);
  const [quantidade, setQuantidade] = useState(1);
  const [comprando, setComprando] = useState(false);
  const [faseTentaculoCompra, setFaseTentaculoCompra] = useState<{
    id: number;
    fase: "normal" | "apertando" | "recolhendo";
  } | null>(null);
  const [recibo, setRecibo] = useState<string | null>(null);

  const [reacaoEntidade, setReacaoEntidade] = useState<{
    expressao: ExpressaoSombra;
    fala: string;
    seq: number;
  } | null>(null);
  const seqReacaoRef = useRef(0);

  const [expiraDemoMs] = useState(() => Date.now() + 1000 * 60 * 47);

  // Carrega dados locais do teste
  useEffect(() => {
    const t = window.setTimeout(() => {
      setItens(carregarItensTeste());
      setFrasesExtras(carregarFrasesCustomTeste());
    }, 0);
    return () => window.clearTimeout(t);
  }, []);

  // Ambiente sonoro sombrio do Mercado Negro (controlado exclusivamente nos Ajustes)
  useEffect(() => {
    motorSons.iniciarAmbienteGarganta();
    return () => {
      motorSons.pararAmbienteGarganta();
    };
  }, []);

  const avisarEntidade = useCallback((expressao: ExpressaoSombra, fala: string) => {
    setReacaoEntidade({ expressao, fala, seq: ++seqReacaoRef.current });
  }, []);

  const atualizarItens = useCallback((prox: GargantaItemTeste[]) => {
    setItens(prox);
    salvarItensTeste(prox);
  }, []);

  const itensVisiveis = useMemo(() => {
    return itens.filter((it) => {
      if (modoStaff && mostrarOcultos) return true;
      if (it.arquivado || !it.ativo) return false;
      if (itemGargantaExpirado(it)) return false;
      return true;
    });
  }, [itens, modoStaff, mostrarOcultos]);

  const handleSalvarItem = (dados: Omit<GargantaItemTeste, "id" | "ordem"> & { id?: number }) => {
    if (dados.id) {
      const prox = itens.map((it) =>
        it.id === dados.id ? { ...it, ...dados, id: it.id, ordem: it.ordem } : it,
      );
      atualizarItens(prox);
      onAviso?.(`Item "${dados.nome}" atualizado (teste local).`);
    } else {
      const novoId = Math.max(1000, ...itens.map((x) => x.id)) + 1;
      const novo: GargantaItemTeste = {
        ...dados,
        id: novoId,
        ordem: itens.length + 1,
      };
      atualizarItens([novo, ...itens]);
      onAviso?.(`Item "${dados.nome}" criado no Mercado Negro (teste local).`);
    }
    setEditorAberto(false);
    setEditandoItem(null);
    setDuplicando(false);
  };

  const handleAlternarAtivo = (item: GargantaItemTeste) => {
    const prox = itens.map((it) => (it.id === item.id ? { ...it, ativo: !it.ativo } : it));
    atualizarItens(prox);
    tocar("garganta-aba");
    onAviso?.(item.ativo ? `"${item.nome}" ocultado.` : `"${item.nome}" ativado.`);
  };

  const handleArquivar = (item: GargantaItemTeste) => {
    if (!item.arquivado) {
      const ok = window.confirm(
        `Arquivar "${item.nome}"?\n\nEle some da loja sem quebrar o inventário ou histórico de quem já comprou.`,
      );
      if (!ok) return;
      const prox = itens.map((it) =>
        it.id === item.id ? { ...it, arquivado: true, ativo: false } : it,
      );
      atualizarItens(prox);
      tocar("modal-fechar");
      onAviso?.(`"${item.nome}" arquivado com segurança.`);
    } else {
      const prox = itens.map((it) =>
        it.id === item.id ? { ...it, arquivado: false, ativo: true } : it,
      );
      atualizarItens(prox);
      tocar("sucesso");
      onAviso?.(`"${item.nome}" restaurado.`);
    }
  };

  const handleAdicionarFrase = () => {
    const limpa = novaFrase.trim().toLowerCase();
    if (limpa.length < 3) {
      tocar("erro");
      return;
    }
    const prox = [...new Set([limpa, ...frasesExtras])];
    setFrasesExtras(prox);
    salvarFrasesCustomTeste(prox);
    setNovaFrase("");
    tocar("carimbo");
    onAviso?.("Frase adicionada às paredes do abismo.");
  };

  const handleRemoverFrase = (frase: string) => {
    const prox = frasesExtras.filter((f) => f !== frase);
    setFrasesExtras(prox);
    salvarFrasesCustomTeste(prox);
    tocar("modal-fechar");
  };

  const handleSimularCompra = async () => {
    if (!selecionado || comprando) return;
    setComprando(true);
    setFaseTentaculoCompra({ id: selecionado.id, fase: "apertando" });
    tocar("garganta-compra");

    await new Promise((r) => setTimeout(r, 420));
    setFaseTentaculoCompra({ id: selecionado.id, fase: "recolhendo" });
    await new Promise((r) => setTimeout(r, 360));

    if (selecionado.estoque !== null) {
      const prox = itens.map((it) =>
        it.id === selecionado.id
          ? { ...it, estoque: Math.max(0, (it.estoque ?? 0) - quantidade) }
          : it,
      );
      atualizarItens(prox);
    }

    avisarEntidade("sorriso", `negócio fechado... "${selecionado.nome}" agora é seu.`);
    setRecibo(`Pacto selado (simulação de teste): ${quantidade}× ${selecionado.nome}`);
    setComprando(false);
    setTimeout(() => setFaseTentaculoCompra(null), 500);
  };

  return (
    <div className="ggt-palco">
      {/* Camada de ruído e vinheta fixa sempre escura (sem botão de acender luz) */}
      <div className="ggt-vinheta" aria-hidden="true" />
      <div className="ggt-ruido" aria-hidden="true" />

      {/* Olhos sutis nas bordas */}
      <div className="ggt-olhos-bordas" aria-hidden="true">
        <span className="ggt-olho-borda b1" />
        <span className="ggt-olho-borda b2" />
        <span className="ggt-olho-borda b3" />
        <span className="ggt-olho-borda b4" />
      </div>

      {/* Frases aleatórias nas paredes (mudam a cada visita e trocam devagar) */}
      <ParedesFrasesTeste frasesExtras={frasesExtras} escopoLocal />

      <div className="ggt-conteudo">
        {/* HERO DO MERCADO NEGRO */}
        <header className="ggt-hero">
          {/* Barra superior responsiva: 320px até 1280px+, sem cortes nem sobreposição, SEM botões de luz e som */}
          <div className="ggt-hero-top">
            <div className="ggt-selo-grupo">
              <span className="ggt-selo-abismo">
                <span className="ggt-ponto-vivo" aria-hidden="true" />
                <span>SW3 · MERCADO NEGRO · SAÍDAS TRANCADAS</span>
              </span>
              {modoStaff ? <span className="ggt-badge-staff">PRÉVIA STAFF</span> : null}
            </div>

            <div className="ggt-hero-acoes">
              {modoStaff ? (
                <button
                  type="button"
                  className="ggt-btn-abismo"
                  onClick={() => {
                    tocar("garganta-aba");
                    setPainelAbismoAberto(true);
                  }}
                >
                  ⚙ ABISMO ({prefsAbismo.modo.toUpperCase()})
                </button>
              ) : null}
              <button
                type="button"
                className="ggt-btn-sair"
                onClick={() => {
                  tocar("modal-fechar");
                  onSair();
                }}
              >
                ✕ Fechar os olhos · Sair
              </button>
            </div>
          </div>

          {/* Criatura central redesenhada */}
          <SombraEntidadeTeste reacaoExterna={reacaoEntidade} />

          <h1 className="ggt-titulo">
            <TextoCorrompido texto="A GARGANTA · SW3" modo="borrado" velocidadeMs={140} />
          </h1>
          <p className="ggt-subtitulo">
            algo rasgou o céu de Shinobi World 3. não encare os olhos por tempo demais.
          </p>

          <div className="ggt-hero-meta">
            <span className="ggt-meta-saldos">
              SEU SALDO:
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/arte/s-ryo.webp" alt="" aria-hidden="true" className="sryo-ic" width={16} height={16} />
              <b>{formatarRyo(saldoSryo)}</b> <small>S Ryō</small> ·
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/arte/s-token.webp" alt="" aria-hidden="true" className="sryo-ic" width={16} height={16} />
              <b>{formatarRyo(saldoStoken)}</b> <small>S Token</small>
            </span>
            <span className="ggt-timer">
              A FENDA FECHA EM <b><Countdown alvoMs={expiraDemoMs} /></b>
            </span>
          </div>
        </header>

        {/* Barra exclusiva do Modo Staff para gerenciar itens e frases */}
        {modoStaff ? (
          <section className="ggt-staff-toolbar" aria-label="Ferramentas da Staff no Mercado Negro">
            <div className="ggt-staff-tb-info">
              <strong>MODO STAFF ATIVO</strong>
              <span>Crie, edite, duplique ou arquive itens com prévia ao vivo. (Salvo localmente neste teste.)</span>
            </div>
            <div className="ggt-staff-tb-btns">
              <button
                type="button"
                className="ggt-btn-prim"
                onClick={() => {
                  tocar("modal-abrir");
                  setEditandoItem(null);
                  setDuplicando(false);
                  setEditorAberto(true);
                }}
              >
                + Criar item
              </button>
              <button
                type="button"
                className="ggt-btn-sec"
                onClick={() => {
                  tocar("garganta-aba");
                  setModalFrasesAberto(true);
                }}
              >
                ✎ Frases nas paredes ({FRASES_PAREDES_PADRAO.length + frasesExtras.length})
              </button>
              <button
                type="button"
                className="ggt-btn-sec"
                aria-pressed={mostrarOcultos}
                onClick={() => {
                  tocar("garganta-aba");
                  setMostrarOcultos((v) => !v);
                }}
              >
                {mostrarOcultos ? "Ocultar arquivados" : "Mostrar ocultos/arquivados"}
              </button>
              {itensVisiveis.length > 0 ? (
                <button
                  type="button"
                  className="ggt-btn-sec"
                  onClick={() => {
                    atualizarItens(itens.map((x) => ({ ...x, ativo: false })));
                    onAviso?.("Todos os itens ocultados para testar o estado vazio.");
                  }}
                >
                  Testar vazio
                </button>
              ) : (
                <button
                  type="button"
                  className="ggt-btn-sec"
                  onClick={() => {
                    atualizarItens(ITENS_DEMO_INICIAIS);
                    onAviso?.("Itens de exemplo restaurados.");
                  }}
                >
                  Restaurar exemplos
                </button>
              )}
            </div>
          </section>
        ) : null}

        {/* Cabeçalho da grade */}
        <div className="ggt-sec-h">
          <h2>MERCADORIAS PROIBIDAS DO SW3</h2>
          <span className="ggt-linha-rasgada" aria-hidden="true" />
        </div>

        {/* Estado vazio some automaticamente quando há itens */}
        {itensVisiveis.length === 0 ? (
          <div className="ggt-vazio">
            <p className="ggt-vazio-t">
              <TextoCorrompido texto="NADA RESTA NO ABISMO" modo="frenetico" />
            </p>
            <p>As prateleiras negras estão vazias. Apenas olhos te devolvem o olhar.</p>
          </div>
        ) : (
          <div className="ggt-grid">
            {itensVisiveis.map((item) => (
              <CardItemGargantaTeste
                key={item.id}
                item={item}
                modoStaff={modoStaff}
                faseCompra={
                  faseTentaculoCompra?.id === item.id ? faseTentaculoCompra.fase : "normal"
                }
                onHoverInfo={(it) =>
                  avisarEntidade(
                    it.efeitoTexto === "frenetico" ? "arregalado" : "cerrado",
                    `interessado em "${it.nome}"...? o preço não é só moeda.`,
                  )
                }
                onSelecionar={(it) => {
                  setSelecionado(it);
                  setQuantidade(1);
                  setRecibo(null);
                  avisarEntidade("inclinado", "vai selar o pacto... ou vai recuar?");
                }}
                onEditar={(it) => {
                  tocar("modal-abrir");
                  setEditandoItem(it);
                  setDuplicando(false);
                  setEditorAberto(true);
                }}
                onDuplicar={(it) => {
                  tocar("modal-abrir");
                  setEditandoItem(it);
                  setDuplicando(true);
                  setEditorAberto(true);
                }}
                onAlternarAtivo={handleAlternarAtivo}
                onArquivar={handleArquivar}
              />
            ))}
          </div>
        )}
      </div>

      {/* Modal de compra simulada no Mercado Negro */}
      {selecionado ? (
        <div
          className="ggt-modal-back"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ggt-compra-t"
          onClick={(e) => {
            if (e.target === e.currentTarget && !comprando) {
              tocar("modal-fechar");
              setSelecionado(null);
            }
          }}
        >
          <div className="ggt-compra-modal">
            <button
              type="button"
              className="ggt-modal-x"
              aria-label="Fechar"
              onClick={() => {
                if (comprando) return;
                tocar("modal-fechar");
                setSelecionado(null);
              }}
            >
              ✕
            </button>

            {recibo ? (
              <div className="ggt-recibo">
                <p className="ggt-editor-kicker">PACTO REGISTRADO</p>
                <h3 id="ggt-compra-t">{selecionado.nome}</h3>
                <p>{recibo}</p>
                <button
                  type="button"
                  className="ggt-btn-prim"
                  onClick={() => {
                    tocar("modal-fechar");
                    setSelecionado(null);
                  }}
                >
                  Voltar às sombras
                </button>
              </div>
            ) : (
              <>
                <p className="ggt-editor-kicker">{selecionado.categoria} · MERCADO NEGRO</p>
                <h3 id="ggt-compra-t">{selecionado.nome}</h3>
                <p className="ggt-compra-desc">{selecionado.descricao || "Sem descrição."}</p>
                <div className="ggt-compra-qtd">
                  <span>Quantidade</span>
                  <div>
                    <button
                      type="button"
                      className="ggt-mini-btn"
                      onClick={() => setQuantidade((q) => Math.max(1, q - 1))}
                    >
                      −
                    </button>
                    <strong>{quantidade}</strong>
                    <button
                      type="button"
                      className="ggt-mini-btn"
                      onClick={() =>
                        setQuantidade((q) =>
                          Math.min(
                            selecionado.limitePorJogador ?? 10,
                            selecionado.estoque ?? 10,
                            q + 1,
                          ),
                        )
                      }
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="ggt-editor-acoes">
                  <button
                    type="button"
                    className="ggt-btn-sec"
                    disabled={comprando}
                    onClick={() => {
                      tocar("modal-fechar");
                      setSelecionado(null);
                    }}
                  >
                    Recuar
                  </button>
                  <button
                    type="button"
                    className="ggt-btn-prim"
                    disabled={comprando || (selecionado.estoque !== null && selecionado.estoque <= 0)}
                    onClick={() => void handleSimularCompra()}
                  >
                    {comprando ? "Os tentáculos apertam..." : "Selar Pacto (Teste)"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}

      {/* Editor Staff de criação/edição com prévia ao vivo */}
      {modoStaff && editorAberto ? (
        <EditorItemGargantaTeste
          itemInicial={editandoItem}
          duplicando={duplicando}
          onFechar={() => {
            setEditorAberto(false);
            setEditandoItem(null);
            setDuplicando(false);
          }}
          onSalvar={handleSalvarItem}
        />
      ) : null}

      {/* Modal Staff de frases nas paredes */}
      {modoStaff && modalFrasesAberto ? (
        <div
          className="ggt-modal-back"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ggt-frases-t"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              tocar("modal-fechar");
              setModalFrasesAberto(false);
            }
          }}
        >
          <div className="ggt-frases-modal">
            <header className="ggt-editor-hd">
              <div>
                <p className="ggt-editor-kicker">PAREDES DO ABISMO · STAFF</p>
                <h3 id="ggt-frases-t">Frases sussurradas nas paredes</h3>
              </div>
              <button
                type="button"
                className="ggt-modal-x"
                aria-label="Fechar"
                onClick={() => {
                  tocar("modal-fechar");
                  setModalFrasesAberto(false);
                }}
              >
                ✕
              </button>
            </header>

            <div className="ggt-frases-add">
              <input
                type="text"
                maxLength={90}
                value={novaFrase}
                onChange={(e) => setNovaFrase(e.target.value)}
                placeholder="ex.: ele já sabe que você está olhando"
              />
              <button type="button" className="ggt-btn-prim" onClick={handleAdicionarFrase}>
                + Adicionar
              </button>
            </div>

            <div className="ggt-frases-lista">
              {frasesExtras.length > 0 ? (
                <>
                  <p className="ggt-preview-lbl">FRASES ADICIONADAS PELA STAFF ({frasesExtras.length})</p>
                  <ul>
                    {frasesExtras.map((f) => (
                      <li key={f}>
                        <span>“{f}”</span>
                        <button
                          type="button"
                          className="ggt-mini-btn is-perigo"
                          onClick={() => handleRemoverFrase(f)}
                        >
                          Remover
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}

              <p className="ggt-preview-lbl">BANCO PADRÃO ({FRASES_PAREDES_PADRAO.length} FRASES)</p>
              <div className="ggt-frases-chips">
                {FRASES_PAREDES_PADRAO.map((f) => (
                  <span key={f}>{f}</span>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Painel Staff "Abismo (padrão)" preservado */}
      {modoStaff ? (
        <PainelAbismoStaff
          aberto={painelAbismoAberto}
          onFechar={() => setPainelAbismoAberto(false)}
          prefs={prefsAbismo}
          onAtualizar={setPrefsAbismo}
        />
      ) : null}
    </div>
  );
}
