# prenotami-passport-monitor

Verifica vagas de **Passaporte Consulado Curitiba** no [Prenot@mi](https://prenotami.esteri.it/Services) e notifica via [ntfy](https://ntfy.sh). Login e agendamento são manuais, feitos na janela do navegador aberta pelo monitor.

> **EN:** Monitors the Italian consulate booking system [Prenot@mi](https://prenotami.esteri.it) for passport appointment slots and sends push notifications to your phone via [ntfy](https://ntfy.sh). Built with Node.js, TypeScript and Playwright. Configured for the Curitiba (Brazil) consulate; other consulates/services can be adapted via `SERVICE` in `src/config.ts`.

Para outro consulado/serviço, ajuste `SERVICE` em `src/config.ts` (e o título do alerta em `src/alerts.ts`).

Requisitos: Node 22+, macOS (para o modo em segundo plano), app ntfy no celular.

## Instalação

```sh
npm run setup       # dependências + Chromium, .env com tópico, notificação de teste, monitor em segundo plano
```

Depois, faça login no Prenot@mi na janela que abrir.

Desinstalar: `npm run uninstall` para o monitor e remove o início automático com o Mac (Chromium opcional). Arquivos do projeto (`.env`, sessão, logs) ficam.

## Configuração (`.env`)

| Variável       | Obrigatória | Padrão            | Descrição                                    |
| -------------- | ----------- | ----------------- | -------------------------------------------- |
| `NTFY_TOPIC`   | sim         |                   | Tópico assinado no app                       |
| `NTFY_TOKEN`   | não         |                   | Token para tópico reservado                  |
| `NTFY_SERVER`  | não         | `https://ntfy.sh` | Servidor ntfy                                |
| `INTERVAL_MIN` | não         | `10`              | Intervalo em min (5–20) + 0–5 min aleatórios |

## Comandos

| Comando                              | Ação                                                                             |
| ------------------------------------ | -------------------------------------------------------------------------------- |
| `npm run setup` / `uninstall`        | Instala tudo / remove o que fica fora do projeto                                 |
| `npm run check`                      | Uma verificação (pede login se preciso); salva screenshot/HTML em `screenshots/` |
| `npm run monitor`                    | Loop de verificação no terminal                                                  |
| `npm run notify-test`                | Envia notificação de teste                                                       |
| `npm run agent:install`              | Gera o LaunchAgent em `~/Library/LaunchAgents/`                                  |
| `npm run agent:start` / `agent:stop` | Liga/desliga o monitor em segundo plano                                          |
| `npm run agent:restart`              | Reinicia (após mudar código ou `.env`)                                           |
| `npm run agent:logs`                 | Mostra `monitor.log`                                                             |

O LaunchAgent inicia no login do macOS, impede o sleep e reinicia o monitor se cair (máx. 1x a cada 5 min). Ao trocar a versão do Node: `agent:install` + `agent:restart`.

## Notificações

| Evento                         | Prioridade | Detalhes                                                                               |
| ------------------------------ | ---------- | -------------------------------------------------------------------------------------- |
| 👀 Início                      | default    |                                                                                        |
| 🚨 Vaga                        | urgent     | Screenshot; abre o Prenot@mi; reenvia por ~2,5 min se falhar; pausa 20 min sem navegar |
| 🔒 Sessão expirada             | high       | Repete a cada 2h até o login; verifica logo após o login                               |
| ❓ 3 falhas seguidas           | high       | Screenshot                                                                             |
| ⏳ Sem vaga / ❔ sem resultado | min        | A cada verificação, sem som; mostra a hora da próxima                                  |
| 💚 Ativo                       | low        | 1x/dia com resumo de 24h; sem ele, o monitor parou                                     |

## Regras

- Login sempre na janela do monitor.
- Fechou o Chrome do monitor? O LaunchAgent o reabre em até 5 min.
- As verificações mantêm a sessão viva (por isso o intervalo máximo é 20 min); se expirar, chega 🔒 e o monitor espera o novo login.
- Um processo por vez usa o perfil: `agent:stop` antes de `check`.
- Não compartilhe `chrome-profile/` (dá acesso à conta).
- No ntfy.sh público, quem souber o tópico lê as notificações: use um nome aleatório ou `NTFY_TOKEN`.

## Código (`src/`)

| Arquivo        | Responsabilidade                                                  |
| -------------- | ----------------------------------------------------------------- |
| `index.ts`     | Entrada: escolhe o modo (`monitor`, `check`, `notify-test`)       |
| `config.ts`    | Carrega o `.env`; constantes, intervalos e limites                |
| `prenotami.ts` | Interação com o site: verificação, classificação, espera do login |
| `monitor.ts`   | Loop: o que fazer com cada resultado                              |
| `alerts.ts`    | Textos, prioridades e emojis das notificações                     |
| `notify.ts`    | Envio ao ntfy (reenvio, anexo, token)                             |
| `browser.ts`   | Abrir/fechar o Chrome, screenshots                                |
| `util.ts`      | Log com horário de Brasília, `sleep`                              |

## Limitações

- Tela de vaga nunca vista: qualquer página fora de `/Services` que não seja login conta como vaga.
- `/Services/Booking/<id>` acessado direto retorna HTTP 500; só funciona clicando a partir de `/Services`.
- Sessão expirada redireciona para `/Home?ReturnUrl=%2fServices` (confirmado). Também conta como expirada: campo de senha ou rotas `/`, `/Account`, `/Login`.
- Sessão: o cookie de login vale 30 min e é renovado pelas verificações (durou 40+ min com acessos a cada 11–15 min). Houve uma queda sem causa conhecida, logo após uma verificação em que a tabela não carregou.

## Licença

[MIT](LICENSE). Projeto pessoal, sem vínculo com o Ministero degli Affari Esteri ou com o consulado. Use com intervalos razoáveis: acesso excessivo pode bloquear a conta.
