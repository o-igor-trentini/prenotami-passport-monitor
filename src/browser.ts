import { chromium, type Page } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { PROFILE_DIR } from './config.js';
import { log, stamp } from './util.js';

/**
 * Abre o Chrome com o perfil persistente (sessão do site). Se a janela for fechada, encerra o processo
 * com erro para o LaunchAgent reabrir (após até 5 min, ThrottleInterval).
 */
export async function openBrowser(): Promise<Page> {
  const ctx = await chromium.launchPersistentContext(PROFILE_DIR, { headless: false });
  ctx.on('close', () => {
    log('navegador fechado; encerrando');
    process.exit(1);
  });
  return ctx.pages()[0] ?? (await ctx.newPage());
}

/** Fecha o navegador de propósito (sem disparar o encerramento com erro). */
export async function closeBrowser(page: Page): Promise<void> {
  const ctx = page.context();
  ctx.removeAllListeners('close');
  await ctx.close();
}

/** Salva screenshot (+ HTML se pedido) em screenshots/ e devolve o caminho do PNG. */
export async function snap(page: Page, label: string, html = false): Promise<string> {
  await mkdir('screenshots', { recursive: true });
  const base = `screenshots/${stamp()}-${label}`;
  await page.screenshot({ path: `${base}.png`, fullPage: true });
  if (html) await writeFile(`${base}.html`, `<!-- ${page.url()} -->\n${await page.content()}`);
  return `${base}.png`;
}
