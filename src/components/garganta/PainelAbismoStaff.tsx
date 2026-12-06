"use client";

import {
  ABISMO_PRESETS,
  type AbismoModoPreset,
  type AbismoPrefs,
} from "@/lib/garganta-abismo-config";

interface PainelAbismoStaffProps {
  aberto: boolean;
  onFechar: () => void;
  prefs: AbismoPrefs;
  onAtualizar: (next: AbismoPrefs) => void;
}

/**
 * Painel "Intensidade do Abismo" (somente staff).
 * Permite ajustar escuridão, raio da lanterna, quantidade de tentáculos,
 * frequência de glitch, som, sustos (geral e individuais), modo Calmo/Pesadelo
 * e ativar/desativar o item secreto ("abismo"). Salvo por usuário.
 */
export function PainelAbismoStaff({
  aberto,
  onFechar,
  prefs,
  onAtualizar,
}: PainelAbismoStaffProps) {
  if (!aberto) return null;

  const aplicarPreset = (modo: Exclude<AbismoModoPreset, "custom">) => {
    const base = ABISMO_PRESETS[modo];
    onAtualizar({
      ...base,
      itemSecretoAtivo: prefs.itemSecretoAtivo,
    });
  };

  const alterarCampo = <K extends keyof AbismoPrefs>(campo: K, valor: AbismoPrefs[K]) => {
    const next: AbismoPrefs = {
      ...prefs,
      [campo]: valor,
      modo: "custom",
    };
    if (campo === "sustos" && valor === false) {
      next.sustoSilhueta = false;
      next.sustoCompraTentaculos = false;
      next.sustoBotaoFoge = false;
    } else if (campo === "sustos" && valor === true) {
      next.sustoSilhueta = true;
      next.sustoCompraTentaculos = true;
      next.sustoBotaoFoge = true;
    }
    onAtualizar(next);
  };

  return (
    <div
      className="gg-staff-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gg-staff-abismo-t"
      onClick={(e) => {
        if (e.target === e.currentTarget) onFechar();
      }}
    >
      <aside className="gg-staff-painel">
        <header className="gg-staff-hd">
          <div>
            <p className="gg-staff-tag">CONTROLE DA STAFF · SW3</p>
            <h3 id="gg-staff-abismo-t">Intensidade do Abismo</h3>
          </div>
          <button
            type="button"
            className="gg-modal-x"
            onClick={onFechar}
            aria-label="Fechar painel"
          >
            ✕
          </button>
        </header>

        <div className="gg-staff-presets" role="group" aria-label="Modos rápidos">
          <button
            type="button"
            className={`gg-staff-preset${prefs.modo === "calmo" ? " is-ativo" : ""}`}
            onClick={() => aplicarPreset("calmo")}
          >
            <strong>Calmo</strong>
            <span>Só atmosfera, sem sustos</span>
          </button>
          <button
            type="button"
            className={`gg-staff-preset${prefs.modo === "padrao" ? " is-ativo" : ""}`}
            onClick={() => aplicarPreset("padrao")}
          >
            <strong>Padrão</strong>
            <span>Equilíbrio do abismo</span>
          </button>
          <button
            type="button"
            className={`gg-staff-preset${prefs.modo === "pesadelo" ? " is-ativo" : ""}`}
            onClick={() => aplicarPreset("pesadelo")}
          >
            <strong>Pesadelo</strong>
            <span>Tudo no máximo</span>
          </button>
        </div>

        <div className="gg-staff-sliders">
          <label className="gg-staff-slider">
            <span>
              Escuridão <b>{Math.round(prefs.escuridao * 100)}%</b>
            </span>
            <input
              type="range"
              min={45}
              max={96}
              value={Math.round(prefs.escuridao * 100)}
              onChange={(e) => alterarCampo("escuridao", Number(e.target.value) / 100)}
            />
          </label>

          <label className="gg-staff-slider">
            <span>
              Raio da lanterna <b>{Math.round(prefs.raioLanterna)}px</b>
            </span>
            <input
              type="range"
              min={90}
              max={260}
              value={Math.round(prefs.raioLanterna)}
              onChange={(e) => alterarCampo("raioLanterna", Number(e.target.value))}
            />
          </label>

          <label className="gg-staff-slider">
            <span>
              Quantidade de tentáculos <b>{Math.round(prefs.qtdTentaculos * 100)}%</b>
            </span>
            <input
              type="range"
              min={0}
              max={160}
              step={5}
              value={Math.round(prefs.qtdTentaculos * 100)}
              onChange={(e) => alterarCampo("qtdTentaculos", Number(e.target.value) / 100)}
            />
          </label>

          <label className="gg-staff-slider">
            <span>
              Frequência de glitch <b>{Math.round(prefs.freqGlitch * 100)}%</b>
            </span>
            <input
              type="range"
              min={0}
              max={180}
              step={5}
              value={Math.round(prefs.freqGlitch * 100)}
              onChange={(e) => alterarCampo("freqGlitch", Number(e.target.value) / 100)}
            />
          </label>

          <label className="gg-staff-slider">
            <span>
              Volume do som <b>{Math.round(prefs.volumeSom * 100)}%</b>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(prefs.volumeSom * 100)}
              onChange={(e) => alterarCampo("volumeSom", Number(e.target.value) / 100)}
            />
          </label>
        </div>

        <div className="gg-staff-toggles">
          <label className="gg-staff-chk is-master">
            <input
              type="checkbox"
              checked={prefs.sustos}
              onChange={(e) => alterarCampo("sustos", e.target.checked)}
            />
            <span>Sustos (chave geral)</span>
          </label>

          <label className="gg-staff-chk">
            <input
              type="checkbox"
              checked={prefs.sustos && prefs.sustoSilhueta}
              disabled={!prefs.sustos}
              onChange={(e) => alterarCampo("sustoSilhueta", e.target.checked)}
            />
            <span>Silhueta no fundo (após 20s ocioso)</span>
          </label>

          <label className="gg-staff-chk">
            <input
              type="checkbox"
              checked={prefs.sustos && prefs.sustoCompraTentaculos}
              disabled={!prefs.sustos}
              onChange={(e) => alterarCampo("sustoCompraTentaculos", e.target.checked)}
            />
            <span>Compra com tentáculos na tela inteira</span>
          </label>

          <label className="gg-staff-chk">
            <input
              type="checkbox"
              checked={prefs.sustos && prefs.sustoBotaoFoge}
              disabled={!prefs.sustos}
              onChange={(e) => alterarCampo("sustoBotaoFoge", e.target.checked)}
            />
            <span>Botão de sair que foge (1ª vez)</span>
          </label>

          <label className="gg-staff-chk is-secret">
            <input
              type="checkbox"
              checked={prefs.itemSecretoAtivo}
              onChange={(e) => alterarCampo("itemSecretoAtivo", e.target.checked)}
            />
            <span>Item secreto ao digitar &ldquo;abismo&rdquo;</span>
          </label>
        </div>

        <p className="gg-staff-nota">
          As preferências de modo e intensidade são salvas automaticamente por usuário.
        </p>
      </aside>
    </div>
  );
}
