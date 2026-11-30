import { log } from './util.js';

// Carrega o .env antes de qualquer leitura de process.env (variáveis já definidas no ambiente têm prioridade).
try {
  process.loadEnvFile('.env');
} catch {
  // sem .env: usa só o ambiente
}

export const BASE = 'https://prenotami.esteri.it';
// O link de reserva só funciona clicando a partir de /Services: acesso direto a
// /Services/Booking/<id> devolve HTTP 500 (testado em 30/11/2026). Por isso as notificações abrem /Services.
export const SERVICES_URL = `${BASE}/Services`;
export const SERVICE = 'Passaporte Consulado Curitiba';
export const BOOKED_TEXT = 'All appointments for this service are currently booked';
export const PROFILE_DIR = './chrome-profile';

const DEFAULT_INTERVAL = 10;
const MIN_INTERVAL = 5; // o site bloqueia contas por acesso excessivo
// ponytail: teto de 20 min e pausa de 20 min vêm da hipótese (não confirmada) de que acessar mantém a
// sessão viva; o observado é validade de ~30 min a partir do login. Revisar quando medir.
const MAX_INTERVAL = 20;
export const JITTER_MIN = 5; // + 0–5 min aleatórios
export const PAUSE_STEP_MIN = 10; // pausa pós-vaga: 2 x 10 min sem navegar
export const PAUSE_REMINDERS = 2;
export const UNKNOWN_ALERT_AFTER = 3; // unknowns seguidos até alertar no celular
export const DAY_MS = 24 * 60 * 60_000;
export const LOGIN_REMINDER_MS = 2 * 60 * 60_000; // lembra do login pendente a cada 2h

/** INTERVAL_MIN do ambiente, limitado a 5–20 min. */
export function intervalMinutes(): number {
  const raw = Number(process.env.INTERVAL_MIN ?? DEFAULT_INTERVAL);
  const interval = Math.min(MAX_INTERVAL, Math.max(MIN_INTERVAL, Number.isFinite(raw) ? raw : DEFAULT_INTERVAL));
  if (interval !== raw) {
    log(`INTERVAL_MIN=${process.env.INTERVAL_MIN} fora de ${MIN_INTERVAL}–${MAX_INTERVAL}; usando ${interval} min`);
  }
  return interval;
}
