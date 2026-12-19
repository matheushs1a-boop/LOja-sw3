"use client";

import { comprimirImagem } from "@/lib/imagem-compressao";
import { Sons } from "@/lib/sons";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { CarteirinhaNinja } from "@/components/CarteirinhaNinja";
import { BarraNivel } from "@/components/BarraNivel";
import { BottomSheet } from "@/components/BottomSheet";
import { PerfilCargosDiscord } from "@/components/PerfilCargosDiscord";
import { InventarioLootbox } from "@/components/lootbox/InventarioLootbox";
import { CuponsCodigos } from "@/components/lootbox/CuponsCodigos";
import "@/app/cartao-player.css";
import "@/components/spin/spin-clas.css";
import "@/components/giro-animacao.css";
import "@/components/fanmade-escolha.css";

const ModalGiro = dynamic(() => import("@/components/ModalGiro").then((m) => m.ModalGiro), {
  ssr: false,
});
const ModalEscolhaFanmade = dynamic(
  () => import("@/components/ModalEscolhaFanmade").then((m) => m.ModalEscolhaFanmade),
  { ssr: false },
);
import { MoedaRyo, MoedaRyoBot } from "@/components/MoedaRyo";
import { HistoricoRyoBot } from "@/components/HistoricoRyoBot";
import {
  CLAS_OPCOES,
  ehTipoGiroRoleta,
  FANMADES_OPCOES,
  GIROS,
  ITEM_CLA_ESCOLHA,
  ITEM_FANMADE_ESCOLHA,
  tipoEscolhaDoItem,
  tipoGiroDoItem,
  type EscolhaSalva,
  type FanmadeSalva,
  type TipoEscolhaDireta,
  type TipoGiro,
  type TipoGiroRoleta,
} from "@/lib/giros";
import {
  meusClasEscolhidosAction,
  minhasFanmadesAction,
} from "@/app/perfil/giros-actions";
import { ITEM_TUBO_CELULAS, iconeEhImagem } from "@/lib/spin-clas";
import { carregarSpinClasAction, girarClaAction } from "@/app/spin/actions";
import type { FonteGiro } from "@/components/ModalGiro";
import { SwIcon } from "@/components/Icons";
import { ThumbItem } from "@/components/ThumbItem";
import { NarutoText } from "@/components/NarutoText";
import { formatarRyo, RARIDADE_LABEL } from "@/lib/format";
import { completarCadastroAction } from "@/app/perfil/cadastro-actions";
import { salvarAvatarAction } from "@/app/perfil/avatar-actions";
import { BUCKET_AVATARES } from "@/lib/avatar-perfil";
import type { CartaoPlayer } from "@/lib/discord/roles/cartao";

const CHAVE_KEKKEI_DESPERTADA = "sw3:kekkei-despertada";

type AbaPerfil = "inv" | "hist" | "cupons";

export default function PerfilPage() {
  const {
    usuarioAtual,
    saldo,
    saldoStoken,
    inventario,
    itens,
    extrato,
    extratoCarregado,
    autenticado,
    isAdminPainel,
    mostrarToast,
  } = useApp();
  const imagensPorId = useMemo(
    () => new Map(itens.map((item) => [item.id, item.imagemUrl])),
    [itens],
  );
  const searchParams = useSearchParams();
  // "/perfil?aba=cupons" abre direto em Cupons e Códigos (link do aviso da Loja).
  const [aba, setAba] = useState<AbaPerfil>(() => (searchParams.get("aba") === "cupons" ? "cupons" : "inv"));
  const [limiteInv, setLimiteInv] = useState(24);
  const [limiteExtrato, setLimiteExtrato] = useState(20);
  const [cartao, setCartao] = useState<CartaoPlayer | null>(null);
  const [sincronizandoDiscord, setSincronizandoDiscord] = useState(false);
  const router = useRouter();
  const [giro, setGiro] = useState<TipoGiroRoleta | null>(null);
  const [escolhaAberta, setEscolhaAberta] = useState<TipoEscolhaDireta | null>(() => {
    const escolher = searchParams.get("escolher");
    const tipo = searchParams.get("girar");
    if (escolher === "fanmade" || tipo === "fanmade") return "fanmade";
    if (escolher === "cla" || tipo === "cla") return "cla";
    return null;
  });
  const [fanmadesSalvas, setFanmadesSalvas] = useState<FanmadeSalva[]>([]);
  const [clasSalvos, setClasSalvos] = useState<EscolhaSalva[]>([]);
  // Spin de Clãs: mesma roleta dos outros giros, com clãs e sorteio do banco (0045).
  const [spinCla, setSpinCla] = useState<{ fonte: FonteGiro; quantidade: number } | null>(null);
  const [abrindoSpinCla, setAbrindoSpinCla] = useState(false);
  const [extrasSpinCla, setExtrasSpinCla] = useState(0);

  useEffect(() => {
    if (!autenticado) return;
    let vivo = true;
    carregarSpinClasAction()
      .then((r) => {
        if (vivo && r.ok) setExtrasSpinCla(r.estado.extras);
      })
      .catch(() => {});
    minhasFanmadesAction()
      .then((r) => {
        if (vivo && r.ok) setFanmadesSalvas(r.fanmades);
      })
      .catch(() => {});
    meusClasEscolhidosAction()
      .then((r) => {
        if (vivo && r.ok) setClasSalvos(r.clas);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [autenticado]);

  const abrirSpinCla = async () => {
    if (abrindoSpinCla) return;
    setAbrindoSpinCla(true);
    try {
      const r = await carregarSpinClasAction();
      if (!r.ok) {
        mostrarToast(r.mensagem, { erro: true });
        return;
      }
      setExtrasSpinCla(r.estado.extras);
      setSpinCla({
        quantidade: r.estado.extras + r.estado.tubos,
        fonte: {
          id: "spin-clas",
          titulo: "Spin de Clãs",
          kicker: "一族 · Tubo de Células",
          opcoes: r.clas.map((c) => ({
            id: String(c.id),
            nome: c.nome,
            peso: c.peso,
            imagem: iconeEhImagem(c.icone) ? c.icone : "",
            cor: c.cor,
            emblema: iconeEhImagem(c.icone) ? undefined : c.icone,
          })),
          rotuloQuantidade: (n) => `${n} ${n === 1 ? "spin disponível" : "spins disponíveis"}`,
          girar: async (chave) => {
            const g = await girarClaAction(chave);
            return g.ok ? { codigo: String(g.cla.id) } : { erro: g.mensagem };
          },
        },
      });
    } catch {
      mostrarToast("Não foi possível abrir o Spin de Clãs. Tente de novo.", { erro: true });
    } finally {
      setAbrindoSpinCla(false);
    }
  };
  const abrirSpinClaRef = useRef(abrirSpinCla);
  useEffect(() => {
    abrirSpinClaRef.current = abrirSpinCla;
  });

  useEffect(() => {
    const escolher = searchParams.get("escolher");
    const tipo = searchParams.get("girar");
    if (escolher === "fanmade" || tipo === "fanmade") {
      const raf = requestAnimationFrame(() => setEscolhaAberta("fanmade"));
      router.replace("/perfil", { scroll: false });
      router.refresh();
      return () => cancelAnimationFrame(raf);
    }
    if (escolher === "cla" || tipo === "cla") {
      const raf = requestAnimationFrame(() => setEscolhaAberta("cla"));
      router.replace("/perfil", { scroll: false });
      router.refresh();
      return () => cancelAnimationFrame(raf);
    }
    if (tipo === "clas") {
      router.replace("/perfil", { scroll: false });
      // Vindo da compra do Tubo: abre a roleta depois que o inventário recarregar.
      router.refresh();
      void abrirSpinClaRef.current();
      return;
    }
    if (tipo && Object.hasOwn(GIROS, tipo) && ehTipoGiroRoleta(tipo as TipoGiro)) {
      const raf = requestAnimationFrame(() => setGiro(tipo as TipoGiroRoleta));
      router.replace("/perfil", { scroll: false });
      // Vindo direto da compra: relê o inventário para o giro já contar o item comprado.
      router.refresh();
      return () => cancelAnimationFrame(raf);
    }
  }, [router, searchParams]);

  const sincronizarDiscord = useCallback(async () => {
    setSincronizandoDiscord(true);
    try {
      const res = await fetch("/api/me/roles/sync", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const body = (await res.json()) as {
        message?: string;
        erro?: string;
        cartao?: CartaoPlayer;
      };
      if (body.cartao) setCartao(body.cartao);
      mostrarToast(
        body.message ?? body.erro ?? (res.ok ? "Cartão sincronizado com o Discord." : "Falha na sincronização."),
        { erro: !res.ok },
      );
    } catch {
      mostrarToast("Não foi possível falar com o servidor para sincronizar.", { erro: true });
    } finally {
      setSincronizandoDiscord(false);
    }
  }, [mostrarToast]);
  const [kekkeiDespertada, setKekkeiDespertada] = useState<{
    nome: string;
    raridade: "comum" | "raro" | "epico" | "lendario";
    imagem?: string;
  } | null>(null);
  // O modal de giro recarrega a página ao fechar; o resultado da Kekkei sobrevive pela sessão.
  useEffect(() => {
    try {
      const salvo = window.sessionStorage.getItem(CHAVE_KEKKEI_DESPERTADA);
      if (!salvo) return;
      window.sessionStorage.removeItem(CHAVE_KEKKEI_DESPERTADA);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- leitura única do sessionStorage após recarregar
      setKekkeiDespertada(JSON.parse(salvo));
    } catch {
      // ignore
    }
  }, []);
  const [nomeCadastro, setNomeCadastro] = useState(usuarioAtual?.nome ?? "");
  const [erroCadastro, setErroCadastro] = useState<string | null>(null);
  const [salvandoCadastro, setSalvandoCadastro] = useState(false);
  const [salvandoAvatar, setSalvandoAvatar] = useState(false);
  const [editorAvatarAberto, setEditorAvatarAberto] = useState(false);


  if (!autenticado || !usuarioAtual) {
    return (
      <section>
        <div className="ph">
          <h1>
            <NarutoText>Cadastre seu ninja</NarutoText>
          </h1>
          <p>
            Seja o primeiro ninja a se registrar! O cadastro é feito com a sua conta do Discord:
            ela liga você ao saldo, ao inventário e à ficha do Shinobi World 3.
          </p>
        </div>
        <a href="/auth/discord?next=/perfil" className="btn">
          <NarutoText>Criar cadastro com Discord</NarutoText>
        </a>
        <p className="note-s" style={{ marginTop: 10 }}>
          Já tem cadastro? O mesmo botão faz o login.
        </p>
      </section>
    );
  }

  const confirmarCadastro = async (e: FormEvent) => {
    e.preventDefault();
    const nome = nomeCadastro.trim();
    if (nome.length < 2 || nome.length > 40) {
      setErroCadastro("O nome do ninja precisa ter de 2 a 40 caracteres.");
      return;
    }
    setSalvandoCadastro(true);
    setErroCadastro(null);
    try {
      const r = await completarCadastroAction({ nome });
      if (!r.ok) {
        setErroCadastro(r.mensagem);
        return;
      }
      router.refresh();
    } catch {
      setErroCadastro("Não foi possível salvar agora. Tente de novo em instantes.");
    } finally {
      setSalvandoCadastro(false);
    }
  };

  const perfil = usuarioAtual;
  const avatarPersonalizado = perfil.avatarUrl?.includes(`/object/public/${BUCKET_AVATARES}/`) || Boolean(cartao?.fotoRg && cartao.fotoRg !== perfil.avatarUrl);
  const salvarAvatar = async (form: FormData) => {
    setSalvandoAvatar(true);
    try {
      const foto = form.get("foto");
      if (foto instanceof File && foto.size > 0) form.set("foto", await comprimirImagem(foto, 768));
      const resultado = await salvarAvatarAction(form);
      if (!resultado.ok) {
        mostrarToast(resultado.mensagem, { erro: true });
        return;
      }
      setEditorAvatarAberto(false);
      // O RG mostra a foto do bot (fotoRg) antes da do perfil: troca ela na hora,
      // senão o RG continua com a foto antiga até recarregar a página inteira.
      const { fotoRg, avisoRg } = resultado.data;
      setCartao((atual) => (atual ? { ...atual, fotoRg } : atual));
      router.refresh();
      Sons.tocar("ui_sucesso");
      if (avisoRg) mostrarToast(avisoRg, { erro: true });
      else mostrarToast(form.get("acao") === "restaurar" ? "Foto do Discord restaurada." : "Foto de perfil atualizada.");
    } catch {
      mostrarToast("Não foi possível atualizar sua foto. Tente novamente.", { erro: true });
    } finally {
      setSalvandoAvatar(false);
    }
  };
  const compras = extrato.filter((h) => h.valor < 0);
  const totalGasto = compras.reduce(
    (acc, h) => acc + (h.moeda === "token" ? 0 : Math.abs(h.valor)),
    0,
  );
  const totalItens =
    inventario.reduce((acc, item) => acc + item.quantidade, 0) +
    fanmadesSalvas.length +
    clasSalvos.length;

  return (
    <section id="p-perfil">
      <div className="ph">
        <h1>
          <NarutoText>Meu ninja</NarutoText>
        </h1>
        <p>
          Sua ficha oficial no RP e seu painel privado de saldo, inventário e
          extrato.
        </p>
      </div>

      {perfil.id.startsWith("discord:") ? (
        <div className="empty" role="status" style={{ marginBottom: 18 }}>
          <b>
            <NarutoText>Conta Discord conectada · perfil do banco não carregou</NarutoText>
          </b>
          Seu login no Discord funcionou, mas o site não conseguiu ligar sua conta ao banco, então
          saldo de S Ryō, S Token e cargos não aparecem. Saia e entre de novo com o Discord. Se
          continuar, avise a staff (o motivo fica registrado nos logs do servidor).
        </div>
      ) : null}

      {perfil.cadastroCompleto === false ? (
        <div
          className="panel cad-ninja"
          role="region"
          aria-labelledby="h-cadastro"
          style={{ marginBottom: 18 }}
        >
          <h2 id="h-cadastro">
            <NarutoText>Complete seu cadastro</NarutoText>
          </h2>
          <p className="note-s">
            Bem-vindo ao Shinobi World 3! Escolha o nome do seu ninja. Vila, clã, rank e elementos
            são definidos pela staff no RP.
          </p>
          <form onSubmit={confirmarCadastro} noValidate>
            <label htmlFor="cad-nome">
              Nome do ninja
              <input
                id="cad-nome"
                maxLength={40}
                autoComplete="off"
                value={nomeCadastro}
                aria-invalid={erroCadastro ? "true" : undefined}
                aria-describedby={erroCadastro ? "erro-cad-nome" : undefined}
                onChange={(e) => {
                  setNomeCadastro(e.target.value);
                  if (erroCadastro) setErroCadastro(null);
                }}
              />
            </label>
            {erroCadastro ? (
              <span id="erro-cad-nome" className="field-err" role="alert">
                {erroCadastro}
              </span>
            ) : null}
            <button type="submit" className="btn" disabled={salvandoCadastro}>
              <NarutoText>{salvandoCadastro ? "Salvando..." : "Confirmar cadastro"}</NarutoText>
            </button>
          </form>
        </div>
      ) : null}

      <div className="perfil-stack">
        <CarteirinhaNinja
          jogador={perfil}
          podeEditar={isAdminPainel}
          cartao={cartao?.jogadorId === perfil.id ? cartao : undefined}
          onSincronizar={() => void sincronizarDiscord()}
          onEditarAvatar={perfil.id.startsWith("discord:") ? undefined : () => setEditorAvatarAberto(true)}
          sincronizando={sincronizandoDiscord}
          onCartaoAtualizado={setCartao}
        />

        <BottomSheet aberto={editorAvatarAberto} tituloId="h-foto-perfil" onFechar={() => {
          if (!salvandoAvatar) setEditorAvatarAberto(false);
        }}>
          <div className="cad-ninja">
            <h2 id="h-foto-perfil"><NarutoText>Alterar foto de perfil</NarutoText></h2>
            <form onSubmit={(event) => {
              event.preventDefault();
              void salvarAvatar(new FormData(event.currentTarget));
            }}>
              <label htmlFor="foto-perfil">Escolha uma imagem PNG, JPG ou WebP de até 2 MB. Ela também vira a foto do seu RG no bot.</label>
              <input id="foto-perfil" name="foto" type="file" accept="image/png,image/jpeg,image/webp" data-focus="" required disabled={salvandoAvatar} />
              <button type="submit" className="btn" disabled={salvandoAvatar}>
                <NarutoText>{salvandoAvatar ? "Salvando..." : "Salvar foto"}</NarutoText>
              </button>
              {avatarPersonalizado ? (
                <button type="button" className="btn sec" disabled={salvandoAvatar} onClick={() => {
                  const form = new FormData();
                  form.set("acao", "restaurar");
                  void salvarAvatar(form);
                }}>
                  <NarutoText>Usar foto do Discord</NarutoText>
                </button>
              ) : null}
              <button type="button" className="btn sec" disabled={salvandoAvatar} onClick={() => setEditorAvatarAberto(false)}>
                <NarutoText>Cancelar</NarutoText>
              </button>
            </form>
          </div>
        </BottomSheet>

        <PerfilCargosDiscord
          key={perfil.id}
          onCartaoChange={setCartao}
        />

        <div>
          <div className="sec-h">
            <h2>
              <NarutoText>Carteira e inventário</NarutoText>
            </h2>
            <span className="brush" aria-hidden="true" />
          </div>

          <div className="priv-grid">
            <div className="panel">
              <h2>
                <NarutoText>Resumo privado</NarutoText>
              </h2>
              <p className="note-s" style={{ marginBottom: 14 }}>
                Visível apenas para você. Saldo, compras e extrato não aparecem
                na ficha pública.
              </p>

              <div className="stats" id="perfilStats">
                <div className="stat-card gold full">
                  <b>
                    <MoedaRyo /> {formatarRyo(saldo)}
                  </b>
                  <small>S Ryō disponíveis</small>
                </div>
                <div className="stat-card token full">
                  <b>
                    <MoedaRyo token /> {formatarRyo(saldoStoken)}
                  </b>
                  <small>S Token disponíveis</small>
                </div>
                {typeof usuarioAtual?.ryoBot === "number" ? (
                  <div className="stat-card ryo-bot full">
                    <b>
                      <MoedaRyoBot /> {formatarRyo(usuarioAtual.ryoBot)}
                    </b>
                    <small>Ryō disponíveis (moeda do bot)</small>
                  </div>
                ) : null}
                {typeof perfil.xp === "number" ? (
                  <div className="stat-card full">
                    <BarraNivel xp={perfil.xp} semTeto={perfil.semTetoNivel} />
                  </div>
                ) : null}
                <div className="stat-card">
                  <b>{formatarRyo(totalItens)}</b>
                  <small>Itens</small>
                </div>
                <div className="stat-card">
                  <b>{formatarRyo(compras.length)}</b>
                  <small>Compras</small>
                </div>
                <div className="stat-card full">
                  <b>
                    <MoedaRyo /> {formatarRyo(totalGasto)}
                  </b>
                  <small>S Ryō gastos</small>
                </div>
              </div>

              <form
                action="/auth/logout"
                method="post"
                style={{ marginTop: 14 }}
              >
                <button type="submit" className="btn sec sm full">
                  <NarutoText>Sair da conta</NarutoText>
                </button>
              </form>
            </div>

            <div className="panel">
              <div className="tabs" role="tablist" aria-label="Abas do perfil">
                <button
                  type="button"
                  role="tab"
                  aria-selected={aba === "inv"}
                  onClick={() => setAba("inv")}
                >
                  <NarutoText>Inventário</NarutoText>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={aba === "hist"}
                  onClick={() => setAba("hist")}
                >
                  <NarutoText>Extrato</NarutoText>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={aba === "cupons"}
                  onClick={() => setAba("cupons")}
                >
                  <NarutoText>Cupons e Códigos</NarutoText>
                </button>
              </div>

              {aba === "cupons" ? <CuponsCodigos onLootbox={() => setAba("inv")} /> : null}

              {aba === "inv" ? (
                <>
                  {isAdminPainel ? (
                    <div style={{ marginBottom: 12 }}>
                      <Link href={`/admin/jogadores?j=${encodeURIComponent(perfil.id)}&aba=inventario`} className="btn sec sm">
                        <NarutoText>Gerenciar inventário</NarutoText>
                      </Link>
                    </div>
                  ) : null}
                  {extrasSpinCla > 0 && !inventario.some((i) => i.lethItemId === ITEM_TUBO_CELULAS) ? (
                    <div className="inv">
                      <div className="inv-item inv-giro inv-item-giro" style={{ "--rc": "var(--raro)" } as CSSProperties}>
                        <span aria-hidden="true">一族</span>
                        <span>
                          Spin de Clãs
                          <small>
                            {extrasSpinCla} {extrasSpinCla === 1 ? "spin extra da staff" : "spins extras da staff"}
                          </small>
                        </span>
                        <button type="button" className="btn sm" disabled={abrindoSpinCla} onClick={() => void abrirSpinCla()}>
                          <NarutoText>Girar</NarutoText>
                        </button>
                      </div>
                    </div>
                  ) : null}
                  <InventarioLootbox />
                  {kekkeiDespertada ? (
                    <div
                      className="kg-atual"
                      style={
                        {
                          "--rc": `var(--${kekkeiDespertada.raridade})`,
                        } as CSSProperties
                      }
                    >
                      {kekkeiDespertada.imagem ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={kekkeiDespertada.imagem}
                          alt={kekkeiDespertada.nome}
                          width={64}
                          height={64}
                        />
                      ) : null}
                      <span>
                        <small>Kekkei Genkai despertada</small>
                        <b>
                          <NarutoText>{kekkeiDespertada.nome}</NarutoText>
                        </b>
                        <span className="kg-rar">
                          {RARIDADE_LABEL[kekkeiDespertada.raridade]}
                        </span>
                      </span>
                    </div>
                  ) : null}
                  {fanmadesSalvas.length > 0 ? (
                    <section className="inv-fanmades" aria-label="Kekkei Fanmade salvas no inventário">
                      <div className="inv-fanmades-topo">
                        <h3>
                          <NarutoText>Kekkei Fanmade</NarutoText>
                          <span className="inv-fanmades-cont">
                            {fanmadesSalvas.length}/{FANMADES_OPCOES.length}
                          </span>
                        </h3>
                      </div>
                      <div className="inv">
                        {fanmadesSalvas.map((fm) => (
                          <div className="inv-item inv-item-fanmade" key={`fm-${fm.codigo}`}>
                            <ThumbItem
                              src={fm.imagem || null}
                              size={44}
                              className="inv-item-imagem"
                              fallback={<SwIcon name="spiral" />}
                            />
                            <span>
                              {fm.nome}
                              <small>Kekkei Fanmade · Salva no inventário</small>
                            </span>
                            <span className="inv-fanmade-tag">Salva</span>
                          </div>
                        ))}
                      </div>
                    </section>
                  ) : null}
                  {clasSalvos.length > 0 ? (
                    <section className="inv-fanmades" aria-label="Clãs escolhidos no inventário">
                      <div className="inv-fanmades-topo">
                        <h3>
                          <NarutoText>Clãs no inventário</NarutoText>
                          <span className="inv-fanmades-cont">
                            {clasSalvos.length}/{CLAS_OPCOES.length}
                          </span>
                        </h3>
                      </div>
                      <div className="inv">
                        {clasSalvos.map((cla) => (
                          <div className="inv-item inv-item-cla" key={`cla-${cla.codigo}`}>
                            <ThumbItem
                              src={cla.imagem || null}
                              size={44}
                              className="inv-item-imagem"
                              fallback={<SwIcon name="spiral" />}
                            />
                            <span>
                              {cla.nome}
                              <small>Clã · Salvo no inventário</small>
                            </span>
                            <span className="inv-fanmade-tag">Salvo</span>
                          </div>
                        ))}
                      </div>
                    </section>
                  ) : null}
                  {inventario.length > 0 ? (
                    <>
                      <div className="inv">
                        {inventario.slice(0, limiteInv).map((item) => {
                          const tipo = tipoGiroDoItem(item.lethItemId);
                          const tipoEscolha = tipoEscolhaDoItem(item.lethItemId);
                          const tipoRoleta = ehTipoGiroRoleta(tipo) ? tipo : undefined;
                          const tuboCelulas = item.lethItemId === ITEM_TUBO_CELULAS;
                          return (
                            <div
                              className={tipo || tuboCelulas ? "inv-item inv-giro inv-item-giro" : "inv-item"}
                              key={item.id}
                              style={
                                {
                                  "--rc": `var(--${item.raridade})`,
                                } as CSSProperties
                              }
                            >
                              <ThumbItem
                                src={item.itemId === undefined ? null : imagensPorId.get(item.itemId)}
                                size={44}
                                className="inv-item-imagem"
                                fallback={<SwIcon name={item.icone} />}
                              />
                              <span>
                                {item.nome}
                                <small>
                                  {item.quantidade}{" "}
                                  {item.quantidade > 1 ? "unidades" : "unidade"}
                                  {tipo
                                    ? item.quantidade > 1
                                      ? " guardadas"
                                      : " guardada"
                                    : ""}
                                </small>
                              </span>
                              {tuboCelulas ? (
                                <button
                                  type="button"
                                  className="btn sm"
                                  disabled={abrindoSpinCla}
                                  onClick={() => void abrirSpinCla()}
                                >
                                  <NarutoText>Girar</NarutoText>
                                </button>
                              ) : null}
                              {tipoEscolha ? (
                                <button
                                  type="button"
                                  className="btn sm"
                                  onClick={() => setEscolhaAberta(tipoEscolha)}
                                >
                                  <NarutoText>Escolher</NarutoText>
                                </button>
                              ) : tipoRoleta ? (
                                <button
                                  type="button"
                                  className="btn sm"
                                  onClick={() => setGiro(tipoRoleta)}
                                >
                                  <NarutoText>Girar</NarutoText>
                                </button>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                      {inventario.length > limiteInv ? (
                        <div style={{ display: "flex", justifyContent: "center", marginTop: 12 }}>
                          <button
                            type="button"
                            className="btn sec sm"
                            onClick={() => setLimiteInv((n) => n + 24)}
                          >
                            <NarutoText>Mostrar mais itens</NarutoText>
                          </button>
                        </div>
                      ) : null}
                    </>
                  ) : fanmadesSalvas.length === 0 && clasSalvos.length === 0 ? (
                    <div className="empty">
                      <b>
                        <NarutoText>Inventário vazio</NarutoText>
                      </b>
                      <Link
                        href="/loja"
                        className="btn sm"
                        style={{ marginTop: 10 }}
                      >
                        <NarutoText>Ir para a loja</NarutoText>
                      </Link>
                    </div>
                  ) : null}
                </>
              ) : aba === "cupons" ? null : extrato.length > 0 ? (
                <>
                  <div className="rows">
                    {extrato.slice(0, limiteExtrato).map((row) => (
                      <div className="row" key={row.id}>
                        <span className="t">
                          <b>{row.descricao}</b>
                          <small>{row.data}</small>
                        </span>
                        <span
                          className={`v ${row.valor > 0 ? "plus" : "minus"}`}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          {row.valor > 0 ? "+" : "−"}
                          <MoedaRyo token={row.moeda === "token"} />
                          {formatarRyo(Math.abs(row.valor))}
                        </span>
                      </div>
                    ))}
                  </div>
                  {extrato.length > limiteExtrato ? (
                    <div style={{ display: "flex", justifyContent: "center", marginTop: 12 }}>
                      <button
                        type="button"
                        className="btn sec sm"
                        onClick={() => setLimiteExtrato((n) => n + 20)}
                      >
                        <NarutoText>Carregar mais movimentações</NarutoText>
                      </button>
                    </div>
                  ) : null}
                </>
              ) : !extratoCarregado ? (
                <div className="empty" aria-busy="true">Carregando movimentações…</div>
              ) : (
                <div className="empty">
                  <b>
                    <NarutoText>Sem movimentações ainda</NarutoText>
                  </b>
                  Suas compras e recompensas de S Ryō aparecerão aqui.
                </div>
              )}
              {aba === "hist" ? <HistoricoRyoBot /> : null}
            </div>
          </div>
        </div>
      </div>

      {escolhaAberta ? (
        <ModalEscolhaFanmade
          key={escolhaAberta}
          tipo={escolhaAberta}
          quantidade={
            inventario.find(
              (item) =>
                item.lethItemId ===
                (escolhaAberta === "fanmade" ? ITEM_FANMADE_ESCOLHA : ITEM_CLA_ESCOLHA),
            )?.quantidade ?? 0
          }
          salvas={escolhaAberta === "fanmade" ? fanmadesSalvas : clasSalvos}
          onFechar={() => setEscolhaAberta(null)}
          onEscolhida={(nova) => {
            if (escolhaAberta === "fanmade") {
              setFanmadesSalvas((anterior) =>
                anterior.some((item) => item.codigo === nova.codigo)
                  ? anterior
                  : [nova, ...anterior],
              );
            } else {
              setClasSalvos((anterior) =>
                anterior.some((item) => item.codigo === nova.codigo)
                  ? anterior
                  : [nova, ...anterior],
              );
            }
          }}
        />
      ) : null}
      {spinCla ? (
        <ModalGiro
          key="spin-clas"
          fonte={spinCla.fonte}
          quantidade={spinCla.quantidade}
          onFechar={() => setSpinCla(null)}
        />
      ) : null}
      {giro ? (
        <ModalGiro
          key={giro}
          tipo={giro}
          quantidade={
            inventario.find((item) => item.lethItemId === GIROS[giro].item)
              ?.quantidade ?? 0
          }
          onFechar={() => setGiro(null)}
          onResultado={(opcao) => {
            if (giro === "kekkei") {
              const despertada = {
                nome: opcao.nome,
                raridade: opcao.raridade ?? "raro",
                imagem: opcao.imagem,
              };
              setKekkeiDespertada(despertada);
              try {
                window.sessionStorage.setItem(CHAVE_KEKKEI_DESPERTADA, JSON.stringify(despertada));
              } catch {
                // ignore
              }
            }
          }}
        />
      ) : null}
    </section>
  );
}
