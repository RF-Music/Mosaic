import { useEffect, useReducer } from 'react';

import { askPlaces, placeOf } from './places';
import { byName } from './preview';
import { season } from './season';
import { infoKey, type SongRef } from './store';
import { okId } from './util';

// A song's details, as the back of its cover shows them: when it came out, how long it is and where the artist is from. Each is looked
// up once and kept while the app is open.

export type Info = {
  busy?: boolean;
  failed?: boolean;
  year?: string;
  rel?: string;
  ms?: number;
  loc?: string;
  locBusy?: boolean;
};

const INFO: Record<string, Info> = {};
const subs = new Set<() => void>();
function paint() {
  subs.forEach((f) => f());
}

export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function okYear(d: unknown) {
  const y = String(d || '').slice(0, 4);
  return /^\d{4}$/.test(y) ? y : '';
}
export function okDate(d: unknown) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || ''));
  return m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31 ? m[1] + '-' + m[2] + '-' + m[3] : '';
}
function okMs(n: unknown) {
  const v = Number(n);
  return Number.isFinite(v) && v >= 1000 && v <= 36e6 ? Math.round(v) : 0;
}
// when it came out: Autumn 2016, or just the year if that's all that's known
export function fmtRel(o: Info) {
  return season(o.rel) || o.year || '';
}
export function fmtLen(ms?: number) {
  if (!ms) return '';
  const s = Math.round(ms / 1000),
    h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    r = s % 60,
    z = (n: number) => String(n).padStart(2, '0');
  return h ? h + ':' + z(m) + ':' + z(r) : m + ':' + z(r);
}
// a day, short enough for the back of any cover: 14 Dec this year, Autumn 2025 before then
export function fmtDay(d: unknown) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(okDate(d));
  if (!m) return '';
  return +m[1] === new Date().getFullYear() ? +m[3] + ' ' + MON[+m[2] - 1] : season(m[0]);
}

async function rows(u: string): Promise<any[]> {
  const x = await fetch(u);
  if (!x.ok) throw new Error('bad');
  const j = await x.json();
  return Array.isArray(j?.results) ? j.results : [];
}

// what Apple knows about a song
export async function songDetails(s: SongRef): Promise<Pick<Info, 'year' | 'rel' | 'ms'>> {
  let id = okId(s.tid);
  if (!id) {
    const low = (v: unknown) => String(v || '').toLowerCase();
    const hit = (await rows('https://itunes.apple.com/search?media=music&limit=10&entity=song&term=' + encodeURIComponent(s.title + ' ' + s.artist))).find(
      (r) => low(r.trackName) === low(s.title) && low(r.artistName) === low(s.artist),
    );
    id = hit ? okId(hit.trackId) : '';
    if (!id) return {};
  }
  const rs = await rows('https://itunes.apple.com/lookup?id=' + id);
  // (a song whose id Apple no longer has is found again by name, as its preview is)
  const t = rs.find((r) => r.wrapperType === 'track') ?? (await byName(s).catch(() => undefined));
  return t ? { year: okYear(t.releaseDate), rel: okDate(t.releaseDate), ms: okMs(t.trackTimeMillis) } : {};
}

function loadLoc(s: SongRef, o: Info) {
  if (o.loc != null || o.locBusy) return;
  const l = placeOf(s.artist);
  if (l !== null) {
    o.loc = l;
    return;
  }
  o.locBusy = true;
  askPlaces([s.artist], undefined, true).then(() => {
    o.loc = placeOf(s.artist) || '';
    o.locBusy = false;
    paint();
  });
}

export function getInfo(s: SongRef): Info {
  const k = infoKey(s);
  let o = INFO[k];
  if (o && !o.failed) {
    loadLoc(s, o);
    return o;
  }
  o = INFO[k] = { busy: true };
  songDetails(s)
    .then(
      (x) => Object.assign(o, x),
      () => {
        o.failed = true;
      },
    )
    .then(() => {
      o.busy = false;
      paint();
    });
  loadLoc(s, o);
  return o;
}

// a screen showing a song's details redraws as they arrive
export function useInfo(s: SongRef | null | undefined): Info | null {
  const [, bump] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    subs.add(bump);
    return () => {
      subs.delete(bump);
    };
  }, []);
  return s ? getInfo(s) : null;
}
