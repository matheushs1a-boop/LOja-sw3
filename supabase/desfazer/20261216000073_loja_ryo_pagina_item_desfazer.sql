-- Desfaz a 0073 (página e edição dos itens da Loja de Ryō).
-- ATENÇÃO: apaga as descrições longas, notas e técnicas cadastradas pelo site para itens de Ryō.
-- Antes, guarde: select * from ryo_item_detalhes / ryo_item_notas / ryo_item_tecnicas.
-- Itens criados ou editados pelo site continuam em leth_shop_stock (são do bot).
-- Backup do estado anterior: ~/backups-irobrain/20261216-antes-0073/
begin;
drop function if exists public.staff_ryo_item_tecnicas_ordem(text, bigint[]);
drop function if exists public.staff_ryo_item_tecnica_remover(text, bigint);
drop function if exists public.staff_ryo_item_tecnica_salvar(text, bigint, jsonb);
drop function if exists public.staff_ryo_item_nota_remover(text, bigint);
drop function if exists public.staff_ryo_item_nota_salvar(text, bigint, text, text, text);
drop function if exists public.staff_ryo_item_descricao(text, text);
drop function if exists public.staff_ryo_item_situacao(text, text);
drop function if exists public.staff_ryo_item_salvar(text, jsonb, text);
drop function if exists public.staff_ryo_proximo_id();
drop function if exists public.ryo_item_detalhe(text);
drop table if exists public.ryo_item_tecnicas, public.ryo_item_notas, public.ryo_item_detalhes;
-- loja_ryo() volta à versão da 0069 (sem os itens de prazo vencido)
CREATE OR REPLACE FUNCTION public.loja_ryo()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.item_id,
           'nome', btrim(s.nome),
           'descricao', s.descricao,
           'valor', s.valor,
           'quantidade', s.quantidade,
           'infinito', s.quantidade between 80 and 99,
           'a_venda', s.ativo and s.valor > 0,
           'usos', coalesce(s.usos, 1),
           'disponivel_ate', s.disponivel_ate,
           'imagem', nullif(btrim(s.imagem), ''),
           'categoria', coalesce(nullif(btrim(s.categoria), ''), 'Outros'),
           'requisitos', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'tipo', split_part(p, ':', 1),
                      'valor', split_part(p, ':', 2),
                      'nome', r.display_name) order by o)
               from unnest(string_to_array(coalesce(s.requisitos, ''), ',')) with ordinality as u(p, o)
               left join public.discord_roles r
                 on split_part(p, ':', 1) = 'cargo' and r.discord_role_id = split_part(p, ':', 2)
              where p like '%:%'), '[]'::jsonb)
         ) order by char_length(s.item_id), s.item_id), '[]'::jsonb)
    from public.leth_shop_stock s
   where public.is_moderador()                                      -- só a staff (0069)
     and lower(coalesce(s.moeda, 'sryo')) = 'ryo'
     and s.item_id ~ '^[0-9]{4,9}$' and s.item_id::bigint >= 1000   -- só a partir do ID 1000
     and not s.excluido
     and (s.disponivel_ate is null or s.disponivel_ate > now())
     and char_length(btrim(s.nome)) > 0;
$function$

;
revoke all on function public.loja_ryo() from public, anon;
grant execute on function public.loja_ryo() to authenticated, service_role;
drop function if exists public.ryo_item_travar(text);
drop function if exists public.ryo_requisitos_json(text);
drop function if exists public.ryo_item_versao(public.leth_shop_stock);
drop function if exists public.ryo_sem_acento(text);
notify pgrst, 'reload schema';
commit;
