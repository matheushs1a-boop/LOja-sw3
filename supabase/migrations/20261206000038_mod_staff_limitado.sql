-- 0038 · Mod do Discord volta a ser staff do SITE, não do painel.
--
-- Desfaz a parte da 0034 que dava ao cargo staff (Mod) as mesmas capacidades do ADM.
-- O Mod continua editando o conteúdo do site pelo Modo Staff (itens, eventos, mural,
-- fichas, Arquivo Shinobi e recompensas) via public.is_moderador() (0032), mas não
-- entra no /admin: Garganta, missões, auditoria, cupons, combate e notas são só de
-- ADM e DONO, que é o que public.is_staff() volta a significar.
--
-- Mantido da 0034: public.is_adm() e as travas de ajustar_ryo / inventario_ajustar
-- ("staff não premia outro membro da staff"), que continuam corretas.

begin;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select cargo::text in ('admin', 'dono') from public.profiles where id = auth.uid()), false)
$$;

-- Catálogo de cargos: o Mod volta a ter só leitura do painel (como antes da 0034).
update public.role_unlocks
   set permission_type = 'read',
       notes = 'Mod: consulta de cargos, históricos e moderação'
 where discord_role_id = '1134285166848790569'
   and resource_type = 'admin'
   and resource_id = 'admin:painel'
   and permission_type = 'manage'
   and not exists (
     select 1 from public.role_unlocks r
      where r.discord_role_id = '1134285166848790569'
        and r.resource_type = 'admin' and r.resource_id = 'admin:painel'
        and r.permission_type = 'read'
   );

commit;
