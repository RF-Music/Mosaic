import { kvGet, kvSet } from './kv';
import { regionName } from './regions';
import { fold } from './util';

/* ---------- questions for MusicBrainz ----------
   It answers one a second, so they're asked one after another (first: ahead of any that are waiting), and one it was too busy for is
   asked again. */
type Job = { p: string; ok: (j: any) => void; no: (e: unknown) => void; n: number };
const Q: Job[] = [];
let last = 0,
  on = false;
export function mbGet(p: string, first = false): Promise<any> {
  return new Promise((ok, no) => {
    const j = { p, ok, no, n: 0 };
    if (first) Q.unshift(j);
    else Q.push(j);
    next();
  });
}
function next() {
  if (on || !Q.length) return;
  on = true;
  setTimeout(
    () => {
      const j = Q.shift()!;
      last = Date.now();
      fetch('https://musicbrainz.org/ws/2/' + j.p + '&fmt=json', {
        headers: { Accept: 'application/json', 'User-Agent': 'Mosaic/1.0 (https://mosaicmusic.freddiepeyy.workers.dev)' },
      })
        .then((r) => {
          if (!r.ok) throw r.status;
          return r.json();
        })
        .then(j.ok, (e) => {
          if (e !== 400 && e !== 404 && j.n++ < 2) {
            last = Date.now() + 1500;
            Q.unshift(j);
          } else j.no(e);
        })
        .then(() => {
          on = false;
          next();
        });
    },
    Math.max(0, last + 1100 - Date.now()),
  );
}

/* ---------- where artists are from (MusicBrainz: the town they started out in and their country) ----------
   Each is asked about once, then remembered on this phone ('' when nobody knows). */
const SHORT: Record<string, string> = { GB: 'UK', US: 'USA', AE: 'UAE' };
export function countryName(c: string) {
  return !c ? '' : SHORT[c] || regionName(c) || c;
}
// a place with its country's name in full, if all it has is the code (Sturge Town, JM: how the app used to keep them)
export function inFull(p: string) {
  return p.replace(/(^|, )([A-Z]{2})$/, (all, a, c) => (regionName(c) ? a + countryName(c) : all));
}
let MEM: Record<string, string> | null = null;
export function placesKnown() {
  if (MEM) return MEM;
  const m = (MEM = kvGet<Record<string, string>>('ln_loc', {}) || {});
  let old = false;
  Object.keys(m).forEach((k) => {
    const v = typeof m[k] === 'string' ? inFull(m[k]) : m[k];
    if (v !== m[k]) {
      m[k] = v;
      old = true;
    }
  });
  if (old) kvSet('ln_loc', m);
  return m;
}
// the names to ask about: the whole name (Earth, Wind & Fire), then the first of several (Prince, of Prince & The Revolution)
export function artistNames(a: unknown): string[] {
  const f = String(a ?? '')
    .replace(/["\\]/g, '')
    .trim();
  const p = f.split(/\s+(?:&|and|x|feat\.?|ft\.?|featuring|with)\s+|,\s*/i)[0].trim();
  return !f ? [] : p && fold(p) !== fold(f) ? [f, p] : [f];
}
// where someone's from: '' if it isn't known, null if it hasn't been asked yet
export function placeOf(a: unknown): string | null {
  const m = placesKnown();
  for (const n of artistNames(a)) {
    const v = m[fold(n)];
    if (typeof v !== 'string') return null;
    if (v) return v;
  }
  return '';
}
function put(n: string, a: any) {
  const city = a && a['begin-area'] && a['begin-area'].name,
    ctry = a ? (a.country ? countryName(a.country) : (a.area && a.area.name) || '') : '';
  const m = placesKnown();
  m[fold(n)] = city && ctry && fold(city) !== fold(ctry) ? city + ', ' + ctry : city || ctry || '';
  kvSet('ln_loc', m);
}

// whole: the name of several artists together
type Ask = { n: string; k: string; whole: boolean };
const going: Record<string, Promise<unknown> | undefined> = {};
// asks about any of these artists not known yet, fifteen names at a time; one that a full answer had no room for is asked about on its
// own. more: called each time some are in. It settles once they've all been tried
export function askPlaces(list: unknown[], more?: () => void, first = false): Promise<unknown> {
  const ask: Ask[] = [],
    wait: Promise<unknown>[] = [];
  list.forEach((a) => {
    if (placeOf(a) !== null) return;
    artistNames(a).forEach((n, i, ns) => {
      const k = fold(n);
      if (typeof placesKnown()[k] === 'string') return;
      const g = going[k];
      if (g) return void wait.push(g);
      if (!ask.some((x) => x.k === k)) ask.push({ n, k, whole: i < ns.length - 1 });
    });
  });
  for (let i = 0; i < ask.length; i += 15) wait.push(askSome(ask.slice(i, i + 15), more, first));
  return Promise.all(wait.map((p) => p.then(() => {}, () => {})));
}
function askSome(l: Ask[], more?: () => void, first = false): Promise<unknown> {
  const one = l.length === 1;
  const p = mbGet('artist/?limit=' + (one ? 10 : 100) + '&query=' + encodeURIComponent(l.map((x) => 'artist:"' + x.n + '"').join(' OR ')), first).then((j) => {
    const got: any[] = j.artists || [],
      by: Record<string, any> = {},
      left: Ask[] = [];
    got.forEach((a) => {
      const k = fold(a.name);
      if (!by[k] && (!one || +a.score >= 90)) by[k] = a;
    });
    // (fewer than it could have sent: that's everyone there is, so a name that isn't there isn't anywhere. Nor is the whole name of
    // several artists, which would have come before any of theirs)
    l.forEach((x) => {
      if (by[x.k] || one || x.whole || got.length < 100) put(x.n, by[x.k]);
      else left.push(x);
    });
    more?.();
    return Promise.all(left.map((x) => askSome([x], more, first).then(() => {}, () => {})));
  });
  l.forEach((x) => (going[x.k] = p));
  const off = () => l.forEach((x) => going[x.k] === p && delete going[x.k]);
  p.then(off, off);
  return p;
}

// the words a place can be found by: what it's called here, and what else people call it
const ALSO: Record<string, string> = {
  uk: 'united kingdom great britain',
  usa: 'us united states of america',
  uae: 'united arab emirates',
  netherlands: 'holland',
  england: 'uk united kingdom great britain',
  scotland: 'uk united kingdom great britain',
  wales: 'uk united kingdom great britain',
};
export function placeWords(p: string | null) {
  if (!p) return '';
  const f = fold(p),
    c = f.split(', ').pop() || '';
  const nation =
    c !== 'uk' || f === c
      ? ''
      : /^(glasgow|edinburgh|aberdeen|dundee|inverness|perth|stirling|paisley|east kilbride|motherwell|dunfermline)\b/.test(f)
        ? ' scotland'
        : /^(cardiff|swansea|newport|merthyr|pontypridd|blackwood|wrexham|bangor)\b/.test(f)
          ? ' wales'
          : /^(belfast|derry|londonderry|lisburn|omagh)\b/.test(f)
            ? ' northern ireland'
            : ' england';
  return p + ' ' + (ALSO[c] || '') + nation;
}
