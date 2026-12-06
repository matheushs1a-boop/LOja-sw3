"use client";

import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/context/AppContext";
import { NarutoText } from "@/components/NarutoText";
import type {
  CharacterRpgTraits,
  DiscordRoleCatalogItem,
  GuildMembershipStatus,
  UnlockedResourceStatus,
} from "@/lib/discord/types";

interface DadosRolesApi {
  guildMembershipStatus: GuildMembershipStatus;
  lastRoleSyncAt: string | null;
  roleSyncStale: boolean;
  needsReauth: boolean;
  syncWarning?: string | null;
  traits: CharacterRpgTraits;
  roles: DiscordRoleCatalogItem[];
}

interface DadosUnlocksApi {
  resources: UnlockedResourceStatus[];
}

function formatarDataHoraSync(iso: string | null): string {
  if (!iso) return "Nunca sincronizado";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

async function carregarEstadoCargos(signal?: AbortSignal): Promise<{
  rolesData: DadosRolesApi | null;
  unlocksData: DadosUnlocksApi | null;
}> {
  const [resRoles, resUnlocks] = await Promise.all([
    fetch("/api/me/roles?refresh=auto", {
      credentials: "same-origin",
      cache: "no-store",
      signal,
    }),
    fetch("/api/me/unlocks", {
      credentials: "same-origin",
      cache: "no-store",
      signal,
    }),
  ]);

  const rolesData = resRoles.ok ? ((await resRoles.json()) as DadosRolesApi) : null;
  const unlocksData = resUnlocks.ok ? ((await resUnlocks.json()) as DadosUnlocksApi) : null;
  return { rolesData, unlocksData };
}

type FiltroFichas = "fichas" | "desbloqueados" | "bloqueados";

export function PerfilCargosDiscord() {
  const { mostrarToast } = useApp();
  const [carregando, setCarregando] = useState(true);
  const [sincronizando, setSincronizando] = useState(false);
  const [rolesData, setRolesData] = useState<DadosRolesApi | null>(null);
  const [resources, setResources] = useState<UnlockedResourceStatus[]>([]);
  const [filtroFichas, setFiltroFichas] = useState<FiltroFichas>("fichas");
  const [validandoId, setValidandoId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let ativo = true;

    carregarEstadoCargos(controller.signal)
      .then(({ rolesData: r, unlocksData: u }) => {
        if (!ativo) return;
        setRolesData(r);
        setResources(u?.resources ?? []);
      })
      .catch((erro: unknown) => {
        if (!ativo) return;
        if (erro instanceof DOMException && erro.name === "AbortError") return;
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });

    return () => {
      ativo = false;
      controller.abort();
    };
  }, []);

  const handleSincronizar = useCallback(async () => {
    if (sincronizando) return;
    setSincronizando(true);
    try {
      const res = await fetch("/api/me/roles/sync", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });

      const body = (await res.json()) as {
        ok?: boolean;
        message?: string;
        erro?: string;
        needsReauth?: boolean;
        guildMembershipStatus?: GuildMembershipStatus;
        lastRoleSyncAt?: string | null;
        roleSyncStale?: boolean;
        traits?: CharacterRpgTraits;
        resources?: UnlockedResourceStatus[];
      };

      if (body.traits) {
        setRolesData((prev) => ({
          guildMembershipStatus:
            body.guildMembershipStatus ?? prev?.guildMembershipStatus ?? "unknown",
          lastRoleSyncAt: body.lastRoleSyncAt ?? prev?.lastRoleSyncAt ?? null,
          roleSyncStale: Boolean(body.roleSyncStale),
          needsReauth: Boolean(body.needsReauth),
          traits: body.traits!,
          roles: prev?.roles ?? [],
        }));
      }
      if (Array.isArray(body.resources)) {
        setResources(body.resources);
      }

      mostrarToast(
        body.message ?? body.erro ?? (res.ok ? "Cargos sincronizados." : "Falha na sincronização."),
        { erro: !res.ok },
      );
    } catch {
      mostrarToast("Não foi possível falar com o servidor para sincronizar.", { erro: true });
    } finally {
      setSincronizando(false);
    }
  }, [mostrarToast, sincronizando]);

  const handleValidarAcessoFicha = useCallback(
    async (resource: UnlockedResourceStatus) => {
      setValidandoId(resource.resource_id);
      try {
        const res = await fetch(
          `/api/me/fichas/${encodeURIComponent(resource.resource_id)}`,
          { credentials: "same-origin", cache: "no-store" },
        );
        const data = (await res.json()) as { allowed?: boolean; reason?: string | null };
        if (res.ok && data.allowed) {
          mostrarToast(`Acesso confirmado pelo backend: ${resource.label}.`);
        } else {
          mostrarToast(
            data.reason ?? `Acesso bloqueado para ${resource.label}.`,
            { erro: true },
          );
        }
      } catch {
        mostrarToast("Não foi possível validar o acesso agora.", { erro: true });
      } finally {
        setValidandoId(null);
      }
    },
    [mostrarToast],
  );

  const traits = rolesData?.traits;

  const blocosCaracteristicas: Array<{
    titulo: string;
    itens: DiscordRoleCatalogItem[];
  }> = traits
    ? [
        { titulo: "Clã", itens: traits.clas },
        { titulo: "Vila", itens: traits.vilas },
        { titulo: "Patente ninja", itens: traits.patentes },
        { titulo: "Kage", itens: traits.kages },
        { titulo: "Especialidades", itens: traits.especialidades },
        { titulo: "Técnicas especiais", itens: traits.tecnicasEspeciais },
        { titulo: "Dōjutsus", itens: traits.dojutsu },
        { titulo: "Elementos", itens: traits.elementos },
        { titulo: "Raça", itens: traits.racas },
        { titulo: "Afiliação", itens: traits.afiliacoes },
        { titulo: "Jinchuuriki", itens: traits.jinchuuriki },
        { titulo: "Sennin", itens: traits.sennin },
        { titulo: "Limit Break", itens: traits.limitBreak },
        { titulo: "Reencarnações", itens: traits.reencarnacoes },
        { titulo: "Conquistas", itens: traits.conquistas },
        { titulo: "Benefícios", itens: traits.beneficios },
        { titulo: "Outros cargos", itens: traits.outrosRelevantes },
      ].filter((b) => b.itens.length > 0)
    : [];

  const recursosFiltrados = resources.filter((r) => {
    if (filtroFichas === "fichas") {
      return r.resource_type === "ficha" || r.resource_type === "habilidade";
    }
    if (filtroFichas === "desbloqueados") return r.unlocked;
    return !r.unlocked;
  });

  const temAtributosHpChakra =
    traits && (traits.hpChakra.maxHp !== null || traits.hpChakra.maxChakra !== null);

  return (
    <div className="drc-sec">
      <div className="sec-h">
        <h2>
          <NarutoText>Cargos e fichas do Discord</NarutoText>
        </h2>
        <span className="brush" aria-hidden="true" />
      </div>

      <div className="panel drc-panel">
        <div className="drc-top">
          <div>
            <h3 className="drc-title">
              <NarutoText>Sincronização oficial do servidor</NarutoText>
            </h3>
            <p className="note-s">
              Última sincronização:{" "}
              <strong>{formatarDataHoraSync(rolesData?.lastRoleSyncAt ?? null)}</strong>
              {rolesData?.guildMembershipStatus === "member" ? " · Membro confirmado" : null}
              {rolesData?.guildMembershipStatus === "not_member"
                ? " · Fora do servidor do RPG"
                : null}
              {rolesData?.roleSyncStale ? " · Desatualizada" : null}
            </p>
          </div>

          <div className="drc-actions">
            {rolesData?.needsReauth ? (
              <a href="/auth/discord?next=/perfil&reauth=1" className="btn sm">
                <NarutoText>Autorizar leitura de cargos</NarutoText>
              </a>
            ) : (
              <button
                type="button"
                className="btn sm"
                disabled={sincronizando}
                onClick={() => void handleSincronizar()}
              >
                <NarutoText>
                  {sincronizando ? "Sincronizando..." : "Sincronizar com Discord"}
                </NarutoText>
              </button>
            )}
          </div>
        </div>

        {rolesData?.needsReauth ? (
          <div className="drc-alert" role="status">
            <strong>Permissão adicional necessária:</strong> sua conta foi autorizada antes apenas
            com <code>identify</code>. Clique em <b>Autorizar leitura de cargos</b> para liberar o
            escopo <code>guilds.members.read</code> e carregar automaticamente seu clã, especialidades,
            elementos, dōjutsus, HP/Chakra máximo e fichas.
          </div>
        ) : null}

        {rolesData?.guildMembershipStatus === "not_member" ? (
          <div className="drc-alert drc-alert-warn" role="status">
            Você não está atualmente no servidor do Discord do RPG. Seus dados, inventário e saldo
            permanecem salvos, mas os recursos exclusivos de cargos ficam bloqueados até o retorno.
          </div>
        ) : null}

        {rolesData?.roleSyncStale && !rolesData?.needsReauth ? (
          <div className="drc-alert drc-alert-warn" role="status">
            A última verificação com o Discord falhou ou expirou. Seus últimos cargos conhecidos
            foram preservados, mas recursos protegidos exigem uma nova sincronização bem-sucedida.
          </div>
        ) : null}

        {carregando ? (
          <p className="note-s" style={{ marginTop: 12 }}>
            Verificando seus cargos no servidor...
          </p>
        ) : (
          <>
            {temAtributosHpChakra && traits ? (
              <div className="drc-vitals">
                <div className="drc-vital-card drc-vital-hp">
                  <small>HP máximo (cargo)</small>
                  <strong>
                    {traits.hpChakra.maxHp !== null
                      ? traits.hpChakra.maxHp.toLocaleString("pt-BR")
                      : "Conflito manual"}
                  </strong>
                </div>
                <div className="drc-vital-card drc-vital-ck">
                  <small>Chakra máximo (cargo)</small>
                  <strong>
                    {traits.hpChakra.maxChakra !== null
                      ? traits.hpChakra.maxChakra.toLocaleString("pt-BR")
                      : "Conflito manual"}
                  </strong>
                </div>
                {traits.hpChakra.hasConflict ? (
                  <p className="note-s drc-vital-note">
                    Múltiplos cargos de HP/Chakra detectados ({traits.hpChakra.conflictingRoles.length}
                    ). Regra aplicada: <b>{traits.hpChakra.policyApplied}</b> (nunca somados
                    automaticamente).
                  </p>
                ) : null}
              </div>
            ) : null}

            {blocosCaracteristicas.length > 0 ? (
              <div className="drc-traits-grid">
                {blocosCaracteristicas.map((bloco) => (
                  <div key={bloco.titulo} className="drc-trait-box">
                    <span className="drc-trait-lbl">{bloco.titulo}</span>
                    <div className="drc-chip-list">
                      {bloco.itens.map((cargo) => (
                        <span
                          key={cargo.discord_role_id}
                          className="drc-chip"
                          title={cargo.name}
                        >
                          {cargo.display_name}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : !rolesData?.needsReauth ? (
              <p className="note-s" style={{ marginTop: 12 }}>
                Nenhum cargo de personagem detectado ainda. Clique em{" "}
                <b>Sincronizar com Discord</b> após receber seus cargos no servidor.
              </p>
            ) : null}
          </>
        )}
      </div>

      {resources.length > 0 ? (
        <div className="panel drc-panel" style={{ marginTop: 16 }}>
          <div className="drc-top" style={{ marginBottom: 12 }}>
            <div>
              <h3 className="drc-title">
                <NarutoText>Fichas e recursos por cargo</NarutoText>
              </h3>
              <p className="note-s">
                Desbloqueio validado no backend a partir dos seus cargos reais no Discord.
              </p>
            </div>
            <div className="tabs drc-tabs" role="tablist" aria-label="Filtrar recursos">
              <button
                type="button"
                role="tab"
                aria-selected={filtroFichas === "fichas"}
                onClick={() => setFiltroFichas("fichas")}
              >
                <NarutoText>Fichas</NarutoText>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filtroFichas === "desbloqueados"}
                onClick={() => setFiltroFichas("desbloqueados")}
              >
                <NarutoText>
                  {`Desbloqueados (${resources.filter((r) => r.unlocked).length})`}
                </NarutoText>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filtroFichas === "bloqueados"}
                onClick={() => setFiltroFichas("bloqueados")}
              >
                <NarutoText>
                  {`Bloqueados (${resources.filter((r) => !r.unlocked).length})`}
                </NarutoText>
              </button>
            </div>
          </div>

          {recursosFiltrados.length > 0 ? (
            <div className="drc-unlocks-grid">
              {recursosFiltrados.slice(0, 24).map((rec) => (
                <div
                  key={`${rec.resource_type}:${rec.resource_id}`}
                  className={`drc-unlock-card${rec.unlocked ? " is-open" : " is-locked"}`}
                >
                  <div className="drc-unlock-head">
                    <span className="drc-unlock-badge">
                      {rec.unlocked ? "Desbloqueada" : "Bloqueada"}
                    </span>
                    <span className="drc-unlock-type">{rec.resource_type}</span>
                  </div>
                  <strong className="drc-unlock-name">{rec.label}</strong>
                  {rec.unlocked ? (
                    <p className="drc-unlock-meta">
                      Atendido por:{" "}
                      <b>{rec.matchedRoles.map((r) => r.display_name).join(", ")}</b>
                    </p>
                  ) : (
                    <p className="drc-unlock-meta">
                      {rec.blockedReason ??
                        `Requer: ${rec.requiredRoles.map((r) => r.display_name).join(" ou ")}`}
                    </p>
                  )}

                  {rec.resource_type === "ficha" || rec.resource_type === "habilidade" ? (
                    <button
                      type="button"
                      className={`btn sm${rec.unlocked ? "" : " sec"}`}
                      disabled={validandoId === rec.resource_id}
                      onClick={() => void handleValidarAcessoFicha(rec)}
                    >
                      <NarutoText>
                        {validandoId === rec.resource_id
                          ? "Validando..."
                          : rec.unlocked
                            ? "Acessar ficha"
                            : "Verificar requisito"}
                      </NarutoText>
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <p className="note-s">Nenhum recurso nesta aba no momento.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
