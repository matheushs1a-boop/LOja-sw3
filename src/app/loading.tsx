import { IndicadorCarregamento } from "@/components/IndicadorCarregamento";

export default function Loading() {
  return (
    <p className="empty carregamento-painel">
      <IndicadorCarregamento />
    </p>
  );
}
