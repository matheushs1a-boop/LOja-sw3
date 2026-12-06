"use client";

import { useState, useTransition } from "react";
import type { CSSProperties, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { NarutoText } from "@/components/NarutoText";
import { SwIcon } from "@/components/Icons";
import {
  adicionarNotaItem,
  removerNotaItem,
  removerTecnicaItem,
  salvarDescricaoItem,
  salvarTecnicaItem,
} from "@/app/loja/staff-actions";
import type { AbaTecnica, CorNotaItem, TecnicaItem, TipoTecnica } from "@/types";

// Ferramentas do Modo Staff na página do item, iguais às do loja-sw3.html.

export const ABAS_TECNICA: [AbaTecnica, string][] = [
  ["base", "Base"],
  ["despertar", "Despertar"],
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
      const r = await acao();
      if (!r.ok) {
        mostrarToast(r.mensagem, { erro: true });
        return;
      }
      mostrarToast(sucesso);
      depois?.();
      router.refresh();
    });
  };
  return { pendente, executar };
}

// ---------------------------------------------------------------- Descrição

export function EditorDescricaoItem({
  itemId,
  textoAtual,
  onFechar,
}: {
  itemId: number;
  textoAtual: string;
  onFechar: () => void;
}) {
  const [texto, setTexto] = useState(textoAtual);
  const { pendente, executar } = useAcaoStaff();

  const salvar = (e: FormEvent) => {
    e.preventDefault();
    executar(() => salvarDescricaoItem({ itemId, texto }), "Descrição salva", onFechar);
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
  notaId,
  rotulo,
}: {
  itemId: number;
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
      onClick={() =>
        executar(() => removerNotaItem({ itemId, id: notaId }), `Nota “${rotulo}” removida`)
      }
    >
      <SwIcon name="i-x" />
    </button>
  );
}

export function SheetNovaNota({
  itemId,
  aberto,
  onFechar,
}: {
  itemId: number;
  aberto: boolean;
  onFechar: () => void;
}) {
  const [rotulo, setRotulo] = useState("");
  const [valor, setValor] = useState("");
  const [cor, setCor] = useState<CorNotaItem>("verde");
  const [erro, setErro] = useState<string | null>(null);
  const { pendente, executar } = useAcaoStaff();

  const salvar = (e: FormEvent) => {
    e.preventDefault();
    if (!rotulo.trim() || !valor.trim()) {
      setErro("Preencha o rótulo e o valor.");
      return;
    }
    setErro(null);
    executar(
      () => adicionarNotaItem({ itemId, rotulo: rotulo.trim(), valor: valor.trim(), cor }),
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
        <NarutoText>Adicionar nota</NarutoText>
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
          {["Criador", "Requisito", "Limite", "Observação", "Origem", "Clã"].map((o) => (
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
            <NarutoText>Adicionar nota</NarutoText>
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

export function SheetTecnica({
  itemId,
  tecnica,
  abaInicial,
  aberto,
  onFechar,
}: {
  itemId: number;
  /** null = nova técnica. */
  tecnica: TecnicaItem | null;
  abaInicial: AbaTecnica;
  aberto: boolean;
  onFechar: () => void;
}) {
  const [nome, setNome] = useState(tecnica?.nome ?? "");
  const [aba, setAba] = useState<AbaTecnica>(tecnica?.aba ?? abaInicial);
  const [tipo, setTipo] = useState<TipoTecnica>(tecnica?.tipo ?? "especial");
  const [descricao, setDescricao] = useState(tecnica?.descricao ?? "");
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
          { rotulo: "Chakra", valor: "" },
          { rotulo: "Recarga", valor: "" },
        ],
  );
  const [erro, setErro] = useState<string | null>(null);
  const { pendente, executar } = useAcaoStaff();

  const alternarTag = (t: string) => {
    setErro(null);
    setTags((atual) => {
      if (atual.includes(t)) return atual.filter((x) => x !== t);
      if (atual.length >= 8) {
        setErro("Use no máximo 8 etiquetas.");
        return atual;
      }
      return [...atual, t];
    });
  };

  const criarTag = () => {
    const v = tagNova.trim().replace(/\s+/g, " ").slice(0, 24);
    if (!v) return;
    const existente = opcoesTags.find((x) => x.toLowerCase() === v.toLowerCase());
    if (!existente) setOpcoesTags((o) => [...o, v]);
    const alvo = existente ?? v;
    if (!tags.includes(alvo)) alternarTag(alvo);
    setTagNova("");
  };

  const salvar = (e: FormEvent) => {
    e.preventDefault();
    if (nome.trim().length < 2) return setErro("O nome precisa de pelo menos 2 letras.");
    if (descricao.trim().length < 3) return setErro("Descreva a técnica.");
    setErro(null);
    // Linhas sem valor não aparecem no card (como no HTML).
    const statsValidos = stats
      .map((s) => ({ rotulo: s.rotulo.trim(), valor: s.valor.trim() }))
      .filter((s) => s.rotulo && s.valor);
    executar(
      () =>
        salvarTecnicaItem({
          itemId,
          ...(tecnica ? { tecnicaId: tecnica.id } : {}),
          aba,
          nome: nome.trim(),
          tipo,
          descricao: descricao.trim(),
          tags,
          stats: statsValidos,
        }),
      tecnica ? "Técnica salva" : "Técnica adicionada",
      onFechar,
    );
  };

  return (
    <BottomSheet aberto={aberto} tituloId="h-tecnica" onFechar={onFechar} className="wide">
      <h2 id="h-tecnica" style={{ fontSize: "1.35rem", marginBottom: 10 }}>
        <NarutoText>{tecnica ? "Editar técnica" : "Nova técnica"}</NarutoText>
      </h2>
      <form className="tform" onSubmit={salvar} noValidate>
        <label>
          Nome
          <input
            maxLength={60}
            placeholder="Ex.: Eclipse rubro"
            autoComplete="off"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
          />
        </label>
        <div className="row2">
          <label>
            Aba
            <select value={aba} onChange={(e) => setAba(e.target.value as AbaTecnica)}>
              {ABAS_TECNICA.map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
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
        <label>
          Descrição
          <textarea
            rows={4}
            maxLength={1500}
            placeholder="O que a técnica faz, quando usar, efeitos"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
          />
        </label>
        <fieldset>
          <legend>Etiquetas (até 8)</legend>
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
              maxLength={24}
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
          <legend>Números no rodapé (até 4)</legend>
          <p className="md-help" style={{ marginBottom: 6 }}>Linhas sem valor não aparecem no card.</p>
          <div className="statrows">
            {stats.map((s, i) => (
              <div className="statrow" key={i}>
                <input
                  aria-label="Rótulo do número"
                  maxLength={20}
                  placeholder="Rótulo"
                  value={s.rotulo}
                  onChange={(e) =>
                    setStats((l) => l.map((x, j) => (j === i ? { ...x, rotulo: e.target.value } : x)))
                  }
                />
                <input
                  aria-label="Valor do número"
                  maxLength={30}
                  placeholder="Valor"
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
            disabled={stats.length >= 4}
            onClick={() => setStats((l) => [...l, { rotulo: "", valor: "" }])}
          >
            <SwIcon name="i-plus" />
            <NarutoText>Adicionar número</NarutoText>
          </button>
        </fieldset>
        {erro ? <p className="field-err" role="alert">{erro}</p> : null}
        <div className="acts">
          <button type="button" className="btn sec" onClick={onFechar} disabled={pendente}>
            <NarutoText>Cancelar</NarutoText>
          </button>
          <button className="btn" type="submit" disabled={pendente}>
            <NarutoText>{tecnica ? "Salvar técnica" : "Adicionar técnica"}</NarutoText>
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}

/** Técnicas cadastradas pela staff no banco (item_tecnicas), com abas como no HTML. */
export function TecnicasDoBanco({
  itemId,
  tecnicas,
  staff,
  aba,
  onAba,
  onEditar,
}: {
  itemId: number;
  tecnicas: TecnicaItem[];
  staff: boolean;
  aba: AbaTecnica;
  onAba: (a: AbaTecnica) => void;
  onEditar: (t: TecnicaItem) => void;
}) {
  const { pendente, executar } = useAcaoStaff();
  const [excluindo, setExcluindo] = useState<TecnicaItem | null>(null);
  const abas = ABAS_TECNICA.filter(([k]) => staff || tecnicas.some((t) => t.aba === k));
  const lista = tecnicas
    .filter((t) => t.aba === aba)
    .sort((a, b) => a.ordem - b.ordem);

  return (
    <div className="tec-panel">
      {abas.length > 1 ? (
        <div className="tec-tabs" role="tablist" aria-label="Grupos de técnicas">
          {abas.map(([k, l]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={aba === k}
              onClick={() => onAba(k)}
            >
              <NarutoText>{l}</NarutoText>{" "}
              <span className="cnt">{tecnicas.filter((t) => t.aba === k).length}</span>
            </button>
          ))}
        </div>
      ) : null}
      <div className="tec-list">
        {lista.length === 0 ? (
          <div className="empty">
            <b><NarutoText>Nenhuma técnica nesta aba</NarutoText></b>
            Use “Nova técnica” para adicionar a primeira.
          </div>
        ) : (
          lista.map((t) => (
            <article key={t.id} className={`tec t-${t.tipo}${t.midiaUrl ? "" : " nomedia"}${staff ? "" : " player"}`}>
              <div className="tec-h">
                <h3><NarutoText>{t.nome}</NarutoText></h3>
                <div className="tec-h-badges">
                  <span className="tbadge"><NarutoText>{TIPOS_TECNICA[t.tipo]}</NarutoText></span>
                </div>
              </div>
              <div className="tec-b">
                <div className="tmedia">
                  {t.midiaUrl ? (
                    t.midiaTipo === "video" ? (
                      <video className="tec-vid" src={t.midiaUrl} muted loop playsInline controls preload="metadata" aria-label={`Demonstração de ${t.nome}`} />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={t.midiaUrl} alt={`GIF de ${t.nome}`} loading="lazy" decoding="async" />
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
                  {t.tags.length ? (
                    <div className="ttags" style={{ marginTop: 10 }}>
                      {t.tags.map((g) => (
                        <span key={g} className="ttag" style={{ "--tg": "#5B4BB7" } as CSSProperties}>
                          <NarutoText>{g}</NarutoText>
                        </span>
                      ))}
                    </div>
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
                () => removerTecnicaItem({ itemId, id: alvo.id }),
                "Técnica excluída",
                () => setExcluindo(null),
              );
            }}
          >
            <NarutoText>Excluir técnica</NarutoText>
          </button>
        </div>
      </BottomSheet>
    </div>
  );
}
