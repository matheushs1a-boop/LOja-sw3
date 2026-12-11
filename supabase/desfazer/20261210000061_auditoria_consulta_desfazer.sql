-- Desfaz a 0061 (aplicada em produção em 10/12/2026 pelo Codex).
-- ANTES: /api/admin/auditoria (página de auditoria paginada) usa auditoria_pagina.
-- O índice é só desempenho; remover não perde dado.

begin;

drop function if exists public.auditoria_pagina(timestamptz, bigint, text, text, uuid, date, date, text, boolean);
drop index if exists public.audit_log_criado_id_idx;

commit;
