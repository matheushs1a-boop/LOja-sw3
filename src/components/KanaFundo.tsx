"use client";

import { memo, useEffect } from "react";
import { usePathname } from "next/navigation";
import { useApp } from "@/context/AppContext";

const LINHA_1 =
  "忍 シノビ 火 風 水 雷 土 影 術 刃 巻 月 祭 ワールド 三 忍道 里 狐 鷹 炎 嵐 ".repeat(3);
const LINHA_2 =
  "シノビワールド 三 任務 修行 仲間 絆 夢 風遁 雷遁 水遁 土遁 火遁 ".repeat(3);
const LINHA_3 =
  "巻物 手裏剣 苦無 印 結界 幻術 体術 剣術 忍術 封印 口寄せ 影分身 ".repeat(3);
const LINHA_4 =
  "血継限界 一族 宿命 覚醒 継承 紋 魂 血 瞳 力 ".repeat(4);

const GARGANTA_1 = "虚 闇 眼 裂 喰 死 睨 獄 影 呪 歪 血 骨 叫 覗 裂 虚 闇 ".repeat(3);
const GARGANTA_2 = "見ている 逃げるな 虚圏 裂け目 闇市 呪い 目 骨 血 叫び ".repeat(3);
const GARGANTA_3 = "睨 虚 喰 裂 骨 血 呪 影 闇 死 獄 眼 歪 叫 覗 虚 喰 ".repeat(3);
const GARGANTA_4 = "後ろを見るな 開いた 虚 闇 眼 裂 喰 呪 死 骨 血 叫 ".repeat(4);

const LINHAS_PADRAO = [
  { cls: "k1 ida", txt: LINHA_1 },
  { cls: "k2 volta", txt: LINHA_2 },
  { cls: "k3 ida", txt: LINHA_3 },
  { cls: "k4 volta", txt: LINHA_4 },
  { cls: "k1 ida", txt: LINHA_2 },
  { cls: "k2 volta", txt: LINHA_3 },
  { cls: "k3 ida", txt: LINHA_4 },
] as const;

const LINHAS_GARGANTA = [
  { cls: "k1 ida", txt: GARGANTA_1 },
  { cls: "k2 volta", txt: GARGANTA_2 },
  { cls: "k3 ida", txt: GARGANTA_3 },
  { cls: "k4 volta", txt: GARGANTA_4 },
  { cls: "k1 ida", txt: GARGANTA_2 },
  { cls: "k2 volta", txt: GARGANTA_3 },
  { cls: "k3 ida", txt: GARGANTA_4 },
] as const;

/**
 * Faixa discreta de kana/kanji atravessando o fundo na diagonal (7 linhas, idêntico ao loja-sw3.html).
 */
export const KanaFundo = memo(function KanaFundo() {
  const pathname = usePathname();
  const { dentroDaGarganta } = useApp();
  const modoGarganta = dentroDaGarganta && !pathname?.startsWith("/admin");

  useEffect(() => {
    const sync = () => {
      document.documentElement.classList.toggle("kana-pausa", document.hidden);
      document.documentElement.classList.toggle("sw-aba-oculta", document.hidden);
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      document.documentElement.classList.remove("kana-pausa");
      document.documentElement.classList.remove("sw-aba-oculta");
    };
  }, []);

  const linhas = modoGarganta ? LINHAS_GARGANTA : LINHAS_PADRAO;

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
});
