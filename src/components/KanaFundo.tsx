"use client";

import { useEffect } from "react";

const LINHA_1 =
  "忍 シノビ 火 風 水 雷 土 影 術 刃 巻 月 祭 ワールド 三 忍道 里 狐 鷹 炎 嵐 ";
const LINHA_2 =
  "シノビワールド 三 任務 修行 仲間 絆 夢 火の意志 風遁 雷遁 水遁 土遁 火遁 ";
const LINHA_3 =
  "巻物 手裏剣 苦無 印 結界 幻術 体術 剣術 忍術 封印 口寄せ 影分身 ";
const LINHA_4 =
  "血継限界 写輪眼 白眼 輪廻眼 仙術 螺旋 雷切 須佐能乎 木遁 氷遁 嵐遁 ";

/**
 * Faixa discreta de kana/kanji atravessando o fundo na diagonal (igual ao loja-sw3.html).
 * - 4 linhas alternando sentido (ida/volta) em -18deg, opacidade controlada (0.04–0.07).
 * - Pausa automaticamente quando a aba perde foco (visibilitychange).
 * - Desliga em prefers-reduced-motion, impressão e html.sem-kana (Ajustes › Conforto).
 */
export function KanaFundo() {
  useEffect(() => {
    const sync = () => {
      document.documentElement.classList.toggle("kana-pausa", document.hidden);
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      document.documentElement.classList.remove("kana-pausa");
    };
  }, []);

  return (
    <div className="kana-fundo" aria-hidden="true">
      <div className="kana-diag">
        <div className="kana-row k1 ida">
          <span>{LINHA_1.repeat(3)}</span>
          <span>{LINHA_1.repeat(3)}</span>
        </div>
        <div className="kana-row k2 volta">
          <span>{LINHA_2.repeat(3)}</span>
          <span>{LINHA_2.repeat(3)}</span>
        </div>
        <div className="kana-row k3 ida">
          <span>{LINHA_3.repeat(3)}</span>
          <span>{LINHA_3.repeat(3)}</span>
        </div>
        <div className="kana-row k4 volta">
          <span>{LINHA_4.repeat(3)}</span>
          <span>{LINHA_4.repeat(3)}</span>
        </div>
      </div>
    </div>
  );
}
