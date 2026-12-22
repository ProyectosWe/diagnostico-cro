// Prueba de punta a punta: carga la extensión en Chromium y la corre contra la tienda demo.
// Uso: node test/e2e.mjs  (requiere Playwright y Chromium instalados)
import { createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startDemoStore } from './demo-store/server.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const extDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { server, port, hits } = await startDemoStore();
// --url https://tienda.com corre contra un sitio real (sin comparar estados).
const realUrl = process.argv.includes('--url') ? process.argv[process.argv.indexOf('--url') + 1] : '';
const base = realUrl ? new URL(realUrl).origin : `http://127.0.0.1:${port}`;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'weare-ext-'));
const context = await chromium.launchPersistentContext(profile, {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`]
});
try {
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker');
  const extId = new URL(worker.url()).host;

  const store = await context.newPage();
  store.on('dialog', d => d.dismiss());
  await store.goto(base + '/', { waitUntil: 'domcontentloaded' });
  const tabId = await worker.evaluate(async () => (await chrome.tabs.query({})).find(t => /^https?:/.test(t.url))?.id);

  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extId}/panel.html`);
  const call = msg => panel.evaluate(m => chrome.runtime.sendMessage(m), { tabId, ...msg });
  await call({ type: 'start', reload: false });
  // En el uso real la tienda es la pestaña visible (el panel va al costado): las capturas lo necesitan.
  await store.bringToFront();
  if (process.argv.includes('--type')) await call({ type: 'option', key: 'typeInForms', value: true });
  if (process.argv.includes('--no-advance')) await call({ type: 'option', key: 'advanceForms', value: false });
  // --checkout completa envío y pago con datos de prueba (por defecto frena en el inicio del checkout).
  if (process.argv.includes('--checkout') || process.argv.includes('--purchase')) await call({ type: 'option', key: 'checkoutTest', value: true });
  if (process.argv.includes('--purchase')) await call({ type: 'option', key: 'purchaseTest', value: true });
  // --device celular|computadora|ambos (por defecto, ambos).
  if (process.argv.includes('--device')) await call({ type: 'option', key: 'devices', value: process.argv[process.argv.indexOf('--device') + 1] });
  if (process.argv.includes('--submit')) await call({ type: 'option', key: 'submitForms', value: true });
  await call({ type: 'auto' });

  const deadline = Date.now() + 600000;
  let session;
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 2000));
    session = (await call({ type: 'get' })).session;
    if (process.env.TRACE && session) console.log(`[${new Date().toISOString().slice(11, 19)}] ${session.journey.message} · log: ${session.log.slice(-1)[0]?.text || ''}`);
    if (session && !session.journey.running && session.journey.message) break;
    // --answer manual|retry|cut: responde la pausa del recorrido como lo haría quien revisa.
    if (session?.journey?.waiting && process.argv.includes('--answer')) {
      const answer = process.argv[process.argv.indexOf('--answer') + 1];
      console.log(`pausa en ${session.journey.waiting.step}: ${session.journey.waiting.text} → ${answer}`);
      if (answer === 'manual' && session.journey.waiting.step === 'product') { await store.goto(base + '/productos/remera-demo/', { waitUntil: 'domcontentloaded' }).catch(() => {}); await new Promise(r => setTimeout(r, 1500)); }
      await call({ type: 'answer', answer });
    }
  }
  // --google simula las API de GA4 y GTM (sin cuenta real) para probar la conexión.
  const mockGoogle = process.argv.includes('--google');
  if (mockGoogle) {
    await worker.evaluate(async ({ ga, gtm }) => {
      await chrome.storage.session.set({ googleToken: { value: 'prueba', expires: Date.now() + 3600000 } });
      const t = (key, value) => ({ type: 'template', key, value });
      const row = (v, ...m) => ({ dimensionValues: [{ value: v }], metricValues: m.map(x => ({ value: String(x) })) });
      const routes = [
        [/accountSummaries/, { accountSummaries: [{ displayName: 'Demo', propertySummaries: [{ property: 'properties/9', displayName: 'Tienda demo' }] }] }],
        [/properties\/9\/dataStreams/, { dataStreams: [{ displayName: 'Web', webStreamData: { measurementId: ga, defaultUri: 'http://127.0.0.1' } }] }],
        [/keyEvents/, { keyEvents: [{ eventName: 'begin_checkout' }] }],
        [/runRealtimeReport/, { rows: [row('view_item', 3), row('page_view', 8)] }],
        [/runReport/, body => /transactionId/.test(body) ? { rows: [row('A-1', 50, 90000), row('(not set)', 4, 0)] }
          : /sessionDefaultChannelGroup/.test(body) ? { rows: [row('Paid Social', 52000, 40, 30), row('Organic Search', 21000, 30, 22), row('Direct', 9000, 12, 8)] }
          : /eventName"\}\]/.test(body) && /deviceCategory/.test(body) ? { dimensionHeaders: [{ name: 'deviceCategory' }, { name: 'eventName' }, { name: 'dateRange' }], rows: [
            ...[['mobile', [64000, 30000, 4100, 1500, 480]], ['desktop', [16000, 9000, 1700, 900, 500]]].flatMap(([d, v]) => ['session_start', 'view_item', 'add_to_cart', 'begin_checkout', 'purchase']
              .flatMap((e, i) => [{ dimensionValues: [{ value: d }, { value: e }, { value: 'actual' }], metricValues: [{ value: String(v[i]) }] }, { dimensionValues: [{ value: d }, { value: e }, { value: 'anterior' }], metricValues: [{ value: String(Math.round(v[i] * 0.9)) }] }]))] }
          : /deviceCategory/.test(body) ? { dimensionHeaders: [{ name: 'deviceCategory' }, { name: 'dateRange' }], rows: [
            { dimensionValues: [{ value: 'mobile' }, { value: 'actual' }], metricValues: ['70000', '64000', '480', '9000000'].map(value => ({ value })) },
            { dimensionValues: [{ value: 'desktop' }, { value: 'actual' }], metricValues: ['18000', '16000', '500', '11000000'].map(value => ({ value })) }] }
          : { rows: [row('page_view', 50000), row('view_item', 12000), row('purchase', 54), row('view_cart', 800), row('add_shipping_info', 300)] }],
        [/containers:lookup/, { path: 'accounts/1/containers/2', name: 'Tienda demo', publicId: gtm }],
        [/versions:live/, { containerVersionId: '17', name: 'Black Friday', trigger: [{ triggerId: '5', name: 'Gracias', type: 'pageview' }],
          tag: [{ name: 'GA4 purchase', type: 'gaawe', parameter: [t('eventName', 'purchase')], firingTriggerId: ['5'] },
            { name: 'GA4 wishlist', type: 'gaawe', parameter: [t('eventName', 'add_to_wishlist')], firingTriggerId: ['2147479553'], paused: true }] }],
        [/workspaces\/3\/status/, { workspaceChange: [{ changeStatus: 'updated', tag: { name: 'GA4 purchase' } }] }],
        [/\/workspaces$/, { workspace: [{ path: 'accounts/1/containers/2/workspaces/3', name: 'Default' }] }]
      ];
      const real = globalThis.fetch;
      globalThis.fetch = async (url, opts = {}) => {
        if (!/googleapis\.com/.test(url)) return real(url, opts);
        const hit = routes.find(([re]) => re.test(url));
        const data = hit ? (typeof hit[1] === 'function' ? hit[1](opts.body || '') : hit[1]) : { error: { message: 'no mock' } };
        return new Response(JSON.stringify(data), { status: hit ? 200 : 404, headers: { 'Content-Type': 'application/json' } });
      };
    }, { ga: session.gaIds.find(id => /^G-/.test(id)), gtm: session.gtmIds[0] || 'GTM-DEMO' });
    if (!session.gtmIds.length) console.log('(sin GTM detectado)');
    const res = await call({ type: 'google:load' });
    session = (await call({ type: 'get' })).session;
    console.log('GOOGLE', JSON.stringify(res), JSON.stringify({ ga4: session.suite.ga4?.property, gtm: Object.keys(session.suite.gtm) }));
  }
  // --clarity simula la API de exportación de Clarity (sin token real).
  if (process.argv.includes('--clarity')) {
    await worker.evaluate(() => {
      const real = globalThis.fetch;
      globalThis.fetch = async (url, opts = {}) => {
        if (!/clarity\.ms\/export-data/.test(url)) return real(url, opts);
        if (!/Bearer token-de-prueba/.test(opts.headers?.Authorization || '')) return new Response('{}', { status: 401 });
        const dev = (d, x) => ({ ...x, Device: d });
        return new Response(JSON.stringify([
          { metricName: 'Traffic', information: [dev('Mobile', { totalSessionCount: '900', totalBotSessionCount: '40', distantUserCount: '700', PagesPerSessionPercentage: 2.1 }), dev('PC', { totalSessionCount: '300', totalBotSessionCount: '10', distantUserCount: '250', PagesPerSessionPercentage: 3.4 })] },
          { metricName: 'RageClickCount', information: [dev('Mobile', { sessionsWithMetricPercentage: 6.2 }), dev('PC', { sessionsWithMetricPercentage: 2 })] },
          { metricName: 'DeadClickCount', information: [dev('Mobile', { sessionsWithMetricPercentage: 11 }), dev('PC', { sessionsWithMetricPercentage: 7.5 })] },
          { metricName: 'ScrollDepth', information: [dev('Mobile', { averageScrollDepth: 48 }), dev('PC', { averageScrollDepth: 61 })] },
          { metricName: 'EngagementTime', information: [dev('Mobile', { totalTime: '90', activeTime: '41' }), dev('PC', { totalTime: '150', activeTime: '70' })] }
        ]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      };
    });
    const bad = await call({ type: 'clarity:token', token: 'otro' }).then(() => call({ type: 'clarity:load' })).then(() => call({ type: 'get' }));
    if (!/rechazó el token/.test(bad.session.clarity?.error || '')) throw new Error('Clarity: no avisó el token inválido');
    await call({ type: 'clarity:token', token: 'token-de-prueba' });
    await call({ type: 'clarity:load' });
    const st = await call({ type: 'clarity:status' });
    session = (await call({ type: 'get' })).session;
    console.log('CLARITY', JSON.stringify({ celular: session.clarity.devices?.celular?.sessions, compu: session.clarity.devices?.computadora?.metrics?.RageClickCount, left: st.left, error: session.clarity.error }));
    if (JSON.stringify(session).includes('token-de-prueba')) throw new Error('Clarity: el token quedó en la sesión');
    if (st.left !== 8) throw new Error('Clarity: no contó las consultas del día');
  }
  const { configuredEvents, skippedNotes, textSummary, htmlReport, analyze } = await import('../lib/report.js');
  const result = analyze(session);
  if (!realUrl) console.log('HITS', session.hits.map(h => h.name).join(','), '\nDL', session.dl.map(h => h.name).join(','), '\nSERVER', hits.map(h => h.body.split('&')[0]).join(','));
  console.log(session.journey.message);
  console.log(session.log.map(l => l.text).join('\n'));
  console.log('\n' + textSummary(session, result));
  if (process.argv.includes('--dump')) fs.writeFileSync(process.argv[process.argv.indexOf('--dump') + 1], JSON.stringify(session, null, 1));
  if (process.argv.includes('--report')) fs.writeFileSync(process.argv[process.argv.indexOf('--report') + 1], htmlReport(session, result, (await call({ type: 'shots' })).shots || {}));
  const by = Object.fromEntries(result.rows.map(r => [r.name, r.state]));
  const checkout = process.argv.includes('--checkout') || process.argv.includes('--purchase');
  const expected = { view_item: 'Correcto', add_to_cart: 'Parcial', begin_checkout: 'Correcto', purchase: 'No verificable', view_item_list: 'Correcto', select_item: 'Correcto', search: 'Parcial', view_cart: 'No detectado', remove_from_cart: 'Correcto', select_promotion: 'Correcto',
    add_shipping_info: checkout ? 'Correcto' : 'No verificable', add_payment_info: checkout ? 'Correcto' : 'No verificable' };
  if (process.argv.includes('--purchase')) expected.purchase = 'Correcto';
  // Con GA4: purchase pasa a verificado (con compras sin pedido = Parcial), view_cart aparece en 28 días.
  if (mockGoogle) Object.assign(expected, { purchase: 'Con errores', view_cart: 'Parcial', add_shipping_info: 'Correcto', sign_up: 'No detectado' });
  const wrong = realUrl ? [] : Object.entries(expected).filter(([k, v]) => by[k] !== v);
  // Cada dispositivo tiene que haber hecho su recorrido, con capturas.
  const shots = (await call({ type: 'shots' })).shots || {};
  for (const [d, run] of Object.entries(session.devices || {})) {
    const steps = Object.entries(run.steps || {}).map(([id, st]) => `${id}:${st.status}`).join(' ');
    console.log(`REVISIÓN VISUAL ${d}: ${Object.keys(run.visual || {}).length} pantallas revisadas · problemas: ${JSON.stringify(Object.values(run.visual || {}).flatMap(v => v.issues.map(i => i.kind)))} · consola: ${(run.consoleErrors || []).length}`);
    console.log(`DISPOSITIVO ${d}: ${run.status}${run.reason ? ` (${run.reason})` : ''} · simulado: ${run.emulated}${run.attachError ? ` [${run.attachError}]` : ""} · cortes: ${run.reconnects} · capturas: ${Object.keys(shots[d] || {}).length} · errores JS: ${(run.jsErrors || []).length} · pedidos fallidos: ${(run.failedRequests || []).length}\n  ${steps}`);
    if (process.env.TRACE) console.log("  fallidos:", JSON.stringify(run.failedRequests || []));
  }
  const devicesWanted = process.argv.includes('--device') ? process.argv[process.argv.indexOf('--device') + 1] : 'ambos';
  const wantedList = devicesWanted === 'ambos' ? ['celular', 'computadora'] : [devicesWanted];
  if (!realUrl) for (const d of wantedList) {
    const run = session.devices?.[d];
    if (!run || run.status !== 'done' || run.steps?.checkout?.status !== 'ok' || !Object.keys(shots[d] || {}).length) wrong.push([`dispositivo ${d}`, run?.status || 'sin recorrido']);
  }
  if (process.argv.includes('--shot')) {
    await panel.setViewportSize({ width: 400, height: 900 });
    await panel.goto(`chrome-extension://${extId}/panel.html?tab=${tabId}`);
    await panel.waitForTimeout(1500);
    await panel.screenshot({ path: process.argv[process.argv.indexOf('--shot') + 1], fullPage: true });
  }
  if (wrong.length) { console.error('Estados inesperados:', wrong); process.exitCode = 1; } else console.log('\nOK: estados esperados.');
} finally {
  await context.close();
  server.close();
}
