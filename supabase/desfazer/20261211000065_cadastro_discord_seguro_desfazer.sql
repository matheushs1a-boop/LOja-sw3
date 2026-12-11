-- Desfaz a 0065: volta handle_new_user para a versão que estava no irobrain em 11/12/2026
-- (confia em raw_user_meta_data.provider_id; reabre o S3 se o cadastro público estiver ligado).

begin;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_nome text;
begin
  v_nome := left(coalesce(m -> 'custom_claims' ->> 'global_name', m ->> 'full_name', m ->> 'name', ''), 40);
  if char_length(v_nome) < 2 then v_nome := 'Ninja sem nome'; end if;
  insert into public.profiles (id, discord_id, discord_username, nome_ninja, avatar_url)
  values (new.id, coalesce(m ->> 'provider_id', m ->> 'sub'), m ->> 'name', v_nome, m ->> 'avatar_url')
  on conflict (id) do nothing;
  return new;
end $$;

commit;
