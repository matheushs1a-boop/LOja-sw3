"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useApp } from "@/context/AppContext";

const LINHA_1 =
  "忍 シノビ 火 風 水 雷 土 影 術 刃 巻 月 祭 ワールド 三 忍道 里 狐 鷹 炎 嵐 ";
const LINHA_2 =
  "シノビワールド 三 任務 修行 仲間 絆 夢 風遁 雷遁 水遁 土遁 火遁 ";
const LINHA_3 =
  "巻物 手裏剣 苦無 印 結界 幻術 体術 剣術 忍術 封印 口寄せ 影分身 ";
const LINHA_4 =
  "血継限界 一族 宿命 覚醒 継承 紋 魂 血 瞳 力 ";

const GARGANTA_1 = "虚 闇 眼 裂 喰 死 睨 獄 影 呪 歪 血 骨 叫 覗 裂 虚 闇 ";
const GARGANTA_2 = "見ている 逃げるな 虚圏 裂け目 闇市 呪い 目 骨 血 叫び ";
const GARGANTA_3 = "睨 虚 喰 裂 骨 血 呪 影 闇 死 獄 眼 歪 叫 覗 虚 喰 ";
const GARGANTA_4 = "後ろを見るな 開いた 虚 闇 眼 裂 喰 呪 死 骨 血 叫 ";

/**
 * Faixa discreta de kana/kanji atravessando o fundo na diagonal (7 linhas, idêntico ao loja-sw3.html).
 */
export function KanaFundo() {
  const pathname = usePathname();
  const { dentroDaGarganta } = useApp();
  const modoGarganta = dentroDaGarganta && !pathname?.startsWith("/admin");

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

  const l1 = (modoGarganta ? GARGANTA_1 : LINHA_1).repeat(3);
  const l2 = (modoGarganta ? GARGANTA_2 : LINHA_2).repeat(3);
  const l3 = (modoGarganta ? GARGANTA_3 : LINHA_3).repeat(3);
  const l4 = (modoGarganta ? GARGANTA_4 : LINHA_4).repeat(4);

  const linhas = [
    { cls: "k1 ida", txt: l1 },
    { cls: "k2 volta", txt: l2 },
    { cls: "k3 ida", txt: l3 },
    { cls: "k4 volta", txt: l4 },
    { cls: "k1 ida", txt: l2 },
    { cls: "k2 volta", txt: l3 },
    { cls: "k3 ida", txt: l4 },
  ];

  return (
    <div className="kana-fundo" aria-hidden="true">
      <div className="kana-diag">
        {linhas.map((row, idx) => (
          <div key={idx} className={`kana-row ${row.cls}`}>
            <span>{row.txt}</span>
            <span>{row.txt}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
