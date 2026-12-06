"use client";

import { useId, useMemo, useRef, useState, useTransition } from "react";
import type { DragEvent, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { NarutoText } from "@/components/NarutoText";
import { SwIcon } from "@/components/Icons";
import { excluirEvento, salvarEvento } from "@/app/eventos/actions";
import { uploadMidiaItem } from "@/app/loja/staff-actions";
import type { EventoAgenda } from "@/types";
import "./editor-evento.css";

const TEMAS_CAPA: { valor: string; rotulo: string }[] = [
  { valor: "", rotulo: "Automático (pelo status)" },
  { valor: "coral", rotulo: "Coral (Festival)" },
  { valor: "ouro", rotulo: "Ouro (Lendário)" },
  { valor: "azul", rotulo: "Azul (Torneio)" },
  { valor: "torii", rotulo: "Torii (Vermelho)" },
  { valor: "floresta", rotulo: "Floresta (Verde)" },
  { valor: "noite", rotulo: "Noite (Sombrio)" },
];

const CLASSE_CAPA: Record<string, string> = {
  coral: "ev-v-coral",
  azul: "ev-v-azul",
  torii: "ev-v-torii",
  floresta: "ev-v-floresta",
  ouro: "ev-v-ouro",
  noite: "ev-v-noite",
};

/** Limite do campo recompensa no banco/servidor (salvarEvento). */
const MAX_RECOMPENSA = 120;

// ---------- Recompensa montada por partes ----------
// O banco continua guardando um texto só ("50.000 S Ryō + 200 XP + Título exclusivo").
// O editor separa esse texto em partes e junta de novo ao salvar.

type TipoRecompensa = "sryo" | "stoken" | "xp" | "item" | "titulo" | "texto";

const TIPOS_RECOMPENSA: { tipo: TipoRecompensa; rotulo: string; numerico: boolean; sufixo?: string; dica: string }[] = [
  { tipo: "sryo", rotulo: "S Ryō", numerico: true, sufixo: "S Ryō", dica: "50000" },
  { tipo: "stoken", rotulo: "S Token", numerico: true, sufixo: "S Token", dica: "10" },
  { tipo: "xp", rotulo: "XP", numerico: true, sufixo: "XP", dica: "200" },
  { tipo: "item", rotulo: "Item", numerico: false, dica: "Ex.: Pergaminho de invocação" },
  { tipo: "titulo", rotulo: "Título", numerico: false, dica: "Ex.: Campeão dos Três Clãs" },
  { tipo: "texto", rotulo: "Outro", numerico: false, dica: "Benefício livre" },
];

interface ParteRecompensa {
  id: number;
  tipo: TipoRecompensa;
  valor: string;
}

let proximoIdParte = 1;
const novaParte = (tipo: TipoRecompensa, valor = ""): ParteRecompensa => ({ id: proximoIdParte++, tipo, valor });

const formatoNumero = new Intl.NumberFormat("pt-BR");

function textoDaParte(p: ParteRecompensa): string {
  const def = TIPOS_RECOMPENSA.find((t) => t.tipo === p.tipo)!;
  const v = p.valor.trim();
  if (!v) return "";
  if (def.numerico) {
    const n = Number(v.replace(/\D/g, ""));
    return n > 0 ? `${formatoNumero.format(n)} ${def.sufixo}` : "";
  }
  if (p.tipo === "titulo") return /^t[ií]tulo\b/i.test(v) ? v : `Título ${v}`;
  return v;
}

function juntarRecompensa(partes: ParteRecompensa[]): string {
  return partes.map(textoDaParte).filter(Boolean).join(" + ");
}

/** Texto salvo → partes. O que não for S Ryō / S Token / XP vira texto livre (nada se perde). */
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
    if (/^t[ií]tulo\s+/i.test(pedaco)) return novaParte("titulo", pedaco.replace(/^t[ií]tulo\s+/i, ""));
    return novaParte("texto", pedaco);
  });
}

// ---------- Datas ----------

/** ISO → valor de <input type="datetime-local"> no fuso do navegador. */
function paraCampoLocal(iso: string | null | undefined, padraoMs: number): string {
  const ms = iso ? Date.parse(iso) : NaN;
  const d = new Date(Number.isFinite(ms) ? ms : padraoMs);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Valor do campo local → ISO com fuso (o banco guarda timestamptz). */
function paraIso(local: string): string | null {
  const ms = Date.parse(local);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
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

function Secao({ n, titulo, children, className }: { n: string; titulo: string; children: React.ReactNode; className?: string }) {
  const id = useId();
  return (
    <section className={`eve-sec${className ? ` ${className}` : ""}`} aria-labelledby={id}>
      <h3 id={id} className="eve-sec-t">
        <span className="eve-sec-n" aria-hidden="true">{n}</span>
        {titulo}
      </h3>
      {children}
    </section>
  );
}

const Opcional = () => <span className="eve-opc">opcional</span>;

export function EditorEventoStaff({
  evento,
  onFechar,
}: {
  /** null = novo evento. */
  evento: EventoAgenda | null;
  onFechar: () => void;
}) {
  const router = useRouter();
  const { mostrarToast, itens } = useApp();
  const [pendente, iniciar] = useTransition();
  const [nome, setNome] = useState(evento?.nome ?? "");
  const [descricao, setDescricao] = useState(evento?.descricao ?? "");
  const [inicio, setInicio] = useState(() => paraCampoLocal(evento?.inicioIso, Date.now()));
  const [fim, setFim] = useState(() => paraCampoLocal(evento?.fimIso, Date.now() + 7 * 86400000));
  const [desconto, setDesconto] = useState(String(evento?.descontoPct ?? 0));
  const [ativo, setAtivo] = useState(evento?.habilitado ?? true);
  const [partes, setPartes] = useState<ParteRecompensa[]>(() => separarRecompensa(evento?.recompensa));
  const [requisito, setRequisito] = useState(evento?.requisito ?? "");
  const [localRp, setLocalRp] = useState(evento?.localRp ?? "");
  const [detalhes, setDetalhes] = useState(evento?.detalhes ?? "");
  const [kanji, setKanji] = useState(evento?.kanji ?? "");
  const [thumb, setThumb] = useState(evento?.thumb ?? "");
  const [thumbImg, setThumbImg] = useState(evento?.thumbImg ?? "");
  const [enviandoImg, setEnviandoImg] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [campoErro, setCampoErro] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const recompensa = useMemo(() => juntarRecompensa(partes), [partes]);
  const recompensaLonga = recompensa.length > MAX_RECOMPENSA;
  const duracao = duracaoLegivel(inicio, fim);
  const fimAntes = Number.isFinite(Date.parse(inicio)) && Number.isFinite(Date.parse(fim)) && Date.parse(fim) <= Date.parse(inicio);

  const classeCapa = thumbImg.trim()
    ? "ev-v-custom"
    : CLASSE_CAPA[thumb] ?? (ativo ? "ev-v-coral" : "ev-v-ouro");
  const kanjiPrevia = kanji.trim() || (ativo ? "祭" : "忍");

  /** Mensagem vazia limpa o erro. */
  const falhar = (mensagem: string, campo: string | null = null) => {
    setErro(mensagem || null);
    setCampoErro(campo);
  };

  const enviarArquivo = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
      return falhar("Envie uma imagem PNG, JPG, WEBP ou GIF.", "capa");
    }
    falhar("", null);
    setEnviandoImg(true);
    try {
      const fd = new FormData();
      fd.set("permitirVideo", "false");
      fd.set("file", file);
      const r = await uploadMidiaItem(fd);
      if (!r.ok) return falhar(r.mensagem, "capa");
      setThumbImg(r.data.url);
    } finally {
      setEnviandoImg(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const soltar = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setArrastando(false);
    if (enviandoImg || pendente) return;
    void enviarArquivo(e.dataTransfer.files?.[0]);
  };

  const adicionarParte = (tipo: TipoRecompensa) => setPartes((ps) => [...ps, novaParte(tipo)]);
  const mudarParte = (id: number, dados: Partial<ParteRecompensa>) =>
    setPartes((ps) => ps.map((p) => (p.id === id ? { ...p, ...dados } : p)));
  const removerParte = (id: number) => setPartes((ps) => ps.filter((p) => p.id !== id));

  const salvar = (e: FormEvent) => {
    e.preventDefault();
    const inicioIso = paraIso(inicio);
    const fimIso = paraIso(fim);
    const descontoNum = Number(desconto);
    if (nome.trim().length < 3) return falhar("O nome precisa de pelo menos 3 letras.", "nome");
    if (!inicioIso || !fimIso) return falhar("Preencha o início e o fim.", "fim");
    if (Date.parse(fimIso) <= Date.parse(inicioIso)) return falhar("O fim precisa ser depois do início.", "fim");
    if (!Number.isInteger(descontoNum) || descontoNum < 0 || descontoNum > 90) {
      return falhar("O desconto vai de 0 a 90%.", "desconto");
    }
    if (recompensaLonga) {
      return falhar(`A recompensa passa de ${MAX_RECOMPENSA} caracteres. Resuma alguma parte.`, "recompensa");
    }
    const capaLimpa = thumbImg.trim();
    if (capaLimpa && !/^(https:\/\/|\/).+/.test(capaLimpa)) {
      return falhar("A URL da imagem de capa precisa começar com https:// ou /.", "capa");
    }
    falhar("", null);
    iniciar(async () => {
      const r = await salvarEvento({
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
      if (!r.ok) {
        falhar(r.mensagem, "campo" in r && r.campo === "fim" ? "fim" : null);
        return;
      }
      mostrarToast(evento ? "Evento salvo" : "Evento criado");
      onFechar();
      router.refresh();
    });
  };

  const excluir = () => {
    if (!evento) return;
    iniciar(async () => {
      const r = await excluirEvento(Number(evento.id));
      if (!r.ok) {
        setErro(r.mensagem);
        setConfirmarExclusao(false);
        return;
      }
      mostrarToast("Evento excluído");
      onFechar();
      router.refresh();
    });
  };

  const ocupado = pendente || enviandoImg;
  const erroEm = (campo: string) => (campoErro === campo ? true : undefined);

  return (
    <BottomSheet aberto tituloId="h-editor-evento" onFechar={ocupado ? () => {} : onFechar} className="eve-modal">
      <header className="eve-head">
        <span className="eve-head-k" aria-hidden="true">祭</span>
        <div className="eve-head-txt">
          <h2 id="h-editor-evento">
            <NarutoText>{confirmarExclusao ? "Excluir evento" : evento ? "Editar evento" : "Novo evento"}</NarutoText>
          </h2>
          <p>{evento ? evento.nome : "Monte o evento e veja a prévia do card ao lado."}</p>
        </div>
        <button type="button" className="eve-x" aria-label="Fechar" onClick={onFechar} disabled={ocupado}>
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
            <button type="button" className="btn sec" onClick={() => setConfirmarExclusao(false)} disabled={pendente}>
              <NarutoText>Voltar</NarutoText>
            </button>
            <button type="button" className="btn eve-perigo" onClick={excluir} disabled={pendente}>
              <NarutoText>Excluir evento</NarutoText>
            </button>
          </footer>
        </>
      ) : (
        <form className="eve-form" onSubmit={salvar} noValidate>
          <div className="eve-body">
            <div className="eve-grid">
              <Secao n="01" titulo="Informações gerais" className="eve-a-geral">
                <label className="eve-campo">
                  <span className="eve-rot">Nome do evento</span>
                  <input
                    maxLength={60}
                    placeholder="Ex.: Torneio dos Três Clãs"
                    value={nome}
                    aria-invalid={erroEm("nome")}
                    onChange={(e) => setNome(e.target.value)}
                  />
                  <span className="eve-cont">{nome.length}/60</span>
                </label>
                <label className="eve-campo">
                  <span className="eve-rot">Resumo no card</span>
                  <textarea
                    rows={3}
                    maxLength={400}
                    placeholder="Explique o evento em poucas linhas"
                    value={descricao}
                    onChange={(e) => setDescricao(e.target.value)}
                  />
                  <span className="eve-cont">{descricao.length}/400</span>
                </label>
              </Secao>

              <Secao n="02" titulo="Período do evento" className="eve-a-periodo">
                <div className="eve-2">
                  <label className="eve-campo">
                    <span className="eve-rot">Começa em</span>
                    <input type="datetime-local" value={inicio} onChange={(e) => setInicio(e.target.value)} />
                  </label>
                  <label className="eve-campo">
                    <span className="eve-rot">Termina em</span>
                    <input
                      type="datetime-local"
                      value={fim}
                      aria-invalid={erroEm("fim") || (fimAntes ? true : undefined)}
                      onChange={(e) => setFim(e.target.value)}
                    />
                  </label>
                </div>
                <p className={`eve-dica${fimAntes ? " neg" : ""}`}>
                  <SwIcon name="i-clock" />
                  {fimAntes ? "O término precisa ser depois do início." : duracao ?? "Defina início e término."}
                </p>
              </Secao>

              <Secao n="03" titulo="Benefícios e requisitos" className="eve-a-beneficios">
                <div className="eve-2 eve-2-desc">
                  <label className="eve-campo">
                    <span className="eve-rot">Desconto na loja</span>
                    <span className="eve-sufixo">
                      <input
                        type="number"
                        min={0}
                        max={90}
                        step={1}
                        inputMode="numeric"
                        value={desconto}
                        aria-invalid={erroEm("desconto")}
                        onChange={(e) => setDesconto(e.target.value)}
                      />
                      <span aria-hidden="true">%</span>
                    </span>
                  </label>

                  <fieldset className="eve-campo eve-rec" aria-invalid={erroEm("recompensa") || (recompensaLonga ? true : undefined)}>
                    <legend className="eve-rot">
                      Recompensa <Opcional />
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
                                onChange={(e) => mudarParte(p.id, { tipo: e.target.value as TipoRecompensa, valor: "" })}
                              >
                                {TIPOS_RECOMPENSA.map((t) => (
                                  <option key={t.tipo} value={t.tipo}>{t.rotulo}</option>
                                ))}
                              </select>
                              <input
                                aria-label={def.numerico ? `Quantidade de ${def.rotulo}` : `Descrição: ${def.rotulo}`}
                                inputMode={def.numerico ? "numeric" : undefined}
                                list={p.tipo === "item" ? "eve-itens-catalogo" : undefined}
                                maxLength={def.numerico ? 12 : 80}
                                placeholder={def.dica}
                                value={def.numerico ? (p.valor ? formatoNumero.format(Number(p.valor)) : "") : p.valor}
                                onChange={(e) =>
                                  mudarParte(p.id, {
                                    valor: def.numerico ? e.target.value.replace(/\D/g, "").slice(0, 9) : e.target.value,
                                  })
                                }
                              />
                              <button type="button" className="eve-ic" aria-label={`Remover ${def.rotulo}`} onClick={() => removerParte(p.id)}>
                                <SwIcon name="i-x" />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                    <datalist id="eve-itens-catalogo">
                      {itens.map((it) => (
                        <option key={it.id} value={it.nome} />
                      ))}
                    </datalist>
                    <div className="eve-chips" role="group" aria-label="Adicionar recompensa">
                      {TIPOS_RECOMPENSA.map((t) => (
                        <button key={t.tipo} type="button" className={`eve-chip t-${t.tipo}`} onClick={() => adicionarParte(t.tipo)}>
                          + {t.rotulo}
                        </button>
                      ))}
                    </div>
                    <p className={`eve-cont eve-cont-l${recompensaLonga ? " neg" : ""}`}>
                      {recompensa ? <>No card: <b>{recompensa}</b> · </> : null}
                      {recompensa.length}/{MAX_RECOMPENSA}
                    </p>
                  </fieldset>
                </div>

                <div className="eve-2">
                  <label className="eve-campo">
                    <span className="eve-rot">Requisito <Opcional /></span>
                    <input maxLength={120} placeholder="Ex.: Rank Chūnin+" value={requisito} onChange={(e) => setRequisito(e.target.value)} />
                  </label>
                  <label className="eve-campo">
                    <span className="eve-rot">Local no RP <Opcional /></span>
                    <input maxLength={120} placeholder="Ex.: Arena da Aldeia da Folha" value={localRp} onChange={(e) => setLocalRp(e.target.value)} />
                  </label>
                </div>
              </Secao>

              <Secao n="04" titulo="Personalização visual" className="eve-a-visual">
                <div className="eve-prev-wrap" aria-hidden="true">
                  <span className="eve-prev-rot">Prévia do card</span>
                  <article className="evc eve-prev">
                    <div className={`band ${classeCapa}`}>
                      {thumbImg.trim() && /^(https:\/\/|\/)/.test(thumbImg.trim()) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img className="band-img" src={thumbImg.trim()} alt="" />
                      ) : null}
                      <span className="k">{kanjiPrevia}</span>
                    </div>
                    <div className="bd">
                      <h3><NarutoText>{nome.trim() || "Nome do evento"}</NarutoText></h3>
                      <p>{descricao.trim() || "O resumo aparece aqui."}</p>
                      <div className="evc-foot">
                        <span className="evc-pill">{recompensa || "Evento oficial"}</span>
                      </div>
                    </div>
                  </article>
                </div>

                <div className="eve-2">
                  <label className="eve-campo">
                    <span className="eve-rot">Estilo da capa</span>
                    <select value={thumb} onChange={(e) => setThumb(e.target.value)}>
                      {TEMAS_CAPA.map((t) => (
                        <option key={t.valor} value={t.valor}>{t.rotulo}</option>
                      ))}
                    </select>
                  </label>
                  <label className="eve-campo">
                    <span className="eve-rot">Kanji <Opcional /></span>
                    <input className="eve-kanji" maxLength={4} placeholder="祭 忍 戦" value={kanji} onChange={(e) => setKanji(e.target.value)} />
                  </label>
                </div>

                <div className="eve-campo">
                  <span className="eve-rot">Imagem de capa <Opcional /></span>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    hidden
                    onChange={(e) => void enviarArquivo(e.target.files?.[0])}
                  />
                  <div
                    className={`eve-drop${arrastando ? " on" : ""}${thumbImg ? " tem" : ""}`}
                    role="button"
                    tabIndex={0}
                    aria-disabled={ocupado || undefined}
                    data-erro={erroEm("capa")}
                    onClick={() => !ocupado && fileRef.current?.click()}
                    onKeyDown={(e) => {
                      if ((e.key === "Enter" || e.key === " ") && !ocupado) {
                        e.preventDefault();
                        fileRef.current?.click();
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setArrastando(true);
                    }}
                    onDragLeave={() => setArrastando(false)}
                    onDrop={soltar}
                  >
                    <SwIcon name="i-img" />
                    <span>
                      {enviandoImg ? "Enviando imagem…" : <><b>Clique para enviar</b> ou arraste aqui</>}
                      <small>PNG, JPG, WEBP ou GIF</small>
                    </span>
                  </div>
                  <div className="eve-url">
                    <input
                      type="text"
                      maxLength={500}
                      placeholder="Ou cole a URL https://..."
                      aria-label="URL da imagem de capa"
                      value={thumbImg}
                      aria-invalid={erroEm("capa")}
                      onChange={(e) => setThumbImg(e.target.value)}
                    />
                    {thumbImg ? (
                      <button type="button" className="eve-ic" aria-label="Remover imagem" disabled={pendente} onClick={() => setThumbImg("")}>
                        <SwIcon name="i-trash" />
                      </button>
                    ) : null}
                  </div>
                </div>
              </Secao>

              <Secao n="05" titulo="Detalhes e regras" className="eve-a-detalhes">
                <label className="eve-campo">
                  <span className="eve-rot">Detalhes completos / regras <Opcional /></span>
                  <textarea
                    rows={6}
                    maxLength={4000}
                    placeholder="Cronograma, regras, premiações detalhadas..."
                    value={detalhes}
                    onChange={(e) => setDetalhes(e.target.value)}
                  />
                  <span className="eve-cont">{detalhes.length}/4000</span>
                </label>
              </Secao>

              <Secao n="06" titulo="Publicação" className="eve-a-pub">
                <label className="eve-toggle">
                  <input type="checkbox" role="switch" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
                  <span className="eve-trilho" aria-hidden="true" />
                  <span className="eve-toggle-txt">
                    <b>Evento ativo</b>
                    <small>{ativo ? "Visível para os jogadores na página de Eventos." : "Oculto: só a staff vê este evento."}</small>
                  </span>
                </label>
              </Secao>
            </div>
          </div>

          <footer className="eve-foot">
            {erro ? <p className="field-err eve-erro" role="alert">{erro}</p> : null}
            {evento ? (
              <button type="button" className="eve-link-perigo" onClick={() => setConfirmarExclusao(true)} disabled={pendente}>
                <SwIcon name="i-trash" />
                Excluir
              </button>
            ) : null}
            <span className="eve-foot-esp" />
            <button type="button" className="btn sec" onClick={onFechar} disabled={pendente}>
              <NarutoText>Cancelar</NarutoText>
            </button>
            <button type="submit" className="btn" disabled={ocupado}>
              <NarutoText>{pendente ? "Salvando..." : evento ? "Salvar evento" : "Criar evento"}</NarutoText>
            </button>
          </footer>
        </form>
      )}
    </BottomSheet>
  );
}
