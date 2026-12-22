// Resumen del recorrido de cada dispositivo, para el panel, el informe y el resumen de texto.
import { PROFILES } from './baseline.js';
import { DEVICES } from './device.js';

// Pasos del camino de compra o de contratación que, si se cortan, frenan a un cliente real.
export const KEY_STEPS = {
  ecommerce: ['product', 'add_to_cart', 'cart', 'checkout'],
  leads: ['plans', 'cta', 'form']
};

const ORDER = ['celular', 'computadora'];

export function deviceSummaries(session) {
  const profile = session.profile || 'ecommerce';
  const steps = PROFILES[profile].steps.filter(s => s.auto);
  const runs = session.devices || {};
  return ORDER.filter(d => runs[d]).map(device => {
    const run = runs[device];
    const rows = steps.map(s => ({ id: s.id, label: s.label, ...(run.steps?.[s.id] || { status: 'none', note: '' }) }))
      .filter(r => r.status !== 'none' || r.id !== 'shipping' && r.id !== 'payment');
    const done = rows.filter(r => r.status === 'ok');
    const firstFail = rows.find(r => r.status === 'fail' && KEY_STEPS[profile].includes(r.id));
    const reached = [...rows].reverse().find(r => r.status === 'ok' && r.id !== 'remove');
    let light = 'ok', text;
    if (run.status === 'running') { light = 'idle'; text = 'Recorriendo…'; }
    else if (run.status === 'stopped') { light = 'idle'; text = 'Frenado por quien revisa.'; }
    else if (firstFail) { light = 'bad'; text = `Se cortó en "${firstFail.label}". ${firstFail.note}`; }
    else if (run.status === 'cut') { light = 'warn'; text = `Se cortó: ${run.reason}.`; }
    else { text = reached ? `Llegó hasta "${reached.label}" sin trabas.` : 'Sin pasos registrados.'; }
    const others = rows.filter(r => r.status === 'fail' && r !== firstFail);
    return {
      device, label: DEVICES[device].label, status: run.status, light, text, rows,
      done: done.length, total: rows.length, keyCut: firstFail || null, others,
      emulated: run.emulated !== false, canceled: !!run.canceled, reconnects: run.reconnects || 0,
      jsErrors: run.jsErrors || [], consoleErrors: run.consoleErrors || [], failedRequests: run.failedRequests || [],
      visual: Object.entries(run.visual || {}).flatMap(([step, v]) => (v.issues || []).map(i => ({ ...i, step })))
    };
  });
}

// Una línea por dispositivo para el resumen de texto.
export function deviceLines(session) {
  return deviceSummaries(session).map(d => {
    const extra = [
      d.jsErrors.length ? `${d.jsErrors.length} error(es) de JavaScript` : '',
      d.failedRequests.length ? `${d.failedRequests.length} pedido(s) que fallaron` : '',
      !d.emulated ? 'sin simulación del dispositivo' : ''
    ].filter(Boolean).join(' · ');
    return `Recorrido en ${d.label.toLowerCase()}: ${d.text}${extra ? ` (${extra})` : ''}`;
  });
}

// Hallazgo para el informe cuando el recorrido se corta en un paso clave.
// Puede ser el sitio o la herramienta: siempre se pide confirmarlo a mano.
export function deviceFindings(session) {
  const all = deviceSummaries(session);
  const cut = all.filter(d => d.keyCut);
  if (!cut.length) return [];
  const fine = all.filter(d => !d.keyCut && d.status === 'done');
  const names = cut.map(d => d.label.toLowerCase());
  const where = cut[0].keyCut.label.toLowerCase();
  const contrast = fine.length ? ` En ${fine.map(d => d.label.toLowerCase()).join(' y ')} el mismo paso funcionó.` : '';
  return [{
    light: fine.length ? 'bad' : 'warn', tag: 'A revisar',
    title: `En ${names.join(' y ')} el recorrido se cortó en "${where}"`,
    text: `${cut[0].keyCut.note}${contrast} Puede ser una traba real para quien compra o algo del sitio que la herramienta no supo resolver: hay que confirmarlo a mano antes de sacar conclusiones.`,
    who: 'Proyectos',
    step: `Repetir a mano en ${names.join(' y ')} el paso "${where}" y confirmar si es una traba del sitio.`
  }];
}
