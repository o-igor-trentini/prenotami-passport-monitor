# prenotami-passport-monitor

Verifica vagas de **Passaporte Consulado Curitiba** no [Prenot@mi](https://prenotami.esteri.it/Services) e notifica via [ntfy](https://ntfy.sh). Login e agendamento são manuais.

Requisitos: Node 22+, macOS (para o modo em segundo plano), app ntfy no celular.

## Setup
```sh
npm install            # inclui o Chromium
cp .env.example .env   # preencha NTFY_TOPIC
npm run notify-test    # confirma que a notificação chega
npm run login          # login no navegador, depois Enter no terminal
```

## Configuração (`.env`)
| Variável | Obrigatória | Padrão | Descrição |
|---|---|---|---|
| `NTFY_TOPIC` | sim | | Tópico assinado no app |
| `NTFY_TOKEN` | não | | Token para tópico reservado |
| `NTFY_SERVER` | não | `https://ntfy.sh` | Servidor ntfy |
| `INTERVAL_MIN` | não | `10` | Intervalo em min (mínimo 5) + 0–5 min aleatórios |

## Comandos
| Comando | Ação |
|---|---|
| `npm run login` | Salva a sessão em `chrome-profile/` |
| `npm run check` | Uma verificação; salva screenshot/HTML em `screenshots/` |
| `npm run monitor` | Loop de verificação no terminal |
| `npm run notify-test` | Envia notificação de teste |
| `npm run agent:install` | Gera o LaunchAgent em `~/Library/LaunchAgents/` |
| `npm run agent:start` / `agent:stop` | Liga/desliga o monitor em segundo plano |
| `npm run agent:restart` | Reinicia (após mudar código ou `.env`) |
| `npm run agent:logs` | Mostra `monitor.log` |

O LaunchAgent inicia no login do macOS, impede o sleep e reinicia o monitor se cair (máx. 1x a cada 5 min). Ao trocar a versão do Node: `agent:install` + `agent:restart`.

## Notificações
| Evento | Prioridade | Detalhes |
|---|---|---|
| 👀 Início | default | |
| 🚨 Vaga | urgent | Screenshot; abre o Prenot@mi; reenvia por ~2,5 min se falhar; pausa 30 min sem navegar |
| 🔒 Sessão expirada | high | Só na transição; abre o Prenot@mi |
| ❓ 3 falhas seguidas | high | Screenshot |
| 💚 Ativo | low | 1x/dia com resumo de 24h; sem ele, o monitor parou |

## Regras
- Sessão expirada: faça login na janela do monitor.
- Um processo por vez usa o perfil: `agent:stop` antes de `login` ou `check`.
- Não compartilhe `chrome-profile/` (dá acesso à conta).
- No ntfy.sh público, quem souber o tópico lê as notificações: use um nome aleatório ou `NTFY_TOKEN`.

## Limitações
- Tela de vaga nunca vista: qualquer página fora de `/Services` que não seja login conta como vaga.
- `/Services/Booking/<id>` acessado direto retorna HTTP 500; só funciona clicando a partir de `/Services`.
- Sessão expirada redireciona para `/Home?ReturnUrl=%2fServices` (confirmado). Também conta como expirada: campo de senha ou rotas `/`, `/Account`, `/Login`.
- Duração da sessão desconhecida: expirou ~45 min após o login no primeiro dia de testes.
