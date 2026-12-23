import { isGa4Collect, parseCollect } from './lib/ga4.js';
import { eventFromDataLayer, LEAD_CONVERSION } from './lib/baseline.js';
import * as google from './lib/google.js';
import * as clarity from './lib/clarity.js';
import { parseGtmContainer } from './lib/gtm.js';
import { runJourney, stopJourney, answerJourney } from './journey.js';
import { startDevice } from './lib/device.js';
import { checkUpdate } from './lib/update.js';

const MAX_ITEMS = 600;
const sessions = new Map(); // tabId -> sesión
let loaded = null;

const SCRIPT_IDS = ['weare-inject', 'weare-bridge'];

// Los scripts de página se registran solo mientras hay un diagnóstico abierto.
async function syncContentScripts() {
  const active = sessions.size > 0;
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: SCRIPT_IDS }).catch(() => []);
  if (active && registered.length < SCRIPT_IDS.length) {
    if (registered.length) await chrome.scripting.unregisterContentScripts({ ids: registered.map(r => r.id) }).catch(() => {});
    await chrome.scripting.registerContentScripts([
      { id: 'weare-inject', js: ['inject.js'], matches: ['<all_urls>'], runAt: 'document_start', world: 'MAIN', persistAcrossSessions: false },
      { id: 'weare-bridge', js: ['bridge.js'], matches: ['<all_urls>'], runAt: 'document_start', persistAcrossSessions: false }
    ]);
  } else if (!active && registered.length) {
    await chrome.scripting.unregisterContentScripts({ ids: SCRIPT_IDS }).catch(() => {});
  }
}

chrome.sidePanel?.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

function load() {
  if (!loaded) {
    loaded = chrome.storage.session.get('sessions').then(({ sessions: saved }) => {
      for (const [id, s] of Object.entries(saved || {})) {
        // Si Chrome reinició el proceso de la extensión en medio de un recorrido, ese recorrido
        // ya no sigue: se avisa en vez de mostrar "Recorriendo…" para siempre.
        if (s.journey?.running) {
          const where = s.journey.message ? ` (${s.journey.message.replace(/…$/, '')})` : '';
          s.journey = { ...s.journey, running: false, waiting: null, message: `El recorrido se interrumpió${where}. Chrome cerró el proceso de la extensión. Tocá Recorrido automático para volver a empezar; los eventos ya registrados se mantienen.` };
          s.log = [...(s.log || []), { ts: Date.now(), text: `• Recorrido interrumpido por Chrome${where}.` }];
          for (const run of Object.values(s.devices || {})) if (run.status === 'running') Object.assign(run, { status: 'cut', reason: 'Chrome cerró el proceso de la extensión' });
        }
        sessions.set(Number(id), s);
      }
    }).catch(() => {});
  }
  return loaded;
}

let saveTimer = null;
function persist(tabId) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    chrome.storage.session.set({ sessions: Object.fromEntries(sessions) }).catch(() => {});
  }, 300);
  broadcast(tabId);
}

function broadcast(tabId) {
  const session = sessions.get(tabId) || null;
  chrome.runtime.sendMessage({ type: 'update', tabId, session }).catch(() => {});
}

function newSession(tab) {
  let origin = '';
  try { origin = new URL(tab.url).origin; } catch { /* página interna */ }
  return {
    startedAt: Date.now(), origin, startUrl: tab.url || '',
    hits: [], dl: [], gtmIds: [], gaIds: [], gtmUrls: {}, gtm: {},
    covered: [], steps: {}, journey: { running: false, message: '' }, log: [],
    profile: null, profileAuto: false, options: { typeInForms: false, advanceForms: true, submitForms: false, checkoutTest: false, purchaseTest: false, devices: 'ambos', freshVisitor: false },
    uaIds: [], cartRequests: [], devices: {}, clarityIds: [], clarity: null
  };
}

function pushLimited(list, item) {
  list.push(item);
  if (list.length > MAX_ITEMS) list.splice(0, list.length - MAX_ITEMS);
}

export function addLog(tabId, text) {
  const s = sessions.get(tabId);
  if (!s) return;
  pushLimited(s.log, { ts: Date.now(), text });
  persist(tabId);
}

// Cada paso queda registrado por dispositivo. En el total, un paso hecho en un dispositivo
// cuenta como hecho aunque en el otro se haya cortado.
export function markStep(tabId, step, status, note = '', device = '') {
  const s = sessions.get(tabId);
  if (!s) return;
  if (device) {
    const run = (s.devices ||= {})[device] ||= { steps: {} };
    (run.steps ||= {})[step] = { status, note, ts: Date.now() };
  }
  const prev = s.steps[step];
  if (!(device && prev?.status === 'ok' && status !== 'ok')) s.steps[step] = { status, note, ts: Date.now() };
  if (status === 'ok' && !s.covered.includes(step)) s.covered.push(step);
  persist(tabId);
}

export function setDeviceRun(tabId, device, patch) {
  const s = sessions.get(tabId);
  if (!s) return;
  const run = (s.devices ||= {})[device] ||= { steps: {} };
  Object.assign(run, patch);
  persist(tabId);
}

// Lo que la revisión visual encontró en cada paso, por dispositivo (livianos: van con la sesión).
export function saveVisual(tabId, device, step, result) {
  const s = sessions.get(tabId);
  if (!s) return;
  const run = (s.devices ||= {})[device] ||= { steps: {} };
  (run.visual ||= {})[step] = result;
  persist(tabId);
}

// Las capturas se guardan aparte de la sesión: pesan y no hace falta mandarlas al panel en cada cambio.
const shotKey = tabId => `shots:${tabId}`;
let shotQueue = Promise.resolve();
// Vista simulada mientras navega una persona: tabId -> control del depurador.
const viewers = new Map();
async function setView(tabId, device) {
  const s = sessions.get(tabId);
  const prev = viewers.get(tabId);
  if (prev) {
    viewers.delete(tabId);
    const extra = await prev.stop().catch(() => ({}));
    const run = (s.devices ||= {})[prev.device] ||= { steps: {} };
    run.jsErrors = [...new Set([...(run.jsErrors || []), ...(extra.jsErrors || [])])].slice(0, 20);
    run.consoleErrors = [...new Set([...(run.consoleErrors || []), ...(extra.consoleErrors || [])])].slice(0, 20);
    run.failedRequests = [...new Set([...(run.failedRequests || []), ...(extra.failedRequests || [])])].slice(0, 20);
  }
  if (device === 'celular') {
    const em = await startDevice(tabId, 'celular');
    viewers.set(tabId, em);
    if (!em.emulated) addLog(tabId, `• No se pudo simular el celular: ${em.attachError || 'Chrome no dejó conectar el depurador'}.`);
    else chrome.tabs.reload(tabId).catch(() => {});
  } else if (prev) chrome.tabs.reload(tabId).catch(() => {});
  s.view = device;
  persist(tabId);
}

// Captura de lo que se ve ahora (con la simulación si está activa).
async function captureNow(tabId) {
  const em = viewers.get(tabId);
  if (em?.emulated) return em.shot();
  try {
    const tab = await chrome.tabs.get(tabId);
    return await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 45 });
  } catch { return null; }
}

export function saveShot(tabId, device, step, image) {
  shotQueue = shotQueue.then(async () => {
    const key = shotKey(tabId);
    const all = (await chrome.storage.local.get(key))[key] || {};
    (all[device] ||= {})[step] = image;
    await chrome.storage.local.set({ [key]: all });
  }).catch(() => {});
  return shotQueue;
}
const clearShots = tabId => { shotQueue = shotQueue.then(() => chrome.storage.local.remove(shotKey(tabId))).catch(() => {}); return shotQueue; };

export function setJourney(tabId, journey) {
  const s = sessions.get(tabId);
  if (!s) return;
  s.journey = { ...s.journey, ...journey };
  persist(tabId);
}

export function getSession(tabId) { return sessions.get(tabId); }

export function setTest(tabId, test) {
  const s = sessions.get(tabId);
  if (!s) return;
  s.test = { ...(s.test || {}), ...test };
  persist(tabId);
}

export function setContacts(tabId, contacts) {
  const s = sessions.get(tabId);
  if (!s) return;
  s.contacts = contacts;
  persist(tabId);
}

export function setForms(tabId, forms) {
  const s = sessions.get(tabId);
  if (!s) return;
  s.forms = forms;
  persist(tabId);
}

export function setProfile(tabId, profile, auto = false) {
  const s = sessions.get(tabId);
  if (!s) return;
  s.profile = profile;
  s.profileAuto = auto;
  persist(tabId);
}

function addUnique(list, values) {
  let changed = false;
  for (const v of values) if (v && !list.includes(v)) { list.push(v); changed = true; }
  return changed;
}

async function readContainer(tabId, id) {
  const s = sessions.get(tabId);
  if (!s || s.gtm[id]) return;
  s.gtm[id] = { status: 'leyendo' };
  persist(tabId);
  const url = s.gtmUrls[id] || `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`;
  try {
    const res = await fetch(url, { credentials: 'omit', cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const parsed = parseGtmContainer(await res.text());
    s.gtm[id] = parsed ? { status: 'ok', ...parsed } : { status: 'error', error: 'No se pudo leer la definición del contenedor.' };
  } catch (error) {
    s.gtm[id] = { status: 'error', error: `No se pudo descargar el contenedor (${error.message}).` };
  }
  persist(tabId);
}

// Envíos a GA4 (incluye sendBeacon y contenedores server-side con /g/collect).
chrome.webRequest.onBeforeRequest.addListener(details => {
  if (details.tabId < 0) return;
  const clarityId = clarity.projectFromUrl(details.url);
  if (clarityId) {
    load().then(() => {
      const s = sessions.get(details.tabId);
      if (s && addUnique(s.clarityIds ||= [], [clarityId])) persist(details.tabId);
    });
    return;
  }
  const gtmMatch = /[?&]id=(GTM-[A-Z0-9]+)/.exec(details.url);
  const isGtmScript = gtmMatch && /\/gtm\.js/.test(details.url);
  if (!isGtmScript && !isGa4Collect(details.url)) return;
  load().then(() => {
    const s = sessions.get(details.tabId);
    if (!s) return;
    if (isGtmScript) {
      const id = gtmMatch[1];
      s.gtmUrls[id] = s.gtmUrls[id] || details.url.split('&')[0];
      if (addUnique(s.gtmIds, [id])) readContainer(details.tabId, id);
      persist(details.tabId);
      return;
    }
    let body = '';
    const raw = details.requestBody?.raw;
    if (raw?.length) {
      const decoder = new TextDecoder();
      body = raw.map(part => (part.bytes ? decoder.decode(part.bytes) : '')).join('');
    }
    let events = [];
    try { events = parseCollect(details.url, body); } catch { return; }
    for (const ev of events) {
      ev.ts = details.timeStamp || Date.now();
      ev.step = s.journey.currentStep || '';
      pushLimited(s.hits, ev);
      addUnique(s.gaIds, [ev.measurementId]);
    }
    if (events.length) persist(details.tabId);
  });
}, { urls: ['<all_urls>'] }, ['requestBody']);

// Pedidos exitosos al carrito (Tiendanube /comprar/, Shopify /cart/add, VTEX orderForm, etc.):
// sirven para confirmar que el recorrido agregó un producto aunque no haya evento.
const CART_REQUEST = /\/(cart|carrito|comprar|orderform|checkout)(\/|\.js|\?|$)|add[-_]?to[-_]?cart|addtocart/i;
chrome.webRequest.onCompleted.addListener(details => {
  if (details.tabId < 0 || !['POST', 'PUT', 'PATCH'].includes(details.method) || details.statusCode >= 400) return;
  if (!CART_REQUEST.test(details.url)) return;
  load().then(() => {
    const s = sessions.get(details.tabId);
    if (!s) return;
    s.cartRequests = [...(s.cartRequests || []), details.timeStamp || Date.now()].slice(-50);
    persist(details.tabId);
  });
}, { urls: ['<all_urls>'] });

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type === 'update:check') { runUpdateCheck(false).then(info => reply({ ok: !!info, info })); return true; }
  (async () => {
    await load();
    if (msg.type === 'page:dl' || msg.type === 'page:ids') {
      const tabId = sender.tab?.id;
      const s = sessions.get(tabId);
      if (!s) return reply({ ok: false });
      if (msg.type === 'page:dl') {
        const entry = msg.data.entry;
        // Configuraciones de Universal Analytics que siguen cargando (ya no reciben datos).
        if (Array.isArray(entry) && entry[0] === 'config' && /^UA-/.test(entry[1] || '') && addUnique(s.uaIds, [entry[1]])) persist(tabId);
        const ev = eventFromDataLayer(entry);
        if (ev) {
          ev.ts = msg.data.ts; ev.page = msg.data.url; ev.step = s.journey.currentStep || '';
          pushLimited(s.dl, ev);
          persist(tabId);
        }
      } else {
        const fresh = msg.data.gtm.filter(id => !s.gtmIds.includes(id));
        const changed = addUnique(s.gtmIds, msg.data.gtm) | addUnique(s.gaIds, msg.data.ga);
        fresh.forEach(id => readContainer(tabId, id));
        if (changed) persist(tabId);
      }
      return reply({ ok: true });
    }
    const tabId = msg.tabId;
    if (msg.type === 'get') return reply({ session: sessions.get(tabId) || null });
    if (msg.type === 'shots') { await shotQueue; return reply({ shots: (await chrome.storage.local.get(shotKey(tabId)))[shotKey(tabId)] || {} }); }
    if (msg.type === 'start') {
      const tab = await chrome.tabs.get(tabId);
      sessions.set(tabId, newSession(tab));
      await clearShots(tabId);
      await syncContentScripts();
      persist(tabId);
      // Se recarga para medir desde la carga de la página.
      if (msg.reload !== false) await chrome.tabs.reload(tabId).catch(() => {});
      return reply({ ok: true });
    }
    if (msg.type === 'reset') {
      stopJourney(tabId);
      await viewers.get(tabId)?.stop().catch(() => {});
      viewers.delete(tabId);
      sessions.delete(tabId);
      await clearShots(tabId);
      await syncContentScripts();
      persist(tabId);
      return reply({ ok: true });
    }
    if (msg.type === 'view') {
      // Ver el sitio como celular o computadora mientras navega una persona (sin acciones automáticas).
      const s = sessions.get(tabId);
      if (!s) return reply({ ok: false });
      await setView(tabId, msg.device === 'celular' ? 'celular' : 'computadora');
      return reply({ ok: true, view: s.view, emulated: !!viewers.get(tabId)?.emulated });
    }
    if (msg.type === 'step') {
      const s0 = sessions.get(tabId);
      const device = s0?.view || 'computadora';
      markStep(tabId, msg.step, msg.done ? 'ok' : 'pending', msg.done ? 'Marcado por quien revisa.' : '', msg.done && !s0?.journey?.running ? device : '');
      if (msg.done && s0 && !s0.journey?.running) {
        const run = (s0.devices ||= {})[device] ||= { steps: {} };
        if (!run.status || run.status === 'running') Object.assign(run, { status: 'manual', emulated: device === 'computadora' || !!viewers.get(tabId)?.emulated });
        persist(tabId);
        captureNow(tabId).then(img => { if (img) saveShot(tabId, device, msg.step, img); });
      }
      if (!msg.done) {
        const s = sessions.get(tabId);
        if (s) s.covered = s.covered.filter(c => c !== msg.step);
        persist(tabId);
      }
      return reply({ ok: true });
    }
    if (msg.type === 'auto') {
      // El recorrido automático maneja su propia simulación: se apaga la de "ver como celular".
      if (viewers.has(tabId)) { await viewers.get(tabId).stop().catch(() => {}); viewers.delete(tabId); const s = sessions.get(tabId); if (s) { s.view = 'computadora'; persist(tabId); } }
      // Mientras corre el recorrido, una llamada liviana cada 20 s evita que Chrome dé por
      // inactivo el proceso de la extensión y lo cierre en medio de una espera larga.
      const keepAlive = setInterval(() => chrome.runtime.getPlatformInfo().catch(() => {}), 20000);
      runJourney(tabId, { addLog, markStep, setJourney, getSession, setProfile, setForms, setTest, setContacts, setDeviceRun, saveShot, saveVisual }).catch(error => {
        setJourney(tabId, { running: false, message: `El recorrido se detuvo: ${error.message}` });
      }).finally(() => clearInterval(keepAlive));
      return reply({ ok: true });
    }
    if (msg.type === 'test') {
      // Compra o envío de prueba autorizado: se registra todo lo que pase hasta que termine.
      const s = sessions.get(tabId);
      if (!s) return reply({ ok: false });
      if (msg.action === 'start') s.test = { active: true, since: Date.now() };
      else if (msg.action === 'cancel') s.test = null;
      else if (msg.action === 'finish' && s.test) {
        s.test = { ...s.test, active: false, finishedAt: Date.now() };
        const steps = s.profile === 'leads' ? ['form_interact', 'submit'] : ['shipping', 'payment', 'purchase'];
        for (const id of steps) {
          s.steps[id] = { status: 'ok', note: 'Prueba autorizada registrada por quien revisa.', ts: Date.now() };
          if (!s.covered.includes(id)) s.covered.push(id);
        }
      }
      persist(tabId);
      return reply({ ok: true });
    }
    if (msg.type === 'profile') { setProfile(tabId, msg.profile, false); return reply({ ok: true }); }
    if (msg.type === 'option') {
      const s = sessions.get(tabId);
      if (s) { s.options = { ...s.options, [msg.key]: msg.value }; persist(tabId); }
      return reply({ ok: true });
    }
    if (msg.type === 'stop') { stopJourney(tabId); return reply({ ok: true }); }
    if (msg.type === 'answer') return reply({ ok: answerJourney(tabId, msg.answer) });
    if (msg.type.startsWith('clarity:')) {
      try { return reply({ ok: true, ...(await handleClarity(tabId, msg)) }); }
      catch (error) { return reply({ ok: false, error: error.message }); }
    }
    if (msg.type.startsWith('google:')) {
      try { return reply({ ok: true, ...(await handleGoogle(tabId, msg)) }); }
      catch (error) { return reply({ ok: false, error: error.message }); }
    }
    reply({ ok: false });
  })();
  return true;
});

chrome.tabs.onRemoved.addListener(tabId => {
  load().then(() => {
    if (sessions.delete(tabId)) { persist(tabId); syncContentScripts(); clearShots(tabId); }
  });
});

// --- Datos de GA4 y GTM (solo lectura, con la cuenta de Google de quien revisa) ---
const CONVERSIONS = new RegExp(`^purchase$|${LEAD_CONVERSION.source}`, 'i');

async function handleGoogle(tabId, msg) {
  if (msg.type === 'google:status') {
    const token = await google.getToken();
    return { connected: !!token, clientId: await google.clientId(), redirectUri: google.redirectUri() };
  }
  if (msg.type === 'google:client') {
    await chrome.storage.local.set({ googleClientId: (msg.clientId || '').trim() });
    return {};
  }
  if (msg.type === 'google:connect') { await google.connect(); return { connected: true }; }
  if (msg.type === 'google:disconnect') {
    await google.disconnect();
    for (const [id, s] of sessions) if (s.suite) { s.suite = null; persist(id); }
    return { connected: false };
  }
  const s = sessions.get(tabId);
  if (!s) throw new Error('Primero empezá un diagnóstico en esta pestaña.');
  if (msg.type === 'google:load') {
    s.suite = { loading: true, loadedAt: null, ga4: null, gtm: {}, notes: [] };
    persist(tabId);
    const host = (() => { try { return new URL(s.origin).host; } catch { return ''; } })();
    const ga = s.gaIds.filter(id => /^G-/.test(id));
    const tasks = [];
    // GA4: la propiedad que recibe los datos del sitio.
    tasks.push((async () => {
      if (msg.property) return loadGa4(s, msg.property);
      if (!ga.length) { s.suite.ga4 = { error: 'Todavía no llegó ningún envío a GA4: hacé el recorrido primero.' }; return; }
      const found = await google.findProperty(ga, host);
      if (found.notFound) {
        const props = await google.listProperties().catch(() => []);
        s.suite.ga4 = { notFound: true, error: `La cuenta conectada no tiene acceso a la propiedad de ${ga.join(', ')} (se revisaron ${found.checked} de ${found.total}).`, properties: props.slice(0, 300) };
        return;
      }
      await loadGa4(s, found);
    })().catch(error => { s.suite.ga4 = { error: error.message }; }));
    // GTM: cada contenedor detectado en el sitio.
    for (const id of s.gtmIds) {
      tasks.push(google.readGtm(id, CONVERSIONS)
        .then(data => { s.suite.gtm[id] = data; })
        .catch(error => { s.suite.gtm[id] = { error: error.message }; }));
    }
    await Promise.all(tasks);
    s.suite.loading = false;
    s.suite.loadedAt = Date.now();
    persist(tabId);
    return {};
  }
  throw new Error('Acción desconocida');
}

// --- Comportamiento en Clarity (solo lectura, con el token del proyecto) ---
const siteKey = s => { try { return new URL(s.origin).host.replace(/^www\./, ''); } catch { return ''; } };

async function handleClarity(tabId, msg) {
  const s = sessions.get(tabId);
  if (!s?.origin) throw new Error('Primero empezá un diagnóstico en esta pestaña.');
  const site = siteKey(s);
  if (msg.type === 'clarity:status') {
    return { site, hasToken: !!(await clarity.getToken(site)), remembered: await clarity.remembered(site), ...(await clarity.usage(site)) };
  }
  if (msg.type === 'clarity:token') { await clarity.setToken(site, msg.token, !!msg.remember); return {}; }
  if (msg.type === 'clarity:forget') { await clarity.setToken(site, ''); s.clarity = null; persist(tabId); return {}; }
  if (msg.type === 'clarity:load') {
    s.clarity = { loading: true };
    persist(tabId);
    try { s.clarity = await clarity.readClarity(site, { days: msg.days || 3 }); }
    catch (error) { s.clarity = { error: error.message }; }
    persist(tabId);
    return {};
  }
  throw new Error('Acción desconocida');
}

async function loadGa4(s, property) {
  s.suite.ga4 = await google.readGa4(property);
}

// --- Aviso de versión nueva ---
async function runUpdateCheck(notify) {
  try {
    const info = await checkUpdate();
    const { updateNotified } = await chrome.storage.local.get('updateNotified');
    await chrome.storage.local.set({ updateInfo: { ...info, checkedAt: Date.now() } });
    await chrome.action.setBadgeText({ text: info.available ? 'NEW' : '' });
    if (info.available) await chrome.action.setBadgeBackgroundColor({ color: '#F04E23' });
    if (info.available && notify && updateNotified !== info.version) {
      await chrome.storage.local.set({ updateNotified: info.version });
      chrome.notifications.create('weare-update', {
        type: 'basic', iconUrl: 'icons/icon128.png', title: 'Hay una versión nueva de Diagnóstico CRO',
        message: `Tenés la ${info.current} y está la ${info.version}. Abrí el panel de la extensión para ver los pasos para actualizar.`
      });
    }
    return info;
  } catch (e) { return null; }
}
chrome.runtime.onInstalled.addListener(() => { chrome.alarms.create('weare-update', { delayInMinutes: 1, periodInMinutes: 360 }); });
chrome.runtime.onStartup.addListener(() => { chrome.alarms.create('weare-update', { delayInMinutes: 1, periodInMinutes: 360 }); });
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'weare-update') runUpdateCheck(true); });
chrome.notifications.onClicked.addListener(id => { if (id === 'weare-update') { chrome.notifications.clear(id); chrome.tabs.create({ url: chrome.runtime.getURL('panel.html') }); } });
