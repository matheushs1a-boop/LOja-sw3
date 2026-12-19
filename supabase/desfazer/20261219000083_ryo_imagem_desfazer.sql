-- Desfaz a 0083. O site volta sozinho para a imagem padrão do Ryō.
begin;
drop function if exists public.staff_ryo_imagem_salvar(text);
alter table public.loja_config drop column if exists ryo_imagem_url;
notify pgrst, 'reload schema';
commit;
