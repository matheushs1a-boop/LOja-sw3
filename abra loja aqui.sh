#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
URL="http://localhost:3000/loja"

# Se for aberto pelo gerenciador de arquivos sem terminal, reabre em uma janela do terminal
if [ ! -t 1 ] && [ "${SW3_IN_TERMINAL:-0}" != "1" ]; then
  if command -v gnome-terminal >/dev/null 2>&1; then
    exec gnome-terminal --title="Loja SW3" -- env SW3_IN_TERMINAL=1 bash "$0"
  elif command -v x-terminal-emulator >/dev/null 2>&1; then
    exec x-terminal-emulator -e env SW3_IN_TERMINAL=1 bash "$0"
  fi
fi

cd "$DIR"

# Se já estiver rodando na porta 3000, apenas abre no navegador
if curl -s -o /dev/null http://127.0.0.1:3000/loja 2>/dev/null; then
  echo "A Loja SW3 já está rodando! Abrindo no navegador..."
  xdg-open "$URL" >/dev/null 2>&1 &
  sleep 2
  exit 0
fi

echo "========================================="
echo "  Loja SW3 — Shinobi World 3"
echo "  Iniciando servidor local..."
echo "  Endereço: $URL"
echo "  Feche esta janela ou aperte Ctrl+C para encerrar."
echo "========================================="
echo ""

# Abre o navegador assim que o servidor responder
(
  for _ in $(seq 1 40); do
    if curl -s -o /dev/null http://127.0.0.1:3000/loja 2>/dev/null; then
      xdg-open "$URL" >/dev/null 2>&1 &
      exit 0
    fi
    sleep 0.5
  done
) &

# Modo dev: sem Supabase configurado, o painel da staff abre com dados de teste.
# (Em produção, sem Supabase, o painel recusa o acesso de propósito.)
exec npm run dev
