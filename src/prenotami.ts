// Tudo que depende do HTML/fluxo do site Prenot@mi: verificação, classificação e login.
import type { Page } from 'playwright';
import { BASE, BOOKED_TEXT, LOGIN_REMINDER_MS, SERVICE, SERVICES_URL } from './config.js';
import { log, sleep } from './util.js';

export type Status = 'booked' | 'available' | 'logged_out' | 'unknown';

let lastDialog = '';

/** Aceita dialogs nativos (alert) e guarda a mensagem para a classificação. */
export function watchDialogs(page: Page): void {
  page.on('dialog', (d) => {
    lastDialog = d.message();
    log('dialog nativo:', lastDialog);
    void d.accept();
  });
}

/** Caminho da página atual no Prenot@mi, ou null fora dele (ex.: login no iam.esteri.it, erro do Chrome). */
const sitePath = (page: Page): string | null => (page.url().startsWith(BASE) ? new URL(page.url()).pathname : null);

async function isLoggedOut(page: Page): Promise<boolean> {
  // Qualquer domínio: o login também pode cair em iam.esteri.it/login/...
  const path = new URL(page.url()).pathname;
  // Confirmado em 30/11/2026: sessão expirada redireciona para /Home?ReturnUrl=%2fServices.
  return (
    path === '/' || /\/(home|account|login)/i.test(path) || (await page.locator('input[type=password]').count()) > 0
  );
}

/** Classifica a página depois do clique em RESERVAR. */
async function classify(page: Page): Promise<Status> {
  await page.waitForLoadState('load').catch(() => {});
  await page.waitForTimeout(2_000); // margem para redirect via JS
  const path = sitePath(page);
  if (path === null) return 'unknown';
  if (lastDialog.includes(BOOKED_TEXT)) return 'booked';
  // Sem vaga: o site volta para /Services com a mensagem neste input hidden (vira o modal "OK").
  const wl = page.locator('#WlNotAvailable');
  if ((await wl.count()) > 0 && (await wl.inputValue()).trim()) return 'booked';
  if (await isLoggedOut(page)) return 'logged_out';
  // Fora de /Services e não é login: trata como vaga (falso alarme custa menos que perder a vaga).
  if (!/^\/services\/?$/i.test(path)) return 'available';
  return 'unknown';
}

/** Abre /Services, acha a linha do serviço, clica em RESERVAR e classifica o resultado. */
async function check(page: Page): Promise<Status> {
  lastDialog = '';
  const res = await page.goto(SERVICES_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  if (res && res.status() >= 400) return 'unknown';
  if (await isLoggedOut(page)) return 'logged_out';

  // Tabela vem por AJAX (costuma demorar) e é paginada (10/página): filtra pela busca do próprio site.
  await page.locator('#dataTableServices tbody td').first().waitFor({ timeout: 60_000 });
  await page.locator('#myInputTextField').fill(SERVICE);
  await page.locator('#myInputTextField').press('End'); // dispara o keyup que aplica o filtro
  // DOM: <a href="/Services/Booking/<id>"><button class="button primary">Reservar</button></a>
  const link = page
    .locator('#dataTableServices tr', { hasText: SERVICE })
    .locator('a[href*="/Services/Booking/"]')
    .first();
  if (
    !(await link.waitFor({ timeout: 30_000 }).then(
      () => true,
      () => false,
    ))
  )
    return 'unknown';

  const loaded = page.waitForEvent('load', { timeout: 30_000 }).catch(() => {});
  await link.click();
  await loaded;
  return classify(page);
}

/** check() que nunca lança: erro vira 'unknown' (e fica no log). */
export const safeCheck = (page: Page): Promise<Status> =>
  check(page).catch((e: unknown): Status => {
    log('erro na verificação:', e);
    return 'unknown';
  });

/**
 * Espera você fazer login na janela do monitor (o login tem que ser no mesmo navegador das verificações).
 * Só lê a URL da janela; não faz acessos extras ao site.
 */
export async function waitForLogin(page: Page, remind?: () => Promise<unknown>): Promise<void> {
  if (sitePath(page) === null) await page.goto(BASE, { timeout: 60_000 }).catch(() => {});
  log('sem sessão: faça login na janela do navegador');
  let lastRemind = Date.now();
  // Logado = chegou em /UserArea ou /Services (não /pingid, que ainda está concluindo o login).
  while (!/^\/(userarea|services)/i.test(sitePath(page) ?? '')) {
    await sleep(2_000);
    if (remind && Date.now() - lastRemind >= LOGIN_REMINDER_MS) {
      await remind();
      lastRemind = Date.now();
    }
  }
  log('login detectado');
}
