# prenotami-passport-monitor

Monitora o Prenot@mi e avisa via [ntfy.sh](https://ntfy.sh) quando abrir vaga para **Passaporte Consulado Curitiba**. Só verifica e notifica: o login e o agendamento são sempre manuais.

## Setup
```sh
npm install
npx playwright install chromium
```
Instale o app ntfy no celular e assine um tópico difícil de adivinhar (ex.: `passaporte-curitiba-x8k2q`).

## Uso
```sh
npm run login      # abre o site; faça login (com captcha) e aperte Enter no terminal
npm run check      # uma verificação só, com screenshots/HTML em screenshots/ (diagnóstico)
NTFY_TOPIC=passaporte-curitiba-x8k2q npm run monitor
```
- Intervalo: `INTERVAL_MIN` (padrão 10, mínimo 5) + jitter de 0–5 min.
- Sessão expirou? Faça login direto na janela aberta pelo monitor; a próxima verificação volta ao normal. (Não rode `npm run login` com o monitor aberto, porque os dois usam o mesmo perfil.)
- Para o Mac não dormir: `caffeinate -i npm run monitor`.

## Rodar em segundo plano (LaunchAgent)
O agente `~/Library/LaunchAgents/local.prenotami-passport-monitor.plist` inicia o monitor quando você entra no Mac, usa `caffeinate -i` e o reinicia se cair (no máximo uma vez a cada 5 min). O tópico fica em `.env`, que não vai para o git.
```sh
echo 'NTFY_TOPIC=seu-topico-secreto' > .env
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/local.prenotami-passport-monitor.plist   # ligar
launchctl bootout gui/$(id -u)/local.prenotami-passport-monitor                                # desligar
tail -f monitor.log                                                                   # logs
```
Desligue o agente antes de rodar `npm run login`/`npm run check`, porque todos usam o mesmo perfil do Chrome.

## Notificações
| Evento | Prioridade |
|---|---|
| Início | default |
| Vaga (com screenshot) | urgent |
| Sessão expirada (só na transição) | high |
| 3 verificações "unknown" seguidas (com screenshot) | high |
