"use client";

import { comprimirImagem } from "@/lib/imagem-compressao";
import { Sons } from "@/lib/sons";
import "@/components/staff-combate.css";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import type { DragEvent, FormEvent, ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { NarutoText } from "@/components/NarutoText";
import { SwIcon } from "@/components/Icons";
import { KANJI_RANK } from "@/components/CarteirinhaNinja";
import { excluirEvento, salvarEvento } from "@/app/eventos/actions";
import { listarLootboxTiposAction } from "@/app/lootbox/actions";
import { uploadMidiaItem } from "@/app/loja/staff-actions";
import type { EventoAgenda, IconeUiId } from "@/types";
import "./editor-evento.css";
import { campoBrasiliaParaIso, isoParaCampoBrasilia } from "@/lib/campo-data";

// Estilos de capa que o card de evento já sabe desenhar (classes ev-v-* da página de Eventos).
const TEMAS_CAPA: { valor: string; rotulo: string }[] = [
  { valor: "", rotulo: "Automático (pelo status)" },
  { valor: "coral", rotulo: "Coral (Festival)" },
  { valor: "ouro", rotulo: "Ouro (Lendário)" },
  { valor: "azul", rotulo: "Azul (Torneio)" },
  { valor: "torii", rotulo: "Torii (Vermelho)" },
  { valor: "floresta", rotulo: "Floresta (Verde)" },
  { valor: "noite", rotulo: "Noite (Escuro)" },
];

const CLASSE_CAPA: Record<string, string> = {
  coral: "ev-v-coral",
  azul: "ev-v-azul",
  torii: "ev-v-torii",
  floresta: "ev-v-floresta",
  ouro: "ev-v-ouro",
  noite: "ev-v-noite",
};

/** Limites espelhados de src/app/eventos/actions.ts e das checks do banco (0001 / 0027). */
const MAX = { nome: 60, resumo: 400, recompensa: 120, texto: 120, detalhes: 4000, kanji: 4, url: 500 } as const;
const DESCONTO_MAX = 90;

/** Patentes do RP (mesma lista da ficha ninja) como sugestão de requisito. */
const SUGESTOES_REQUISITO = Object.keys(KANJI_RANK).flatMap((r) => [r, `Rank ${r}+`]);

// ---------- Recompensa montada por partes ----------
// O banco guarda um texto só ("50.000 S Ryō + 200 XP + Título exclusivo").
// O editor separa esse texto em partes e junta de novo ao salvar.

type TipoRecompensa = "sryo" | "stoken" | "xp" | "item" | "lootbox" | "titulo" | "texto";
type TipoLootboxOpt = { id: number; nome: string; ativa: boolean; esferas: number };

const TIPOS_RECOMPENSA: { tipo: TipoRecompensa; rotulo: string; numerico: boolean; sufixo?: string; dica: string }[] = [
  { tipo: "sryo", rotulo: "S Ryō", numerico: true, sufixo: "S Ryō", dica: "50000" },
  { tipo: "stoken", rotulo: "S Token", numerico: true, sufixo: "S Token", dica: "10" },
  { tipo: "xp", rotulo: "XP", numerico: true, sufixo: "XP", dica: "200" },
  { tipo: "item", rotulo: "Item", numerico: false, dica: "Ex.: Pergaminho de invocação" },
  { tipo: "lootbox", rotulo: "Lootbox", numerico: false, dica: "Ex.: Caixa Shinobi" },
  { tipo: "titulo", rotulo: "Título", numerico: false, dica: "Ex.: Campeão dos Três Clãs" },
  { tipo: "texto", rotulo: "Outro", numerico: false, dica: "Benefício livre" },
];

let cacheLootboxesEvento: Promise<TipoLootboxOpt[]> | null = null;
function carregarLootboxesEvento() {
  cacheLootboxesEvento ??= listarLootboxTiposAction().catch(() => {
    cacheLootboxesEvento = null;
    return [];
  });
  return cacheLootboxesEvento;
}

interface ParteRecompensa {
  id: number;
  tipo: TipoRecompensa;
  valor: string;
  qtd?: string;
}

let proximoIdParte = 1;
const novaParte = (tipo: TipoRecompensa, valor = "", qtd?: string): ParteRecompensa => ({
  id: proximoIdParte++,
  tipo,
  valor,
  ...(tipo === "lootbox" ? { qtd: qtd ?? "1" } : {}),
});

const formatoNumero = new Intl.NumberFormat("pt-BR");

function textoDaParte(p: ParteRecompensa): string {
  const def = TIPOS_RECOMPENSA.find((t) => t.tipo === p.tipo)!;
  const v = p.valor.trim();
  if (!v) return "";
  if (def.numerico) {
    const n = Number(v.replace(/\D/g, ""));
    return n > 0 ? `${formatoNumero.format(n)} ${def.sufixo}` : "";
  }
  if (p.tipo === "lootbox") {
    const qtd = Math.max(1, Number((p.qtd ?? "1").replace(/\D/g, "")) || 1);
    return /^lootbox/i.test(v) ? `${qtd}x ${v}` : `${qtd}x Lootbox · ${v}`;
  }
  if (p.tipo === "titulo") return /^t[ií]tulo\b/i.test(v) ? v : `Título ${v}`;
  return v;
}

function juntarRecompensa(partes: ParteRecompensa[]): string {
  return partes.map(textoDaParte).filter(Boolean).join(" + ");
}

/** Texto salvo → partes. O que não for reconhecido vira texto livre (nada se perde). */
function separarRecompensa(texto: string | null | undefined): ParteRecompensa[] {
  const bruto = (texto ?? "").trim();
  if (!bruto) return [];
  return bruto.split(/\s+\+\s+|\s*;\s*/).filter(Boolean).map((pedaco) => {
    const m = pedaco.match(/^\+?\s*([\d.\s]+)\s*(s\s*ry[oō]|ry[oō]|s\s*tokens?|tokens?|xp)$/i);
    if (m) {
      const n = m[1].replace(/\D/g, "");
      const u = m[2].toLowerCase().replace(/\s/g, "");
      const tipo: TipoRecompensa = u.includes("token") ? "stoken" : u === "xp" ? "xp" : "sryo";
      return novaParte(tipo, n);
    }
    const lbSep = pedaco.match(/^(\d+)\s*[x×]?\s*lootbox(?:es)?\s*[·:-]\s*(.+)$/i);
    if (lbSep) return novaParte("lootbox", lbSep[2].trim(), lbSep[1]);
    const lbNome = pedaco.match(/^(\d+)\s*[x×]?\s*(lootbox(?:es)?(?:\s+.+)?)$/i);
    if (lbNome) return novaParte("lootbox", lbNome[2].trim(), lbNome[1]);
    if (/^lootbox(?:es)?\b/i.test(pedaco)) return novaParte("lootbox", pedaco.trim(), "1");
    if (/^t[ií]tulo\s+/i.test(pedaco)) return novaParte("titulo", pedaco.replace(/^t[ií]tulo\s+/i, ""));
    return novaParte("texto", pedaco);
  });
}

// ---------- Datas ----------

/** ISO → valor de <input type="datetime-local"> no horário de Brasília. */
function paraCampoLocal(iso: string | null | undefined, padraoMs: number): string {
  return isoParaCampoBrasilia(iso) || isoParaCampoBrasilia(padraoMs);
}

/** Valor do campo local → ISO com fuso (o banco guarda timestamptz). */
function paraIso(local: string): string | null {
  return campoBrasiliaParaIso(local);
}

function duracaoLegivel(inicio: string, fim: string): string | null {
  const a = Date.parse(inicio);
  const b = Date.parse(fim);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return null;
  const horas = Math.round((b - a) / 3_600_000);
  if (horas < 24) return `${horas} h de duração`;
  const dias = Math.floor(horas / 24);
  const resto = horas % 24;
  return `${dias} dia${dias > 1 ? "s" : ""}${resto ? ` e ${resto} h` : ""} de duração`;
}

// ---------- Peças visuais ----------

function Secao({ n, titulo, icone, children }: { n: string; titulo: string; icone: IconeUiId; children: ReactNode }) {
  const id = useId();
  return (
    <section className="eve-sec" aria-labelledby={id}>
      <header className="eve-sec-head">
        <span className="eve-sec-ic" aria-hidden="true">
          <SwIcon name={icone} />
        </span>
        <h3 id={id}>
          <NarutoText>{titulo}</NarutoText>
        </h3>
        <span className="eve-sec-n" aria-hidden="true">{n}</span>
      </header>
      <div className="eve-sec-body">{children}</div>
    </section>
  );
}

const Obrigatorio = () => (
  <span className="eve-obr" aria-hidden="true">*</span>
);
const Opcional = () => <span className="eve-opc">(opcional)</span>;

export function EditorEventoStaff({
  evento,
  onFechar,
}: {
  /** null = novo evento. */
  evento: EventoAgenda | null;
  onFechar: () => void;
}) {
  const router = useRouter();
  const { mostrarToast, itens, gargantaItens } = useApp();
  const [pendente, iniciar] = useTransition();
  const uid = useId();
  const idCampo = (nome: string) => `${uid}-${nome}`;

  const [nome, setNome] = useState(evento?.nome ?? "");
  const [descricao, setDescricao] = useState(evento?.descricao ?? "");
  const [inicio, setInicio] = useState(() => paraCampoLocal(evento?.inicioIso, Date.now()));
  const [fim, setFim] = useState(() => paraCampoLocal(evento?.fimIso, Date.now() + 7 * 86400000));
  const [desconto, setDesconto] = useState(String(evento?.descontoPct ?? 0));
  const [ativo, setAtivo] = useState(evento?.habilitado ?? true);
  const [partes, setPartes] = useState<ParteRecompensa[]>(() => separarRecompensa(evento?.recompensa));
  const [lootboxes, setLootboxes] = useState<TipoLootboxOpt[]>([]);
  useEffect(() => {
    let vivo = true;
    void carregarLootboxesEvento().then((l) => {
      if (vivo) setLootboxes(l);
    });
    return () => {
      vivo = false;
    };
  }, []);
  const [requisito, setRequisito] = useState(evento?.requisito ?? "");
  const [localRp, setLocalRp] = useState(evento?.localRp ?? "");
  const [detalhes, setDetalhes] = useState(evento?.detalhes ?? "");
  const [kanji, setKanji] = useState(evento?.kanji ?? "");
  const [thumb, setThumb] = useState(evento?.thumb ?? "");
  const [thumbImg, setThumbImg] = useState(evento?.thumbImg ?? "");
  const [nomeArquivo, setNomeArquivo] = useState<string | null>(null);
  const [enviandoImg, setEnviandoImg] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [campoErro, setCampoErro] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const capaOriginal = evento?.thumbImg ?? "";

  const recompensa = useMemo(() => juntarRecompensa(partes), [partes]);
  const recompensaLonga = recompensa.length > MAX.recompensa;
  const duracao = duracaoLegivel(inicio, fim);
  const fimAntes =
    Number.isFinite(Date.parse(inicio)) && Number.isFinite(Date.parse(fim)) && Date.parse(fim) <= Date.parse(inicio);

  const capaLimpa = thumbImg.trim();
  // URL nova só https; uma capa antiga do próprio site ("/...") continua valendo se não for trocada.
  const capaValida = !capaLimpa || /^https:\/\/\S+$/.test(capaLimpa) || capaLimpa === capaOriginal;
  const classeCapa = capaLimpa && capaValida
    ? "ev-v-custom"
    : CLASSE_CAPA[thumb] ?? (ativo ? "ev-v-coral" : "ev-v-ouro");
  const kanjiPrevia = kanji.trim() || (ativo ? "祭" : "忍");
  const ocupado = pendente || enviandoImg;

  /** Mensagem vazia limpa o erro. */
  const falhar = (mensagem: string, campo: string | null = null) => {
    setErro(mensagem || null);
    setCampoErro(campo);
    if (mensagem) mostrarToast(mensagem, { erro: true });
  };
  const erroEm = (campo: string) => (campoErro === campo ? true : undefined);

  const enviarArquivo = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
      return falhar("Envie uma imagem PNG, JPG, WEBP ou GIF.", "capa");
    }
    if (file.size > 8 * 1024 * 1024) return falhar("A imagem deve ter no máximo 8 MB.", "capa");
    falhar("");
    setEnviandoImg(true);
    try {
      const fd = new FormData();
      fd.set("permitirVideo", "false");
      fd.set("pasta", "eventos");
      fd.set("file", await comprimirImagem(file, 1600));
      const r = await uploadMidiaItem(fd);
      if (!r.ok) return falhar(r.mensagem, "capa");
      setThumbImg(r.data.url);
      setNomeArquivo(file.name);
    } catch {
      falhar("Não foi possível enviar a imagem. Confira a internet e tente de novo.", "capa");
    } finally {
      setEnviandoImg(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const soltar = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setArrastando(false);
    if (ocupado) return;
    void enviarArquivo(e.dataTransfer.files?.[0]);
  };

  const padraoLootbox = () => (lootboxes.find((l) => l.ativa) ?? lootboxes[0])?.nome ?? "";
  const adicionarParte = (tipo: TipoRecompensa) =>
    setPartes((ps) => [...ps, novaParte(tipo, tipo === "lootbox" ? padraoLootbox() : "")]);
  const mudarParte = (id: number, dados: Partial<ParteRecompensa>) =>
    setPartes((ps) => ps.map((p) => (p.id === id ? { ...p, ...dados } : p)));
  const removerParte = (id: number) => setPartes((ps) => ps.filter((p) => p.id !== id));

  const salvar = (e: FormEvent) => {
    e.preventDefault();
    const inicioIso = paraIso(inicio);
    const fimIso = paraIso(fim);
    const descontoNum = Number(desconto);
    if (nome.trim().length < 3) return falhar("O nome precisa de pelo menos 3 letras.", "nome");
    if (descricao.trim().length < 3) return falhar("Escreva o resumo do card (pelo menos 3 letras).", "descricao");
    if (!inicioIso || !fimIso) return falhar("Preencha o início e o fim.", "fim");
    if (Date.parse(fimIso) <= Date.parse(inicioIso)) return falhar("O fim precisa ser depois do início.", "fim");
    if (!Number.isInteger(descontoNum) || descontoNum < 0 || descontoNum > DESCONTO_MAX) {
      return falhar(`O desconto vai de 0 a ${DESCONTO_MAX}%.`, "desconto");
    }
    if (recompensaLonga) {
      return falhar(`A recompensa passa de ${MAX.recompensa} caracteres. Resuma alguma parte.`, "recompensa");
    }
    if (!capaValida) return falhar("A URL da imagem precisa começar com https://.", "capa");
    falhar("");
    iniciar(async () => {
      let r: Awaited<ReturnType<typeof salvarEvento>>;
      try {
        r = await salvarEvento({
        ...(evento ? { id: Number(evento.id) } : {}),
        nome: nome.trim(),
        descricao: descricao.trim(),
        inicio: inicioIso,
        fim: fimIso,
        descontoPct: descontoNum,
        ativo,
        recompensa: recompensa.trim() || null,
        requisito: requisito.trim() || null,
        localRp: localRp.trim() || null,
        detalhes: detalhes.trim() || null,
        kanji: kanji.trim() || null,
        thumb: (thumb || null) as "coral" | "azul" | "torii" | "floresta" | "ouro" | "noite" | "custom" | null,
        thumbImg: capaLimpa || null,
        });
      } catch {
        falhar("Não foi possível falar com o servidor. Confira sua conexão e tente de novo.");
        return;
      }
      if (!r.ok) {
        // Mantém tudo que foi digitado; só aponta o campo e mostra a mensagem.
        falhar(r.mensagem, r.campo ?? null);
        return;
      }
      Sons.tocar("ui_sucesso");
      mostrarToast(evento ? "Alterações do evento salvas." : "Evento criado.");
      onFechar();
      router.refresh();
    });
  };

  const excluir = () => {
    if (!evento) return;
    iniciar(async () => {
      let r: Awaited<ReturnType<typeof excluirEvento>>;
      try {
        r = await excluirEvento(Number(evento.id));
      } catch {
        falhar("Não foi possível falar com o servidor. Confira sua conexão e tente de novo.");
        setConfirmarExclusao(false);
        return;
      }
      if (!r.ok) {
        falhar(r.mensagem);
        setConfirmarExclusao(false);
        return;
      }
      mostrarToast("Evento excluído.");
      onFechar();
      router.refresh();
    });
  };

  const titulo = confirmarExclusao ? "Excluir evento" : evento ? "Editar evento" : "Novo evento";

  return (
    <BottomSheet aberto tituloId="h-editor-evento" onFechar={ocupado ? () => {} : onFechar} className="eve-modal">
      <header className="eve-head">
        <span className="eve-head-ic" aria-hidden="true">
          <SwIcon name="i-eventos" />
        </span>
        <div className="eve-head-txt">
          <p className="eve-eyebrow">Staff / Eventos</p>
          <h2 id="h-editor-evento">
            <NarutoText>{titulo}</NarutoText>
          </h2>
          <p className="eve-sub">
            {confirmarExclusao
              ? evento?.nome
              : "Configure as informações, recompensas e aparência do evento."}
          </p>
        </div>
        <button type="button" className="eve-ic eve-x" aria-label="Fechar" onClick={onFechar} disabled={ocupado}>
          <SwIcon name="i-x" />
        </button>
      </header>

      {confirmarExclusao ? (
        <>
          <div className="eve-body">
            <p className="eve-aviso">
              O evento some da página de Eventos para todos. Itens exclusivos dele deixam de ser
              exclusivos e voltam a ser vendidos normalmente. Para só esconder o evento, desligue
              &quot;Evento ativo&quot;.
            </p>
            {erro ? <p className="field-err" role="alert">{erro}</p> : null}
          </div>
          <footer className="eve-foot">
            <span className="eve-foot-esp" />
            <div className="eve-acoes">
              <button type="button" className="btn sec" onClick={() => setConfirmarExclusao(false)} disabled={pendente}>
                <NarutoText>Voltar</NarutoText>
              </button>
              <button type="button" className="btn eve-perigo" onClick={excluir} disabled={pendente}>
                <NarutoText>{pendente ? "Excluindo..." : "Excluir evento"}</NarutoText>
              </button>
            </div>
          </footer>
        </>
      ) : (
        <form className="eve-form" onSubmit={salvar} noValidate>
          <div className="eve-body">
            <div className="eve-layout">
              <div className="eve-col">
                <Secao n="01" titulo="Informações gerais" icone="i-card">
                  <div className="eve-campo">
                    <label htmlFor={idCampo("nome")} className="eve-rot">
                      Nome do evento <Obrigatorio />
                    </label>
                    <input
                      id={idCampo("nome")}
                      required
                      aria-required="true"
                      maxLength={MAX.nome}
                      placeholder="Ex.: Torneio dos Três Clãs"
                      value={nome}
                      aria-invalid={erroEm("nome")}
                      onChange={(e) => setNome(e.target.value)}
                    />
                    <span className="eve-cont" aria-hidden="true">{nome.length}/{MAX.nome}</span>
                  </div>
                  <div className="eve-campo">
                    <label htmlFor={idCampo("resumo")} className="eve-rot">
                      Resumo no card <Obrigatorio />
                    </label>
                    <textarea
                      id={idCampo("resumo")}
                      required
                      aria-required="true"
                      rows={3}
                      maxLength={MAX.resumo}
                      placeholder="Explique o evento em poucas linhas"
                      value={descricao}
                      aria-invalid={erroEm("descricao")}
                      onChange={(e) => setDescricao(e.target.value)}
                    />
                    <span className="eve-cont" aria-hidden="true">{descricao.length}/{MAX.resumo}</span>
                  </div>
                </Secao>

                <Secao n="02" titulo="Período do evento" icone="i-clock">
                  <div className="eve-2">
                    <div className="eve-campo">
                      <label htmlFor={idCampo("inicio")} className="eve-rot">
                        Começa em (horário de Brasília) <Obrigatorio />
                      </label>
                      <input
                        id={idCampo("inicio")}
                        type="datetime-local"
                        required
                        aria-required="true"
                        value={inicio}
                        onChange={(e) => setInicio(e.target.value)}
                      />
                    </div>
                    <div className="eve-campo">
                      <label htmlFor={idCampo("fim")} className="eve-rot">
                        Termina em (horário de Brasília) <Obrigatorio />
                      </label>
                      <input
                        id={idCampo("fim")}
                        type="datetime-local"
                        required
                        aria-required="true"
                        value={fim}
                        aria-invalid={erroEm("fim") || (fimAntes ? true : undefined)}
                        aria-describedby={idCampo("fim-msg")}
                        onChange={(e) => setFim(e.target.value)}
                      />
                    </div>
                  </div>
                  <p id={idCampo("fim-msg")} className={`eve-dica${fimAntes ? " neg" : ""}`} aria-live="polite">
                    <SwIcon name="i-clock" />
                    {fimAntes ? "A data final deve ser depois da inicial." : duracao ?? "Defina início e término."}
                  </p>
                </Secao>

                <Secao n="03" titulo="Benefícios e requisitos" icone="i-loja">
                  <div className="eve-2 eve-2-desc">
                    <div className="eve-campo">
                      <label htmlFor={idCampo("desconto")} className="eve-rot">
                        Desconto na loja
                      </label>
                      <span className="eve-sufixo">
                        <input
                          id={idCampo("desconto")}
                          type="number"
                          min={0}
                          max={DESCONTO_MAX}
                          step={1}
                          inputMode="numeric"
                          value={desconto}
                          aria-invalid={erroEm("desconto") || erroEm("descontoPct")}
                          aria-describedby={idCampo("desconto-dica")}
                          onChange={(e) => setDesconto(e.target.value)}
                        />
                        <span aria-hidden="true">%</span>
                      </span>
                      <small id={idCampo("desconto-dica")} className="eve-mini">
                        Vale nos itens do evento enquanto ele estiver ativo. Máx. {DESCONTO_MAX}%.
                      </small>
                    </div>

                    <fieldset
                      className="eve-campo eve-rec"
                      aria-describedby={idCampo("rec-cont")}
                      data-erro={erroEm("recompensa") || (recompensaLonga ? true : undefined)}
                    >
                      <legend className="eve-rot">
                        Recompensa / benefício <Opcional />
                      </legend>
                      {partes.length ? (
                        <ul className="eve-rec-lista">
                          {partes.map((p) => {
                            const def = TIPOS_RECOMPENSA.find((t) => t.tipo === p.tipo)!;
                            return (
                              <li key={p.id} className={`eve-rec-linha t-${p.tipo}`}>
                                <select
                                  aria-label="Tipo de recompensa"
                                  value={p.tipo}
                                  onChange={(e) => {
                                    const novoTipo = e.target.value as TipoRecompensa;
                                    mudarParte(p.id, {
                                      tipo: novoTipo,
                                      valor: novoTipo === "lootbox" ? padraoLootbox() : "",
                                      qtd: novoTipo === "lootbox" ? "1" : undefined,
                                    });
                                  }}
                                >
                                  {TIPOS_RECOMPENSA.map((t) => (
                                    <option key={t.tipo} value={t.tipo}>{t.rotulo}</option>
                                  ))}
                                </select>
                                {p.tipo === "lootbox" ? (
                                  <>
                                    <input
                                      className="eve-rec-qtd"
                                      aria-label="Quantidade de lootboxes"
                                      inputMode="numeric"
                                      maxLength={2}
                                      placeholder="1"
                                      value={p.qtd ?? "1"}
                                      onChange={(e) =>
                                        mudarParte(p.id, { qtd: e.target.value.replace(/\D/g, "").slice(0, 2) })
                                      }
                                    />
                                    {lootboxes.length > 0 ? (
                                      <select
                                        className="eve-rec-lb-nome"
                                        aria-label="Tipo de lootbox"
                                        value={p.valor}
                                        onChange={(e) => mudarParte(p.id, { valor: e.target.value })}
                                      >
                                        {!p.valor ? <option value="">Escolha a lootbox…</option> : null}
                                        {p.valor && !lootboxes.some((lb) => lb.nome === p.valor) ? (
                                          <option value={p.valor}>{p.valor}</option>
                                        ) : null}
                                        {lootboxes.map((lb) => (
                                          <option key={lb.id} value={lb.nome}>
                                            {lb.nome}{lb.ativa ? "" : " · inativa"}
                                          </option>
                                        ))}
                                      </select>
                                    ) : (
                                      <input
                                        className="eve-rec-lb-nome"
                                        aria-label="Nome da lootbox"
                                        maxLength={80}
                                        placeholder={def.dica}
                                        value={p.valor}
                                        onChange={(e) => mudarParte(p.id, { valor: e.target.value })}
                                      />
                                    )}
                                  </>
                                ) : (
                                  <input
                                    aria-label={def.numerico ? `Quantidade de ${def.rotulo}` : `Descrição: ${def.rotulo}`}
                                    inputMode={def.numerico ? "numeric" : undefined}
                                    list={p.tipo === "item" ? idCampo("itens") : undefined}
                                    maxLength={def.numerico ? 12 : 80}
                                    placeholder={def.dica}
                                    value={def.numerico ? (p.valor ? formatoNumero.format(Number(p.valor)) : "") : p.valor}
                                    onChange={(e) =>
                                      mudarParte(p.id, {
                                        valor: def.numerico ? e.target.value.replace(/\D/g, "").slice(0, 9) : e.target.value,
                                      })
                                    }
                                  />
                                )}
                                <button type="button" className="eve-ic" aria-label={`Remover ${def.rotulo}`} onClick={() => removerParte(p.id)}>
                                  <SwIcon name="i-x" />
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      ) : null}
                      <datalist id={idCampo("itens")}>
                        {itens.map((it) => (
                          <option key={it.id} value={it.nome} />
                        ))}
                        {gargantaItens
                          .filter((g) => g.recompensa && !g.arquivado)
                          .map((g) => (
                            <option key={`g-${g.id}`} value={g.nome} label="Mercado Negro" />
                          ))}
                      </datalist>
                      <div className="eve-chips" role="group" aria-label="Adicionar recompensa">
                        {TIPOS_RECOMPENSA.map((t) => (
                          <button key={t.tipo} type="button" className={`eve-chip t-${t.tipo}`} onClick={() => adicionarParte(t.tipo)}>
                            + {t.rotulo}
                          </button>
                        ))}
                      </div>
                      <p id={idCampo("rec-cont")} className={`eve-cont eve-cont-l${recompensaLonga ? " neg" : ""}`}>
                        {recompensa ? <>No card: <b>{recompensa}</b> · </> : null}
                        {recompensa.length}/{MAX.recompensa}
                      </p>
                    </fieldset>
                  </div>

                  <div className="eve-2">
                    <div className="eve-campo">
                      <label htmlFor={idCampo("requisito")} className="eve-rot">
                        Requisito <Opcional />
                      </label>
                      <input
                        id={idCampo("requisito")}
                        list={idCampo("patentes")}
                        maxLength={MAX.texto}
                        placeholder="Ex.: Rank Chūnin+"
                        value={requisito}
                        onChange={(e) => setRequisito(e.target.value)}
                      />
                      <datalist id={idCampo("patentes")}>
                        {SUGESTOES_REQUISITO.map((r) => (
                          <option key={r} value={r} />
                        ))}
                      </datalist>
                    </div>
                    <div className="eve-campo">
                      <label htmlFor={idCampo("local")} className="eve-rot">
                        Local no RP <Opcional />
                      </label>
                      <input
                        id={idCampo("local")}
                        maxLength={MAX.texto}
                        placeholder="Ex.: Arena da Aldeia da Folha"
                        value={localRp}
                        onChange={(e) => setLocalRp(e.target.value)}
                      />
                    </div>
                  </div>
                </Secao>
              </div>

              <div className="eve-col eve-col-lado">
                <Secao n="04" titulo="Aparência do card" icone="i-img">
                  <div className="eve-2 eve-2-capa">
                    <div className="eve-campo">
                      <label htmlFor={idCampo("estilo")} className="eve-rot">Estilo da capa</label>
                      <select id={idCampo("estilo")} value={thumb} onChange={(e) => setThumb(e.target.value)}>
                        {TEMAS_CAPA.map((t) => (
                          <option key={t.valor} value={t.valor}>{t.rotulo}</option>
                        ))}
                      </select>
                    </div>
                    <div className="eve-campo">
                      <label htmlFor={idCampo("kanji")} className="eve-rot">
                        Kanji <Opcional />
                      </label>
                      <input
                        id={idCampo("kanji")}
                        className="eve-kanji"
                        maxLength={MAX.kanji}
                        placeholder="祭 忍 戦"
                        value={kanji}
                        onChange={(e) => setKanji(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="eve-campo">
                    <span className="eve-rot" id={idCampo("capa-rot")}>
                      Imagem de capa <Opcional />
                    </span>
                    <input
                      ref={fileRef}
                      id={idCampo("arquivo")}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      hidden
                      onChange={(e) => void enviarArquivo(e.target.files?.[0])}
                    />
                    <button
                      type="button"
                      className={`eve-drop${arrastando ? " on" : ""}`}
                      aria-describedby={idCampo("capa-rot")}
                      data-erro={erroEm("capa")}
                      disabled={ocupado}
                      onClick={() => fileRef.current?.click()}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setArrastando(true);
                      }}
                      onDragLeave={() => setArrastando(false)}
                      onDrop={soltar}
                    >
                      <span className="eve-drop-ic" aria-hidden="true">
                        <SwIcon name="i-up" />
                      </span>
                      <span className="eve-drop-txt">
                        <b>{enviandoImg ? "Enviando imagem…" : nomeArquivo ?? "Selecionar imagem"}</b>
                        <small>Escolha ou arraste uma imagem · PNG, JPG, WEBP ou GIF até 8 MB</small>
                      </span>
                    </button>
                    <div className="eve-ou" aria-hidden="true">ou</div>
                    <div className="eve-url">
                      <input
                        type="url"
                        inputMode="url"
                        maxLength={MAX.url}
                        placeholder="Cole a URL da imagem https://..."
                        aria-label="URL da imagem de capa"
                        value={thumbImg}
                        aria-invalid={erroEm("capa") || erroEm("thumbImg") || (!capaValida ? true : undefined)}
                        onChange={(e) => {
                          setThumbImg(e.target.value);
                          setNomeArquivo(null);
                        }}
                      />
                      {thumbImg ? (
                        <button
                          type="button"
                          className="eve-ic"
                          aria-label="Remover imagem de capa"
                          disabled={pendente}
                          onClick={() => {
                            setThumbImg("");
                            setNomeArquivo(null);
                          }}
                        >
                          <SwIcon name="i-trash" />
                        </button>
                      ) : null}
                    </div>
                    {!capaValida ? <small className="eve-mini neg">A URL precisa começar com https://.</small> : null}
                  </div>

                  <div className="eve-prev-wrap">
                    <span className="eve-prev-rot">Prévia do card</span>
                    {/* Mesmo markup e classes do card da página de Eventos (src/app/eventos/page.tsx). */}
                    <article className="evc eve-prev" aria-label="Prévia do card do evento">
                      <div className={`band ${classeCapa}`}>
                        {capaLimpa && capaValida ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img className="band-img" src={capaLimpa} alt="" />
                        ) : null}
                        <span className="k" aria-hidden="true">{kanjiPrevia}</span>
                      </div>
                      <div className="bd">
                        <div className="who">
                          <span className={`kind${ativo ? " live" : ""}`}>
                            <NarutoText>{ativo ? "Evento ativo" : "Oculto"}</NarutoText>
                          </span>
                        </div>
                        <h3>
                          <NarutoText>{nome.trim() || "Nome do evento"}</NarutoText>
                        </h3>
                        <p>{descricao.trim() || "O resumo do evento aparecerá aqui."}</p>
                        <div className="evc-foot">
                          <span className="evc-pill">{recompensa || "Evento oficial"}</span>
                          <span className="evc-cta">Ver detalhes →</span>
                        </div>
                      </div>
                    </article>
                  </div>
                </Secao>

                <Secao n="05" titulo="Detalhes e regras" icone="i-mural">
                  <div className="eve-campo">
                    <label htmlFor={idCampo("detalhes")} className="eve-rot">
                      Descrição completa <Opcional />
                    </label>
                    <textarea
                      id={idCampo("detalhes")}
                      rows={5}
                      maxLength={MAX.detalhes}
                      placeholder="Cronograma, regras e premiações detalhadas..."
                      value={detalhes}
                      onChange={(e) => setDetalhes(e.target.value)}
                    />
                    <span className="eve-cont" aria-hidden="true">{detalhes.length}/{MAX.detalhes}</span>
                  </div>
                </Secao>
              </div>
            </div>
          </div>

          <footer className="eve-foot">
            {erro ? <p className="field-err eve-erro" role="alert">{erro}</p> : null}
            <label className="eve-toggle" htmlFor={idCampo("ativo")}>
              <input
                id={idCampo("ativo")}
                type="checkbox"
                role="switch"
                aria-checked={ativo}
                checked={ativo}
                onChange={(e) => setAtivo(e.target.checked)}
              />
              <span className="eve-trilho" aria-hidden="true" />
              <span className="eve-toggle-txt">
                <b>Evento ativo</b>
                <small>{ativo ? "Visível para os jogadores." : "Oculto dos jogadores."}</small>
              </span>
            </label>
            {evento ? (
              <button type="button" className="eve-link-perigo" onClick={() => setConfirmarExclusao(true)} disabled={pendente}>
                <SwIcon name="i-trash" />
                Excluir
              </button>
            ) : null}
            <span className="eve-foot-esp" />
            <div className="eve-acoes">
              <button type="button" className="btn sec" onClick={onFechar} disabled={pendente}>
                <NarutoText>Cancelar</NarutoText>
              </button>
              <button type="submit" className="btn" disabled={ocupado}>
                <SwIcon name={evento ? "i-edit" : "i-plus"} />
                <NarutoText>{pendente ? "Salvando..." : evento ? "Salvar alterações" : "Criar evento"}</NarutoText>
              </button>
            </div>
          </footer>
        </form>
      )}
    </BottomSheet>
  );
}
