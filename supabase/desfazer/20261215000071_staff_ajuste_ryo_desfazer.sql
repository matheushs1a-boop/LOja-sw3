-- Desfaz a 0071. Os saldos de Ryō já ajustados continuam no bot (player_vars); só some o
-- histórico dos ajustes. Exporte ryo_ajustes antes, se quiser guardar o registro.
begin;
drop function if exists public.staff_saldos_ryo(uuid[]);
drop function if exists public.staff_ajustar_ryo(uuid[], bigint, text, uuid);
drop table if exists public.ryo_ajustes;
commit;
