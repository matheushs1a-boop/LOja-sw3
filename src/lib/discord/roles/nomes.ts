// Nomes como aparecem para o jogador. O banco continua com o nome e o ID
// originais do Discord; só a exibição passa por aqui.

const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u200d\ufe0e\ufe0f\u20e3]/gu;
const SHORTCODE = /:[a-z0-9_+-]{2,32}:/gi;
// Só enfeites comuns nas pontas; parênteses, "+" e "%" ficam (ex.: "+50% XP").
const ENFEITE_BORDA =
  /^[\s\-_=~*•·・|/\\.,:;!?'"`´^°˚✦✧★☆◆◇■□▪▫►◄▶◀→←»«《》「」『』【】〔〕[\]⟨⟩<>♡♥♦❖✿❀⋆⊱⊰꒰꒱\uffa0\u3164\u1160]+|[\s\-_=~*•·・|/\\.,:;!?'"`´^°˚✦✧★☆◆◇■□▪▫►◄▶◀→←»«《》「」『』【】〔〕[\]⟨⟩<>♡♥♦❖✿❀⋆⊱⊰꒰꒱\uffa0\u3164\u1160]+$/gu;

/** Tira emoji, :shortcode:, letras "fantasia" (𝐀, Ａ) e enfeites das pontas. */
export function limparNomeCargo(original: string): string {
  const limpo = original
    // Letras matemáticas (𝐀) e de largura total (Ａ) viram letras comuns; "º" fica.
    .replace(/[\u{1D400}-\u{1D7FF}\uFF01-\uFF5E]/gu, (c) => c.normalize("NFKC"))
    .replace(SHORTCODE, " ")
    .replace(EMOJI, " ")
    .replace(/\s+/g, " ")
    .replace(ENFEITE_BORDA, "")
    .trim();
  if (!limpo) return original.trim();
  return limpo.replace(/^\p{Ll}/u, (letra) => letra.toLocaleUpperCase("pt-BR"));
}

export const NOME_PADRAO_PERFIL = "Ninja sem nome";

export interface FontesDoNome {
  nomeNinja?: string | null;
  cadastroCompleto?: boolean | null;
  apelidoServidor?: string | null;
  nomeExibicaoDiscord?: string | null;
  usuarioDiscord?: string | null;
}

/**
 * Prioridade: nome do personagem cadastrado → apelido no servidor →
 * nome de exibição do Discord → nome salvo no perfil → @usuário.
 */
export function resolverNomeExibicao(f: FontesDoNome): string | null {
  const valido = (v?: string | null) => {
    const t = v ? limparNomeCargo(v) : "";
    return t.length >= 2 && t !== NOME_PADRAO_PERFIL ? t : null;
  };
  return (
    (f.cadastroCompleto ? valido(f.nomeNinja) : null) ??
    valido(f.apelidoServidor) ??
    valido(f.nomeExibicaoDiscord) ??
    valido(f.nomeNinja) ??
    valido(f.usuarioDiscord)
  );
}

/** "Limit Broken II" → "LB II"; outros nomes ficam como estão. */
export function seloLimitBreak(nome: string): string {
  const m = /limit\s*broken?\s+([IVX]+)/i.exec(nome);
  return m ? `LB ${m[1].toUpperCase()}` : nome;
}

/** Kanji da patente pelo nome do cargo (sem inventar quando não reconhece). */
export function kanjiPatente(nome: string | null | undefined): string {
  const n = (nome ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (/kage/.test(n)) return "影";
  if (/anbu/.test(n)) return "暗部";
  if (/elite|especial/.test(n)) return "特上";
  if (/jou?n/.test(n)) return "上忍";
  if (/chu+n/.test(n)) return "中忍";
  if (/gen+in/.test(n)) return "下忍";
  if (/estudante|academia/.test(n)) return "学生";
  return "忍";
}
