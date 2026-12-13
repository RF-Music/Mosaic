import { kvGet, kvSet } from './kv';
import { S } from './store';

// recent searches, per user, newest first (up to ten, kept on this phone). "ln_recent" is the top search; others can keep their own
function all(k: string): Record<string, string[]> {
  const o = kvGet<Record<string, string[]>>(k, {});
  return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
}
export function recents(k = 'ln_recent') {
  const l = all(k)['u:' + S.user];
  return Array.isArray(l) ? l.filter((x) => typeof x === 'string' && x).slice(0, 10) : [];
}
export function addRecent(q: string, k = 'ln_recent') {
  q = String(q || '').trim().slice(0, 100);
  if (q.length < 2 || !S.user) return;
  const o = all(k),
    l = recents(k).filter((x) => x.toLowerCase() !== q.toLowerCase());
  l.unshift(q);
  o['u:' + S.user] = l.slice(0, 10);
  kvSet(k, o);
}
export function clearRecents(k = 'ln_recent') {
  const o = all(k);
  delete o['u:' + S.user];
  kvSet(k, o);
}
