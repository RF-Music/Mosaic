import { useEffect, useReducer } from 'react';

import { kvGet, kvSet } from './kv';
import { byName } from './preview';
import { infoKey, type SongRef } from './store';
import { supabase } from './supabase';
import { fold, okId } from './util';

// A song's or album's details, as the website shows them on the back of a cover and on its page: the album, when it came out,
// where the artist is from (MusicBrainz), the length, the BPM (Mosaic's track-info function) and, for an album, its tracks.
// Each is looked up once and kept while the app is open.

export type Info = {
  busy?: boolean;
  failed?: boolean;
  year?: string;
  rel?: string;
  genre?: string;
  album?: string;
  albumId?: string;
  albumArtist?: string;
  count?: number;
  tracks?: { n: number; d: number; title: string; ms: number }[];
  ms?: number;
  bpm?: number | null;
  bpmBusy?: boolean;
  loc?: string;
  locBusy?: boolean;
  p?: Promise<void>;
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
export function fmtRel(o: Info) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(o.rel || '');
  return m ? MON[+m[2] - 1] + ' ' + m[1] : o.year || '';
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
// an album's running time in minutes (72 min): short enough to fit any back of a cover at its one size
export function fmtTotal(ms?: number) {
  if (!ms) return '';
  return Math.round(ms / 60000) + ' min';
}
// a day, short enough for the same small spaces: 14 Dec this year, Sep 2025 before then
export function fmtDay(d: unknown) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(okDate(d));
  if (!m) return '';
  return +m[1] === new Date().getFullYear() ? +m[3] + ' ' + MON[+m[2] - 1] : MON[+m[2] - 1] + ' ' + m[1];
}

async function rows(u: string): Promise<any[]> {
  const x = await fetch(u);
  if (!x.ok) throw new Error('bad');
  const j = await x.json();
  return Array.isArray(j?.results) ? j.results : [];
}

async function itunesInfo(s: SongRef): Promise<Info> {
  const alb = s.type === 'Album';
  let id = okId(s.tid);
  if (!id) {
    const low = (v: unknown) => String(v || '').toLowerCase();
    const hit = (
      await rows(
        'https://itunes.apple.com/search?media=music&limit=10&entity=' + (alb ? 'album' : 'song') + '&term=' + encodeURIComponent(s.title + ' ' + s.artist),
      )
    ).find((r) => low(alb ? r.collectionName : r.trackName) === low(s.title) && low(r.artistName) === low(s.artist));
    id = hit ? okId(alb ? hit.collectionId : hit.trackId) : '';
    if (!id) return {};
  }
  const rs = await rows('https://itunes.apple.com/lookup?id=' + id + (alb ? '&entity=song&limit=200' : ''));
  if (alb) {
    const col = rs.find((r) => r.wrapperType === 'collection'),
      tr = rs.filter((r) => r.wrapperType === 'track' && r.kind === 'song');
    if (!col && !tr.length) return {};
    const tracks = tr
      .map((t) => ({ n: +t.trackNumber || 0, d: +t.discNumber || 1, title: String(t.trackName || ''), ms: okMs(t.trackTimeMillis) }))
      .filter((t) => t.title)
      .sort((a, b) => a.d - b.d || a.n - b.n);
    return {
      year: okYear(col && col.releaseDate),
      rel: okDate(col && col.releaseDate),
      genre: String((col && col.primaryGenreName) || ''),
      album: String((col && col.collectionName) || s.title),
      count: (col && +col.trackCount) || tracks.length,
      tracks,
      ms: tracks.length && tracks.every((t) => t.ms) ? tracks.reduce((a, t) => a + t.ms, 0) : 0,
    };
  }
  // (a song whose id Apple no longer has is found again by name, as its preview is)
  const t0 = rs.find((r) => r.wrapperType === 'track') ?? (await byName(s).catch(() => undefined));
  if (!t0) return {};
  return {
    year: okYear(t0.releaseDate),
    rel: okDate(t0.releaseDate),
    genre: String(t0.primaryGenreName || ''),
    album: String(t0.collectionName || ''),
    albumId: okId(t0.collectionId),
    albumArtist: String(t0.collectionArtistName || t0.artistName || ''),
    ms: okMs(t0.trackTimeMillis),
  };
}

async function fetchBpm(s: SongRef, ms?: number) {
  const r = await supabase.functions.invoke('track-info', { body: { title: s.title, artist: s.artist, ms: ms || 0 } });
  if (r.error || !r.data) return null;
  const b = Math.round(Number((r.data as any).bpm));
  return b >= 40 && b <= 260 ? b : null;
}

// where the artist is from (MusicBrainz: the town they started out in and their country), looked up once per artist and remembered
const LOCX: Record<string, string> = { GB: 'UK', US: 'USA', AE: 'UAE' };
function locName(c: string) {
  if (!c) return '';
  if (LOCX[c]) return LOCX[c];
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(c) || c;
  } catch {
    return c;
  }
}
function loadLoc(s: SongRef, o: Info) {
  if (o.loc != null || o.locBusy) return;
  const who = String(s.artist || '')
    .split(/\s+(?:&|and|x|feat\.?|ft\.?|featuring|with)\s+|,\s*/i)[0]
    .trim();
  const key = fold(who),
    mem = kvGet<Record<string, string>>('ln_loc', {}) || {};
  if (!who) {
    o.loc = '';
    return;
  }
  if (typeof mem[key] === 'string') {
    o.loc = mem[key];
    return;
  }
  o.locBusy = true;
  fetch('https://musicbrainz.org/ws/2/artist/?query=' + encodeURIComponent('artist:"' + who.replace(/"/g, '') + '"') + '&fmt=json&limit=5', {
    headers: { Accept: 'application/json', 'User-Agent': 'Mosaic/1.0 (https://mosaicmusic.freddiepeyy.workers.dev)' },
  })
    .then((x) => {
      if (!x.ok) throw 0;
      return x.json();
    })
    .then((j: any) => {
      const a = (j.artists || []).find((x: any) => +x.score >= 90 && fold(x.name) === key),
        city = a && a['begin-area'] && a['begin-area'].name,
        ctry = a ? (a.country ? locName(a.country) : (a.area && a.area.name) || '') : '';
      o.loc = city && ctry && fold(city) !== fold(ctry) ? city + ', ' + ctry : city || ctry || '';
      mem[key] = o.loc!;
      kvSet('ln_loc', mem);
    })
    .catch(() => {
      o.loc = '';
    })
    .then(() => {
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
  o = INFO[k] = { busy: true, bpmBusy: false };
  o.p = (async () => {
    try {
      Object.assign(o, await itunesInfo(s));
    } catch {
      o.failed = true;
    }
    o.busy = false;
    const want = s.type === 'Song' && !o.failed;
    o.bpmBusy = want;
    paint();
    if (!want) return;
    try {
      o.bpm = await fetchBpm(s, o.ms);
    } catch {
      o.bpm = null;
    }
    o.bpmBusy = false;
    paint();
  })();
  loadLoc(s, o);
  return o;
}

// a screen showing a song's details redraws as they arrive
export function useInfo(s: SongRef | null | undefined, on = true): Info | null {
  const [, bump] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    subs.add(bump);
    return () => {
      subs.delete(bump);
    };
  }, []);
  if (!s || !on) return null;
  return getInfo(s);
}
