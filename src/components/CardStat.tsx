"use client";

export interface CardStatProps {
  valor: string | number;
  rotulo: string;
  destaque?: "padrao" | "gold" | "warn";
  variante?: "boxed" | "grid";
}

export function CardStat({
  valor,
  rotulo,
  destaque = "padrao",
  variante = "boxed",
}: CardStatProps) {
  const classes = [
    "stat-card",
    variante === "boxed" ? "boxed" : "",
    destaque === "gold" ? "gold" : "",
    destaque === "warn" ? "warn" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classes}>
      <b>{valor}</b>
      <small>{rotulo}</small>
    </div>
  );
}
