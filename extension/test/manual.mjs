// Prueba del modo "navego yo": ver como celular, marcar pasos con captura y exportar la corrida.
// Uso: node test/manual.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startDemoStore } from './demo-store/server.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const extDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { server, port } = await startDemoStore();
const base = `http://127.0.0.1:${port}`;
const context = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'weare-man-')), {
  headless: true, channel: 'chromium', args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`]
});
const fail = m => { console.error('FALLA:', m); process.exitCode = 1; };
try {
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker');
  const extId = new URL(worker.url()).host;
  const store = await context.newPage();
  await store.goto(base + '/', { waitUntil: 'domcontentloaded' });
  const tabId = await worker.evaluate(async () => (await chrome.tabs.query({})).find(t => /^https?:/.test(t.url))?.id);
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extId}/panel.html`);
  const call = msg => panel.evaluate(m => chrome.runtime.sendMessage(m), { tabId, ...msg });
  await call({ type: 'start', reload: false });
  await store.bringToFront();
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  await call({ type: 'step', step: 'home', done: true });
  await sleep(1500);
  const view = await call({ type: 'view', device: 'celular' });
  if (!view.emulated) fail('no simuló el celular');
  await sleep(2500);
  const width = await store.evaluate(() => screen.width);
  if (width !== 390) fail(`ancho en celular ${width}`);
  await store.goto(base + '/productos/remera-demo/', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await sleep(1500);
  await call({ type: 'step', step: 'product', done: true });
  await sleep(2000);
  await call({ type: 'view', device: 'computadora' });
  await sleep(1500);

  const { session } = await call({ type: 'get' });
  const { shots } = await call({ type: 'shots' });
  console.log('auto:', session.journey.running, '· vista:', session.view, '· devices:', JSON.stringify(Object.fromEntries(Object.entries(session.devices).map(([k, v]) => [k, Object.keys(v.steps)]))), '· capturas:', JSON.stringify(Object.fromEntries(Object.entries(shots).map(([k, v]) => [k, Object.keys(v)]))));
  if (!shots.computadora?.home) fail('falta la captura de home en computadora');
  if (!shots.celular?.product) fail('falta la captura de producto en celular');
  if (session.options.freshVisitor !== false) fail('el borrado de datos quedó prendido por defecto');

  const { analyze } = await import('../lib/report.js');
  const { buildInsights } = await import('../lib/insights.js');
  const { buildCorrida } = await import('../lib/export.js');
  const result = analyze(session);
  const data = buildCorrida(session, result, buildInsights(session, result), shots, '0.4.0');
  const text = JSON.stringify(data);
  if (process.env.EXPORT_OUT) (await import('node:fs')).writeFileSync(process.env.EXPORT_OUT, text);
  if (data.format !== 'weare-diagnostico-cro' || !data.devices.length || !data.events.length) fail('exportación incompleta');
  console.log('export:', Math.round(text.length / 1024), 'KB ·', data.devices.map(d => `${d.device} ${d.done}/${d.total}`).join(' · '), '· eventos:', data.events.length);
  if (!process.exitCode) console.log('OK: modo manual');
} finally {
  await context.close();
  server.close();
}
