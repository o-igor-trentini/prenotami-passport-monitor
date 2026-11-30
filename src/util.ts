const fmt = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  dateStyle: 'short',
  timeStyle: 'medium',
});

/** Data e hora em America/Sao_Paulo, ex.: "30/11/2026, 14:37:48". */
export const formatDate = (d: Date): string => fmt.format(d);
/** Só a hora, ex.: "14:37:48". */
export const formatTime = (d: Date): string => formatDate(d).split(' ')[1];

export const log = (...args: unknown[]): void => console.log(`[${formatDate(new Date())}]`, ...args);
export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** Timestamp seguro para nome de arquivo. */
export const stamp = (): string => new Date().toISOString().replace(/[:.]/g, '-');
