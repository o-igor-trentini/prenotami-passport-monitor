import { chromium, type Page } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';

const BASE = 'https://prenotami.esteri.it';
const SERVICE = 'Passaporte Consulado Curitiba';
const BOOKED = 'All appointments for this service are currently booked';
const MIN_INTERVAL = 5; // o site bloqueia contas por acesso excessivo
// A sessão expira após 30 min sem acesso (cookie .cookie.): intervalo máx. 20 + 5 de jitter mantém ela viva.
const MAX_INTERVAL = 20;
const DAY = 24 * 60 * 60_000;
const LOGIN_REMINDER_MS = 2 * 60 * 60_000; // lembra do login pendente a cada 2h
const PAUSE_STEP_MIN = 10; // pausa pós-vaga: 2 x 10 min = 20 min sem navegar (< 30 min da sessão)
const PAUSE_REMINDERS = 2;

type Status = 'booked' | 'available' | 'logged_out' | 'unknown';
type Priority = 'low' | 'default' | 'high' | 'urgent';

const fmt = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  dateStyle: 'short',
  timeStyle: 'medium',
});
const log = (...args: unknown[]): void => console.log(`[${fmt.format(new Date())}]`, ...args);
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const stamp = (): string => new Date().toISOString().replace(/[:.]/g, '-');

interface NotifyOpts {
  priority?: Priority;
  tags?: string; // emojis do ntfy, ex.: "rotating_light"
  file?: string; // anexo (screenshot)
  click?: string; // link aberto ao tocar na notificação
  retries?: number;
}

/** Envia ao ntfy. Com retries, tenta de novo com espera crescente; se o anexo atrapalhar, manda sem ele. */
async function notify(title: string, message: string, opts: NotifyOpts = {}): Promise<boolean> {
  const { priority = 'default', tags, file, click, retries = 0 } = opts;
  const server = (process.env.NTFY_SERVER || 'https://ntfy.sh').replace(/\/+$/, '');
  const url = new URL(`${server}/${process.env.NTFY_TOPIC}`);
  url.searchParams.set('title', title);
  url.searchParams.set('priority', priority);
  if (tags) url.searchParams.set('tags', tags);
  if (click) url.searchParams.set('click', click);
  const headers: Record<string, string> = {};
  if (process.env.NTFY_TOKEN) headers.Authorization = `Bearer ${process.env.NTFY_TOKEN}`;
  // Com arquivo: corpo = anexo, texto vai no parâmetro "message".
  const attachment = file ? await readFile(file).catch(() => null) : null;
  if (attachment && file) {
    url.searchParams.set('message', message);
    url.searchParams.set('filename', basename(file));
  }

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { method: 'PUT', headers, body: attachment ?? message });
      if (res.ok) return true;
      log(`ntfy falhou (${res.status}):`, await res.text());
    } catch (e) {
      log('ntfy erro:', e);
    }
    if (attempt < retries) await sleep(Math.min(60_000, 5_000 * 2 ** attempt));
  }
  if (attachment) return notify(title, message, { ...opts, file: undefined, retries: 1 });
  log(`NOTIFICAÇÃO NÃO ENTREGUE: ${title}`);
  return false;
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
  // Confirmado em 30/11/2026: sessão expirada redireciona para /Home?ReturnUrl=%2fServices.
  return (
    path === '/' ||
    /\/(home|account|login)/i.test(path) ||
    (await page.locator('input[type=password]').count()) > 0
  );
}

// O link de reserva só funciona clicando a partir de /Services: acesso direto a
// /Services/Booking/<id> devolve HTTP 500 (testado em 30/11/2026). Por isso a notificação abre /Services.
const SERVICES_URL = `${BASE}/Services`;
let lastDialog = '';

/** Classifica a página depois do clique em RESERVAR. */
async function classify(page: Page): Promise<Status> {
  await page.waitForLoadState('load').catch(() => {});
  await page.waitForTimeout(2_000); // margem para redirect via JS
  if (!page.url().startsWith(BASE)) return 'unknown'; // ex.: página de erro do Chrome
  if (lastDialog.includes(BOOKED)) return 'booked';
  // Sem vaga: o site volta para /Services com a mensagem neste input hidden (vira o modal "OK").
  const wl = page.locator('#WlNotAvailable');
  if ((await wl.count()) > 0 && (await wl.inputValue()).trim()) return 'booked';
  if (await isLoggedOut(page)) return 'logged_out';
  // Fora de /Services e não é login: trata como vaga (falso alarme custa menos que perder a vaga).
  if (!/^\/services\/?$/i.test(new URL(page.url()).pathname)) return 'available';
  return 'unknown';
}

/**
 * Espera você fazer login na própria janela. O login tem que acontecer no mesmo navegador das
 * verificações: o site usa cookies de sessão, que o Chrome apaga ao fechar.
 * Só lê a URL da janela; não faz acessos extras ao site.
 */
async function waitForLogin(page: Page, remind?: () => Promise<unknown>): Promise<void> {
  if (!page.url().startsWith(BASE)) await page.goto(BASE, { timeout: 60_000 }).catch(() => {});
  log('sem sessão: faça login na janela do navegador');
  let lastRemind = Date.now();
  // Logado = chegou em /UserArea ou /Services (não /pingid, que ainda está concluindo o login).
  while (!(page.url().startsWith(BASE) && /^\/(userarea|services)/i.test(new URL(page.url()).pathname))) {
    await sleep(2_000);
    if (remind && Date.now() - lastRemind >= LOGIN_REMINDER_MS) {
      await remind();
      lastRemind = Date.now();
    }
  }
  log('login detectado');
}

async function check(page: Page): Promise<Status> {
  lastDialog = '';
  const res = await page.goto(SERVICES_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  if (res && res.status() >= 400) return 'unknown';
  if (await isLoggedOut(page)) return 'logged_out';

  // Tabela vem por AJAX e é paginada (10/página): filtra pela busca do próprio site.
  // O site costuma demorar para preencher a tabela (AJAX).
  await page.locator('#dataTableServices tbody td').first().waitFor({ timeout: 60_000 });
  await page.locator('#myInputTextField').fill(SERVICE);
  await page.locator('#myInputTextField').press('End'); // dispara o keyup que aplica o filtro
  // DOM: <a href="/Services/Booking/<id>"><button class="button primary">Reservar</button></a>
  const link = page
    .locator('#dataTableServices tr', { hasText: SERVICE })
    .locator('a[href*="/Services/Booking/"]')
    .first();
  if (!(await link.waitFor({ timeout: 30_000 }).then(() => true, () => false))) return 'unknown';

  const loaded = page.waitForEvent('load', { timeout: 30_000 }).catch(() => {});
  await link.click();
  await loaded;
  return classify(page);
}

async function monitor(page: Page): Promise<never> {
  const raw = Number(process.env.INTERVAL_MIN ?? 10);
  const interval = Math.min(MAX_INTERVAL, Math.max(MIN_INTERVAL, Number.isFinite(raw) ? raw : 10));
  if (interval !== raw) log(`INTERVAL_MIN=${process.env.INTERVAL_MIN} fora de ${MIN_INTERVAL}–${MAX_INTERVAL}; usando ${interval} min`);

  await notify('Monitor iniciado', `Verificando "${SERVICE}" a cada ${interval}-${interval + 5} min`, { tags: 'eyes' });
  let unknowns = 0;
  let lastBeat = Date.now();
  const counts: Record<Status, number> = { booked: 0, available: 0, logged_out: 0, unknown: 0 };

  for (;;) {
    let status: Status;
    try {
      status = await check(page);
    } catch (e) {
      log('erro na verificação:', e);
      status = 'unknown';
    }
    log('status:', status, page.url());
    counts[status]++;

    unknowns = status === 'unknown' ? unknowns + 1 : 0;
    // Todo unknown fica salvo em screenshots/ para diagnóstico; só o 3º seguido vai para o celular.
    const unknownFile = status === 'unknown' ? await snap(page, 'unknown', true).catch(() => undefined) : undefined;
    if (unknowns >= 3) {
      const file = unknownFile;
      await notify('Prenot@mi: estado desconhecido', `3 verificações sem resultado. URL: ${page.url()}`, {
        priority: 'high',
        tags: 'question',
        file,
        retries: 3,
      });
      unknowns = 0;
    }

    if (Date.now() - lastBeat >= DAY) {
      const resumo = Object.entries(counts).map(([k, v]) => `${k}: ${v}`).join(', ');
      await notify('Monitor ativo', `Últimas 24h: ${resumo}. Último status: ${status}.`, { priority: 'low', tags: 'green_heart' });
      lastBeat = Date.now();
      for (const k of Object.keys(counts) as Status[]) counts[k] = 0;
    }

    if (status === 'logged_out') {
      const alert = (): Promise<boolean> =>
        notify('Prenot@mi: faça login', 'Sessão expirada. Faça login na janela do monitor no Mac.', {
          priority: 'high',
          tags: 'lock',
          retries: 3,
        });
      await alert();
      await waitForLogin(page, alert);
      continue; // verifica logo após o login
    }

    if (status === 'available') {
      // Pausa sem navegar: a janela fica no calendário para você agendar no Mac.
      const file = await snap(page, 'available', true).catch(() => undefined);
      await notify('VAGA PASSAPORTE CURITIBA!', `Toque para abrir o Prenot@mi e clique em RESERVAR: ${SERVICES_URL}`, {
        priority: 'urgent',
        tags: 'rotating_light',
        file,
        click: SERVICES_URL,
        retries: 5, // ~2,5 min tentando; a vaga é o único alerta que não pode se perder
      });
      const availableUrl = page.url();
      for (let i = 1; i <= PAUSE_REMINDERS; i++) {
        await sleep(PAUSE_STEP_MIN * 60_000);
        // Só lembra enquanto a janela continua na mesma tela (se você navegou, está agendando).
        if (i < PAUSE_REMINDERS && page.url() === availableUrl) {
          await notify('Vaga ainda aberta?', `Lembrete: ${SERVICES_URL}`, {
            priority: 'urgent',
            tags: 'rotating_light',
            click: SERVICES_URL,
            retries: 3,
          });
        }
      }
      log('fim da pausa pós-vaga; retomando verificações');
      continue;
    }

    const ms = (interval + Math.random() * 5) * 60_000;
    log(`próxima verificação em ${(ms / 60_000).toFixed(1)} min`);
    await sleep(ms);
  }
}

try {
  process.loadEnvFile('.env'); // variáveis já definidas no ambiente têm prioridade
} catch {
  // sem .env: usa só o ambiente
}

const mode = process.argv[2];
if (mode !== 'monitor' && mode !== 'once' && mode !== 'notify-test') {
  console.error('uso: tsx monitor.ts monitor|once|notify-test');
  process.exit(1);
}
if ((mode === 'monitor' || mode === 'notify-test') && !process.env.NTFY_TOPIC) {
  console.error('Defina NTFY_TOPIC no .env (veja .env.example) ou no ambiente.');
  process.exit(1);
}
if (mode === 'notify-test') {
  const ok = await notify('Teste do monitor', 'Se você recebeu isto, o celular está configurado.', {
    tags: 'white_check_mark',
    click: `${BASE}/Services`,
  });
  log(ok ? 'notificação enviada' : 'falhou; veja o erro acima');
  process.exit(ok ? 0 : 1);
}

const ctx = await chromium.launchPersistentContext('./chrome-profile', { headless: false });
const page = ctx.pages()[0] ?? (await ctx.newPage());
// Chrome fechado: encerra com erro para o LaunchAgent reabrir (após até 5 min, ThrottleInterval).
ctx.on('close', () => {
  log('navegador fechado; encerrando');
  process.exit(1);
});
page.on('dialog', (d) => {
  lastDialog = d.message();
  log('dialog nativo:', lastDialog);
  void d.accept();
});

const safeCheck = (): Promise<Status> =>
  check(page).catch((e: unknown): Status => {
    log('erro na verificação:', e);
    return 'unknown';
  });

if (mode === 'once') {
  let status = await safeCheck();
  if (status === 'logged_out') {
    await waitForLogin(page);
    status = await safeCheck();
  }
  log('status:', status, page.url());
  await snap(page, `final-${status}`, true);
  ctx.removeAllListeners('close');
  await ctx.close();
} else {
  await monitor(page);
}
