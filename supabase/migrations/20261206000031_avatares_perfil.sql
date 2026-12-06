insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatares-perfil', 'avatares-perfil', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
