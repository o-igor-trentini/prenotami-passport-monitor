// Loop de verificação: decide o que fazer com cada resultado.
import type { Page } from 'playwright';
import {
  alertAvailable,
  alertAvailableReminder,
  alertDaily,
  alertLoggedOut,
  alertProgress,
  alertStarted,
  alertUnknown,
} from './alerts.js';
import { snap } from './browser.js';
import { DAY_MS, JITTER_MIN, PAUSE_REMINDERS, PAUSE_STEP_MIN, UNKNOWN_ALERT_AFTER, intervalMinutes } from './config.js';
import { safeCheck, waitForLogin, type Status } from './prenotami.js';
import { log, sleep } from './util.js';

const emptyCounts = (): Record<Status, number> => ({ booked: 0, available: 0, logged_out: 0, unknown: 0 });

export async function monitor(page: Page): Promise<never> {
  const interval = intervalMinutes();
  await alertStarted(interval);
  let unknowns = 0;
  let lastBeat = Date.now();
  let counts = emptyCounts();

  for (;;) {
    const status = await safeCheck(page);
    log('status:', status, page.url());
    counts[status]++;

    unknowns = status === 'unknown' ? unknowns + 1 : 0;
    // Todo unknown fica salvo em screenshots/ para diagnóstico; só o N-ésimo seguido vai para o celular.
    const unknownFile = status === 'unknown' ? await snap(page, 'unknown', true).catch(() => undefined) : undefined;
    if (unknowns >= UNKNOWN_ALERT_AFTER) {
      await alertUnknown(page.url(), unknownFile);
      unknowns = 0;
    }

    if (Date.now() - lastBeat >= DAY_MS) {
      await alertDaily(counts, status);
      lastBeat = Date.now();
      counts = emptyCounts();
    }

    if (status === 'logged_out') {
      await alertLoggedOut();
      await waitForLogin(page, alertLoggedOut);
      continue; // verifica logo após o login
    }

    if (status === 'available') {
      await pauseOnAvailable(page);
      continue;
    }

    const ms = (interval + Math.random() * JITTER_MIN) * 60_000;
    log(`próxima verificação em ${(ms / 60_000).toFixed(1)} min`);
    // O alerta do N-ésimo unknown já saiu acima (unknowns voltou a 0).
    if (status === 'booked' || (status === 'unknown' && unknowns > 0)) {
      await alertProgress(status, new Date(Date.now() + ms));
    }
    await sleep(ms);
  }
}

/** Avisa da vaga e pausa sem navegar: a janela fica no calendário para você agendar no Mac. */
async function pauseOnAvailable(page: Page): Promise<void> {
  await alertAvailable(await snap(page, 'available', true).catch(() => undefined));
  const availableUrl = page.url();
  for (let i = 1; i <= PAUSE_REMINDERS; i++) {
    await sleep(PAUSE_STEP_MIN * 60_000);
    // Só lembra enquanto a janela continua na mesma tela (se você navegou, está agendando).
    if (i < PAUSE_REMINDERS && page.url() === availableUrl) await alertAvailableReminder();
  }
  log('fim da pausa pós-vaga; retomando verificações');
}
