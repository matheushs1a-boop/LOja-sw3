"use client";

import { useRouter } from "next/navigation";
import { useState, type ChangeEvent } from "react";
import { uploadMidiaItem } from "@/app/loja/staff-actions";
import { salvarImagemRyo } from "@/app/loja/ryo-item-actions";
import { BottomSheet } from "@/components/BottomSheet";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import { useApp } from "@/context/AppContext";
import { ICONE_RYO_NOTA, ICONE_RYO_PADRAO } from "@/lib/loja-ryo";
import "@/components/loja-ryo.css";

/** Troca a imagem da moeda Ryō no site inteiro. S Ryō e S Token não mudam (E2). */
export function EditorMoedaRyo({ fechar }: { fechar: () => void }) {
  const { mostrarToast, ryoImagemUrl } = useApp();
  const router = useRouter();
  const [escolha, setEscolha] = useState<string | null>(ryoImagemUrl);
  const [enviada, setEnviada] = useState<string | null>(ryoImagemUrl && ryoImagemUrl !== ICONE_RYO_NOTA ? ryoImagemUrl : null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const executar = async (tarefa: () => Promise<string | null>) => {
    setOcupado(true);
    setErro(null);
    try {
      setErro(await tarefa());
    } catch {
      setErro("Falha de conexão. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  };

  const enviar = (e: ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    void executar(async () => {
      const dados = new FormData();
      dados.set("file", arquivo);
      dados.set("permitirVideo", "false");
      const r = await uploadMidiaItem(dados);
      if (!r.ok) return r.mensagem;
      setEnviada(r.data.url);
      setEscolha(r.data.url);
      return null;
    });
  };

  const salvar = () => void executar(async () => {
    const r = await salvarImagemRyo({ url: escolha });
    if (!r.ok) return r.mensagem;
    mostrarToast("Imagem do Ryō trocada.");
    router.refresh();
    fechar();
    return null;
  });

  const opcoes: { url: string | null; src: string; nome: string }[] = [
    { url: null, src: ICONE_RYO_PADRAO, nome: "Moeda" },
    { url: ICONE_RYO_NOTA, src: ICONE_RYO_NOTA, nome: "Nota" },
    ...(enviada ? [{ url: enviada, src: enviada, nome: "Enviada" }] : []),
  ];

  return (
    <BottomSheet aberto tituloId="h-moeda-ryo" onFechar={ocupado ? () => {} : fechar}>
      <h2 id="h-moeda-ryo" style={{ fontSize: "1.35rem", marginBottom: 10 }}>
        <NarutoText>Imagem do Ryō</NarutoText>
      </h2>
      <div className="tform">
        <div className="ryo-moedas">
          {opcoes.map((o) => (
            <button key={o.nome} type="button" className="ryo-moeda-op" aria-pressed={escolha === o.url} disabled={ocupado}
              onClick={() => setEscolha(o.url)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={o.src} alt="" width={48} height={48} />
              {o.nome}
            </button>
          ))}
          <label className="ryo-moeda-op">
            <SwIcon name="i-plus" />
            {ocupado ? "Aguarde…" : "Enviar imagem"}
            <input className="sr" type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={ocupado} onChange={enviar} />
          </label>
        </div>
        {erro ? <p className="field-err" role="alert">{erro}</p> : null}
        <div className="acts">
          <button type="button" className="btn sec" disabled={ocupado} onClick={fechar}>
            <NarutoText>Cancelar</NarutoText>
          </button>
          <button type="button" className="btn" disabled={ocupado || escolha === ryoImagemUrl} onClick={salvar}>
            <NarutoText>{ocupado ? "Salvando…" : "Salvar"}</NarutoText>
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
