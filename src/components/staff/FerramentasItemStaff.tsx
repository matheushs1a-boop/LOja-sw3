"use client";

import { comprimirImagem } from "@/lib/imagem-compressao";
import { useMemo, useRef, useState, useTransition } from "react";
import type { ChangeEvent, CSSProperties, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { NarutoText } from "@/components/NarutoText";
import { SwIcon } from "@/components/Icons";
import {
  adicionarNotaItem,
  editarNotaItem,
  removerNotaItem,
  removerTecnicaItem,
  reordenarTecnicasItem,
  restaurarTecnicasEstiloItem,
  salvarDescricaoItem,
  salvarTecnicaItem,
  uploadMidiaItem,
} from "@/app/loja/staff-actions";
import type { TecnicaImportavel } from "@/lib/golpes";
import type { AbaTecnica, CorNotaItem, NotaItem, TecnicaItem, TipoTecnica } from "@/types";

// Ferramentas completas do Modo Staff na página do item.

export const ABAS_PADRAO: [string, string][] = [
  ["base", "Base"],
  ["despertar", "Despertar"],
  ["modos", "Modos"],
  ["finalizacao", "Finalizações"],
];

export const TIPOS_TECNICA: Record<TipoTecnica, string> = {
  basico: "Básico",
  especial: "Especial",
  variante: "Variante",
  passiva: "Passiva",
  combo: "Combo",
  ultimate: "Suprema",
};

const CORES_NOTA: [CorNotaItem, string][] = [
  ["verde", "Verde"],
  ["azul", "Azul"],
  ["roxo", "Roxo"],
  ["dourado", "Dourado"],
  ["vermelho", "Vermelho"],
  ["cinza", "Cinza"],
];

const TAGS_PADRAO = [
  "Imbloqueável", "Sem armadura", "Área", "Projétil", "Ignora esquiva", "Ignora derrubada",
  "Atordoa", "Finta", "Rápido", "Gasta chakra", "Corpo a corpo", "Contra-ataque",
];

const TAG_CORES: Record<string, string> = {
  Imbloqueável: "#111015",
  "Sem armadura": "#8B2FD6",
  "Ignora derrubada": "#D8262A",
  "Ignora esquiva": "#C2185B",
  Área: "#1F6FD6",
  Projétil: "#4A3FB0",
  Atordoa: "#9A5A00",
  Finta: "#22735B",
  Rápido: "#00796B",
};

function rotuloPadraoAba(aba: string, rotulo?: string | null): string {
  if (rotulo && rotulo.trim()) return rotulo.trim();
  const encontrada = ABAS_PADRAO.find(([k]) => k === aba);
  if (encontrada) return encontrada[1];
  if (aba === "finalizadores") return "Finalizações";
  return aba.charAt(0).toUpperCase() + aba.slice(1);
}

function slugAba(texto: string): string {
  return (
    texto
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 32) || "custom"
  );
}

/** Roda uma ação da staff, mostra o aviso e recarrega os dados do servidor. */
function useAcaoStaff() {
  const router = useRouter();
  const { mostrarToast } = useApp();
  const [pendente, iniciar] = useTransition();
  const executar = (
    acao: () => Promise<{ ok: true } | { ok: false; mensagem: string }>,
    sucesso: string,
    depois?: () => void,
  ) => {
    iniciar(async () => {
      try {
        const r = await acao();
        if (!r.ok) {
          mostrarToast(r.mensagem, { erro: true });
          return;
        }
        mostrarToast(sucesso);
        depois?.();
        router.refresh();
      } catch {
        mostrarToast("Não foi possível falar com o servidor. Tente de novo.", { erro: true });
      }
    });
  };
  return { pendente, executar };
}

type RespostaAcao = Promise<{ ok: true } | { ok: false; mensagem: string }>;

/** O que as ferramentas de descrição, notas e técnicas chamam no servidor. */
export interface AcoesItemStaff {
  salvarDescricao: (e: { itemId: number | string; texto: string }) => RespostaAcao;
  adicionarNota: (e: { itemId: number | string; rotulo: string; valor: string; cor: CorNotaItem }) => RespostaAcao;
  editarNota: (e: { itemId: number | string; id: number; rotulo: string; valor: string; cor: CorNotaItem }) => RespostaAcao;
  removerNota: (e: { itemId: number | string; id: number }) => RespostaAcao;
  salvarTecnica: (e: Record<string, unknown> & { itemId: number | string }) => RespostaAcao;
  removerTecnica: (e: { itemId: number | string; id: number }) => RespostaAcao;
  reordenarTecnicas: (e: { itemId: number | string; ids: number[] }) => RespostaAcao;
  /** null = sem envio de arquivo (só link). */
  uploadMidia: ((fd: FormData) => Promise<
    { ok: true; data: { path: string; url: string; tipo: "imagem" | "video" } } | { ok: false; mensagem: string }
  >) | null;
}

export const ACOES_ITEM_SRYO: AcoesItemStaff = {
  salvarDescricao: salvarDescricaoItem,
  adicionarNota: adicionarNotaItem,
  editarNota: editarNotaItem,
  removerNota: removerNotaItem,
  salvarTecnica: salvarTecnicaItem,
  removerTecnica: removerTecnicaItem,
  reordenarTecnicas: reordenarTecnicasItem,
  uploadMidia: uploadMidiaItem,
};

// ---------------------------------------------------------------- Descrição

export function EditorDescricaoItem({
  itemId,
  acoes = ACOES_ITEM_SRYO,
  textoAtual,
  onFechar,
}: {
  itemId: number | string;
  /** Ações do servidor; padrão = loja de S Ryō (tabela itens). A Loja de Ryō passa as dela. */
  acoes?: AcoesItemStaff;
  textoAtual: string;
  onFechar: () => void;
}) {
  const [texto, setTexto] = useState(textoAtual);
  const { pendente, executar } = useAcaoStaff();

  const salvar = (e: FormEvent) => {
    e.preventDefault();
    executar(() => acoes.salvarDescricao({ itemId, texto }), "Descrição salva", onFechar);
  };

  return (
    <form className="md-edit" onSubmit={salvar} noValidate>
      <label className="sr-only" htmlFor="dTxt">Descrição do item</label>
      <textarea
        id="dTxt"
        maxLength={8000}
        value={texto}
        autoFocus
        onChange={(e) => setTexto(e.target.value)}
      />
      <p className="md-help">
        <span>
          Use <code>**negrito**</code>, <code>*itálico*</code>, <code>- item de lista</code> e{" "}
          <code>### Título</code>. Até 8.000 caracteres.
        </span>
        <span aria-live="polite">{texto.length}/8000</span>
      </p>
      <div className="acts">
        <button type="button" className="btn sec sm" onClick={onFechar} disabled={pendente}>
          <NarutoText>Cancelar</NarutoText>
        </button>
        <button className="btn sm" type="submit" disabled={pendente}>
          <NarutoText>{pendente ? "Salvando..." : "Salvar descrição"}</NarutoText>
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- Notas

export function BotaoRemoverNota({
  itemId,
  acoes = ACOES_ITEM_SRYO,
  notaId,
  rotulo,
}: {
  itemId: number | string;
  /** Ações do servidor; padrão = loja de S Ryō (tabela itens). A Loja de Ryō passa as dela. */
  acoes?: AcoesItemStaff;
  notaId: number;
  rotulo: string;
}) {
  const { pendente, executar } = useAcaoStaff();
  return (
    <button
      type="button"
      className="nx"
      aria-label={`Remover nota ${rotulo}`}
      disabled={pendente}
      onClick={() => {
        if (!window.confirm(`Remover a nota “${rotulo}” deste item?`)) return;
        executar(() => acoes.removerNota({ itemId, id: notaId }), `Nota “${rotulo}” removida`);
      }}
    >
      <SwIcon name="i-x" />
    </button>
  );
}

export function BotaoEditarNota({
  rotulo,
  onClick,
}: {
  rotulo: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="nx"
      aria-label={`Editar nota ${rotulo}`}
      onClick={onClick}
    >
      <SwIcon name="i-edit" />
    </button>
  );
}

export function SheetNotaItem({
  itemId,
  acoes = ACOES_ITEM_SRYO,
  nota,
  aberto,
  onFechar,
}: {
  itemId: number | string;
  /** Ações do servidor; padrão = loja de S Ryō (tabela itens). A Loja de Ryō passa as dela. */
  acoes?: AcoesItemStaff;
  nota: NotaItem | null;
  aberto: boolean;
  onFechar: () => void;
}) {
  const [rotulo, setRotulo] = useState(nota?.rotulo ?? "");
  const [valor, setValor] = useState(nota?.valor ?? "");
  const [cor, setCor] = useState<CorNotaItem>(nota?.cor ?? "verde");
  const [erro, setErro] = useState<string | null>(null);
  const { pendente, executar } = useAcaoStaff();

  const salvar = (e: FormEvent) => {
    e.preventDefault();
    if (!rotulo.trim() || !valor.trim()) {
      setErro("Preencha o rótulo e o valor.");
      return;
    }
    setErro(null);
    if (nota) {
      executar(
        () => acoes.editarNota({ itemId, id: nota.id, rotulo: rotulo.trim(), valor: valor.trim(), cor }),
        "Nota atualizada",
        onFechar,
      );
      return;
    }
    executar(
      () => acoes.adicionarNota({ itemId, rotulo: rotulo.trim(), valor: valor.trim(), cor }),
      "Nota adicionada",
      () => {
        setRotulo("");
        setValor("");
        onFechar();
      },
    );
  };

  return (
    <BottomSheet aberto={aberto} tituloId="h-nova-nota" onFechar={onFechar}>
      <h2 id="h-nova-nota" style={{ fontSize: "1.35rem", marginBottom: 10 }}>
        <NarutoText>{nota ? "Editar nota" : "Adicionar nota"}</NarutoText>
      </h2>
      <form className="tform" onSubmit={salvar} noValidate>
        <div className="row2">
          <label>
            Rótulo
            <input
              maxLength={30}
              placeholder="Ex.: Criador"
              list="nRotSug"
              autoComplete="off"
              value={rotulo}
              onChange={(e) => setRotulo(e.target.value)}
            />
          </label>
          <label>
            Valor
            <input
              maxLength={80}
              placeholder="Ex.: Raiden"
              autoComplete="off"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
            />
          </label>
        </div>
        <datalist id="nRotSug">
          {["Criador", "Requisito", "Limite", "Observação", "Origem", "Clã", "Rank", "Comando"].map((o) => (
            <option key={o}>{o}</option>
          ))}
        </datalist>
        <fieldset>
          <legend>Cor</legend>
          <div className="presets">
            {CORES_NOTA.map(([k, l]) => (
              <button key={k} type="button" aria-pressed={cor === k} onClick={() => setCor(k)}>
                <span className={`cor-dot nc-${k}`} aria-hidden="true" />
                {l}
              </button>
            ))}
          </div>
        </fieldset>
        {erro ? <p className="field-err" role="alert">{erro}</p> : null}
        <div className="acts">
          <button type="button" className="btn sec" onClick={onFechar} disabled={pendente}>
            <NarutoText>Cancelar</NarutoText>
          </button>
          <button className="btn" type="submit" disabled={pendente}>
            <NarutoText>{nota ? "Salvar nota" : "Adicionar nota"}</NarutoText>
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}


// ---------------------------------------------------------------- Técnicas

interface StatRascunho {
  rotulo: string;
  valor: string;
}

export interface TecnicaInicialEditor {
  /** ID no banco (undefined quando é nova técnica ou técnica sendo importada do JSON estático). */
  id?: number;
  aba: AbaTecnica;
  abaRotulo?: string | null;
  nome: string;
  tipo: TipoTecnica;
  descricao: string;
  comando?: string | null;
  condicoes?: string | null;
  requisitos?: string[];
  detalhes?: string | null;
  midiaUrl?: string | null;
  midiaPath?: string | null;
  midiaTipo?: "imagem" | "video" | null;
  tags: string[];
  stats: StatRascunho[];
}

export function SheetTecnica({
  itemId,
  acoes = ACOES_ITEM_SRYO,
  tecnica,
  abaInicial,
  abasExistentes = [],
  importarEstilo,
  aberto,
  onFechar,
}: {
  itemId: number | string;
  /** Ações do servidor; padrão = loja de S Ryō (tabela itens). A Loja de Ryō passa as dela. */
  acoes?: AcoesItemStaff;
  /** null = nova técnica. */
  tecnica: TecnicaInicialEditor | null;
  abaInicial: AbaTecnica;
  abasExistentes?: [string, string][];
  /** Preenchido quando o item ainda usa o catálogo estático (importa tudo automaticamente ao salvar). */
  importarEstilo?: {
    tecnicas: TecnicaImportavel[];
    substituirIndice?: number;
  };
  aberto: boolean;
  onFechar: () => void;
}) {
  const todasAbas = useMemo(() => {
    const mapa = new Map<string, string>(ABAS_PADRAO);
    for (const [k, l] of abasExistentes) {
      if (k && !mapa.has(k)) mapa.set(k, l || rotuloPadraoAba(k));
    }
    if (tecnica?.aba && !mapa.has(tecnica.aba)) {
      mapa.set(tecnica.aba, rotuloPadraoAba(tecnica.aba, tecnica.abaRotulo));
    }
    return Array.from(mapa.entries());
  }, [abasExistentes, tecnica]);

  const abaPadraoInicial = tecnica?.aba ?? (todasAbas.some(([k]) => k === abaInicial) ? abaInicial : "base");
  const [nome, setNome] = useState(tecnica?.nome ?? "");
  const [comando, setComando] = useState(tecnica?.comando ?? "");
  const [abaModo, setAbaModo] = useState<string>(abaPadraoInicial);
  const [abaCustomNome, setAbaCustomNome] = useState("");
  const [tipo, setTipo] = useState<TipoTecnica>(tecnica?.tipo ?? "especial");
  const [descricao, setDescricao] = useState(tecnica?.descricao ?? "");
  const [detalhes, setDetalhes] = useState(tecnica?.detalhes ?? "");
  const [condicoes, setCondicoes] = useState(tecnica?.condicoes ?? "");
  const [requisitosTxt, setRequisitosTxt] = useState((tecnica?.requisitos ?? []).join(", "));
  const [midiaPath, setMidiaPath] = useState<string | null>(tecnica?.midiaPath ?? null);
  const [midiaUrl, setMidiaUrl] = useState<string>(tecnica?.midiaPath ? "" : (tecnica?.midiaUrl ?? ""));
  const [midiaPreview, setMidiaPreview] = useState<string | null>(tecnica?.midiaUrl ?? null);
  const [midiaTipo, setMidiaTipo] = useState<"imagem" | "video" | null>(tecnica?.midiaTipo ?? null);
  const [enviandoMidia, setEnviandoMidia] = useState(false);

  const [tags, setTags] = useState<string[]>(tecnica?.tags ?? []);
  const [opcoesTags, setOpcoesTags] = useState<string[]>(() =>
    Array.from(new Set([...TAGS_PADRAO, ...(tecnica?.tags ?? [])])),
  );
  const [tagNova, setTagNova] = useState("");
  const [stats, setStats] = useState<StatRascunho[]>(
    tecnica?.stats.length
      ? tecnica.stats.map((s) => ({ rotulo: s.rotulo, valor: s.valor }))
      : [
          { rotulo: "Dano", valor: "" },
          { rotulo: "Gasto", valor: "" },
          { rotulo: "Cooldown", valor: "" },
        ],
  );
  const [erro, setErro] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { pendente, executar } = useAcaoStaff();

  const editandoExistente = Boolean(tecnica?.id || importarEstilo?.substituirIndice !== undefined);

  const alternarTag = (t: string) => {
    setErro(null);
    setTags((atual) => {
      if (atual.includes(t)) return atual.filter((x) => x !== t);
      if (atual.length >= 12) {
        setErro("Use no máximo 12 etiquetas.");
        return atual;
      }
      return [...atual, t];
    });
  };

  const criarTag = () => {
    const v = tagNova.trim().replace(/\s+/g, " ").slice(0, 40);
    if (!v) return;
    const existente = opcoesTags.find((x) => x.toLowerCase() === v.toLowerCase());
    if (!existente) setOpcoesTags((o) => [...o, v]);
    const alvo = existente ?? v;
    if (!tags.includes(alvo)) alternarTag(alvo);
    setTagNova("");
  };

  const enviarArquivoMidia = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErro(null);
    setEnviandoMidia(true);
    try {
      const fd = new FormData();
      fd.set("itemId", String(itemId));
      fd.set("file", await comprimirImagem(file, 1280));
      if (!acoes.uploadMidia) return;
      const r = await acoes.uploadMidia(fd);
      if (!r.ok) {
        setErro(r.mensagem);
        return;
      }
      setMidiaPath(r.data.path);
      setMidiaUrl("");
      setMidiaPreview(r.data.url);
      setMidiaTipo(r.data.tipo);
    } catch {
      setErro("Não foi possível enviar o arquivo. Confira a internet e tente de novo.");
    } finally {
      setEnviandoMidia(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const limparMidia = () => {
    setMidiaPath(null);
    setMidiaUrl("");
    setMidiaPreview(null);
    setMidiaTipo(null);
  };

  const salvar = (e: FormEvent) => {
    e.preventDefault();
    if (nome.trim().length < 2) return setErro("O nome precisa de pelo menos 2 letras.");
    if (descricao.trim().length < 1) return setErro("Descreva a técnica.");

    let abaFinal = abaModo;
    let abaRotuloFinal: string | null = null;
    if (abaModo === "__nova__") {
      if (!abaCustomNome.trim()) return setErro("Digite o nome da nova aba.");
      abaFinal = slugAba(abaCustomNome.trim());
      abaRotuloFinal = abaCustomNome.trim().slice(0, 40);
    } else {
      const encontrada = todasAbas.find(([k]) => k === abaModo);
      abaRotuloFinal = encontrada ? encontrada[1] : null;
    }

    const urlLimpa = midiaUrl.trim();
    if (!midiaPath && urlLimpa && !/^https:\/\/.+/.test(urlLimpa)) {
      return setErro("A URL da mídia precisa começar com https://");
    }

    setErro(null);
    const statsValidos = stats
      .map((s) => ({ rotulo: s.rotulo.trim(), valor: s.valor.trim() }))
      .filter((s) => s.rotulo && s.valor);

    const requisitos = requisitosTxt
      .split(/[\n,]+/)
      .map((r) => r.trim().slice(0, 80))
      .filter(Boolean)
      .slice(0, 8);

    const tipoMidiaFinal: "imagem" | "video" | null = midiaPath
      ? (midiaTipo ?? "imagem")
      : urlLimpa
        ? (/\.(mp4|webm)(\?.*)?$/i.test(urlLimpa) ? "video" : "imagem")
        : null;

    executar(
      () =>
        acoes.salvarTecnica({
          itemId,
          ...(tecnica?.id ? { tecnicaId: tecnica.id } : {}),
          aba: abaFinal,
          abaRotulo: abaRotuloFinal,
          nome: nome.trim(),
          tipo,
          descricao: descricao.trim(),
          comando: comando.trim() || null,
          condicoes: condicoes.trim() || null,
          requisitos,
          detalhes: detalhes.trim() || null,
          midiaPath: midiaPath || null,
          midiaUrl: midiaPath ? null : (urlLimpa || null),
          midiaTipo: tipoMidiaFinal,
          tags,
          stats: statsValidos,
          ...(importarEstilo ? { importarEstilo } : {}),
        }),
      editandoExistente ? "Técnica salva" : "Técnica adicionada",
      onFechar,
    );
  };

  const urlAtivaPreview = midiaPath ? midiaPreview : (midiaUrl.trim() || null);
  const ehVideoPreview =
    midiaTipo === "video" || (urlAtivaPreview ? /\.(mp4|webm)(\?.*)?$/i.test(urlAtivaPreview) : false);

  return (
    <BottomSheet aberto={aberto} tituloId="h-tecnica" onFechar={pendente || enviandoMidia ? () => {} : onFechar} className="wide">
      <h2 id="h-tecnica" style={{ fontSize: "1.35rem", marginBottom: 10 }}>
        <NarutoText>{editandoExistente ? "Editar técnica" : "Nova técnica"}</NarutoText>
      </h2>
      <form className="tform" onSubmit={salvar} noValidate>
        <div className="row2">
          <label>
            Nome
            <input
              maxLength={100}
              placeholder="Ex.: Eclipse rubro"
              autoComplete="off"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
            />
          </label>
          <label>
            Comando no Discord (opcional)
            <input
              maxLength={60}
              placeholder="Ex.: !akimichi"
              autoComplete="off"
              value={comando}
              onChange={(e) => setComando(e.target.value)}
            />
          </label>
        </div>

        <div className="row2">
          <label>
            Aba
            <select value={abaModo} onChange={(e) => setAbaModo(e.target.value)}>
              {todasAbas.map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
              <option value="__nova__">+ Nova aba personalizada…</option>
            </select>
          </label>
          <label>
            Tipo
            <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoTecnica)}>
              {Object.entries(TIPOS_TECNICA).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </select>
          </label>
        </div>

        {abaModo === "__nova__" ? (
          <label>
            Nome da nova aba
            <input
              maxLength={40}
              placeholder="Ex.: Fase 2, Água, Modo Sábio..."
              value={abaCustomNome}
              onChange={(e) => setAbaCustomNome(e.target.value)}
            />
          </label>
        ) : null}

        <fieldset>
          <legend>GIF, imagem ou vídeo (opcional)</legend>
          <div style={{ display: "grid", gap: 8 }}>
            <div className="acts" style={{ justifyContent: "flex-start" }}>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
                hidden
                onChange={(e) => void enviarArquivoMidia(e)}
              />
              {acoes.uploadMidia ? (
                <button
                  type="button"
                  className="btn sec sm"
                  disabled={enviandoMidia || pendente}
                  onClick={() => fileRef.current?.click()}
                >
                  <SwIcon name="i-img" />
                  <NarutoText>{enviandoMidia ? "Enviando..." : "Enviar arquivo"}</NarutoText>
                </button>
              ) : null}
              {urlAtivaPreview ? (
                <button type="button" className="btn sec sm" onClick={limparMidia} disabled={pendente}>
                  <SwIcon name="i-x" />
                  <NarutoText>Remover mídia</NarutoText>
                </button>
              ) : null}
            </div>
            <input
              type="url"
              placeholder={acoes.uploadMidia ? "Ou cole o link HTTPS de um GIF / imagem / vídeo" : "Cole o link HTTPS de um GIF / imagem / vídeo"}
              value={midiaPath ? "" : midiaUrl}
              disabled={Boolean(midiaPath) || enviandoMidia}
              onChange={(e) => {
                setMidiaUrl(e.target.value);
                setMidiaTipo(/\.(mp4|webm)(\?.*)?$/i.test(e.target.value) ? "video" : "imagem");
              }}
            />
            {urlAtivaPreview ? (
              <div style={{ maxWidth: 240, borderRadius: 8, overflow: "hidden", border: "2px solid var(--ol)" }}>
                {ehVideoPreview ? (
                  <video src={urlAtivaPreview} muted loop playsInline controls style={{ width: "100%", display: "block" }} />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={urlAtivaPreview} alt="Prévia da técnica" style={{ width: "100%", display: "block" }} />
                )}
              </div>
            ) : null}
          </div>
        </fieldset>

        <label>
          Descrição
          <textarea
            rows={4}
            maxLength={4000}
            placeholder="O que a técnica faz, quando usar, efeitos"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
          />
        </label>

        <div className="row2">
          <label>
            Condições (opcional)
            <input
              maxLength={300}
              placeholder="Ex.: Requer Modo 2"
              value={condicoes}
              onChange={(e) => setCondicoes(e.target.value)}
            />
          </label>
          <label>
            Requisitos (opcional, separados por vírgula)
            <input
              maxLength={300}
              placeholder="Ex.: Rank Jōnin, 500 Chakra"
              value={requisitosTxt}
              onChange={(e) => setRequisitosTxt(e.target.value)}
            />
          </label>
        </div>

        <label>
          Detalhes completos (opcional — aparece em &ldquo;Ver detalhes completos&rdquo;)
          <textarea
            rows={3}
            maxLength={8000}
            placeholder="Texto longo, observações de RP, interações..."
            value={detalhes}
            onChange={(e) => setDetalhes(e.target.value)}
          />
        </label>

        <fieldset>
          <legend>Etiquetas (até 12)</legend>
          <div className="presets">
            {opcoesTags.map((t) => (
              <button key={t} type="button" aria-pressed={tags.includes(t)} onClick={() => alternarTag(t)}>
                {t}
              </button>
            ))}
          </div>
          <div className="tagnova">
            <label className="sr-only" htmlFor="tTagN">Outra etiqueta</label>
            <input
              id="tTagN"
              maxLength={40}
              placeholder="Outra etiqueta"
              autoComplete="off"
              value={tagNova}
              onChange={(e) => setTagNova(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  criarTag();
                }
              }}
            />
            <button type="button" className="btn sec sm" onClick={criarTag}>
              <NarutoText>Criar</NarutoText>
            </button>
          </div>
        </fieldset>

        <fieldset>
          <legend>Números no rodapé (até 6)</legend>
          <p className="md-help" style={{ marginBottom: 6 }}>Linhas sem valor não aparecem no card.</p>
          <div className="statrows">
            {stats.map((s, i) => (
              <div className="statrow" key={i}>
                <input
                  aria-label="Rótulo do número"
                  maxLength={30}
                  placeholder="Rótulo (ex.: Dano)"
                  value={s.rotulo}
                  onChange={(e) =>
                    setStats((l) => l.map((x, j) => (j === i ? { ...x, rotulo: e.target.value } : x)))
                  }
                />
                <input
                  aria-label="Valor do número"
                  maxLength={80}
                  placeholder="Valor (ex.: 1.500)"
                  value={s.valor}
                  onChange={(e) =>
                    setStats((l) => l.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)))
                  }
                />
                <button
                  type="button"
                  className="btn sec sm"
                  aria-label="Remover número"
                  onClick={() => setStats((l) => l.filter((_, j) => j !== i))}
                >
                  <SwIcon name="i-x" />
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            className="btn sec sm"
            style={{ marginTop: 6 }}
            disabled={stats.length >= 6}
            onClick={() => setStats((l) => [...l, { rotulo: "", valor: "" }])}
          >
            <SwIcon name="i-plus" />
            <NarutoText>Adicionar número</NarutoText>
          </button>
        </fieldset>

        {erro ? <p className="field-err" role="alert">{erro}</p> : null}
        <div className="acts">
          <button type="button" className="btn sec" onClick={onFechar} disabled={pendente || enviandoMidia}>
            <NarutoText>Cancelar</NarutoText>
          </button>
          <button className="btn" type="submit" disabled={pendente || enviandoMidia}>
            <NarutoText>{editandoExistente ? "Salvar técnica" : "Adicionar técnica"}</NarutoText>
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}

/** Técnicas cadastradas/gerenciadas pela staff no banco (item_tecnicas), com abas dinâmicas e reordenação. */
export function TecnicasDoBanco({
  itemId,
  acoes = ACOES_ITEM_SRYO,
  tecnicas,
  staff,
  aba,
  onAba,
  onEditar,
  podeRestaurar = false,
}: {
  itemId: number | string;
  /** Ações do servidor; padrão = loja de S Ryō (tabela itens). A Loja de Ryō passa as dela. */
  acoes?: AcoesItemStaff;
  tecnicas: TecnicaItem[];
  staff: boolean;
  aba: AbaTecnica;
  onAba: (a: AbaTecnica) => void;
  onEditar: (t: TecnicaItem) => void;
  podeRestaurar?: boolean;
}) {
  const { mostrarToast } = useApp();
  const { pendente, executar } = useAcaoStaff();
  const [excluindo, setExcluindo] = useState<TecnicaItem | null>(null);
  const [confirmandoRestaurar, setConfirmandoRestaurar] = useState(false);
  const [copiadoId, setCopiadoId] = useState<number | null>(null);

  const abas = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const t of tecnicas) {
      if (!mapa.has(t.aba)) {
        mapa.set(t.aba, rotuloPadraoAba(t.aba, t.abaRotulo));
      }
    }
    if (mapa.size === 0 && staff) {
      for (const [k, l] of ABAS_PADRAO.slice(0, 3)) {
        mapa.set(k, l);
      }
    }
    const peso = (id: string) => {
      if (id === "base") return 0;
      if (id === "despertar") return 80;
      if (id === "modos") return 90;
      if (id === "finalizacao" || id === "finalizadores") return 100;
      return 50;
    };
    return Array.from(mapa.entries()).sort((a, b) => {
      const pa = peso(a[0]);
      const pb = peso(b[0]);
      if (pa !== pb) return pa - pb;
      return a[1].localeCompare(b[1], "pt-BR");
    });
  }, [staff, tecnicas]);

  const abaAtiva = abas.some(([k]) => k === aba) ? aba : (abas[0]?.[0] ?? "base");
  const lista = useMemo(
    () =>
      tecnicas
        .filter((t) => t.aba === abaAtiva)
        .sort((a, b) => a.ordem - b.ordem || a.id - b.id),
    [abaAtiva, tecnicas],
  );

  const mover = (index: number, direcao: -1 | 1) => {
    const destino = index + direcao;
    if (destino < 0 || destino >= lista.length) return;
    const novaOrdem = [...lista];
    const [movido] = novaOrdem.splice(index, 1);
    novaOrdem.splice(destino, 0, movido);
    executar(
      () => acoes.reordenarTecnicas({ itemId, ids: novaOrdem.map((t) => t.id) }),
      "Ordem atualizada",
    );
  };

  const copiarComando = (t: TecnicaItem) => {
    if (!t.comando) return;
    navigator.clipboard?.writeText(t.comando).catch(() => {});
    setCopiadoId(t.id);
    mostrarToast(`Comando copiado: ${t.comando}`);
    setTimeout(() => setCopiadoId((cur) => (cur === t.id ? null : cur)), 1400);
  };

  return (
    <div className="tec-panel">
      {abas.length > 1 || (staff && podeRestaurar) ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          {abas.length > 1 ? (
            <div className="tec-tabs" role="tablist" aria-label="Grupos de técnicas">
              {abas.map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={abaAtiva === k}
                  onClick={() => onAba(k)}
                >
                  <NarutoText>{l}</NarutoText>{" "}
                  <span className="cnt">{tecnicas.filter((t) => t.aba === k).length}</span>
                </button>
              ))}
            </div>
          ) : <span />}
          {staff && podeRestaurar ? (
            <button
              type="button"
              className="btn sec sm"
              disabled={pendente}
              onClick={() => setConfirmandoRestaurar(true)}
            >
              Restaurar padrão do catálogo
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="tec-list">
        {lista.length === 0 ? (
          <div className="empty">
            <b><NarutoText>Nenhuma técnica nesta aba</NarutoText></b>
            {staff ? "Use “Nova técnica” para adicionar a primeira." : "Este item não possui técnicas cadastradas."}
          </div>
        ) : (
          lista.map((t, idx) => (
            <article key={t.id} className={`tec t-${t.tipo}${t.midiaUrl ? "" : " nomedia"}${staff ? "" : " player"}`}>
              <div className="tec-h">
                <h3><NarutoText>{t.nome}</NarutoText></h3>
                <div className="tec-h-badges">
                  <span className="tbadge"><NarutoText>{TIPOS_TECNICA[t.tipo]}</NarutoText></span>
                  {t.comando ? (
                    <button
                      type="button"
                      className={`tec-cmd-pill${copiadoId === t.id ? " copiado" : ""}`}
                      onClick={() => copiarComando(t)}
                      title="Clique para copiar o comando"
                    >
                      <code>{copiadoId === t.id ? "✓ Copiado!" : t.comando}</code>
                    </button>
                  ) : null}
                </div>
              </div>
              <div className="tec-b">
                <div className="tmedia">
                  {t.midiaUrl ? (
                    t.midiaTipo === "video" ? (
                      <video
                        className="tec-vid"
                        src={t.midiaUrl}
                        muted
                        loop
                        playsInline
                        controls
                        preload="metadata"
                        aria-label={`Demonstração de ${t.nome}`}
                      />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={t.midiaUrl} alt={`GIF de ${t.nome}`} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
                    )
                  ) : (
                    <div className="ph tec-falha">
                      <span style={{ fontWeight: 900, fontSize: 22 }} aria-hidden="true">!</span>
                      <small>Sem mídia</small>
                    </div>
                  )}
                </div>
                <div>
                  <div className="tec-desc-box">
                    {t.descricao.split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}
                  </div>
                  {t.condicoes ? (
                    <div>
                      <span className="tec-cond-pill">{t.condicoes}</span>
                    </div>
                  ) : null}
                  {t.requisitos && t.requisitos.length > 0 ? (
                    <div>
                      <span className="tec-cond-pill">Requisito: {t.requisitos.join(" · ")}</span>
                    </div>
                  ) : null}
                  {t.tags.length ? (
                    <div className="ttags" style={{ marginTop: 10 }}>
                      {t.tags.map((g) => (
                        <span key={g} className="ttag" style={{ "--tg": TAG_CORES[g] || "#5B4BB7" } as CSSProperties}>
                          <NarutoText>{g}</NarutoText>
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {t.detalhes ? (
                    <details>
                      <summary className="tec-det-toggle">▾ Ver detalhes completos</summary>
                      <div className="tec-detalhes-box">
                        {t.detalhes.split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}
                      </div>
                    </details>
                  ) : null}
                </div>
              </div>
              {t.stats.length ? (
                <dl className="tstats" style={{ "--n": t.stats.length } as CSSProperties}>
                  {t.stats.map((s, i) => (
                    <div key={i}>
                      <dt><small>{s.rotulo}</small></dt>
                      <dd><b>{s.valor}</b></dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              {staff ? (
                <div className="tec-adm">
                  {lista.length > 1 ? (
                    <>
                      <button
                        type="button"
                        className="btn sec sm"
                        aria-label={`Subir ${t.nome}`}
                        disabled={pendente || idx === 0}
                        onClick={() => mover(idx, -1)}
                      >
                        <SwIcon name="i-up" />
                      </button>
                      <button
                        type="button"
                        className="btn sec sm"
                        aria-label={`Descer ${t.nome}`}
                        disabled={pendente || idx === lista.length - 1}
                        onClick={() => mover(idx, 1)}
                      >
                        <SwIcon name="i-down" />
                      </button>
                    </>
                  ) : null}
                  <button type="button" className="btn sec sm" onClick={() => onEditar(t)} disabled={pendente}>
                    <SwIcon name="i-edit" />
                    <NarutoText>Editar</NarutoText>
                  </button>
                  <button
                    type="button"
                    className="btn sec sm"
                    aria-label={`Excluir ${t.nome}`}
                    onClick={() => setExcluindo(t)}
                    disabled={pendente}
                  >
                    <SwIcon name="i-trash" />
                  </button>
                </div>
              ) : null}
            </article>
          ))
        )}
      </div>

      <BottomSheet aberto={Boolean(excluindo)} tituloId="h-excluir-tec" onFechar={() => setExcluindo(null)}>
        <h2 id="h-excluir-tec" style={{ fontSize: "1.35rem", marginBottom: 8 }}>
          <NarutoText>{`Excluir “${excluindo?.nome ?? ""}”?`}</NarutoText>
        </h2>
        <p className="sh-desc">A técnica some da página do item para todos os jogadores.</p>
        <div className="acts" style={{ marginTop: 16 }}>
          <button type="button" className="btn sec" onClick={() => setExcluindo(null)}>
            <NarutoText>Cancelar</NarutoText>
          </button>
          <button
            type="button"
            className="btn"
            disabled={pendente}
            onClick={() => {
              const alvo = excluindo;
              if (!alvo) return;
              executar(
                () => acoes.removerTecnica({ itemId, id: alvo.id }),
                "Técnica excluída",
                () => setExcluindo(null),
              );
            }}
          >
            <NarutoText>Excluir técnica</NarutoText>
          </button>
        </div>
      </BottomSheet>

      <BottomSheet
        aberto={confirmandoRestaurar}
        tituloId="h-restaurar-tecs"
        onFechar={() => setConfirmandoRestaurar(false)}
      >
        <h2 id="h-restaurar-tecs" style={{ fontSize: "1.35rem", marginBottom: 8 }}>
          <NarutoText>Restaurar técnicas padrão?</NarutoText>
        </h2>
        <p className="sh-desc">
          As edições feitas manualmente neste item serão descartadas e ele voltará a mostrar as técnicas originais do catálogo.
        </p>
        <div className="acts" style={{ marginTop: 16 }}>
          <button type="button" className="btn sec" onClick={() => setConfirmandoRestaurar(false)}>
            <NarutoText>Cancelar</NarutoText>
          </button>
          <button
            type="button"
            className="btn"
            disabled={pendente}
            onClick={() =>
              executar(
                () => restaurarTecnicasEstiloItem(itemId),
                "Técnicas restauradas para o padrão do catálogo",
                () => setConfirmandoRestaurar(false),
              )
            }
          >
            <NarutoText>Restaurar padrão</NarutoText>
          </button>
        </div>
      </BottomSheet>
    </div>
  );
}
