#!/bin/sh
# Gerencia o LaunchAgent do monitor (macOS). Uso: sh scripts/agent.sh install|start|stop|restart|remove|logs
set -e
cd "$(dirname "$0")/.."
LABEL=local.prenotami-passport-monitor
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
DOMAIN="gui/$(id -u)"

case "$1" in
  install)
    # Preenche o modelo com a pasta do projeto e o Node atual (rode de novo se trocar de versão do Node).
    sed -e "s#__DIR__#$PWD#g" -e "s#__NODE_BIN__#$(dirname "$(node -p process.execPath)")#g" \
      "scripts/$LABEL.plist" > "$PLIST"
    plutil -lint "$PLIST" >/dev/null
    echo "instalado em $PLIST (se já estava rodando: npm run agent:restart)"
    ;;
  start) launchctl bootstrap "$DOMAIN" "$PLIST" && echo "monitor ligado" ;;
  stop) launchctl bootout "$DOMAIN/$LABEL" && echo "monitor desligado" ;;
  restart) launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true; launchctl bootstrap "$DOMAIN" "$PLIST" && echo "monitor reiniciado" ;;
  remove) launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true; rm -f "$PLIST"; echo "LaunchAgent removido" ;;
  logs) touch monitor.log; tail -n 50 -f monitor.log ;;
  *) echo "uso: $0 install|start|stop|restart|remove|logs" >&2; exit 1 ;;
esac
