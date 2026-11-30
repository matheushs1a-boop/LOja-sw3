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
            Loja do RPG de ninjas no Discord. Itens comprados com Ryō (moeda
            fictícia) e entregues pela staff durante o RP.
          </p>
          <p style={{ marginTop: 8 }}>
            <small>
              Responsável pelos dados (LGPD): Staff do servidor Shinobi World 3
              via canal de suporte no Discord.
            </small>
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
              <Link href="/missoes">Missões</Link>
            </li>
            <li>
              <Link href="/golpes">Golpes</Link>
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
            <NarutoText>Informações</NarutoText>
          </h2>
          <ul>
            <li>
              <Link href="/ajuda">Ajuda e FAQ</Link>
            </li>
            <li>
              <Link href="/privacidade">Privacidade e LGPD</Link>
            </li>
            <li>
              <Link href="/termos">Termos de uso</Link>
            </li>
            <li>
              <Link href="/status">Status do sistema</Link>
            </li>
          </ul>
          <p style={{ marginTop: 10 }}>
            Fonte de títulos: Ninja Naruto, por sk89q / The Risen Realm.
          </p>
          <small>Projeto de fãs, sem vínculo com os detentores de Naruto.</small>
        </div>
      </div>
    </footer>
  );
}
