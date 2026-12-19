-- Desfaz a 0082. O site volta a usar auditoria_pagina (sem local, motivo na lista nem botões). Nenhum dado muda.
begin;
drop function if exists public.auditoria_lista(timestamptz, bigint, text, text, uuid, date, date, text, text, boolean, boolean);
drop function if exists public.auditoria_local(text, text);
notify pgrst, 'reload schema';
commit;
