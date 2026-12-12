"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { definirItensMural } from "../actions";
import { CONFIG_PADRAO, ConfiguracoesAnuncio, ERRO_CONEXAO, MAX_IMAGENS, salvarImagens } from "../componentes";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import { SeletorImagensMural } from "@/components/SeletorImagensMural";
import {
  CamposNegocioMural,
  NEGOCIO_VAZIO,
  negocioParaEnvio,
  validarNegocio,
  type NegocioMural,
} from "@/components/SeletorItensMural";
import { useApp } from "@/context/AppContext";
import { TIPOS_MURAL } from "@/lib/format";
import type { ImagemMuralItem } from "@/lib/imagem-mural";
import type { ConfigAnuncioMural } from "@/lib/mural";
import { Sons } from "@/lib/sons";
import type { CargoDiscordOpcao, TipoPostMural } from "@/types";

const TIPOS = Object.entries(TIPOS_MURAL) as [TipoPostMural, { label: string; color: string }][];

/** Página própria de "Novo anúncio" (/mural/novo). */
export function NovoAnuncioCliente({ cargos }: { cargos: CargoDiscordOpcao[] }) {
  const router = useRouter();
  const { isAdmin: ehStaff, autenticado, usuarioAtual, criarPostMural, mostrarToast, inventario, itens: catalogo } = useApp();
  const [tipo, setTipo] = useState<TipoPostMural>("venda");
  const [avisoComoStaff, setAvisoComoStaff] = useState(true);
  const [titulo, setTitulo] = useState("");
  const [texto, setTexto] = useState("");
  const [config, setConfig] = useState<ConfigAnuncioMural>(CONFIG_PADRAO);
  const [imagens, setImagens] = useState<ImagemMuralItem[]>([]);
  const [negocio, setNegocio] = useState<NegocioMural>(NEGOCIO_VAZIO);
  const [enviando, setEnviando] = useState(false);
  const [erros, setErros] = useState<{ titulo?: string; texto?: string; geral?: string }>({});

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const proximosErros: { titulo?: string; texto?: string; geral?: string } = {};
    if (titulo.trim().length < 3) proximosErros.titulo = "O título precisa ter pelo menos 3 caracteres.";
    if (texto.trim().length < 3) proximosErros.texto = "Os detalhes precisam ter pelo menos 3 caracteres.";
    if (config.duracao === "custom" && !config.expiraEm) proximosErros.geral = "Escolha a data e a hora em que o anúncio termina.";
    if (config.visibilidade === "cargos" && config.visivelCargos.length === 0) proximosErros.geral = "Escolha ao menos um cargo que pode ver.";
    if (config.interacao === "cargos" && config.interacaoCargos.length === 0) proximosErros.geral = "Escolha ao menos um cargo que pode responder.";
    const temNegocio = tipo === "venda" || tipo === "troca";
    const erroNegocio = temNegocio ? validarNegocio(tipo, negocio) : null;
    if (erroNegocio) proximosErros.geral = erroNegocio;
    if (proximosErros.titulo || proximosErros.texto || proximosErros.geral) {
      Sons.tocar("ui_erro");
      setErros(proximosErros);
      return;
    }

    setErros({});
    setEnviando(true);
    let publicado = false;
    try {
      // Aviso de player: o banco grava de_staff=false; da staff, true (só se for staff de verdade).
      const res = await criarPostMural({
        tipo,
        titulo,
        texto,
        config: { ...config },
        deStaff: tipo === "aviso" ? ehStaff && avisoComoStaff : undefined,
      });
      if (!res.ok) {
        Sons.tocar("ui_erro");
        setErros({ geral: res.erro ?? "Não foi possível publicar." });
        setEnviando(false);
        return;
      }
      publicado = true;
      if (tipo === "procura" && imagens.length > 0 && res.id && usuarioAtual) {
        const erroImg = await salvarImagens(usuarioAtual.id, res.id, imagens);
        if (erroImg) mostrarToast(`Anúncio publicado, mas as imagens falharam: ${erroImg}`, { erro: true });
        router.refresh();
      }
      const envio = temNegocio ? negocioParaEnvio(tipo, negocio) : null;
      if (envio && res.id) {
        const r = await definirItensMural({ id: res.id, ...envio });
        if (!r.ok) mostrarToast(`Anúncio publicado, mas os itens falharam: ${r.mensagem} Abra o anúncio e edite.`, { erro: true });
        router.refresh();
      }
      Sons.tocar("ninja_shuriken_lancar");
      // `enviando` continua ligado até a página trocar, para um segundo clique não publicar de novo.
      router.push("/mural");
    } catch {
      Sons.tocar("ui_erro");
      if (publicado) {
        // O anúncio já existe: publicar de novo criaria outro igual.
        mostrarToast("Anúncio publicado, mas faltou salvar os itens ou as imagens. Abra o anúncio e edite.", { erro: true });
        router.push("/mural");
        return;
      }
      setErros({ geral: ERRO_CONEXAO });
      setEnviando(false);
    }
  };

  return (
    <section aria-labelledby="mural-novo-titulo">
      <div className="mural-topo-detalhe">
        <Link href="/mural" className="btn sec sm">
          <SwIcon name="i-back" />
          <NarutoText>Voltar para o mural</NarutoText>
        </Link>
      </div>
      <div className="ph">
        <h1 id="mural-novo-titulo">
          <NarutoText>Novo anúncio</NarutoText>
        </h1>
        <p>Venda, troca, procura ou aviso: preencha e publique no Mural da Vila.</p>
      </div>
      <div className="mural-novo mural-editor">
      {!autenticado ? (
        <div style={{ display: "grid", gap: 10 }}>
          <p className="note-s">Entre com sua conta do Discord para anunciar no mural.</p>
          <a href="/auth/discord?next=/mural/novo" className="btn sm">
            <NarutoText>Entrar com Discord</NarutoText>
          </a>
        </div>
      ) : (
        <form className="form" onSubmit={handleSubmit} noValidate>
          <label htmlFor="mural-tipo">
            Categoria
            <select id="mural-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoPostMural)}>
              {TIPOS.map(([chave, m]) => (
                <option key={chave} value={chave}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>

          {tipo === "aviso" && ehStaff ? (
            <label className="mural-check">
              <input type="checkbox" checked={avisoComoStaff} onChange={(e) => setAvisoComoStaff(e.target.checked)} />
              Publicar em “Avisos da Staff” (com selo STAFF)
            </label>
          ) : null}

          <label htmlFor="mural-titulo">
            Título
            <input id="mural-titulo" maxLength={60} placeholder="Ex.: Vendo Máscara do Corvo" value={titulo}
              aria-invalid={erros.titulo ? "true" : undefined}
              aria-describedby={erros.titulo ? "erro-mural-titulo" : undefined}
              onChange={(e) => {
                setTitulo(e.target.value);
                if (erros.titulo) setErros((prev) => ({ ...prev, titulo: undefined }));
              }} />
            {erros.titulo ? (
              <span id="erro-mural-titulo" className="field-err" role="alert">{erros.titulo}</span>
            ) : null}
          </label>

          <label htmlFor="mural-texto">
            Detalhes completos
            <textarea id="mural-texto" rows={4} maxLength={400}
              placeholder="Escreva os detalhes, regras, preço ou como falar com você" value={texto}
              aria-invalid={erros.texto ? "true" : undefined}
              aria-describedby={erros.texto ? "erro-mural-texto" : undefined}
              onChange={(e) => {
                setTexto(e.target.value);
                if (erros.texto) setErros((prev) => ({ ...prev, texto: undefined }));
              }} />
            {erros.texto ? (
              <span id="erro-mural-texto" className="field-err" role="alert">{erros.texto}</span>
            ) : null}
          </label>

          {(tipo === "venda" || tipo === "troca") && autenticado ? (
            <CamposNegocioMural tipo={tipo} valor={negocio} onMudar={setNegocio}
              inventario={inventario} catalogo={catalogo} desabilitado={enviando} />
          ) : null}

          {tipo === "procura" ? (
            <SeletorImagensMural itens={imagens} onMudar={setImagens} maximo={MAX_IMAGENS} desabilitado={enviando} />
          ) : null}

          <ConfiguracoesAnuncio config={config} onMudar={setConfig} ehStaff={ehStaff} cargos={cargos} />

          {erros.geral ? <p className="field-err" role="alert">{erros.geral}</p> : null}

          <button className="btn" type="submit" disabled={enviando}>
            <NarutoText>{enviando ? "Publicando..." : "Publicar anúncio"}</NarutoText>
          </button>
          <p className="note-s">
            Os avisos fixados pela staff ficam no topo. O anúncio some sozinho quando a duração acaba.
            Cada player pode ter até 5 anúncios ativos.
          </p>
        </form>
      )}
      </div>
    </section>
  );
}
