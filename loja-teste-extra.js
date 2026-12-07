/**
 * Patch isolado do MODO TESTE para `loja-sw3-teste.html`.
 * Conecta TODOS os sons do site (`sons-teste.js`) aos elementos reais da loja:
 * - Navegação/UI: abas, abrir/fechar modais (#scrim), hover desktop, toasts sucesso/erro.
 * - Missões e Combate: pergaminho abrindo/fechando (.sopen), entregar/aprovar (carimbo hanko),
 *   troca de turno (taiko), turno do Boss (taiko grave + ronco), dano (impacto), cura/chakra.
 * - Loja: comprar (#confirmPreviewBuy -> moedas + selo), guardar no inventário (kunai), cupons.
 * - Spin de Clãs (.kg-ov / #kgReel): cliques de madeira sincronizados em rAF a cada célula + vento + resultado.
 * - Lootbox Eclipse: órbita + chakra hum, flutuação, rachar por toque, segurar p/ carregar, romper + raro.
 * - Mercado Negro: sem botões de luz/som, barra corrigida, nova criatura, 36 frases nas paredes,
 *   tentáculos SVG em todos os cards e Modo Staff completo (CRUD + WebP + prévia ao vivo).
 */
(function () {
  "use strict";

  const FRASES_PADRAO = [
    "ele está vendo", "não vire para trás", "não compre", "a tinta lembra seu nome",
    "não fique parado no escuro", "você não devia estar aqui", "os olhos contam quantas vezes você pisca",
    "algo respirou perto da sua tela", "o preço nunca é só moeda", "a fenda já fechou atrás de você",
    "ninguém sai daqui igual entrou", "não encare o centro por muito tempo", "eles ouviram o seu clique",
    "a sombra atrás do card se mexeu", "seu saldo também tem dono", "não leia o que está borrado",
    "ele conhece a sua voz", "a parede estava vazia há um segundo", "fica mais um pouco no escuro",
    "o abismo guarda recibo de tudo", "há mais olhos do que itens", "você voltou por vontade própria?",
    "não toque no que ainda respira", "a rachadura lembra o caminho de volta", "algo sorriu quando você abriu a loja",
    "as bordas estão mais perto agora", "não confie no número do estoque", "ele espera você soltar o mouse",
    "o silêncio aqui tem peso", "ninguém viu você entrar", "a tinta escorre para cima",
    "feche os olhos antes que ele chegue", "este item escolheu você primeiro", "não responda se ouvir seu nome",
    "o último cliente ainda está aqui", "a escuridão não pisca",
  ];

  const ZONAS = [
    { top: 12, left: 2 }, { top: 14, right: 2 }, { top: 30, left: 1.5 }, { top: 34, right: 1.5 },
    { top: 52, left: 1.5 }, { top: 56, right: 1.5 }, { top: 72, left: 2 }, { top: 76, right: 2 },
  ];

  const TENT_SPECS = [
    { p: "M48 54 C28 38 14 26 4 6 C22 14 38 22 58 44 Z", o: "52px 48px", d: 5.8, a: -7, b: 6, dx: -1, dy: -1 },
    { p: "M292 54 C312 36 326 24 336 6 C318 16 302 24 282 44 Z", o: "288px 48px", d: 6.4, a: -6, b: 8, dx: 1, dy: -1 },
    { p: "M48 366 C26 382 14 396 4 414 C24 404 38 394 58 376 Z", o: "52px 372px", d: 6.9, a: -8, b: 5, dx: -1, dy: 1 },
    { p: "M292 366 C314 382 326 396 336 414 C316 404 302 394 282 376 Z", o: "288px 372px", d: 5.4, a: -5, b: 8, dx: 1, dy: 1 },
    { p: "M42 186 C20 174 8 158 0 138 C16 152 28 160 44 170 Z", o: "42px 178px", d: 7.2, a: -9, b: 7, dx: -1, dy: 0 },
    { p: "M298 232 C320 220 332 204 340 184 C324 198 312 208 296 218 Z", o: "298px 224px", d: 6.1, a: -7, b: 9, dx: 1, dy: 0 },
    { p: "M154 42 C142 22 152 8 168 0 C162 16 164 26 174 42 Z", o: "164px 42px", d: 5.1, a: -10, b: 9, dx: 0, dy: -1 },
    { p: "M186 378 C198 398 188 412 172 420 C178 404 176 394 166 378 Z", o: "176px 378px", d: 5.9, a: -9, b: 10, dx: 0, dy: 1 },
    { p: "M42 286 C18 298 8 318 0 342 C18 326 30 314 44 300 Z", o: "42px 292px", d: 4.8, a: -11, b: 9, dx: -1, dy: 0.4 },
    { p: "M298 124 C322 112 332 92 340 68 C322 84 310 96 296 110 Z", o: "298px 116px", d: 5.3, a: -9, b: 11, dx: 1, dy: -0.4 },
  ];

  const CHAVE_ITENS = "sw3-html-teste-garganta-itens-v1";
  const CHAVE_FRASES = "sw3-html-teste-garganta-frases-v1";
  const CHAVE_ULT_FRASES = "sw3-html-teste-ultimas-frases-v1";

  const sons = () => window.SW3Sons;
  const tocar = (n, o) => window.tocar && window.tocar(n, o);

  function htmlTentaculos(rar) {
    const qtd = rar === "lendario" ? 10 : rar === "epico" ? 8 : rar === "raro" ? 6 : 4;
    return `<div class="sw3t-tent-wrap" aria-hidden="true"><svg viewBox="0 0 340 420" preserveAspectRatio="none" fill="none">${TENT_SPECS.slice(0, qtd)
      .map(
        (t, i) =>
          `<g class="sw3t-tent-react" data-dx="${t.dx}" data-dy="${t.dy}" style="transform-origin:${t.o}"><g class="sw3t-tent-sway" style="transform-origin:${t.o};--a:${t.a}deg;--b:${t.b}deg;animation-duration:${t.d}s;animation-delay:${-i * 0.7}s"><path d="${t.p}" fill="#000000" stroke="rgba(190,196,204,0.52)" stroke-width="1.25"/></g></g>`,
      )
      .join("")}</svg></div>`;
  }

  function svgCriaturaNova() {
    const parts = Array.from({ length: 10 }, (_, i) => {
      const l = 14 + ((i * 8.3) % 74);
      const t = 34 + ((i * 17) % 50);
      return `<span class="sw3t-ent-part" style="left:${l}%;top:${t}%;width:${1.6 + (i % 3) * 0.5}px;height:${1.6 + (i % 3) * 0.5}px;animation-duration:${6 + (i % 4)}s;animation-delay:${-i * 0.8}s"></span>`;
    }).join("");
    return `
      <div class="sw3t-ent-palco" id="sw3tEntPalco">
        <div class="sw3t-ent-nevoa" aria-hidden="true"></div>
        <div class="sw3t-ent-parts" aria-hidden="true">${parts}</div>
        <svg class="gg-entidade-svg" viewBox="0 0 360 220" fill="none">
          <defs>
            <radialGradient id="sw3tHalo" cx="50%" cy="46%" r="44%">
              <stop offset="0%" stop-color="#ffffff" stop-opacity="0.45"/>
              <stop offset="35%" stop-color="#d8dde4" stop-opacity="0.16"/>
              <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
            </radialGradient>
            <filter id="sw3tBloom" x="-60%" y="-80%" width="220%" height="260%">
              <feGaussianBlur stdDeviation="5.5" result="b1"/>
              <feGaussianBlur stdDeviation="1.8" result="b2"/>
              <feMerge><feMergeNode in="b1"/><feMergeNode in="b2"/><feMergeNode in="SourceGraphic"/></feMerge>
            </filter>
          </defs>
          <g>
            <g class="sw3t-fio" style="animation-duration:6.1s"><path d="M138 74 C98 52 62 66 28 42 C56 78 88 76 122 92 Z" fill="#030304" stroke="rgba(185,190,198,0.24)"/></g>
            <g class="sw3t-fio" style="animation-duration:6.8s;animation-delay:-2s"><path d="M222 74 C262 52 298 66 332 42 C304 78 272 76 238 92 Z" fill="#030304" stroke="rgba(185,190,198,0.24)"/></g>
            <g class="sw3t-fio" style="animation-duration:7.4s;animation-delay:-1.2s"><path d="M130 102 C82 96 46 126 16 116 C48 140 86 122 126 124 Z" fill="#020203" stroke="rgba(170,176,184,0.2)"/></g>
            <g class="sw3t-fio" style="animation-duration:5.9s;animation-delay:-3.1s"><path d="M230 102 C278 96 314 126 344 116 C312 140 274 122 234 124 Z" fill="#020203" stroke="rgba(170,176,184,0.2)"/></g>
            <g class="sw3t-fio" style="animation-duration:8s;animation-delay:-0.7s"><path d="M150 48 C126 18 96 24 72 8 C96 34 120 38 142 62 Z" fill="#040405" stroke="rgba(190,195,204,0.22)"/></g>
            <g class="sw3t-fio" style="animation-duration:7.1s;animation-delay:-3.8s"><path d="M210 48 C234 18 264 24 288 8 C264 34 240 38 218 62 Z" fill="#040405" stroke="rgba(190,195,204,0.22)"/></g>
            <g class="sw3t-fio" style="animation-duration:8.6s;animation-delay:-2.4s"><path d="M118 140 C78 150 48 182 20 186 C60 196 90 170 122 162 Z" fill="#010102" stroke="rgba(165,170,178,0.18)"/></g>
            <g class="sw3t-fio" style="animation-duration:7.9s;animation-delay:-0.4s"><path d="M242 140 C282 150 312 182 340 186 C300 196 270 170 238 162 Z" fill="#010102" stroke="rgba(165,170,178,0.18)"/></g>
          </g>
          <path d="M72 220 C76 168 98 134 122 118 C118 76 142 38 180 36 C218 38 242 76 238 118 C262 134 284 168 288 220 Z" fill="#030304" stroke="rgba(215,220,228,0.26)" stroke-width="1.2"/>
          <path d="M180 42 C146 42 124 68 126 102 C128 130 148 156 180 162 C212 156 232 130 234 102 C236 68 214 42 180 42 Z" fill="#010102" stroke="rgba(220,225,232,0.18)"/>
          <ellipse class="sw3t-halo" cx="180" cy="102" rx="78" ry="48" fill="url(#sw3tHalo)"/>
          <g id="ggEntOlhos">
            <g class="gg-ent-olho gg-ent-olho-e" filter="url(#sw3tBloom)">
              <path d="M136 96 L166 102 L169 107 L139 103 Z" fill="#ffffff"/>
              <path d="M144 110 L164 112 L162 115 L142 113 Z" fill="#ffffff" opacity="0.82"/>
            </g>
            <g class="gg-ent-olho gg-ent-olho-d" filter="url(#sw3tBloom)">
              <path d="M224 96 L194 102 L191 107 L221 103 Z" fill="#ffffff"/>
              <path d="M216 110 L196 112 L198 115 L218 113 Z" fill="#ffffff" opacity="0.82"/>
            </g>
            <path d="M180 78 L181.6 88 L180 94 L178.4 88 Z" fill="#ffffff" opacity="0.65" filter="url(#sw3tBloom)"/>
          </g>
        </svg>
      </div>`;
  }

  /* ==================== 1. Barra de Teste + Painel de Sons ==================== */
  function instalarBarraTeste() {
    if (document.getElementById("sw3tBar")) return;
    const bar = document.createElement("div");
    bar.id = "sw3tBar";
    bar.className = "sw3t-bar";
    bar.innerHTML = `
      <span><b>MODO TESTE ISOLADO</b> · loja-sw3-teste.html (noindex · originais intactos)</span>
      <div class="sw3t-bar-btns">
        <button type="button" id="sw3tGoGarganta">👁 Abrir Mercado Negro</button>
        <button type="button" id="sw3tGoLootbox">✦ Testar Lootbox (Eclipse)</button>
        <button type="button" id="sw3tGoAjustes">🔊 Ajustes de Som</button>
        <button type="button" id="sw3tAbrirPainelSons">🎵 Ouvir Todos os Sons</button>
      </div>`;
    document.body.prepend(bar);

    bar.querySelector("#sw3tGoLootbox").onclick = () => abrirLootboxEclipse();
    bar.querySelector("#sw3tAbrirPainelSons").onclick = () => abrirPainelTodosSons();
    bar.querySelector("#sw3tGoAjustes").onclick = () => {
      tocar("aba");
      const btn = document.querySelector('[data-go="ajustes"]');
      if (btn) btn.click();
    };
    bar.querySelector("#sw3tGoGarganta").onclick = () => {
      tocar("garganta-fenda");
      const prevBtn = Array.from(document.querySelectorAll("button")).find((b) =>
        /pré-visualizar loja negra|prévia/i.test(b.textContent || ""),
      );
      if (prevBtn) {
        prevBtn.click();
        return;
      }
      const modoStaff = document.querySelector("#protoBtn, .proto");
      if (modoStaff && modoStaff.getAttribute("aria-pressed") !== "true") modoStaff.click();
      setTimeout(() => {
        const adm = document.querySelector('[data-go="admin"]');
        if (adm) adm.click();
        setTimeout(() => {
          const tabGg = Array.from(document.querySelectorAll("#adminSubnav button")).find((b) =>
            /garganta/i.test(b.textContent || ""),
          );
          if (tabGg) tabGg.click();
          setTimeout(() => {
            const pBtn = Array.from(document.querySelectorAll("#at-garganta button")).find((b) =>
              /pré-visualizar/i.test(b.textContent || ""),
            );
            if (pBtn) pBtn.click();
          }, 90);
        }, 90);
      }, 90);
    };
  }

  function abrirPainelTodosSons() {
    tocar("modal-abrir");
    const grupos = [
      ["Navegação & Interface", [
        ["aba", "Mudar de aba (papel)"],
        ["modal-abrir", "Abrir modal (puf fumaça)"],
        ["modal-fechar", "Fechar modal (papel dobrando)"],
        ["hover", "Hover desktop (madeira)"],
        ["sucesso", "Toast sucesso (sino)"],
        ["erro", "Erro (madeira + grave)"],
      ]],
      ["Missões & Combate", [
        ["pergaminho-abrir", "Pergaminho abrindo"],
        ["pergaminho-fechar", "Pergaminho fechando"],
        ["carimbo", "Carimbo selo (hanko)"],
        ["combate-turno", "Troca de turno (taiko)"],
        ["combate-boss", "Turno do Boss (taiko+ronco)"],
        ["combate-dano", "Dano (impacto seco)"],
        ["combate-cura", "Cura / Chakra (subindo)"],
      ]],
      ["Loja & Spin de Clãs", [
        ["compra", "Comprar (Ryō + selo)"],
        ["inventario", "Guardar no inventário (kunai)"],
        ["cupom", "Resgatar cupom (rasgar + sino)"],
        ["spin-clique", "Spin clique madeira"],
        ["spin-vento", "Spin vento shuriken"],
        ["spin-resultado", "Spin resultado (taiko + sino)"],
        ["spin-resultado-raro", "Spin clã raro (épico + gongo)"],
      ]],
      ["Lootbox & Mercado Negro", [
        ["lootbox-rachar", "Lootbox rachar"],
        ["lootbox-carregar", "Lootbox segurar/carregar"],
        ["lootbox-romper", "Lootbox romper"],
        ["lootbox-romper-raro", "Lootbox raro (taiko+gongo)"],
        ["garganta-fenda", "Fenda crescendo/rangendo"],
        ["garganta-compra", "Compra na Garganta"],
        ["garganta-aba", "Aba na Garganta (papel úmido)"],
      ]],
    ];
    const back = document.createElement("div");
    back.className = "sw3t-modal-back";
    back.innerHTML = `
      <div class="sw3t-modal">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
          <h3 style="margin:0">Todos os Efeitos Sonoros SW3 (Web Audio API · 0 KB)</h3>
          <button type="button" id="sw3tClSnd">✕</button>
        </div>
        <p style="margin:0 0 14px;font-size:12px;color:#ccc">Todos estes sons também tocam automaticamente ao usar a loja (abrir pergaminhos, comprar, girar clã, combate, modais, abas, etc.).</p>
        ${grupos.map(([t, list]) => `
          <div style="margin-bottom:14px">
            <div style="font-size:11px;letter-spacing:0.14em;color:#f4a261;margin-bottom:6px;text-transform:uppercase">${t}</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px">
              ${list.map(([id, lbl]) => `<button type="button" data-play="${id}" style="text-transform:none;font-size:12px">${lbl}</button>`).join("")}
            </div>
          </div>`).join("")}
      </div>`;
    document.body.appendChild(back);
    back.querySelector("#sw3tClSnd").onclick = () => { tocar("modal-fechar"); back.remove(); };
    back.onclick = (e) => { if (e.target === back) { tocar("modal-fechar"); back.remove(); } };
    back.querySelectorAll("[data-play]").forEach((b) => {
      b.onclick = () => tocar(b.dataset.play, b.dataset.play === "lootbox-rachar" ? { intensidade: 2 } : undefined);
    });
  }

  /* ==================== 2. TODOS os Sons Conectados aos Eventos Reais ==================== */
  let spinRaf = 0;
  function acompanharCliquesRoleta(reelEl) {
    if (spinRaf) cancelAnimationFrame(spinRaf);
    const ALTURA = 76;
    let ultimaCel = -1;
    const inicio = performance.now();
    const tick = () => {
      if (!reelEl || !reelEl.isConnected || performance.now() - inicio > 4600) {
        spinRaf = 0;
        return;
      }
      const tr = getComputedStyle(reelEl).transform;
      if (tr && tr !== "none") {
        let ty = 0;
        try {
          const m = new DOMMatrix(tr);
          ty = Math.abs(m.m42);
        } catch {
          const parts = tr.match(/matrix\(([^)]+)\)/);
          if (parts) ty = Math.abs(parseFloat(parts[1].split(",")[5]) || 0);
        }
        const cel = Math.floor((ty + ALTURA * 0.5) / ALTURA);
        if (cel !== ultimaCel) {
          ultimaCel = cel;
          const prog = Math.min(1, (performance.now() - inicio) / 4200);
          tocar("spin-clique", { intensidade: 1 - prog * 0.7 });
        }
      }
      spinRaf = requestAnimationFrame(tick);
    };
    spinRaf = requestAnimationFrame(tick);
  }

  function instalarSonsSite() {
    // 2.1 Cliques diretos em toda a interface
    document.addEventListener(
      "click",
      (e) => {
        const raw = e.target;
        const el = raw && raw.closest ? raw.closest("a, button, [data-card-ms]") : null;
        if (!el) return;
        const txt = (el.textContent || "").toLowerCase();
        const naGarganta = document.documentElement.getAttribute("data-garganta") === "ativo";

        // Fenda dimensional da Garganta
        if (el.id === "ggFendaBtn") {
          tocar("garganta-fenda");
          return;
        }

        // Pergaminho de missão: abrir / fechar / aceitar / entregar
        if (el.matches("[data-open-ms]") || (el.matches("[data-card-ms]") && !raw.closest("button,a"))) {
          tocar("pergaminho-abrir");
          return;
        }
        if (el.matches("[data-so-close], .sopen-x, .sopen-back")) {
          tocar("pergaminho-fechar");
          return;
        }
        if (el.matches("[data-accept-ms], [data-so-accept], [data-mis-aprovar], [data-stf-note-st='feito']")) {
          tocar("carimbo");
          return;
        }

        // Compra na Loja normal (#confirmPreviewBuy)
        if (el.id === "confirmPreviewBuy") {
          if (el.disabled) {
            tocar("erro");
          } else {
            tocar("compra");
            setTimeout(() => tocar("inventario"), 340);
          }
          return;
        }
        if (/guardar no inventário/.test(txt)) {
          tocar("inventario");
          return;
        }

        // Compra no Mercado Negro
        if (naGarganta && /selar pacto|ofertar/.test(txt)) {
          tocar("garganta-compra");
          return;
        }

        // Spin de Clãs (#kgGirar)
        if (el.id === "kgGirar" && !el.disabled) {
          tocar("spin-vento");
          setTimeout(() => {
            const reel = document.getElementById("kgReel");
            if (reel) acompanharCliquesRoleta(reel);
          }, 30);
          return;
        }

        // Combate: turno, Boss, dano, cura/chakra
        if (el.matches("[data-stf-ate-boss]")) {
          tocar("combate-boss");
          return;
        }
        if (el.matches("[data-stf-passo], [data-stf-ir-vez]")) {
          setTimeout(() => {
            const bossVez = Boolean(
              document.querySelector(".stf-carta.boss-c.atual, .raid-boss-card.navez"),
            );
            tocar(bossVez ? "combate-boss" : "combate-turno");
          }, 30);
          return;
        }
        if (el.matches("[data-stf-boss='dano'], [data-stf-lote='dano'], [data-stf-lote='gasto']")) {
          tocar("combate-dano");
          return;
        }
        if (el.matches("[data-stf-boss='cura'], [data-stf-lote='cura'], [data-stf-lote='chakra'], [data-stf-lote='escudo']")) {
          tocar("combate-cura");
          return;
        }
        if (el.dataset && el.dataset.stfInd) {
          const tipo = el.dataset.stfInd.split(":")[1];
          tocar(tipo === "dano" || tipo === "gasto" ? "combate-dano" : "combate-cura");
          return;
        }

        // Cupons
        if (/cupom|resgatar código|aplicar código/.test(txt)) {
          tocar("cupom");
          return;
        }

        // Mudar de aba
        if (el.matches("[data-go], .tabs button, .dnav a, .tabbar a, #adminSubnav button, #tecTabs button")) {
          tocar(naGarganta ? "garganta-aba" : "aba");
          return;
        }
      },
      true,
    );

    // 2.2 Submit de formulários (relato de missão = carimbo hanko; cupom = papel rasgando + sino)
    document.addEventListener(
      "submit",
      (e) => {
        const f = e.target;
        if (!f || !f.id) return;
        if (f.id === "fEntregaMis" || /missao|relato/i.test(f.id)) {
          tocar("carimbo");
        } else if (/cupom|codigo/i.test(f.id)) {
          tocar("cupom");
        }
      },
      true,
    );

    // 2.3 Hover sutil de madeira SÓ no desktop (nunca no toque)
    document.addEventListener(
      "pointerenter",
      (e) => {
        if (e.pointerType !== "mouse") return;
        const el =
          e.target && e.target.closest
            ? e.target.closest(".btn, .dnav a, .tabs button, .card, .mscroll-open, .stf-btn")
            : null;
        if (el && sons()) sons().tocarHover();
      },
      true,
    );

    // 2.4 Abrir e fechar modais (#scrim / openSheet / closeSheet)
    const scrim = document.getElementById("scrim");
    if (scrim) {
      let estavaAberto = !scrim.classList.contains("off");
      new MutationObserver(() => {
        const abertoAgora = !scrim.classList.contains("off");
        if (abertoAgora && !estavaAberto) {
          tocar("modal-abrir");
        } else if (!abertoAgora && estavaAberto) {
          tocar("modal-fechar");
        }
        estavaAberto = abertoAgora;
      }).observe(scrim, { attributes: true, attributeFilter: ["class"] });
    }

    // 2.5 Observa pergaminhos (.sopen) e Spin de Clãs (.kg-ov) adicionados/removidos no body
    new MutationObserver((muts) => {
      for (const m of muts) {
        m.addedNodes.forEach((n) => {
          if (!(n instanceof HTMLElement)) return;
          if (n.classList.contains("sopen")) {
            tocar("pergaminho-abrir");
          } else if (n.classList.contains("kg-ov")) {
            tocar("pergaminho-abrir");
            // Observa revelação do resultado do Spin de Clãs
            const scr = n.querySelector(".kg-scroll");
            if (scr) {
              new MutationObserver(() => {
                if (scr.classList.contains("revelou")) {
                  const rarTxt = (n.querySelector(".kg-rar")?.textContent || "").toLowerCase();
                  const ehRaro = /épico|epico|lendário|lendario|raro/.test(rarTxt);
                  tocar(ehRaro ? "spin-resultado-raro" : "spin-resultado");
                }
              }).observe(scr, { attributes: true, attributeFilter: ["class"] });
            }
          }
        });
        m.removedNodes.forEach((n) => {
          if (!(n instanceof HTMLElement)) return;
          if (n.classList.contains("sopen") || n.classList.contains("kg-ov")) {
            tocar("pergaminho-fechar");
          }
        });
      }
    }).observe(document.body, { childList: true });

    // 2.6 Toast de sucesso / erro
    const toast = document.getElementById("toast");
    if (toast) {
      new MutationObserver(() => {
        if (toast.classList.contains("on")) {
          tocar(toast.classList.contains("err") ? "erro" : "sucesso");
        }
      }).observe(toast, { attributes: true, attributeFilter: ["class"] });
    }
  }

  /* ==================== 3. Painel de Controles de Som em Ajustes ==================== */
  function montarAjustesSom() {
    const host = document.getElementById("p-ajustes");
    if (!host || document.getElementById("sw3tSomAjustes")) return;
    const S = sons();
    if (!S) return;
    const p = S.obterPrefs();
    const box = document.createElement("div");
    box.id = "sw3tSomAjustes";
    box.className = "panel sw3t-som-box";
    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
        <div>
          <h2 style="margin:0">Efeitos Sonoros (SW3)</h2>
          <p class="note-s" style="margin:4px 0 0">Sons originais no estilo ninja. O controle do Mercado Negro fica somente aqui.</p>
        </div>
        <button type="button" class="btn sm" id="sw3tBtnMudo">${p.mudo ? "Som mudo" : "Som ligado"}</button>
      </div>
      <div class="sw3t-som-linha">
        <header><span>Volume geral</span><b id="sw3tValGeral">${Math.round(p.geral * 100)}%</b></header>
        <div class="sw3t-som-ctrl">
          <input type="range" id="sw3tRanGeral" min="0" max="100" value="${Math.round(p.geral * 100)}">
        </div>
      </div>
      <div class="sw3t-som-linha">
        <header><span>Interface (abas, modais, avisos)</span><b id="sw3tValUi">${Math.round(p.interface * 100)}%</b></header>
        <div class="sw3t-som-ctrl">
          <input type="range" id="sw3tRanUi" min="0" max="100" value="${Math.round(p.interface * 100)}">
          <button type="button" class="btn sec sm" data-test-cat="interface">Testar</button>
        </div>
      </div>
      <div class="sw3t-som-linha">
        <header><span>Efeitos (loja, lootbox, spin, combate, missões)</span><b id="sw3tValFx">${Math.round(p.efeitos * 100)}%</b></header>
        <div class="sw3t-som-ctrl">
          <input type="range" id="sw3tRanFx" min="0" max="100" value="${Math.round(p.efeitos * 100)}">
          <button type="button" class="btn sec sm" data-test-cat="efeitos">Testar</button>
        </div>
      </div>
      <div class="sw3t-som-linha">
        <header><span>Ambiente (Mercado Negro)</span><b id="sw3tValAmb">${Math.round(p.ambiente * 100)}%</b></header>
        <div class="sw3t-som-ctrl">
          <input type="range" id="sw3tRanAmb" min="0" max="100" value="${Math.round(p.ambiente * 100)}">
          <button type="button" class="btn sec sm" data-test-cat="ambiente">Testar</button>
        </div>
      </div>`;
    const wrap = document.getElementById("ajustesWrap");
    if (wrap) wrap.after(box);
    else host.appendChild(box);

    const bind = (id, key, lbl) => {
      const inp = box.querySelector(id);
      const out = box.querySelector(lbl);
      inp.oninput = () => {
        const v = Number(inp.value) / 100;
        out.textContent = `${inp.value}%`;
        S.salvarPrefs({ [key]: v });
      };
    };
    bind("#sw3tRanGeral", "geral", "#sw3tValGeral");
    bind("#sw3tRanUi", "interface", "#sw3tValUi");
    bind("#sw3tRanFx", "efeitos", "#sw3tValFx");
    bind("#sw3tRanAmb", "ambiente", "#sw3tValAmb");

    const btnMudo = box.querySelector("#sw3tBtnMudo");
    btnMudo.onclick = () => {
      const prox = S.salvarPrefs({ mudo: !S.obterPrefs().mudo });
      btnMudo.textContent = prox.mudo ? "Som mudo" : "Som ligado";
      if (!prox.mudo) tocar("sucesso");
    };
    box.querySelectorAll("[data-test-cat]").forEach((b) => {
      b.onclick = () => {
        if (S.obterPrefs().mudo) {
          S.salvarPrefs({ mudo: false });
          btnMudo.textContent = "Som ligado";
        }
        S.testar(b.dataset.testCat);
      };
    });
  }

  /* ==================== 4. Frases Dinâmicas nas Paredes ==================== */
  let paredesTimer = null;
  function lerFrasesPool() {
    let custom = [];
    try {
      const r = localStorage.getItem(CHAVE_FRASES);
      if (r) custom = JSON.parse(r);
    } catch { /* ignore */ }
    return [...new Set([...(Array.isArray(custom) ? custom : []), ...FRASES_PADRAO])];
  }

  function montarParedes(ativo) {
    let layer = document.getElementById("sw3tParedes");
    if (!ativo) {
      if (layer) layer.remove();
      if (paredesTimer) clearInterval(paredesTimer);
      paredesTimer = null;
      if (sons()) sons().pararAmbienteGarganta();
      return;
    }
    if (sons()) sons().iniciarAmbienteGarganta();
    if (layer) return;
    layer = document.createElement("div");
    layer.id = "sw3tParedes";
    layer.className = "sw3t-paredes";
    layer.setAttribute("aria-hidden", "true");
    document.body.appendChild(layer);

    const pool = lerFrasesPool();
    let ult = [];
    try {
      const r = localStorage.getItem(CHAVE_ULT_FRASES);
      if (r) ult = JSON.parse(r);
    } catch { /* ignore */ }
    const ultSet = new Set(Array.isArray(ult) ? ult : []);
    const frescas = pool.filter((f) => !ultSet.has(f)).sort(() => Math.random() - 0.5);
    const resto = pool.filter((f) => ultSet.has(f)).sort(() => Math.random() - 0.5);
    const qtd = window.innerWidth < 720 ? 4 : 6;
    const escolhidas = [...frescas, ...resto].slice(0, qtd);
    try {
      localStorage.setItem(CHAVE_ULT_FRASES, JSON.stringify(escolhidas));
    } catch { /* ignore */ }

    const zonas = [...ZONAS].sort(() => Math.random() - 0.5).slice(0, escolhidas.length);
    layer.innerHTML = escolhidas
      .map((txt, i) => {
        const z = zonas[i];
        const rot = ((Math.random() - 0.5) * 18).toFixed(1);
        const op = (0.32 + Math.random() * 0.28).toFixed(2);
        return `<span class="sw3t-parede-txt" style="top:${z.top}%;${z.left !== undefined ? `left:${z.left}%` : `right:${z.right}%`};--r:${rot}deg;--o:${op};animation-delay:${i * 220}ms">${txt}</span>`;
      })
      .join("");

    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      paredesTimer = setInterval(() => {
        if (document.hidden || !layer.isConnected) return;
        const spans = layer.querySelectorAll(".sw3t-parede-txt");
        if (!spans.length) return;
        const alvo = spans[Math.floor(Math.random() * spans.length)];
        alvo.classList.add("is-out");
        setTimeout(() => {
          const p = lerFrasesPool();
          alvo.textContent = p[Math.floor(Math.random() * p.length)];
          alvo.classList.remove("is-out");
        }, 1250);
      }, 8500);
    }
  }

  /* ==================== 5. Upgrade do Mercado Negro + Modo Staff ==================== */
  let idleTimerEnt = null;
  function lerItensExtras() {
    try {
      const r = localStorage.getItem(CHAVE_ITENS);
      return r ? JSON.parse(r) : [];
    } catch {
      return [];
    }
  }
  function salvarItensExtras(arr) {
    try {
      localStorage.setItem(CHAVE_ITENS, JSON.stringify(arr));
    } catch { /* ignore */ }
  }

  function aprimorarMercadoNegro() {
    const wrap = document.getElementById("lojaNegraWrap");
    if (!wrap || wrap.classList.contains("hidden")) return;
    document.documentElement.removeAttribute("data-garganta-luz");

    wrap.querySelectorAll("#ggBtnLuz, #ggBtnSom, .gg-btn-luz, .gg-btn-som").forEach((b) => b.remove());

    const entBtn = wrap.querySelector("#ggEntBtn");
    if (entBtn && !entBtn.dataset.sw3tNew) {
      entBtn.dataset.sw3tNew = "1";
      entBtn.innerHTML = svgCriaturaNova();
      const palco = entBtn.querySelector("#sw3tEntPalco");
      const resetIdle = () => {
        if (palco) palco.classList.remove("is-aprox");
        if (idleTimerEnt) clearTimeout(idleTimerEnt);
        idleTimerEnt = setTimeout(() => {
          if (palco && !document.hidden) palco.classList.add("is-aprox");
        }, 11000);
      };
      resetIdle();
      window.addEventListener("pointermove", resetIdle, { passive: true });
    }

    const root = wrap.querySelector("#ggLojaRoot");
    if (root && !root.querySelector("#sw3tStaffTb")) {
      const tb = document.createElement("div");
      tb.id = "sw3tStaffTb";
      tb.className = "sw3t-staff-tb";
      tb.innerHTML = `
        <div><strong>MODO STAFF · MERCADO NEGRO (TESTE)</strong><br><small>Crie itens (WebP, S Ryō/S Token, recompensa, prévia com tentáculos) e gerencie frases nas paredes.</small></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="prim" id="sw3tBtnCriarItem">+ Criar item</button>
          <button type="button" id="sw3tBtnFrases">✎ Frases nas paredes</button>
        </div>`;
      const secH = root.querySelector(".gg-sec-h");
      if (secH) secH.before(tb);
      else root.prepend(tb);

      tb.querySelector("#sw3tBtnCriarItem").onclick = () => abrirModalItem(null);
      tb.querySelector("#sw3tBtnFrases").onclick = () => abrirModalFrases();
    }

    const extras = lerItensExtras().filter((x) => !x.arquivado);
    let grid = wrap.querySelector(".gg-grid");
    if (!grid && extras.length > 0) {
      const vazio = wrap.querySelector(".gg-vazio");
      if (vazio) vazio.remove();
      const box = document.createElement("div");
      box.className = "gg-grid";
      root.appendChild(box);
      grid = box;
    }

    if (grid) {
      grid.querySelectorAll("[data-sw3t-extra]").forEach((n) => n.remove());
      extras.forEach((it) => {
        const card = document.createElement("div");
        card.className = `gg-card gg-card-vivo gg-ef-${it.efeito || "borrado"}`;
        card.dataset.sw3tExtra = String(it.id);
        card.dataset.ggRaridade = it.raridade || "epico";
        card.innerHTML = `
          <div class="gg-card-topo">
            <span class="gg-card-rar">${(it.raridade || "epico").toUpperCase()}</span>
            <span class="gg-card-anomalia">${it.categoria || "Mercado Negro"}${it.podeRecompensa ? " · ✦ RECOMPENSA" : ""}</span>
          </div>
          <div class="gg-card-midia">${it.img ? `<img src="${it.img}" alt="${it.nome}" class="gg-card-img">` : `<div class="gg-card-sigilo"><svg viewBox="0 0 80 80" fill="none"><path d="M40 6 L48 24 L42 36 L58 46 L45 60 L40 74 L33 58 L20 46 L36 34 L30 22 Z" fill="#000" stroke="#fff" stroke-width="2"/><path d="M24 40 Q40 29 56 40 Q40 51 24 40 Z" fill="#fff"/><circle cx="40" cy="40" r="5" fill="#000"/></svg></div>`}</div>
          <div class="gg-card-corpo">
            <h3 class="gg-card-nome">${it.nome}</h3>
            <p class="gg-card-desc">${it.desc || "Sem registro."}</p>
          </div>
          <div class="gg-card-rodape">
            <span class="gg-card-preco">${it.precoRyo ? `${it.precoRyo} S Ryō` : ""}${it.precoRyo && it.precoTok ? " + " : ""}${it.precoTok ? `${it.precoTok} S Token` : ""}</span>
            <span class="gg-card-stk">${it.estoque === null ? "∞ no vazio" : `Restam ${it.estoque}`}</span>
          </div>
          <div class="sw3t-card-stf">
            <button type="button" data-ac="edit">Editar</button>
            <button type="button" data-ac="dup">Duplicar</button>
            <button type="button" data-ac="arq">Arquivar</button>
          </div>`;
        card.querySelector('[data-ac="edit"]').onclick = (e) => { e.stopPropagation(); abrirModalItem(it, false); };
        card.querySelector('[data-ac="dup"]').onclick = (e) => { e.stopPropagation(); abrirModalItem(it, true); };
        card.querySelector('[data-ac="arq"]').onclick = (e) => {
          e.stopPropagation();
          if (!confirm(`Arquivar "${it.nome}"? Não quebra o inventário de quem já comprou.`)) return;
          salvarItensExtras(lerItensExtras().map((x) => (x.id === it.id ? { ...x, arquivado: true } : x)));
          aprimorarMercadoNegro();
        };
        grid.prepend(card);
      });

      const io = typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver((ents) => {
            ents.forEach((en) => en.target.classList.toggle("is-off", !en.isIntersecting));
          })
        : null;

      grid.querySelectorAll(".gg-card").forEach((card) => {
        if (card.querySelector(".sw3t-tent-wrap")) return;
        const rar = card.dataset.ggRaridade || "epico";
        card.insertAdjacentHTML("afterbegin", htmlTentaculos(rar));
        const tw = card.querySelector(".sw3t-tent-wrap");
        if (io && tw) io.observe(tw);
        card.addEventListener("pointermove", (ev) => {
          const r = card.getBoundingClientRect();
          const nx = ((ev.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2;
          const ny = ((ev.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2;
          tw.querySelectorAll(".sw3t-tent-react").forEach((g) => {
            const dx = Number(g.dataset.dx || 0);
            const dy = Number(g.dataset.dy || 0);
            const al = dx * nx + dy * ny;
            g.style.transform = al > 0
              ? `translate(${(nx * 7 * al).toFixed(1)}px,${(ny * 7 * al).toFixed(1)}px) scale(${(1 + 0.14 * al).toFixed(2)})`
              : `scale(${(1 + 0.06 * al).toFixed(2)})`;
          });
        });
        card.addEventListener("pointerleave", () => {
          tw.querySelectorAll(".sw3t-tent-react").forEach((g) => { g.style.transform = ""; });
        });
      });
    }
  }

  function converterWebp(file) {
    return new Promise((resolve, reject) => {
      const u = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(u);
        const sc = Math.min(1, 800 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const cv = document.createElement("canvas");
        cv.width = Math.max(1, Math.round(img.naturalWidth * sc));
        cv.height = Math.max(1, Math.round(img.naturalHeight * sc));
        cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
        resolve(cv.toDataURL("image/webp", 0.84));
      };
      img.onerror = () => { URL.revokeObjectURL(u); reject(new Error("Imagem inválida")); };
      img.src = u;
    });
  }

  function abrirModalItem(item, dup) {
    tocar("modal-abrir");
    const back = document.createElement("div");
    back.className = "sw3t-modal-back";
    const ini = item || { nome: "", desc: "", categoria: "Mercado Negro", raridade: "epico", precoRyo: 666, precoTok: 0, estoque: 3, limite: "", validaAte: "", podeRecompensa: true, efeito: "borrado", img: "" };
    let imgAtual = ini.img || "";

    back.innerHTML = `
      <div class="sw3t-modal">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
          <h3 style="margin:0">${item && !dup ? "Editar Item da Garganta" : "Criar Item da Garganta (Modo Staff)"}</h3>
          <button type="button" id="sw3tCloseEd">✕</button>
        </div>
        <div class="sw3t-ed-grid">
          <form id="sw3tEdForm" style="display:grid;gap:10px">
            <label>Nome *<input name="nome" required maxlength="80" value="${dup ? `${ini.nome} (cópia)` : ini.nome}"></label>
            <label>Descrição / Lore<textarea name="desc" rows="3" maxlength="500">${ini.desc || ""}</textarea></label>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <label>Categoria<select name="categoria"><option>Mercado Negro</option><option>Genética</option><option>Espada</option><option>Armas Ninjas</option><option>Arte Sábia</option><option>Upgrades</option></select></label>
              <label>Raridade<select name="raridade"><option value="comum">Comum (4 tentáculos)</option><option value="raro">Raro (6 tentáculos)</option><option value="epico">Épico (8 tentáculos)</option><option value="lendario">Lendário (10 tentáculos)</option></select></label>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <label>Preço S Ryō<input type="number" name="precoRyo" min="0" value="${ini.precoRyo ?? 666}"></label>
              <label>Preço S Token<input type="number" name="precoTok" min="0" value="${ini.precoTok ?? 0}"></label>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <label>Estoque (vazio = ilimitado)<input type="number" name="estoque" min="0" value="${ini.estoque ?? ""}" placeholder="∞"></label>
              <label>Limite por player<input type="number" name="limite" min="1" value="${ini.limite ?? ""}" placeholder="Livre"></label>
            </div>
            <label>Imagem (convertida p/ WebP e redimensionada)<input type="file" id="sw3tFileImg" accept="image/*"></label>
            <label style="display:flex;align-items:center;gap:8px"><input type="checkbox" name="podeRecompensa" style="width:auto" ${ini.podeRecompensa ? "checked" : ""}> Pode ser usado como recompensa (lootbox, cupons, missões, eventos)</label>
            <div style="display:flex;justify-content:flex-end;gap:8px">
              <button type="button" id="sw3tCancelEd">Cancelar</button>
              <button type="submit" class="prim">Salvar no teste</button>
            </div>
          </form>
          <div>
            <p style="margin:0 0 12px;font-size:11px;color:#aaa">PRÉ-VISUALIZAÇÃO AO VIVO (COM TENTÁCULOS):</p>
            <div id="sw3tLivePrev" style="padding:22px 18px"></div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(back);

    const form = back.querySelector("#sw3tEdForm");
    form.categoria.value = ini.categoria || "Mercado Negro";
    form.raridade.value = ini.raridade || "epico";

    const renderPrev = () => {
      const rar = form.raridade.value;
      const nome = form.nome.value.trim() || "Objeto Sem Nome";
      const desc = form.desc.value.trim() || "Lore sombria do item aparece aqui...";
      const ryo = Number(form.precoRyo.value) || 0;
      const tok = Number(form.precoTok.value) || 0;
      const est = form.estoque.value === "" ? "∞ no vazio" : `Restam ${form.estoque.value}`;
      back.querySelector("#sw3tLivePrev").innerHTML = `
        <div class="gg-card gg-card-vivo" style="position:relative">
          ${htmlTentaculos(rar)}
          <div class="gg-card-topo"><span class="gg-card-rar">${rar.toUpperCase()}</span><span class="gg-card-anomalia">${form.categoria.value}</span></div>
          <div class="gg-card-midia">${imgAtual ? `<img src="${imgAtual}" class="gg-card-img" alt="">` : `<div class="gg-card-sigilo"><svg viewBox="0 0 80 80" fill="none"><path d="M40 6 L48 24 L42 36 L58 46 L45 60 L40 74 L33 58 L20 46 L36 34 L30 22 Z" fill="#000" stroke="#fff" stroke-width="2"/><path d="M24 40 Q40 29 56 40 Q40 51 24 40 Z" fill="#fff"/><circle cx="40" cy="40" r="5" fill="#000"/></svg></div>`}</div>
          <div class="gg-card-corpo"><h3 class="gg-card-nome">${nome}</h3><p class="gg-card-desc">${desc}</p></div>
          <div class="gg-card-rodape"><span class="gg-card-preco">${ryo ? `${ryo} S Ryō` : ""}${ryo && tok ? " + " : ""}${tok ? `${tok} S Token` : (!ryo ? "0 S Ryō" : "")}</span><span class="gg-card-stk">${est}</span></div>
        </div>`;
    };
    renderPrev();
    form.addEventListener("input", renderPrev);
    form.addEventListener("change", renderPrev);

    back.querySelector("#sw3tFileImg").onchange = async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        imgAtual = await converterWebp(f);
        tocar("sucesso");
        renderPrev();
      } catch {
        tocar("erro");
      }
    };

    const fechar = () => { tocar("modal-fechar"); back.remove(); };
    back.querySelector("#sw3tCloseEd").onclick = fechar;
    back.querySelector("#sw3tCancelEd").onclick = fechar;
    form.onsubmit = (e) => {
      e.preventDefault();
      const novo = {
        id: item && !dup ? item.id : Date.now(),
        nome: form.nome.value.trim(),
        desc: form.desc.value.trim(),
        categoria: form.categoria.value,
        raridade: form.raridade.value,
        precoRyo: Number(form.precoRyo.value) || 0,
        precoTok: Number(form.precoTok.value) || 0,
        estoque: form.estoque.value === "" ? null : Number(form.estoque.value),
        limite: form.limite.value === "" ? null : Number(form.limite.value),
        podeRecompensa: form.podeRecompensa.checked,
        efeito: "borrado",
        img: imgAtual,
        arquivado: false,
      };
      const atuais = lerItensExtras();
      const prox = item && !dup ? atuais.map((x) => (x.id === item.id ? novo : x)) : [novo, ...atuais];
      salvarItensExtras(prox);
      tocar("carimbo");
      back.remove();
      aprimorarMercadoNegro();
    };
  }

  function abrirModalFrases() {
    tocar("modal-abrir");
    const back = document.createElement("div");
    back.className = "sw3t-modal-back";
    const render = () => {
      let custom = [];
      try { custom = JSON.parse(localStorage.getItem(CHAVE_FRASES) || "[]"); } catch { custom = []; }
      back.innerHTML = `
        <div class="sw3t-modal" style="max-width:580px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
            <h3 style="margin:0">Frases nas Paredes (${FRASES_PADRAO.length + custom.length})</h3>
            <button type="button" id="sw3tClFr">✕</button>
          </div>
          <div style="display:flex;gap:8px;margin-bottom:12px">
            <input id="sw3tNewFr" maxlength="90" placeholder="ex.: ele já ouviu seu clique">
            <button type="button" class="prim" id="sw3tAddFr">+ Adicionar</button>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px">${custom.map((f) => `<span style="padding:4px 8px;border:1px solid #d95b62;font-size:11px">${f} <a href="#" data-rm="${f}" style="color:#ff9ba0">✕</a></span>`).join("")}${FRASES_PADRAO.map((f) => `<span style="padding:4px 8px;border:1px solid rgba(255,255,255,0.2);font-size:11px;color:#bbb">${f}</span>`).join("")}</div>
        </div>`;
      back.querySelector("#sw3tClFr").onclick = () => { tocar("modal-fechar"); back.remove(); };
      back.querySelector("#sw3tAddFr").onclick = () => {
        const v = back.querySelector("#sw3tNewFr").value.trim().toLowerCase();
        if (v.length < 3) return tocar("erro");
        localStorage.setItem(CHAVE_FRASES, JSON.stringify([...new Set([v, ...custom])]));
        tocar("carimbo");
        render();
      };
      back.querySelectorAll("[data-rm]").forEach((a) => {
        a.onclick = (e) => {
          e.preventDefault();
          localStorage.setItem(CHAVE_FRASES, JSON.stringify(custom.filter((x) => x !== a.dataset.rm)));
          render();
        };
      });
    };
    render();
    document.body.appendChild(back);
  }

  /* ==================== 6. Lootbox Eclipse Interativa (toque + segurar + sons) ==================== */
  function abrirLootboxEclipse() {
    tocar("modal-abrir");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const premios = [
      { nome: "1.500 S Ryō", rar: "comum", cor: [245, 241, 230], desc: "Moeda principal já creditada." },
      { nome: "2.500 XP", rar: "raro", cor: [80, 160, 255], desc: "Experiência ninja somada." },
      { nome: "Pergaminho KKG", rar: "epico", cor: [176, 112, 255], desc: "Item raro entregue pela staff." },
      { nome: "12 S Token", rar: "raro", cor: [80, 160, 255], desc: "Moeda especial do SW3." },
      { nome: "Sharingan Desperto", rar: "lendario", cor: [255, 178, 56], desc: "Prêmio Lendário! Aviso enviado à staff." },
    ];

    const root = document.createElement("div");
    root.className = "sw3t-lbx";
    root.innerHTML = `
      <div class="sw3t-lbx-pedra"></div>
      <canvas class="sw3t-lbx-cv"></canvas>
      <div class="sw3t-lbx-ui">
        <header>
          <p style="margin:0;font-size:12px;letter-spacing:0.2em;opacity:0.75">LOOTBOX · ECLIPSE</p>
          <h2 style="margin:4px 0">Orbes de LOOT (5 Esferas)</h2>
          <small id="sw3tLbxDica">${reduced ? "Toque numa esfera para revelar" : "Toque para pular a órbita · depois toque 3× ou segure"}</small>
        </header>
        <footer style="display:flex;justify-content:center;gap:10px">
          <button type="button" class="btn sm" id="sw3tLbxAll">Revelar tudo</button>
          <button type="button" class="btn sec sm" id="sw3tLbxClose">Fechar</button>
        </footer>
      </div>`;
    document.body.appendChild(root);

    const cv = root.querySelector(".sw3t-lbx-cv");
    const ctx = cv.getContext("2d");
    let w = window.innerWidth, h = window.innerHeight;
    const resize = () => { w = window.innerWidth; h = window.innerHeight; cv.width = w; cv.height = h; };
    resize();

    const cx = w / 2, cy = h / 2;
    const R = Math.min(w, h) * 0.28;
    const esfs = premios.map((pr, i) => {
      const ang = (i / premios.length) * Math.PI * 2 - Math.PI / 2;
      const d = Math.max(76, Math.min(110, Math.min(w, h) * 0.16));
      const fx = cx + Math.cos(ang) * R * (i % 2 ? 0.92 : 1.08);
      const fy = cy + Math.sin(ang) * R * 0.82;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sw3t-lbx-esf";
      btn.style.width = `${d}px`;
      btn.style.height = `${d}px`;
      btn.style.setProperty("--c", `rgb(${pr.cor.join(",")})`);
      btn.innerHTML = `<span class="sw3t-lbx-coroa"></span><span class="sw3t-lbx-nuc"><svg viewBox="0 0 100 100"></svg></span>`;
      root.appendChild(btn);
      return { pr, i, d, fx, fy, x: cx, y: cy, toques: 0, aberta: false, btn, fase: i * 1.3, seg: false, segIni: 0, carga: 0, ultSomC: 0 };
    });

    const parts = Array.from({ length: 42 }, () => ({ x: Math.random() * w, y: Math.random() * h, vy: -(8 + Math.random() * 14) }));
    const frags = [];
    let pular = reduced;
    let pronto = reduced;
    const t0 = performance.now();
    let raf = 0;

    if (!reduced && sons()) sons().iniciarOrbita();
    else if (sons()) sons().iniciarFlutua();

    const revelarEsf = (e) => {
      if (e.aberta) return;
      e.aberta = true;
      e.btn.remove();
      const raro = e.pr.rar === "epico" || e.pr.rar === "lendario";
      tocar(raro ? "lootbox-romper-raro" : "lootbox-romper");
      try { navigator.vibrate && navigator.vibrate(raro ? [40, 30, 80] : 40); } catch { /* ignore */ }
      for (let k = 0; k < (raro ? 24 : 14); k++) {
        const a = Math.random() * Math.PI * 2;
        const v = 140 + Math.random() * 340;
        frags.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, cor: e.pr.cor, vida: 0.9, t: 0 });
      }
      const card = document.createElement("button");
      card.type = "button";
      card.className = "sw3t-lbx-card";
      card.style.left = `${e.fx}px`;
      card.style.top = `${e.fy}px`;
      card.style.setProperty("--c", `rgb(${e.pr.cor.join(",")})`);
      let virado = false;
      const drawCard = () => {
        card.innerHTML = virado ? `<small>${e.pr.desc}</small>` : `<b>${e.pr.nome}</b><small>${e.pr.rar}</small>`;
      };
      drawCard();
      card.onclick = () => { tocar("aba"); virado = !virado; drawCard(); };
      root.appendChild(card);
    };

    esfs.forEach((e) => {
      e.btn.onpointerdown = (ev) => {
        ev.stopPropagation();
        if (!pronto) { pular = true; return; }
        e.seg = true;
        e.segIni = performance.now();
      };
      e.btn.onpointerup = (ev) => {
        ev.stopPropagation();
        if (!e.seg) return;
        e.seg = false;
        if (performance.now() - e.segIni < 260) {
          e.toques += 1;
          tocar("lootbox-rachar", { intensidade: e.toques });
          const svg = e.btn.querySelector("svg");
          if (svg) {
            const a = Math.random() * Math.PI * 2;
            svg.innerHTML += `<path d="M50 50 L${(50 + Math.cos(a) * 44).toFixed(0)} ${(50 + Math.sin(a) * 44).toFixed(0)}" stroke="#fff" stroke-width="2" opacity="0.9"/>`;
          }
          if (reduced || e.toques >= 3) revelarEsf(e);
        }
      };
      e.btn.onpointercancel = () => { e.seg = false; };
    });

    root.addEventListener("pointerdown", () => { if (!pronto) pular = true; });
    root.querySelector("#sw3tLbxAll").onclick = () => {
      pular = true;
      pronto = true;
      esfs.forEach((e, idx) => setTimeout(() => revelarEsf(e), idx * 420));
    };

    const fechar = () => {
      cancelAnimationFrame(raf);
      if (sons()) { sons().pararOrbita(); sons().pararFlutua(); }
      tocar("modal-fechar");
      root.remove();
    };
    root.querySelector("#sw3tLbxClose").onclick = fechar;

    let ultimoT = performance.now();
    const loop = (agora) => {
      if (document.hidden) { raf = requestAnimationFrame(loop); return; }
      const dt = Math.min(0.05, (agora - ultimoT) / 1000);
      ultimoT = agora;
      const t = (agora - t0) / 1000;
      const u = pular ? 1 : Math.min(1, t / 1.9);
      const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;

      if (!pronto && u < 1 && sons()) {
        const vel = u < 0.5 ? 12 * u * u : 12 * (1 - u) * (1 - u);
        sons().atualizarOrbita(Math.min(1, vel / 3));
      } else if (!pronto && u >= 1) {
        pronto = true;
        if (sons()) { sons().pararOrbita(); sons().iniciarFlutua(); }
        tocar("sucesso");
        const dica = root.querySelector("#sw3tLbxDica");
        if (dica) dica.textContent = "Toque 3× ou segure a esfera para romper!";
      }

      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "rgba(3,3,5,0.9)";
      ctx.fillRect(0, 0, w, h);

      ctx.globalCompositeOperation = "destination-out";
      esfs.forEach((e) => {
        if (!e.aberta) {
          if (e.seg && agora - e.segIni > 260) {
            e.carga = Math.min(1, e.carga + dt);
            if (agora - e.ultSomC > 130) {
              e.ultSomC = agora;
              tocar("lootbox-carregar", { intensidade: e.carga });
            }
            if (e.carga >= 1) {
              e.seg = false;
              revelarEsf(e);
              return;
            }
          } else {
            e.carga = Math.max(0, e.carga - dt * 2.5);
          }

          if (u < 1) {
            const angF = Math.atan2(e.fy - cy, e.fx - cx);
            const ang = angF - Math.PI * 3.2 * (1 - ease);
            const r = R * (0.2 + 0.8 * ease);
            e.x = cx + Math.cos(ang) * r;
            e.y = cy + Math.sin(ang) * r;
          } else {
            const tr = e.carga * 4;
            e.x = e.fx + Math.cos(t * 1.2 + e.fase) * 3 + (tr ? (Math.random() - 0.5) * tr : 0);
            e.y = e.fy + Math.sin(t * 1.7 + e.fase) * 7 + (tr ? (Math.random() - 0.5) * tr : 0);
          }
          e.btn.style.transform = `translate3d(${(e.x - e.d / 2).toFixed(1)}px,${(e.y - e.d / 2).toFixed(1)}px,0) scale(${(1 + e.carga * 0.14).toFixed(2)})`;
        }
        const rad = e.d * (2.1 + e.carga * 0.7);
        const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, rad);
        g.addColorStop(0, "rgba(0,0,0,0.92)");
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(e.x - rad, e.y - rad, rad * 2, rad * 2);
      });

      ctx.globalCompositeOperation = "lighter";
      parts.forEach((pt) => {
        pt.y += pt.vy * dt;
        if (pt.y < -10) { pt.y = h + 10; pt.x = Math.random() * w; }
        ctx.fillStyle = "rgba(255,255,255,0.35)";
        ctx.fillRect(pt.x, pt.y, 2, 2);
      });
      for (let i = frags.length - 1; i >= 0; i--) {
        const f = frags[i];
        f.t += dt;
        f.vy += 680 * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        const a = Math.max(0, 1 - f.t / f.vida);
        if (a <= 0) { frags.splice(i, 1); continue; }
        ctx.fillStyle = `rgba(${f.cor.join(",")},${a.toFixed(2)})`;
        ctx.fillRect(f.x - 3, f.y - 3, 6, 6);
      }

      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  }

  /* ==================== Inicialização ==================== */
  function init() {
    instalarBarraTeste();
    instalarSonsSite();
    montarAjustesSom();

    new MutationObserver(() => {
      const ativo = document.documentElement.getAttribute("data-garganta") === "ativo";
      montarParedes(ativo);
      if (ativo) aprimorarMercadoNegro();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-garganta"] });

    const lnWrap = document.getElementById("lojaNegraWrap");
    if (lnWrap) {
      new MutationObserver(() => {
        if (!lnWrap.classList.contains("hidden")) aprimorarMercadoNegro();
      }).observe(lnWrap, { childList: true, attributes: true, attributeFilter: ["class"] });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
