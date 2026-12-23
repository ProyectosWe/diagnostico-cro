import { PROFILES, TIERS } from './lib/baseline.js';
import { STATE_CLASS, ALERT_TEXT, analyze, textSummary, htmlReport } from './lib/report.js';
import { buildInsights } from './lib/insights.js';
import { deviceSummaries } from './lib/devices.js';
import { buildCorrida } from './lib/export.js';
import { METRICS as CLARITY_METRICS, formatMetric } from './lib/clarity.js';

const $ = id => document.getElementById(id);
$('app-version').textContent = 'v' + chrome.runtime.getManifest().version;
let tabId = null;
let session = null;
let lastResult = null;
let lastInsights = null;

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const send = msg => chrome.runtime.sendMessage({ tabId, ...msg });

// panel.html?tab=ID fija la pestaña (para pruebas y capturas).
const fixedTab = Number(new URLSearchParams(location.search).get('tab')) || null;

async function refreshTab() {
  const [tab] = fixedTab ? [await chrome.tabs.get(fixedTab).catch(() => null)] : await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  tabId = tab.id;
  const res = await send({ type: 'get' });
  session = res?.session || null;
  render(tab);
  refreshClarity();
}

function toast(text) {
  $('toast').textContent = text;
  setTimeout(() => { if ($('toast').textContent === text) $('toast').textContent = ''; }, 3500);
}

function render(tab) {
  const isWeb = tab ? /^https?:/.test(tab.url || '') : true;
  if (!session) {
    $('intro').hidden = false;
    $('session').hidden = true;
    let host = '';
    try { host = tab && isWeb ? new URL(tab.url).host : ''; } catch { /* sin url */ }
    $('site').textContent = host || 'Abrí una tienda';
    $('platform').textContent = isWeb ? '' : 'Abrí la tienda en esta pestaña para empezar.';
    $('btn-auto').disabled = $('btn-manual').disabled = !isWeb;
    return;
  }
  $('intro').hidden = true;
  $('session').hidden = false;
  $('site').textContent = session.origin.replace(/^https?:\/\//, '');
  $('platform').textContent = session.journey?.platform ? `Plataforma: ${session.journey.platform}` : 'Diagnóstico en curso';

  const profile = session.profile || 'ecommerce';
  const result = analyze(session);
  lastInsights = buildInsights(session, result);
  renderTest(profile);
  $('profile').value = profile;
  $('profile-note').textContent = !session.profile ? 'Se detecta al empezar el recorrido.' : session.profileAuto ? 'Detectado automáticamente. Cambialo si no corresponde.' : '';
  $('type-row').hidden = profile !== 'leads';
  $('type-in-forms').checked = !!session.options?.typeInForms;
  $('advance-forms').checked = session.options?.advanceForms !== false;
  $('submit-forms').checked = !!session.options?.submitForms;
  $('submit-forms').disabled = session.options?.advanceForms === false;
  $('shop-row').hidden = profile !== 'ecommerce';
  $('checkout-test').checked = session.options?.checkoutTest === true;
  $('view-as').value = session.view || 'computadora';
  $('view-as').disabled = !!session.journey?.running;
  $('devices-opt').value = session.options?.devices || 'ambos';
  $('fresh-visitor').checked = session.options?.freshVisitor !== false;
  $('devices-opt').disabled = $('fresh-visitor').disabled = !!session.journey?.running;
  $('purchase-test').checked = !!session.options?.purchaseTest;
  $('purchase-test').disabled = session.options?.checkoutTest !== true;
  lastResult = result;
  const anyData = session.hits.length || session.dl.length || session.covered.length;
  const level = anyData ? result.alert : 'pendiente';
  $('alert').className = `alert ${level}`;
  $('alert').textContent = ALERT_TEXT[level];

  const running = session.journey?.running;
  $('btn-run').hidden = running;
  $('btn-stop').hidden = !running;
  $('journey-msg').textContent = session.journey?.message || 'Hacé los pasos a mano o tocá Recorrido automático. Marcá como hecho lo que recorras vos.';
  const waiting = running && session.journey?.waiting;
  $('journey-ask').hidden = !waiting;
  $('journey-msg').hidden = !!waiting;
  if (waiting) $('journey-ask-text').textContent = waiting.text;
  const steps = PROFILES[profile].steps;
  const log = (session.log || []).slice(-12);
  $('journey-log-box').hidden = !log.length;
  $('journey-log').innerHTML = log.map(l => `<li><span>${new Date(l.ts).toLocaleTimeString('es-AR')}</span> ${esc(l.text)}</li>`).join('');
  renderDevices();
  renderSteps(steps.filter(s => s.auto), $('steps'));
  renderSteps(steps.filter(s => !s.auto), $('steps-optional'));
  renderResults(result);
  renderSuite();
  renderClarity();
  renderForms();
  renderTags();
  renderLive();
}

function renderTest(profile) {
  const leads = profile === 'leads';
  const t = session.test;
  $('test-title').textContent = leads ? 'Envío de prueba del formulario' : 'Compra de prueba';
  $('btn-test-start').textContent = t && !t.active ? (leads ? 'Registrar otro envío de prueba' : 'Registrar otra compra de prueba') : (leads ? 'Registrar envío de prueba' : 'Registrar compra de prueba');
  $('btn-test-start').hidden = !!t?.active;
  $('btn-test-finish').hidden = $('btn-test-cancel').hidden = !t?.active;
  document.querySelector('.test-card').classList.toggle('active', !!t?.active);
  $('test-text').textContent = t?.active
    ? (leads ? 'Registrando. Completá y enviá el formulario en la pestaña, con datos de prueba acordados con el cliente. Después tocá "Terminé la prueba".'
      : 'Registrando. Completá la compra en la pestaña (envío, pago y confirmación). Después tocá "Terminé la prueba".')
    : t?.finishedAt ? `Prueba registrada a las ${new Date(t.finishedAt).toLocaleTimeString('es-AR')}. Los resultados ya la incluyen.`
    : (leads ? 'Solo con autorización del cliente. Tocá empezar, enviá el formulario en la pestaña y después tocá terminé. La extensión registra la conversión y form_submit, y avisa si la conversión se disparaba antes de enviar.'
      : 'Solo con autorización del cliente. Tocá empezar, completá la compra en la pestaña y después tocá terminé. La extensión registra purchase, envío y pago con sus parámetros.');
}

const LIGHT_CLASS = { ok: 'good', warn: 'partial', bad: 'error', idle: 'absent' };
function renderDevices() {
  const all = deviceSummaries(session);
  const now = session.journey?.running ? session.journey.device : '';
  $('devices').innerHTML = all.map(d => `<div class="device ${d.device === now ? 'current' : ''}"><span class="ico ${LIGHT_CLASS[d.light]}">${d.light === 'ok' ? '✔' : d.light === 'idle' ? '…' : '!'}</span>
    <div><b>${esc(d.label)}</b> <small>${d.done}/${d.total} pasos${d.jsErrors.length ? ` · ${d.jsErrors.length} error(es) JS` : ''}${d.failedRequests.length ? ` · ${d.failedRequests.length} pedido(s) fallidos` : ''}${d.visual.length ? ` · ${[...new Set(d.visual.map(v => v.kind))].length} cosa(s) que se ven mal` : ''}${!d.emulated ? ' · sin simulación' : ''}</small><p>${esc(d.text)}</p></div></div>`).join('');
}

function renderSteps(list, root) {
  const current = session.journey?.currentStep;
  root.innerHTML = list.map(s => {
    const st = session.steps[s.id];
    const done = session.covered.includes(s.id);
    const icon = done ? '<span class="ico good">✔</span>' : st?.status === 'fail' ? '<span class="ico error">!</span>' : current === s.id ? '<span class="ico partial">…</span>' : '<span class="ico absent">○</span>';
    const note = st?.note && !(done && st.note === 'Marcado por quien revisa.') ? st.note : s.hint;
    return `<li class="${current === s.id ? 'current' : ''}">${icon}<div><b>${esc(s.label)}</b><p>${esc(note)}</p></div>
      <button class="secondary" data-step="${s.id}" data-done="${done ? '0' : '1'}">${done ? 'Deshacer' : 'Hecho'}</button></li>`;
  }).join('');
}

function renderResults(result) {
  $('results').innerHTML = Object.entries(TIERS).map(([tier, info]) => {
    const rows = result.rows.filter(r => r.tier === tier);
    const ok = rows.filter(r => r.state === 'Correcto').length;
    return `<div class="panel"><div class="tier-head"><div><p class="eyebrow">SI FALTAN: ${esc(info.alert.toUpperCase())}</p><h2>${esc(info.label)}</h2></div><span class="pill">${ok}/${rows.length} correctos</span></div>
      ${rows.map(r => `<div class="event"><div class="event-top"><span>${r.label !== r.name ? `<b>${esc(r.label)}</b> ` : ''}<code>${esc(r.name)}</code></span><span class="pill ${STATE_CLASS[r.state]}">${esc(r.state)}</span></div>
        <div class="sources"><span class="src ${r.sentCount ? 'on' : ''}">GA4${r.sentCount ? ` ×${r.sentCount}` : ''}</span><span class="src ${r.inDataLayer ? 'on' : ''}">dataLayer</span><span class="src ${r.inGtm ? 'on' : ''}">GTM</span>${r.history != null ? `<span class="src hist ${r.history ? 'on' : ''}">GA4 28 días ×${r.history.toLocaleString('es-AR')}</span>` : ''}</div>
        ${r.notes.length ? `<p>${esc(r.notes.join(' '))}</p>` : ''}</div>`).join('')}
      </div>`;
  }).join('') + (result.others.length ? `<div class="panel"><p class="eyebrow">OTROS</p><h2>Otros eventos enviados a GA4</h2><div class="chips">${result.others.map(n => `<span class="chip">${esc(n)}</span>`).join('')}</div></div>` : '');
}

function renderTags() {
  const ga = session.gaIds.filter(id => /^G-/.test(id));
  const containers = Object.entries(session.gtm || {});
  $('tags').innerHTML = `<div class="tags">
    <p><b>Propiedades GA4:</b> ${ga.length ? ga.map(esc).join(', ') : 'todavía no llegó ningún envío a GA4.'}</p>
    ${(session.uaIds || []).length ? `<p class="warn"><b>Universal Analytics:</b> el sitio sigue cargando ${session.uaIds.map(esc).join(', ')}. UA ya no recibe datos: conviene quitarlo.</p>` : ''}
    ${hostsLine(session)}
    <p><b>Contenedores GTM:</b> ${session.gtmIds.length ? session.gtmIds.map(esc).join(', ') : 'no se detectó GTM.'}</p>
    ${containers.map(([id, c]) => c.status === 'ok'
      ? `<p><b>${esc(id)}</b> · versión ${esc(c.version)}${c.measurementIds.length ? ` · envía a ${esc(c.measurementIds.join(', '))}` : ''}. Eventos GA4 configurados:</p>
         <div class="chips">${c.events.length ? c.events.map(e => `<span class="chip ${e.paused ? 'paused' : ''}" title="${e.paused ? 'Etiqueta pausada' : e.dynamic ? 'Nombre dinámico ({{Event}})' : ''}">${esc(e.name)}</span>`).join('') : '<span class="hint">Ninguno con nombre fijo.</span>'}</div>
         ${c.dynamicTags ? `<p>${c.dynamicTags} etiqueta(s) usan un nombre de evento dinámico; se listan los eventos de sus disparadores.</p>` : ''}`
      : `<p><b>${esc(id)}</b> · ${esc(c.error || 'leyendo…')}</p>`).join('')}
  </div>`;
}

function renderForms() {
  const forms = lastInsights?.forms || [];
  $('forms-panel').hidden = !forms.length;
  $('forms').innerHTML = forms.map(f => `<div class="event"><div class="event-top"><span><b>${esc(f.title)}</b></span><span class="pill">${f.rows.length} paso${f.rows.length === 1 ? '' : 's'}</span></div>
    <div class="sources">${f.rows.map(r => `<span class="src ${r.state === 'ok' ? 'on' : ''}" title="${esc(r.note)}">${r.n}. ${esc(r.label)}</span>`).join('')}</div>
    ${f.issues.length ? `<p>${esc(f.issues.map(i => i.text).join(' '))}</p>` : ''}</div>`).join('');
}

let google = { connected: false, clientId: '', redirectUri: '' };
async function refreshGoogle() {
  const res = await chrome.runtime.sendMessage({ type: 'google:status' }).catch(() => null);
  if (res?.ok) google = res;
  $('g-redirect').textContent = google.redirectUri;
  if (!$('g-client').value) $('g-client').value = google.clientId || '';
  renderSuite();
}

function renderSuite() {
  if (!session) return;
  const suite = session.suite;
  $('btn-g-connect').hidden = google.connected;
  $('btn-g-load').hidden = $('btn-g-disconnect').hidden = !google.connected;
  $('btn-g-load').disabled = !!suite?.loading;
  $('btn-g-load').textContent = suite?.loading ? 'Leyendo…' : suite?.loadedAt ? 'Actualizar datos' : 'Traer datos de GA4 y GTM';
  $('g-config').open = !google.clientId && !google.connected;
  const props = suite?.ga4?.notFound ? suite.ga4.properties || [] : [];
  $('g-property-row').hidden = !props.length;
  if (props.length && $('g-property').options.length !== props.length + 1) {
    $('g-property').innerHTML = '<option value="">Elegir…</option>' + props.map((p, i) => `<option value="${i}">${esc(p.name)} · ${esc(p.account)}</option>`).join('');
  }
  if (!suite) { $('suite').innerHTML = ''; return; }
  const ga4 = suite.ga4;
  const journeyNames = new Set(session.hits.map(h => h.name));
  let html = '';
  if (ga4?.property) {
    const top = Object.entries(ga4.history || {}).sort((a, b) => b[1] - a[1]);
    const live = Object.keys(ga4.realtime || {}).filter(n => journeyNames.has(n));
    html += `<div class="suite-block"><p><b>GA4:</b> ${esc(ga4.property.name)} · ${esc(ga4.property.account)} ${ga4.property.measurementId ? ` (${esc(ga4.property.measurementId)})` : ''}</p>
      <p>${top.length} eventos distintos en los últimos 28 días. Eventos clave: ${ga4.keyEvents.length ? ga4.keyEvents.map(esc).join(', ') : '<span class="warn">ninguno marcado</span>'}.</p>
      ${ga4.realtime ? `<p>En tiempo real (últimos 30 min) GA4 recibió ${live.length ? `estos eventos del recorrido: ${live.map(esc).join(', ')}` : '<span class="warn">ninguno de los eventos del recorrido todavía</span>'}.</p>` : ''}
      ${ga4.purchase?.total ? `<p>Compras en 28 días: ${ga4.purchase.total.toLocaleString('es-AR')}${ga4.purchase.withoutId ? ` · <span class="warn">${ga4.purchase.withoutId} sin transaction_id</span>` : ''}${ga4.purchase.withoutRevenue ? ` · <span class="warn">${ga4.purchase.withoutRevenue} sin ingresos</span>` : ''}</p>` : ''}</div>`;
  } else if (ga4?.error) html += `<div class="suite-block"><p><b>GA4:</b> <span class="warn">${esc(ga4.error)}</span></p></div>`;
  for (const [id, c] of Object.entries(suite.gtm || {})) {
    if (c.error) { html += `<div class="suite-block"><p><b>${esc(id)}:</b> <span class="warn">${esc(c.error)}</span></p></div>`; continue; }
    html += `<div class="suite-block"><p><b>${esc(id)}</b> · ${esc(c.name)} · versión publicada ${esc(c.versionId)}${c.versionName ? ` (${esc(c.versionName)})` : ''} · ${c.ga4Events.length} etiquetas de eventos GA4</p>
      ${c.pendingChanges ? `<p class="warn">Hay ${c.pendingChanges} cambio(s) sin publicar en los espacios de trabajo.</p>` : ''}
      ${c.issues.length ? `<ul>${c.issues.map(i => `<li class="${i.kind === 'conversion_on_load' ? 'bad' : 'warn'}">${esc(i.text)}</li>`).join('')}</ul>` : '<p>No se encontraron problemas en la configuración de las etiquetas GA4.</p>'}</div>`;
  }
  if (suite.loading) html = '<p class="hint">Leyendo GA4 y Tag Manager…</p>';
  $('suite').innerHTML = html;
}

async function googleAction(msg, okText) {
  const res = await send(msg);
  if (!res?.ok) toast(res?.error || 'No se pudo completar.');
  else if (okText) toast(okText);
  await refreshGoogle();
  return res;
}

$('btn-g-connect').addEventListener('click', async () => {
  const res = await googleAction({ type: 'google:connect' }, 'Cuenta de Google conectada.');
  if (res?.ok && session) googleAction({ type: 'google:load' });
});
$('btn-g-load').addEventListener('click', () => googleAction({ type: 'google:load' }));
$('btn-g-disconnect').addEventListener('click', () => googleAction({ type: 'google:disconnect' }, 'Cuenta de Google desconectada.'));
$('btn-g-save').addEventListener('click', () => googleAction({ type: 'google:client', clientId: $('g-client').value }, 'ID de cliente guardado.'));
$('g-property').addEventListener('change', e => {
  const p = session?.suite?.ga4?.properties?.[Number(e.target.value)];
  if (p && e.target.value !== '') googleAction({ type: 'google:load', property: p });
});
$('btn-tag-assistant').addEventListener('click', () => chrome.tabs.create({ url: 'https://tagassistant.google.com/' }));

let clarityState = { hasToken: false, left: 10 };
async function refreshClarity() {
  if (!session) return;
  const res = await send({ type: 'clarity:status' });
  if (res?.ok) clarityState = res;
  renderClarity();
}

function renderClarity() {
  if (!session) return;
  const c = session.clarity;
  const ids = session.clarityIds || [];
  $('clarity-project').textContent = ids.length ? `Clarity detectado en el sitio: proyecto ${ids.join(', ')}.` : 'Todavía no se vio el script de Clarity en el sitio (aparece al navegar).';
  $('clarity-token-row').hidden = clarityState.hasToken;
  $('btn-clarity-save').hidden = clarityState.hasToken;
  $('btn-clarity-load').hidden = $('btn-clarity-forget').hidden = !clarityState.hasToken;
  $('btn-clarity-load').disabled = !!c?.loading || !clarityState.left;
  $('btn-clarity-load').textContent = c?.loading ? 'Leyendo…' : c?.loadedAt ? 'Actualizar datos de Clarity' : 'Traer datos de Clarity';
  $('btn-clarity-load').title = `Quedan ${clarityState.left} de 10 consultas hoy para este proyecto.`;
  if (!c) { $('clarity').innerHTML = clarityState.hasToken ? `<p class="hint">Token guardado. Quedan ${clarityState.left} de 10 consultas hoy.</p>` : ''; return; }
  if (c.loading) { $('clarity').innerHTML = '<p class="hint">Leyendo Clarity…</p>'; return; }
  if (c.error) { $('clarity').innerHTML = `<div class="suite-block"><p class="warn">${esc(c.error)}</p></div>`; return; }
  const cols = ['celular', 'computadora', 'tablet'].filter(k => c.devices[k]);
  const row = (label, f) => `<tr><td>${esc(label)}</td>${cols.map(k => `<td>${f(c.devices[k])}</td>`).join('')}</tr>`;
  const n = v => (v === null || v === undefined ? '—' : Number(v).toLocaleString('es-AR'));
  $('clarity').innerHTML = `<div class="suite-block"><p><b>Últimas ${c.days * 24} h</b> · consultado ${new Date(c.loadedAt).toLocaleString('es-AR')} · quedan ${clarityState.left} consultas hoy</p>
    <table class="clarity-table"><tr><th></th>${cols.map(k => `<th>${esc(k[0].toUpperCase() + k.slice(1))}</th>`).join('')}</tr>
    ${row('Sesiones', d => n(d.sessions))}${row('Sesiones de bots', d => n(d.bots))}
    ${Object.keys(CLARITY_METRICS).map(key => row(CLARITY_METRICS[key].label, d => formatMetric(key, d.metrics[key]))).join('')}</table>
    ${c.otherMetrics?.length ? `<p class="hint">Otras métricas que trajo Clarity: ${esc(c.otherMetrics.join(', '))}.</p>` : ''}</div>`;
}

$('btn-clarity-save').addEventListener('click', async () => {
  const token = $('clarity-token').value.trim();
  if (!token) return toast('Pegá el token de Clarity.');
  const res = await send({ type: 'clarity:token', token, remember: $('clarity-remember').checked });
  $('clarity-token').value = '';
  toast(res?.ok ? 'Token de Clarity guardado.' : res?.error || 'No se pudo guardar.');
  await refreshClarity();
});
$('btn-clarity-load').addEventListener('click', async () => {
  const res = await send({ type: 'clarity:load' });
  if (!res?.ok) toast(res?.error || 'No se pudo leer Clarity.');
  await refreshClarity();
});
$('btn-clarity-forget').addEventListener('click', async () => {
  await send({ type: 'clarity:forget' });
  toast('Token de Clarity borrado de este Chrome.');
  await refreshClarity();
});

function hostsLine(s) {
  const byHost = {};
  for (const h of s.hits) {
    let host = '';
    try { host = new URL(h.page).host; } catch { continue; }
    (byHost[host] ||= new Set()).add(h.measurementId);
  }
  const hosts = Object.keys(byHost);
  if (hosts.length < 2) return '';
  return `<p><b>Dominios medidos:</b> ${hosts.map(h => `${esc(h)} (${[...byHost[h]].map(esc).join(', ')})`).join(' · ')}. Si es el mismo recorrido, revisar que la medición entre dominios esté configurada.</p>`;
}

function renderLive() {
  const items = session.hits.slice(-30).reverse();
  $('live').innerHTML = items.length
    ? items.map(h => `<li><code>${esc(h.name)}</code><span>${esc(h.measurementId)} · ${new Date(h.ts).toLocaleTimeString('es-AR')}</span></li>`).join('')
    : '<li><span>Esperando eventos…</span></li>';
}

async function start(auto) {
  await send({ type: 'start', reload: !auto });
  if ($('intro-profile').value) await send({ type: 'profile', profile: $('intro-profile').value });
  await send({ type: 'option', key: 'devices', value: $('intro-devices').value });
  if (auto) await send({ type: 'auto' });
  await refreshTab();
  refreshGoogle();
}

$('btn-auto').addEventListener('click', () => start(true));
$('btn-manual').addEventListener('click', () => start(false));
$('profile').addEventListener('change', e => send({ type: 'profile', profile: e.target.value }));
$('type-in-forms').addEventListener('change', e => send({ type: 'option', key: 'typeInForms', value: e.target.checked }));
$('advance-forms').addEventListener('change', e => send({ type: 'option', key: 'advanceForms', value: e.target.checked }));
$('submit-forms').addEventListener('change', e => {
  if (e.target.checked && !confirm('Se va a enviar cada formulario con datos de prueba. Crea solicitudes reales en el sistema del cliente. ¿El cliente está avisado?')) { e.target.checked = false; return; }
  send({ type: 'option', key: 'submitForms', value: e.target.checked });
});
$('checkout-test').addEventListener('change', e => {
  if (e.target.checked && !confirm('Se van a cargar un email y una dirección de prueba en el checkout. Deja un carrito abandonado en la tienda y puede disparar mails de recupero. ¿Tenés el OK de quien pidió el diagnóstico?')) { e.target.checked = false; return; }
  send({ type: 'option', key: 'checkoutTest', value: e.target.checked });
});
$('devices-opt').addEventListener('change', e => send({ type: 'option', key: 'devices', value: e.target.value }));
$('fresh-visitor').addEventListener('change', e => send({ type: 'option', key: 'freshVisitor', value: e.target.checked }));
$('purchase-test').addEventListener('change', e => {
  if (e.target.checked && !confirm('Se va a hacer una compra real con datos de prueba (transferencia o efectivo, nunca tarjeta). Crea un pedido en la tienda que después hay que cancelar. ¿El cliente está avisado?')) { e.target.checked = false; return; }
  send({ type: 'option', key: 'purchaseTest', value: e.target.checked });
});
$('btn-test-start').addEventListener('click', () => {
  const leads = (session?.profile || 'ecommerce') === 'leads';
  if (confirm(leads ? '¿El cliente autorizó un envío de prueba del formulario?' : '¿El cliente autorizó una compra de prueba?')) send({ type: 'test', action: 'start' });
});
$('btn-test-finish').addEventListener('click', () => send({ type: 'test', action: 'finish' }));
$('btn-test-cancel').addEventListener('click', () => send({ type: 'test', action: 'cancel' }));
$('btn-run').addEventListener('click', () => send({ type: 'auto' }));
$('btn-stop').addEventListener('click', () => send({ type: 'stop' }));
for (const [id, answer] of [['btn-ask-retry', 'retry'], ['btn-ask-manual', 'manual'], ['btn-ask-cut', 'cut']])
  $(id).addEventListener('click', () => { $('journey-ask').hidden = true; send({ type: 'answer', answer }); });
$('btn-reset').addEventListener('click', async () => {
  if (!confirm('¿Borrar este diagnóstico y empezar de nuevo?')) return;
  await send({ type: 'reset' });
  refreshTab();
  refreshGoogle();
});
document.addEventListener('click', e => {
  const btn = e.target.closest('button[data-step]');
  if (btn) send({ type: 'step', step: btn.dataset.step, done: btn.dataset.done === '1' });
});
$('btn-copy').addEventListener('click', async () => {
  if (!session || !lastResult) return;
  await navigator.clipboard.writeText(textSummary(session, lastResult));
  toast('Resumen copiado. Pegalo en la conversación con Claude o en la corrida de Murph.');
});
$('btn-download').addEventListener('click', async () => {
  if (!session || !lastResult) return;
  const shots = (await send({ type: 'shots' }))?.shots || {};
  const blob = new Blob([htmlReport(session, lastResult, shots)], { type: 'text/html' });
  const a = document.createElement('a');
  const host = session.origin.replace(/^https?:\/\//, '').replace(/[^a-z0-9.-]/gi, '_');
  a.href = URL.createObjectURL(blob);
  a.download = `diagnostico-cro-${host}-${new Date().toISOString().slice(0, 10)}.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});

$('view-as').addEventListener('change', async e => {
  const res = await send({ type: 'view', device: e.target.value });
  if (e.target.value === 'celular' && res?.ok && !res.emulated) toast('No se pudo simular el celular: Chrome no dejó conectar el depurador.');
  else if (e.target.value === 'celular') toast('Viendo como celular. Chrome muestra el aviso de depuración: no lo canceles.');
});
$('btn-export').addEventListener('click', async () => {
  if (!session || !lastResult) return;
  const shots = (await send({ type: 'shots' }))?.shots || {};
  const data = buildCorrida(session, lastResult, buildInsights(session, lastResult), shots, chrome.runtime.getManifest().version);
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = document.createElement('a');
  const host = session.origin.replace(/^https?:\/\//, '').replace(/[^a-z0-9.-]/gi, '_');
  a.href = URL.createObjectURL(blob);
  a.download = `corrida-cro-${host}-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('Corrida exportada. Importala en el panel Diagnóstico CRO.');
});

let renderTimer = null;
chrome.runtime.onMessage.addListener(msg => {
  if (msg.type !== 'update' || msg.tabId !== tabId) return;
  session = msg.session;
  clearTimeout(renderTimer);
  renderTimer = setTimeout(() => chrome.tabs.get(tabId).then(render).catch(() => render(null)), 150);
});
chrome.tabs.onActivated.addListener(() => { if (!fixedTab) refreshTab(); });
chrome.tabs.onUpdated.addListener((id, info) => { if (id === tabId && info.url) refreshTab(); });
refreshTab();
refreshGoogle();

// Aviso de versión nueva (la revisa el fondo cada 6 horas; acá se muestra y se puede forzar).
async function showUpdate(force) {
  let info = (await chrome.storage.local.get('updateInfo')).updateInfo;
  if (force || !info) info = (await chrome.runtime.sendMessage({ type: 'update:check' }).catch(() => null))?.info || info;
  const box = document.getElementById('update-banner');
  if (!info || !info.available) { box.hidden = true; return; }
  document.getElementById('update-text').textContent = `Tenés la ${info.current} y ya está la ${info.version}.${info.notes ? ' ' + info.notes : ''}`;
  document.getElementById('btn-update-zip').onclick = () => { const u = info.zipUrl || info.pageUrl; if (u) chrome.tabs.create({ url: u }); };
  document.getElementById('btn-update-ext').onclick = () => navigator.clipboard.writeText('chrome://extensions').then(() => toast('Copiado. Pegalo en una pestaña nueva.')).catch(() => toast('Escribí chrome://extensions en una pestaña nueva.'));
  box.hidden = false;
}
showUpdate(true);
