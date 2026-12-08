import type { Raridade } from "@/types";

/**
 * ============================================================================
 * CONFIGURAÇÕES CENTRAIS DO ABISMO — A GARGANTA · SW3
 * Ajuste aqui o raio da lanterna, quantidade/velocidade dos tentáculos,
 * intensidade de glitches, tempos dos olhos e volumes de áudio.
 * ============================================================================
 */
export interface ConfigTentaculoPerfil {
  qtdMin: number;
  qtdMax: number;
  compMin: number;
  compMax: number;
  espMin: number;
  espMax: number;
  velocidade: number;
  crescimentoMs: number;
  recolherMs: number;
  atracaoCursor: number;
}

export const GARGANTA_ABISMO_CFG = {
  lanterna: {
    /** Raio base do feixe da lanterna no desktop (px). */
    raioBase: 148,
    /** Oscilação mínima/máxima do raio pelo ruído (px). */
    raioMin: 120,
    raioMax: 168,
    /** Raio proporcional à menor dimensão da viewport no mobile (min(vw, vh) * fator). */
    fatorRaioMobile: 0.35,
    /** Suavização do cursor no desktop (~0.25–0.35 para resposta fluida sem atraso). */
    lerp: 0.3,
    /** Suavização da luz acompanhando o dedo no mobile. */
    lerpToque: 0.34,
    /** Deslocamento vertical para cima durante toque (px) para o dedo não cobrir a luz. */
    deslocamentoToqueY: 52,
    /** Tempo parado após soltar o toque (ms) antes da luz respirar/flutuar devagar. */
    ociosoRespiracaoMs: 2500,
    /** Escuridão fora da luz (0.88–0.92 deixa ~8–12% visível). */
    escuridaoFora: 0.9,
    /** Opacidade residual no centro iluminado (~0.10 = 90% visível). */
    sombraCentro: 0.1,
    /** Força do flicker orgânico (0 = sem flicker, 0.25 = muito instável). */
    flickerForca: 0.14,
    /** Duração de uma falha rápida da lanterna (ms). */
    falhaMinMs: 80,
    falhaMaxMs: 200,
    /** Intervalo entre falhas da lanterna (ms). */
    falhaIntervaloMinMs: 4800,
    falhaIntervaloMaxMs: 11500,
  },

  tentaculos: {
    /** Margem do canvas ao redor do card para os tentáculos saírem sobre vizinhos (px). */
    margemCanvas: 132,
    /** Duração da mancha de tinta após o mouseleave (ms). */
    manchaDuracaoMs: 1000,
    /** Perfis por raridade/selo: ABISMO (epico), PROIBIDO (lendario), SOMBRA (raro/comum). */
    perfis: {
      epico: {
        qtdMin: 6,
        qtdMax: 7,
        compMin: 78,
        compMax: 126,
        espMin: 10.5,
        espMax: 15.5,
        velocidade: 1.48,
        crescimentoMs: 420,
        recolherMs: 360,
        atracaoCursor: 0.42,
      },
      lendario: {
        qtdMin: 5,
        qtdMax: 6,
        compMin: 58,
        compMax: 96,
        espMin: 8.5,
        espMax: 12,
        velocidade: 1.05,
        crescimentoMs: 500,
        recolherMs: 350,
        atracaoCursor: 0.3,
      },
      raro: {
        qtdMin: 4,
        qtdMax: 5,
        compMin: 42,
        compMax: 68,
        espMin: 6,
        espMax: 9,
        velocidade: 0.65,
        crescimentoMs: 580,
        recolherMs: 350,
        atracaoCursor: 0.18,
      },
      comum: {
        qtdMin: 4,
        qtdMax: 5,
        compMin: 38,
        compMax: 60,
        espMin: 5.5,
        espMax: 8,
        velocidade: 0.58,
        crescimentoMs: 600,
        recolherMs: 350,
        atracaoCursor: 0.15,
      },
    } satisfies Record<Raridade, ConfigTentaculoPerfil>,
  },

  olhos: {
    /** Tempo de mouse parado (ms) até TODOS os olhos se travarem no cursor ao mesmo tempo. */
    idleFocoMs: 3200,
  },

  glitch: {
    /** Multiplicador geral (0 = desligado, 1 = padrão, 1.5 = intenso). */
    intensidade: 1,
    /** Intervalo para um preço "mentir" brevemente (ms). */
    precoMentiraMinMs: 3600,
    precoMentiraMaxMs: 7800,
    precoMentiraDuracaoMs: 420,
    /** Velocidade do typewriter das frases do hero (ms/caractere). */
    velocidadeDigitarMs: 46,
    velocidadeApagarMs: 26,
  },

  audio: {
    /** Volume master conservador (0.0–1.0). */
    volumeMaster: 0.42,
    volumeDrone: 0.14,
    volumeTentaculo: 0.28,
    volumeEstalador: 0.38,
  },

  extras: {
    /** Tempo ocioso (ms) para a Presença que observa surgir atrás dos cards. */
    presencaIdleMs: 20000,
    /** Tempo de hold-to-confirm (ms) no pagamento ritual. */
    holdConfirmMs: 1500,
    /** Duração (ms) dos tentáculos fullscreen na compra. */
    compraTentaculosMs: 1050,
    /** Palavra secreta de teclado que desperta os olhos e revela o item secreto. */
    palavraSecreta: "abismo",
  },
} as const;

export type AbismoModoPreset = "calmo" | "padrao" | "pesadelo" | "custom";

export interface AbismoPrefs {
  modo: AbismoModoPreset;
  /** Escuridão fora da lanterna (0.45–0.96). */
  escuridao: number;
  /** Raio base da lanterna (90–260 px). */
  raioLanterna: number;
  /** Multiplicador da quantidade de tentáculos (0–1.6). */
  qtdTentaculos: number;
  /** Multiplicador da frequência de glitches (0–1.8). */
  freqGlitch: number;
  /** Volume geral de áudio (0–1). */
  volumeSom: number;
  /** Chave geral de sustos. */
  sustos: boolean;
  /** Susto individual: silhueta após 20s ocioso. */
  sustoSilhueta: boolean;
  /** Susto individual: tentáculos tela inteira ao comprar. */
  sustoCompraTentaculos: boolean;
  /** Susto individual: botão de sair que foge 1 vez no primeiro hover. */
  sustoBotaoFoge: boolean;
  /** Controle da staff: libera/desativa o item secreto ao digitar "abismo". */
  itemSecretoAtivo: boolean;
}

export const ABISMO_PRESETS: Record<Exclude<AbismoModoPreset, "custom">, AbismoPrefs> = {
  calmo: {
    modo: "calmo",
    escuridao: 0.72,
    raioLanterna: 196,
    qtdTentaculos: 0.65,
    freqGlitch: 0.4,
    volumeSom: 0.28,
    sustos: false,
    sustoSilhueta: false,
    sustoCompraTentaculos: false,
    sustoBotaoFoge: false,
    itemSecretoAtivo: true,
  },
  padrao: {
    modo: "padrao",
    escuridao: 0.9,
    raioLanterna: 148,
    qtdTentaculos: 1,
    freqGlitch: 1,
    volumeSom: 0.42,
    sustos: true,
    sustoSilhueta: true,
    sustoCompraTentaculos: true,
    sustoBotaoFoge: true,
    itemSecretoAtivo: true,
  },
  pesadelo: {
    modo: "pesadelo",
    escuridao: 0.95,
    raioLanterna: 122,
    qtdTentaculos: 1.5,
    freqGlitch: 1.65,
    volumeSom: 0.68,
    sustos: true,
    sustoSilhueta: true,
    sustoCompraTentaculos: true,
    sustoBotaoFoge: true,
    itemSecretoAtivo: true,
  },
};

const PREFS_STORAGE_PREFIX = "sw3-abismo-prefs:";
export const ROSTO_EASTER_KEY = "sw3-garganta-rosto-achado";
export const ABISMO_PREFS_EVENT = "sw3-abismo-prefs-change";

let cachePrefsAtuais: AbismoPrefs = { ...ABISMO_PRESETS.padrao };

export function obterPrefsAbismoAtuais(): AbismoPrefs {
  return cachePrefsAtuais;
}

export function carregarPrefsAbismo(userKey?: string | null): AbismoPrefs {
  const chave = `${PREFS_STORAGE_PREFIX}${(userKey || "visitante").toLowerCase()}`;
  if (typeof window === "undefined") return { ...ABISMO_PRESETS.padrao };
  try {
    const raw = window.localStorage.getItem(chave);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AbismoPrefs>;
      cachePrefsAtuais = { ...ABISMO_PRESETS.padrao, ...parsed };
      return cachePrefsAtuais;
    }
  } catch {
    // ignore storage errors
  }
  cachePrefsAtuais = { ...ABISMO_PRESETS.padrao };
  return cachePrefsAtuais;
}

export function salvarPrefsAbismo(userKey: string | null | undefined, prefs: AbismoPrefs): void {
  cachePrefsAtuais = { ...prefs };
  if (typeof window === "undefined") return;
  const chave = `${PREFS_STORAGE_PREFIX}${(userKey || "visitante").toLowerCase()}`;
  try {
    window.localStorage.setItem(chave, JSON.stringify(prefs));
  } catch {
    // ignore
  }
  window.dispatchEvent(new CustomEvent<AbismoPrefs>(ABISMO_PREFS_EVENT, { detail: prefs }));
}

/** Ruído suave 1D determinístico leve (sem bibliotecas externas). */
export function ruidoSuave1D(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const hash = (n: number) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return (s - Math.floor(s)) * 2 - 1;
  };
  return hash(i) * (1 - u) + hash(i + 1) * u;
}
