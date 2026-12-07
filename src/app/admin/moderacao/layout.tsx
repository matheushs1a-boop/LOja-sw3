import { AbasModeracao } from "./AbasModeracao";
import "./moderacao.css";

export default function ModeracaoLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mod-area">
      <AbasModeracao />
      {children}
    </div>
  );
}
