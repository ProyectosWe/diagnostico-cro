// Simulación de celular y computadora durante el recorrido, con el depurador de Chrome
// (chrome.debugger). También junta lo que el recorrido no ve desde la página: capturas de
// cada paso, errores de JavaScript y pedidos que fallan. Chrome muestra el aviso
// "comenzó a depurar este navegador" mientras corre: es esperable.
// Traído de la extensión "Recorrido de compra" (ProyectosWe/recorrido-compra).

export const DEVICES = {
  celular: {
    label: 'Celular', width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
  },
  computadora: { label: 'Computadora', width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }
};

// Qué dispositivos recorre cada opción del panel. El celular va primero: es la mayoría del tráfico.
export function deviceList(option) {
  if (option === 'celular' || option === 'computadora') return [option];
  return ['celular', 'computadora'];
}

// Pedidos de terceros que fallan seguido sin que sea un problema del sitio.
export const NOISE = /clarity|doubleclick|google|facebook|recaptcha|cloudflare|snappy|pinterest|tiktok|hotjar|hubspot|criteo/i;

export function cleanFailed(list) {
  return [...new Set(list)].filter(s => s && !NOISE.test(s)).slice(0, 20);
}

// Borra cookies y datos guardados solo de la tienda, para entrar como un cliente nuevo.
export async function clearSite(origin) {
  try {
    const u = new URL(origin);
    const other = u.hostname.startsWith('www.') ? u.hostname.slice(4) : 'www.' + u.hostname;
    const origins = [u.origin, `${u.protocol}//${other}`];
    await chrome.browsingData.remove({ origins }, { cookies: true, localStorage: true, indexedDB: true, cacheStorage: true, serviceWorkers: true });
    return true;
  } catch {
    return false;
  }
}

export async function startDevice(tabId, device) {
  const d = DEVICES[device];
  const target = { tabId };
  const state = { attached: false, cuts: [], errors: new Set(), consoleErrors: new Set(), failed: new Set(), attachError: '', stopped: false };

  const onEvent = (src, method, params) => {
    if (src.tabId !== tabId) return;
    if (method === 'Network.responseReceived' && params.response.status >= 400) {
      try { const u = new URL(params.response.url); state.failed.add(`${params.response.status} ${u.host}${u.pathname.slice(0, 60)}`); } catch { /* url rara */ }
    }
    if (method === 'Network.loadingFailed' && !params.canceled && !/ERR_BLOCKED_BY_CLIENT/.test(params.errorText || '')) {
      state.failed.add(`falló un pedido (${params.errorText})`);
    }
    // Mensajes de la consola que el navegador marca como error o aviso (recursos bloqueados, contenido
    // mixto, políticas de seguridad, console.error del propio sitio).
    if (method === 'Log.entryAdded' && /^(error|warning)$/.test(params.entry?.level || '')) {
      const e = params.entry;
      const text = `${e.level === 'error' ? 'Error' : 'Aviso'}: ${(e.text || '').split('\n')[0].slice(0, 140)}${e.url && !NOISE.test(e.url) ? ` (${e.url.replace(/^https?:\/\//, '').slice(0, 70)})` : ''}`;
      if (e.level === 'error' && !NOISE.test(e.url || '') && !NOISE.test(e.text || '')) state.consoleErrors.add(text);
    }
    if (method === 'Runtime.consoleAPICalled' && params.type === 'error') {
      const text = (params.args || []).map(a => a.value ?? a.description ?? '').join(' ').replace(/\s+/g, ' ').slice(0, 160);
      if (text && !NOISE.test(text)) state.consoleErrors.add(`console.error: ${text}`);
    }
    if (method === 'Runtime.exceptionThrown') {
      const x = params.exceptionDetails || {};
      const text = ((x.exception && x.exception.description) || x.text || '').split('\n')[0].slice(0, 160);
      if (text) state.errors.add(text);
    }
  };

  const attach = async () => {
    await chrome.debugger.attach(target, '1.3');
    state.attached = true;
    const send = (m, p = {}) => chrome.debugger.sendCommand(target, m, p);
    // Sin guardar el contenido de las respuestas: solo hacen falta los códigos de estado.
    await send('Network.enable', { maxTotalBufferSize: 0, maxResourceBufferSize: 0 });
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Log.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: d.width, height: d.height, deviceScaleFactor: d.deviceScaleFactor, mobile: d.mobile });
    await send('Emulation.setTouchEmulationEnabled', d.mobile ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
    if (d.userAgent) await send('Emulation.setUserAgentOverride', { userAgent: d.userAgent });
  };

  // Si Chrome corta el depurador (pasa al cargar algunas tiendas o con otras extensiones),
  // se reconecta solo. Si quien revisa tocó "Cancelar" en el aviso, se sigue sin simulación.
  const onDetach = (src, reason) => {
    if (src.tabId !== tabId) return;
    state.attached = false;
    state.cuts.push(reason);
    if (state.stopped || reason === 'canceled_by_user' || state.cuts.length > 5) return;
    setTimeout(() => { if (!state.stopped && !state.attached) attach().catch(() => {}); }, 1000);
  };

  chrome.debugger.onEvent.addListener(onEvent);
  chrome.debugger.onDetach.addListener(onDetach);
  try { await attach(); } catch (error) { state.attachError = error.message || String(error); }

  return {
    device,
    label: d.label,
    get emulated() { return state.attached; },
    get attachError() { return state.attachError; },
    // Captura de lo que se ve en pantalla en ese momento (JPEG liviano).
    async shot() {
      try {
        if (state.attached) {
          const r = await chrome.debugger.sendCommand(target, 'Page.captureScreenshot', { format: 'jpeg', quality: 45 });
          return 'data:image/jpeg;base64,' + r.data;
        }
        const tab = await chrome.tabs.get(tabId);
        return await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 45 });
      } catch (error) {
        state.lastShotError = error.message || String(error);
        return null;
      }
    },
    get lastShotError() { return state.lastShotError || ''; },
    async stop() {
      state.stopped = true;
      chrome.debugger.onEvent.removeListener(onEvent);
      chrome.debugger.onDetach.removeListener(onDetach);
      if (state.attached) {
        try { await chrome.debugger.sendCommand(target, 'Emulation.clearDeviceMetricsOverride'); } catch { /* ya cortado */ }
        try { await chrome.debugger.detach(target); } catch { /* ya cortado */ }
      }
      return {
        emulated: !state.attachError,
        attachError: state.attachError,
        canceled: state.cuts.includes('canceled_by_user'),
        reconnects: state.cuts.filter(c => c !== 'canceled_by_user').length,
        jsErrors: [...state.errors].slice(0, 20),
        consoleErrors: [...state.consoleErrors].slice(0, 20),
        failedRequests: cleanFailed([...state.failed])
      };
    }
  };
}
