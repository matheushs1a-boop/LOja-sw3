"use server";

import { revalidatePath } from "next/cache";
import { lerSessaoDiscord } from "@/lib/discord/sessao";
import { garantirContaSupabasePorDiscord } from "@/lib/discord/supabase-bridge";
import { BUCKET_AVATARES } from "@/lib/avatar-perfil";
import { createServerSupabase, createServiceSupabase } from "@/lib/supabase/server";
import type { Resultado } from "@/lib/supabase/erros";

const formatos: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/** `fotoRg` = link gravado no RG do bot (null se o bot não tem a linha ou a gravação falhou). */
export async function salvarAvatarAction(
  form: FormData,
): Promise<Resultado<{ url: string | null; fotoRg: string | null; avisoRg: string | null }>> {
  const restaurar = form.get("acao") === "restaurar";
  const arquivo = form.get("foto");
  let extensao: string | undefined;
  if (!restaurar) {
    if (!(arquivo instanceof File) || !arquivo.size || arquivo.size > 2 * 1024 * 1024) {
      return { ok: false, mensagem: "Escolha uma imagem de até 2 MB." };
    }
    const bytes = new Uint8Array(await arquivo.slice(0, 12).arrayBuffer());
    const texto = String.fromCharCode(...bytes);
    const tipo = arquivo.type;
    const assinaturaValida =
      (tipo === "image/png" && texto.startsWith("\x89PNG\r\n\x1a\n")) ||
      (tipo === "image/jpeg" && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) ||
      (tipo === "image/webp" && texto.startsWith("RIFF") && texto.slice(8) === "WEBP");
    if (!assinaturaValida) return { ok: false, mensagem: "Use uma imagem PNG, JPG ou WebP." };
    extensao = formatos[tipo];
  }

  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  const sessao = await lerSessaoDiscord();
  const conta = !user && sessao ? await garantirContaSupabasePorDiscord(sessao.user) : null;
  const id = user?.id ?? conta?.userId;
  if (!id) return { ok: false, mensagem: "Entre com o Discord para alterar sua foto." };

  const service = createServiceSupabase();
  const bucket = service.storage.from(BUCKET_AVATARES);
  const { data: perfil, error: erroPerfil } = await service
    .from("profiles").select("avatar_url").eq("id", id).single();
  if (erroPerfil) return { ok: false, mensagem: "Não foi possível carregar sua foto de perfil." };

  const avatarDiscord = sessao?.user.avatarUrl ?? user?.user_metadata?.avatar_url;
  let url = typeof avatarDiscord === "string" ? avatarDiscord : null;
  let caminho: string | undefined;
  if (extensao && arquivo instanceof File) {
    caminho = `${id}/${crypto.randomUUID()}.${extensao}`;
    const { error } = await bucket.upload(caminho, arquivo, { contentType: arquivo.type, cacheControl: "31536000" });
    if (error) return { ok: false, mensagem: "Não foi possível enviar a foto. Tente novamente." };
    url = bucket.getPublicUrl(caminho).data.publicUrl;
  }

  const atualizar = service.from("profiles").update({ avatar_url: url }).eq("id", id);
  const { data, error } = await (perfil.avatar_url === null
    ? atualizar.is("avatar_url", null)
    : atualizar.eq("avatar_url", perfil.avatar_url)).select("id").maybeSingle();
  if (error || !data) {
    if (caminho && !error) await bucket.remove([caminho]);
    return { ok: false, mensagem: "Não foi possível salvar a foto. Atualize a página e tente novamente." };
  }

  // A foto do RG do bot (player_status.fotodorgshinobi) acompanha a troca feita no site:
  // foto nova = o link novo; "Usar foto do Discord" = o link do avatar do Discord.
  // Só esta coluna, só da linha do próprio jogador; se o bot não tiver a linha, nada muda.
  let fotoRg: string | null = null;
  let avisoRg: string | null = null;
  if (url) {
    const { data: pf } = await service.from("profiles").select("discord_id").eq("id", id).maybeSingle();
    if (pf?.discord_id) {
      const { data: linhas, error: erroRg } = await service
        .from("player_status")
        .update({ fotodorgshinobi: url })
        .eq("user_id", String(pf.discord_id))
        .select("user_id");
      if (erroRg) {
        console.error("[avatar] falha ao gravar fotodorgshinobi", erroRg.message);
        avisoRg = "A foto do perfil mudou, mas não foi possível atualizar a foto do RG no bot.";
      } else if (linhas && linhas.length > 0) {
        fotoRg = url;
      }
    }
  }

  const prefixo = bucket.getPublicUrl(`${id}/`).data.publicUrl;
  const anterior = typeof perfil.avatar_url === "string" && perfil.avatar_url.startsWith(prefixo)
    ? perfil.avatar_url.slice(prefixo.length)
    : null;
  if (anterior && /^[a-f0-9-]+\.(png|jpg|webp)$/.test(anterior)) {
    await bucket.remove([`${id}/${anterior}`]);
  }

  revalidatePath("/", "layout");
  return { ok: true, data: { url, fotoRg, avisoRg } };
}
