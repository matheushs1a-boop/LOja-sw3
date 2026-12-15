"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { NarutoText } from "@/components/NarutoText";
import { ThumbItem } from "@/components/ThumbItem";
import { proximoIdRyo, salvarItemRyo } from "@/app/loja/ryo-item-actions";
import type { DetalheItemRyo } from "@/app/loja/ryo-actions";
import "@/components/loja-ryo.css";

// Formulário "Editar item" / "Novo item" da Loja de Ryō. Grava em leth_shop_stock pelas
// regras do !additem do bot (staff_ryo_item_salvar, 0073), então o Discord mostra o mesmo.

/** Estoque de 80 a 99 é infinito no bot (não baixa); o formulário usa 99 para "infinito". */
const ESTOQUE_INFINITO = 99;
const ehFaixaInfinita = (n: number) => n >= 80 && n <= 99;

/** ISO → valor do <input type="datetime-local"> no horário de Brasília (UTC−3, sem horário de verão). */
function isoParaBrasilia(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 16);
}

function brasiliaParaIso(local: string) {
  return local ? `${local}:00-03:00` : "";
}

function lerRequisitos(codigo: string) {
  let level = "";
  const cargos: string[] = [];
  for (const parte of codigo.split(",")) {
    const [tipo, valor] = parte.split(":");
    if (tipo === "level" && valor) level = valor;
    else if (tipo === "cargo" && valor) cargos.push(valor);
  }
  return { level, cargos: cargos.join(", ") };
}

export function EditorItemRyo({
  item,
  categorias = [],
  fechar,
  concluido,
}: {
  /** null = item novo. */
  item: DetalheItemRyo | null;
  /** Categorias já usadas na loja (sugestões). */
  categorias?: string[];
  fechar: () => void;
  /** `mudou` = o item foi alterado por outra pessoa/compra: quem chamou recarrega os dados. */
  concluido: (r: { id: string; criado: boolean } | { mudou: true; mensagem: string }) => void;
}) {
  const req = lerRequisitos(item?.requisitos_codigo ?? "");
  const [itemId, setItemId] = useState(item?.id ?? "");
  const [nome, setNome] = useState(item?.nome ?? "");
  const [descricao, setDescricao] = useState(item?.descricao ?? "");
  const [categoria, setCategoria] = useState(item?.categoria ?? "");
  const [valor, setValor] = useState(item ? String(item.valor) : "");
  const [infinito, setInfinito] = useState(item ? ehFaixaInfinita(item.quantidade) : true);
  const [estoque, setEstoque] = useState(item && !ehFaixaInfinita(item.quantidade) ? String(item.quantidade) : "10");
  const [usosInfinitos, setUsosInfinitos] = useState(item ? item.usos === 0 : false);
  const [usos, setUsos] = useState(item && item.usos > 0 ? String(item.usos) : "1");
  const [level, setLevel] = useState(req.level);
  const [cargos, setCargos] = useState(req.cargos);
  const [semPrazo, setSemPrazo] = useState(!item?.disponivel_ate);
  const [prazo, setPrazo] = useState(isoParaBrasilia(item?.disponivel_ate ?? null));
  const [imagem, setImagem] = useState(item?.imagem ?? "");
  const [ativo, setAtivo] = useState(item ? item.ativo : true);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const enviando = useRef(false);

  // Item novo: sugere o próximo ID livre a partir de 1000 (os excluídos contam).
  useEffect(() => {
    if (item) return;
    let vivo = true;
    void proximoIdRyo().then((r) => {
      if (vivo && r.ok) setItemId((atual) => atual || r.data);
    });
    return () => {
      vivo = false;
    };
  }, [item]);

  const valorNum = Number(valor);
  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    if (enviando.current) return;
    setErro(null);
    if (!/^[0-9]{4,6}$/.test(itemId) || Number(itemId) < 1000) return setErro("ID: número de 1000 a 999999.");
    const nomeLimpo = nome.trim().replace(/\s+/g, " ");
    if (!nomeLimpo || /[|`@]/.test(nomeLimpo)) return setErro("Nome: de 1 a 60 caracteres, sem |, crase ou @.");
    if (/^[0-9]+$/.test(nomeLimpo)) return setErro("O nome não pode ser só números (o bot confundiria com um ID).");
    if (!categoria.trim()) return setErro("Informe a categoria.");
    if (!/^[0-9]{1,9}$/.test(valor)) return setErro("Preço: número inteiro de Ryō (0 = não vende).");
    const qtd = infinito ? ESTOQUE_INFINITO : Number(estoque);
    if (!infinito) {
      if (!/^[0-9]{1,7}$/.test(estoque)) return setErro("Estoque: número inteiro.");
      if (ehFaixaInfinita(qtd)) {
        return setErro("No bot, estoque de 80 a 99 vale como infinito. Marque “Estoque infinito” ou use até 79 (ou 100 ou mais).");
      }
    }
    const usosNum = usosInfinitos ? 0 : Number(usos);
    if (!usosInfinitos && (!/^[0-9]{1,7}$/.test(usos) || usosNum < 1 || usosNum > 1_000_000)) {
      return setErro("Usos: de 1 a 1.000.000 (ou marque “Usos infinitos”).");
    }
    if (level && (!/^[0-9]{1,3}$/.test(level) || Number(level) < 1)) return setErro("Level mínimo: de 1 a 999 (ou vazio).");
    const idsCargo = cargos.split(/[\s,;]+/).map((c) => c.replace(/[<@&>]/g, "")).filter(Boolean);
    if (idsCargo.some((c) => !/^[0-9]{15,21}$/.test(c))) return setErro("Cargos: IDs numéricos do Discord (15 a 21 dígitos).");
    const requisitos = [...(level ? [`level:${Number(level)}`] : []), ...[...new Set(idsCargo)].map((c) => `cargo:${c}`)].join(",");
    if (!semPrazo && !prazo) return setErro("Escolha a data do prazo de venda ou marque “Sem prazo”.");
    if (imagem.trim() && !/^https?:\/\/[^\s<>]+\.[^\s<>]+$/.test(imagem.trim())) {
      return setErro("Imagem: um link começando com http:// ou https:// (ou vazio).");
    }

    enviando.current = true;
    setSalvando(true);
    try {
      const r = await salvarItemRyo({
        itemId,
        versao: item?.versao ?? null,
        dados: {
          nome: nomeLimpo,
          descricao: descricao.trim(),
          categoria: categoria.trim(),
          valor: valorNum,
          quantidade: qtd,
          usos: usosNum,
          requisitos,
          imagem: imagem.trim(),
          disponivel_ate: semPrazo ? "" : brasiliaParaIso(prazo),
          ativo: ativo && valorNum > 0,
        },
      });
      if (!r.ok) {
        if (r.campo === "versao") {
          concluido({ mudou: true, mensagem: r.mensagem });
          return;
        }
        setErro(r.mensagem);
        return;
      }
      concluido({ id: r.data.id, criado: r.data.criado });
    } catch {
      setErro("Não foi possível falar com o servidor. Tente de novo.");
    } finally {
      enviando.current = false;
      setSalvando(false);
    }
  };

  return (
    <BottomSheet aberto tituloId="h-editor-ryo" onFechar={salvando ? () => {} : fechar} className="wide">
      <h2 id="h-editor-ryo" style={{ fontSize: "1.35rem", marginBottom: 6 }}>
        <NarutoText>{item ? "Editar item" : "Novo item da Loja de Ryō"}</NarutoText>
      </h2>
      <p className="hint" style={{ marginTop: 0, textAlign: "left" }}>
        Grava direto na loja do bot: o Discord mostra a mudança na próxima vez que a loja for aberta.
      </p>
      <form className="tform ryo-form" onSubmit={(e) => void salvar(e)} noValidate>
        <div className="row2">
          <label>
            ID {item ? "(não muda)" : "(sugerido: o próximo livre)"}
            <input inputMode="numeric" maxLength={6} value={itemId} disabled={Boolean(item)}
              onChange={(e) => setItemId(e.target.value.replace(/\D/g, ""))} />
          </label>
          <label>
            Nome
            <input maxLength={60} autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Kunai de Prata" />
          </label>
        </div>

        <label>
          Descrição curta ({descricao.trim().length}/500 — aparece no cartão e no bot)
          <textarea rows={3} maxLength={500} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        </label>

        <div className="row2">
          <label>
            Categoria (a do bot)
            <input maxLength={50} list="ryo-categorias" value={categoria} onChange={(e) => setCategoria(e.target.value)}
              placeholder="Ex.: Arma Ninja, Consumível, Tecnicas" />
            <datalist id="ryo-categorias">
              {categorias.map((c) => <option key={c} value={c} />)}
            </datalist>
          </label>
          <label>
            Preço em Ryō (0 = não vende)
            <input inputMode="numeric" maxLength={9} value={valor} onChange={(e) => setValor(e.target.value.replace(/\D/g, ""))} />
          </label>
        </div>
        <p className="hint" style={{ margin: "-4px 0 4px" }}>
          No site, Consumível/Substância vira a seção Substância, Técnica/Suporte vira Suporte e o resto fica em Item.
        </p>

        <fieldset>
          <legend>Estoque e usos</legend>
          <label>
            <input type="checkbox" checked={infinito} onChange={(e) => setInfinito(e.target.checked)} />
            Estoque infinito (no bot, estoque de 80 a 99 nunca baixa; o site grava 99)
          </label>
          {infinito ? null : (
            <label>
              Estoque (não use de 80 a 99)
              <input inputMode="numeric" maxLength={7} value={estoque} onChange={(e) => setEstoque(e.target.value.replace(/\D/g, ""))} />
            </label>
          )}
          <label>
            <input type="checkbox" checked={usosInfinitos} onChange={(e) => setUsosInfinitos(e.target.checked)} />
            Usos infinitos
          </label>
          {usosInfinitos ? null : (
            <label>
              Usos por unidade
              <input inputMode="numeric" maxLength={7} value={usos} onChange={(e) => setUsos(e.target.value.replace(/\D/g, ""))} />
            </label>
          )}
        </fieldset>

        <fieldset>
          <legend>Requisitos (todos obrigatórios)</legend>
          <div className="row2">
            <label>
              Level mínimo (vazio = nenhum)
              <input inputMode="numeric" maxLength={3} value={level} onChange={(e) => setLevel(e.target.value.replace(/\D/g, ""))} />
            </label>
            <label>
              IDs de cargo do Discord (separe por vírgula)
              <input autoComplete="off" value={cargos} onChange={(e) => setCargos(e.target.value)}
                placeholder="Ex.: 1134285247962423356" />
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend>Prazo de venda</legend>
          <label>
            <input type="checkbox" checked={semPrazo} onChange={(e) => setSemPrazo(e.target.checked)} />
            Sem prazo
          </label>
          {semPrazo ? null : (
            <label>
              À venda até (horário de Brasília)
              <input type="datetime-local" value={prazo} onChange={(e) => setPrazo(e.target.value)} />
            </label>
          )}
        </fieldset>

        <fieldset>
          <legend>Imagem (link)</legend>
          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <label style={{ flex: "1 1 240px" }}>
              Link da imagem (vazio = arte gerada pelo nome)
              <input type="url" maxLength={500} value={imagem} onChange={(e) => setImagem(e.target.value)} placeholder="https://..." />
            </label>
            {/^https?:\/\/\S+\.\S+$/.test(imagem.trim()) ? (
              <ThumbItem src={imagem.trim()} alt="Prévia da imagem" size={72} moldura />
            ) : null}
          </div>
          <p className="hint" style={{ margin: 0 }}>
            O envio de arquivo volta quando as imagens passarem para o R2. Por enquanto, cole um link.
          </p>
        </fieldset>

        <label>
          <input type="checkbox" checked={ativo && valorNum > 0} disabled={!(valorNum > 0)}
            onChange={(e) => setAtivo(e.target.checked)} />
          À venda {valorNum > 0 ? "" : "(defina um preço maior que 0)"}
        </label>

        {erro ? <p className="field-err" role="alert">{erro}</p> : null}
        <div className="acts">
          <button type="button" className="btn sec" onClick={fechar} disabled={salvando}>
            <NarutoText>Cancelar</NarutoText>
          </button>
          <button type="submit" className="btn" disabled={salvando}>
            <NarutoText>{salvando ? "Salvando..." : item ? "Salvar item" : "Criar item"}</NarutoText>
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
