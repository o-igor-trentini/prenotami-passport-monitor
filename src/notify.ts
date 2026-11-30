import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { log, sleep } from './util.js';

export type Priority = 'min' | 'low' | 'default' | 'high' | 'urgent';

export interface NotifyOpts {
  priority?: Priority;
  tags?: string; // emojis do ntfy, ex.: "rotating_light"
  file?: string; // anexo (screenshot)
  click?: string; // link aberto ao tocar na notificação
  retries?: number;
}

/** Envia ao ntfy. Com retries, tenta de novo com espera crescente; se o anexo atrapalhar, manda sem ele. */
export async function notify(title: string, message: string, opts: NotifyOpts = {}): Promise<boolean> {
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
