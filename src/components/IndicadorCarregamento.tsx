import Image from "next/image";
import simbolo from "../../public/arte/indicador-carregamento.png";
import "./indicador-carregamento.css";

export function IndicadorCarregamento({
  texto = "Carregando…",
  compacto = false,
}: {
  texto?: string;
  compacto?: boolean;
}) {
  return (
    <span className="indicador-carregamento" role="status">
      <Image
        src={simbolo}
        alt=""
        width={compacto ? 20 : 44}
        height={compacto ? 20 : 44}
        loading="eager"
        unoptimized
      />
      <span>{texto}</span>
    </span>
  );
}
