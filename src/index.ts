// Ponto de entrada. Uso: tsx src/index.ts monitor|check|notify-test
import './config.js'; // primeiro: carrega o .env
import { alertTest } from './alerts.js';
import { closeBrowser, openBrowser, snap } from './browser.js';
import { monitor } from './monitor.js';
import { safeCheck, waitForLogin, watchDialogs } from './prenotami.js';
import { log } from './util.js';

const mode = process.argv[2];
if (mode !== 'monitor' && mode !== 'check' && mode !== 'notify-test') {
  console.error('uso: tsx src/index.ts monitor|check|notify-test');
  process.exit(1);
}
if ((mode === 'monitor' || mode === 'notify-test') && !process.env.NTFY_TOPIC) {
  console.error('Defina NTFY_TOPIC no .env (veja .env.example) ou no ambiente.');
  // Código 0 no monitor: o LaunchAgent não fica reiniciando em loop por falta de configuração.
  process.exit(mode === 'monitor' ? 0 : 1);
}

if (mode === 'notify-test') {
  const ok = await alertTest();
  log(ok ? 'notificação enviada' : 'falhou; veja o erro acima');
  process.exit(ok ? 0 : 1);
}

const page = await openBrowser();
watchDialogs(page);

if (mode === 'monitor') {
  await monitor(page);
} else {
  // check: uma verificação, pedindo login na janela se preciso; salva screenshot/HTML do resultado.
  let status = await safeCheck(page);
  if (status === 'logged_out') {
    await waitForLogin(page);
    status = await safeCheck(page);
  }
  log('status:', status, page.url());
  await snap(page, `final-${status}`, true);
  await closeBrowser(page);
}
