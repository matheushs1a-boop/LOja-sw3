-- =====================================================================
-- 0018 — Cadastro inicial do ninja
--
-- A conta continua sendo criada pelo login com Discord (handle_new_user).
-- Esta migration só marca se o jogador já confirmou o nome do ninja no
-- primeiro acesso e cria a RPC que faz essa confirmação.
--
-- * profiles.cadastro_completo: false para contas novas.
--   Quem já tem conta (antes desta migration) é marcado como completo.
-- * completar_cadastro(p_nome): o jogador logado escolhe o nome do ninja.
--   Vila, clã, rank, elementos e atributos continuam com a staff.
-- =====================================================================

alter table public.profiles
  add column if not exists cadastro_completo boolean not null default false;

-- Contas que já existiam não precisam passar pelo cadastro de novo.
update public.profiles set cadastro_completo = true where cadastro_completo = false;

comment on column public.profiles.cadastro_completo is
  'O jogador já confirmou o nome do ninja no primeiro acesso (RPC completar_cadastro).';

create or replace function public.completar_cadastro(p_nome text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid  uuid := auth.uid();
  v_nome text := btrim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g'));
begin
  if v_uid is null then
    raise exception 'sem_login' using detail = 'Entre com o Discord para fazer o cadastro.';
  end if;
  if not public.nome_ninja_valido(v_nome) then
    raise exception 'nome_invalido' using detail = 'O nome do ninja precisa ter de 2 a 40 caracteres visíveis.';
  end if;

  update public.profiles
     set nome_ninja = v_nome,
         cadastro_completo = true
   where id = v_uid;

  if not found then
    raise exception 'perfil_ausente' using detail = 'Perfil não encontrado. Saia e entre de novo com o Discord.';
  end if;
end $$;

revoke all on function public.completar_cadastro(text) from public, anon;
grant execute on function public.completar_cadastro(text) to authenticated;
