// Relatório de consumo do banco (SÓ LEITURA). Uso: node scripts/relatorio-consumo.mjs
// Precisa da CLI do Supabase logada e ligada ao projeto (npx supabase login / link).
// Mostra: top 15 consultas por linhas devolvidas e por chamadas (pg_stat_statements),
// tamanho das tabelas e crescimento do audit_log. Não imprime chaves nem dados de jogadores.
import { execFileSync } from "node:child_process";

function consultar(titulo, sql) {
  console.log(`\n## ${titulo}\n`);
  try {
    const saida = execFileSync("npx", ["-y", "supabase@latest", "db", "query", "--linked", "--read-only", "-o", "csv", sql], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 120_000,
    });
    console.log(saida.trim());
  } catch (erro) {
    const linhas = String(erro.stderr || erro.message).split("\n").map((l) => l.trim()).filter(Boolean);
    const msg = linhas.find((l) => /status|error|erro|denied|privileg/i.test(l) && !/deprecated/i.test(l)) ?? linhas.at(-1) ?? "erro";
    console.log(`(falhou: ${msg.slice(0, 200)})`);
  }
}


console.log(`# Relatório de consumo do Supabase — ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`);
console.log("As estatísticas do pg_stat_statements são acumuladas desde o último reset.");

consultar("Desde quando as estatísticas contam",
  `select stats_reset from extensions.pg_stat_statements_info`);

consultar("Top 15 por linhas devolvidas (o que mais pesa no egress)",
  `select calls, rows, round(rows::numeric / nullif(calls, 0), 1) as linhas_por_chamada,
     round(total_exec_time::numeric, 0) as ms_total,
     regexp_replace(left(query, 140), '\\s+', ' ', 'g') as consulta
   from extensions.pg_stat_statements
   where query !~* '^(begin|commit|set |show |select set_config)'
   order by rows desc limit 15`);

consultar("Top 15 por número de chamadas",
  `select calls, rows, round(rows::numeric / nullif(calls, 0), 1) as linhas_por_chamada,
     regexp_replace(left(query, 140), '\\s+', ' ', 'g') as consulta
   from extensions.pg_stat_statements
   where query !~* '^(begin|commit|set |show |select set_config)'
   order by calls desc limit 15`);

consultar("Tamanho das tabelas (top 15)",
  `select relname as tabela, n_live_tup as linhas, pg_size_pretty(pg_total_relation_size(relid)) as tamanho
   from pg_stat_user_tables order by pg_total_relation_size(relid) desc limit 15`);

consultar("audit_log: linhas por dia (últimos 14 dias)",
  `select (created_at at time zone 'America/Sao_Paulo')::date as dia, count(*) as linhas,
     pg_size_pretty(sum(pg_column_size(dados_antes) + pg_column_size(dados_depois))::bigint) as tamanho_json
   from public.audit_log where created_at > now() - interval '14 days' group by 1 order by 1`);

consultar("Tamanho total do banco", `select pg_size_pretty(pg_database_size(current_database())) as banco`);

console.log("\nMeta: egress <= 50 MB/dia. Acima de 100 MB/dia, investigar no mesmo dia; acima de 150, voltar a versão.");
