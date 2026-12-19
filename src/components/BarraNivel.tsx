import { formatarRyo } from "@/lib/format";
import { progressoNivel } from "@/lib/nivel";
import "./barra-nivel.css";

interface BarraNivelProps {
  xp: number;
  /** Unlimited: passa do nível 100. */
  semTeto?: boolean;
  /** "compacta" = uma linha (ficha); "completa" = com o quanto falta. */
  variante?: "compacta" | "completa";
  className?: string;
}

/** Nível e XP do bot Iro: o nível sai do xp pela regra do bot (src/lib/nivel.ts). */
export function BarraNivel({ xp, semTeto, variante = "completa", className }: BarraNivelProps) {
  const p = progressoNivel(xp, semTeto);
  const rotulo = p.maximo
    ? `Nível ${p.nivel}, nível máximo. ${formatarRyo(p.xp)} XP.`
    : `Nível ${p.nivel}. ${formatarRyo(p.noNivel)} de ${formatarRyo(p.doNivel)} XP neste nível.`;

  return (
    <div className={`bn bn-${variante}${className ? ` ${className}` : ""}`}>
      <div className="bn-topo">
        <span className="bn-nivel">
          <small>Nv.</small> {p.nivel}
        </span>
        <span className="bn-xp">
          {p.maximo
            ? `${formatarRyo(p.xp)} XP · máximo`
            : `${formatarRyo(p.noNivel)} / ${formatarRyo(p.doNivel)} XP`}
        </span>
      </div>
      <div
        className="bn-trilho"
        role="progressbar"
        aria-label={rotulo}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={p.pct}
      >
        <span className="bn-fill" style={{ width: `${p.pct}%` }} />
      </div>
      {variante === "completa" ? (
        <small className="bn-falta">
          {p.maximo
            ? "Nível máximo alcançado"
            : `Faltam ${formatarRyo(p.faltam)} XP para o nível ${p.nivel + 1} · total ${formatarRyo(p.xp)} XP`}
        </small>
      ) : null}
    </div>
  );
}
