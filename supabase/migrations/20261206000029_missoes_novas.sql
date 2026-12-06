-- =====================================================================
-- Loja SW3 — 0029: Cadastro de 3 novas missões (Diária, Tridiária, Semanal)
--   * Idempotente: não duplica se a missão (mesmo título e tipo) já existir.
--   * Mantém todas as missões atuais ativas sem desativar nenhuma.
--   * Títulos, ranks e recompensas podem ser ajustados em /admin/missoes.
-- =====================================================================

begin;

with novas (titulo, descricao, tipo, rank, recompensa_ryo) as (
  values
    (
      'Resgate do Mingau',
      '“Boa tarde senhor Hokage, me chamo Yui Izunu e sou residente do vilarejo Inuzuka ao sul da área residencial da vila da folha. Venho por meio dessa carta requisitar uma missão de resgate do meu gatinho Mingau, ele é meu parceiro ninja e preciso urgentemente dele. Pago recompensas para quem o encontrar!”',
      'diaria'::public.missao_tipo,
      'D'::char(1),
      300
    ),
    (
      'Chakra Inane no País das Águas',
      '“Senhor Hokage, encontramos fortes vestígios de Chakra inane em uma área de população considerável no país das águas, não sabemos ao certo a sua origem, mas pessoas estão morrendo pela exposição prolongada. Precisamos de reforços, requisitamos seus melhores ninjas para nos ajudar a conter essa ameaça!”',
      'intermediaria'::public.missao_tipo,
      'A'::char(1),
      3000
    ),
    (
      'Cerco na Base da Kamakuri',
      '“Precisamos de ajuda imediata! Fomos descobertos durante a investigação da suposta base da kamakuri, um ser humanoide com uma quantidade massiva de chakra está nos perseguindo, não temos a menor chance!!!”',
      'avancada'::public.missao_tipo,
      'S'::char(1),
      8000
    )
)
insert into public.missoes (titulo, descricao, tipo, rank, recompensa_ryo, ativa, ordem)
select
  n.titulo,
  n.descricao,
  n.tipo,
  n.rank,
  n.recompensa_ryo,
  true,
  coalesce((select max(m.ordem) + 1 from public.missoes m where m.tipo = n.tipo), 0)
from novas n
where not exists (
  select 1
  from public.missoes m
  where m.titulo = n.titulo
    and m.tipo = n.tipo
);

commit;
