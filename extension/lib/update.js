// Aviso de versión nueva. Lee latest.json del repo (público, sin enviar ningún dato) y lo compara con la versión instalada.
// No instala nada: muestra los pasos para actualizar a mano.
import { UPDATE_URL } from '../config.js';

export const newer = (a, b) => {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
  return false;
};

export async function checkUpdate(current = chrome.runtime.getManifest().version) {
  const res = await fetch(`${UPDATE_URL}?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`latest.json ${res.status}`);
  const info = await res.json();
  if (!info || typeof info.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(info.version)) throw new Error('latest.json inválido');
  const https = u => (typeof u === 'string' && /^https:\/\/(github\.com|raw\.githubusercontent\.com)\//.test(u) ? u : '');
  return {
    current, version: info.version, available: newer(info.version, current),
    notes: String(info.notes || '').slice(0, 400), zipUrl: https(info.zipUrl), pageUrl: https(info.pageUrl)
  };
}
