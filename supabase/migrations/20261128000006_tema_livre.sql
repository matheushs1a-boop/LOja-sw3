-- =====================================================================
-- Loja SW3 — 0006: cor do tema livre (roda de cores)
-- tema_cor passa a aceitar qualquer cor em #RRGGBB, além dos nomes antigos.
-- O site só guarda a cor ESCOLHIDA; a paleta (variações e contraste) é calculada no front.
-- =====================================================================
alter table public.profiles drop constraint if exists profiles_tema_cor_check;
update public.profiles set tema_cor = case tema_cor
    when 'vermelho' then '#D72F2A' when 'verde' then '#23A55A' when 'azul' then '#2F7BEA'
    when 'roxo' then '#8B4FE6' when 'laranja' then '#E5761A' when 'rosa' then '#E0457B'
    else tema_cor end;
alter table public.profiles alter column tema_cor set default '#D72F2A';
alter table public.profiles add constraint profiles_tema_cor_check check (tema_cor ~ '^#[0-9A-F]{6}$');
-- Sempre em maiúsculas, para comparar e cachear sem surpresa.
create or replace function public.normalizar_tema_cor()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.tema_cor := upper(new.tema_cor);
  return new;
end $$;
drop trigger if exists profiles_tema_cor_upper on public.profiles;
create trigger profiles_tema_cor_upper before insert or update of tema_cor on public.profiles
  for each row execute function public.normalizar_tema_cor();
