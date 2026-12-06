-- =====================================================================
-- 0023 — Nome do jogador no Cartão do Player
--
-- O cartão mostra, nesta ordem: nome do personagem cadastrado → apelido no
-- servidor do RPG → nome de exibição do Discord. Os dois últimos não eram
-- guardados; esta migration só cria as colunas (aditiva, sem apagar nada).
--
-- * discord_nick: apelido no servidor, gravado a cada sincronização de cargos.
-- * discord_global_name: nome de exibição do Discord, gravado no login.
--
-- O jogador não escreve nessas colunas: só o servidor (service_role).
-- =====================================================================

alter table public.profiles
  add column if not exists discord_nick text
    check (discord_nick is null or char_length(discord_nick) <= 64),
  add column if not exists discord_global_name text
    check (discord_global_name is null or char_length(discord_global_name) <= 64);

comment on column public.profiles.discord_nick is
  'Apelido do jogador no servidor do RPG (sincronização de cargos). Só exibição.';
comment on column public.profiles.discord_global_name is
  'Nome de exibição do Discord (login). Só exibição.';

-- Garante que o próprio jogador não altere esses campos pelo cliente.
revoke update (discord_nick, discord_global_name) on public.profiles from anon, authenticated;
