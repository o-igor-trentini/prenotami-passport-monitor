// Todas as notificações do celular: textos, prioridades e emojis ficam aqui.
import { SERVICE, SERVICES_URL, JITTER_MIN, UNKNOWN_ALERT_AFTER } from './config.js';
import { notify } from './notify.js';
import type { Status } from './prenotami.js';
import { formatTime } from './util.js';

export const alertTest = (): Promise<boolean> =>
  notify('Teste do monitor', 'Se você recebeu isto, o celular está configurado.', {
    tags: 'white_check_mark',
    click: SERVICES_URL,
  });

export const alertStarted = (interval: number): Promise<boolean> =>
  notify('Monitor iniciado', `Verificando "${SERVICE}" a cada ${interval}-${interval + JITTER_MIN} min`, {
    tags: 'eyes',
  });

export const alertAvailable = (screenshot?: string): Promise<boolean> =>
  notify('VAGA PASSAPORTE CURITIBA!', `Toque para abrir o Prenot@mi e clique em RESERVAR: ${SERVICES_URL}`, {
    priority: 'urgent',
    tags: 'rotating_light',
    file: screenshot,
    click: SERVICES_URL,
    retries: 5, // ~2,5 min tentando; a vaga é o único alerta que não pode se perder
  });

export const alertAvailableReminder = (): Promise<boolean> =>
  notify('Vaga ainda aberta?', `Lembrete: ${SERVICES_URL}`, {
    priority: 'urgent',
    tags: 'rotating_light',
    click: SERVICES_URL,
    retries: 3,
  });

export const alertLoggedOut = (): Promise<boolean> =>
  notify('Prenot@mi: faça login', 'Sessão expirada. Faça login na janela do monitor no Mac.', {
    priority: 'high',
    tags: 'lock',
    retries: 3,
  });

export const alertUnknown = (url: string, screenshot?: string): Promise<boolean> =>
  notify('Prenot@mi: estado desconhecido', `${UNKNOWN_ALERT_AFTER} verificações sem resultado. URL: ${url}`, {
    priority: 'high',
    tags: 'question',
    file: screenshot,
    retries: 3,
  });

export const alertDaily = (counts: Record<Status, number>, last: Status): Promise<boolean> => {
  const summary = Object.entries(counts)
    .map(([k, v]) => `${k}: ${v}`)
    .join(', ');
  return notify('Monitor ativo', `Últimas 24h: ${summary}. Último status: ${last}.`, {
    priority: 'low',
    tags: 'green_heart',
  });
};

/** Acompanhamento silencioso de cada verificação (prioridade min: sem som nem vibração). */
export const alertProgress = (status: 'booked' | 'unknown', next: Date): Promise<boolean> =>
  notify(status === 'booked' ? 'Sem vaga' : 'Verificação sem resultado', `Próxima verificação às ${formatTime(next)}`, {
    priority: 'min',
    tags: status === 'booked' ? 'hourglass' : 'grey_question',
  });
