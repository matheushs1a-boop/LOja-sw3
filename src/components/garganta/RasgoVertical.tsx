import { useEffect, useId, useRef, type CSSProperties } from "react";

const FENDA = "M240 20 244 50 241 63 252 89 250 99 265 119 262 132 285 151 280 161 301 174 296 187 319 206 312 217 328 237 315 246 319 262 300 281 305 290 281 303 284 318 265 334 268 349 251 368 254 384 242 402 237 432 232 409 235 391 221 374 224 361 210 343 214 332 193 317 198 307 174 293 178 282 157 264 162 254 145 239 153 226 136 209 153 191 149 181 173 167 169 154 190 142 189 129 207 116 204 106 221 89 217 80 230 65 228 54 Z";

const TRINCAS = [
  "M190 142 157 129 143 105 111 92 99 69 M143 105 136 79 116 64 M157 129 115 138 88 120 62 125 M115 138 98 164 64 176",
  "M153 191 117 188 94 207 59 201 32 220 M94 207 78 235 44 244 M117 188 95 174 79 178",
  "M178 282 136 293 119 316 86 321 63 348 M119 316 111 346 93 356 M136 293 115 278 84 284",
  "M285 151 319 138 334 120 373 110 396 88 M334 120 341 89 366 69 M319 138 352 147 380 134 412 140",
  "M312 217 354 208 376 219 410 207 450 218 M376 219 392 243 426 250 M354 208 376 181 400 177",
  "M300 281 333 290 357 313 386 311 418 337 M357 313 366 343 391 363 M333 290 358 273 391 281"
];

const COROA = "M196 212 C185 195 176 171 177 145 Q167 129 166 112 C184 149 191 149 200 167 C198 145 184 127 192 100 Q194 91 191 76 C208 101 202 118 217 145 C223 122 197 108 221 75 Q229 59 225 43 C247 75 222 104 238 129 C242 119 248 104 246 92 C260 112 255 129 251 144 C273 120 247 91 266 68 Q276 49 272 39 C296 78 255 113 279 151 C287 133 284 111 300 103 C290 127 308 143 282 170 Q306 164 319 139 C312 183 286 195 278 218 Z";

const BRACOS = [
  { d: "M203 202 174 175 153 156 149 147 159 143 181 163 217 190Z", x: 153, y: 149, a: 35 },
  { d: "M199 223 160 221 129 207 128 199 138 195 162 208 207 208Z", x: 134, y: 202, a: -15 },
  { d: "M207 243 177 269 152 282 149 292 158 296 186 281 223 254Z", x: 155, y: 289, a: -46 },
  { d: "M265 192 298 165 330 150 337 151 336 161 306 176 279 207Z", x: 333, y: 156, a: 23, direita: true },
  { d: "M274 206 309 222 337 208 347 212 346 222 313 237 271 225Z", x: 343, y: 215, a: -16, direita: true },
  { d: "M268 236 299 269 325 280 328 290 317 296 288 282 253 251Z", x: 322, y: 289, a: -47, direita: true }
];

const OLHOS = [
  ["M201 175 219 184 231 202 215 196Z", "M278 174 265 193 249 202 259 183Z"],
  ["M210 201 225 211 234 226 220 219Z", "M269 201 260 218 246 226 254 210Z"],
  ["M221 227 231 234 237 246 227 240Z", "M258 226 253 239 243 246 248 234Z"]
];

const LASCAS = [
  [151, 155],
  [135, 193],
  [155, 250],
  [171, 277],
  [195, 328],
  [209, 116],
  [283, 143],
  [308, 177],
  [325, 204],
  [328, 256],
  [304, 291],
  [273, 339],
  [124, 228],
  [343, 186],
  [346, 274],
  [170, 313]
];

const FAIXAS = ["inset(15% 0 77%)", "inset(40% 0 54%)", "inset(53% 0 43%)", "inset(68% 0 23%)"];

const GLIFOS = "\u2591\u2592\u2593\u2588\u2573\u22EE#%";

function textoFalho(texto: string) {
  return Array.from(
    texto,
    (letra) => /\p{L}/u.test(letra) && Math.random() < 0.38 ? GLIFOS[Math.floor(Math.random() * GLIFOS.length)] : letra
  ).join("");
}

export function RasgoVertical() {
  const svgRef = useRef<SVGSVGElement>(null);
  const prefixo = useId();
  const id = (nome: string) => `${prefixo}-${nome}`;
  const url = (nome: string) => `url(#${id(nome)})`;
  useEffect(() => {
    const svg = svgRef.current;
    const hero = svg?.closest<HTMLElement>(".gg-hero");
    const titulo = hero?.querySelector<HTMLElement>(".gg-titulo");
    const fala = hero?.querySelector<HTMLElement>(".gg-entidade-fala");
    if (!svg || !hero || !titulo || !fala) return;
    const reduzido = matchMedia("(prefers-reduced-motion: reduce)");
    const botoes = Array.from(hero.querySelectorAll<HTMLButtonElement>(".gg-hero-acoes > button"));
    let proxima: number | undefined;
    let fim: number | undefined;
    let frame = 0;
    const limparPulso = () => {
      delete hero.dataset.fendaRgb;
      delete titulo.dataset.falha;
      delete fala.dataset.falha;
      botoes.forEach((botao) => delete botao.dataset.fendaRgb);
    };
    const pulso = (botao?: HTMLButtonElement) => {
      cancelAnimationFrame(frame);
      limparPulso();
      let quadros = 0;
      const animar = () => {
        if (quadros === 3) {
          limparPulso();
          return;
        }
        if (botao) {
          if (quadros > 0) delete botao.dataset.fendaRgb;
          else botao.dataset.fendaRgb = "";
        } else {
          if (quadros < 2) hero.dataset.fendaRgb = "";
          else delete hero.dataset.fendaRgb;
          titulo.dataset.falha = textoFalho(titulo.textContent ?? "");
          fala.dataset.falha = textoFalho(fala.textContent ?? "");
        }
        quadros++;
        frame = requestAnimationFrame(animar);
      };
      frame = requestAnimationFrame(animar);
    };
    const agendar = () => {
      if (document.hidden || reduzido.matches) return;
      proxima = window.setTimeout(() => {
        FAIXAS.forEach((_, i) => {
          const deslocamento = (i % 2 === 0 ? 1 : -1) * (3 + Math.random() * 10);
          svg.style.setProperty(`--fenda-faixa-${i}`, `${deslocamento}px`);
        });
        hero.dataset.fendaFalha = "";
        pulso();
        fim = window.setTimeout(() => delete hero.dataset.fendaFalha, 150 + Math.random() * 250);
        agendar();
      }, 4e3 + Math.random() * 5e3);
    };
    const atualizar = () => {
      window.clearTimeout(proxima);
      window.clearTimeout(fim);
      cancelAnimationFrame(frame);
      limparPulso();
      delete hero.dataset.fendaFalha;
      hero.toggleAttribute("data-fenda-pausa", document.hidden);
      agendar();
    };
    const hover = (evento: PointerEvent) => {
      if (evento.pointerType === "mouse" && !reduzido.matches && !document.hidden) {
        pulso(evento.currentTarget as HTMLButtonElement);
      }
    };
    botoes.forEach((botao) => botao.addEventListener("pointerenter", hover));
    document.addEventListener("visibilitychange", atualizar);
    reduzido.addEventListener("change", atualizar);
    atualizar();
    return () => {
      document.removeEventListener("visibilitychange", atualizar);
      reduzido.removeEventListener("change", atualizar);
      botoes.forEach((botao) => botao.removeEventListener("pointerenter", hover));
      window.clearTimeout(proxima);
      window.clearTimeout(fim);
      cancelAnimationFrame(frame);
      limparPulso();
      delete hero.dataset.fendaFalha;
      delete hero.dataset.fendaPausa;
    };
  }, []);
  return (
    <svg ref={svgRef} className="gg-cena-fenda" viewBox="0 0 480 460" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <path id={id("rasgo")} d={FENDA} />
        <clipPath id={id("interior")}>
          <use href={`#${id("rasgo")}`} />
        </clipPath>
        <radialGradient id={id("ceu")} gradientTransform="translate(0 -.18) scale(1 1.36)">
          <stop stopColor="#a7a7a7" stopOpacity=".58" />
          <stop offset=".45" stopColor="#424242" stopOpacity=".38" />
          <stop offset="1" stopColor="#0a0a0a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id("vazio")}>
          <stop stopColor="#212121" />
          <stop offset=".7" stopColor="#080808" />
          <stop offset="1" />
        </radialGradient>
        <radialGradient id={id("luz")}>
          <stop stopColor="#f8f8f8" stopOpacity=".94" />
          <stop offset=".48" stopColor="#bfbfbf" stopOpacity=".52" />
          <stop offset="1" stopColor="#888" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id("corpo")} x2="0" y2="1">
          <stop offset=".47" />
          <stop offset=".76" stopOpacity=".76" />
          <stop offset="1" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id("borda")} x2=".22" y2="1">
          <stop stopColor="#696969" />
          <stop offset=".31" stopColor="#f7f7f7" />
          <stop offset=".56" stopColor="#b5b5b5" />
          <stop offset=".77" stopColor="#fff" />
          <stop offset="1" stopColor="#505050" />
        </linearGradient>
        <filter id={id("deformar")} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence baseFrequency=".028" numOctaves="2" seed="19" result="campo" />
          <feDisplacementMap in="SourceGraphic" in2="campo" scale="13" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id={id("sombra")} x="-12%" y="-12%" width="124%" height="124%">
          <feTurbulence baseFrequency=".043" numOctaves="2" seed="28" result="campo" />
          <feDisplacementMap in="SourceGraphic" in2="campo" scale="7" />
          <feGaussianBlur stdDeviation="1.05" />
        </filter>
      </defs>
      <g className="gg-fenda-cena" id={id("cena")}>
        <g className="gg-fenda-ceu">
          <ellipse cx="240" cy="220" rx="228" ry="202" fill={url("ceu")} filter={url("deformar")} />
        </g>
        <path className="gg-fenda-linha" d="M240 20 238 94 241 157 239 218 241 294 238 362 237 432" />
        <g className="gg-fenda-abertura">
          <g className="gg-fenda-salto">
            <g className="gg-fenda-respira">
              <g className="gg-fenda-trincas" fill="none">
                {TRINCAS.map((d) => <path key={d} d={d} />)}
              </g>
              <use href={`#${id("rasgo")}`} fill={url("vazio")} stroke="#050505" strokeWidth="14" />
              <g clipPath={url("interior")}>
                <ellipse cx="241" cy="176" rx="110" ry="146" fill={url("luz")} />
                <g className="gg-fenda-nevoa">
                  <ellipse cx="199" cy="256" rx="74" ry="42" fill={url("luz")} opacity=".37" />
                  <ellipse cx="271" cy="321" rx="72" ry="49" fill={url("luz")} opacity=".3" />
                </g>
                {LASCAS.map(([x, y], i) => <circle key={x} className="gg-fenda-poeira" cx={204 + x % 68} cy={y} r={0.55 + i % 3 * 0.38} style={{ animationDelay: `-${i * 0.73}s` }} />)}
              </g>
              <use className="gg-fenda-borda" href={`#${id("rasgo")}`} stroke={url("borda")} fill="none" />
              <use className="gg-fenda-flash" href={`#${id("rasgo")}`} stroke="#fff" fill="none" />
              <g className="gg-fenda-criatura-falha">
                <g className="gg-fenda-criatura">
                  <g filter={url("sombra")}>
                    <path fill={url("corpo")} d="M214 216 C195 236 202 254 193 277 C183 306 199 310 176 342 C206 333 193 365 210 395 C215 371 221 355 230 370 C241 394 221 414 242 430 C233 393 274 375 257 349 C258 334 274 352 282 370 C282 339 268 323 278 305 C291 269 280 236 260 219 Z" />
                    {BRACOS.map(({ d, x, y, a, direita }, i) => <g key={d} stroke="#888" strokeOpacity=".38" strokeWidth="1.2" strokeLinejoin="round" paintOrder="stroke">
                      <path d={d} />
                      <g transform={`translate(${x} ${y}) rotate(${a}) scale(${direita ? -1 : 1} 1)`}>
                        <g className="gg-fenda-garra" style={{ animationDelay: `-${i * 1.37}s` }}>
                          <path d="M7 6 0 8 -10 5 -17 -1 -22 1 -25 7 -24 -1 -19 -7 -10 -4 -15 -10 -21 -12 -27 -7 -24 -15 -18 -18 -7 -11 -9 -18 -15 -23 -21 -20 -17 -27 -11 -25 -2 -17 3 -6 9 -4Z" />
                        </g>
                      </g>
                    </g>)}
                    <path d={COROA} />
                    <path d="M203 155 C211 140 258 133 275 154 C293 177 284 211 272 231 C264 246 248 259 240 270 C225 254 213 253 202 229 C192 210 183 179 203 155Z" />
                    <path className="gg-fenda-fumaca" fill={url("corpo")} d="M223 290 C188 262 213 245 183 231 C216 237 203 262 236 272 C268 287 249 313 281 337 C248 336 235 303 223 290Z" />
                  </g>
                  <g id="ggEntOlhosReact" className="gg-fenda-olhos">
                    <g className="gg-ent-fendas">
                      {OLHOS.map((par, nivel) => <g key={par[0]} className="gg-fenda-par" style={{ "--nivel": nivel } as CSSProperties}>
                        {par.map((d, lado) => <g key={d} className="gg-fenda-olho" style={{ "--ordem": 2 * nivel + lado } as CSSProperties}>
                          <path d={d} fill="#fafafa" />
                        </g>)}
                      </g>)}
                    </g>
                  </g>
                </g>
              </g>
              {LASCAS.map(([x, y], i) => <g key={x} className="gg-fenda-detrito-wrap" transform={`translate(${x} ${y})`}>
                <path className="gg-fenda-lasca" d={i % 2 ? "M-3 -2 4 0 0 5Z" : "M0 -4 3 4 -2 2 -3 -1Z"} style={{
                  "--dx": `${(x < 240 ? -1 : 1) * (16 + i % 5 * 7)}px`,
                  "--duracao": `${8 + i % 5}s`,
                  "--atraso": `-${i * 0.79}s`,
                } as CSSProperties} />
                {i % 2 === 0 && <path className="gg-fenda-falha-lasca" d="M0 -4 3 4 -2 2 -3 -1Z" fill="#ccc" style={{ "--dx": x < 240 ? "-33px" : "33px" } as CSSProperties} />}
              </g>)}
            </g>
          </g>
        </g>
      </g>
      <g className="gg-fenda-fatias">
        {FAIXAS.map((faixa, i) => <use key={faixa} href={`#${id("cena")}`} style={{ clipPath: faixa, transform: `translateX(var(--fenda-faixa-${i}, 0px))` }} />)}
      </g>
    </svg>
  );
}
