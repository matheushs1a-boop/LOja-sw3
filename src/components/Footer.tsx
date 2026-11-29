import Link from "next/link";
import { NarutoText } from "@/components/NarutoText";

export function Footer() {
  return (
    <footer className="rodape">
      <div className="rodape-in">
        <div>
          <span className="logo-sw3" aria-hidden="true">
            SW3
          </span>
          <h2>
            <NarutoText>Shinobi World 3</NarutoText>
          </h2>
          <p>
            Loja oficial do RPG de ninjas no Discord. Itens comprados com Ryō e
            entregues pela staff durante o RP.
          </p>
        </div>

        <div>
          <h2>
            <NarutoText>Atalhos</NarutoText>
          </h2>
          <ul>
            <li>
              <Link href="/loja">Loja</Link>
            </li>
            <li>
              <Link href="/eventos">Eventos</Link>
            </li>
            <li>
              <Link href="/mural">Mural</Link>
            </li>
            <li>
              <Link href="/perfil">Meu ninja</Link>
            </li>
          </ul>
        </div>

        <div>
          <h2>
            <NarutoText>Créditos</NarutoText>
          </h2>
          <p>Arte: thumb oficial &ldquo;Ninja Trinity&rdquo; do SW3.</p>
          <p>Fonte de títulos: Ninja Naruto, por sk89q / The Risen Realm.</p>
          <small>Projeto de fãs, sem vínculo com os detentores de Naruto.</small>
        </div>
      </div>
    </footer>
  );
}
