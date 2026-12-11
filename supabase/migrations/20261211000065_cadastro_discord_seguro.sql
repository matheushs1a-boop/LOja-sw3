-- 0065 · S3: o cadastro não confia mais no discord_id que o próprio usuário manda.
--
-- Antes: handle_new_user gravava profiles.discord_id a partir de raw_user_meta_data.provider_id,
-- que qualquer pessoa preenche num auth.signUp público. Com o cadastro público ligado, alguém
-- criava uma conta com o Discord ID de outro jogador e gastava o saldo dele no Iro.
--
-- Agora o discord_id vem só de:
--   1. raw_app_meta_data.discord_id — só a service_role grava (supabase-bridge.ts, admin.createUser);
--   2. login pelo provider Discord do próprio Supabase (raw_app_meta_data.provider = 'discord',
--      que o Supabase grava; o usuário não escolhe).
-- Qualquer outro cadastro nasce sem discord_id (sem acesso a saldo do Iro).
-- (Não há regra pelo e-mail sintético: num signUp público o atacante escolhe e-mail E metadata.)
--
-- ORDEM: publicar o site com o app_metadata (commit do S3) ANTES de rodar esta migration.
-- Rodada antes, uma conta NOVA criada pelo site antigo nasceria sem discord_id e o login dela falharia.
-- A outra camada é de configuração: "Allow new users to sign up" DESLIGADO no painel do Auth.
--
-- Não muda contas existentes. Pode rodar no irobrain e no projeto novo.
-- Desfazer: supabase/desfazer/20261211000065_cadastro_discord_seguro_desfazer.sql

begin;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  a jsonb := coalesce(new.raw_app_meta_data, '{}'::jsonb);
  v_nome text;
  v_did text;
begin
  v_did := nullif(btrim(a ->> 'discord_id'), '');
  if v_did is null and a ->> 'provider' = 'discord' then
    v_did := coalesce(m ->> 'provider_id', m ->> 'sub');
  end if;
  if v_did is not null and v_did !~ '^[0-9]{5,25}$' then
    v_did := null;
  end if;

  v_nome := left(coalesce(m -> 'custom_claims' ->> 'global_name', m ->> 'full_name', m ->> 'name', ''), 40);
  if char_length(v_nome) < 2 then v_nome := 'Ninja sem nome'; end if;
  insert into public.profiles (id, discord_id, discord_username, nome_ninja, avatar_url)
  values (new.id, v_did, m ->> 'name', v_nome, m ->> 'avatar_url')
  on conflict (id) do nothing;
  return new;
end $$;

commit;
