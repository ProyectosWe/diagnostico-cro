// Revisión visual: detecta lo que un cliente nota a simple vista cuando un sitio "se ve roto".
// Dos partes:
//  - visualProbe(): corre DENTRO de la página (se inyecta con chrome.scripting) y devuelve solo
//    medidas crudas (tamaños, imágenes, banner, popups). No tiene dependencias: se serializa entera.
//  - assessVisual(): puro y testeable. Convierte las medidas en problemas con su criterio.
// Principio: solo se marca lo que se midió. Lo que depende del gusto o del diseño no se marca.

/** Pasos del recorrido donde se revisa la página (en el resto solo se captura). */
export const VISUAL_STEPS = ['home', 'promo', 'listing', 'product', 'cart', 'plans', 'cta', 'form'];

export const KINDS = {
  banner_colapsado: { label: 'El banner no ocupa lugar', gravity: 'alta', impact: 'Lo primero que ve la persona al entrar es un hueco en lugar de la propuesta de la marca.' },
  banner_sin_imagen: { label: 'El banner se muestra sin imagen', gravity: 'alta', impact: 'El banner es lo primero que se ve: sin imagen, la página parece rota o abandonada.' },
  imagen_rota: { label: 'Imágenes que no cargan', gravity: 'alta', impact: 'Una imagen vacía hace que el sitio parezca abandonado y resta confianza para comprar.' },
  imagen_pixelada: { label: 'Imágenes pixeladas o borrosas', gravity: 'media', impact: 'Las imágenes borrosas dan sensación de poca calidad en lo que se vende.' },
  imagen_pesada: { label: 'Imágenes mucho más grandes de lo necesario', gravity: 'media', impact: 'Los archivos de más hacen más lenta la página, sobre todo en celular con datos móviles, y cada segundo extra hace perder visitas.' },
  imagen_deformada: { label: 'Imágenes estiradas o deformadas', gravity: 'media', impact: 'Un producto estirado o aplastado se ve poco profesional.' },
  scroll_horizontal: { label: 'La página se desborda hacia el costado', gravity: 'alta', impact: 'En el celular la página se mueve hacia el costado y parte del contenido queda fuera de la pantalla.' },
  popup_tapa: { label: 'Un cartel tapa la página', gravity: 'alta', impact: 'Si el cartel tapa la página y no se puede cerrar, la persona se va sin comprar.' },
  pagina_vacia: { label: 'La página se ve vacía', gravity: 'alta', impact: 'Se ve una página en blanco: nadie puede avanzar.' }
};

// Umbrales (en un solo lugar para ajustarlos con el feedback del equipo).
export const LIMITS = {
  minShown: 120,        // ancho mínimo (px) para evaluar una imagen: íconos y logos chicos se ignoran
  pixelRatio: 0.6,      // la imagen tiene menos de 60% de los píxeles que se muestran → pixelada
  heavyRatio: 4,        // la imagen tiene más de 4 veces los píxeles que se muestran...
  heavyMinWidth: 1800,  // ...y es más ancha que esto → pesada
  distortion: 0.18,     // diferencia de proporción tolerada (18%) cuando no hay object-fit
  overflowPx: 6,        // scroll horizontal tolerado
  popupCover: 0.5,      // un cartel fijo que tapa más de la mitad de la pantalla
  minText: 40           // menos texto que esto (y sin imágenes) = página vacía
};

/**
 * Corre en la página. No usar variables de afuera: se inyecta como texto.
 * Devuelve medidas crudas, siempre chicas (máx. 6 por lista).
 */
export function visualProbe() {
  // En celular simulado, innerWidth se ensancha si el contenido se sale: el ancho real es el de la pantalla.
  const vw = screen.width && screen.width <= 820 && window.innerWidth > screen.width ? screen.width : window.innerWidth, vh = window.innerHeight, dpr = window.devicePixelRatio || 1;
  const short = u => { if (/^data:/.test(u)) return 'imagen incrustada en la página'; try { const x = new URL(u, location.href); return (x.host === location.host ? '' : x.host) + x.pathname.split('/').slice(-2).join('/'); } catch { return String(u || '').slice(0, 60); } };
  const shown = el => {
    const r = el.getBoundingClientRect(), st = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none' && Number(st.opacity) > 0.05;
  };
  const desc = el => (el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '')).slice(0, 60);
  const out = { vw, vh, dpr, url: location.href, viewportMeta: !!document.querySelector('meta[name="viewport" i]'), textLen: (document.body?.innerText || '').replace(/\s+/g, ' ').trim().length, images: [], hero: null, overlays: [], overflow: null };

  // Imágenes visibles en las primeras tres pantallas.
  const imgs = [...document.images].filter(i => shown(i) && i.getBoundingClientRect().top < vh * 3);
  out.imageCount = imgs.length;
  for (const i of imgs) {
    const r = i.getBoundingClientRect(), nw = i.naturalWidth, nh = i.naturalHeight;
    const src = i.currentSrc || i.src || '';
    if (!src || /^data:image\/(gif|svg)/.test(src) && r.width < 60) continue;
    const lazyPending = !i.complete && i.loading === 'lazy' && r.top > vh;
    const fit = getComputedStyle(i).objectFit;
    const rec = { src: short(src), shownW: Math.round(r.width), shownH: Math.round(r.height), natW: nw, natH: nh, fit, top: Math.round(r.top), inFirst: r.top < vh };
    if (i.complete && nw === 0) rec.broken = true;
    else if (!i.complete && !lazyPending) rec.pending = true;
    if (rec.broken || rec.pending || r.width >= 100) out.images.push(rec);
  }
  out.images = out.images.slice(0, 40);

  // Banner o hero: lo primero grande de la página (por nombre típico o el bloque más alto de arriba).
  const named = [...document.querySelectorAll('[class*="banner" i],[class*="hero" i],[class*="slider" i],[class*="slideshow" i],[class*="carousel" i],[class*="swiper" i],[id*="banner" i],[id*="hero" i],[id*="slider" i],[data-hero],[class*="portada" i]')]
    .filter(e => !e.closest('footer,nav') && e.getBoundingClientRect().top < vh);
  // Se prefiere el más externo con alto propio.
  const cand = named.filter(e => !named.some(o => o !== e && o.contains(e) && o.getBoundingClientRect().height > 0));
  const el = cand[0] || null;
  if (el) {
    const r = el.getBoundingClientRect(), st = getComputedStyle(el);
    const bgs = [el, ...el.querySelectorAll('*')].slice(0, 80).map(x => getComputedStyle(x).backgroundImage).filter(b => b && b !== 'none' && /url\(/.test(b));
    const inner = [...el.querySelectorAll('img,picture,video,canvas,svg')].filter(shown);
    const innerBroken = inner.filter(i => i.tagName === 'IMG' && i.complete && i.naturalWidth === 0).length;
    out.hero = {
      el: desc(el), w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top),
      display: st.display, hidden: st.display === 'none' || st.visibility === 'hidden',
      children: el.children.length, media: inner.length, brokenMedia: innerBroken, bgImages: bgs.length,
      textLen: (el.innerText || '').replace(/\s+/g, ' ').trim().length,
      clipped: r.right > vw + 8 || r.left < -8
    };
  }

  // Scroll horizontal y qué elementos lo causan.
  const sw = Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0);
  if (sw > vw) {
    const culprits = [...document.body.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > vw + 6 && shown(e); })
      .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right).slice(0, 4).map(e => `${desc(e)} (${Math.round(e.getBoundingClientRect().right)} px)`);
    out.overflow = { scrollW: sw, culprits };
  }

  // Carteles fijos que tapan buena parte de la pantalla (popups, cookies, chats).
  for (const e of document.querySelectorAll('body *')) {
    const st = getComputedStyle(e);
    if (st.position !== 'fixed' && st.position !== 'sticky') continue;
    if (!shown(e)) continue;
    const r = e.getBoundingClientRect();
    const area = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    const cover = area / (vw * vh);
    if (cover >= 0.2) out.overlays.push({ el: desc(e), cover: Math.round(cover * 100) / 100, text: (e.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80), hasClose: !!e.querySelector('button,[class*="close" i],[aria-label*="cerrar" i],[aria-label*="close" i],a') });
  }
  out.overlays = out.overlays.slice(0, 4);
  return out;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Convierte las medidas de una página en problemas. Cada uno: { kind, gravity, title, detail, count }. */
export function assessVisual(p, L = LIMITS) {
  if (!p) return [];
  const issues = [];
  const add = (kind, detail, count = 1) => issues.push({ kind, gravity: KINDS[kind].gravity, title: KINDS[kind].label, detail, count });
  const imgs = p.images || [];

  // Imágenes
  const broken = imgs.filter(i => i.broken);
  if (broken.length) add('imagen_rota', `${plural(broken.length, 'imagen no carga', 'imágenes no cargan')}: ${broken.slice(0, 3).map(i => i.src).join(', ')}.`, broken.length);
  const ok = imgs.filter(i => !i.broken && !i.pending && i.shownW >= L.minShown && i.natW > 0);
  const dpr = p.dpr || 1;
  const px = i => ({ nat: i.natW * i.natH, shown: i.shownW * i.shownH * dpr * dpr });
  // Pixelada: la imagen tiene bastante menos ancho que los píxeles reales que ocupa en pantalla.
  const blur = ok.filter(i => i.natW < i.shownW * dpr * L.pixelRatio);
  if (blur.length) add('imagen_pixelada', `${plural(blur.length, 'imagen se muestra más grande que su tamaño real', 'imágenes se muestran más grandes que su tamaño real')}: ${blur.slice(0, 3).map(i => `${i.src} (${i.natW} px de ancho en un espacio de ${i.shownW})`).join(', ')}.`, blur.length);
  const heavy = ok.filter(i => i.natW >= L.heavyMinWidth && px(i).nat > px(i).shown * L.heavyRatio);
  if (heavy.length) add('imagen_pesada', `${plural(heavy.length, 'imagen es', 'imágenes son')} mucho más grande${heavy.length === 1 ? '' : 's'} de lo que se muestra: ${heavy.slice(0, 3).map(i => `${i.src} (${i.natW} px de ancho en un espacio de ${i.shownW})`).join(', ')}. Hacen más lenta la página.`, heavy.length);
  const bent = ok.filter(i => (!i.fit || i.fit === 'fill') && i.natH > 0 && i.shownH > 0 && Math.abs((i.natW / i.natH) / (i.shownW / i.shownH) - 1) > L.distortion);
  if (bent.length) add('imagen_deformada', `${plural(bent.length, 'imagen se ve', 'imágenes se ven')} con otra proporción que la original: ${bent.slice(0, 3).map(i => i.src).join(', ')}.`, bent.length);

  // Banner
  const h = p.hero;
  if (h && !h.hidden) {
    if (h.h < 24 && (h.media > 0 || h.children > 0 || h.bgImages > 0)) add('banner_colapsado', `El banner (${h.el}) mide ${h.h} px de alto aunque tiene contenido: se ve como un hueco.`);
    else if (h.h >= 24 && h.media === 0 && h.bgImages === 0 && h.textLen < 10) add('banner_sin_imagen', `El banner (${h.el}) ocupa ${h.h} px de alto pero no muestra ninguna imagen ni texto.`);
    else if (h.brokenMedia > 0 && h.brokenMedia >= h.media) add('banner_sin_imagen', `La imagen del banner (${h.el}) no carga.`);
  }

  // Desborde horizontal
  if (p.overflow && p.overflow.scrollW > p.vw + L.overflowPx) add('scroll_horizontal', `La página es ${p.overflow.scrollW} px de ancho en una pantalla de ${p.vw}. Lo causan: ${p.overflow.culprits.join(', ') || 'sin identificar'}.${p.viewportMeta === false && p.vw <= 820 ? ' Además, el sitio no tiene la etiqueta viewport: por eso el celular lo muestra como una página de computadora achicada.' : ''}`);
  else if (h?.clipped) add('scroll_horizontal', `El banner (${h.el}) se sale de la pantalla por el costado.`);

  // Carteles que tapan
  const pop = (p.overlays || []).filter(o => o.cover >= L.popupCover);
  if (pop.length) add('popup_tapa', `${pop[0].el} tapa el ${Math.round(pop[0].cover * 100)}% de la pantalla${pop[0].text ? `: "${pop[0].text}"` : ''}${pop[0].hasClose ? '' : ' y no tiene botón visible para cerrarlo'}.`);

  // Página vacía
  if (p.textLen < L.minText && (p.imageCount || 0) === 0) add('pagina_vacia', `La página tiene ${p.textLen} caracteres de texto y ninguna imagen visible.`);
  return issues;
}

/**
 * Agrupa los problemas de toda la corrida por tipo. Devuelve una lista ordenada:
 * [{ kind, gravity, title, devices:[{device, steps:[{step, detail}]}], first:{device, step} }]
 */
export function groupVisual(session, stepLabel = id => id) {
  const by = {};
  for (const [device, run] of Object.entries(session.devices || {})) {
    for (const [step, v] of Object.entries(run.visual || {})) {
      for (const i of v.issues || []) {
        const g = (by[i.kind] ||= { kind: i.kind, gravity: i.gravity, title: i.title, devices: {} });
        ((g.devices[device] ||= []).push({ step, stepLabel: stepLabel(step), detail: i.detail, url: v.url || '' }));
      }
    }
  }
  return Object.values(by).map(g => {
    const devices = Object.entries(g.devices).map(([device, steps]) => ({ device, steps }));
    return { ...g, devices, first: { device: devices[0].device, step: devices[0].steps[0].step, stepLabel: devices[0].steps[0].stepLabel, url: devices[0].steps[0].url } };
  }).sort((a, b) => (a.gravity === b.gravity ? 0 : a.gravity === 'alta' ? -1 : 1));
}

/** Hallazgos para el informe, con el mismo formato que insights. Solo lo medido. */
export function visualFindings(session, stepLabel) {
  return groupVisual(session, stepLabel).map(g => {
    const where = g.devices.map(d => `${d.device === 'celular' ? 'celular' : 'computadora'} (${[...new Set(d.steps.map(s => s.stepLabel))].slice(0, 3).join(', ')})`).join(' y ');
    const detail = g.devices[0].steps[0].detail;
    return {
      light: g.gravity === 'alta' ? 'bad' : 'warn',
      tag: g.gravity === 'alta' ? 'Prioridad alta' : 'A revisar',
      title: g.title,
      text: `Se ve en ${where}. ${detail} Se confirma a mano mirando la captura.`,
      who: 'Diseño y desarrollo',
      kind: g.kind,
      detail,
      impact: KINDS[g.kind].impact,
      evidence: g.first
    };
  });
}
