"use client";

import { IndicadorCarregamento } from "@/components/IndicadorCarregamento";
import { Sons } from "@/lib/sons";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { meusResgatesAction, resgatarCodigoAction, type ResgateHistorico, type RespostaResgate } from "@/app/lootbox/actions";
import { textoExtra } from "@/lib/recompensas";
import "./cupons-codigos.css";

const dataHora = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

/** Aba "Cupons e Códigos" do perfil: resgatar código de prêmio e ver o histórico. */
export function CuponsCodigos({ onLootbox }: { onLootbox?: () => void }) {
  const router = useRouter();
  const [codigo, setCodigo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [resposta, setResposta] = useState<RespostaResgate | null>(null);
  const [historico, setHistorico] = useState<ResgateHistorico[] | null>(null);
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let vivo = true;
    void meusResgatesAction()
      .then((h) => vivo && setHistorico(h))
      .catch(() => vivo && setHistorico([]));
    return () => {
      vivo = false;
    };
  }, []);

  const resgatar = async (e: FormEvent) => {
    e.preventDefault();
    if (enviando) return; // clique duplo
    const c = codigo.trim();
    if (!c) {
      setResposta({ ok: false, erro: "invalido", mensagem: "Digite o código." });
      campo.current?.focus();
      return;
    }
    setEnviando(true);
    setResposta(null);
    try {
      const r = await resgatarCodigoAction(c);
      // Servidor respondeu: selo rompido (aceito) ou código negado (inválido/expirado/usado).
      Sons.tocar(r.ok ? "loja_cupom_resgatar" : "loja_cupom_invalido");
      setResposta(r);
      if (r.ok) {
        setCodigo("");
        setHistorico(await meusResgatesAction());
        router.refresh();
      } else campo.current?.focus();
    } catch {
      Sons.tocar("ui_erro");
      setResposta({ ok: false, erro: "rede", mensagem: "Falha de conexão. Confira a internet e tente de novo." });
    } finally {
      setEnviando(false);
    }
  };

  const ganhouLootbox = resposta?.ok && resposta.entregues.some((x) => x.tipo === "lootbox");

  return (
    <div className="cc">
      <form className="cc-form" onSubmit={resgatar} noValidate>
        <label htmlFor="cc-codigo" className="cc-rot">
          Tem um código? Resgate aqui
        </label>
        <div className="cc-linha">
          <input
            ref={campo}
            id="cc-codigo"
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.toUpperCase().replace(/\s/g, ""))}
            placeholder="EX.: SHINOBI2026"
            maxLength={24}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-invalid={resposta?.ok === false || undefined}
            aria-describedby="cc-msg"
          />
          <button type="submit" className="btn" disabled={enviando}>
            {enviando ? "Resgatando…" : "Resgatar"}
          </button>
        </div>
        <div id="cc-msg" aria-live="polite">
          {resposta ? (
            resposta.ok ? (
              <div className="cc-ok" role="status">
                <b>Código {resposta.codigo} resgatado!</b>
                <ul>
                  {resposta.entregues.map((x, i) => (
                    <li key={i} style={{ animationDelay: `${120 + i * 90}ms` }}>
                      + {textoExtra(x)}
                    </li>
                  ))}
                </ul>
                {resposta.pendentes ? (
                  <p className="cc-nota">Parte do prêmio não pôde ser entregue agora; a staff foi avisada e entrega depois.</p>
                ) : null}
                {ganhouLootbox ? (
                  <button type="button" className="btn sec sm" onClick={onLootbox}>
                    Ver lootbox no inventário
                  </button>
                ) : null}
              </div>
            ) : (
              <p className={`cc-erro e-${resposta.erro}`} role="alert">
                {resposta.mensagem}
              </p>
            )
          ) : (
            <p className="cc-dica">Códigos de desconto continuam sendo usados na Loja, em &quot;Aplicar cupom&quot;.</p>
          )}
        </div>
      </form>

      <section aria-labelledby="cc-hist-t" className="cc-hist">
        <h3 id="cc-hist-t">Códigos resgatados</h3>
        {historico === null ? (
          <p className="cc-dica"><IndicadorCarregamento /></p>
        ) : historico.length ? (
          <ul>
            {historico.map((h) => (
              <li key={h.id}>
                <code>{h.codigo}</code>
                <span>{h.premios.length ? h.premios.map(textoExtra).join(", ") : "—"}</span>
                <small>{dataHora.format(new Date(h.em))}</small>
              </li>
            ))}
          </ul>
        ) : (
          <p className="cc-dica">Você ainda não resgatou nenhum código.</p>
        )}
      </section>
    </div>
  );
}
