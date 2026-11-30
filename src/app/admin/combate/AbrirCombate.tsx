"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { abrirCombate } from "@/app/admin/combate/actions";
import { useAdminDados } from "@/app/admin/AdminDados";

/** Formulário "Abrir combate": Boss, HP máximo e recompensa por participante. */
export function AbrirCombate({
  aberto,
  missaoIdInicial,
  onFechar,
}: {
  aberto: boolean;
  missaoIdInicial?: number | null;
  onFechar: () => void;
}) {
  const { modoSupabase, mostrarToast } = useApp();
  const { missoes, combates, recarregar, setCombatesMock } = useAdminDados();
  const router = useRouter();
  const livres = missoes.filter((m) => m.ativa && !combates.some((c) => c.missaoId === m.id));

  const [missaoId, setMissaoId] = useState("");
  const [boss, setBoss] = useState("");
  const [img, setImg] = useState("");
  const [hp, setHp] = useState("20000");
  const [rec, setRec] = useState("1000");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    const inicial = missaoIdInicial ?? livres[0]?.id ?? "";
    setMissaoId(String(inicial));
    setBoss("");
    setImg("");
    setHp("20000");
    setRec(String(missoes.find((m) => m.id === Number(inicial))?.recompensaRyo ?? 1000));
    setErro(null);
  }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const hpN = parseInt(hp, 10);
    const recN = parseInt(rec, 10);
    const imgL = img.trim();
    if (!missaoId) return setErro("Escolha a missão.");
    if (boss.trim().length < 2 || boss.trim().length > 60) return setErro("O nome do Boss precisa ter de 2 a 60 caracteres.");
    if (imgL && !/^https:\/\//.test(imgL)) return setErro("O link da imagem precisa começar com https://.");
    if (!Number.isFinite(hpN) || hpN < 1 || hpN > 9_999_999) return setErro("O HP do Boss precisa ficar entre 1 e 9.999.999.");
    if (!Number.isFinite(recN) || recN < 0 || recN > 1_000_000) return setErro("A recompensa precisa ficar entre 0 e 1.000.000 S Ryō.");
    setEnviando(true);
    try {
      let novoId: number;
      if (modoSupabase) {
        const r = await abrirCombate({
          missaoId: Number(missaoId),
          bossNome: boss.trim(),
          bossImagemUrl: imgL || null,
          bossHpMax: hpN,
          recompensaRyo: recN,
        });
        if (!r.ok) return setErro(r.mensagem);
        novoId = r.data.id;
        await recarregar();
      } else {
        novoId = Date.now();
        const m = missoes.find((x) => x.id === Number(missaoId));
        setCombatesMock((lista) => [
          ...lista,
          {
            id: novoId,
            missaoId: Number(missaoId),
            missaoTitulo: m?.titulo ?? "Missão",
            status: "inscricoes",
            bossNome: boss.trim(),
            bossImagemUrl: imgL || null,
            bossHp: hpN,
            bossHpMax: hpN,
            recompensaRyo: recN,
            participantes: 0,
            lista: [],
            eventos: [],
          },
        ]);
      }
      mostrarToast("Combate aberto. O botão Participar já aparece na missão.");
      onFechar();
      router.push(`/admin/combate?c=${novoId}`);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <BottomSheet aberto={aberto} tituloId="abrir-cmb-t" onFechar={onFechar} className="stf-sheet">
      <form className="stf-form" onSubmit={enviar} noValidate>
        <h2 id="abrir-cmb-t" className="stf-h2">
          Abrir combate
        </h2>
        <p className="stf-meta">
          Enquanto as inscrições estiverem abertas, os jogadores veem o botão Participar na página da missão.
        </p>
        <label htmlFor="ac-missao">
          Missão
          <select id="ac-missao" value={missaoId} onChange={(e) => setMissaoId(e.target.value)}>
            {livres.length === 0 ? <option value="">Nenhuma missão ativa sem combate</option> : null}
            {livres.map((m) => (
              <option key={m.id} value={m.id}>
                {m.titulo} (rank {m.rank})
              </option>
            ))}
          </select>
        </label>
        <label htmlFor="ac-boss">
          Nome do Boss
          <input id="ac-boss" data-focus="" maxLength={60} placeholder="Ex.: Rei das Cinzas" value={boss} onChange={(e) => setBoss(e.target.value)} />
        </label>
        <label htmlFor="ac-img">
          Imagem do Boss (link https, opcional)
          <input id="ac-img" type="url" maxLength={500} placeholder="https://…" value={img} onChange={(e) => setImg(e.target.value)} />
        </label>
        <div className="stf-form-linha">
          <label htmlFor="ac-hp">
            HP máximo do Boss
            <input id="ac-hp" type="number" inputMode="numeric" min={1} value={hp} onChange={(e) => setHp(e.target.value)} />
          </label>
          <label htmlFor="ac-rec">
            Recompensa por participante (S Ryō)
            <input id="ac-rec" type="number" inputMode="numeric" min={0} value={rec} onChange={(e) => setRec(e.target.value)} />
          </label>
        </div>
        {erro ? (
          <p className="field-err" role="alert">
            {erro}
          </p>
        ) : null}
        <div className="stf-acoes">
          <button type="button" className="stf-btn sec" onClick={onFechar}>
            Cancelar
          </button>
          <button type="submit" className="stf-btn" disabled={enviando || livres.length === 0}>
            {enviando ? "Abrindo…" : "Abrir combate"}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
