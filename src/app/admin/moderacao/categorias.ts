/**
 * Categorias da aba Moderação. Para criar uma nova: adicione aqui e crie a pasta
 * src/app/admin/moderacao/<slug>/page.tsx — o menu interno aparece sozinho.
 */
export const CATEGORIAS_MODERACAO = [
  { href: "/admin/moderacao/spin", label: "Spin", descricao: "Spin de Clãs: clãs, pesos e giros extras." },
  { href: "/admin/moderacao/cupons", label: "Cupons", descricao: "Cupons de desconto e códigos com prêmio." },
  { href: "/admin/moderacao/recompensas", label: "Recompensas", descricao: "Lootboxes, entregas de S Ryō, S Token e histórico." },
] as const;
