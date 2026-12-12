import Link from "next/link";
import { NarutoText } from "@/components/NarutoText";

export function Footer() {
  return (
    <footer className="rodape">
      <div className="rodape-in">
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/arte/logo-sw3-200.webp"
            alt="Shinobi World 3: Ninja Trinity"
            className="footer-logo"
            width={107}
            height={76}
            loading="lazy"
            decoding="async"
          />
          <p>
            Loja do RPG de ninjas Shinobi World 3: Ninja Trinity, jogado no Discord. Armas,
            pergaminhos, jutsus, missões e equipamentos adquiridos com S Ryō.
          </p>
        </div>

        <div>
          <h2>
            <NarutoText>Atalhos</NarutoText>
          </h2>
          <ul>
            <li>
              <Link href="/loja">Loja de equipamentos</Link>
            </li>
            <li>
              <Link href="/eventos">Eventos e dossiês</Link>
            </li>
            <li>
              <Link href="/mural">Mural e missões</Link>
            </li>
            <li>
              <Link href="/perfil">Meu ninja e inventário</Link>
            </li>
            <li>
              <Link href="/ajustes">Ajustes de aparência</Link>
            </li>
          </ul>
        </div>

        <div>
          <h2>
            <NarutoText>Créditos</NarutoText>
          </h2>
          <p>Arte: thumb e logo oficiais “Ninja Trinity” do SW3.</p>
          <p>Fonte de títulos: Ninja Naruto, por sk89q / The Risen Realm.</p>
          <p>Brasões dos clãs: <a href="/giros/creditos.txt">autores e licenças</a>, via Wikimedia Commons.</p>
          <small>Projeto de fãs, sem vínculo com os detentores de Naruto.</small>
          <small className="rodape-legal">
            <Link href="/privacidade">Privacidade e LGPD</Link> · <Link href="/termos">Termos de uso</Link> ·{" "}
            <Link href="/ajuda">Ajuda</Link>
          </small>
        </div>
      </div>
    </footer>
  );
}
