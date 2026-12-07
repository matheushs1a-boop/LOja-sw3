-- 0043 · Edição completa da ficha shinobi pelo Modo Staff.
--
-- Permite à staff (DONO/ADM em qualquer jogador; MOD em outros jogadores)
-- sobrescrever ou editar qualquer campo exibido na CarteirinhaNinja:
-- identidade (nome, vila, kanji, renegado, patente, clãs, raças, afiliações, Limit Break),
-- vitais/status (HP atual/máx, Chakra atual/máx, Escudo atual/máx, texto e tags de status),
-- atributos (0–5 em passos de 0,5 nos 7 eixos do radar), especialidades, elementos,
-- características especiais (Sennin, Técnica especial, Kekkei Genkai, Jinchuuriki, Dōjutsu,
-- Reencarnação, Transformação, Outro), títulos, conquistas e benefícios, além de missões,
-- equipe e observação.
--
-- Os ajustes ficam em `ninja_fichas.staff_overrides` (jsonb) e sobrevivem às sincronizações
-- automáticas de cargos do Discord até a staff restaurar o campo para o automático.

begin;

alter table public.ninja_fichas
  add column if not exists staff_overrides jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conname = 'ninja_fichas_staff_overrides_obj'
       and conrelid = 'public.ninja_fichas'::regclass
  ) then
    alter table public.ninja_fichas
      add constraint ninja_fichas_staff_overrides_obj
      check (jsonb_typeof(staff_overrides) = 'object');
  end if;
end $$;

grant update (staff_overrides) on public.ninja_fichas to authenticated;

create or replace function public.staff_salvar_ficha_completa(
  p_jogador uuid,
  p_overrides jsonb default null,
  p_hp_max integer default null,
  p_chakra_max integer default null,
  p_escudo_max integer default null,
  p_nome_ninja text default null,
  p_vila text default null,
  p_kanji_vila text default null,
  p_cla text default null,
  p_rank text default null,
  p_especialidade text default null,
  p_elementos text[] default null,
  p_equipe text default null,
  p_observacao text default null,
  p_missoes_s integer default null,
  p_missoes_a integer default null,
  p_missoes_b integer default null,
  p_missoes_c integer default null,
  p_missoes_d integer default null,
  p_limpar_campos text[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_limpar text[] := coalesce(p_limpar_campos, '{}');
  v_nome_limpo text := nullif(btrim(coalesce(p_nome_ninja, '')), '');
  v_nome_antes text;
  v_updated timestamptz;
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using detail = 'Entre com sua conta para editar a ficha.';
  end if;

  if not (public.is_staff() or (public.is_moderador() and p_jogador <> v_uid)) then
    raise exception 'sem_permissao' using detail = 'Área restrita à staff.';
  end if;

  if not exists (select 1 from public.profiles where id = p_jogador) then
    raise exception 'jogador_nao_encontrado' using detail = 'Jogador não encontrado.';
  end if;

  if p_overrides is not null and jsonb_typeof(p_overrides) <> 'object' then
    raise exception 'dados_invalidos' using detail = 'Overrides da ficha precisam ser um objeto JSON.';
  end if;

  if p_hp_max is not null and (p_hp_max < 1 or p_hp_max > 9999999) then
    raise exception 'dados_invalidos' using detail = 'HP máximo fora do limite permitido.';
  end if;
  if p_chakra_max is not null and (p_chakra_max < 0 or p_chakra_max > 9999999) then
    raise exception 'dados_invalidos' using detail = 'Chakra máximo fora do limite permitido.';
  end if;
  if p_escudo_max is not null and (p_escudo_max < 0 or p_escudo_max > 9999999) then
    raise exception 'dados_invalidos' using detail = 'Escudo máximo fora do limite permitido.';
  end if;

  if v_nome_limpo is not null and char_length(v_nome_limpo) not between 2 and 40 then
    raise exception 'dados_invalidos' using detail = 'O nome do ninja deve ter entre 2 e 40 caracteres.';
  end if;

  insert into public.ninja_fichas (jogador_id)
  values (p_jogador)
  on conflict (jogador_id) do nothing;

  update public.ninja_fichas
     set staff_overrides = coalesce(p_overrides, staff_overrides),
         hp_max = coalesce(p_hp_max, hp_max),
         chakra_max = coalesce(p_chakra_max, chakra_max),
         escudo_max = coalesce(p_escudo_max, escudo_max),
         vila = coalesce(nullif(btrim(p_vila), ''), vila),
         kanji_vila = case
           when 'kanji_vila' = any(v_limpar) then null
           when p_kanji_vila is not null then nullif(btrim(p_kanji_vila), '')
           else kanji_vila
         end,
         cla = case
           when 'cla' = any(v_limpar) then null
           when p_cla is not null then case when char_length(btrim(p_cla)) >= 2 then btrim(p_cla) else null end
           else cla
         end,
         rank = coalesce(p_rank, rank),
         especialidade = case
           when 'especialidade' = any(v_limpar) then null
           when p_especialidade is not null then p_especialidade
           else especialidade
         end,
         elementos = coalesce(p_elementos, elementos),
         equipe = case
           when 'equipe' = any(v_limpar) then null
           when p_equipe is not null then case when char_length(btrim(p_equipe)) >= 2 then btrim(p_equipe) else null end
           else equipe
         end,
         observacao = case
           when 'observacao' = any(v_limpar) then null
           when p_observacao is not null then nullif(btrim(p_observacao), '')
           else observacao
         end,
         missoes_s = coalesce(p_missoes_s, missoes_s),
         missoes_a = coalesce(p_missoes_a, missoes_a),
         missoes_b = coalesce(p_missoes_b, missoes_b),
         missoes_c = coalesce(p_missoes_c, missoes_c),
         missoes_d = coalesce(p_missoes_d, missoes_d)
   where jogador_id = p_jogador
   returning updated_at into v_updated;

  if v_nome_limpo is not null then
    select nome_ninja into v_nome_antes from public.profiles where id = p_jogador for update;
    if v_nome_antes is distinct from v_nome_limpo then
      update public.profiles
         set nome_ninja = v_nome_limpo
       where id = p_jogador;

      insert into public.audit_log (ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois)
      values (
        v_uid,
        'nome_ninja_editado',
        'profiles',
        p_jogador::text,
        jsonb_build_object('nome_ninja', v_nome_antes),
        jsonb_build_object('nome_ninja', v_nome_limpo)
      );
    end if;
  end if;

  return jsonb_build_object('ok', true, 'updated_at', v_updated);
end $$;

revoke all on function public.staff_salvar_ficha_completa(
  uuid, jsonb, integer, integer, integer, text, text, text, text, text, text, text[], text, text, integer, integer, integer, integer, integer, text[]
) from public, anon;

grant execute on function public.staff_salvar_ficha_completa(
  uuid, jsonb, integer, integer, integer, text, text, text, text, text, text, text[], text, text, integer, integer, integer, integer, integer, text[]
) to authenticated;

notify pgrst, 'reload schema';

commit;
