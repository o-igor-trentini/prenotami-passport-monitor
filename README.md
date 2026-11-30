# prenotami-passport-monitor

Monitora o [Prenot@mi](https://prenotami.esteri.it/Services) e avisa via [ntfy.sh](https://ntfy.sh) quando abrir vaga para **Passaporte Consulado Curitiba**. Só verifica e notifica: o login (com captcha) e o agendamento são sempre manuais.

## Setup
```sh
npm install
npx playwright install chromium
cp .env.example .env   # preencha NTFY_TOPIC
```
No app ntfy do celular, assine o mesmo tópico do `.env`. Qualquer pessoa que souber o nome do tópico lê as notificações, então use algo longo e aleatório.

## Uso
```sh
npm run login     # abre o site; faça login e aperte Enter no terminal para salvar a sessão
npm run check     # uma verificação só; salva screenshot e HTML em screenshots/ (diagnóstico)
npm run monitor   # loop de verificação (precisa de NTFY_TOPIC)
```
- A sessão fica salva em `chrome-profile/`. Não compartilhe essa pasta, porque ela dá acesso à sua conta.
- O monitor lê o `.env`. Variáveis definidas no terminal têm prioridade.
- O intervalo é `INTERVAL_MIN` (padrão 10, mínimo 5) mais 0–5 min aleatórios. O mínimo existe porque o site bloqueia contas por acesso excessivo.
- Se a sessão expirar, faça login direto na janela aberta pelo monitor. A próxima verificação volta ao normal.
- Só um processo pode usar o perfil por vez: pare o monitor antes de rodar `login` ou `check`.

## Rodar em segundo plano (macOS)
O LaunchAgent em `launchd/` inicia o monitor quando você entra no Mac, impede o Mac de dormir (`caffeinate -i`) e reinicia o monitor se ele cair, com no máximo uma tentativa a cada 5 min. Sem `NTFY_TOPIC`, ele encerra em vez de reiniciar.
```sh
# instalar (preenche a pasta do projeto e o caminho do Node)
sed -e "s#__DIR__#$PWD#g" -e "s#__NODE_BIN__#$(dirname "$(which node)")#g" \
  launchd/local.prenotami-passport-monitor.plist > ~/Library/LaunchAgents/local.prenotami-passport-monitor.plist

launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/local.prenotami-passport-monitor.plist   # ligar
launchctl bootout gui/$(id -u)/local.prenotami-passport-monitor                                  # desligar
tail -f monitor.log                                                                              # logs
```
Se trocar de versão do Node (por exemplo, pelo nvm), rode o comando de instalação de novo.

## Notificações
| Evento | Prioridade |
|---|---|
| Início do monitor | default |
| Vaga disponível (com screenshot) | urgent |
| Sessão expirada (só na transição) | high |
| 3 verificações sem resultado seguidas (com screenshot) | high |

## Limitações
- A tela de "vaga disponível" ainda não foi vista. Qualquer página fora de `/Services` que não seja login é tratada como vaga: melhor um falso alarme do que perder a vaga.
- A detecção de sessão expirada é uma heurística (campo de senha ou rota `/`, `/Home`, `/Account`, `/Login`).
