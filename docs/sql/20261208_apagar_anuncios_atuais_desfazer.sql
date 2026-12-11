-- Desfaz: volta a publicar os 6 anúncios que estavam no ar em 08/12/2026.
update public.mural_posts set status = 'publicado' where id in (10, 11, 12, 13, 14, 15);
