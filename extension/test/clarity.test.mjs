import test from 'node:test';
import assert from 'node:assert/strict';
import { projectFromUrl, summarizeClarity, clarityLines, formatMetric } from '../lib/clarity.js';

test('detecta el proyecto de Clarity desde el script del sitio', () => {
  assert.equal(projectFromUrl('https://www.clarity.ms/tag/abc123xyz'), 'abc123xyz');
  assert.equal(projectFromUrl('https://www.clarity.ms/tag/abc123xyz?ref=gtm2'), 'abc123xyz');
  assert.equal(projectFromUrl('https://www.clarity.ms/tag/uet/123456'), null);
  assert.equal(projectFromUrl('https://x.clarity.ms/collect'), null);
});

const SAMPLE = [
  { metricName: 'Traffic', information: [
    { totalSessionCount: '900', totalBotSessionCount: '40', distantUserCount: '700', PagesPerSessionPercentage: 2.1, Device: 'Mobile' },
    { totalSessionCount: '300', totalBotSessionCount: '10', distantUserCount: '250', PagesPerSessionPercentage: 3.4, Device: 'PC' }] },
  { metricName: 'RageClickCount', information: [
    { sessionsCount: '900', sessionsWithMetricPercentage: 6.25, subTotal: '56', Device: 'Mobile' },
    { sessionsCount: '300', sessionsWithMetricPercentage: 2, subTotal: '6', Device: 'PC' }] },
  { metricName: 'ScrollDepth', information: [{ averageScrollDepth: 48.3, Device: 'Mobile' }] },
  { metricName: 'EngagementTime', information: [{ totalTime: '120', activeTime: '45', Device: 'PC' }] },
  { metricName: 'PopularPages', information: [{ url: 'https://x', visitsCount: '3' }] }
];

test('resume Clarity por dispositivo', () => {
  const c = summarizeClarity(SAMPLE, 3);
  assert.equal(c.devices.celular.sessions, 900);
  assert.equal(c.devices.computadora.users, 250);
  assert.equal(c.devices.celular.metrics.RageClickCount.value, 6.25);
  assert.equal(formatMetric('ScrollDepth', c.devices.celular.metrics.ScrollDepth), '48,3%');
  assert.equal(formatMetric('EngagementTime', c.devices.computadora.metrics.EngagementTime), '45 s');
  assert.equal(c.devices.total.sessions, 1200);
  assert.deepEqual(c.otherMetrics, ['PopularPages']);
  const lines = clarityLines(c);
  assert.match(lines[0], /900 en celular, 300 en computadora/);
  assert.ok(lines.some(l => /Clics de frustración: 6,3% .* celular y 2% en computadora/.test(l)));
});

test('rechaza una respuesta inesperada', () => {
  assert.throws(() => summarizeClarity({ error: 'x' }), /inesperada/);
});
