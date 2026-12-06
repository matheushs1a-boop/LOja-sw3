-- 0039 · Cargo "Visualizador de Cargo" (1532396274194841800) = mesmos benefícios do Mod.
--
-- O site trata esse cargo como o Mod: na sincronização vira profiles.cargo = 'staff'
-- (src/lib/discord/config.ts → MOD_ROLE_IDS). Aqui só entra a associação no catálogo,
-- igual à do Mod depois da 0038 (painel em modo leitura).

insert into public.role_unlocks
  (discord_role_id, resource_type, resource_id, permission_type, requirement_group, requirement_mode, is_active, notes)
values
  ('1532396274194841800', 'admin', 'admin:painel', 'read', 'default', 'any', true,
   'Visualizador de Cargo: mesmos benefícios do Mod')
on conflict (discord_role_id, resource_type, resource_id, permission_type, requirement_group) do nothing;
