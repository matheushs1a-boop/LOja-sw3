"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { NarutoText } from "@/components/NarutoText";
import { TIPOS_MURAL, formatarRyo } from "@/lib/format";
import { ListaItensMural } from "@/components/SeletorItensMural";
import { ROTULO_CARGO, textoExpiracao } from "@/lib/mural";
import type { AutorMural, PostMuralItem, TipoPostMural } from "@/types";

export interface PostMuralProps {
  post: PostMuralItem;
  onAbrir?: (post: PostMuralItem) => void;
  /** Modo de seleção da staff (estilo WhatsApp): o clique marca em vez de abrir. */
  selecionando?: boolean;
  selecionado?: boolean;
  onSelecionar?: (post: PostMuralItem) => void;
  /** Segurar o card (ou clique direito) começa a seleção. */
  onSegurar?: (post: PostMuralItem) => void;
}

export const KANJI_TIPO_MURAL: Record<TipoPostMural, string> = {
  aviso: "告",
  venda: "売",
  troca: "交",
  procura: "求",
};

/** Avatar do Discord vem em até 1024 px; aqui ele aparece com no máximo 72 px. */
function fotoPequena(url: string) {
  return /^https:\/\/cdn\.discordapp\.com\/avatars\//.test(url) ? url.replace(/([?&]size=)\d+/, (_, p) => `${p}128`) : url;
}

/** Avatar do autor: foto da ficha ou do Discord; sem foto (ou link quebrado), a inicial do nome. */
export function AvatarAutorMural({ autor, tamanho = 28 }: { autor?: AutorMural; tamanho?: number }) {
  const [quebrou, setQuebrou] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  // A imagem pode falhar antes de o React ligar o onError (HTML do servidor): confere ao montar.
  useEffect(() => {
    const img = ref.current;
    if (img && img.complete && img.naturalWidth === 0) setQuebrou(true);
  }, []);
  const estilo = { width: tamanho, height: tamanho, fontSize: Math.round(tamanho * 0.45) } as CSSProperties;
  if (autor?.foto && !quebrou) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        ref={ref}
        className="mural-avatar"
        src={fotoPequena(autor.foto)}
        alt=""
        width={tamanho}
        height={tamanho}
        loading="lazy"
        style={estilo}
        onError={() => setQuebrou(true)}
      />
    );
  }
  return (
    <span className="mural-avatar mural-avatar-letra" style={estilo} aria-hidden="true">
      {(autor?.nome || "?").trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** Selos do anúncio: STAFF, fixado, restrito (cadeado), prazo e estados do autor/staff. */
export function SelosPostMural({ post }: { post: PostMuralItem }) {
  const restrito = post.visibilidade && post.visibilidade !== "todos";
  return (
    <>
      {post.tipo === "aviso" && post.deStaff ? <span className="mural-selo-staff">STAFF</span> : null}
      {post.fixado ? <span className="pinned">Fixado</span> : null}
      {restrito ? (
        <span className="mural-selo" title="Visibilidade restrita">
          <span aria-hidden="true">🔒</span>
          {post.visibilidade === "staff" ? " Só staff" : post.visibilidade === "logados" ? " Só logados" : " Cargos"}
        </span>
      ) : null}
      <span className="mural-expira" data-permanente={post.expiraEm ? undefined : ""}>
        {textoExpiracao(post.expiraEm)}
      </span>
      {post.pendente ? <span className="mural-selo">Aguardando aprovação</span> : null}
      {post.encerrado ? <span className="mural-selo">Encerrado</span> : null}
      {post.oculto ? <span className="mural-selo mural-selo-alerta">Oculto pela staff</span> : null}
    </>
  );
}

export function LinhaAutorMural({ post }: { post: PostMuralItem }) {
  const a = post.autorInfo;
  const cargo = a?.cargo ? ROTULO_CARGO[a.cargo] : null;
  return (
    <span className="mural-autor">
      <AvatarAutorMural autor={a} />
      <span className="mural-autor-txt">
        <strong>{a?.nome ?? post.autor}</strong>
        {a?.discord ? <small>@{a.discord}</small> : null}
        {a?.cla || cargo ? (
          <small>
            {[a?.cla, cargo].filter(Boolean).join(" · ")}
          </small>
        ) : null}
      </span>
    </span>
  );
}

export function PostMural({ post, onAbrir, selecionando, selecionado, onSelecionar, onSegurar }: PostMuralProps) {
  const meta = TIPOS_MURAL[post.tipo];
  const nImgs = post.imagens?.length ?? 0;
  const nArqs = post.arquivos?.length ?? 0;
  const staff = post.tipo === "aviso" && post.deStaff;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const segurou = useRef(false);

  const cancelarSegurar = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  return (
    <button
      type="button"
      className={`note-p${post.fixado ? " pin" : ""}${staff ? " mural-de-staff" : ""}${selecionando ? " mural-selecionando" : ""}${selecionado ? " mural-selecionado" : ""}`}
      style={{ "--kc": meta.color, textAlign: "left" } as CSSProperties}
      aria-pressed={selecionando ? Boolean(selecionado) : undefined}
      onPointerDown={(e) => {
        if (!onSegurar || selecionando || e.button !== 0) return;
        segurou.current = false;
        cancelarSegurar();
        timer.current = setTimeout(() => {
          segurou.current = true;
          onSegurar(post);
        }, 500);
      }}
      onPointerUp={cancelarSegurar}
      onPointerLeave={cancelarSegurar}
      onPointerCancel={cancelarSegurar}
      onContextMenu={(e) => {
        if (!onSegurar || selecionando) return;
        e.preventDefault();
        cancelarSegurar();
        segurou.current = true;
        onSegurar(post);
      }}
      onClick={() => {
        if (segurou.current) {
          segurou.current = false;
          return;
        }
        if (selecionando) onSelecionar?.(post);
        else onAbrir?.(post);
      }}
    >
      <div className="note-head">
        <div className="who">
          {selecionando ? (
            <span className="mural-marca-selecao" aria-hidden="true">
              {selecionado ? "✓" : ""}
            </span>
          ) : null}
          <span className="kind" style={{ "--kc": meta.color } as CSSProperties}>
            <NarutoText>{meta.label}</NarutoText>
          </span>
          <SelosPostMural post={post} />
        </div>
        <span className="stamp-k" aria-hidden="true">
          {KANJI_TIPO_MURAL[post.tipo]}
        </span>
      </div>

      {nImgs > 0 && post.imagens?.[0] ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="mural-thumb" src={post.imagens[0].url} alt="" loading="lazy" />
      ) : null}

      <h3>
        <NarutoText>{post.titulo}</NarutoText>
      </h3>
      <p>{post.texto}</p>
      {post.itens?.some((i) => i.papel === "oferece") ? (
        <ListaItensMural itens={post.itens.filter((i) => i.papel === "oferece")} compacto />
      ) : null}
      {post.precoSryo || post.precoStoken ? (
        <p className="mural-preco">
          {[post.precoSryo ? `${formatarRyo(post.precoSryo)} S Ryō` : "", post.precoStoken ? `${formatarRyo(post.precoStoken)} S Token` : ""]
            .filter(Boolean).join(" + ")}
        </p>
      ) : null}

      <div className="note-foot">
        <LinhaAutorMural post={post} />
        <div className="note-attach-pills">
          {nImgs > 0 ? (
            <span className="note-attach-pill">
              🖼 {nImgs} {nImgs === 1 ? "imagem" : "imagens"}
            </span>
          ) : null}
          {nArqs > 0 ? (
            <span className="note-attach-pill">
              📎 {nArqs} {nArqs === 1 ? "arquivo" : "arquivos"}
            </span>
          ) : null}
        </div>
        <span className="note-open-cta">{post.horario} · Abrir →</span>
      </div>
    </button>
  );
}
