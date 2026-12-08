import { useEffect, useId, useRef, type CSSProperties } from "react";

const RASGO = "M150 180 190 176 224 168 246 166 278 152 294 155 326 136 348 138 374 120 403 119 421 106 450 108 470 95 494 100 518 96 543 108 564 105 592 120 621 122 646 137 672 139 699 153 729 156 750 166 789 170 822 178 850 180 825 184 791 189 767 197 740 198 716 211 688 212 653 229 628 228 599 245 570 244 546 258 520 253 496 265 473 256 449 260 426 249 401 251 376 235 348 233 328 220 305 221 276 207 250 206 227 195 203 192 177 184Z";

const BORDAS = [
  [194, 176, 192], [246, 166, 205], [292, 154, 213], [327, 135, 220],
  [358, 131, 234], [388, 119, 243], [413, 112, 249], [439, 107, 254],
  [465, 98, 258], [486, 99, 261], [503, 99, 262], [523, 98, 254],
  [538, 105, 255], [560, 105, 250], [581, 114, 245], [605, 121, 242],
  [633, 128, 229], [665, 139, 223], [699, 153, 208], [748, 166, 198], [804, 175, 187],
];

const TRANCOS = [[1.2, .32], [1.64, .62], [2.1, .84], [2.57, 1.08]];
const GLIFOS = "░▒▓█╳⋮#%";
const GARRAS = [
  "M468 156Q428 149 380 131Q345 119 333 127L319 144 323 155 330 140 338 137 333 151 338 158 345 139 353 138 348 150 355 153 361 139Q410 153 451 168Z",
  "M527 153Q580 142 622 128Q649 119 665 133L675 146 671 156 663 142 656 139 662 154 656 160 649 141 641 140 645 154 638 155 631 141Q581 152 542 168Z",
  "M456 199Q421 215 372 224Q348 227 338 224L324 215 325 207 335 214 344 215 337 203 343 198 353 215 360 215 355 205 361 201 369 215Q412 207 444 188Z",
  "M541 199Q578 217 627 224Q648 230 664 223L678 213 676 205 665 213 656 215 663 203 657 198 647 216 640 215 645 204 638 201 631 215Q588 209 555 189Z",
];

export function RasgoHorizontal() {
  const raiz = useRef<HTMLSpanElement>(null);
  const turbulencia = useRef<SVGFETurbulenceElement>(null);
  const prefixo = useId();
  const id = (nome: string) => `${prefixo}-${nome}`;
  const href = (nome: string) => `#${id(nome)}`;
  const url = (nome: string) => `url(${href(nome)})`;

  useEffect(() => {
    const cena = raiz.current;
    const hero = cena?.closest<HTMLElement>(".gg-hero");
    const titulo = hero?.querySelector<HTMLElement>(".gg-titulo");
    const falha = titulo?.querySelector<HTMLElement>(".gg-titulo-falha");
    const original = titulo?.querySelector<HTMLElement>(".gg-titulo-original");
    if (!cena || !hero || !titulo || !falha || !original) return;

    const reduzido = matchMedia("(prefers-reduced-motion: reduce)");
    const fatias = cena.querySelectorAll<SVGSVGElement>(".gg-fenda-fatia");
    let timer = 0;
    let quadro = 0;
    let quadroFlash = 0;

    const limpar = () => {
      delete hero.dataset.fendaFalha;
      delete hero.dataset.fendaTranco;
      delete titulo.dataset.falha;
      falha.textContent = "";
    };

    const agendar = () => {
      if (reduzido.matches || document.hidden) return;
      timer = window.setTimeout(() => {
        const total = 3 + Math.floor(Math.random() * 4);
        fatias.forEach((fatia, i) => {
          fatia.style.display = i < total ? "" : "none";
          fatia.style.clipPath = `inset(${i * 100 / total}% 0 ${100 - (i + 1) * 100 / total}% 0)`;
          fatia.style.translate = `${(i % 2 ? -1 : 1) * (4 + Math.random() * 18)}px`;
        });

        const duracao = 150 + Math.random() * 250;
        let inicio: number | undefined;
        let quadros = 0;

        const animar = (agora: number) => {
          inicio ??= agora;
          if (agora - inicio >= duracao) {
            limpar();
            agendar();
            return;
          }

          hero.dataset.fendaFalha = "";
          if (quadros < 3) {
            hero.dataset.fendaTranco = "";
            titulo.dataset.falha = "";
            const letras = Array.from(original.textContent ?? "");
            const posicoes = letras.map((letra, i) => /[\p{L}\p{N}]/u.test(letra) ? i : -1)
              .filter((i) => i >= 0);
            for (let i = 0; i < 3 && posicoes.length; i++) {
              const [pos] = posicoes.splice(Math.floor(Math.random() * posicoes.length), 1);
              letras[pos] = GLIFOS[Math.floor(Math.random() * GLIFOS.length)];
            }
            falha.textContent = letras.join("");
          } else if (quadros === 3) {
            delete hero.dataset.fendaTranco;
            delete titulo.dataset.falha;
          }
          quadros++;
          quadro = requestAnimationFrame(animar);
        };
        quadro = requestAnimationFrame(animar);
      }, 4000 + Math.random() * 5000);
    };

    const flash = (evento: AnimationEvent) => {
      if (evento.animationName !== "gg-fenda-linha" || reduzido.matches || document.hidden) return;
      quadroFlash = requestAnimationFrame(() => {
        hero.dataset.fendaEstalo = "";
        quadroFlash = requestAnimationFrame(() => delete hero.dataset.fendaEstalo);
      });
    };

    const atualizar = () => {
      clearTimeout(timer);
      cancelAnimationFrame(quadro);
      limpar();
      hero.toggleAttribute("data-fenda-pausa", document.hidden);
      agendar();
    };

    const ferver = window.setInterval(() => {
      if (reduzido.matches || document.hidden) return;
      const t = performance.now() / 1000;
      turbulencia.current?.setAttribute("baseFrequency",
        `${(.062 + .012 * Math.sin(t * .82)).toFixed(4)} ${(.19 + .043 * Math.sin(t * 1.17)).toFixed(4)}`);
    }, 100);

    cena.addEventListener("animationend", flash);
    document.addEventListener("visibilitychange", atualizar);
    reduzido.addEventListener("change", atualizar);
    atualizar();
    return () => {
      clearTimeout(timer);
      clearInterval(ferver);
      cancelAnimationFrame(quadro);
      cancelAnimationFrame(quadroFlash);
      limpar();
      delete hero.dataset.fendaPausa;
      delete hero.dataset.fendaEstalo;
      cena.removeEventListener("animationend", flash);
      document.removeEventListener("visibilitychange", atualizar);
      reduzido.removeEventListener("change", atualizar);
    };
  }, []);

  return (
    <span ref={raiz} className="gg-fenda-palco" aria-hidden="true">
      <svg className="gg-cena-fenda" viewBox="0 0 1000 360" preserveAspectRatio="none" focusable="false">
        <defs>
          <path id={id("rasgo")} d={RASGO} />
          <clipPath id={id("interior")}><use href={href("rasgo")} /></clipPath>
          <filter id={id("serra")} x="-12%" y="-40%" width="124%" height="180%">
            <feTurbulence ref={turbulencia} type="fractalNoise" baseFrequency=".062 .19" numOctaves="3" seed="9" result="grao" />
            <feDisplacementMap in="SourceGraphic" in2="grao" scale="15" xChannelSelector="R" yChannelSelector="G" />
          </filter>
          <filter id={id("grao")}>
            <feTurbulence type="fractalNoise" baseFrequency=".37 .53" numOctaves="3" seed="12" />
            <feColorMatrix type="matrix" values="0 0 0 0 .32  0 0 0 0 .32  0 0 0 0 .35  2 0 0 0 -.94" />
          </filter>
          <radialGradient id={id("nevoa")}>
            <stop stopColor="white" />
            <stop offset=".64" stopColor="white" stopOpacity=".53" />
            <stop offset="1" stopColor="white" stopOpacity="0" />
          </radialGradient>
          <mask id={id("halo")}>
            <ellipse cx="500" cy="180" rx="420" ry="155" fill={url("nevoa")} />
          </mask>
          <linearGradient id={id("fio")} x2="0%" y2="100%">
            <stop stopColor="#fcfcfc" />
            <stop offset=".28" stopColor="#c1c1c1" stopOpacity=".48" />
            <stop offset="1" stopColor="#aaa" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={id("pulso")}>
            <stop stopColor="white" stopOpacity="0" />
            <stop offset=".5" stopColor="white" />
            <stop offset="1" stopColor="white" stopOpacity="0" />
          </linearGradient>
          <mask id={id("borda")}>
            <use href={href("rasgo")} fill="none" stroke="white" strokeWidth="15" filter={url("serra")} />
          </mask>
        </defs>
        <g id={id("cena")} className="gg-fenda-abalo">
          <g className="gg-fenda-ambiente">
            <ellipse cx="500" cy="180" rx="420" ry="155" fill="#121215" mask={url("halo")} />
            <rect className="gg-fenda-grao" x="80" y="25" width="840" height="310" filter={url("grao")} mask={url("halo")} />
            <path className="gg-fenda-trincas" d="M156 180l-32-6-13 5-27-10-37 3m77 2-19-19-20-4m744 29 34 9 20-4 25 12 45-5m-90-3 14 16 24 9M327 137l-18-23-24-4-11-20m113 154-19 15-28 7-13 21m307-154 20-24 22-6 11-17m-60 148 17 15 31 6 18 25" />
            {Array.from({ length: 38 }, (_, i) => {
              const x = 95 + (i * 137 % 810);
              const y = 37 + (i * 83 % 284);
              return <circle key={i} className="gg-fenda-po" cx={x} cy={y} r={.55 + i % 4 * .34}
                style={{ "--dx": `${(500 - x) * .36}px`, "--dy": `${180 - y}px`, "--ciclo": `${4 + i % 6}s`, "--atraso": `${-i * .43}s` } as CSSProperties} />;
            })}
          </g>
          <g className="gg-fenda-salto">
            <g className="gg-fenda-abertura">
              <g className="gg-fenda-respira">
                <use href={href("rasgo")} fill="#000" />
                <g className="gg-fenda-filetes" fill={url("fio")}>
                  {BORDAS.flatMap(([x, cima, baixo], i) => [cima, baixo].flatMap((y, lado) =>
                    [0, 1].map((j) => {
                      const n = i * 4 + lado * 2 + j;
                      const altura = 22 + (n * 29 % 78) * (1 - Math.abs(x - 500) / 470);
                      return <g key={n} transform={`translate(${x + j * 8} ${y}) scale(1 ${lado ? 1 : -1})`}>
                        <rect className="gg-fenda-filete" width={.65 + n % 5 * .36} height={altura}
                          style={{ "--ciclo": `${2 + n * 13 % 31 / 10}s`, "--atraso": `${-(n * 17 % 50) / 10}s`, "--dx": `${n % 11 - 5}px` } as CSSProperties} />
                      </g>;
                    }),
                  ))}
                </g>
                <g clipPath={url("interior")} className="gg-fenda-criatura">
                  <path fill="#111114" stroke="#4b4b51" strokeWidth="2" d="M333 234Q347 161 396 145L378 107 422 132 424 83 455 121 477 80 491 117 529 79 538 123 577 84 573 132 626 104 606 147Q655 166 674 229L582 255 500 265 414 256Z" />
                  <g id="ggEntOlhosReact" className="gg-fenda-olhos">
                    {[[455, 128, .9, 1], [399, 153, 1.12, 1], [450, 222, 1.04, 0]].map(([x, y, escala, inclina], i) => (
                      <g key={y} className="gg-fenda-par" style={{ animationDelay: `${3 + i * .38}s` }}>
                        {[x, 1000 - x].map((cx, lado) => (
                          <g key={cx} transform={`translate(${cx} ${y}) rotate(${inclina * (lado ? -12 : 12)}) scale(${escala} 1)`}>
                            <path d="M-20 0Q-7-15 0-9Q10-11 20 0Q7 11 0 9Q-10 12-20 0Z" fill="#fafafa" />
                            <path d="M0-8Q8 0 0 8Q-8 0 0-8Z" fill="#050505" />
                          </g>
                        ))}
                      </g>
                    ))}
                  </g>
                </g>
                <use href={href("rasgo")} className="gg-fenda-glow" />
                <use href={href("rasgo")} className="gg-fenda-borda" filter={url("serra")} />
                <g mask={url("borda")}>
                  <rect className="gg-fenda-pulso" x="5" y="83" width="158" height="190" fill={url("pulso")} />
                </g>
                <g className="gg-fenda-rgb" fill="none" strokeWidth="6.5" filter={url("serra")}>
                  <use href={href("rasgo")} className="gg-fenda-vermelho" stroke="#ff3349" />
                  <use href={href("rasgo")} className="gg-fenda-ciano" stroke="#45f8ff" />
                </g>
                <g className="gg-fenda-garras">
                  {GARRAS.map((d) => <path key={d} d={d} />)}
                </g>
              </g>
            </g>
          </g>
          <path className="gg-fenda-linha" d="M150 180H850" />
          <circle className="gg-fenda-ponto" cx="500" cy="180" r="3.7" />
          {TRANCOS.map(([inicio, escala], tranco) => (
            <g key={inicio} className="gg-fenda-surto" style={{ animationDelay: `${inicio}s` }}>
              {BORDAS.filter((_, i) => i % 2 === tranco % 2).flatMap(([x, cima, baixo], i) =>
                [cima, baixo].map((y, lado) => {
                  const dy = (lado ? 1 : -1) * (22 + i * 17 % 61);
                  const dx = (i % 5 - 2) * 8;
                  const origem = 180 + (y - 180) * escala;
                  return <g key={`${x}-${lado}`} transform={`translate(${x} ${origem})`}>
                    <path d={`M0 0L${dx} ${dy}`} />
                    <path className="gg-fenda-lasca" d="M0 0l3 -2 2 4Z"
                      style={{ "--dx": `${dx}px`, "--dy": `${dy * .8}px`, animationDelay: `${inicio}s` } as CSSProperties} />
                  </g>;
                }),
              )}
            </g>
          ))}
        </g>
      </svg>
      {Array.from({ length: 6 }, (_, i) => (
        <svg key={i} className="gg-fenda-fatia" viewBox="0 0 1000 360" preserveAspectRatio="none" focusable="false">
          <rect width="1000" height="360" fill="#070708" />
          <use href={href("cena")} />
        </svg>
      ))}
      <span className="gg-fenda-flash" />
    </span>
  );
}
