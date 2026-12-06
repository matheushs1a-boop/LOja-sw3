import "server-only";
import { carregarRegrasDesbloqueio } from "./catalog";
import type { UnlockedResourceStatus } from "../types";

// Referências às fichas publicadas no catálogo de golpes, pelo ID estável
// do recurso. Recursos sem ficha publicada continuam com a regra do banco.
const WIKIS: Record<string, string> = {
  "ficha:especialidade:espadachim": "kenjutsu",
  "cla:uchiha": "uchiha",
  "cla:uzumaki": "uzumaki",
  "cla:hyuuga": "hyuuga",
  "cla:otsutsuki": "otsutsuki",
  "cla:nara": "nara",
  "cla:akimichi": "akimichi",
  "cla:inuzuka": "inuzuka",
  "cla:kaguya": "osso",
  "cla:senju": "mokuton",
  "cla:hozuki": "onda",
  "cla:yuki": "hyoton",
  "elemento:fogo": "dobrafogo",
  "elemento:agua": "dobrawater",
  "elemento:terra": "dobrarterra",
  "elemento:raio": "dobraraio",
  "elemento:vento": "dv",
  "elemento:gelo": "hyoton",
  "elemento:madeira": "mokuton",
  "elemento:lava": "lava",
  "elemento:vapor": "vapor",
  "elemento:explosao": "bakuton",
  "elemento:poeira": "jinton1",
  "elemento:papel": "papel",
  "elemento:salmoura": "salmoura",
  "elemento:osso": "osso",
  "elemento:magnetismo": "magnetismo",
  "elemento:onda": "onda",
  "elemento:luz": "koton",
  "elemento:grama": "nogyo",
  "elemento:sombras": "nara",
};

// Partes de uma wiki compartilhada que correspondem a um recurso específico.
const SECOES: Record<string, { estilo: string; aba?: string; nomes?: string[] }> = {
  "elemento:terra": { estilo: "dobrarterra", aba: "var-terra" },
  "dojutsu:sharingan-1": { estilo: "uchiha", nomes: ["Sharingan"] },
  "dojutsu:sharingan-2": { estilo: "uchiha", nomes: ["Sharingan"] },
  "dojutsu:sharingan-3": { estilo: "uchiha", nomes: ["Sharingan"] },
  "dojutsu:mangekyou": { estilo: "uchiha", nomes: ["MANGEKYOU SHARINGAN"] },
  "dojutsu:byakugan": { estilo: "hyuuga", nomes: ["Byakugan"] },
  "dojutsu:tenseigan": { estilo: "hyuuga", aba: "var-tenseigan" },
};

export async function carregarDetalhesRecurso(recurso: UnlockedResourceStatus) {
  const confirmados = new Set(recurso.matchedRoles.map((r) => r.discord_role_id));
  const regras = await carregarRegrasDesbloqueio(true, false);
  const notas = regras.flatMap((r) =>
    r.resource_id === recurso.resource_id && r.resource_type === recurso.resource_type &&
    confirmados.has(r.discord_role_id) && r.notes ? [r.notes] : [],
  );
  const estiloId = Object.hasOwn(WIKIS, recurso.resource_id) ? WIKIS[recurso.resource_id] : null;
  const secao = Object.hasOwn(SECOES, recurso.resource_id) ? SECOES[recurso.resource_id] : null;
  return { notas: [...new Set(notas)], estiloId: secao?.estilo ?? estiloId, filtros: secao };
}
