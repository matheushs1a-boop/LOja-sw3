export const BUCKET_AVATARES = "avatares-perfil";
export const FILTRO_AVATAR_DISCORD =
  `avatar_url.is.null,avatar_url.not.like.*/object/public/${BUCKET_AVATARES}/*`;
