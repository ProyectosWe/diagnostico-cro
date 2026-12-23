import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeFunnel, summarizeDevices, summarizeChannels, ratioText, pctText, REQUESTS } from '../lib/ga4funnel.js';

const r = (dims, vals) => ({ dimensionValues: dims.map(value => ({ value })), metricValues: vals.map(v => ({ value: String(v) })) });

test('embudo por dispositivo con dos períodos', () => {
  const rows = [];
  for (const [d, v] of [['mobile', [1000, 500, 100, 50, 10]], ['desktop', [250, 150, 40, 25, 12]]]) {
    ['session_start', 'view_item', 'add_to_cart', 'begin_checkout', 'purchase'].forEach((e, i) => {
      rows.push(r([d, e, 'date_range_0'], [v[i]]), r([d, e, 'date_range_1'], [v[i] * 2]));
    });
  }
  const f = summarizeFunnel({ rows });
  assert.equal(f.celular.cartToPurchase, 0.1);
  assert.equal(f.computadora.cartToPurchase, 0.3);
  assert.equal(f.celular.steps[0].prev, 2000);
  assert.equal(f.total.steps[4].users, 22);
  assert.equal(pctText(f.celular.cartToPurchase), '10 %');
});

test('dispositivos, canales y frases', () => {
  const d = summarizeDevices({ dimensionHeaders: [{ name: 'deviceCategory' }, { name: 'dateRange' }], rows: [r(['mobile', 'actual'], [800, 700, 5, 100]), r(['desktop', 'actual'], [200, 150, 6, 200])] });
  assert.equal(d.celular.shareOfSessions, 0.8);
  assert.equal(ratioText(d.celular.shareOfSessions), '8 de cada 10');
  const c = summarizeChannels({ rows: [r(['Direct'], [10, 1, 1]), r(['Paid Social'], [30, 2, 2])] });
  assert.equal(c[0].channel, 'Paid Social');
  assert.equal(c[0].share, 0.75);
  assert.deepEqual(REQUESTS.funnel.dateRanges.map(x => x.name), ['actual', 'anterior']);
});
