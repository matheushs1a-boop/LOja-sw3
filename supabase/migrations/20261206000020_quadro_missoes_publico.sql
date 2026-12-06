-- =====================================================================
-- 0020 — Quadro de missões visível para quem não entrou
--
-- Como no protótipo da loja: qualquer visitante vê as missões ativas
-- (só leitura). Aceitar, entregar e desistir continuam exigindo login
-- (iniciar_missao etc. checam auth.uid()). A tabela missoes continua
-- fechada para anon; esta função expõe só os campos do quadro.
-- =====================================================================

create or replace function public.quadro_missoes()
returns table (id bigint, titulo text, descricao text, tipo public.missao_tipo,
               rank char(1), recompensa_ryo integer)
language sql stable security definer set search_path = public as $$
  select m.id, m.titulo, m.descricao, m.tipo, m.rank, m.recompensa_ryo
    from public.missoes m
   where m.ativa
   order by m.tipo, m.ordem, m.id
$$;

revoke all on function public.quadro_missoes() from public;
grant execute on function public.quadro_missoes() to anon, authenticated;
