-- 0083: imagem da moeda Ryō editável pela staff (só aparência; não muda saldo nem preço).
-- null = imagem padrão do site. A troca fica na auditoria pelo gatilho audit_config.
begin;
alter table public.loja_config add column if not exists ryo_imagem_url text;

create or replace function public.staff_ryo_imagem_salvar(p_url text)
returns void language plpgsql security definer set search_path = public as $$
declare v text := nullif(btrim(coalesce(p_url, '')), '');
begin
  if not public.is_moderador() then
    raise exception 'sem_permissao' using detail = 'Só a staff edita a Loja de Ryō.';
  end if;
  -- Só a nota do site ou um arquivo enviado pela própria loja.
  if v is not null and v <> '/arte/ryo-nota.webp'
     and (char_length(v) > 500
          or v !~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/item-midia/[A-Za-z0-9/_-]+\.(png|jpe?g|webp|gif)$') then
    raise exception 'dados_invalidos' using detail = 'Envie a imagem pelo próprio site.';
  end if;
  update public.loja_config set ryo_imagem_url = v, updated_at = now()
   where id and ryo_imagem_url is distinct from v;
end $$;
revoke all on function public.staff_ryo_imagem_salvar(text) from public, anon;
grant execute on function public.staff_ryo_imagem_salvar(text) to authenticated;

notify pgrst, 'reload schema';
commit;
