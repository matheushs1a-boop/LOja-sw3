"use client";

import { IndicadorCarregamento } from "@/components/IndicadorCarregamento";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useApp } from "@/context/AppContext";
import { NarutoText } from "@/components/NarutoText";
import { CampoBusca, CampoSelect, Filtros } from "@/components/staff/ui";
import type {
  AdminPolicy,
  DiscordRoleCatalogItem,
  HpChakraConflictPolicy,
  RoleSystemConfig,
  RoleUnlockRule,
} from "@/lib/discord/types";

interface AdminRoleItem extends DiscordRoleCatalogItem {
  unlockCount: number;
  mapped: boolean;
}

interface AdminPlayerRoles {
  id: string;
  nome: string;
  discordId: string | null;
  discordUsername: string | null;
  guildMembershipStatus: string;
  lastRoleSyncAt: string | null;
  roleSyncStale: boolean;
  roleIds: string[];
}

interface AdminSyncHistoryItem {
  id: number;
  userId: string;
  playerName: string;
  addedRoleIds: string[];
  removedRoleIds: string[];
  unknownRoleIds: string[];
  source: string;
  status: string;
  guildMembershipStatus: string;
  detail: string | null;
  syncedAt: string;
}

interface AdminRolesResponse {
  policy: AdminPolicy;
  fromDatabase: boolean;
  systemConfig: RoleSystemConfig;
  stats: {
    totalRoles: number;
    separators: number;
    mappedRoles: number;
    unmappedRoles: number;
    ambiguousRoles: number;
    totalMappings: number;
  };
  roles: AdminRoleItem[];
  players: AdminPlayerRoles[];
  syncHistory: AdminSyncHistoryItem[];
}

type AbaAdminCargos = "catalogo" | "associacoes" | "jogadores" | "historico";

async function buscarDadosAdminCargos(signal?: AbortSignal): Promise<{
  rolesRes: AdminRolesResponse | null;
  mappings: RoleUnlockRule[];
  erro: string | null;
}> {
  const [resRoles, resMap] = await Promise.all([
    fetch("/api/admin/roles", { credentials: "same-origin", cache: "no-store", signal }),
    fetch("/api/admin/role-mappings", { credentials: "same-origin", cache: "no-store", signal }),
  ]);

  if (!resRoles.ok) {
    const body = (await resRoles.json().catch(() => ({}))) as { erro?: string };
    return {
      rolesRes: null,
      mappings: [],
      erro: body.erro ?? "Não foi possível carregar o painel de cargos.",
    };
  }

  const rolesRes = (await resRoles.json()) as AdminRolesResponse;
  const mapJson = resMap.ok
    ? ((await resMap.json()) as { mappings?: RoleUnlockRule[] })
    : { mappings: [] };

  return { rolesRes, mappings: mapJson.mappings ?? [], erro: null };
}

function fmtData(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function PainelCargosAdmin() {
  const { mostrarToast } = useApp();
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [dados, setDados] = useState<AdminRolesResponse | null>(null);
  const [mappings, setMappings] = useState<RoleUnlockRule[]>([]);

  const [aba, setAba] = useState<AbaAdminCargos>("catalogo");
  const [busca, setBusca] = useState("");
  const [categoriaFiltro, setCategoriaFiltro] = useState("Todas");
  const [statusFiltro, setStatusFiltro] = useState<
    "all" | "unmapped" | "mapped" | "ambiguous" | "separators"
  >("all");

  // Formulário de nova associação
  const [roleIdForm, setRoleIdForm] = useState("");
  const [resourceTypeForm, setResourceTypeForm] = useState("ficha");
  const [resourceIdForm, setResourceIdForm] = useState("");
  const [permissionTypeForm, setPermissionTypeForm] = useState("access");
  const [groupForm, setGroupForm] = useState("default");
  const [modeForm, setModeForm] = useState<"any" | "all">("any");
  const [notesForm, setNotesForm] = useState("");
  const [salvando, setSalvando] = useState(false);

  const recarregar = useCallback(async () => {
    setCarregando(true);
    setErroCarga(null);
    try {
      const { rolesRes, mappings: listMap, erro } = await buscarDadosAdminCargos();
      if (erro || !rolesRes) {
        setErroCarga(erro ?? "Erro ao carregar dados.");
        return;
      }
      setDados(rolesRes);
      setMappings(listMap);
    } catch {
      setErroCarga("Falha de conexão ao carregar cargos.");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let ativo = true;

    buscarDadosAdminCargos(controller.signal)
      .then(({ rolesRes, mappings: listMap, erro }) => {
        if (!ativo) return;
        if (erro || !rolesRes) {
          setErroCarga(erro ?? "Erro ao carregar dados.");
          return;
        }
        setDados(rolesRes);
        setMappings(listMap);
      })
      .catch((e: unknown) => {
        if (!ativo) return;
        if (e instanceof DOMException && e.name === "AbortError") return;
        setErroCarga("Falha de conexão ao carregar cargos.");
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });

    return () => {
      ativo = false;
      controller.abort();
    };
  }, []);

  const roleMap = useMemo(() => {
    const m = new Map<string, AdminRoleItem>();
    for (const r of dados?.roles ?? []) {
      m.set(r.discord_role_id, r);
    }
    return m;
  }, [dados?.roles]);

  const categorias = useMemo(() => {
    const set = new Set<string>();
    for (const r of dados?.roles ?? []) set.add(r.category);
    return ["Todas", ...Array.from(set)];
  }, [dados?.roles]);

  const cargosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (dados?.roles ?? []).filter((r) => {
      if (categoriaFiltro !== "Todas" && r.category !== categoriaFiltro) return false;
      if (statusFiltro === "unmapped" && (r.mapped || r.is_separator)) return false;
      if (statusFiltro === "mapped" && !r.mapped) return false;
      if (statusFiltro === "ambiguous" && !r.metadata?.ambiguous) return false;
      if (statusFiltro === "separators" && !r.is_separator) return false;
      if (q) {
        const alvo = `${r.name} ${r.display_name} ${r.discord_role_id} ${r.category} ${r.functional_category}`.toLowerCase();
        if (!alvo.includes(q)) return false;
      }
      return true;
    });
  }, [busca, categoriaFiltro, dados?.roles, statusFiltro]);

  const handleCriarAssociacao = async (e: FormEvent) => {
    e.preventDefault();
    if (!roleIdForm.trim() || !resourceIdForm.trim()) {
      mostrarToast("Selecione um cargo e informe o identificador do recurso.", { erro: true });
      return;
    }
    setSalvando(true);
    try {
      const res = await fetch("/api/admin/role-mappings", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          discord_role_id: roleIdForm.trim(),
          resource_type: resourceTypeForm.trim(),
          resource_id: resourceIdForm.trim(),
          permission_type: permissionTypeForm.trim() || "access",
          requirement_group: groupForm.trim() || "default",
          requirement_mode: modeForm,
          is_active: true,
          notes: notesForm.trim() || null,
        }),
      });
      const body = (await res.json()) as { erro?: string; ok?: boolean };
      if (!res.ok) {
        mostrarToast(body.erro ?? "Não foi possível criar a associação.", { erro: true });
        return;
      }
      mostrarToast("Associação de cargo criada com sucesso.");
      setResourceIdForm("");
      setNotesForm("");
      await recarregar();
    } catch {
      mostrarToast("Erro de conexão ao salvar associação.", { erro: true });
    } finally {
      setSalvando(false);
    }
  };

  const handleAlternarAtivo = async (rule: RoleUnlockRule) => {
    try {
      const res = await fetch(`/api/admin/role-mappings/${rule.id}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ is_active: !rule.is_active }),
      });
      const body = (await res.json()) as { erro?: string };
      if (!res.ok) {
        mostrarToast(body.erro ?? "Não foi possível atualizar.", { erro: true });
        return;
      }
      mostrarToast(rule.is_active ? "Associação desativada." : "Associação ativada.");
      await recarregar();
    } catch {
      mostrarToast("Erro ao atualizar associação.", { erro: true });
    }
  };

  const handleRemoverAssociacao = async (rule: RoleUnlockRule) => {
    try {
      const res = await fetch(`/api/admin/role-mappings/${rule.id}`, {
        method: "DELETE",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });
      const body = (await res.json()) as { erro?: string };
      if (!res.ok) {
        mostrarToast(body.erro ?? "Não foi possível remover.", { erro: true });
        return;
      }
      mostrarToast("Associação removida.");
      await recarregar();
    } catch {
      mostrarToast("Erro ao remover associação.", { erro: true });
    }
  };

  const handleAtualizarPoliticaGlobal = async (
    patch: Partial<RoleSystemConfig>,
  ) => {
    try {
      const res = await fetch("/api/admin/role-mappings", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(patch),
      });
      const body = (await res.json()) as { erro?: string };
      if (!res.ok) {
        mostrarToast(body.erro ?? "Apenas DONO pode alterar políticas globais.", { erro: true });
        return;
      }
      mostrarToast("Política global atualizada.");
      await recarregar();
    } catch {
      mostrarToast("Erro ao atualizar política.", { erro: true });
    }
  };

  if (carregando && !dados) {
    return (
      <div className="panel">
        <p className="note-s"><IndicadorCarregamento texto="Carregando catálogo oficial de 246 cargos do Discord..." /></p>
      </div>
    );
  }

  if (erroCarga || !dados) {
    return (
      <div className="empty" role="alert">
        <b>
          <NarutoText>Painel de cargos indisponível</NarutoText>
        </b>
        {erroCarga ?? "Sem permissão para visualizar este painel."}
      </div>
    );
  }

  const podeEditar = dados.policy.canManageRoleMappings;
  const ehDono = dados.policy.canManageSystemConfig;

  return (
    <div className="adm-roles-wrap">
      <div className="panel adm-roles-head">
        <div className="drc-top">
          <div>
            <h2>
              <NarutoText>Cargos do Discord &amp; Desbloqueios</NarutoText>
            </h2>
            <p className="note-s">
              Nível de acesso atual: <strong>{dados.policy.tier.toUpperCase()}</strong>
              {!podeEditar ? " (somente leitura para Mod)" : " (edição de regras liberada)"}
              {dados.fromDatabase ? " · Banco sincronizado" : " · Catálogo local (aplique migration 0021)"}
            </p>
          </div>
          <button type="button" className="btn sec sm" onClick={() => void recarregar()}>
            <NarutoText>Recarregar</NarutoText>
          </button>
        </div>

        <div className="adm-roles-kpis">
          <div className="stat-card">
            <b>{dados.stats.totalRoles}</b>
            <small>Cargos no catálogo</small>
          </div>
          <div className="stat-card">
            <b>{dados.stats.mappedRoles}</b>
            <small>Associados</small>
          </div>
          <div className="stat-card">
            <b>{dados.stats.unmappedRoles}</b>
            <small>Sem associação</small>
          </div>
          <div className="stat-card">
            <b>{dados.stats.separators}</b>
            <small>Separadores</small>
          </div>
          <div className="stat-card">
            <b>{dados.stats.totalMappings}</b>
            <small>Regras ativas/inativas</small>
          </div>
        </div>

        <div className="tabs drc-tabs" role="tablist" aria-label="Abas de gestão de cargos">
          <button
            type="button"
            role="tab"
            aria-selected={aba === "catalogo"}
            onClick={() => setAba("catalogo")}
          >
            <NarutoText>{`Catálogo (${dados.stats.totalRoles})`}</NarutoText>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === "associacoes"}
            onClick={() => setAba("associacoes")}
          >
            <NarutoText>{`Associações (${mappings.length})`}</NarutoText>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === "jogadores"}
            onClick={() => setAba("jogadores")}
          >
            <NarutoText>{`Jogadores (${dados.players.length})`}</NarutoText>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === "historico"}
            onClick={() => setAba("historico")}
          >
            <NarutoText>{`Histórico (${dados.syncHistory.length})`}</NarutoText>
          </button>
        </div>
      </div>

      {ehDono ? (
        <div className="panel adm-roles-policy">
          <h3>
            <NarutoText>Regras globais (exclusivo DONO)</NarutoText>
          </h3>
          <div className="adm-policy-grid">
            <label>
              Conflito de múltiplos cargos de HP/Chakra (nunca soma automaticamente)
              <select
                value={dados.systemConfig.hp_chakra_conflict_policy}
                onChange={(e) =>
                  void handleAtualizarPoliticaGlobal({
                    hp_chakra_conflict_policy: e.target.value as HpChakraConflictPolicy,
                  })
                }
              >
                <option value="highest">Maior atributo (padrão)</option>
                <option value="lowest">Menor atributo</option>
                <option value="latest">Mais recente na ordem do servidor</option>
                <option value="manual">Exigir revisão manual</option>
              </select>
            </label>

            <label className="adm-check">
              <input
                type="checkbox"
                checked={dados.systemConfig.dojutsu_cascade_lower_stages}
                onChange={(e) =>
                  void handleAtualizarPoliticaGlobal({
                    dojutsu_cascade_lower_stages: e.target.checked,
                  })
                }
              />
              <span>Estágio superior de Dōjutsu libera estágios inferiores</span>
            </label>
          </div>
        </div>
      ) : null}

      {aba === "catalogo" ? (
        <div className="panel">
          <Filtros rotulo="Filtrar catálogo de cargos">
            <CampoBusca
              id="busca-cargos"
              rotulo="Buscar cargo"
              placeholder="Pesquisar por nome, categoria ou ID do Discord..."
              valor={busca}
              aoMudar={setBusca}
            />
            <CampoSelect
              id="categoria-cargo"
              rotulo="Categoria"
              valor={categoriaFiltro}
              aoMudar={setCategoriaFiltro}
              opcoes={categorias.map((valor) => ({ valor, rotulo: valor }))}
            />
            <CampoSelect
              id="situacao-cargo"
              rotulo="Situação"
              valor={statusFiltro}
              aoMudar={setStatusFiltro}
              opcoes={[
                { valor: "all", rotulo: "Todos" },
                { valor: "unmapped", rotulo: "Sem associação" },
                { valor: "mapped", rotulo: "Com associação" },
                { valor: "ambiguous", rotulo: "Ambíguos (revisar)" },
                { valor: "separators", rotulo: "Separadores" },
              ]}
            />
          </Filtros>

          <p className="note-s adm-roles-result">
            Exibindo <b>{cargosFiltrados.length}</b> de <b>{dados.stats.totalRoles}</b> cargos.
          </p>

          <div className="adm-roles-table-wrap">
            <table className="adm-roles-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Cargo</th>
                  <th>ID Discord</th>
                  <th>Categoria / Funcional</th>
                  <th>Metadados</th>
                  <th>Associações</th>
                </tr>
              </thead>
              <tbody>
                {cargosFiltrados.map((r) => (
                  <tr key={r.discord_role_id} className={r.is_separator ? "is-sep" : undefined}>
                    <td>{r.source_order}</td>
                    <td>
                      <strong>{r.display_name}</strong>
                      <div className="adm-role-raw">{r.name}</div>
                    </td>
                    <td>
                      <code>{r.discord_role_id}</code>
                    </td>
                    <td>
                      <span>{r.category}</span>
                      <div className="adm-role-raw">{r.functional_category}</div>
                    </td>
                    <td>
                      {r.is_separator ? (
                        <span className="adm-pill">Separador</span>
                      ) : r.metadata?.max_hp ? (
                        <span className="adm-pill">
                          {r.metadata.max_hp.toLocaleString("pt-BR")} HP /{" "}
                          {(r.metadata.max_chakra ?? 0).toLocaleString("pt-BR")} CK
                        </span>
                      ) : r.metadata?.ambiguous ? (
                        <span className="adm-pill adm-pill-warn">Ambíguo</span>
                      ) : r.metadata?.tails !== undefined && r.metadata?.tails !== null ? (
                        <span className="adm-pill">{r.metadata.tails} caudas</span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      {r.is_separator ? (
                        <span className="note-s">Bloqueado</span>
                      ) : (
                        <div className="adm-cell-actions">
                          <span>{r.unlockCount}</span>
                          {podeEditar ? (
                            <button
                              type="button"
                              className="btn sec sm"
                              onClick={() => {
                                setRoleIdForm(r.discord_role_id);
                                setAba("associacoes");
                              }}
                            >
                              Associar
                            </button>
                          ) : null}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {aba === "associacoes" ? (
        <div className="panel">
          {podeEditar ? (
            <form className="adm-map-form" onSubmit={handleCriarAssociacao}>
              <h3>
                <NarutoText>Nova associação cargo → recurso do site</NarutoText>
              </h3>
              <p className="note-s">
                Altera apenas as regras internas do site; não modifica cargos no servidor do Discord.
              </p>
              <div className="adm-map-grid">
                <label>
                  Cargo do Discord (sem separadores)
                  <select
                    value={roleIdForm}
                    onChange={(e) => setRoleIdForm(e.target.value)}
                    required
                  >
                    <option value="">Selecione um cargo...</option>
                    {dados.roles
                      .filter((r) => !r.is_separator)
                      .map((r) => (
                        <option key={r.discord_role_id} value={r.discord_role_id}>
                          [{r.category}] {r.display_name} ({r.discord_role_id})
                        </option>
                      ))}
                  </select>
                </label>

                <label>
                  Tipo de recurso
                  <select
                    value={resourceTypeForm}
                    onChange={(e) => setResourceTypeForm(e.target.value)}
                  >
                    <option value="ficha">ficha</option>
                    <option value="habilidade">habilidade</option>
                    <option value="cla">cla</option>
                    <option value="dojutsu">dojutsu</option>
                    <option value="elemento">elemento</option>
                    <option value="transformacao">transformacao</option>
                    <option value="patente">patente</option>
                    <option value="progressao">progressao</option>
                    <option value="funcionalidade">funcionalidade</option>
                    {ehDono ? <option value="admin">admin</option> : null}
                  </select>
                </label>

                <label>
                  ID do recurso (ex.: ficha:especialidade:espadachim)
                  <input
                    value={resourceIdForm}
                    onChange={(e) => setResourceIdForm(e.target.value)}
                    placeholder="ficha:especialidade:..."
                    required
                  />
                </label>

                <label>
                  Permissão
                  <input
                    value={permissionTypeForm}
                    onChange={(e) => setPermissionTypeForm(e.target.value)}
                    placeholder="access"
                  />
                </label>

                <label>
                  Grupo de requisito
                  <input
                    value={groupForm}
                    onChange={(e) => setGroupForm(e.target.value)}
                    placeholder="default"
                  />
                </label>

                <label>
                  Modo de requisitos múltiplos
                  <select
                    value={modeForm}
                    onChange={(e) => setModeForm(e.target.value as "any" | "all")}
                  >
                    <option value="any">Qualquer um do grupo (OU)</option>
                    <option value="all">Todos do grupo (E)</option>
                  </select>
                </label>
              </div>

              <label style={{ display: "block", marginTop: 10 }}>
                Observação (opcional)
                <input
                  value={notesForm}
                  onChange={(e) => setNotesForm(e.target.value)}
                  placeholder="Descrição da regra no RPG"
                />
              </label>

              <button type="submit" className="btn sm" disabled={salvando} style={{ marginTop: 12 }}>
                <NarutoText>{salvando ? "Salvando..." : "Salvar associação"}</NarutoText>
              </button>
            </form>
          ) : null}

          <div className="adm-roles-table-wrap" style={{ marginTop: 16 }}>
            <table className="adm-roles-table">
              <thead>
                <tr>
                  <th>Cargo</th>
                  <th>Recurso</th>
                  <th>Permissão / Modo</th>
                  <th>Status</th>
                  {podeEditar ? <th>Ações</th> : null}
                </tr>
              </thead>
              <tbody>
                {mappings.map((m) => {
                  const cargo = roleMap.get(m.discord_role_id);
                  return (
                    <tr key={m.id}>
                      <td>
                        <strong>{cargo?.display_name ?? m.discord_role_id}</strong>
                        <div className="adm-role-raw">{m.discord_role_id}</div>
                      </td>
                      <td>
                        <code>{m.resource_id}</code>
                        <div className="adm-role-raw">
                          {m.resource_type}
                          {m.notes ? ` · ${m.notes}` : ""}
                        </div>
                      </td>
                      <td>
                        {m.permission_type} · grupo <b>{m.requirement_group}</b> ({m.requirement_mode})
                      </td>
                      <td>
                        <span className={`adm-pill${m.is_active ? " adm-pill-ok" : ""}`}>
                          {m.is_active ? "Ativa" : "Inativa"}
                        </span>
                      </td>
                      {podeEditar ? (
                        <td>
                          <div className="adm-cell-actions">
                            <button
                              type="button"
                              className="btn sec sm"
                              onClick={() => void handleAlternarAtivo(m)}
                            >
                              {m.is_active ? "Desativar" : "Ativar"}
                            </button>
                            <button
                              type="button"
                              className="btn sec sm"
                              onClick={() => void handleRemoverAssociacao(m)}
                            >
                              Remover
                            </button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {aba === "jogadores" ? (
        <div className="panel">
          <div className="adm-roles-table-wrap">
            <table className="adm-roles-table">
              <thead>
                <tr>
                  <th>Jogador</th>
                  <th>Status no servidor</th>
                  <th>Última sincronização</th>
                  <th>Cargos verificados</th>
                </tr>
              </thead>
              <tbody>
                {dados.players.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.nome}</strong>
                      <div className="adm-role-raw">
                        {p.discordUsername ? `@${p.discordUsername}` : ""} {p.discordId ?? ""}
                      </div>
                    </td>
                    <td>
                      <span className="adm-pill">
                        {p.guildMembershipStatus}
                        {p.roleSyncStale ? " (desatualizado)" : ""}
                      </span>
                    </td>
                    <td>{fmtData(p.lastRoleSyncAt)}</td>
                    <td>
                      <div className="drc-chip-list">
                        {p.roleIds.length > 0 ? (
                          p.roleIds.map((rid) => (
                            <span key={rid} className="drc-chip">
                              {roleMap.get(rid)?.display_name ?? rid}
                            </span>
                          ))
                        ) : (
                          <span className="note-s">Sem cargos sincronizados</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {aba === "historico" ? (
        <div className="panel">
          <div className="adm-roles-table-wrap">
            <table className="adm-roles-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Jogador</th>
                  <th>Origem / Status</th>
                  <th>Alterações</th>
                </tr>
              </thead>
              <tbody>
                {dados.syncHistory.length > 0 ? (
                  dados.syncHistory.map((h) => (
                    <tr key={h.id}>
                      <td>{fmtData(h.syncedAt)}</td>
                      <td>{h.playerName}</td>
                      <td>
                        <span className="adm-pill">
                          {h.source} · {h.status}
                        </span>
                      </td>
                      <td>
                        <div>{h.detail ?? "—"}</div>
                        {h.addedRoleIds.length > 0 ? (
                          <div className="adm-role-raw">
                            + {h.addedRoleIds.map((id) => roleMap.get(id)?.display_name ?? id).join(", ")}
                          </div>
                        ) : null}
                        {h.removedRoleIds.length > 0 ? (
                          <div className="adm-role-raw">
                            − {h.removedRoleIds.map((id) => roleMap.get(id)?.display_name ?? id).join(", ")}
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="note-s">
                      Nenhum registro de sincronização encontrado ainda.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
