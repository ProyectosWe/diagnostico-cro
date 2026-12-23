// Embudo de compra, dispositivos y canales de GA4 (API de datos), para el informe de conversión.
// Período: los últimos 28 días completos contra los 28 anteriores.

export const FUNNEL = [
  { event: 'session_start', label: 'Visitan el sitio' },
  { event: 'view_item', label: 'Ven un producto' },
  { event: 'add_to_cart', label: 'Agregan al carrito' },
  { event: 'begin_checkout', label: 'Inician la compra' },
  { event: 'purchase', label: 'Compran' }
];

export const RANGES = [
  { name: 'actual', startDate: '28daysAgo', endDate: 'yesterday' },
  { name: 'anterior', startDate: '56daysAgo', endDate: '29daysAgo' }
];

export const DEVICE_LABEL = { mobile: 'celular', desktop: 'computadora', tablet: 'tablet' };

/** Pedidos a la API de datos de GA4 (cuerpos de runReport). */
export const REQUESTS = {
  funnel: {
    dateRanges: RANGES, dimensions: [{ name: 'deviceCategory' }, { name: 'eventName' }], metrics: [{ name: 'totalUsers' }], limit: 200,
    dimensionFilter: { filter: { fieldName: 'eventName', inListFilter: { values: FUNNEL.map(f => f.event) } } }
  },
  devices: {
    dateRanges: RANGES, dimensions: [{ name: 'deviceCategory' }],
    metrics: [{ name: 'sessions' }, { name: 'totalUsers' }, { name: 'ecommercePurchases' }, { name: 'purchaseRevenue' }], limit: 20
  },
  channels: {
    dateRanges: [RANGES[0]], dimensions: [{ name: 'sessionDefaultChannelGroup' }],
    metrics: [{ name: 'sessions' }, { name: 'keyEvents' }, { name: 'ecommercePurchases' }], limit: 12,
    orderBys: [{ metric: { metricName: 'sessions' }, desc: true }]
  }
};

const num = v => (v === undefined || v === null || v === '' ? 0 : Number(v) || 0);

// Con dos períodos, GA4 agrega a cada fila una dimensión con el nombre del período
// ("actual", "anterior", o date_range_0/1 si no tiene nombre). Se busca y se separa.
const RANGE_VALUE = /^(actual|anterior|date_range_\d+)$/;
function rowsOf(report, dims) {
  const header = (report?.dimensionHeaders || []).map(h => h.name);
  const at = header.indexOf('dateRange');
  return (report?.rows || []).map(r => {
    const d = (r.dimensionValues || []).map(x => x.value);
    const i = at >= 0 ? at : d.length > dims ? d.findIndex(v => RANGE_VALUE.test(v)) : -1;
    const raw = i >= 0 ? d[i] : 'actual';
    const rest = i >= 0 ? d.filter((_, k) => k !== i) : d;
    const range = raw === 'date_range_1' ? 'anterior' : raw === 'date_range_0' ? 'actual' : raw;
    return { dims: rest.slice(0, dims), range, values: (r.metricValues || []).map(x => num(x.value)) };
  });
}

const share = (a, b) => (b ? a / b : null);

/** Arma el embudo por dispositivo (usuarios por paso) y las tasas entre pasos. */
export function summarizeFunnel(report) {
  const out = {};
  for (const r of rowsOf(report, 2)) {
    const [device, event] = r.dims;
    const dev = DEVICE_LABEL[device] || device;
    ((out[dev] ||= {})[r.range] ||= {})[event] = r.values[0];
  }
  const total = {};
  for (const ranges of Object.values(out)) {
    for (const [range, events] of Object.entries(ranges)) {
      for (const [e, v] of Object.entries(events)) ((total[range] ||= {})[e] = (total[range]?.[e] || 0) + v);
    }
  }
  if (Object.keys(total).length) out.total = total;
  const devices = {};
  for (const [dev, ranges] of Object.entries(out)) {
    const cur = ranges.actual || {};
    const prev = ranges.anterior || {};
    devices[dev] = {
      steps: FUNNEL.map(f => ({ ...f, users: cur[f.event] || 0, prev: prev[f.event] || 0 })),
      cartToPurchase: share(cur.purchase || 0, cur.add_to_cart || 0),
      cartToPurchasePrev: share(prev.purchase || 0, prev.add_to_cart || 0),
      visitToPurchase: share(cur.purchase || 0, cur.session_start || 0),
      visitToPurchasePrev: share(prev.purchase || 0, prev.session_start || 0)
    };
  }
  return devices;
}

export function summarizeDevices(report) {
  const out = {};
  for (const r of rowsOf(report, 1)) {
    const dev = DEVICE_LABEL[r.dims[0]] || r.dims[0];
    const [sessions, users, purchases, revenue] = r.values;
    (out[dev] ||= {})[r.range] = { sessions, users, purchases, revenue };
  }
  const totalSessions = Object.values(out).reduce((a, d) => a + (d.actual?.sessions || 0), 0);
  for (const d of Object.values(out)) d.shareOfSessions = share(d.actual?.sessions || 0, totalSessions);
  return out;
}

export function summarizeChannels(report) {
  const rows = rowsOf(report, 1).filter(r => r.range === 'actual' || !r.range);
  const total = rows.reduce((a, r) => a + r.values[0], 0);
  return rows.map(r => ({ channel: r.dims[0], sessions: r.values[0], keyEvents: r.values[1], purchases: r.values[2], share: share(r.values[0], total) }))
    .sort((a, b) => b.sessions - a.sessions);
}

export const pctText = v => (v === null || v === undefined ? '—' : `${(Math.round(v * 1000) / 10).toLocaleString('es-AR')} %`);

/** "1 de cada 4", "8 de cada 10": cómo lo dice el informe. */
export function ratioText(v) {
  if (v === null || v === undefined) return '';
  const tenths = Math.round(v * 10);
  if (tenths >= 1 && tenths <= 9) return `${tenths} de cada 10`;
  return `${Math.round(v * 100)} de cada 100`;
}
