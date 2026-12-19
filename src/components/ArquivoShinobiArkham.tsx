"use client";

import "@/components/arquivo-arkham.css";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent, ReactNode } from "react";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import {
  SilhuetaNinjaSVG,
  VilaIcone,
  VILAS_INFO,
  type SimboloVilaId,
} from "@/components/VilaIcone";

import { listarArquivoShinobi, salvarArquivoShinobi } from "@/app/eventos/arquivo-actions";
import { fichaArquivo, type PersonagemArkham } from "@/lib/arquivo-shinobi";

type CategoriaArkham = PersonagemArkham["categoria"];
type StatusArkham = PersonagemArkham["status"];

const ARKHAM_CATS: [string, string][] = [
  ["todos", "Todos"],
  ["aliado", "Aliados"],
  ["renegado", "Renegados"],
  ["lenda", "Lendas"],
];

const ARKHAM_ST_COR: Record<StatusArkham, string> = {
  Ativo: "#1FA35B",
  Procurado: "#DB241C",
  Lendário: "#C98A12",
  Desaparecido: "#6B6670",
};

const SEED_PERSONAGENS: PersonagemArkham[] = [
  {
    id: "bio-1",
    codigo: "BIO-01",
    nome: "Kaito Hayabusa",
    codinome: "Lâmina do Vento",
    categoria: "aliado",
    status: "Ativo",
    vila: "Folha",
    simbolo: "folha",
    renegado: false,
    rank: "Chūnin",
    afiliacao: "Esquadrão 7",
    ameaca: "Rank A",
    cor: "#F4641E",
    resumo:
      "Shinobi ágil do clã Hayabusa especializado em lâminas curtas imbuídas em vento e ataques relâmpago.",
    biografia:
      "Reconhecido pela velocidade de reação em campo, Kaito costuma liderar investidas rápidas e quebrar linhas inimigas antes que jutsus de longo preparo sejam finalizados. Apesar do estilo ofensivo, mantém forte lealdade ao Esquadrão 7 e cumpre rigorosamente os protocolos da vila.",
    habilidades: [
      "Kenjutsu de alta velocidade",
      "Selos de Vento",
      "Fogo combinado",
      "Combate tático curto alcance",
    ],
    retrato: null,
    playerId: null,
  },
  {
    id: "bio-2",
    codigo: "BIO-02",
    nome: "Sakon Yami",
    codinome: "Eco da Névoa",
    categoria: "renegado",
    status: "Procurado",
    vila: "Névoa",
    simbolo: "nevoa",
    renegado: true,
    rank: "Genin",
    afiliacao: "Desertores da Névoa",
    ameaca: "Rank A+",
    cor: "#DB241C",
    resumo:
      "Desertor silencioso que manipula ilusões sonoras e neblina densa para desorientar esquadrões inteiros.",
    biografia:
      "Sakon abandonou a Vila da Névoa após um incidente classificado nos arquivos da ANBU. Atua sempre na retaguarda, usando genjutsus auditivos que fazem oponentes atacarem miragens. Recomenda-se abordagem em dupla com suporte sensorial.",
    habilidades: [
      "Genjutsu sonoro",
      "Ocultação na névoa",
      "Percepção sensorial",
      "Ruptura de formação",
    ],
    retrato: null,
    playerId: null,
  },
  {
    id: "bio-3",
    codigo: "BIO-03",
    nome: "Mei Ryū",
    codinome: "Muralha Escarlate",
    categoria: "aliado",
    status: "Ativo",
    vila: "Rocha",
    simbolo: "rocha",
    renegado: false,
    rank: "Chūnin",
    afiliacao: "Esquadrão 7",
    ameaca: "Rank A",
    cor: "#C98A12",
    resumo:
      "Especialista em defesas de terra e selamentos táticos capazes de conter técnicas de grande escala.",
    biografia:
      "Treinada nas fortalezas da Rocha, Mei combina barreiras de pedra de altíssima resistência com jutsus de fogo em área. Sua calma sob pressão já salvou comboios inteiros durante emboscadas na fronteira.",
    habilidades: [
      "Barreiras Doton",
      "Fūinjutsu defensivo",
      "Ninjutsu de área",
      "Controle de terreno",
    ],
    retrato: null,
    playerId: null,
  },
  {
    id: "bio-4",
    codigo: "BIO-04",
    nome: "Raiden Kurogane",
    codinome: "Trovão de Kurogane",
    categoria: "lenda",
    status: "Ativo",
    vila: "Nuvem",
    simbolo: "nuvem",
    renegado: false,
    rank: "Jōnin",
    afiliacao: "Líder do Esquadrão 7",
    ameaca: "Rank S",
    cor: "#0A64C3",
    resumo:
      "Veterano de combate corpo a corpo e instrutor da vila, famoso pela pressão física combinada ao elemento Raio.",
    biografia:
      "Com dezenas de missões de alto risco concluídas, Raiden é respeitado tanto por aliados quanto por rivais. Como líder de campo do Esquadrão 7, treina a nova geração sem abrir mão de disciplina absoluta.",
    habilidades: [
      "Taijutsu nível mestre",
      "Armadura de Raio",
      "Kenjutsu pesado",
      "Liderança tática",
    ],
    retrato: null,
    playerId: null,
  },
  {
    id: "bio-5",
    codigo: "BIO-05",
    nome: "Kurohane",
    codinome: "Sombra da Lua Rubra",
    categoria: "renegado",
    status: "Procurado",
    vila: "Lua",
    simbolo: "lua",
    renegado: true,
    rank: "Sannin",
    afiliacao: "Culto da Lua Rubra",
    ameaca: "Rank SS",
    cor: "#8B4FE6",
    resumo:
      "Figura misteriosa ligada à forja da Lâmina da Lua Rubra e a desaparecimentos no Vale Rubro.",
    biografia:
      "Poucos sobreviveram para descrever o estilo de combate de Kurohane. Relatos apontam domínio absoluto de selos proibidos e técnicas que drenam chakra a cada corte. Qualquer avistamento deve ser reportado imediatamente à Staff.",
    habilidades: [
      "Selos lunares",
      "Dreno de chakra",
      "Invocação sombria",
      "Furtividade extrema",
    ],
    retrato: null,
    playerId: null,
  },
  {
    id: "bio-6",
    codigo: "BIO-06",
    nome: "Hana Senkō",
    codinome: "Olho do Falcão",
    categoria: "lenda",
    status: "Lendário",
    vila: "Folha",
    simbolo: "folha",
    renegado: false,
    rank: "ANBU",
    afiliacao: "Conselho ANBU / Inteligência",
    ameaca: "Rank S",
    cor: "#1FA35B",
    resumo:
      "Comandante de inteligência responsável pelo registro de dossiês, auditoria da vila e rastreamento de renegados.",
    biografia:
      "Atuando nas sombras da administração shinobi, Hana coordena operações de vigilância, analisa relatórios de campo e mantém atualizado o Arquivo Shinobi de todo o servidor.",
    habilidades: [
      "Rastreamento de longa distância",
      "Iryō-ninjutsu",
      "Inteligência tática",
      "Infiltração",
    ],
    retrato: null,
    playerId: null,
  },
];

const CHAVE_ABERTO = "sw3-ark-aberto";
const CHAVE_REGISTROS = "sw3-arkham-registros";

const FORMATOS_IMAGEM_ARQUIVO = ["image/jpeg", "image/png", "image/webp"];

async function prepararImagemArquivo(arquivo: File, ladoMaximo: number) {
  if (!FORMATOS_IMAGEM_ARQUIVO.includes(arquivo.type) || arquivo.size > 12 * 1024 * 1024) {
    throw new Error("Escolha uma imagem JPG, PNG ou WebP de até 12 MB.");
  }
  const imagem = await createImageBitmap(arquivo);
  try {
    const escala = Math.min(1, ladoMaximo / Math.max(imagem.width, imagem.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(imagem.width * escala));
    canvas.height = Math.max(1, Math.round(imagem.height * escala));
    const contexto = canvas.getContext("2d");
    if (!contexto) throw new Error("Não foi possível preparar a imagem.");
    contexto.drawImage(imagem, 0, 0, canvas.width, canvas.height);
    for (const qualidade of [0.85, 0.65, 0.45]) {
      const src = canvas.toDataURL("image/webp", qualidade);
      if (src.length <= 230_000 && src.startsWith("data:image/")) return src;
    }
    throw new Error("A imagem ficou grande demais. Escolha um arquivo menor.");
  } finally {
    imagem.close();
  }
}

function DossieConteudo({
  p,
  isAdmin,
  emModal,
  onAmpliar,
  onFecharDossie,
  onEditar,
}: {
  p: PersonagemArkham;
  isAdmin: boolean;
  emModal?: boolean;
  onAmpliar?: () => void;
  onFecharDossie?: () => void;
  onEditar?: () => void;
}) {
  const corSt = ARKHAM_ST_COR[p.status] ?? "#1FA35B";
  return (
    <div className="ark-bio-card">
      <div className="ark-bio-head">
        <div className="ark-portrait">
          {p.retrato ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.retrato} alt={`Retrato de ${p.nome}`} loading="lazy" decoding="async" />
          ) : (
            <div className="ark-portrait-empty">
              <SilhuetaNinjaSVG />
              <span className="ark-portrait-init">
                {p.nome.slice(0, 1).toUpperCase()}
              </span>
            </div>
          )}
          <span
            className="ark-portrait-seal"
            title={`${p.vila}${p.renegado ? " (Renegado)" : ""}`}
          >
            <VilaIcone simbolo={p.simbolo} vila={p.vila} renegado={p.renegado} />
          </span>
          <span
            className="ark-portrait-tag"
            style={{ "--ast": corSt } as CSSProperties}
          >
            {p.status}
          </span>
        </div>

        <div className="ark-bio-id">
          <p className="ark-bio-id-kicker">
            ARQUIVO {p.codigo} · CLASSIFICAÇÃO {p.ameaca || `RANK ${p.rank}`}
          </p>
          <h3>
            <NarutoText>{p.nome}</NarutoText>
          </h3>
          <p className="ark-codename">“{p.codinome}”</p>
          <div className="ark-facts">
            <div className="ark-fact">
              <small>Vila</small>
              <b>
                <VilaIcone
                  simbolo={p.simbolo}
                  vila={p.vila}
                  renegado={p.renegado}
                  style={{ width: 15, height: 15, display: "inline", verticalAlign: "-2px", marginRight: 4 }}
                />
                {p.vila}
                {p.renegado ? " (Reneg.)" : ""}
              </b>
            </div>
            <div className="ark-fact">
              <small>Rank</small>
              <b>{p.rank}</b>
            </div>
            <div className="ark-fact">
              <small>Afiliação</small>
              <b>{p.afiliacao || "—"}</b>
            </div>
            <div className="ark-fact">
              <small>Status</small>
              <b style={{ color: corSt }}>{p.status}</b>
            </div>
          </div>
        </div>
      </div>

      {p.cena ? (
        <figure className="ark-bio-sec ark-cena">
          <figcaption>Cena do personagem</figcaption>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.cena} alt={`Cena de ${p.nome}`} loading="lazy" />
        </figure>
      ) : null}

      <div className="ark-bio-sec">
        <h4>Breve descrição</h4>
        <p className="ark-summary">{p.resumo}</p>
      </div>

      <div className="ark-bio-sec">
        <h4>Notas do arquivo</h4>
        <p className="ark-bio-txt">{p.biografia}</p>
      </div>

      {p.habilidades.length > 0 ? (
        <div className="ark-bio-sec">
          <h4>Atributos &amp; habilidades registradas</h4>
          <ul className="ark-traits">
            {p.habilidades.map((h) => (
              <li key={h} className="ark-trait">
                {h}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {!emModal ? (
        <div className="ark-bio-foot">
          {p.playerId ? (
            <Link href={`/ninja/${encodeURIComponent(p.playerId)}`} className="btn sec sm">
              <SwIcon name="i-card" />
              <NarutoText>Ver ficha ninja</NarutoText>
            </Link>
          ) : null}
          {onAmpliar ? (
            <button type="button" className="btn sec sm" onClick={onAmpliar}>
              <SwIcon name="i-eye" />
              <NarutoText>Ampliar dossiê</NarutoText>
            </button>
          ) : null}
          {onFecharDossie ? (
            <button type="button" className="btn sec sm" onClick={onFecharDossie}>
              <NarutoText>Fechar dossiê</NarutoText>
            </button>
          ) : null}
          {isAdmin && onEditar ? (
            <button type="button" className="btn sm" onClick={onEditar}>
              <SwIcon name="i-edit" />
              <NarutoText>Editar dossiê</NarutoText>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Arquivo Shinobi estilo Batman: Arkham (portado 1:1 de loja-sw3.html).
 */
export function ArquivoShinobiArkham() {
  const { isAdmin, mostrarToast } = useApp();
  const [aberto, setAberto] = useState(false);
  const [publicados, setPublicados] = useState<Map<string, PersonagemArkham | null>>(new Map());
  const [locais, setLocais] = useState<PersonagemArkham[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [sincronizado, setSincronizado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const registros = useMemo(() => {
    const visiveis = new Map(SEED_PERSONAGENS.map((ficha) => [ficha.id, ficha]));
    if (isAdmin) for (const ficha of locais) visiveis.set(ficha.id, ficha);
    for (const [id, ficha] of publicados) {
      if (ficha) visiveis.set(id, ficha);
      else visiveis.delete(id);
    }
    return [...visiveis.values()];
  }, [isAdmin, locais, publicados]);
  const [cat, setCat] = useState("todos");
  const [busca, setBusca] = useState("");
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);
  const [modalAmpliado, setModalAmpliado] = useState<PersonagemArkham | null>(null);
  const [editando, setEditando] = useState<PersonagemArkham | null>(null);
  const [editorAberto, setEditorAberto] = useState(false);

  // Estado do formulário Staff
  const [fNome, setFNome] = useState("");
  const [fCodinome, setFCodinome] = useState("");
  const [fCat, setFCat] = useState<CategoriaArkham>("aliado");
  const [fStatus, setFStatus] = useState<StatusArkham>("Ativo");
  const [fRank, setFRank] = useState("Chūnin");
  const [fAmeaca, setFAmeaca] = useState("Rank A");
  const [fVila, setFVila] = useState("Folha");
  const [fAfiliacao, setFAfiliacao] = useState("");
  const [fSimbolo, setFSimbolo] = useState<SimboloVilaId>("folha");
  const [fRenegado, setFRenegado] = useState(false);
  const [fResumo, setFResumo] = useState("");
  const [fBio, setFBio] = useState("");
  const [fHabs, setFHabs] = useState("");
  const [fRetrato, setFRetrato] = useState<string | null>(null);
  const [fCena, setFCena] = useState<string | null>(null);
  const [preparandoImagem, setPreparandoImagem] = useState<"retrato" | "cena" | null>(null);
  const imagemEmPreparo = useRef(false);

  const escolherImagem = async (campo: "retrato" | "cena", arquivo?: File) => {
    if (!arquivo || imagemEmPreparo.current || ocupado) return;
    imagemEmPreparo.current = true;
    setPreparandoImagem(campo);
    try {
      const src = await prepararImagemArquivo(arquivo, campo === "retrato" ? 480 : 1100);
      (campo === "retrato" ? setFRetrato : setFCena)(src);
    } catch (erro) {
      mostrarToast(erro instanceof Error ? erro.message : "Não foi possível abrir a imagem.", { erro: true });
    } finally {
      imagemEmPreparo.current = false;
      setPreparandoImagem(null);
    }
  };

  const imagensTravadas = ocupado || Boolean(preparandoImagem);
  const habilidadesDigitadas = fHabs.split(",").map((h) => h.trim()).filter(Boolean);

  /** Quadro de imagem do editor: clicar ou soltar um arquivo em cima troca a foto. */
  const quadroDeImagem = (campo: "retrato" | "cena", rotulo: string, vazio: ReactNode, extra?: ReactNode) => {
    const src = campo === "retrato" ? fRetrato : fCena;
    const limpar = campo === "retrato" ? setFRetrato : setFCena;
    return (
      <div className={`ark-ed-img ${campo}`}>
        <label
          className="ark-ed-quadro"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void escolherImagem(campo, e.dataTransfer.files?.[0]);
          }}
        >
          <input
            type="file"
            className="sr"
            aria-label={rotulo}
            accept={FORMATOS_IMAGEM_ARQUIVO.join(",")}
            disabled={imagensTravadas}
            onChange={(e) => {
              const arquivo = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              void escolherImagem(campo, arquivo);
            }}
          />
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={`Prévia: ${rotulo.toLowerCase()}`} />
          ) : vazio}
          {extra}
          <span className="ark-ed-trocar" aria-hidden="true">
            <SwIcon name="i-img" />
            {preparandoImagem === campo ? "Preparando…" : src ? "Trocar" : "Escolher"}
          </span>
        </label>
        {src ? (
          <button type="button" className="ark-ed-link" disabled={imagensTravadas} onClick={() => limpar(null)}>
            {campo === "retrato" ? "Remover retrato" : "Remover cena"}
          </button>
        ) : null}
      </div>
    );
  };

  const fecharEditor = () => {
    if (!imagemEmPreparo.current && !ocupado) setEditorAberto(false);
  };

  useEffect(() => {
    try {
      if (localStorage.getItem(CHAVE_ABERTO) === "1") setAberto(true);
      const salvo = localStorage.getItem(CHAVE_REGISTROS);
      if (salvo) {
        const parsed: unknown = JSON.parse(salvo);
        if (Array.isArray(parsed)) setLocais(parsed.flatMap((linha) => {
          const ficha = fichaArquivo.safeParse(linha);
          return ficha.success ? [ficha.data] : [];
        }));
      }
    } catch {
      // Armazenamento local indisponível.
    }

    let cancelado = false;
    listarArquivoShinobi()
      .then((resultado) => {
        if (cancelado || !resultado.ok) return;
        setPublicados(new Map(resultado.data.map(({ id, ficha }) => [id, ficha])));
        setSincronizado(true);
      })
      .catch(() => {})
      .finally(() => { if (!cancelado) setCarregando(false); });
    return () => { cancelado = true; };
  }, []);

  const persistir = async (id: string, ficha: PersonagemArkham | null) => {
    if (!isAdmin || !sincronizado || ocupado) return false;
    setOcupado(true);
    try {
      const r = await salvarArquivoShinobi({ id, ficha });
      if (!r.ok) {
        mostrarToast(r.mensagem, { erro: true });
        return false;
      }
      setPublicados((prev) => new Map(prev).set(id, ficha));
      return true;
    } catch {
      mostrarToast("Não foi possível falar com o servidor. Confira a internet e tente de novo.", { erro: true });
      return false;
    } finally {
      setOcupado(false);
    }
  };

  const alternarAberto = () => {
    setAberto((prev) => {
      const prox = !prev;
      try {
        localStorage.setItem(CHAVE_ABERTO, prox ? "1" : "0");
      } catch {
        // ignora
      }
      return prox;
    });
  };

  const abrirEditor = (p: PersonagemArkham | null) => {
    setEditando(p);
    setFNome(p?.nome ?? "");
    setFCodinome(p?.codinome ?? "");
    setFCat(p?.categoria ?? "aliado");
    setFStatus(p?.status ?? "Ativo");
    setFRank(p?.rank ?? "Chūnin");
    setFAmeaca(p?.ameaca ?? "Rank A");
    setFVila(p?.vila ?? "Folha");
    setFAfiliacao(p?.afiliacao ?? "");
    setFSimbolo(p?.simbolo ?? "folha");
    setFRenegado(p?.renegado ?? false);
    setFResumo(p?.resumo ?? "");
    setFBio(p?.biografia ?? "");
    setFHabs(p?.habilidades.join(", ") ?? "");
    setFRetrato(p?.retrato ?? null);
    setFCena(p?.cena ?? null);
    setEditorAberto(true);
  };

  const salvarEditor = async (e: FormEvent) => {
    e.preventDefault();
    if (imagemEmPreparo.current) return;
    if (!fNome.trim()) {
      mostrarToast("Informe o nome do personagem.", { erro: true });
      return;
    }
    const habs = fHabs
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
    const uuid = editando ? null : crypto.randomUUID();
    const ficha: PersonagemArkham = {
      id: editando?.id ?? `bio-${uuid}`,
      codigo: editando?.codigo ?? `BIO-${uuid?.slice(0, 8).toUpperCase()}`,
      nome: fNome.trim(),
      codinome: fCodinome.trim() || "Sem codinome",
      categoria: fCat,
      status: fStatus,
      rank: fRank.trim() || "Genin",
      ameaca: fAmeaca.trim() || `Rank ${fRank.trim() || (editando ? "C" : "B")}`,
      vila: fVila.trim() || "Folha",
      afiliacao: fAfiliacao.trim(),
      simbolo: fSimbolo,
      renegado: fRenegado,
      cor: editando?.cor ?? "#F4641E",
      resumo: fResumo.trim() || "Registro em atualização.",
      biografia: fBio.trim() || "Sem notas adicionais.",
      habilidades: habs,
      retrato: fRetrato,
      cena: fCena,
      playerId: editando?.playerId ?? null,
    };
    if (!await persistir(ficha.id, ficha)) return;
    setSelecionadoId(ficha.id);
    if (!aberto) alternarAberto();
    mostrarToast(editando ? `Dossiê de ${ficha.nome} atualizado.` : `Registro ${ficha.codigo} criado no Arquivo Shinobi.`);
    setEditorAberto(false);
  };

  const excluirEditando = async () => {
    if (!editando || !window.confirm(`Apagar o dossiê de ${editando.nome}?`)) return;
    if (!await persistir(editando.id, null)) return;
    if (selecionadoId === editando.id) setSelecionadoId(null);
    setEditorAberto(false);
    mostrarToast(`Registro de ${editando.nome} removido.`);
  };

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return registros.filter((p) => {
      if (cat !== "todos" && p.categoria !== cat) return false;
      if (!q) return true;
      return `${p.nome} ${p.codinome} ${p.vila} ${p.afiliacao} ${p.codigo}`
        .toLowerCase()
        .includes(q);
    });
  }, [busca, cat, registros]);

  const selecionado =
    filtrados.find((p) => p.id === selecionadoId) ?? null;

  const selecionarItem = (p: PersonagemArkham) => {
    if (typeof window !== "undefined" && window.innerWidth < 860) {
      setModalAmpliado(p);
      return;
    }
    setSelecionadoId((atual) => (atual === p.id ? null : p.id));
  };

  return (
    <section className="arkham-sec" aria-labelledby="arkhamTitle">
      <div className={`arkham-shell${aberto ? "" : " fechado"}`} id="arkhamSection">
        <header
          className="arkham-topbar"
          onClick={(e) => {
            const alvo = e.target as HTMLElement | null;
            if (alvo?.closest("button#btnNovoArkham")) return;
            alternarAberto();
          }}
        >
          <div className="arkham-topbar-l">
            <div className="arkham-kicker">
              <span className="arkham-dot" aria-hidden="true" />
              <span>Arquivo Shinobi // Base de dados SW3</span>
            </div>
            <button
              type="button"
              className="arkham-toggle"
              id="arkhamToggle"
              aria-expanded={aberto}
              aria-controls="arkhamBody"
              onClick={(e) => {
                e.stopPropagation();
                alternarAberto();
              }}
            >
              <span id="arkhamTitle">
                <NarutoText>Registro de Personagens</NarutoText>
              </span>
              <span className="arkham-chev" aria-hidden="true">
                <SwIcon name="i-down" />
              </span>
            </button>
          </div>
          <div className="arkham-topbar-r">
            <span className="arkham-count" id="arkhamCount">
              {String(registros.length).padStart(2, "0")}{" "}
              {registros.length === 1 ? "ARQUIVO" : "ARQUIVOS"}
            </span>
            {isAdmin ? (
              <button
                type="button"
                className="btn sm"
                id="btnNovoArkham"
                onClick={(e) => {
                  e.stopPropagation();
                  abrirEditor(null);
                }}
              >
                <SwIcon name="i-plus" />
                <NarutoText>Novo registro</NarutoText>
              </button>
            ) : null}
          </div>
        </header>

        <div className="arkham-body" id="arkhamBody" hidden={!aberto}>
          <div className="arkham-controls">
            <div
              className="arkham-filters"
              role="group"
              aria-label="Filtrar personagens"
            >
              {ARKHAM_CATS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className="ark-fbtn"
                  data-som="ui_clique"
                  aria-pressed={cat === id}
                  onClick={() => setCat(id)}
                >
                  <NarutoText>{label}</NarutoText>
                </button>
              ))}
            </div>
            <label className="arkham-search">
              <span className="sr">Buscar personagem</span>
              <SwIcon name="i-search" />
              <input
                type="search"
                placeholder="Buscar nome, codinome ou vila..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </label>
          </div>

          <div
            className={`arkham-grid${selecionado ? "" : " sem-dossie"}`}
          >
            <div
              className="arkham-roster"
              role="listbox"
              aria-label="Lista de personagens registrados"
            >
              {filtrados.length === 0 ? (
                <div className="empty">
                  <b>
                    <NarutoText>Nenhum dossiê encontrado</NarutoText>
                  </b>
                  Tente outro filtro ou limpe a busca.
                </div>
              ) : (
                filtrados.map((p) => {
                  const ativo = selecionado?.id === p.id;
                  const corSt = ARKHAM_ST_COR[p.status] ?? "#1FA35B";
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="option"
                      aria-selected={ativo}
                      className="ark-item"
                      data-som="ui_modal_abrir"
                      onClick={() => selecionarItem(p)}
                    >
                      <span className="ark-thumb" aria-hidden="true">
                        {p.retrato ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.retrato} alt="" loading="lazy" decoding="async" />
                        ) : (
                          <span className="ark-thumb-init">
                            {p.nome.slice(0, 1).toUpperCase()}
                          </span>
                        )}
                      </span>
                      <span className="ark-item-info">
                        <span className="ark-code-row">
                          <span className="ark-code">{p.codigo}</span>
                          <span
                            className="ark-st"
                            style={{ "--ast": corSt } as CSSProperties}
                          >
                            {p.status}
                          </span>
                        </span>
                        <span className="ark-item-name">
                          <NarutoText>{p.nome}</NarutoText>
                        </span>
                        <span className="ark-item-sub">
                          <VilaIcone
                            simbolo={p.simbolo}
                            vila={p.vila}
                            renegado={p.renegado}
                            style={{ width: 14, height: 14, flex: "none" }}
                          />
                          <span>{p.codinome}</span>
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {selecionado ? (
              <div className="arkham-viewer" aria-live="polite">
                <DossieConteudo
                  p={selecionado}
                  isAdmin={isAdmin}
                  onAmpliar={() => setModalAmpliado(selecionado)}
                  onFecharDossie={() => setSelecionadoId(null)}
                  onEditar={() => abrirEditor(selecionado)}
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <BottomSheet
        aberto={Boolean(modalAmpliado)}
        tituloId="h-arkham-modal"
        onFechar={() => setModalAmpliado(null)}
      >
        {modalAmpliado ? (
          <>
            <h2 id="h-arkham-modal" className="sr">
              Dossiê de {modalAmpliado.nome}
            </h2>
            <DossieConteudo p={modalAmpliado} isAdmin={isAdmin} emModal />
            <div className="acts" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="btn sec"
                onClick={() => setModalAmpliado(null)}
              >
                <NarutoText>Fechar</NarutoText>
              </button>
              {isAdmin ? (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    const alvo = modalAmpliado;
                    setModalAmpliado(null);
                    abrirEditor(alvo);
                  }}
                >
                  <NarutoText>Editar dossiê</NarutoText>
                </button>
              ) : null}
            </div>
          </>
        ) : null}
      </BottomSheet>

      <BottomSheet
        aberto={editorAberto}
        tituloId="h-arkham-editor"
        onFechar={fecharEditor}
        className="ark-ed"
      >
        <form className="ark-ed-form" onSubmit={salvarEditor}>
          <header className="ark-ed-topo">
            <h2 id="h-arkham-editor">
              <NarutoText>
                {editando ? `Editar ${editando.codigo}` : "Novo registro"}
              </NarutoText>
            </h2>
            <button type="button" className="ark-ed-x" aria-label="Fechar" onClick={fecharEditor} disabled={imagensTravadas}>
              <SwIcon name="i-x" />
            </button>
          </header>

          <div className="ark-ed-corpo">
            <div className="ark-ed-ficha">
              {quadroDeImagem(
                "retrato",
                "Retrato do personagem",
                <SilhuetaNinjaSVG />,
                <span className="ark-portrait-seal">
                  <VilaIcone simbolo={fSimbolo} renegado={fRenegado} />
                </span>,
              )}
              <div className="ark-ed-id" aria-hidden="true">
                <strong><NarutoText>{fNome.trim() || "Sem nome"}</NarutoText></strong>
                <span className="ark-ed-cod">{fCodinome.trim() || "Sem codinome"}</span>
                <span className="ark-ed-st" style={{ "--st": ARKHAM_ST_COR[fStatus] } as CSSProperties}>{fStatus}</span>
              </div>
              {quadroDeImagem(
                "cena",
                "Imagem de cena",
                <span className="ark-ed-vazio">Imagem de cena</span>,
              )}
              <p className="sr" role="status">{preparandoImagem ? "Preparando imagem…" : ""}</p>
            </div>

            <div className="ark-ed-campos">
              <section>
                <h3><NarutoText>Identidade</NarutoText></h3>
                <div className="ark-ed-linha">
                  <label>
                    Nome
                    <input value={fNome} maxLength={50} required onChange={(e) => setFNome(e.target.value)} />
                  </label>
                  <label>
                    Codinome
                    <input value={fCodinome} maxLength={50} onChange={(e) => setFCodinome(e.target.value)} />
                  </label>
                </div>
                <div className="ark-ed-linha quatro">
                  <label>
                    Categoria
                    <select value={fCat} onChange={(e) => setFCat(e.target.value as CategoriaArkham)}>
                      <option value="aliado">Aliados</option>
                      <option value="renegado">Renegados</option>
                      <option value="lenda">Lendas</option>
                    </select>
                  </label>
                  <label>
                    Status
                    <select value={fStatus} onChange={(e) => setFStatus(e.target.value as StatusArkham)}>
                      <option value="Ativo">Ativo</option>
                      <option value="Procurado">Procurado</option>
                      <option value="Lendário">Lendário</option>
                      <option value="Desaparecido">Desaparecido</option>
                    </select>
                  </label>
                  <label>
                    Rank
                    <input value={fRank} maxLength={24} onChange={(e) => setFRank(e.target.value)} />
                  </label>
                  <label>
                    Ameaça
                    <input value={fAmeaca} maxLength={24} onChange={(e) => setFAmeaca(e.target.value)} />
                  </label>
                </div>
              </section>

              <section>
                <h3><NarutoText>Vila</NarutoText></h3>
                <div className="ark-ed-vilas" role="group" aria-label="Símbolo da vila">
                  {VILAS_INFO.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      aria-pressed={fSimbolo === v.id}
                      onClick={() => {
                        setFSimbolo(v.id);
                        setFVila(v.nome);
                      }}
                    >
                      <VilaIcone simbolo={v.id} renegado={fRenegado} />
                      <span>{v.nome}</span>
                    </button>
                  ))}
                </div>
                <label className="ark-ed-reneg">
                  <input type="checkbox" checked={fRenegado} onChange={(e) => setFRenegado(e.target.checked)} />
                  <span>Ninja renegado <small>O símbolo da vila aparece riscado</small></span>
                </label>
                <div className="ark-ed-linha">
                  <label>
                    Nome da vila
                    <input value={fVila} maxLength={40} onChange={(e) => setFVila(e.target.value)} />
                  </label>
                  <label>
                    Afiliação
                    <input value={fAfiliacao} maxLength={50} onChange={(e) => setFAfiliacao(e.target.value)} />
                  </label>
                </div>
              </section>

              <section>
                <h3><NarutoText>História</NarutoText></h3>
                <label>
                  <span className="ark-ed-rot">Breve descrição <small>{fResumo.length}/320</small></span>
                  <textarea rows={2} maxLength={320} value={fResumo} onChange={(e) => setFResumo(e.target.value)} />
                </label>
                <label>
                  <span className="ark-ed-rot">Biografia <small>{fBio.length}/1200</small></span>
                  <textarea rows={6} maxLength={1200} value={fBio} onChange={(e) => setFBio(e.target.value)} />
                </label>
                <label>
                  Habilidades (separe por vírgula)
                  <input
                    value={fHabs}
                    onChange={(e) => setFHabs(e.target.value)}
                    placeholder="Kenjutsu, Selos de Vento, Percepção sensorial"
                  />
                </label>
                {habilidadesDigitadas.length > 0 ? (
                  <ul className="ark-traits" aria-hidden="true">
                    {habilidadesDigitadas.map((h, i) => <li key={`${i}-${h}`} className="ark-trait">{h}</li>)}
                  </ul>
                ) : null}
              </section>
            </div>
          </div>

          <footer className="ark-ed-pe">
            {!sincronizado && (
              <p className="field-err" role="status">
                {carregando ? "Carregando os dossiês compartilhados…" : "O Arquivo Shinobi está indisponível no banco."}
              </p>
            )}
            {editando ? (
              <button
                type="button"
                className="ark-ed-link perigo"
                disabled={imagensTravadas || !sincronizado}
                onClick={() => void excluirEditando()}
              >
                <SwIcon name="i-trash" />
                Excluir
              </button>
            ) : null}
            <button type="button" className="btn sec sm" onClick={fecharEditor} disabled={imagensTravadas}>
              <NarutoText>Cancelar</NarutoText>
            </button>
            <button type="submit" disabled={imagensTravadas || !sincronizado} className="btn sm">
              <NarutoText>{ocupado ? "Salvando…" : "Salvar"}</NarutoText>
            </button>
          </footer>
        </form>
      </BottomSheet>
    </section>
  );
}
