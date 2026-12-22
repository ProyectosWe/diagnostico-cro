// Informe de conversión del Área de Proyectos: portada, tres capas, hallazgos con "Cómo nos afecta"
// y fuente, revisión visual, prioridades y anexo. Mismo diseño que el informe de medición (style.js).
// Solo usa datos medidos (recorrido, GA4, GTM, Clarity). Lo que no se midió no se escribe.
import { deviceSummaries } from './devices.js';
import { METRICS as CLARITY_METRICS, formatMetric } from './clarity.js';
import { pctText, ratioText } from './ga4funnel.js';
import { REPORT_CSS, FONTS } from './style.js';
import { KINDS } from './visual.js';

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

const LIGHT_CLASS = { bad: 'l-bad', warn: 'l-warn', ok: 'l-ok', idle: 'l-idle' };

// Una tarjeta de hallazgo. Va dentro de <div class="hall">. wide = ocupa todo el ancho (tablas, capturas).
function hall({ title, text, impact, source, figure = '', extra = '', hypothesis = false, light = 'warn', tag = '', n = 0, who = '', core = false, wide = false }) {
  const head = tag ? `<span class="light ${LIGHT_CLASS[light] || 'l-warn'}">${String(n).padStart(2, '0')} · ${esc(tag)}</span>` : '';
  return `<div class="card${core ? ' core' : ''}${wide || extra || figure ? ' wide' : ''}">${head}<h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${extra}${figure}
${hypothesis ? '<p class="meta">Es una hipótesis: falta confirmarla.</p>' : ''}
${impact ? `<div class="afecta"><b>CÓMO NOS AFECTA</b><span>${esc(impact)}</span></div>` : ''}
${source ? `<div class="src">// FUENTE: ${esc(source)}</div>` : ''}${who ? `<div class="who">// ${esc(who.toUpperCase())}</div>` : ''}</div>`;
}

function chapter(i, [name, desc], title, rest) {
  return `<section class="band"><div class="wrap"><div class="chap"><div class="pn">${String(i).padStart(2, '0')}</div><div><div class="hud">[ CAPÍTULO ${String(i).padStart(2, '0')} · ${esc(name.toUpperCase())} ]</div><h2>${title}</h2><p>${esc(desc)}</p></div></div><div class="hall">${rest}</div></div></section>`;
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
  return `<h3>${esc(label)}</h3><div class="fun">${dev.steps.map(st => `<div class="r"><span>${esc(st.label)}</span><span class="b"><i style="width:${Math.max(1, Math.round((st.users / top) * 100))}%"></i></span><span class="n">${n(st.users)}</span></div>`).join('')}</div>`;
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
  const visualFinds = ins.findings.filter(f => f.kind);
  const visualRan = devices.some(d => Object.keys(session.devices?.[d.device]?.visual || {}).length);
  let num = 0; // numeración corrida de los hallazgos

  // --- Portada ---
  let lead;
  const paso = profile === 'leads' ? 'al contacto' : 'a la compra';
  if (story) {
    const parts = [`Analizamos cómo navegan y compran los visitantes de ${site} con ${sourcesText}.`];
    if (story.share !== null) parts.push(`El celular trae ${ratioText(story.share)} visitas${story.times && story.times >= 1.3 ? `, pero en computadora se compra ${timesText(story.times)}` : ''}.`);
    if (story.worst && story.worst.gap < 0.85) parts.push(`La diferencia más grande aparece al pasar de ${STEP_PHRASE[story.worst.from.event]} a ${STEP_PHRASE[story.worst.to.event]}.`);
    lead = parts.join(' ');
  } else {
    // Sin GA4 no hay embudo: se cuenta lo que sí se vio, no lo que falta.
    lead = `Recorrimos ${site} como lo haría un cliente${devices.length ? ` en ${devices.map(d => d.label.toLowerCase()).join(' y ')}` : ''}: revisamos qué se ve roto, dónde se traba el camino ${paso} y qué mide el sitio.`;
  }
  const meta = story ? `${site} · GA4 ${story.period.text}, hora Argentina. Contra ${story.period.prev}. Recorrido del ${fmtDate(date)}.` : `${site} · Recorrido del ${fmtDate(date)}.`;

  // --- PARTE 1: lo que se ve roto (para Diseño y Desarrollo) ---
  let bn = 0;
  const brokenCards = [];
  const brokenRows = [];
  const dev = d => d.label.toLowerCase();
  const where = (d, step, url) => `${cap(d)}${step ? ` · ${step}` : ''}${url ? ` · ${url}` : ''}`;
  const shownShots = new Map();
  const whereBox = txt => `<div class="donde"><b>DÓNDE</b><span>${esc(txt)}</span></div>`;
  if (visualRan) {
    for (const f of visualFinds) {
      const ev = f.evidence || {};
      const key = `${ev.device}/${ev.step}`;
      const img = ev.device && shots[ev.device]?.[ev.step] && !shownShots.has(key) ? shots[ev.device][ev.step] : '';
      const sameShot = ev.device && shots[ev.device]?.[ev.step] && shownShots.has(key) ? shownShots.get(key) : 0;
      if (img) shownShots.set(key, bn + 1);
      const first = f.detail || split(f.text)[0];
      brokenCards.push(hall({
        title: f.title, text: first, impact: f.impact || '', light: f.light, tag: f.tag, n: ++bn, who: f.who, core: f.light === 'bad',
        extra: whereBox(where(ev.device, ev.stepLabel, ev.url)) + (sameShot ? `<p class="meta">La captura es la misma del punto ${String(sameShot).padStart(2, '0')}.</p>` : ''),
        figure: img ? `<div class="vis"><div class="shots"><figure><img src="${img}" alt="${esc(f.title)}" loading="lazy"><figcaption>${esc(cap(ev.device))} · ${esc(ev.stepLabel || ev.step)}</figcaption></figure></div></div>` : '',
        source: `Revisión visual del recorrido, ${fmtDate(date)}.`
      }));
      brokenRows.push([f.light === 'bad' ? 'Alta' : 'Media', f.title, first]);
    }
  }
  // Consola: errores de JavaScript y mensajes de error del navegador.
  const listOf = items => `<ul class="plain">${items.slice(0, 6).map(t => `<li><code>${esc(t)}</code></li>`).join('')}${items.length > 6 ? `<li class="meta">y ${items.length - 6} más en el anexo técnico.</li>` : ''}</ul>`;
  const consoleDevs = devices.filter(d => d.jsErrors.length || d.consoleErrors.length);
  if (consoleDevs.length) {
    const total = consoleDevs.reduce((a, d) => a + d.jsErrors.length + d.consoleErrors.length, 0);
    brokenCards.push(hall({
      title: 'La consola del navegador muestra errores', light: total >= 5 ? 'bad' : 'warn', tag: total >= 5 ? 'Prioridad alta' : 'A revisar', n: ++bn, who: 'Desarrollo',
      text: `Mientras se recorría el sitio aparecieron ${total} error${total === 1 ? '' : 'es'} en ${consoleDevs.map(dev).join(' y ')}.`,
      extra: whereBox(`Consola del navegador (F12 → Console) en ${consoleDevs.map(dev).join(' y ')}`) + consoleDevs.map(d => `<h3>${esc(d.label)}</h3>${listOf([...d.jsErrors, ...d.consoleErrors])}`).join(''),
      impact: 'Un error de JavaScript puede dejar un botón, el buscador o el carrito sin funcionar sin que nadie lo note.',
      source: `Consola del navegador durante el recorrido, ${fmtDate(date)}. Se ignoran los errores de herramientas de terceros.`
    }));
    brokenRows.push([total >= 5 ? 'Alta' : 'Media', 'Errores en la consola del navegador', `${total} error(es) mientras se navegaba.`]);
  }
  const failedDevs = devices.filter(d => d.failedRequests.length);
  if (failedDevs.length) {
    const total = failedDevs.reduce((a, d) => a + d.failedRequests.length, 0);
    brokenCards.push(hall({
      title: 'Hay archivos o pedidos del sitio que fallan', light: total >= 5 ? 'bad' : 'warn', tag: total >= 5 ? 'Prioridad alta' : 'A revisar', n: ++bn, who: 'Desarrollo',
      text: `${total} pedido${total === 1 ? '' : 's'} del propio sitio ${total === 1 ? 'devolvió' : 'devolvieron'} error (imágenes, scripts, estilos o llamadas que no cargaron).`,
      extra: whereBox(`Pestaña Network del navegador, en ${failedDevs.map(dev).join(' y ')}`) + failedDevs.map(d => `<h3>${esc(d.label)}</h3>${listOf(d.failedRequests)}`).join(''),
      impact: 'Un archivo que no carga puede dejar una imagen vacía, un botón sin estilo o una función sin andar.',
      source: `Pedidos de red durante el recorrido, ${fmtDate(date)}.`
    }));
    brokenRows.push([total >= 5 ? 'Alta' : 'Media', 'Archivos o pedidos del sitio que fallan', `${total} pedido(s) con error.`]);
  }
  const jsClar = clarity && ['celular', 'computadora'].map(k => [k, clarity.devices[k]?.metrics?.ScriptErrorCount]).filter(([, m]) => m);
  if (jsClar?.length) {
    brokenCards.push(hall({ title: 'Clarity registra errores de JavaScript en las sesiones reales', text: jsClar.map(([k, m]) => `${cap(k)}: ${formatMetric('ScriptErrorCount', m)} de las sesiones`).join(' · ') + '.', impact: 'Si el error cae en la ficha o el checkout, corta compras.', light: 'warn', tag: 'A revisar', n: ++bn, who: 'Desarrollo', source: `Clarity, últimas ${clarity.days * 24} h.` }));
    brokenRows.push(['Media', 'Errores de JavaScript en sesiones reales', 'Clarity los registra.']);
  }
  const checkedPages = devices.reduce((a, d) => a + Object.keys(session.devices[d.device].visual || {}).length, 0);
  const reviewed = devices.length > 0;
  if (!brokenCards.length && reviewed) {
    brokenCards.push(hall({
      title: 'No encontramos nada roto en lo que se recorrió', light: 'ok', tag: 'Funciona', n: ++bn, wide: true,
      text: `Recorrimos el sitio en ${devices.map(dev).join(' y ')}${visualRan ? ` y revisamos ${checkedPages} pantalla${checkedPages === 1 ? '' : 's'}` : ''}. Miramos el banner, las imágenes, que la página no se desborde, que ningún cartel tape el contenido, los errores de la consola y los archivos que no cargan.`,
      impact: 'Esto no garantiza que todo el sitio esté bien: revisa el camino principal, no cada página.',
      source: `Recorrido y revisión automática, ${fmtDate(date)}.`
    }));
  }
  const brokenCount = brokenCards.length && !(brokenCards.length === 1 && /Funciona/.test(brokenCards[0])) ? brokenRows.length : 0;
  const part1 = reviewed ? `<section class="band part"><div class="wrap"><div class="hud">[ PARTE 01 · LO QUE SE VE ROTO ]</div><h2>${brokenCount ? `Encontramos ${brokenCount} ${brokenCount === 1 ? 'cosa' : 'cosas'} que ${brokenCount === 1 ? 'se ve' : 'se ven'} mal o ${brokenCount === 1 ? 'falla' : 'fallan'}` : 'Lo que se ve a simple vista funciona'}</h2>
<p class="lead2">Para Diseño y Desarrollo. Cada punto dice qué pasa, dónde verlo y, cuando se pudo, trae la captura de cómo se ve. Antes de arreglar algo, conviene confirmarlo a mano: la revisión es automática.</p><div class="hall">${brokenCards.join('')}</div></div></section>` : '';

  // --- Capítulo 01: base técnica (medición, errores, Clarity técnico) ---
  const measurement = ins.findings.filter(f => f.tag !== 'Funciona' && !f.kind && !/recorrido se cortó|^En (celular|computadora)/.test(f.title));
  const techHalls = measurement.map(f => {
    const [first, rest] = split(f.text);
    return hall({ title: f.title, text: first, impact: rest || '', light: f.light, tag: f.tag, n: ++num, who: f.who, core: num === 1 && f.light === 'bad',
      source: /GA4 registró|En Tag Manager|evento clave en GA4|últimos 28 días/.test(f.text) ? 'Recorrido del sitio, API de GA4 y Tag Manager.' : `Recorrido del sitio con registro de lo que llega a GA4, ${fmtDate(date)}.` });
  });
  const ch = CHAPTERS[profile];
  const cap1 = techHalls.length ? chapter(1, ch[0], 'Lo que tiene que funcionar<br><span class="or">antes de mirar lo demás.</span>', techHalls.join('')) : '';

  // --- Capítulo 02: navegación (embudo, recorrido por dispositivo, revisión visual, fricción en Clarity) ---
  const navHalls = [];
  if (story?.cel?.cartToPurchase !== null && story?.comp?.cartToPurchase) {
    const weak = story.cel.cartToPurchase < story.comp.cartToPurchase * 0.7;
    navHalls.push(hall({
      title: weak ? 'El cierre de la compra en el celular es el punto más débil' : 'Después del carrito, celular y computadora cierran parecido',
      text: `De quienes agregan un producto al carrito, compra el ${pctText(story.cel.cartToPurchase)} en el celular y el ${pctText(story.comp.cartToPurchase)} en computadora.`,
      impact: story.share !== null ? `El celular trae ${ratioText(story.share)} visitas.` : '',
      light: weak ? 'bad' : 'ok', tag: weak ? 'Prioridad alta' : 'Funciona', n: ++num, who: 'Proyectos y diseño',
      source: `Embudo de GA4 por dispositivo, usuarios, ${story.period.text}.`
    }));
  }

  for (const d of devices) {
    const imgs = d.rows.filter(r => shots[d.device]?.[r.id] && ['home', 'product', 'add_to_cart', 'cart', 'checkout', 'plans', 'cta', 'form'].includes(r.id));
    const cut = d.light === 'bad' || d.light === 'warn';
    navHalls.push(hall({
      title: cut ? `En ${d.label.toLowerCase()} el recorrido se traba` : `En ${d.label.toLowerCase()} se ${profile === 'leads' ? 'llega al formulario' : 'llega al checkout'} sin trabas`,
      text: d.text,
      light: cut ? d.light : 'ok', tag: cut ? 'A revisar' : 'Funciona', n: ++num,
      extra: `<div class="pasos">${d.rows.map(r => `<div class="paso"><span class="k">${r.status === 'ok' ? '✓' : r.status === 'fail' ? '✕' : '·'}</span><b>${esc(r.label)}</b><span>${r.status === 'ok' ? 'Funciona' : r.status === 'fail' ? 'Con traba' : r.status === 'skip' ? 'No aplica' : 'Sin probar'}</span></div>`).join('')}</div>`,
      figure: imgs.length ? `<div class="shots">${imgs.map(r => `<figure><img src="${shots[d.device][r.id]}" alt="${esc(d.label)} · ${esc(r.label)}" loading="lazy"><figcaption>${esc(d.label)} · ${esc(r.label)}</figcaption></figure>`).join('')}</div>` : '',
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
        extra: `<div class="stat-list">${keys.map(k => `<div class="card"><div class="v">${cols.map(c => esc(formatMetric(k, clarity.devices[c].metrics[k]))).join(' · ')}</div><div class="l">${esc(CLARITY_METRICS[k].label)}</div><small>${esc(cols.map(cap).join(' · '))}. ${esc(CLARITY_METRICS[k].hint || '')}</small></div>`).join('')}</div>`,
        impact: 'Los mapas de calor de Clarity muestran en qué parte de cada página pasa: se suman con capturas.',
        light: 'warn', tag: 'A revisar', n: ++num,
        source: `Clarity, API de exportación, últimas ${clarity.days * 24} h. ${cols.map(c => `${cap(c)}: ${n(clarity.devices[c].sessions)} sesiones`).join(' · ')}.`
      }));
    }
  }
  if (ins.forms?.length) navHalls.push(`<div class="card wide">${annex.forms || ''}</div>`);
  const cap2 = navHalls.length ? chapter(2, ch[1], `Cómo encuentra, compara<br><span class="or">y decide el cliente.</span>`, navHalls.join('')) : '';

  // --- Capítulo 03: demanda (canales de GA4) ---
  let cap3 = '';
  const channels = (ga4?.channels || []).filter(c => c.sessions > 0).slice(0, 8);
  if (channels.length) {
    const top = channels[0];
    cap3 = chapter(3, ch[2], `De dónde viene la gente<br><span class="or">y cuál trae ventas.</span>`, hall({
      title: `${top.channel} trae ${pctText(top.share)} de las visitas`,
      extra: `<div class="tablewrap"><table><thead><tr><th>Canal</th><th>Sesiones</th><th>% del total</th><th>Eventos clave</th>${profile === 'ecommerce' ? '<th>Compras</th>' : ''}</tr></thead><tbody>${channels.map(c => `<tr><td>${esc(c.channel)}</td><td class="n">${n(c.sessions)}</td><td class="n">${esc(pctText(c.share))}</td><td class="n">${n(c.keyEvents)}</td>${profile === 'ecommerce' ? `<td class="n">${n(c.purchases)}</td>` : ''}</tr>`).join('')}</tbody></table></div>`,
      source: `GA4, sesiones por canal, ${story ? story.period.text : 'últimos 28 días'}.`
    }));
  }

  // --- Estado de cada capa para la portada ---
  const layerLight = list => (list.some(f => f.light === 'bad') ? ['l-bad', 'Para resolver'] : list.some(f => f.light === 'warn') ? ['l-warn', 'A revisar'] : ['l-ok', 'Sin problemas']);
  const nav = devices.some(d => d.light === 'bad' || d.light === 'warn') ? [{ light: devices.some(d => d.light === 'bad') ? 'bad' : 'warn' }] : [];
  const layers = [
    cap1 || measurement.length ? layerLight(measurement) : ['l-ok', 'Sin problemas'],
    cap2 ? layerLight(nav) : ['l-idle', 'Sin recorrido'],
    cap3 ? ['l-ok', 'Con datos'] : ['l-idle', 'Falta conectar GA4']
  ];

  // --- Punto de partida: embudo por dispositivo ---
  let partida = '';
  if (story) {
    const tot = story.total;
    partida = `<section class="band"><div class="wrap"><div class="hud">[ PUNTO DE PARTIDA ]</div><div class="card core"><div class="partida"><div class="num o">${esc(pctText(tot.visitToPurchase))}</div><div><h2>De cada 100 personas que entran, ${tot.visitToPurchase !== null ? `compran ${(Math.round(tot.visitToPurchase * 1000) / 10).toLocaleString('es-AR')}` : 'no sabemos cuántas compran'}.</h2>
<p class="meta">Antes era ${esc(pctText(tot.visitToPurchasePrev))}. Usuarios que entran y usuarios que compran en GA4, ${esc(story.period.text)}.</p></div></div>
${story.cel ? funnelBars(story.cel, 'Celular') : ''}${story.comp ? funnelBars(story.comp, 'Computadora') : ''}
<div class="src">// FUENTE: Embudo de GA4 por dispositivo, usuarios, ${esc(story.period.text)}.</div></div></div></section>`;
  }

  // --- Prioridades ---
  const rows = [];
  if (story?.cel?.cartToPurchase !== null && story?.comp?.cartToPurchase && story.cel.cartToPurchase < story.comp.cartToPurchase * 0.7) {
    rows.push(['Alta', 'Revisar y simplificar el checkout en el celular', `Es donde más compras se pierden: ${Math.round(story.cel.cartToPurchase * 100)} de cada 100 compran en el celular contra ${Math.round(story.comp.cartToPurchase * 100)} en computadora.`]);
  }
  for (const f of ins.findings.filter(x => x.tag !== 'Funciona' && !x.kind)) rows.push([PRIORITY[f.tag] || 'Media', f.title, split(f.text)[0]]);
  for (const r of brokenRows) rows.push(r);
  const order = { Alta: 0, Media: 1, Baja: 2 };
  const prio = rows.sort((a, b) => order[a[0]] - order[b[0]]).slice(0, 10);

  const stats = [
    ...(reviewed ? [{ v: brokenCount, o: brokenCount > 0, core: brokenCount > 0, l: brokenCount === 1 ? 'cosa que se ve rota o falla' : 'cosas que se ven rotas o fallan' }] : []),
    { v: `${ins.counts?.criticalOk ?? 0}/${ins.counts?.critical ?? 0}`, o: true, l: 'eventos clave que se miden bien' },
    { v: ins.counts?.issues ?? 0, l: 'eventos que faltan, fallan o llegan incompletos' },
    { v: ins.counts?.pending ?? 0, l: 'eventos que no se pudieron probar en este recorrido' }
  ];
  const headline = brokenCount ? `Encontramos <b>${brokenCount === 1 ? 'una falla' : 'fallas'} que ${brokenCount === 1 ? 'se ve' : 'se ven'} a simple vista</b>` : `Diagnóstico de conversión <b>${esc(site)}</b>`;
  // Lo que suma conectar cada cuenta: se muestra solo lo que falta, y en positivo.
  const missing = [
    !ga4 && ['GA4', 'El embudo y los canales', 'Mostraríamos cuánta gente llega a cada paso de la compra en celular y computadora, de dónde viene y cuánto convierte cada canal.', 'Acceso de lectura a la propiedad de GA4.'],
    !Object.keys(session.suite?.gtm || {}).length && ['TAG MANAGER', 'Los eventos que están armados', 'Veríamos qué eventos tiene configurados el sitio, cuáles nunca se disparan y cuáles se duplican.', 'Acceso de lectura al contenedor de Tag Manager.'],
    !clarity && ['CLARITY', 'Dónde se frustra la gente', 'Mostraríamos clics que no hacen nada, clics repetidos por enojo y errores en sesiones reales, con mapas de calor.', 'Acceso al proyecto de Clarity o un token de exportación.']
  ].filter(Boolean);
  const connect = missing.length ? `<section class="band"><div class="wrap"><div class="hud">[ LO QUE SUMA CONECTAR LAS CUENTAS ]</div><h2>Con lo que vimos alcanza para empezar.<br><span class="or">Esto es lo que sumaríamos.</span></h2>
<p class="lead2">Todo lo de arriba sale de recorrer el sitio como un cliente. Falta información de ${missing.map(m => ({ GA4: 'GA4', 'TAG MANAGER': 'Tag Manager', CLARITY: 'Clarity' }[m[0]])).join(', ').replace(/, ([^,]*)$/, ' y $1')}, que no se pudo conectar. Cuando la marca nos dé acceso, el informe se completa con:</p>
<div class="flow c${missing.length}">${missing.map(m => `<div class="card"><div class="hud">${esc(m[0])}</div><h3>${esc(m[1])}</h3><p>${esc(m[2])}</p><span class="light l-idle multi">Necesitamos: ${esc(m[3])}</span></div>`).join('')}</div></div></section>` : '';
  const sourceLine = `${sources.length > 1 ? 'RECORRIDO + ' : 'RECORRIDO'}${[ga4 ? 'GA4' : '', Object.keys(session.suite?.gtm || {}).length ? 'GTM' : '', clarity ? 'CLARITY' : ''].filter(Boolean).join(' + ')}`.replace(/ \+ $/, '');

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(site)} · Diagnóstico de conversión</title>
<link href="${FONTS}" rel="stylesheet"><style>${REPORT_CSS}</style></head><body>
<div class="sky"><section class="band"><div class="wrap">
<header class="top"><div class="logo">WE ARE<span>.</span></div><span class="meta">// DIAGNÓSTICO DE CONVERSIÓN · ${esc(fmtDate(date))}</span></header>
<div class="hud" style="margin-top:28px">[ EXPERIENCIA Y CONVERSIÓN · ${esc(site.toUpperCase())} · ${esc(profile === 'leads' ? 'LEADS Y CONTRATACIÓN' : 'E-COMMERCE')} ]</div>
<h1>${headline}</h1>
<p class="lead">${esc(lead)}</p><p class="meta">${esc(meta)}</p>
<div class="stats${stats.length > 3 ? ' four' : ''}">${stats.map(x => `<div class="card${x.core ? ' core' : ''}"><div class="num${x.o ? ' o' : ''}">${esc(x.v)}</div><small>${esc(x.l)}</small></div>`).join('')}</div>
<div class="hud" style="margin-top:36px">[ CÓMO SE LEE ESTE INFORME ]</div>
<div class="flow c2">
<div class="card${brokenCount ? ' alerta' : ''}"><div class="pn">01</div><h3>Lo que se ve roto</h3><p>Banner, imágenes, errores y archivos que fallan. Para Diseño y Desarrollo: qué pasa, dónde verlo y cómo se ve.</p></div>
<div class="card"><div class="pn">02</div><h3>Conversión</h3><p>Dónde se traba el camino ${paso}, qué mide el sitio y de dónde viene la gente. Para Proyectos y la marca.</p></div>
</div>
</div></section></div>
${part1}
<section class="band part2"><div class="wrap"><div class="hud">[ PARTE 02 · CONVERSIÓN ]</div><h2>Tres capas, de abajo hacia arriba.<br><span class="or">Si la de abajo falla, las de arriba no rinden.</span></h2>
<div class="flow c3">${ch.map(([t, d], i) => `<div class="card${layers[i][0] === 'l-bad' ? ' alerta' : ''}"><div class="pn">0${i + 1}</div><h3>${esc(t)}</h3><p>${esc(d)}</p><span class="light ${layers[i][0]}">${layers[i][1]}</span></div>`).join('')}</div></div></section>
${partida}${cap1}${cap2}${cap3}${connect}
${prio.length ? `<section class="band"><div class="wrap"><div class="hud">[ PUNTOS PARA REVISAR CON PRIORIDAD ]</div><h2>Por dónde conviene empezar.</h2><div class="tablewrap"><table><thead><tr><th>Prioridad</th><th>Qué revisar</th><th>Por qué</th></tr></thead><tbody>${prio.map(([p, q, w]) => `<tr><td><span class="pr ${p}">${p}</span></td><td>${esc(q)}</td><td>${esc(w)}</td></tr>`).join('')}</tbody></table></div>
<div class="note">${clarity ? 'Clarity solo entrega las últimas 72 horas por su API: sirve para ver fricción, no tendencias. ' : ''}${visualRan ? 'La revisión visual mide lo que se ve en pantalla (imágenes, banner, desbordes y carteles); lo que depende del gusto o del diseño no se marca. ' : ''}Los mapas de calor de Clarity se suman con capturas. No se hace ningún cambio en el sitio sin OK de la marca.</div></div></section>` : ''}
<section class="band annex"><div class="wrap"><div class="hud">[ ANEXO TÉCNICO ]</div><h2>Detalle por evento</h2><p class="meta">Diagnóstico preparado por We Are con ${esc(sourcesText)}. Cada herramienta mide distinto: los números sirven para ver tendencias y dónde se pierde la gente.</p>${annex.body || ''}</div></section>
<footer class="band"><div class="wrap"><span>WE ARE · Área de Proyectos · Diagnóstico de conversión</span><span class="meta">// FUENTE: ${esc(sourceLine)} · ${esc(date.toLocaleString('es-AR'))}${session.journey?.platform ? ` · ${esc(session.journey.platform.toUpperCase())}` : ''}</span></div></footer>
</body></html>`;
}
