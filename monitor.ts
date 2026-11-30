import { chromium, type Dialog, type Page } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { createInterface } from 'node:readline/promises';

const BASE = 'https://prenotami.esteri.it';
const SERVICE = 'Passaporte Consulado Curitiba';
const BOOKED = 'All appointments for this service are currently booked';
const MIN_INTERVAL = 5; // o site bloqueia contas por acesso excessivo

type Status = 'booked' | 'available' | 'logged_out' | 'unknown';
type Priority = 'default' | 'high' | 'urgent';

const fmt = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  dateStyle: 'short',
  timeStyle: 'medium',
});
const log = (...args: unknown[]): void => console.log(`[${fmt.format(new Date())}]`, ...args);
const stamp = (): string => new Date().toISOString().replace(/[:.]/g, '-');

async function notify(title: string, message: string, priority: Priority, file?: string): Promise<void> {
  const url = new URL(`https://ntfy.sh/${process.env.NTFY_TOPIC}`);
  url.searchParams.set('title', title);
  url.searchParams.set('priority', priority);
  try {
    // Com arquivo: corpo = anexo, texto vai no parâmetro "message".
    if (file) {
      url.searchParams.set('message', message);
      url.searchParams.set('filename', basename(file));
    }
    const res = await fetch(url, { method: 'PUT', body: file ? await readFile(file) : message });
    if (!res.ok) log('ntfy falhou:', res.status, await res.text());
  } catch (e) {
    log('ntfy erro:', e);
  }
}

/** Salva screenshot (+ HTML se debug) em screenshots/ e devolve o caminho do PNG. */
async function snap(page: Page, label: string, html = false): Promise<string> {
  await mkdir('screenshots', { recursive: true });
  const base = `screenshots/${stamp()}-${label}`;
  await page.screenshot({ path: `${base}.png`, fullPage: true });
  if (html) await writeFile(`${base}.html`, `<!-- ${page.url()} -->\n${await page.content()}`);
  return `${base}.png`;
}

async function isLoggedOut(page: Page): Promise<boolean> {
  const path = new URL(page.url()).pathname;
  // ponytail: heurística (campo de senha ou rota de login/home); refinar quando ver o redirect real.
  return (
    path === '/' ||
    /\/(home|account|login)/i.test(path) ||
    (await page.locator('input[type=password]').count()) > 0
  );
}

async function check(page: Page, debug = false): Promise<Status> {
  await page.goto(`${BASE}/Services`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  if (await isLoggedOut(page)) return 'logged_out';

  // Tabela vem por AJAX e é paginada (10/página): filtra pela busca do próprio site e espera a linha.
  const row = page.locator('#dataTableServices tr', { hasText: SERVICE }).first();
  await page.locator('#dataTableServices tbody td').first().waitFor({ timeout: 30_000 });
  await page.locator('#myInputTextField').fill(SERVICE);
  await page.locator('#myInputTextField').press('End'); // dispara o keyup que aplica o filtro
  if (!(await row.waitFor({ timeout: 30_000 }).then(() => true, () => false))) return 'unknown';
  if (debug) {
    await snap(page, 'services', true);
    log('linha:', await row.evaluate((el) => el.outerHTML));
  }

  let dialogMsg = '';
  const onDialog = (d: Dialog): void => {
    dialogMsg = d.message();
    void d.accept();
  };
  page.on('dialog', onDialog);
  try {
    // DOM: <a href="/Services/Booking/<id>"><button class="button primary">Reservar</button></a>
    await row.locator('a[href*="/Services/Booking/"]').first().click();
    const modal = page.getByText(BOOKED).first();
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      if (dialogMsg.includes(BOOKED)) return 'booked';
      if (await modal.isVisible()) {
        if (debug) await snap(page, 'booked', true);
        await page.getByRole('button', { name: /^ok$/i }).first().click({ timeout: 3_000 }).catch(() => {});
        return 'booked';
      }
      const path = new URL(page.url()).pathname;
      if (await isLoggedOut(page)) return 'logged_out';
      // Saiu de /Services (ou foi para /Services/Booking): trata como vaga.
      // Falso positivo custa uma notificação; falso negativo custa a vaga.
      // Confirma após o load: o link pode passar por /Services/Booking e voltar com o modal.
      if (!/^\/services\/?$/i.test(path)) {
        await page.waitForLoadState('load').catch(() => {});
        await page.waitForTimeout(3_000);
        const settled = new URL(page.url()).pathname;
        if (!/^\/services\/?$/i.test(settled) && !(await modal.isVisible()) && !(await isLoggedOut(page))) {
          return 'available';
        }
      }
      await page.waitForTimeout(500);
    }
    if (dialogMsg) log('dialog nativo:', dialogMsg);
    return 'unknown';
  } finally {
    page.off('dialog', onDialog);
  }
}

async function monitor(page: Page): Promise<never> {
  const raw = Number(process.env.INTERVAL_MIN ?? 10);
  const interval = Math.max(MIN_INTERVAL, Number.isFinite(raw) ? raw : 10);
  if (interval !== raw) log(`INTERVAL_MIN=${process.env.INTERVAL_MIN} inválido/baixo; usando ${interval} min`);

  await notify('Monitor iniciado', `Verificando "${SERVICE}" a cada ${interval}-${interval + 5} min`, 'default');
  let prev: Status | null = null;
  let unknowns = 0;

  for (;;) {
    let status: Status;
    try {
      status = await check(page);
    } catch (e) {
      log('erro na verificação:', e);
      status = 'unknown';
    }
    log('status:', status, page.url());

    if (status === 'available') {
      const file = await snap(page, 'available', true).catch(() => undefined);
      await notify('VAGA PASSAPORTE CURITIBA!', `Entre agora: ${BASE}/Services (${page.url()})`, 'urgent', file);
    }
    if (status === 'logged_out' && prev !== 'logged_out') {
      await notify('Prenot@mi: sessão expirou', 'Faça login na janela do monitor (ou pare e rode npm run login).', 'high');
    }
    unknowns = status === 'unknown' ? unknowns + 1 : 0;
    if (unknowns >= 3) {
      const file = await snap(page, 'unknown', true).catch(() => undefined);
      await notify('Prenot@mi: estado desconhecido', `3 verificações sem resultado. URL: ${page.url()}`, 'high', file);
      unknowns = 0;
    }
    prev = status;

    const ms = (interval + Math.random() * 5) * 60_000;
    log(`próxima verificação em ${(ms / 60_000).toFixed(1)} min`);
    await new Promise((r) => setTimeout(r, ms));
  }
}

try {
  process.loadEnvFile('.env'); // variáveis já definidas no ambiente têm prioridade
} catch {
  // sem .env: usa só o ambiente
}

const mode = process.argv[2];
if (mode !== 'login' && mode !== 'monitor' && mode !== 'once') {
  console.error('uso: tsx monitor.ts login|monitor|once');
  process.exit(1);
}
if (mode === 'monitor' && !process.env.NTFY_TOPIC) {
  console.error('Defina NTFY_TOPIC no .env (veja .env.example) ou no ambiente.');
  process.exit(1);
}

const ctx = await chromium.launchPersistentContext('./chrome-profile', { headless: false });
const page = ctx.pages()[0] ?? (await ctx.newPage());

if (mode === 'login') {
  await page.goto(BASE);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  await rl.question('Faça o login no navegador e aperte Enter aqui para salvar a sessão... ');
  rl.close();
  await ctx.close();
} else if (mode === 'once') {
  const status = await check(page, true);
  log('status:', status, page.url());
  await snap(page, `final-${status}`, true);
  await ctx.close();
} else {
  await monitor(page);
}
