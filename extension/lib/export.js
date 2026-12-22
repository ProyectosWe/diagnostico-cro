// Corrida exportada para importar en la web del diagnóstico (panel Diagnóstico CRO Proyectos).
// Es un JSON con formato propio y versión, sin tokens ni datos personales: solo lo medido.
import { deviceSummaries } from './devices.js';

export const FORMAT = 'weare-diagnostico-cro';
export const VERSION = 1;

export function buildCorrida(session, result, ins, shots = {}, manifestVersion = '') {
  const ga4 = session.suite?.ga4 && !session.suite.ga4.error ? { ...session.suite.ga4, properties: undefined } : session.suite?.ga4?.error ? { error: session.suite.ga4.error } : null;
  return {
    format: FORMAT, version: VERSION, app: manifestVersion, exportedAt: new Date().toISOString(),
    site: { origin: session.origin, platform: session.journey?.platform || '', profile: session.profile || 'ecommerce' },
    startedAt: new Date(session.startedAt).toISOString(),
    verdict: { alert: result.alert, title: ins.title.replace(/<\/?b>/g, ''), lead: ins.lead, counts: ins.counts },
    findings: ins.findings.map(f => ({ light: f.light, tag: f.tag, title: f.title, text: f.text, who: f.who || '', ...(f.kind ? { kind: f.kind } : {}) })),
    nextSteps: ins.steps,
    events: result.rows.map(r => ({ name: r.name, label: r.label, tier: r.tier, state: r.state, sent: r.sentCount || 0, inDataLayer: !!r.inDataLayer, inGtm: !!r.inGtm, notes: r.notes })),
    otherEvents: result.others,
    tags: { ga4: session.gaIds.filter(id => /^G-/.test(id)), gtm: session.gtmIds, clarity: session.clarityIds || [], ua: session.uaIds || [] },
    devices: deviceSummaries(session).map(d => ({ device: d.device, label: d.label, light: d.light, text: d.text, done: d.done, total: d.total, emulated: d.emulated,
      steps: d.rows.map(r => ({ id: r.id, label: r.label, status: r.status, note: r.note || '' })), jsErrors: d.jsErrors, consoleErrors: d.consoleErrors, failedRequests: d.failedRequests, visual: d.visual })),
    forms: (ins.forms || []).map(f => ({ title: f.title, url: f.url, name: f.name, steps: f.rows.map(r => ({ n: r.n, label: r.label, state: r.state })), issues: f.issues.map(i => i.text) })),
    ga4, gtm: session.suite?.gtm || null, clarity: session.clarity?.loadedAt ? session.clarity : null,
    // Lo que hizo el recorrido, para revisar después dónde y por qué se trabó.
    log: (session.log || []).slice(-150).map(l => ({ ts: new Date(l.ts).toISOString(), text: l.text })),
    shots
  };
}
