/**
 * Motor procedural da fenda viva da Garganta.
 *
 * Estética (100% procedural em canvas 2D, sem imagem externa):
 *  - Rasgo pálido granulado (papel velho / estática) abrindo na escuridão em silhueta
 *    irregular de blocos ("cidade" / gráfico de áudio) com alturas assimétricas acima e abaixo.
 *  - Massa densa de rabiscos de tinta preta preenchendo os blocos dentro e nas bordas do rasgo,
 *    com bordas peludas e emaranhadas como fios/cabelo de tinta.
 *  - Linhas verticais finas e longas atravessando para cima e para baixo, eixo horizontal fino
 *    cortando no meio, e curvas/elipses finas quase invisíveis em volta.
 *
 * Desempenho (dois canvases):
 *  - `tinta` acumula os traços de forma incremental: cada frame só desenha os traços novos.
 *  - `viva` (por baixo da tinta) é leve e redesenhado por frame para o vazio pálido respirando,
 *    o eixo tremendo e os fios finos escapando para o fundo escuro.
 *
 * Tudo é determinístico a partir de (semente, tempo): ao voltar na mesma sessão, o motor
 * "avança rápido" até o tempo salvo e reconstrói a mesma fenda.
 */

export const T_MAXIMO = 150; // segundos (~2,5 min): depois disso a fenda só respira.
const PASSO = 1 / 30; // simulação determinística em passos fixos.

type Rng = () => number;

function mulberry32(semente: number): Rng {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const suave = (a: number, b: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};

/** Quanto de cada efeito já existe no tempo t (0..1). Crescimento contínuo, sem pulos. */
export function progresso(t: number) {
  const racha = suave(10, 30, t);
  const massa = suave(12, 60, t) * 0.38 + suave(30, 120, t) * 0.62;
  const abertura = suave(30, 60, t) * 0.4 + suave(60, T_MAXIMO, t) * 0.6;
  const fundo = suave(30, 65, t);
  const denso = suave(60, 120, t);
  const respira = suave(115, T_MAXIMO, t);
  const estagio = t < 10 ? 1 : t < 30 ? 2 : t < 60 ? 3 : t < 120 ? 4 : 5;
  return { racha, massa, abertura, fundo, denso, respira, estagio };
}

interface Bloco {
  x0: number;
  x1: number;
  hCima: number; // altura máxima acima do eixo
  hBaixo: number; // profundidade máxima abaixo do eixo
  /** 0..1: momento em que este bloco começa a erguer-se, para crescer organicamente */
  atraso: number;
}

interface Crescente {
  x: number;
  y: number;
  dir: number;
  restante: number;
  largura: number;
  cor: string;
  ramifica: number;
  jitter: number;
}

interface Fio {
  bloco: number;
  x: number;
  lado: -1 | 1;
  base: number;
  fase: number;
  freq: number;
  limiar: number;
  largura: number;
  claro: boolean;
}

export interface OpcoesMotor {
  largura: number; // px CSS
  altura: number; // px CSS do canvas inteiro
  eixoY: number; // px CSS
  faixa: number; // altura da faixa da fenda (limite da abertura)
  dpr: number;
  semente: number;
  /** "portal" = fenda clicável flutuante (FendaGarganta), ajustada para dimensões compactas e temas claros/escuros. */
  modo?: "banner" | "portal";
}

export class MotorFenda {
  private o: OpcoesMotor;
  private tinta: CanvasRenderingContext2D;
  private viva: CanvasRenderingContext2D;
  private rng: Rng;
  private blocos: Bloco[] = [];
  private amostraX!: Float32Array;
  private rasgoCima!: Float32Array;
  private rasgoBaixo!: Float32Array;
  private ruido!: Float32Array;
  private fios: Fio[] = [];
  private crescendo: Crescente[] = [];
  private grao: CanvasPattern | null = null;
  private simT = 0;
  private nRabiscos = 0;
  private nPelos = 0;
  private nVerticais = 0;
  private nRachas = 0;
  private nCurvas = 0;
  private escala: number;
  private limites: { rabiscos: number; pelos: number; verticais: number; rachas: number; curvas: number; fios: number };
  private qualidadeBaixa = false;
  private frame = 0;

  constructor(tinta: HTMLCanvasElement, viva: HTMLCanvasElement, o: OpcoesMotor) {
    this.o = o;
    const ct = tinta.getContext("2d");
    const cv = viva.getContext("2d");
    if (!ct || !cv) throw new Error("canvas 2d indisponível");
    this.tinta = ct;
    this.viva = cv;
    for (const [c, ctx] of [
      [tinta, ct],
      [viva, cv],
    ] as const) {
      c.width = Math.round(o.largura * o.dpr);
      c.height = Math.round(o.altura * o.dpr);
      ctx.setTransform(o.dpr, 0, 0, o.dpr, 0, 0);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
    }
    const portal = o.modo === "portal";
    this.rng = mulberry32(o.semente);
    // Celular e portal compacto: menos traços, proporcional à largura.
    this.escala = Math.min(1, Math.max(portal ? 0.28 : 0.36, o.largura / 1200));
    this.limites = {
      rabiscos: Math.round((portal ? 3800 : 4200) * this.escala),
      pelos: Math.round((portal ? 1200 : 1350) * this.escala),
      verticais: Math.max(portal ? 20 : 18, Math.round(54 * this.escala)),
      rachas: Math.max(6, Math.round(24 * this.escala)),
      curvas: Math.max(portal ? 8 : 7, Math.round(16 * this.escala)),
      fios: Math.max(portal ? 38 : 44, Math.round(160 * this.escala)),
    };
    this.montarForma();
    this.montarGrao();
  }

  /** Reduz o trabalho por frame quando o FPS cai. */
  reduzirQualidade() {
    if (this.qualidadeBaixa) return;
    this.qualidadeBaixa = true;
    this.limites.rabiscos = Math.round(this.limites.rabiscos * 0.6);
    this.limites.pelos = Math.round(this.limites.pelos * 0.6);
    this.limites.fios = Math.round(this.limites.fios * 0.5);
  }

  private montarForma() {
    const { largura, faixa, modo } = this.o;
    const portal = modo === "portal";
    const margem = largura * (portal ? 0.12 : largura < 560 ? 0.08 : 0.14);
    const x0 = margem;
    const x1 = largura - margem;
    // Blocos distintos tipo "cidade" / gráfico de áudio (7 a 13 colunas encorpadas).
    const nb = portal ? 8 : Math.round(Math.min(13, Math.max(7, (x1 - x0) / 68)));
    const larguraMedia = (x1 - x0) / nb;

    // Larguras levemente irregulares entre blocos para parecer orgânico.
    const pesos = Array.from({ length: nb }, () => 0.72 + this.rng() * 0.56);
    const somaPesos = pesos.reduce((a, b) => a + b, 0);

    // Garante pelo menos 2 torres altas (como os picos assimétricos da referência).
    const torre1 = Math.max(1, Math.min(nb - 2, Math.floor(nb * 0.35 + this.rng() * 2)));
    const torre2 = Math.max(1, Math.min(nb - 2, Math.floor(nb * 0.68 + (this.rng() - 0.5) * 2)));
    const pocoBaixo = Math.max(1, Math.min(nb - 2, Math.floor(nb * 0.74 + (this.rng() - 0.5) * 2)));

    let cursorX = x0;
    const maxCima = faixa * 0.44;
    const maxBaixo = faixa * 0.38;

    for (let i = 0; i < nb; i++) {
      const w = ((x1 - x0) * pesos[i]) / somaPesos;
      const xn = (i + 0.5) / nb;
      const env = Math.pow(Math.sin(Math.PI * xn), 0.42);
      const ehBorda = i === 0 || i === nb - 1;

      let fCima = ehBorda ? 0.14 + this.rng() * 0.18 : 0.22 + this.rng() * 0.48;
      let fBaixo = ehBorda ? 0.1 + this.rng() * 0.14 : 0.14 + this.rng() * 0.44;

      if (i === torre1) fCima = 0.78 + this.rng() * 0.2;
      if (i === torre2) fCima = 0.86 + this.rng() * 0.14;
      if (i === pocoBaixo) fBaixo = 0.74 + this.rng() * 0.22;
      // Algumas colunas descem mais que sobem e vice-versa (assimetria da referência).
      if (!ehBorda && i !== torre1 && i !== torre2 && this.rng() < 0.32) {
        fBaixo = Math.max(fBaixo, 0.52 + this.rng() * 0.26);
      }

      const distCentro = Math.abs(xn - 0.5) * 2;
      this.blocos.push({
        x0: cursorX - (i > 0 ? larguraMedia * 0.04 : 0),
        x1: cursorX + w + (i < nb - 1 ? larguraMedia * 0.04 : 0),
        hCima: Math.max(5, maxCima * env * fCima),
        hBaixo: Math.max(4, maxBaixo * env * fBaixo),
        atraso: distCentro * 0.22 + this.rng() * 0.12,
      });
      cursorX += w;
    }

    // Amostras do contorno do vazio pálido: envolve os blocos com folga rasgada
    // para que a luz pálida emoldure a tinta preta e vaze pelas bordas peludas.
    const amostras = Math.max(64, Math.round((x1 - x0) / 5));
    this.amostraX = new Float32Array(amostras + 1);
    this.rasgoCima = new Float32Array(amostras + 1);
    this.rasgoBaixo = new Float32Array(amostras + 1);
    this.ruido = new Float32Array(amostras + 1);

    const xRasgo0 = Math.max(largura * 0.03, x0 - largura * 0.04);
    const xRasgo1 = Math.min(largura * 0.97, x1 + largura * 0.04);

    for (let i = 0; i <= amostras; i++) {
      const t = i / amostras;
      const x = xRasgo0 + (xRasgo1 - xRasgo0) * t;
      this.amostraX[i] = x;
      this.ruido[i] = this.rng();

      // Encontra o bloco mais alto nessa coordenada x.
      let hc = 0;
      let hb = 0;
      for (const b of this.blocos) {
        if (x >= b.x0 - 8 && x <= b.x1 + 8) {
          const peso = x >= b.x0 && x <= b.x1 ? 1 : 0.65;
          hc = Math.max(hc, b.hCima * peso);
          hb = Math.max(hb, b.hBaixo * peso);
        }
      }
      // Folga pálida ao redor dos blocos pretos (como papel velho por trás da tinta).
      const ponta = Math.sin(Math.PI * t);
      const folgaC = hc > 0 ? hc * 1.24 + 8 + this.rng() * 7 : 3 * ponta;
      const folgaB = hb > 0 ? hb * 1.24 + 7 + this.rng() * 6 : 3 * ponta;
      this.rasgoCima[i] = Math.min(faixa * 0.52, folgaC);
      this.rasgoBaixo[i] = Math.min(faixa * 0.46, folgaB);
    }

    // Leve suavização só para evitar serrilhado artificial, mantendo os degraus dos blocos.
    const sC = Float32Array.from(this.rasgoCima);
    const sB = Float32Array.from(this.rasgoBaixo);
    for (let i = 1; i < amostras; i++) {
      sC[i] = (this.rasgoCima[i - 1] + this.rasgoCima[i] * 3 + this.rasgoCima[i + 1]) / 5;
      sB[i] = (this.rasgoBaixo[i - 1] + this.rasgoBaixo[i] * 3 + this.rasgoBaixo[i + 1]) / 5;
    }
    this.rasgoCima = sC;
    this.rasgoBaixo = sB;

    // Âncoras dos fios vivos que escapam das bordas dos blocos e se agitam.
    for (let i = 0; i < 240; i++) {
      const bi = Math.floor(this.rng() * this.blocos.length);
      const b = this.blocos[bi];
      const lado: -1 | 1 = this.rng() < 0.54 ? -1 : 1;
      this.fios.push({
        bloco: bi,
        x: b.x0 + (b.x1 - b.x0) * this.rng(),
        lado,
        base: (10 + this.rng() * 32) * (0.65 + this.escala * 0.35),
        fase: this.rng() * Math.PI * 2,
        freq: 0.7 + this.rng() * 1.9,
        limiar: this.rng(),
        largura: 0.35 + this.rng() * 0.55,
        claro: this.rng() < 0.62,
      });
    }
  }

  private montarGrao() {
    if (typeof document === "undefined") return;
    const c = document.createElement("canvas");
    c.width = 96;
    c.height = 96;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(96, 96);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 148 + Math.random() * 107;
      img.data[i] = v;
      img.data[i + 1] = v - 3;
      img.data[i + 2] = v - 10;
      img.data[i + 3] = 75 + Math.random() * 85;
    }
    ctx.putImageData(img, 0, 0);
    this.grao = this.viva.createPattern(c, "repeat");
  }

  private alturaBloco(b: Bloco, massa: number) {
    const fator = Math.min(1, Math.max(0, (massa - b.atraso) / Math.max(0.2, 1 - b.atraso)));
    const e = fator * fator * (3 - 2 * fator);
    return {
      cima: Math.max(1.5, b.hCima * e),
      baixo: Math.max(1.2, b.hBaixo * e),
      ativo: fator > 0.01,
    };
  }

  /** Avança a simulação até o tempo t, desenhando só os traços novos na tinta. */
  avancar(t: number) {
    const alvo = Math.min(t, T_MAXIMO);
    while (this.simT + PASSO <= alvo) {
      this.simT += PASSO;
      this.passo(this.simT);
    }
  }

  private passo(t: number) {
    const p = progresso(t);
    const { eixoY, largura, altura, modo } = this.o;
    const portal = modo === "portal";
    const ctx = this.tinta;
    const r = this.rng;
    const tracoEsc = portal ? 0.65 : 1;

    // 1) Massa densa de rabiscos de tinta preta nos blocos ("cidade" / onda sonora).
    const alvoRabiscos = Math.floor(this.limites.rabiscos * (p.massa * 0.92 + p.racha * 0.08));
    let orcamento = 48;
    while (this.nRabiscos < alvoRabiscos && orcamento-- > 0) {
      this.nRabiscos++;
      const b = this.blocos[Math.floor(r() * this.blocos.length)];
      const { cima, baixo, ativo } = this.alturaBloco(b, Math.max(p.massa, p.racha * 0.28));
      if (!ativo) continue;

      const w = b.x1 - b.x0;
      let x = b.x0 + w * r();
      const yMin = eixoY - cima;
      const yMax = eixoY + baixo;
      let y = yMin + (yMax - yMin) * r();

      ctx.beginPath();
      ctx.moveTo(x, y);
      const tipo = r();
      if (tipo < 0.45) {
        // Traço vertical denso dentro do bloco (constrói a textura de coluna de tinta).
        const passos = 5 + Math.floor(r() * 8);
        for (let k = 0; k < passos; k++) {
          x = Math.min(b.x1 + 2, Math.max(b.x0 - 2, x + (r() * 2 - 1) * 3.8));
          y = Math.min(yMax + 2, Math.max(yMin - 2, y + (r() * 2 - 1) * Math.max(7, (cima + baixo) * 0.34)));
          ctx.lineTo(x, y);
        }
        ctx.lineWidth = (0.9 + r() * 1.65) * tracoEsc;
        ctx.strokeStyle = `rgba(3, 3, 4, ${0.65 + r() * 0.32})`;
      } else if (tipo < 0.8) {
        // Rabisco horizontal/cruzado cerrando o interior do bloco em preto sólido.
        const passos = 4 + Math.floor(r() * 6);
        for (let k = 0; k < passos; k++) {
          x = Math.min(b.x1 + 1.5, Math.max(b.x0 - 1.5, x + (r() * 2 - 1) * Math.max(portal ? 4 : 8, w * 0.42)));
          y = Math.min(yMax + 1.5, Math.max(yMin - 1.5, y + (r() * 2 - 1) * (portal ? 3 : 4.5)));
          ctx.lineTo(x, y);
        }
        ctx.lineWidth = (1.0 + r() * 1.9) * tracoEsc;
        ctx.strokeStyle = `rgba(2, 2, 3, ${0.72 + r() * 0.26})`;
      } else {
        // Mancha de tinta densa próxima ao eixo para unir a base da silhueta.
        const passos = 4 + Math.floor(r() * 5);
        y = eixoY + (r() * 2 - 1) * Math.min(10, (cima + baixo) * 0.3);
        ctx.moveTo(x, y);
        for (let k = 0; k < passos; k++) {
          x = Math.min(b.x1 + 3, Math.max(b.x0 - 3, x + (r() * 2 - 1) * (portal ? 5 : 9)));
          y = eixoY + (r() * 2 - 1) * Math.min(12, (cima + baixo) * 0.4);
          ctx.lineTo(x, y);
        }
        ctx.lineWidth = (1.2 + r() * 2.1) * tracoEsc;
        ctx.strokeStyle = `rgba(2, 2, 3, ${0.78 + r() * 0.2})`;
      }
      ctx.stroke();
    }

    // 2) Bordas peludas e emaranhadas ("fios e cabelo de tinta") no topo e base de cada bloco.
    const alvoPelos = Math.floor(this.limites.pelos * (p.massa * 0.72 + p.denso * 0.28));
    let orcPelos = 22;
    while (this.nPelos < alvoPelos && orcPelos-- > 0) {
      this.nPelos++;
      const b = this.blocos[Math.floor(r() * this.blocos.length)];
      const { cima, baixo, ativo } = this.alturaBloco(b, p.massa);
      if (!ativo) continue;

      const paraCima = r() < 0.56;
      const dirY = paraCima ? -1 : 1;
      const bordaY = paraCima ? eixoY - cima : eixoY + baixo;
      let x = b.x0 + (b.x1 - b.x0) * r();
      let y = bordaY - dirY * (r() * 4);

      const passos = 4 + Math.floor(r() * 7);
      const alcance = 6 + r() * 14 * (0.65 + p.denso * 0.55);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < passos; k++) {
        x += (r() * 2 - 1) * 4.2;
        y += dirY * (alcance / passos) * (0.4 + r() * 1.1) + (r() * 2 - 1) * 2.4;
        ctx.lineTo(x, y);
      }
      // Dentro do rasgo pálido, pelos pretos bem nítidos; fora, fios cinza-claros.
      const fora = r() < 0.28;
      ctx.strokeStyle = fora
        ? `rgba(218, 214, 204, ${0.18 + r() * 0.22})`
        : `rgba(5, 5, 6, ${0.62 + r() * 0.34})`;
      ctx.lineWidth = fora ? 0.4 + r() * 0.45 : 0.45 + r() * 0.85;
      ctx.stroke();
    }

    // 3) Linhas verticais finas e longas atravessando para cima e para baixo (marca registrada da referência).
    const alvoVert = Math.floor(this.limites.verticais * p.racha * (0.38 + 0.62 * Math.max(p.massa, p.denso)));
    while (this.nVerticais < alvoVert) {
      this.nVerticais++;
      const b = this.blocos[Math.floor(r() * this.blocos.length)];
      // Muitas linhas nascem rente às quinas verticais dos blocos (efeito arquitetônico/cidade).
      const quina = r();
      const x = quina < 0.34 ? b.x0 + (r() - 0.5) * 4 : quina < 0.68 ? b.x1 + (r() - 0.5) * 4 : b.x0 + (b.x1 - b.x0) * r();
      const sobe = r() < 0.54;
      const distMax = sobe ? eixoY * (0.48 + r() * 0.5) : (altura - eixoY) * (0.62 + r() * 0.36);

      // Linha longa escapando para fora da fenda (no portal, alterna claro e escuro para destacar em qualquer tema).
      const linhaEscura = portal && r() < 0.42;
      this.crescendo.push({
        x,
        y: eixoY,
        dir: sobe ? -Math.PI / 2 : Math.PI / 2,
        restante: distMax,
        largura: (0.42 + r() * 0.55) * (portal ? 0.9 : 1),
        cor: linhaEscura
          ? `rgba(10, 10, 12, ${0.38 + r() * 0.35})`
          : `rgba(226, 222, 212, ${(portal ? 0.28 : 0.18) + r() * 0.26})`,
        ramifica: 0,
        jitter: 0.18,
      });

      // Algumas agulhas ganham um fio paralelo bem fino (como traço duplo de nanquim na referência).
      if (r() < 0.42) {
        this.crescendo.push({
          x: x + (r() < 0.5 ? -1.4 : 1.4),
          y: eixoY,
          dir: sobe ? -Math.PI / 2 : Math.PI / 2,
          restante: distMax * (0.55 + r() * 0.38),
          largura: 0.3 + r() * 0.35,
          cor: `rgba(195, 191, 182, ${0.12 + r() * 0.16})`,
          ramifica: 0,
          jitter: 0.25,
        });
      }
    }

    // 4) Rachaduras finas se espalhando pelo fundo escuro a partir das bordas.
    const alvoRachas = Math.floor(this.limites.rachas * p.fundo);
    while (this.nRachas < alvoRachas) {
      this.nRachas++;
      const b = this.blocos[Math.floor(r() * this.blocos.length)];
      const sobe = r() < 0.62;
      const { cima, baixo } = this.alturaBloco(b, p.massa);
      this.crescendo.push({
        x: b.x0 + (b.x1 - b.x0) * r(),
        y: eixoY + (sobe ? -cima : baixo),
        dir: (sobe ? -Math.PI / 2 : Math.PI / 2) + (r() * 2 - 1) * 0.85,
        restante: 28 + r() * Math.min(165, eixoY * 0.72),
        largura: 0.45 + r() * 0.4,
        cor: `rgba(204, 199, 188, ${0.12 + r() * 0.15})`,
        ramifica: 0.065,
        jitter: 0.5,
      });
    }

    // 5) Curvas finas (arcos entre linhas verticais) e elipses quase invisíveis em volta.
    const alvoCurvas = Math.floor(this.limites.curvas * (p.fundo * 0.45 + p.denso * 0.55));
    while (this.nCurvas < alvoCurvas) {
      this.nCurvas++;
      ctx.beginPath();
      if (r() < 0.62) {
        // Arco parabólico fino entre dois blocos (como os fios pendurados/curvas da referência).
        const i1 = Math.floor(r() * this.blocos.length);
        const i2 = Math.min(this.blocos.length - 1, Math.max(0, i1 + (r() < 0.5 ? 1 : 2)));
        const ax = this.blocos[i1].x0 + (this.blocos[i1].x1 - this.blocos[i1].x0) * r();
        const bx = this.blocos[i2].x0 + (this.blocos[i2].x1 - this.blocos[i2].x0) * r();
        const sobe = r() < 0.58;
        const distV = sobe ? eixoY * (0.28 + r() * 0.55) : (altura - eixoY) * (0.35 + r() * 0.55);
        const yPonta = sobe ? eixoY - distV : eixoY + distV;
        const yCurva = sobe ? eixoY - distV * (0.08 + r() * 0.35) : eixoY + distV * (0.08 + r() * 0.35);
        ctx.moveTo(ax, yPonta);
        ctx.quadraticCurveTo((ax + bx) / 2, yCurva, bx, yPonta + (r() - 0.5) * 28);
        ctx.strokeStyle = `rgba(226, 222, 212, ${0.08 + r() * 0.1})`;
        ctx.lineWidth = 0.55;
      } else {
        // Elipse fina e quase invisível abraçando a fenda.
        ctx.ellipse(
          largura * (0.5 + (r() * 2 - 1) * 0.16),
          eixoY + (r() * 2 - 1) * 8,
          largura * (0.2 + r() * 0.32),
          this.o.faixa * (0.36 + r() * 0.95),
          (r() * 2 - 1) * 0.06,
          0,
          Math.PI * 2,
        );
        ctx.strokeStyle = `rgba(232, 228, 218, ${0.06 + r() * 0.07})`;
        ctx.lineWidth = 0.55;
      }
      ctx.stroke();
    }

    // Crescimento incremental das linhas verticais e rachaduras (só o segmento novo).
    const filhos: Crescente[] = [];
    for (const c of this.crescendo) {
      if (c.restante <= 0) continue;
      const passo = Math.min(c.restante, 3.2 + r() * 4.2);
      const nx = c.x + Math.cos(c.dir) * passo + (r() * 2 - 1) * c.jitter;
      const ny = c.y + Math.sin(c.dir) * passo;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(nx, ny);
      ctx.strokeStyle = c.cor;
      ctx.lineWidth = c.largura;
      ctx.stroke();
      c.x = nx;
      c.y = ny;
      c.restante -= passo;
      c.dir += (r() * 2 - 1) * (c.ramifica ? 0.22 : 0.008);
      if (c.ramifica && r() < c.ramifica && c.restante > 20) {
        filhos.push({
          ...c,
          dir: c.dir + (r() < 0.5 ? -1 : 1) * (0.45 + r() * 0.6),
          restante: c.restante * 0.5,
          ramifica: c.ramifica * 0.5,
        });
      }
    }
    if (filhos.length) this.crescendo.push(...filhos);
    if (this.crescendo.length > 140) this.crescendo = this.crescendo.filter((c) => c.restante > 0);
  }

  /**
   * Desenha a camada viva (vazio pálido, eixo horizontal e fios agitados).
   * `agitacao` 0..1 (mouse/dedo perto), `relogio` em segundos.
   */
  desenharViva(t: number, relogio: number, agitacao: number) {
    this.frame++;
    if (this.qualidadeBaixa && this.frame % 2 === 1) return;
    const p = progresso(Math.min(t, T_MAXIMO));
    const { largura, altura, eixoY } = this.o;
    const ctx = this.viva;
    ctx.clearRect(0, 0, largura, altura);

    const tremor = 0.35 + agitacao * 1.85;
    const respiro = 1 + p.respira * 0.075 * Math.sin(relogio * 0.72);
    const abre = (0.04 * p.racha + 0.96 * p.abertura) * respiro;

    // 1) Vazio pálido granulado (rasgo na escuridão atrás da tinta preta).
    if (abre > 0.005) {
      const n = this.amostraX.length;
      ctx.beginPath();
      ctx.moveTo(this.amostraX[0], eixoY);
      for (let i = 0; i < n; i++) {
        const rasgado = 0.94 + this.ruido[i] * 0.12;
        const onda = Math.sin(relogio * 2.2 + i * 0.65) * 0.55 * tremor;
        const yC = Math.max(0, this.rasgoCima[i] * abre * rasgado + onda * Math.min(1, abre * 4));
        ctx.lineTo(this.amostraX[i], eixoY - yC);
      }
      for (let i = n - 1; i >= 0; i--) {
        const rasgado = 0.93 + this.ruido[(i * 7) % n] * 0.14;
        const onda = Math.cos(relogio * 1.9 + i * 0.58) * 0.5 * tremor;
        const yB = Math.max(0, this.rasgoBaixo[i] * abre * rasgado + onda * Math.min(1, abre * 4));
        ctx.lineTo(this.amostraX[i], eixoY + yB);
      }
      ctx.closePath();

      const maxA = this.o.faixa * 0.52;
      const g = ctx.createLinearGradient(0, eixoY - maxA, 0, eixoY + maxA);
      g.addColorStop(0, "rgba(132, 128, 120, 0.86)");
      g.addColorStop(0.24, "rgba(218, 214, 205, 0.94)");
      g.addColorStop(0.5, "rgba(234, 230, 222, 0.97)");
      g.addColorStop(0.76, "rgba(218, 214, 205, 0.94)");
      g.addColorStop(1, "rgba(132, 128, 120, 0.86)");
      ctx.fillStyle = g;
      ctx.fill();

      // Granulado de papel velho / estática se movendo de leve dentro do rasgo.
      if (this.grao) {
        ctx.save();
        ctx.clip();
        ctx.globalCompositeOperation = "multiply";
        ctx.translate(((relogio * 34) | 0) % 96, ((relogio * 21) | 0) % 96);
        ctx.fillStyle = this.grao;
        ctx.fillRect(-96, -96, largura + 192, altura + 192);
        ctx.restore();
      }
    }

    // 2) Eixo horizontal fino cortando toda a largura e tremendo.
    ctx.beginPath();
    const passos = 56;
    for (let i = 0; i <= passos; i++) {
      const x = (largura * i) / passos;
      const y = eixoY + Math.sin(relogio * 8.5 + i * 1.6) * 0.45 * tremor;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = `rgba(232, 228, 218, ${0.14 + 0.24 * Math.min(1, t / 10) + agitacao * 0.16})`;
    ctx.lineWidth = 0.65;
    ctx.stroke();

    // 3) Fios finos escapando das bordas dos blocos e se agitando (mais forte com o ponteiro perto).
    const quantos = Math.min(this.fios.length, this.limites.fios);
    const nivel = p.massa;
    if (nivel > 0.02) {
      for (let i = 0; i < quantos; i++) {
        const f = this.fios[i];
        if (f.limiar > nivel * 1.15) continue;
        const b = this.blocos[f.bloco];
        const { cima, baixo, ativo } = this.alturaBloco(b, p.massa);
        if (!ativo) continue;
        const h = f.lado < 0 ? cima : baixo;
        const y0 = eixoY + f.lado * h * 0.9;
        const comp = f.base * (0.4 + 0.6 * nivel) * (1 + p.denso * 0.85);
        const balanco =
          Math.sin(relogio * f.freq * (1 + agitacao * 2.8) + f.fase) * (2.2 + p.denso * 4.5 + agitacao * 10);
        ctx.beginPath();
        ctx.moveTo(f.x, y0);
        ctx.quadraticCurveTo(f.x + balanco, y0 + f.lado * comp * 0.55, f.x + balanco * 0.45, y0 + f.lado * comp);
        ctx.strokeStyle = f.claro
          ? `rgba(224, 220, 210, ${0.16 + f.largura * 0.34})`
          : `rgba(8, 8, 10, ${0.45 + f.largura * 0.4})`;
        ctx.lineWidth = f.largura;
        ctx.stroke();
      }
    }
  }
}
