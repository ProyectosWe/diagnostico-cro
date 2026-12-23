import test from 'node:test';
import assert from 'node:assert/strict';
import { deviceList, cleanFailed } from '../lib/device.js';
import { deviceSummaries, deviceFindings, deviceLines } from '../lib/devices.js';

const ok = note => ({ status: 'ok', note });
const session = devices => ({ profile: 'ecommerce', origin: 'https://tienda.com', devices });

test('deviceList: ambos recorre primero el celular', () => {
  assert.deepEqual(deviceList('ambos'), ['celular', 'computadora']);
  assert.deepEqual(deviceList(undefined), ['celular', 'computadora']);
  assert.deepEqual(deviceList('computadora'), ['computadora']);
});

test('cleanFailed saca ruido de terceros y repetidos', () => {
  assert.deepEqual(cleanFailed(['404 www.google-analytics.com/g', '500 tienda.com/comprar/', '500 tienda.com/comprar/']), ['500 tienda.com/comprar/']);
});

test('un corte en un paso clave en celular se informa contra computadora', () => {
  const s = session({
    celular: { status: 'cut', reason: 'no se pudo agregar al carrito', steps: { home: ok('Home'), product: ok('Producto'), add_to_cart: { status: 'fail', note: 'El botón no respondió.' } } },
    computadora: { status: 'done', steps: { home: ok(''), product: ok(''), add_to_cart: ok(''), cart: ok(''), checkout: ok('') } }
  });
  const [cel, comp] = deviceSummaries(s);
  assert.equal(cel.light, 'bad');
  assert.match(cel.text, /Se cortó en "Agregar al carrito"/);
  assert.equal(comp.light, 'ok');
  assert.match(comp.text, /Inicio del checkout/);
  const [f] = deviceFindings(s);
  assert.match(f.title, /En celular el recorrido se cortó en "agregar al carrito"/);
  assert.match(f.text, /En computadora el mismo paso funcionó/);
  assert.equal(deviceLines(s).length, 2);
});

test('sin cortes en pasos clave no hay hallazgo', () => {
  const s = session({ celular: { status: 'done', steps: { home: ok(''), search: { status: 'fail', note: 'sin buscador' }, checkout: ok('') } } });
  assert.deepEqual(deviceFindings(s), []);
});
