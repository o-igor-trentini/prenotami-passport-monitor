#!/bin/sh
# Instalação completa (macOS). Uso: npm run setup
set -e
cd "$(dirname "$0")/.."

ask() { printf "%s" "$1"; read -r REPLY; }

major=$(node -p 'process.versions.node.split(".")[0]')
[ "$major" -ge 22 ] || { echo "Node 22+ necessário (atual: $(node -v))."; exit 1; }

echo "==> Instalando dependências e Chromium"
npm install --silent

if grep -qs '^NTFY_TOPIC=.' .env; then
  echo "==> .env já tem NTFY_TOPIC; mantendo"
else
  ask "Tópico do ntfy (Enter para gerar um aleatório): "
  topic=${REPLY:-prenotami-$(node -p 'crypto.randomBytes(12).toString("hex")')}
  # ntfy aceita só letras, números, - e _ (até 64)
  echo "$topic" | grep -Eq '^[A-Za-z0-9_-]{1,64}$' || { echo "Tópico inválido: use letras, números, - ou _."; exit 1; }
  [ -f .env ] || cp .env.example .env
  sed -i '' "s/^NTFY_TOPIC=.*/NTFY_TOPIC=$topic/" .env
  echo "==> Tópico salvo em .env: $topic"
fi

topic=$(sed -n 's/^NTFY_TOPIC=//p' .env)
ask "Assine o tópico \"$topic\" no app ntfy do celular e aperte Enter para enviar um teste... "
npm run -s notify-test || { echo "Falhou. Confira a internet e o .env e rode: npm run notify-test"; exit 1; }

ask "Ligar o monitor em segundo plano agora (inicia junto com o Mac)? [S/n] "
case "$REPLY" in
  [nN]*)
    echo "Pronto. Para verificar uma vez: npm run check | em segundo plano: npm run agent:install && npm run agent:start"
    ;;
  *)
    sh scripts/agent.sh install
    sh scripts/agent.sh restart
    echo "Pronto. Faça login no Prenot@mi na janela que abriu. Logs: npm run agent:logs"
    ;;
esac
