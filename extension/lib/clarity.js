// Datos de comportamiento de Microsoft Clarity (API de exportación, solo lectura).
// La API trae solo las últimas 24, 48 o 72 horas y permite 10 consultas por proyecto por día.
// El token lo genera un administrador del proyecto en Clarity: Configuración > Exportación de datos.
// Queda solo en este Chrome (memoria de la sesión, o guardado si quien revisa elige recordarlo)
// y nunca se copia al informe ni al resumen.

const API = 'https://www.clarity.ms/export-data/api/v1/project-live-insights';
const DAILY_LIMIT = 10;

// Proyecto de Clarity a partir del script del sitio (www.clarity.ms/tag/<id>).
export function projectFromUrl(url) {
  const m = /^https:\/\/(?:www\.)?clarity\.ms\/tag\/([a-z0-9]{6,20})(?:[/?#]|$)/i.exec(url || '');
  return m && m[1].toLowerCase() !== 'uet' ? m[1] : null;
}

const tokenKey = site => `clarity:${site}`;

export async function getToken(site) {
  const key = tokenKey(site);
  const [mem, saved] = await Promise.all([chrome.storage.session.get(key), chrome.storage.local.get(key)]);
  return mem[key] || saved[key] || '';
}

export async function setToken(site, token, remember) {
  const key = tokenKey(site);
  const value = (token || '').trim();
  await chrome.storage.local.remove(key);
  await chrome.storage.session.remove(key);
  if (!value) return;
  await (remember ? chrome.storage.local : chrome.storage.session).set({ [key]: value });
}

export async function remembered(site) {
  const key = tokenKey(site);
  return !!(await chrome.storage.local.get(key))[key];
}

// Cuenta las consultas del día (UTC) por sitio para no pasar el límite de Clarity.
const usageKey = site => `clarityUse:${site}`;
const today = () => new Date().toISOString().slice(0, 10);

export async function usage(site) {
  const key = usageKey(site);
  const u = (await chrome.storage.local.get(key))[key];
  const used = u?.day === today() ? u.count : 0;
  return { used, left: Math.max(0, DAILY_LIMIT - used), limit: DAILY_LIMIT };
}

async function countUse(site) {
  const { used } = await usage(site);
  await chrome.storage.local.set({ [usageKey(site)]: { day: today(), count: used + 1 } });
}

export async function readClarity(site, { days = 3, fetchImpl = fetch } = {}) {
  const token = await getToken(site);
  if (!token) throw new Error('Falta el token de Clarity de este sitio.');
  const { left } = await usage(site);
  if (!left) throw new Error('Ya se usaron las 10 consultas de hoy a Clarity para este proyecto. Probá mañana.');
  const url = `${API}?numOfDays=${days}&dimension1=Device`;
  const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
  await countUse(site);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(explain(res.status));
  return summarizeClarity(data, days);
}

function explain(status) {
  if (status === 401) return 'Clarity rechazó el token: puede estar mal copiado o vencido. Generá uno nuevo.';
  if (status === 403) return 'El token no tiene permiso para exportar datos de este proyecto.';
  if (status === 429) return 'Clarity limitó las consultas de hoy (10 por proyecto por día). Probá mañana.';
  if (status === 400) return 'Clarity no aceptó la consulta.';
  return `Clarity respondió con error ${status}.`;
}

// Qué se muestra de cada métrica. "pct" es el % de sesiones con ese comportamiento.
export const METRICS = {
  RageClickCount: { label: 'Clics de frustración', kind: 'pct', hint: 'Sesiones con clics repetidos sobre el mismo lugar.' },
  DeadClickCount: { label: 'Clics sin respuesta', kind: 'pct', hint: 'Sesiones con clics sobre algo que no hace nada.' },
  ErrorClickCount: { label: 'Clics con error', kind: 'pct', hint: 'Sesiones con un clic seguido de un error de JavaScript.' },
  ScriptErrorCount: { label: 'Errores de JavaScript', kind: 'pct', hint: 'Sesiones con algún error de JavaScript.' },
  QuickbackClick: { label: 'Vuelta rápida', kind: 'pct', hint: 'Sesiones que entran a una página y vuelven enseguida.' },
  ExcessiveScroll: { label: 'Scroll excesivo', kind: 'pct', hint: 'Sesiones que scrollean de más buscando algo.' },
  ScrollDepth: { label: 'Profundidad de scroll', kind: 'scroll' },
  EngagementTime: { label: 'Tiempo activo', kind: 'time' }
};

const DEVICE = { mobile: 'celular', pc: 'computadora', tablet: 'tablet' };
const num = v => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const norm = name => String(name || '').replace(/[\s_]/g, '').toLowerCase();

function pick(info, names) {
  const lower = Object.fromEntries(Object.entries(info).map(([k, v]) => [k.toLowerCase(), v]));
  for (const n of names) { const v = num(lower[n.toLowerCase()]); if (v !== null) return v; }
  return null;
}

/** Resume la respuesta de Clarity por dispositivo (celular, computadora, tablet y total). */
export function summarizeClarity(data, days = 3) {
  if (!Array.isArray(data)) throw new Error('Clarity devolvió una respuesta inesperada.');
  const devices = {};
  const slot = d => (devices[d] ||= { sessions: null, bots: null, users: null, pagesPerSession: null, metrics: {} });
  const known = Object.fromEntries(Object.keys(METRICS).map(k => [norm(k), k]));
  const other = [];
  for (const entry of data) {
    const name = entry?.metricName;
    for (const info of entry?.information || []) {
      if (!info || typeof info !== 'object') continue;
      const key = known[norm(name)];
      const traffic = norm(name) === 'traffic';
      if (!key && !traffic) { if (name && !other.includes(name)) other.push(name); continue; }
      const dev = DEVICE[String(info.Device || info.device || '').toLowerCase()] || (info.Device || info.device ? 'otro' : 'total');
      const s = slot(dev);
      if (traffic) {
        s.sessions = pick(info, ['totalSessionCount']);
        s.bots = pick(info, ['totalBotSessionCount']);
        s.users = pick(info, ['distinctUserCount', 'distantUserCount']);
        s.pagesPerSession = pick(info, ['PagesPerSessionPercentage', 'pagesPerSession']);
        continue;
      }
      const kind = METRICS[key].kind;
      const value = kind === 'pct' ? pick(info, ['sessionsWithMetricPercentage', 'percentage'])
        : kind === 'scroll' ? pick(info, ['averageScrollDepth', 'scrollDepth'])
          : pick(info, ['activeTime', 'averageActiveTime', 'totalTime']);
      if (value !== null) s.metrics[key] = { value, sessions: pick(info, ['subTotal', 'sessionsCount']) };
    }
  }
  // Total: suma de sesiones si Clarity no lo trae aparte.
  if (!devices.total) {
    const list = Object.values(devices);
    const sum = f => list.reduce((a, d) => (d[f] === null ? a : (a || 0) + d[f]), null);
    devices.total = { sessions: sum('sessions'), bots: sum('bots'), users: sum('users'), pagesPerSession: null, metrics: {} };
  }
  return { days, loadedAt: Date.now(), devices, otherMetrics: other };
}

const pct = v => `${(Math.round(v * 10) / 10).toLocaleString('es-AR')}%`;
export function formatMetric(key, m) {
  if (!m) return '—';
  const kind = METRICS[key]?.kind;
  if (kind === 'pct') return pct(m.value);
  if (kind === 'scroll') return pct(m.value);
  if (kind === 'time') return `${Math.round(m.value)} s`;
  return String(m.value);
}

/** Comparaciones simples entre celular y computadora, sin umbrales inventados: solo los datos. */
export function clarityLines(clarity) {
  if (!clarity?.devices) return [];
  const c = clarity.devices.celular, d = clarity.devices.computadora;
  const lines = [];
  const sessions = ['celular', 'computadora', 'tablet'].filter(k => clarity.devices[k]?.sessions)
    .map(k => `${clarity.devices[k].sessions.toLocaleString('es-AR')} en ${k}`);
  if (sessions.length) lines.push(`Clarity, últimas ${clarity.days * 24} h: ${sessions.join(', ')}.`);
  for (const key of ['RageClickCount', 'DeadClickCount', 'ScriptErrorCount', 'QuickbackClick']) {
    const a = c?.metrics[key], b = d?.metrics[key];
    if (a && b) lines.push(`${METRICS[key].label}: ${pct(a.value)} de las sesiones en celular y ${pct(b.value)} en computadora.`);
    else if (a || b) lines.push(`${METRICS[key].label}: ${pct((a || b).value)} de las sesiones en ${a ? 'celular' : 'computadora'}.`);
  }
  return lines;
}
