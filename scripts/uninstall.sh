#!/bin/sh
# Remove o que o projeto deixou fora da pasta (macOS): monitor rodando, início automático com o Mac
# e, opcionalmente, o Chromium do Playwright. Arquivos do projeto (.env, sessão, logs) ficam.
# Uso: npm run uninstall
set -e
cd "$(dirname "$0")/.."

ask() { printf "%s" "$1"; read -r REPLY; }

echo "Remove: monitor em execução e LaunchAgent (início automático com o Mac)."
ask "Continuar? [s/N] "
case "$REPLY" in [sS]*) ;; *) echo "Cancelado."; exit 0 ;; esac

launchctl bootout "gui/$(id -u)/local.prenotami-passport-monitor" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/local.prenotami-passport-monitor.plist"
# monitor iniciado manualmente (npm run monitor/check) a partir desta pasta
pkill -f "$PWD/node_modules/.bin/tsx monitor.ts" 2>/dev/null || true

ask "Remover também o Chromium do Playwright (~/Library/Caches/ms-playwright)? Outros projetos podem usar. [s/N] "
case "$REPLY" in
  [sS]*) [ -d node_modules ] && npx playwright uninstall || echo "node_modules ausente; Chromium mantido." ;;
esac

echo "Pronto. Os arquivos do projeto continuam em $PWD."
