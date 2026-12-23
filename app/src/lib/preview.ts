import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { useSyncExternalStore } from 'react';

import { kvGet, kvSet } from './kv';
import type { SongRef } from './store';
import { fold, okId } from './util';

// Previews: Apple's 30-second preview of a song (for an album, the reviewer's favourite track if they rated tracks, otherwise the
// first), and its Apple Music link. Each is looked up once and kept while the app is open. Songs are looked up by the Apple id they
// were logged with; Apple sometimes takes a release down (and often puts it back up under a new id), so when an id finds nothing the
// song is looked for again by name before giving up on it.

export type Preview = { url: string; link: string; track: string; bad?: boolean };
type PSong = SongRef & { tracks?: { t: string; r: number }[] | null };

function okPrev(u: unknown) {
  const s = String(u ?? '');
  return /^https:\/\/[a-z0-9.-]+\.(apple\.com|mzstatic\.com)\/[^\s"'<>]+$/i.test(s) ? s : '';
}
function okLink(u: unknown) {
  const s = String(u ?? '');
  return /^https:\/\/(music|itunes|geo\.music)\.apple\.com\/[^\s"'<>]+$/i.test(s) ? s : '';
}
function key(s: PSong) {
  return s.type + '|' + (okId(s.tid) ? String(s.tid) : s.title.toLowerCase() + '|' + s.artist.toLowerCase());
}
async function itunes(u: string): Promise<any[]> {
  const res = await fetch(u);
  if (!res.ok) throw new Error('bad');
  const j = await res.json();
  return Array.isArray(j?.results) ? j.results : [];
}

// null: looked up along with lots of others and not there, so it's looked for on its own once it's wanted
const PREV = new Map<string, Promise<Preview | null>>();
const NONE: Preview = { url: '', link: '', track: '' };
// ids Apple no longer has
const GONE = new Set<string>();

/* ---------- finding a song (or album) again by name ---------- */
const low = (v: unknown) => String(v ?? '').toLowerCase();
// capitals, accents and punctuation don't matter, nor does a "2015 Remaster" tag. Remix, live and the like do, so the wrong version
// never plays
function plain(v: unknown) {
  return fold(v)
    .replace(/\s*(?:[([]|[-–—]\s)[^()[\]]*\bremaster(?:ed)?\b[^()[\]]*[)\]]?/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
const same = (a: unknown, b: unknown) => low(a) === low(b) || (!!plain(a) && plain(a) === plain(b));

const NAMED = new Map<string, Promise<any>>();
export function byName(s: SongRef): Promise<any> {
  const k = key(s);
  const had = NAMED.get(k);
  if (had) return had;
  const p = hunt(s).catch((e) => {
    NAMED.delete(k);
    throw e;
  });
  NAMED.set(k, p);
  return p;
}
// Apple's US shop (the one everything's looked up in), then the UK's. One with a preview if there is one
async function hunt(s: SongRef) {
  const alb = s.type === 'Album';
  let any = false,
    spare: any;
  for (const cc of ['us', 'gb']) {
    const rows = await itunes(
      `https://itunes.apple.com/search?media=music&country=${cc}&limit=25&entity=${alb ? 'album' : 'song'}&term=${encodeURIComponent(s.title + ' ' + s.artist)}`,
    );
    if (rows.length) any = true;
    const name = (x: any) => (alb ? x.collectionName : x.trackName);
    const fit = rows
      .filter((x) => same(name(x), s.title) && same(x.artistName, s.artist))
      .sort((a, b) => Number(low(name(b)) === low(s.title)) - Number(low(name(a)) === low(s.title)));
    const hit = alb ? fit[0] : fit.find((x) => okPrev(x.previewUrl));
    if (hit) return hit;
    spare = spare ?? fit[0];
  }
  // nothing at all, not even near misses: that's also what Apple sends when it's asked for too much at once, so it doesn't count as
  // a no, and it's asked again next time
  if (!any) throw new Error('blank');
  return spare;
}

export function prevFor(s: PSong): Promise<Preview> {
  const k = key(s);
  const had = PREV.get(k);
  if (had) return had.then((p) => p ?? prevFor(s));
  const p = look(s).catch((): Preview => {
    PREV.delete(k);
    return { ...NONE, bad: true };
  });
  PREV.set(k, p);
  return p;
}
async function look(s: PSong): Promise<Preview> {
  let id = okId(s.tid);
  if (s.type !== 'Album') {
    const was = id && !GONE.has(id) ? (await itunes(`https://itunes.apple.com/lookup?id=${id}`)).find((x) => x.wrapperType === 'track') : undefined;
    const t = was && okPrev(was.previewUrl) ? was : ((await byName(s)) ?? was);
    return { url: t ? okPrev(t.previewUrl) : '', link: t ? okLink(t.trackViewUrl) : '', track: '' };
  }
  let rows = id ? await itunes(`https://itunes.apple.com/lookup?id=${id}&entity=song&limit=200`) : [];
  if (!rows.length) {
    const hit = await byName(s);
    id = okId(hit?.collectionId);
    if (!id) return NONE;
    rows = await itunes(`https://itunes.apple.com/lookup?id=${id}&entity=song&limit=200${hit.country === 'GBR' ? '&country=gb' : ''}`);
  }
  const col = rows.find((x) => x.wrapperType === 'collection');
  const tr = rows
    .filter((x) => x.wrapperType === 'track' && okPrev(x.previewUrl))
    .sort((a, b) => (a.discNumber || 1) - (b.discNumber || 1) || (a.trackNumber || 0) - (b.trackNumber || 0));
  const fav = [...(s.tracks || [])].sort((a, b) => b.r - a.r)[0];
  const t2 = (fav ? tr.find((x) => low(x.trackName) === low(fav.t)) : undefined) ?? tr[0];
  return {
    url: t2 ? okPrev(t2.previewUrl) : '',
    link: okLink(col?.collectionViewUrl) || (t2 ? okLink(t2.trackViewUrl) : ''),
    track: t2 ? String(t2.trackName ?? '') : '',
  };
}

// songs with an iTunes id are looked up many at a time, so swiping fast through Listen doesn't run into Apple's limits. Any that
// aren't there wait until you get to them, rather than all being looked for at once
export function prefetchPrev(list: PSong[]) {
  const ids: string[] = [];
  const by = new Map<string, PSong>();
  for (const s of list) {
    const id = okId(s.tid);
    if (s.type !== 'Song' || !id || PREV.has(key(s)) || by.has(id)) continue;
    ids.push(id);
    by.set(id, s);
  }
  const some = ids.slice(0, 100);
  if (!some.length) return;
  const req = itunes(`https://itunes.apple.com/lookup?id=${some.join(',')}`);
  for (const id of some) {
    const k = key(by.get(id) as PSong);
    PREV.set(
      k,
      req.then(
        (rows) => {
          const t = rows.find((x) => x.wrapperType === 'track' && String(x.trackId) === id);
          if (t && okPrev(t.previewUrl)) return { url: okPrev(t.previewUrl), link: okLink(t.trackViewUrl), track: '' };
          PREV.delete(k);
          // the others were there and this one wasn't, so it's gone (when none are, Apple just didn't answer)
          if (rows.length && !t) GONE.add(id);
          return null;
        },
        () => {
          PREV.delete(k);
          return null;
        },
      ),
    );
  }
}

// how long previews play: 15 seconds unless you've chosen the whole 30 (Listen's 15s / 30s switch), kept on this phone
export function pvLong() {
  return !!kvGet<boolean>('ln_pv30', false);
}
export function setPvLong(on: boolean) {
  kvSet('ln_pv30', on);
  PV.long = on;
}

/* ---------- the ears' player: a tap on a review's ear plays its song (the 15 seconds its reviewer picked for Listen, or the whole
   30 if you've picked that in Listen), once through; a tap again stops it. Only one plays at a time, and it stops when Listen or
   the Log page's player starts, or when what its ear belongs to is no longer on screen ---------- */
export const PV = { key: null as string | null, busy: null as string | null, long: false };
let player: AudioPlayer | null = null;
let stopAt = 0;
let timer: ReturnType<typeof setInterval> | null = null;

/* ---------- a preview started from an ear plays only while what the ear belongs to is still on screen: a review's card (scroll it
   away, swipe to another page, open a page over it or close it, and the song stops), or a song's own page or Song of the Day.
   Every ear says how to tell; while one plays, they're asked three times a second, and once none of them has been on screen for
   two asks running (so a jolt mid-scroll doesn't cut it off), it stops ---------- */
type Seen = () => boolean | Promise<boolean>;
const SEEN = new Map<string, Set<Seen>>();
export function seenBy(k: string, f: Seen) {
  const set = SEEN.get(k) ?? new Set<Seen>();
  SEEN.set(k, set);
  set.add(f);
  return () => {
    set.delete(f);
    if (!set.size && SEEN.get(k) === set) SEEN.delete(k);
  };
}
let eye: ReturnType<typeof setInterval> | null = null;
function unwatch() {
  if (eye) clearInterval(eye);
  eye = null;
}
function watch(k: string) {
  unwatch();
  let asking = false,
    misses = 0;
  eye = setInterval(() => {
    if (asking || (PV.key !== k && PV.busy !== k)) return;
    asking = true;
    Promise.all([...(SEEN.get(k) ?? [])].map((f) => Promise.resolve().then(f).catch(() => true))).then((rs) => {
      asking = false;
      if (PV.key !== k && PV.busy !== k) return;
      misses = rs.some(Boolean) ? 0 : misses + 1;
      if (misses >= 2) pvStop();
    });
  }, 300);
}
const subs = new Set<() => void>();
function bump() {
  subs.forEach((f) => f());
}
function sub(f: () => void) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}
// what one ear is up to: it redraws as its own song starts, loads or stops, and not for anyone else's
export function usePV(k: string): 'idle' | 'busy' | 'playing' {
  return useSyncExternalStore(sub, () => (PV.key === k ? 'playing' : PV.busy === k ? 'busy' : 'idle'));
}

export function pvStop() {
  if (timer) clearInterval(timer);
  timer = null;
  unwatch();
  if (player) {
    try {
      player.pause();
    } catch {}
  }
  if (PV.key || PV.busy) {
    PV.key = null;
    PV.busy = null;
    bump();
  }
}

// fade: the song comes in quietly and swells (Song of the Day's intro starts it under the flipping covers). seen: started from an
// ear, so it plays only while what the ear belongs to is on screen
export async function pvToggle(k: string, s: PSong, clip?: number | null, fade?: boolean, seen?: boolean) {
  if (PV.key === k || PV.busy === k) {
    pvStop();
    return;
  }
  pvStop();
  PV.busy = k;
  bump();
  if (seen) watch(k);
  const p = await prevFor(s);
  if (PV.busy !== k) return;
  if (!p.url) {
    PV.busy = null;
    unwatch();
    bump();
    return;
  }
  try {
    await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'doNotMix' });
  } catch {}
  if (!player) player = createAudioPlayer(null, { updateInterval: 250 });
  const long = pvLong();
  const st = !long && s.type === 'Song' && clip != null ? clip : 0;
  stopAt = long ? 0 : st + 15;
  player.replace({ uri: p.url });
  PV.busy = null;
  PV.key = k;
  bump();
  const pl = player;
  let started = false;
  timer = setInterval(() => {
    if (PV.key !== k) return;
    try {
      if (!started && pl.isLoaded) {
        started = true;
        try {
          pl.volume = fade ? 0 : 1;
        } catch {}
        if (fade) {
          const vf = setInterval(() => {
            try {
              if (PV.key !== k) return clearInterval(vf);
              pl.volume = Math.min(1, pl.volume + 0.05);
              if (pl.volume >= 1) clearInterval(vf);
            } catch {
              clearInterval(vf);
            }
          }, 60);
        }
        if (st > 0) pl.seekTo(st).then(() => pl.play(), () => pl.play());
        else pl.play();
        return;
      }
      if (started && ((stopAt && pl.currentTime >= stopAt - 0.05) || (pl.duration > 0 && pl.currentTime >= pl.duration - 0.1 && !pl.playing))) pvStop();
    } catch {}
  }, 150);
}
