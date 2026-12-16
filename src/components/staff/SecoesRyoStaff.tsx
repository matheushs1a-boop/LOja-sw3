"use client";

import { useState, type CSSProperties, type FormEvent } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import { useApp } from "@/context/AppContext";
import { ordenarSecoesRyo, removerSecaoRyo, salvarSecaoRyo } from "@/app/loja/ryo-item-actions";
import { chaveCategoria, rotuloCategoria, type SecaoRyo } from "@/lib/loja-ryo";
import "@/components/loja-ryo.css";

// Seções da vitrine da Loja de Ryō (ryo_secoes, 0074): criar, renomear, cor, ordem, remover e
// quais categorias do bot entram em cada uma. Não muda nada no bot.

type Rascunho = { id: number | null; nome: string; cor: string; categorias: string[]; padrao: boolean };

const CORES = ["#D9402B", "#E07A1F", "#C9A227", "#2F8F6B", "#2B6CB0", "#6B3FA0", "#B83280", "#5A4636"];

export function SecoesRyoStaff({
  secoes: iniciais,
  categoriasDoBot,
  fechar,
  mudou,
}: {
  secoes: SecaoRyo[];
  categoriasDoBot: string[];
  fechar: () => void;
  mudou: () => void;
}) {
  const { mostrarToast } = useApp();
  const [secoes, setSecoes] = useState(iniciais);
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [removendo, setRemovendo] = useState<SecaoRyo | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [extra, setExtra] = useState("");

  // Categorias do bot (uma por chave: "Tecnica" e "Tecnicas" são a mesma) + as já guardadas nas seções.
  const opcoes = new Map<string, string>();
  for (const c of categoriasDoBot) if (!opcoes.has(chaveCategoria(c))) opcoes.set(chaveCategoria(c), rotuloCategoria(c));
  const secaoDaChave = (k: string) => secoes.find((s) => s.categorias.includes(k));

  const executar = async (fn: () => Promise<{ ok: boolean; mensagem?: string }>, ok: string, depois?: () => void) => {
    setOcupado(true);
    setErro(null);
    const r = await fn();
    setOcupado(false);
    if (!r.ok) {
      setErro(r.mensagem ?? "Não deu certo.");
      return false;
    }
    mostrarToast(ok);
    depois?.();
    mudou();
    return true;
  };

  const mover = (i: number, d: -1 | 1) => {
    const lista = [...secoes];
    const j = i + d;
    if (j < 0 || j >= lista.length) return;
    [lista[i], lista[j]] = [lista[j], lista[i]];
    void executar(() => ordenarSecoesRyo({ ids: lista.map((s) => s.id) }), "Ordem salva.", () => setSecoes(lista));
  };

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    if (!rascunho) return;
    if (!rascunho.nome.trim()) {
      setErro("Dê um nome à seção.");
      return;
    }
    const r = rascunho;
    await executar(
      () => salvarSecaoRyo(r),
      r.id ? "Seção salva." : "Seção criada.",
      () => {
        // Espelha o banco: a categoria sai das outras seções; só uma padrão.
        setSecoes((atual) => {
          const outras = atual.map((s) => ({
            ...s,
            categorias: s.id === r.id ? s.categorias : s.categorias.filter((c) => !r.categorias.includes(c)),
            padrao: r.padrao && s.id !== r.id ? false : s.padrao,
          }));
          if (r.id) return outras.map((s) => (s.id === r.id ? { ...s, ...r, id: s.id } : s));
          return outras; // a nova chega no recarregamento
        });
        setRascunho(null);
        if (!r.id) fechar();
      },
    );
  };

  const alternar = (k: string) =>
    setRascunho((r) => r && { ...r, categorias: r.categorias.includes(k) ? r.categorias.filter((c) => c !== k) : [...r.categorias, k] });

  return (
    <BottomSheet aberto tituloId="h-secoes-ryo" onFechar={ocupado ? () => {} : fechar} className="wide">
      <h2 id="h-secoes-ryo" style={{ fontSize: "1.35rem", marginBottom: 10 }}>
        <NarutoText>{rascunho ? (rascunho.id ? "Editar seção" : "Nova seção") : "Seções da loja"}</NarutoText>
      </h2>

      {rascunho ? (
        <form className="tform ryo-form" onSubmit={(e) => void salvar(e)} noValidate>
          <label>
            Nome
            <input maxLength={30} value={rascunho.nome} autoFocus onChange={(e) => setRascunho({ ...rascunho, nome: e.target.value })} />
          </label>
          <fieldset>
            <legend>Cor</legend>
            <div className="ryo-cores">
              {CORES.map((c) => (
                <button key={c} type="button" className="ryo-cor" aria-label={`Cor ${c}`} aria-pressed={rascunho.cor.toUpperCase() === c}
                  style={{ "--c": c } as CSSProperties} onClick={() => setRascunho({ ...rascunho, cor: c })} />
              ))}
              <label className="ryo-cor-livre">
                <span className="sr">Outra cor</span>
                <input type="color" value={rascunho.cor} onChange={(e) => setRascunho({ ...rascunho, cor: e.target.value.toUpperCase() })} />
              </label>
            </div>
          </fieldset>
          <fieldset>
            <legend>Categorias</legend>
            {[...new Set([...opcoes.keys(), ...rascunho.categorias])].map((k) => {
              const dona = secaoDaChave(k);
              const deOutra = dona && dona.id !== rascunho.id;
              return (
                <label key={k}>
                  <input type="checkbox" checked={rascunho.categorias.includes(k)} onChange={() => alternar(k)} />
                  <span>
                    {opcoes.get(k) ?? rotuloCategoria(k)}
                    {deOutra && !rascunho.categorias.includes(k) ? <small className="ryo-sec-dona"> · em {dona.nome}</small> : null}
                  </span>
                </label>
              );
            })}
            <div className="ryo-cat-extra">
              <input placeholder="Outra categoria" maxLength={50} value={extra} onChange={(e) => setExtra(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    const k = chaveCategoria(extra);
                    if (k && !rascunho.categorias.includes(k)) setRascunho({ ...rascunho, categorias: [...rascunho.categorias, k] });
                    setExtra("");
                  }
                }} />
              <button type="button" className="btn sec sm" disabled={!chaveCategoria(extra)}
                onClick={() => {
                  const k = chaveCategoria(extra);
                  if (k && !rascunho.categorias.includes(k)) setRascunho({ ...rascunho, categorias: [...rascunho.categorias, k] });
                  setExtra("");
                }}>
                <NarutoText>Incluir</NarutoText>
              </button>
            </div>
          </fieldset>
          <label>
            <input type="checkbox" checked={rascunho.padrao} onChange={(e) => setRascunho({ ...rascunho, padrao: e.target.checked })} />
            <span>Seção padrão (recebe as categorias que não estão em nenhuma seção)</span>
          </label>
          {erro ? <p className="field-err" role="alert">{erro}</p> : null}
          <div className="acts">
            <button type="button" className="btn sec" disabled={ocupado} onClick={() => { setRascunho(null); setErro(null); }}>
              <NarutoText>Cancelar</NarutoText>
            </button>
            <button type="submit" className="btn" disabled={ocupado}>
              <NarutoText>{ocupado ? "Salvando…" : "Salvar"}</NarutoText>
            </button>
          </div>
        </form>
      ) : removendo ? (
        <div className="tform">
          <p style={{ margin: 0 }}>
            Remover a seção <b>{removendo.nome}</b>? Os itens dela passam para a seção padrão. Nenhum item é apagado.
          </p>
          {erro ? <p className="field-err" role="alert">{erro}</p> : null}
          <div className="acts">
            <button type="button" className="btn sec" disabled={ocupado} onClick={() => setRemovendo(null)}>
              <NarutoText>Cancelar</NarutoText>
            </button>
            <button type="button" className="btn" disabled={ocupado}
              onClick={() => void executar(() => removerSecaoRyo({ id: removendo.id }), "Seção removida.", () => {
                setSecoes((l) => l.filter((s) => s.id !== removendo.id));
                setRemovendo(null);
              })}>
              <NarutoText>{ocupado ? "Removendo…" : "Remover"}</NarutoText>
            </button>
          </div>
        </div>
      ) : (
        <>
          <ul className="ryo-secoes-lista">
            {secoes.map((s, i) => (
              <li key={s.id} style={{ "--rc": s.cor } as CSSProperties}>
                <i aria-hidden="true" />
                <div className="ryo-secao-txt">
                  <b>{s.nome}</b>
                  {s.padrao ? <span className="ryo-tag">Padrão</span> : null}
                  <small>{s.categorias.length ? s.categorias.map((c) => rotuloCategoria(c)).join(", ") : "Sem categorias"}</small>
                </div>
                <div className="ryo-secao-acoes">
                  <button type="button" className="ib" aria-label={`Subir ${s.nome}`} disabled={ocupado || i === 0} onClick={() => mover(i, -1)}>
                    <SwIcon name="i-up" />
                  </button>
                  <button type="button" className="ib" aria-label={`Descer ${s.nome}`} disabled={ocupado || i === secoes.length - 1} onClick={() => mover(i, 1)}>
                    <SwIcon name="i-down" />
                  </button>
                  <button type="button" className="ib" aria-label={`Editar ${s.nome}`} disabled={ocupado}
                    onClick={() => { setErro(null); setRascunho({ id: s.id, nome: s.nome, cor: s.cor, categorias: s.categorias, padrao: s.padrao }); }}>
                    <SwIcon name="i-edit" />
                  </button>
                  <button type="button" className="ib" aria-label={`Remover ${s.nome}`} disabled={ocupado}
                    onClick={() => { setErro(null); setRemovendo(s); }}>
                    <SwIcon name="i-trash" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {secoes.length === 0 ? <p className="hint">Nenhuma seção. Todos os itens aparecem em “Outros”.</p> : null}
          {erro ? <p className="field-err" role="alert">{erro}</p> : null}
          <div className="acts">
            <button type="button" className="btn sec" onClick={fechar}>
              <NarutoText>Fechar</NarutoText>
            </button>
            <button type="button" className="btn" disabled={ocupado || secoes.length >= 20}
              onClick={() => { setErro(null); setRascunho({ id: null, nome: "", cor: CORES[(secoes.length + 3) % CORES.length], categorias: [], padrao: false }); }}>
              <SwIcon name="i-plus" />
              <NarutoText>Nova seção</NarutoText>
            </button>
          </div>
        </>
      )}
    </BottomSheet>
  );
}
