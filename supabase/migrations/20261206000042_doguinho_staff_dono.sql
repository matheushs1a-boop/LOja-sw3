update public.discord_roles
set functional_category = 'administracao',
    metadata = (coalesce(metadata, '{}'::jsonb) - 'ambiguous')
      || '{"admin_tier":"dono","hide_from_character_profile":true}'::jsonb
where discord_role_id = '1134285397757792286';

insert into public.role_unlocks
  (discord_role_id, resource_type, resource_id, permission_type, requirement_group, requirement_mode, is_active, notes)
values
  ('1134285397757792286', 'admin', 'admin:painel', 'owner', 'default', 'any', true,
   'Doguinho da Staff: mesmas permissões do DONO')
on conflict (discord_role_id, resource_type, resource_id, permission_type, requirement_group) do nothing;
