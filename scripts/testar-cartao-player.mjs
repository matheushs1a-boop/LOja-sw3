import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import * as React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { z } from "zod";

const ler = (arquivo) => readFileSync(new URL(arquivo, import.meta.url), "utf8");
const catalogo = JSON.parse(ler("../src/data/discord-roles.json"));
const mapa = new Map(catalogo.map((cargo) => [cargo.discord_role_id, cargo]));

// Executa os módulos TypeScript reais e substitui só as dependências de I/O.
function carregarArquivo(arquivo, substituicoes) {
  const { outputText } = ts.transpileModule(ler(arquivo), {
    fileName: arquivo,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  const require = (id) => {
    assert.ok(Object.hasOwn(substituicoes, id), `Dependência inesperada: ${id}`);
    return substituicoes[id];
  };
  new Function("require", "exports", outputText)(require, exports);
  return exports;
}

const carregar = (modulo, substituicoes = {}) =>
  carregarArquivo(`../src/lib/discord/roles/${modulo}.ts`, substituicoes);

const nomes = carregar("nomes");
const progressao = carregar("progressao", { "./nomes": nomes });
const vitais = carregar("vitais");
const fichaOverrides = carregarArquivo("../src/lib/ficha-overrides.ts", { zod: { z } });
const regras = carregar("catalog", {
  "server-only": {},
  "./vitais": vitais,
  "@/data/discord-roles.json": catalogo,
  "@/lib/supabase/server": { supabaseConfigurado: () => false },
});
const permissoes = carregar("permissions", {
  "server-only": {},
  "../config": {},
  "../sessao": {},
  "../supabase-bridge": {},
  "@/lib/supabase/server": {},
  "./catalog": regras,
});

const idsPatente = [
  ["1134285243331903538", 0], ["1134285244346929233", 1], ["1134285245114499073", 2],
  ["1134285247027085454", 3], ["1134285247962423356", 3],
  ["1134285249862443048", null], ["1134285250516750388", null],
  ["1134285251846352906", null], ["1134285252957847672", null],
  ...catalogo.filter((cargo) => cargo.functional_category === "kage").map((cargo) => [cargo.discord_role_id, null]),
  [null, 0],
];
const idsLimite = ["1468270291523211365", "1468270462235840635", "1468270663138807838"];
const idsEspecialidade = [
  "1134285258888589323", "1137782250818261053", "1134285260486615050", "1134285261069635605",
  "1134285262726385795", "1134285264269881506", "1134285265305870458",
];
const calcular = (...ids) => progressao.calcularProgressao(ids.filter(Boolean).map((id) => mapa.get(id)));
const valores = (...ids) => calcular(...ids).atributos.map((a) => a.valor);

test("15 patentes (inclui ausência) × 128 combinações de especialidades × 8 combinações de Limit Break", () => {
  let total = 0;
  for (const [patente, base] of idsPatente) {
    for (let especializadas = 0; especializadas < 128; especializadas++) {
      const cargos = idsEspecialidade.filter((_, i) => especializadas & (1 << i));
      for (let niveis = 0; niveis < 8; niveis++) {
        const limites = idsLimite.filter((_, i) => niveis & (1 << i));
        const bonus = niveis & 6 ? 2 : niveis & 1 ? 1 : 0;
        const esperado = idsEspecialidade.map((_, i) => especializadas & (1 << i) ? 3 + bonus : base);
        assert.deepEqual(valores(patente, ...cargos, ...limites), esperado);
        total++;
      }
    }
  }
  assert.equal(total, 15_360);
});

test("cinco exemplos oficiais, perda de cargo e nova patente", () => {
  const [, [genin], [chunin], [jonin]] = idsPatente;
  const [tai, ken, nin] = idsEspecialidade;
  const [lb1, lb2] = idsLimite;
  assert.deepEqual(valores(genin), [1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(valores(genin, tai), [3, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(valores(chunin, tai, ken, lb1), [4, 4, 2, 2, 2, 2, 2]);
  assert.deepEqual(valores(jonin, tai, nin, lb2), [5, 3, 5, 3, 3, 3, 3]);
  assert.deepEqual(valores(jonin, lb2), [3, 3, 3, 3, 3, 3, 3]);
  assert.equal(calcular(genin, chunin).patente, "Chunnin");
  assert.equal(calcular(chunin, tai, lb1, lb2).atributos[0].valor, 5);
  assert.equal(calcular(chunin, lb2).atributos[0].valor, 2);
});

test("patentes especiais e conflito sem prioridade, com equivalência explícita", () => {
  const anbu = mapa.get(idsPatente[5][0]);
  const jonin = mapa.get(idsPatente[3][0]);
  assert.equal(progressao.calcularProgressao([jonin, anbu]).progressaoIndefinida, true);
  const configurado = { ...anbu, metadata: { natural_points: 4, character_priority: 10 } };
  const resultado = progressao.calcularProgressao([jonin, configurado]);
  assert.equal(resultado.patente, "Anbu");
  assert.equal(resultado.atributos[0].valor, 3);
  assert.equal(progressao.resolverCaracteristicaExclusiva([anbu, configurado]), null);
});

test("valores de HP e Chakra em formato oficial, políticas e ausência de soma", () => {
  const exemplos = [
    ["2000 HP / 1000 Chakra", 2000, 1000], ["12000 HP / 6000 Chakra", 12000, 6000],
    ["20K HP / 10K Chakra", 20000, 10000], ["23.2K HP / 11.6K Chakra", 23200, 11600],
    ["32K HP / 16K Chakra", 32000, 16000], ["32K :heart:/ 16K :cyclone:", 32000, 16000],
    ["2.000 HP / 1.000 Chakra", 2000, 1000],
  ];
  for (const [texto, hp, chakra] of exemplos) {
    assert.deepEqual(vitais.interpretarCargoDeVitais(texto), { hp, chakra });
  }
  const hpRoles = catalogo.filter((cargo) => cargo.functional_category === "hp_chakra");
  const max = regras.resolverHpChakra(hpRoles, "highest");
  assert.equal(max.maxHp, 32000);
  assert.equal(max.maxChakra, 16000);
  assert.equal(regras.resolverHpChakra(hpRoles, "lowest").maxHp, 2000);
  assert.equal(regras.resolverHpChakra(hpRoles, "manual").maxHp, null);
  assert.equal(regras.resolverHpChakra(hpRoles, "latest").maxHp, null);
  assert.equal(regras.resolverHpChakra([
    { ...hpRoles[0], assignedAt: "2026-12-05T00:00:00Z" },
    { ...hpRoles.at(-1), assignedAt: "2026-12-04T00:00:00Z" },
  ], "latest").maxHp, 2000);
});

test("progressão natural, LB e cargos vencidos não concedem ficha exclusiva", async () => {
  const regrasAtivas = await regras.carregarRegrasDesbloqueio();
  const taijutsu = ([...ids], status = "member", stale = false) =>
    permissoes.avaliarDesbloqueios(ids, regrasAtivas, mapa, {
      requireFreshSync: true, guildMembershipStatus: status, syncStale: stale,
    }).find((recurso) => recurso.resource_id === "ficha:especialidade:taijutsu").unlocked;
  const [tai] = idsEspecialidade;
  assert.equal(taijutsu([idsPatente[3][0], idsLimite[1]]), false);
  assert.equal(taijutsu([tai]), true);
  assert.equal(taijutsu([tai], "not_member"), false);
  assert.equal(taijutsu([tai], "unknown"), false);
  assert.equal(taijutsu([tai], "member", true), false);
});

test("sessão Discord resolve o perfil correto e a leitura repetida reflete os cargos e os vitais desse jogador", async () => {
  let discord = "discord-a";
  const perfis = [
    { id: "a", discord_id: "discord-a", guild_membership_status: "member" },
    { id: "b", discord_id: "discord-b", guild_membership_status: "member" },
  ].map((perfil) => ({ ...perfil, last_role_sync_at: new Date().toISOString(), role_sync_stale: false }));
  const cargo = (user_id, discord_role_id) => ({ user_id, discord_role_id, assigned_at: new Date().toISOString() });
  const tabelas = {
    profiles: perfis,
    user_roles: [cargo("a", idsPatente[1][0]), cargo("a", idsEspecialidade[0]), cargo("b", idsPatente[3][0])],
    discord_oauth_tokens: [],
    ninja_fichas: [{ jogador_id: "a", hp_max: 100, chakra_max: 100 }],
    combate_participantes: [
      { jogador_id: "a", combate_id: 7, hp: 35, hp_max: 95, chakra: 20, chakra_max: 90, escudo: 5, escudo_max: 30, combates: { boss_nome: "Boss", status: "em_andamento" } },
      { jogador_id: "b", combate_id: 7, hp: 15, hp_max: 90, chakra: 10, chakra_max: 90, combates: { boss_nome: "Boss", status: "em_andamento" } },
    ],
    giros_jogador: [],
    spin_clas_jogador: [],
    ajustes_capacidades_jogador: [],
  };
  const service = {
    from(tabela) {
      let linhas = tabelas[tabela];
      return {
        select() { return this; },
        eq(chave, valor) {
          linhas = linhas.filter((row) => chave.split(".").reduce((value, key) => value?.[key], row) === valor);
          return this;
        },
        order() { return this; },
        maybeSingle: async () => ({ data: linhas[0] ?? null }),
        then(resolve) { return Promise.resolve({ data: linhas }).then(resolve); },
      };
    },
  };
  const db = {
    createServiceSupabase: () => service,
    supabaseConfigurado: () => true,
    // Simula cookie Supabase legado apontando para outra sessão.
    getSupabaseSession: async () => ({ user: { id: "b" } }),
  };
  const bridge = { supabaseBridgeDisponivel: () => true };
  const regrasAtivas = await regras.carregarRegrasDesbloqueio();
  const catalogoComDb = {
    ...regras,
    carregarCatalogoCargos: async () => ({ roles: catalogo, fromDatabase: true }),
    carregarRegrasDesbloqueio: async () => regrasAtivas,
  };
  const permissoesComDb = carregar("permissions", {
    "server-only": {},
    "../config": carregarArquivo("../src/lib/discord/config.ts", { "server-only": {} }),
    "../sessao": { lerSessaoDiscord: async () => ({ user: { id: discord } }) },
    "../supabase-bridge": bridge,
    "@/lib/supabase/server": db,
    "./catalog": catalogoComDb,
  });
  assert.deepEqual(
    permissoesComDb.getAdminPolicy(["1134285397757792286"]),
    permissoesComDb.getAdminPolicy(["1134285162738372731"]),
  );
  const cartao = carregar("cartao", {
    "server-only": {},
    "@/lib/supabase/server": db,
    "@/lib/ficha-overrides": fichaOverrides,
    "../supabase-bridge": bridge,
    "./catalog": regras,
    "./nomes": nomes,
    "./permissions": permissoesComDb,
    "./progressao": progressao,
  });
  const lerMeuCartao = async () => {
    const sessao = await permissoesComDb.resolverUsuarioAutenticadoServidor();
    const resultado = await cartao.carregarCartaoPlayer(sessao.userId);
    return resultado.cartao;
  };
  const inicial = await lerMeuCartao();
  assert.equal(inicial.progresso.atributos[0].valor, 3);
  assert.equal(inicial.recursos[0].resource_id, "ficha:especialidade:taijutsu");
  assert.deepEqual(inicial.vitais.combates.map((combate) => combate.hp), [35]);
  assert.equal(inicial.vitais.hpMax, 100);
  assert.equal(inicial.vitais.combates[0].hpMax, 95);
  assert.equal(inicial.vitais.atual.escudo, 5);
  assert.equal(inicial.vitais.atual.escudoMax, 30);
  assert.deepEqual(await lerMeuCartao(), inicial);

  tabelas.user_roles = tabelas.user_roles.filter((r) => r.discord_role_id !== idsEspecialidade[0]);
  const atualizado = await lerMeuCartao();
  assert.equal(atualizado.progresso.atributos[0].valor, 1);
  assert.equal(atualizado.recursos.length, 0);
  assert.deepEqual(atualizado.vitais, inicial.vitais);

  tabelas.ajustes_capacidades_jogador = [
    { jogador_id: "a", tipo: "cargo", alvo: idsEspecialidade[0], ativo: true },
    { jogador_id: "a", tipo: "ficha", alvo: "ficha:especialidade:taijutsu", ativo: false },
    { jogador_id: "a", tipo: "titulo", alvo: "Guardião", ativo: true },
  ];
  const comAjustes = await lerMeuCartao();
  assert.equal(comAjustes.progresso.atributos[0].valor, 1);
  assert.equal(comAjustes.recursos.length, 0);
  assert.deepEqual(comAjustes.titulosLocais, ["Guardião"]);
  assert.deepEqual(comAjustes.vitais, inicial.vitais);
  assert.equal((await permissoesComDb.getUserRoles("a")).roleIds.includes(idsEspecialidade[0]), false);
  tabelas.user_roles.push(cargo("a", idsEspecialidade[0]));
  tabelas.ajustes_capacidades_jogador[0].ativo = false;
  assert.equal((await lerMeuCartao()).progresso.atributos[0].valor, 3);
  tabelas.user_roles = tabelas.user_roles.filter((r) => r.discord_role_id !== idsEspecialidade[0]);

  tabelas.ajustes_capacidades_jogador = [
    { jogador_id: "a", tipo: "ficha", alvo: "ficha:especialidade:taijutsu", ativo: true },
  ];
  assert.equal((await lerMeuCartao()).recursos[0].resource_id, "ficha:especialidade:taijutsu");
  perfis[0].role_sync_stale = true;
  assert.equal((await lerMeuCartao()).recursos.length, 0);
  perfis[0].role_sync_stale = false;
  tabelas.ajustes_capacidades_jogador = [];
  assert.equal((await lerMeuCartao()).recursos.length, 0);

  discord = "discord-b";
  const outro = await lerMeuCartao();
  assert.equal(outro.progresso.atributos[0].valor, 3);
  assert.equal(outro.recursos.length, 0);
  assert.deepEqual(outro.vitais.combates.map((combate) => combate.hp), [15]);
  assert.equal(outro.vitais.atual.escudo, null);

  // Overrides completos da staff: sobrescreve tudo na ficha e limpa ao restaurar.
  discord = "discord-a";
  tabelas.ninja_fichas[0].staff_overrides = {
    nome: "Aba Lendário",
    vila: "Areia",
    kanjiVila: "砂",
    renegado: true,
    patente: "Kage Supremo",
    clas: ["Uchiha", "Senju"],
    racas: ["Otsutsuki"],
    afiliacoes: ["Akatsuki"],
    limitBreak: { ativo: true, nome: "Unlimited", selo: "UL" },
    especialidades: ["Taijutsu", "Kinjutsu"],
    elementos: ["Fogo", "Madeira"],
    hpMax: 50000,
    hpAtual: 42500,
    chakraMax: 25000,
    chakraAtual: 18000,
    escudoMax: 5000,
    escudoAtual: 3000,
    statusTexto: "Em treinamento",
    statusTags: ["Boost Ativo", "Procurado"],
    atributos: { taijutsu: 5, kinjutsu: 4.5 },
    especiais: [
      { categoria: "Kekkei Genkai", nome: "Mokuton" },
      { categoria: "Sennin", nome: "Sennin dos Sapos" },
    ],
    honras: [
      { tipo: "beneficio", nome: "+20% XP" },
      { tipo: "conquista", nome: "Campeão Shinobi" },
      { tipo: "titulo", nome: "Relâmpago Dourado" },
    ],
  };
  const editadoStaff = await lerMeuCartao();
  assert.equal(editadoStaff.nome, "Aba Lendário");
  assert.equal(editadoStaff.progresso.patente, "Kage Supremo");
  assert.equal(editadoStaff.renegadoOverride, true);
  assert.equal(editadoStaff.kanjiVilaOverride, "砂");
  assert.deepEqual(editadoStaff.identidade.vilas.map((v) => v.nome), ["Areia"]);
  assert.deepEqual(editadoStaff.identidade.clas.map((c) => c.nome), ["Uchiha", "Senju"]);
  assert.deepEqual(editadoStaff.identidade.racas.map((r) => r.nome), ["Otsutsuki"]);
  assert.deepEqual(editadoStaff.identidade.afiliacoes.map((a) => a.nome), ["Akatsuki"]);
  assert.deepEqual(editadoStaff.limitBreak, { nome: "Unlimited", selo: "UL" });
  assert.deepEqual(editadoStaff.especialidades.map((e) => e.nome), ["Taijutsu", "Kinjutsu"]);
  assert.deepEqual(editadoStaff.elementos.map((e) => e.nome), ["Fogo", "Madeira"]);
  assert.equal(editadoStaff.vitais.hpMax, 50000);
  assert.equal(editadoStaff.vitais.hpAtualOverride, 42500);
  assert.equal(editadoStaff.vitais.chakraMax, 25000);
  assert.equal(editadoStaff.vitais.chakraAtualOverride, 18000);
  assert.equal(editadoStaff.vitais.escudoMax, 5000);
  assert.equal(editadoStaff.vitais.escudoAtualOverride, 3000);
  assert.equal(editadoStaff.statusTexto, "Em treinamento");
  assert.deepEqual(editadoStaff.statusTags, ["Boost Ativo", "Procurado"]);
  assert.equal(editadoStaff.progresso.atributos.find((a) => a.id === "taijutsu").valor, 5);
  assert.equal(editadoStaff.progresso.atributos.find((a) => a.id === "taijutsu").definidoPorStaff, true);
  assert.equal(editadoStaff.progresso.atributos.find((a) => a.id === "kinjutsu").valor, 4.5);
  assert.equal(editadoStaff.especiaisSobrescritos, true);
  assert.deepEqual(editadoStaff.especiais.map((g) => [g.nome, g.cargos.map((c) => c.nome)]), [
    ["Kekkei Genkai", ["Mokuton"]],
    ["Sennin", ["Sennin dos Sapos"]],
  ]);
  assert.deepEqual(editadoStaff.beneficios.map((b) => b.nome), ["+20% XP"]);
  assert.deepEqual(editadoStaff.conquistas.map((c) => c.nome), ["Campeão Shinobi"]);
  assert.deepEqual(editadoStaff.titulosLocais, ["Relâmpago Dourado"]);
  tabelas.ninja_fichas[0].staff_overrides = {};
});

test("o cartão renderiza o radar proporcional e as sete pontuações do servidor, sem inventar notas ausentes", () => {
  const vazio = () => null;
  const { CarteirinhaNinja } = carregarArquivo("../src/components/CarteirinhaNinja.tsx", {
    "react": React,
    "react/jsx-runtime": jsxRuntime,
    "next/link": vazio,
    "next/dynamic": () => vazio,
    "next/navigation": { useRouter: () => ({}) },
    "@/context/AppContext": { useApp: () => ({}) },
    "@/components/BottomSheet": { BottomSheet: vazio },
    "@/components/IndicadorCarregamento": { IndicadorCarregamento: vazio },
    "@/components/BarraNivel": { BarraNivel: vazio },
    "@/components/Icons": { SwIcon: vazio },
    "@/components/NarutoText": { NarutoText: ({ children }) => children },
    "@/components/VilaIcone": {
      inferirSimboloVila: () => "folha", kanjiDaVila: () => "忍", tituloVila: (vila) => vila,
      simboloVilaConhecido: () => "folha",
      VilaIcone: vazio, SilhuetaNinjaSVG: vazio, VILAS_INFO: [],
    },
    "@/app/perfil/ficha-actions": {},
    "@/app/perfil/equipe-actions": {},
    "./staff/editor-ficha-completa.css": {},
    "@/lib/format": { formatarRyo: (valor) => String(valor) },
    "@/lib/discord/roles/nomes": nomes,
  });
  const jogador = {
    id: "a", nome: "Ninja A", usuario: "@ninja", vila: "Folha", rank: "Genin", cla: null,
  };
  const renderizar = (props) => renderToStaticMarkup(React.createElement(CarteirinhaNinja, { jogador, ...props }));
  const calculado = calcular(idsPatente[3][0], idsEspecialidade[0], idsEspecialidade[2], idsLimite[1]);
  const html = renderizar({ progressaoPublica: calculado });
  assert.match(html, /class="radar-svg radar-7"/);
  assert.match(html, /aria-label="Atributos: Taijutsu 5, Ninjutsu 5, Genjutsu 3, Kenjutsu 3, Kinjutsu 3, Jutsu médico 3, Marionetes 3 de 5"/);
  assert.deepEqual([...html.matchAll(/<meter[^>]*value="(\d)"/g)].map(([, valor]) => Number(valor)), [5, 5, 3, 3, 3, 3, 3]);
  assert.doesNotMatch(renderizar({}), /class="radar-svg"|<meter/);
  assert.doesNotMatch(renderizar({ progressaoPublica: calcular(idsPatente[5][0]) }), /class="radar-svg"|<meter/);
});

test("o detalhe do recurso referencia a ficha existente e recorta a seção correspondente", async () => {
  const regrasAtivas = [{
    resource_id: "dojutsu:sharingan-1", resource_type: "dojutsu",
    discord_role_id: "1134285266610298950", notes: "Dōjutsu individual: Sharingan 1",
  }];
  const { carregarDetalhesRecurso } = carregar("recursos", {
    "server-only": {},
    "./catalog": { carregarRegrasDesbloqueio: async () => regrasAtivas },
  });
  const detalhes = await carregarDetalhesRecurso({
    resource_id: "dojutsu:sharingan-1", resource_type: "dojutsu",
    matchedRoles: [{ discord_role_id: "1134285266610298950" }],
  });
  assert.equal(detalhes.estiloId, "uchiha");
  assert.deepEqual(detalhes.notas, ["Dōjutsu individual: Sharingan 1"]);
  const ficha = JSON.parse(ler(`../public/estilos/${detalhes.estiloId}.json`));
  assert.deepEqual(ficha.golpes.filter((golpe) => detalhes.filtros.nomes.includes(golpe.nome))
    .map((golpe) => golpe.nome), ["Sharingan"]);
});
