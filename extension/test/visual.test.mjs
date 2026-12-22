import test from 'node:test';
import assert from 'node:assert/strict';
import { assessVisual, groupVisual, visualFindings, LIMITS } from '../lib/visual.js';
import { evaluate } from '../lib/baseline.js';
import { htmlReport } from '../lib/report.js';

const base = { vw: 390, vh: 844, dpr: 2, textLen: 900, imageCount: 6, images: [], hero: null, overlays: [], overflow: null };
const kinds = p => assessVisual({ ...base, ...p }).map(i => i.kind);

test('una página sana no marca nada', () => {
  assert.deepEqual(kinds({ images: [{ src: 'a.jpg', shownW: 390, shownH: 300, natW: 800, natH: 615, fit: 'fill' }], hero: { el: 'div.hero', h: 300, w: 390, media: 1, brokenMedia: 0, bgImages: 0, children: 2, textLen: 20 } }), []);
});

test('imagen rota, pixelada, pesada y deformada', () => {
  const k = kinds({ images: [
    { src: 'rota.jpg', broken: true, shownW: 300, shownH: 200 },
    { src: 'chica.jpg', shownW: 390, shownH: 390, natW: 200, natH: 200, fit: 'fill' },        // 200 px para 780 reales
    { src: 'enorme.jpg', shownW: 300, shownH: 300, natW: 5000, natH: 5000, fit: 'cover' },
    { src: 'estirada.jpg', shownW: 300, shownH: 300, natW: 900, natH: 450, fit: 'fill' }
  ] });
  assert.deepEqual(k.sort(), ['imagen_deformada', 'imagen_pesada', 'imagen_pixelada', 'imagen_rota']);
});

test('object-fit cover no cuenta como deformada, y los íconos chicos se ignoran', () => {
  assert.deepEqual(kinds({ images: [{ src: 'a.jpg', shownW: 300, shownH: 300, natW: 900, natH: 450, fit: 'cover' }, { src: 'icono.png', shownW: 40, shownH: 40, natW: 10, natH: 10, fit: 'fill' }] }), []);
});

test('banner colapsado y banner sin imagen', () => {
  assert.deepEqual(kinds({ hero: { el: 'div.slider', h: 0, w: 390, media: 3, children: 3, bgImages: 0, brokenMedia: 0, textLen: 0 } }), ['banner_colapsado']);
  assert.deepEqual(kinds({ hero: { el: 'div.hero', h: 400, w: 390, media: 0, children: 1, bgImages: 0, brokenMedia: 0, textLen: 0 } }), ['banner_sin_imagen']);
  assert.deepEqual(kinds({ hero: { el: 'div.hero', h: 400, w: 390, media: 1, children: 1, bgImages: 0, brokenMedia: 1, textLen: 0 } }), ['banner_sin_imagen']);
});

test('desborde horizontal, cartel que tapa y página vacía', () => {
  assert.deepEqual(kinds({ overflow: { scrollW: 620, culprits: ['div.menu (620 px)'] } }), ['scroll_horizontal']);
  assert.deepEqual(kinds({ overflow: { scrollW: 394, culprits: [] } }), []); // dentro de lo tolerado
  const [vp] = assessVisual({ ...base, viewportMeta: false, overflow: { scrollW: 980, culprits: ['main (972 px)'] } });
  assert.match(vp.detail, /no tiene la etiqueta viewport/);
  assert.deepEqual(kinds({ hero: { el: 'div.hero', h: 300, w: 500, media: 1, children: 1, bgImages: 0, brokenMedia: 0, textLen: 0, clipped: true } }), ['scroll_horizontal']);
  const [pop] = assessVisual({ ...base, overlays: [{ el: 'div.popup', cover: 0.8, text: 'Suscribite', hasClose: false }] });
  assert.equal(pop.kind, 'popup_tapa');
  assert.match(pop.detail, /no tiene botón visible/);
  assert.deepEqual(kinds({ textLen: 5, imageCount: 0 }), ['pagina_vacia']);
});

const session = {
  origin: 'https://tienda.com', profile: 'ecommerce', gaIds: [], uaIds: [], steps: {}, covered: [], hits: [], startedAt: Date.now(),
  devices: {
    celular: { status: 'done', steps: { home: { status: 'ok', note: '' } }, visual: { home: { issues: assessVisual({ ...base, hero: { el: 'div.hero', h: 0, w: 390, media: 1, children: 1, bgImages: 0, brokenMedia: 0, textLen: 0 }, images: [{ src: 'x.jpg', broken: true, shownW: 200, shownH: 200 }] }) } } },
    computadora: { status: 'done', steps: { home: { status: 'ok', note: '' } }, visual: { home: { issues: [] } } }
  }
};

test('groupVisual y visualFindings ordenan por gravedad y dicen dónde se vio', () => {
  const g = groupVisual(session);
  assert.equal(g.length, 2);
  assert.ok(g.every(x => x.gravity === 'alta'));
  const f = visualFindings(session, id => id);
  assert.equal(f[0].light, 'bad');
  assert.equal(f[0].tag, 'Prioridad alta');
  assert.match(f[0].text, /celular/);
  assert.deepEqual(f[0].evidence.device, 'celular');
});

test('el informe de conversión incluye la revisión visual con el diseño unificado', () => {
  const shots = { celular: { home: 'data:image/jpeg;base64,AAAA' } };
  const html = htmlReport(session, evaluate({ profile: 'ecommerce', hits: [], covered: new Set() }), shots);
  assert.match(html, /Archivo/);                       // mismo sistema de diseño que el informe de medición
  assert.match(html, /Chakra Petch/);
  assert.match(html, /El banner no ocupa lugar/);
  assert.match(html, /Imágenes que no cargan/);
  assert.match(html, /cosas que se ven rotas o fallan/);
  assert.match(html, /data:image\/jpeg;base64,AAAA/);  // la captura donde se vio
  assert.doesNotMatch(html, /Orbitron/);                // el diseño anterior ya no está
  assert.match(html, /PARTE 01 · LO QUE SE VE ROTO/);
  assert.match(html, /PARTE 02 · CONVERSIÓN/);
  assert.ok(html.indexOf('PARTE 01') < html.indexOf('PARTE 02'), 'lo roto va primero');
});

test('sin revisión visual (corrida vieja) el informe no inventa nada', () => {
  const s = { ...session, devices: { celular: { status: 'done', steps: { home: { status: 'ok', note: '' } } } } };
  const html = htmlReport(s, evaluate({ profile: 'ecommerce', hits: [], covered: new Set() }), {});
  assert.doesNotMatch(html, /se ven? mal a simple vista/);
  assert.doesNotMatch(html, /Revisión visual/);
});

test('consola y pedidos fallidos van a la parte de lo roto, con dónde verlos', () => {
  const s = { ...session, devices: { celular: { status: 'done', steps: {}, jsErrors: ['TypeError: x is not a function'], consoleErrors: ['Error: Failed to load resource (cdn.tienda.com/a.js)'], failedRequests: ['404 tienda.com/img/banner.jpg'] } } };
  const html = htmlReport(s, evaluate({ profile: 'ecommerce', hits: [], covered: new Set() }), {});
  assert.match(html, /La consola del navegador muestra errores/);
  assert.match(html, /TypeError: x is not a function/);
  assert.match(html, /Hay archivos o pedidos del sitio que fallan/);
  assert.match(html, /404 tienda\.com\/img\/banner\.jpg/);
  assert.match(html, /DÓNDE/);
});

test('sin nada roto se dice qué se revisó, y sin GA4/GTM/Clarity se cuenta qué suma conectarlos', () => {
  const s = { ...session, devices: { celular: { status: 'done', steps: {}, visual: { home: { issues: [] } } } } };
  const html = htmlReport(s, evaluate({ profile: 'ecommerce', hits: [], covered: new Set() }), {});
  assert.match(html, /No encontramos nada roto/);
  assert.match(html, /LO QUE SUMA CONECTAR LAS CUENTAS/);
  assert.match(html, /Acceso de lectura a la propiedad de GA4/);
  assert.doesNotMatch(html, /Sin acceso a GA4 este informe no incluye/);   // ya no se presenta como un vacío
});
