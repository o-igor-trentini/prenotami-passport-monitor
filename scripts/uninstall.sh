#!/bin/sh
# Remove tudo o que o projeto instalou/gerou (macOS). Uso: npm run uninstall
set -e
cd "$(dirname "$0")/.."

ask() { printf "%s" "$1"; read -r REPLY; }

echo "Remove: LaunchAgent, sessão do site (chrome-profile/), screenshots/, monitor.log, .env e node_modules/."
ask "Continuar? [s/N] "
case "$REPLY" in [sS]*) ;; *) echo "Cancelado."; exit 0 ;; esac

launchctl bootout "gui/$(id -u)/local.prenotami-passport-monitor" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/local.prenotami-passport-monitor.plist"

ask "Remover também o Chromium do Playwright? Outros projetos podem usar. [s/N] "
case "$REPLY" in
  [sS]*) [ -d node_modules ] && npx playwright uninstall || echo "node_modules ausente; Chromium mantido." ;;
esac

rm -rf chrome-profile screenshots monitor.log .env node_modules
echo "Pronto. O código continua em $PWD (apague a pasta se quiser)."
