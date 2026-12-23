// Informe de conversión con el formato del diagnóstico del Área de Proyectos (ej.: Sommier Center,
// 01/12/2026): portada, tres capas, hallazgos con "Cómo nos afecta" y fuente, prioridades y anexo.
// Solo usa datos medidos (recorrido, GA4, GTM, Clarity). Lo que no se midió no se escribe.
import { deviceSummaries } from './devices.js';
import { METRICS as CLARITY_METRICS, formatMetric } from './clarity.js';
import { pctText, ratioText } from './ga4funnel.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n = v => (v === null || v === undefined ? '—' : Number(v).toLocaleString('es-AR'));
const DAY = 86400000;
const fmtDate = d => d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

// Primera oración y resto de un texto de hallazgo.
function split(text = '') {
  // El detalle técnico va al anexo, no al hallazgo.
  const clean = text.replace(/\s*Detalle:.*$/s, '').trim();
  const parts = clean.match(/[^.!?]+[.!?]+(\s|$)/g)?.map(x => x.trim()) || [clean];
  let first = parts.shift() || '';
  if (first.length < 40 && parts.length) first += ' ' + parts.shift();
  return [first, parts.join(' ')];
}

const PRIORITY = { 'Prioridad alta': 'Alta', 'A revisar': 'Media', Mejora: 'Media', Limpieza: 'Baja' };
const CHAPTERS = {
  ecommerce: [
    ['Base técnica', 'Medición, velocidad, errores y fricción técnica.'],
    ['Navegación', 'Buscador, menú, ofertas, ficha, carrito y checkout.'],
    ['Demanda', 'Canales, campañas y de dónde llegan las compras.']
  ],
  leads: [
    ['Base técnica', 'Medición, velocidad, errores y fricción técnica.'],
    ['Navegación', 'Planes, llamados a la acción, formularios y el camino al contacto.'],
    ['Demanda', 'Canales, campañas y de dónde llegan los contactos.']
  ]
};

function hall({ title, text, impact, source, figure = '', extra = '', hypothesis = false }) {
  return `<div class="hall"><h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}${extra}${figure}
${hypothesis ? '<p class="meta">Es una hipótesis: falta confirmarla.</p>' : ''}
${impact ? `<div class="afecta"><b>CÓMO NOS AFECTA</b>${esc(impact)}</div>` : ''}
${source ? `<p class="src">Fuente: ${esc(source)}</p>` : ''}</div>`;
}

function chapter(i, [name, desc], title, rest) {
  return `<div class="capdiv"><div class="num">${String(i).padStart(2, '0')}</div><div><div class="hud">CAPÍTULO ${String(i).padStart(2, '0')} · ${esc(name.toUpperCase())}</div><h2>${title}</h2><p class="meta" style="margin:0">${esc(desc)}</p></div></div>${rest}`;
}

/** Período de GA4 en fechas (los últimos 28 días completos y los 28 anteriores). */
function ga4Period(loadedAt) {
  const end = new Date(loadedAt - DAY);
  const start = new Date(end - 27 * DAY);
  const pEnd = new Date(start - DAY);
  const pStart = new Date(pEnd - 27 * DAY);
  return { start, end, pStart, pEnd, text: `del ${fmtDate(start)} al ${fmtDate(end)}`, prev: `del ${fmtDate(pStart)} al ${fmtDate(pEnd)}` };
}

// Lo que dicen GA4 y el embudo, en frases listas para el informe. Solo si hay datos suficientes.
function ga4Story(ga4, loadedAt) {
  const f = ga4?.funnel, d = ga4?.devices;
  if (!f?.total) return null;
  const period = ga4Period(loadedAt);
  const cel = f.celular, comp = f.computadora;
  const share = d?.celular?.shareOfSessions ?? null;
  const story = { period, share, cel, comp, total: f.total };
  if (cel?.visitToPurchase && comp?.visitToPurchase) story.times = comp.visitToPurchase / cel.visitToPurchase;
  // Paso donde el celular pierde más contra la computadora.
  if (cel && comp) {
    let worst = null;
    for (let i = 1; i < cel.steps.length; i++) {
      const a = cel.steps[i - 1].users ? cel.steps[i].users / cel.steps[i - 1].users : null;
      const b = comp.steps[i - 1].users ? comp.steps[i].users / comp.steps[i - 1].users : null;
      if (a === null || !b) continue;
      const gap = a / b;
      if (!worst || gap < worst.gap) worst = { gap, from: cel.steps[i - 1], to: cel.steps[i], cel: a, comp: b };
    }
    story.worst = worst;
  }
  return story;
}

const STEP_PHRASE = { view_item: 'ver un producto', add_to_cart: 'agregar al carrito', begin_checkout: 'iniciar la compra', purchase: 'comprar', session_start: 'entrar al sitio' };
const timesText = t => (t >= 1.95 ? `${Math.round(t).toLocaleString('es-AR')} veces más` : `${(Math.round(t * 10) / 10).toLocaleString('es-AR')} veces más`);

function funnelBars(dev, label) {
  const top = dev.steps[0].users || 1;
  return `<h3>${esc(label)}</h3><div class="fun">${dev.steps.map(s => `<div class="r"><span>${esc(s.label)}</span><span class="b"><i style="width:${Math.max(1, Math.round((s.users / top) * 100))}%"></i></span><span class="n">${n(s.users)}</span></div>`).join('')}</div>`;
}

export function conversionReport({ session, result, ins, shots = {}, annex = '' }) {
  const site = session.origin.replace(/^https?:\/\/(www\.)?/, '');
  const profile = session.profile || 'ecommerce';
  const date = new Date(session.startedAt || Date.now());
  const ga4 = session.suite?.loadedAt && !session.suite.ga4?.error ? session.suite.ga4 : null;
  const story = profile === 'ecommerce' ? ga4Story(ga4, session.suite?.loadedAt || Date.now()) : null;
  const clarity = session.clarity?.loadedAt ? session.clarity : null;
  const devices = deviceSummaries(session);
  const sources = ['la navegación del sitio en celular y computadora', ga4 ? 'Google Analytics 4' : '', Object.keys(session.suite?.gtm || {}).length ? 'Google Tag Manager' : '', clarity ? 'Microsoft Clarity' : ''].filter(Boolean);
  const sourcesText = sources.length > 1 ? `${sources.slice(0, -1).join(', ')} y ${sources.slice(-1)}` : sources[0];

  // --- Portada ---
  let lead;
  if (story) {
    const parts = [`Analizamos cómo navegan y compran los visitantes de ${site} con ${sourcesText}.`];
    if (story.share !== null) parts.push(`El celular trae ${ratioText(story.share)} visitas${story.times && story.times >= 1.3 ? `, pero en computadora se compra ${timesText(story.times)}` : ''}.`);
    if (story.worst && story.worst.gap < 0.85) parts.push(`La diferencia más grande aparece al pasar de ${STEP_PHRASE[story.worst.from.event]} a ${STEP_PHRASE[story.worst.to.event]}.`);
    lead = parts.join(' ');
  } else lead = `${ins.title.replace(/<\/?b>/g, '')}. ${ins.lead}`;
  const meta = story ? `${esc(site)} · GA4 ${story.period.text}, hora Argentina. Contra ${story.period.prev}. Recorrido del ${fmtDate(date)}.` : `${esc(site)} · Recorrido del ${fmtDate(date)}.`;

  // --- Punto de partida: embudo por dispositivo ---
  let partida = '';
  if (story) {
    const tot = story.total;
    partida = `<div class="lbl">PUNTO DE PARTIDA</div><div class="partida"><div class="big">${esc(pctText(tot.visitToPurchase))}</div><div><h2>De cada 100 personas que entran, ${tot.visitToPurchase !== null ? `compran ${(Math.round(tot.visitToPurchase * 1000) / 10).toLocaleString('es-AR')}` : 'no sabemos cuántas compran'}.</h2>
<p class="meta">Antes era ${esc(pctText(tot.visitToPurchasePrev))}. Usuarios que entran y usuarios que compran en GA4, ${esc(story.period.text)}.</p></div></div>
${story.cel ? funnelBars(story.cel, 'Celular') : ''}${story.comp ? funnelBars(story.comp, 'Computadora') : ''}
<p class="src">Fuente: Embudo de GA4 por dispositivo, usuarios, ${esc(story.period.text)}.</p>`;
  }

  // --- Capítulo 01: base técnica (medición, errores, Clarity técnico) ---
  const measurement = ins.findings.filter(f => f.tag !== 'Funciona' && !/recorrido se cortó|^En (celular|computadora)/.test(f.title));
  const techHalls = measurement.map(f => {
    const [first, rest] = split(f.text);
    return hall({ title: f.title, text: first, impact: rest || (f.who ? `Lo resuelve: ${f.who}.` : ''), source: /GA4 registró|En Tag Manager|evento clave en GA4|últimos 28 días/.test(f.text) ? 'Recorrido del sitio, API de GA4 y Tag Manager.' : `Recorrido del sitio con registro de lo que llega a GA4, ${fmtDate(date)}.` });
  });
  for (const d of devices) {
    if (d.jsErrors.length >= 3 || d.failedRequests.length >= 3) {
      techHalls.push(hall({ title: `En ${d.label.toLowerCase()} aparecen errores mientras se navega`, text: `Durante el recorrido hubo ${d.jsErrors.length} error(es) de JavaScript y ${d.failedRequests.length} pedido(s) del sitio que fallaron.`, impact: 'Un error en la página puede frenar botones, buscadores o el carrito sin que nadie lo note.', source: `Recorrido en ${d.label.toLowerCase()}, ${fmtDate(date)}. Detalle en el anexo técnico.` }));
    }
  }
  const js = clarity && ['celular', 'computadora'].map(k => [k, clarity.devices[k]?.metrics?.ScriptErrorCount]).filter(([, m]) => m);
  if (js?.length) techHalls.push(hall({ title: 'Clarity registra errores de JavaScript en las sesiones reales', text: js.map(([k, m]) => `${cap(k)}: ${formatMetric('ScriptErrorCount', m)} de las sesiones`).join(' · ') + '.', impact: 'Si el error cae en la ficha o el checkout, corta compras.', source: `Clarity, últimas ${clarity.days * 24} h.` }));
  const ch = CHAPTERS[profile];
  const cap1 = techHalls.length ? chapter(1, ch[0], 'Lo que tiene que funcionar<br><span class="or">antes de mirar lo demás.</span>', techHalls.join('')) : '';

  // --- Capítulo 02: navegación (embudo, recorrido por dispositivo, fricción en Clarity) ---
  const navHalls = [];
  if (story?.cel?.cartToPurchase !== null && story?.comp?.cartToPurchase) {
    const weak = story.cel.cartToPurchase < story.comp.cartToPurchase * 0.7;
    navHalls.push(hall({
      title: weak ? 'El cierre de la compra en el celular es el punto más débil' : 'Después del carrito, celular y computadora cierran parecido',
      text: `De quienes agregan un producto al carrito, compra el ${pctText(story.cel.cartToPurchase)} en el celular y el ${pctText(story.comp.cartToPurchase)} en computadora.`,
      impact: story.share !== null ? `El celular trae ${ratioText(story.share)} visitas.` : '',
      source: `Embudo de GA4 por dispositivo, usuarios, ${story.period.text}.`
    }));
  }
  for (const d of devices) {
    const imgs = d.rows.filter(r => shots[d.device]?.[r.id] && ['home', 'product', 'add_to_cart', 'cart', 'checkout', 'plans', 'cta', 'form'].includes(r.id));
    const cut = d.light === 'bad' || d.light === 'warn';
    navHalls.push(hall({
      title: cut ? `En ${d.label.toLowerCase()} el recorrido se traba` : `En ${d.label.toLowerCase()} se ${profile === 'leads' ? 'llega al formulario' : 'llega al checkout'} sin trabas`,
      text: d.text,
      extra: `<div class="pasos">${d.rows.map(r => `<div class="paso"><span class="k">${r.status === 'ok' ? '✓' : r.status === 'fail' ? '✕' : '·'}</span><b>${esc(r.label)}</b><span>${r.status === 'ok' ? 'Funciona' : r.status === 'fail' ? 'Con traba' : r.status === 'skip' ? 'No aplica' : 'Sin probar'}</span></div>`).join('')}</div>`,
      figure: imgs.length ? `<div class="shots">${imgs.map(r => `<figure><img src="${shots[d.device][r.id]}" alt="${esc(d.label)} · ${esc(r.label)}"><figcaption>${esc(d.label)} · ${esc(r.label)}</figcaption></figure>`).join('')}</div>` : '',
      impact: cut ? 'Antes de tomarlo como un problema del sitio se confirma a mano: el recorrido automático puede trabarse donde una persona no.' : '',
      source: `Recorrido automático en ${d.label.toLowerCase()}, ${fmtDate(date)}.`
    }));
  }
  if (clarity) {
    const cols = ['celular', 'computadora'].filter(k => clarity.devices[k]);
    const keys = ['RageClickCount', 'DeadClickCount', 'QuickbackClick', 'ExcessiveScroll'].filter(k => cols.some(c => clarity.devices[c].metrics[k]));
    if (cols.length && keys.length) {
      navHalls.push(hall({
        title: 'Dónde se frustran las personas',
        text: `Porcentaje de sesiones con cada comportamiento, por dispositivo, en las últimas ${clarity.days * 24} horas.`,
        extra: `<div class="stats">${keys.map(k => `<div class="stat"><div class="v">${cols.map(c => esc(formatMetric(k, clarity.devices[c].metrics[k]))).join(' · ')}</div><div class="l">${esc(CLARITY_METRICS[k].label)}</div><p>${esc(cols.map(cap).join(' · '))}. ${esc(CLARITY_METRICS[k].hint || '')}</p></div>`).join('')}</div>`,
        impact: 'Los mapas de calor de Clarity muestran en qué parte de cada página pasa: se suman con capturas.',
        source: `Clarity, API de exportación, últimas ${clarity.days * 24} h. ${cols.map(c => `${cap(c)}: ${n(clarity.devices[c].sessions)} sesiones`).join(' · ')}.`
      }));
    }
  }
  if (ins.forms?.length) navHalls.push(`<div class="hall">${annex.forms || ''}</div>`);
  const cap2 = navHalls.length ? chapter(2, ch[1], `Cómo encuentra, compara<br><span class="or">y decide el cliente.</span>`, navHalls.join('')) : '';

  // --- Capítulo 03: demanda (canales de GA4) ---
  let cap3 = '';
  const channels = (ga4?.channels || []).filter(c => c.sessions > 0).slice(0, 8);
  if (channels.length) {
    const top = channels[0];
    cap3 = chapter(3, ch[2], `De dónde viene la gente<br><span class="or">y cuál trae ventas.</span>`, hall({
      title: `${top.channel} trae ${pctText(top.share)} de las visitas`,
      extra: `<div class="tablewrap"><table><thead><tr><th>Canal</th><th class="num">Sesiones</th><th class="num">% del total</th><th class="num">Eventos clave</th>${profile === 'ecommerce' ? '<th class="num">Compras</th>' : ''}</tr></thead><tbody>${channels.map(c => `<tr><td>${esc(c.channel)}</td><td class="num">${n(c.sessions)}</td><td class="num">${esc(pctText(c.share))}</td><td class="num">${n(c.keyEvents)}</td>${profile === 'ecommerce' ? `<td class="num">${n(c.purchases)}</td>` : ''}</tr>`).join('')}</tbody></table></div>`,
      source: `GA4, sesiones por canal, ${story ? story.period.text : 'últimos 28 días'}.`
    }));
  }

  // --- Prioridades ---
  const rows = [];
  if (story?.cel?.cartToPurchase !== null && story?.comp?.cartToPurchase && story.cel.cartToPurchase < story.comp.cartToPurchase * 0.7) {
    rows.push(['Alta', 'Revisar y simplificar el checkout en el celular', `Es donde más compras se pierden: ${Math.round(story.cel.cartToPurchase * 100)} de cada 100 compran en el celular contra ${Math.round(story.comp.cartToPurchase * 100)} en computadora.`]);
  }
  for (const f of ins.findings.filter(x => x.tag !== 'Funciona')) rows.push([PRIORITY[f.tag] || 'Media', f.title, split(f.text)[0]]);
  const order = { Alta: 0, Media: 1, Baja: 2 };
  const prio = rows.sort((a, b) => order[a[0]] - order[b[0]]).slice(0, 10);

  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(site)} · Diagnóstico de conversión</title>
<link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@700&family=Montserrat:wght@400;600;700&display=swap" rel="stylesheet"><style>${CSS}</style></head><body><div class="wrap">
<div class="hud">[ WE ARE // ÁREA DE PROYECTOS ]</div><div class="kick">Diagnóstico de experiencia y conversión</div>
<h1>Diagnóstico de conversión · ${esc(site)}</h1>
<p>${esc(lead)}</p><p class="meta">${meta}</p>
<div class="lbl">CÓMO LO VAMOS A CONTAR</div><h2>Tres capas, de abajo hacia arriba.<br><span class="or">Si la de abajo falla, las de arriba no rinden.</span></h2>
<div class="pasos">${ch.map(([t, d], i) => `<div class="paso"><span class="k">0${i + 1}</span><b>${esc(t)}</b><span>${esc(d)}</span></div>`).join('')}</div>
${partida}${cap1}${cap2}${cap3}
${prio.length ? `<div class="lbl">PUNTOS PARA REVISAR CON PRIORIDAD</div><h2>Por dónde conviene empezar.</h2><div class="tablewrap"><table><thead><tr><th>Prioridad</th><th>Qué revisar</th><th>Por qué</th></tr></thead><tbody>${prio.map(([p, q, w]) => `<tr><td><span class="pr ${p}">${p}</span></td><td>${esc(q)}</td><td>${esc(w)}</td></tr>`).join('')}</tbody></table></div>` : ''}
<div class="note">${story ? '' : 'Sin acceso a GA4 este informe no incluye el embudo de compra ni los canales: se suman conectando la cuenta de Google en la app. '}${clarity ? 'Clarity solo entrega las últimas 72 horas por su API: sirve para ver fricción, no tendencias. ' : ''}Los mapas de calor de Clarity se suman con capturas. No se hace ningún cambio en el sitio sin OK de la marca.</div>
<p class="meta" style="margin-top:24px">Diagnóstico preparado por We Are con ${esc(sourcesText)}. Cada herramienta mide distinto: los números sirven para ver tendencias y dónde se pierde la gente.</p>
<div class="lbl">ANEXO TÉCNICO</div><div class="annex">${annex.body || ''}</div>
<footer>We Are · Área de Proyectos</footer></div></body></html>`;
}

// Estilos del informe de referencia, más lo que necesita el anexo técnico.
const CSS = `:root{color-scheme:dark}html{background:#1B2B3C}body{margin:0;color:#fff;font:15px/1.6 Montserrat,system-ui,sans-serif;background:radial-gradient(90% 60% at 80% 0%,#4A6482 0%,#2B4158 45%,#1B2B3C 100%) fixed,#1B2B3C}.wrap{max-width:900px;margin:0 auto;padding:40px max(16px,4vw) 64px}.hud{font:700 12px Orbitron,sans-serif;color:#F04E23;letter-spacing:.08em}.kick{font:600 12px Montserrat,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#C3CEDB;margin-top:22px}h1{font:700 clamp(28px,5vw,44px)/1.12 Montserrat,sans-serif;margin:10px 0 14px}.or{color:#F04E23}h2{font:700 clamp(20px,3vw,26px)/1.25 Montserrat,sans-serif;margin:0 0 12px}.lbl{font:700 12px Orbitron,sans-serif;color:#F04E23;letter-spacing:.08em;margin:44px 0 8px;padding-top:22px;border-top:1px solid rgba(255,255,255,.16)}h3{font-size:16px;margin:18px 0 6px}p,li{color:#eef2f7}.meta{color:#C3CEDB;font-size:14px}.src{color:#9FB3CC;font-size:12px;margin-top:10px}.big{font:700 clamp(56px,11vw,104px)/.9 Montserrat,sans-serif;color:#F04E23}.partida{display:grid;grid-template-columns:auto 1fr;gap:24px;align-items:center}.fun{margin:16px 0}.fun .r{display:grid;grid-template-columns:minmax(0,10em) 1fr auto;gap:10px;align-items:center;margin:6px 0;font-size:13px}.fun .b{height:12px;background:rgba(255,255,255,.18);border-radius:2px}.fun .b i{display:block;height:100%;background:#F04E23;border-radius:2px}.fun .n{text-align:right;white-space:nowrap;font-weight:600}.afecta{background:rgba(240,78,35,.10);border:1px solid rgba(240,78,35,.45);border-radius:6px;padding:12px 16px;margin:14px 0 4px}.afecta b{display:block;font:700 11px Orbitron,sans-serif;color:#F04E23;letter-spacing:.08em;margin-bottom:4px}.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin:14px 0}.stat{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.16);border-radius:6px;padding:14px}.stat .v{font:700 26px Montserrat,sans-serif;color:#F04E23;line-height:1.1}.stat .l{font-weight:600;margin:4px 0}.stat p{font-size:14px;color:#C3CEDB;margin:0}.capdiv{display:flex;align-items:center;gap:18px;margin:56px 0 8px;padding:22px;border-radius:8px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.16)}.capdiv .num{font:700 72px/1 Orbitron,sans-serif;color:#F04E23}.capdiv h2{margin:4px 0}.hall{margin:34px 0 0}.tablewrap{overflow-x:auto;border:1px solid rgba(255,255,255,.16);border-radius:4px;margin:10px 0}table{border-collapse:collapse;width:100%;font-size:14px}th,td{padding:8px 10px;border-bottom:1px solid rgba(255,255,255,.12);text-align:left;vertical-align:top}th{font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:#C3CEDB}th.num{text-align:right}td.num{text-align:right;font-weight:600;white-space:nowrap}.pr{display:inline-block;font:600 11px Montserrat,sans-serif;padding:3px 6px;border-radius:2px;border:1px solid}.pr.Alta{color:#FF8A80}.pr.Media{color:#FFD27A}.pr.Baja{color:#9BE0B5}figure{margin:14px 0}figure img{max-width:100%;max-height:560px;border:1px solid rgba(255,255,255,.16);border-radius:4px;display:block}figcaption{color:#C3CEDB;font-size:13px;margin-top:6px}ul{padding-left:20px}li{margin:4px 0}li::marker{color:#F04E23}.pasos{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:14px 0}.paso{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.16);border-radius:6px;padding:12px}.paso .k{font:700 12px Orbitron,sans-serif;color:#F04E23}.paso b{display:block;margin:4px 0}.paso span{font-size:13px;color:#C3CEDB}.note{background:rgba(255,255,255,.06);border-radius:10px;padding:14px 16px;font-size:14px;color:#C3CEDB;margin-top:24px}footer{margin-top:40px;font-size:13px;color:#C3CEDB;border-top:1px solid rgba(255,255,255,.16);padding-top:16px;text-align:center}
.shots{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin:14px 0}.shots figure{margin:0}.shots img{width:100%;max-height:none}
.annex{font-size:13px}.annex h3{font-size:14px;margin-top:22px}.annex table{font-size:12.5px}.annex code{font-size:12px}.annex pre{white-space:pre-wrap;word-break:break-word;background:rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.12);border-radius:4px;padding:10px;font-size:12px}
.light{display:inline-block;font:600 11px Montserrat,sans-serif;padding:2px 6px;border-radius:2px;border:1px solid}.l-ok{color:#9BE0B5}.l-warn{color:#FFD27A}.l-bad{color:#FF8A80}.l-idle{color:#C3CEDB}
ul.plain{list-style:none;padding-left:0}.card{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.16);border-radius:6px;padding:14px;margin:10px 0}.fsteps{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin:10px 0}.fstep{background:rgba(0,0,0,.15);border-radius:4px;padding:8px}.fstep b,.fstep small{display:block}.fstep small{color:#C3CEDB}.url{color:#C3CEDB;font-size:12px;word-break:break-all}
@media(max-width:600px){.partida{grid-template-columns:1fr}.capdiv .num{font-size:48px}}@media print{.hall,.capdiv,tr,figure{break-inside:avoid}}`;
