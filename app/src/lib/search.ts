import { kvGet } from './kv';
import { S, gKey, type Review, type SongRef } from './store';
import { fold, okArt, reEsc, upArt } from './util';

// Search, as on the website: songs, albums and artists from Apple's catalogue; reviews on Mosaic (a song's own reviews when you
// searched its name, slips in spelling let off, then reviews that mention the words); profiles; and artists from a place (MusicBrainz).

export type Hit = SongRef & { thumb: string; album: string };
export type Res = { songs: Hit[] | null; albums: Hit[] | null; artists: { name: string; genre: string }[] | null };

export async function searchItunes(q: string): Promise<Res> {
  const base = 'https://itunes.apple.com/search?media=music&limit=20&term=' + encodeURIComponent(q);
  const r = await Promise.all(
    ['song', 'album', 'musicArtist'].map((en) =>
      fetch(base + '&entity=' + en)
        .then((x) => {
          if (!x.ok) throw 0;
          return x.json();
        })
        .then((j: any) => (j.results || []) as any[])
        .catch(() => null),
    ),
  );
  const th = (t: any) => (okArt(t.artworkUrl60) ? t.artworkUrl60 : t.artworkUrl100);
  return {
    songs:
      r[0] &&
      r[0]
        .filter((t) => t.trackName && t.artistName && okArt(t.artworkUrl100))
        .map((t) => ({ title: t.trackName, artist: t.artistName, album: t.collectionName || '', art: upArt(t.artworkUrl100), thumb: th(t), tid: t.trackId, type: 'Song' as const })),
    albums:
      r[1] &&
      r[1]
        .filter((t) => t.collectionName && t.artistName && okArt(t.artworkUrl100))
        .map((t) => ({ title: t.collectionName, artist: t.artistName, album: (t.releaseDate || '').slice(0, 4), art: upArt(t.artworkUrl100), thumb: th(t), tid: t.collectionId, type: 'Album' as const })),
    artists: r[2] && r[2].filter((t) => t.artistName).map((t) => ({ name: t.artistName, genre: t.primaryGenreName || '' })),
  };
}

/* ---------- reviews: when what you searched is a song or album's name, that song's reviews first. Slips in spelling are let off
   ("loose yourself to dance" finds Lose Yourself to Dance) and the artist's name can be in there too ---------- */
function stoks(t: string) {
  return fold(t)
    .replace(/['’`]/g, '')
    .replace(/&/g, ' and ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}
function slev(a: string, b: string, mx: number) {
  if (Math.abs(a.length - b.length) > mx) return mx + 1;
  let pp: number[] | null = null,
    p: number[] = [];
  for (let j = 0; j <= b.length; j++) p[j] = j;
  for (let i = 1; i <= a.length; i++) {
    const q = [i];
    let lo = i;
    for (let j = 1; j <= b.length; j++) {
      let c = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (pp && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c = Math.min(c, pp[j - 2] + 1);
      q[j] = c;
      if (c < lo) lo = c;
    }
    pp = p;
    p = q;
    if (lo > mx) return mx + 1;
  }
  return p[b.length];
}
// two words the same, give or take a typo: never the first letter, and a four-letter word only a letter added or dropped
function stokEq(q: string, t: string, last: boolean) {
  if (q === t) return true;
  if (last && q.length >= 3 && t.indexOf(q) === 0) return true;
  const n = Math.min(q.length, t.length);
  if (n < 4 || q[0] !== t[0] || (n === 4 && q.length === t.length)) return false;
  const mx = n >= 8 ? 2 : 1;
  return slev(q, t, mx) <= mx;
}
function songMatch(qt: string[], r: Review) {
  const full = stoks(r.title);
  let base = stoks(String(r.title).replace(/\s*[([][^)\]]*[)\]]/g, ' ').replace(/\s+[-–—]\s+.*$/, ''));
  const ar = stoks(r.artist),
    hit: number[] = [];
  let th = 0;
  if (!base.length) base = full;
  if (!base.length) return 0;
  for (let i = 0; i < qt.length; i++) {
    let ok = false;
    for (let j = 0; j < base.length; j++)
      if (!hit[j] && stokEq(qt[i], base[j], i === qt.length - 1)) {
        hit[j] = 1;
        th++;
        ok = true;
        break;
      }
    if (!ok) for (let j = 0; j < full.length && !ok; j++) ok = stokEq(qt[i], full[j], i === qt.length - 1);
    if (!ok) for (let j = 0; j < ar.length && !ok; j++) ok = stokEq(qt[i], ar[j], i === qt.length - 1);
    if (!ok) return 0;
  }
  return th && th / base.length >= 0.5 ? th / base.length : 0;
}
function byNew(a: Review, b: Review) {
  return a.date < b.date ? 1 : a.date > b.date ? -1 : (+b.id || 0) - (+a.id || 0);
}
export function searchReviews(q: string) {
  const w = q.trim();
  const re = new RegExp('(^|[^\\p{L}\\p{N}])(' + reEsc(w) + ')', 'iu');
  const all = S.reviews.filter((r) => !r.via),
    qt = stoks(w),
    grp: Record<string, { sc: number; l: Review[] }> = {},
    ord: string[] = [],
    seen: Record<string, 1> = {};
  if (qt.length)
    all.forEach((r) => {
      const g = gKey(r);
      if (!grp[g]) {
        grp[g] = { sc: songMatch(qt, r), l: [] };
        if (grp[g].sc) ord.push(g);
      }
      if (grp[g].sc) grp[g].l.push(r);
    });
  const groups = ord
    .sort((a, b) => grp[b].sc - grp[a].sc || grp[b].l.length - grp[a].l.length)
    .slice(0, 6)
    .map((g) => {
      const l = grp[g].l.sort(byNew);
      l.forEach((r) => (seen[r.id] = 1));
      return l;
    });
  const mentions = all.filter((r) => !seen[r.id] && r.text && re.test(String(r.text))).sort(byNew);
  return { groups, mentions, re };
}
// a short piece of a review around the first mention, with the mention marked
export function snippet(t: string, re: RegExp): { pre: string; hit: string; post: string } {
  const m = re.exec(t);
  if (!m) return { pre: t.slice(0, 140), hit: '', post: '' };
  const a = m.index + m[1].length,
    b = a + m[2].length,
    st = Math.max(0, a - 32),
    en = Math.min(t.length, b + 90);
  return { pre: (st > 0 ? '…' : '') + t.slice(st, a), hit: t.slice(a, b), post: t.slice(b, en) + (en < t.length ? '…' : '') };
}

/* ---------- the Location point: artists from a place (MusicBrainz: where they're based or where they started). The ones logged on
   Mosaic come first, then the best known (the most tagged) ---------- */
export type Loc = { name: string; place: string; tag: string; pop: number; n: number };
const LOCS: Record<string, Promise<Loc[] | null>> = {};
export function locSearch(q: string): Promise<Loc[] | null> {
  const key = fold(q);
  const had = LOCS[key] as Promise<Loc[] | null> | undefined;
  if (had) return had;
  const qq = q.replace(/["\\]/g, '');
  const p = fetch(
    'https://musicbrainz.org/ws/2/artist/?query=' + encodeURIComponent('area:"' + qq + '" OR beginarea:"' + qq + '"') + '&fmt=json&limit=100',
    { headers: { Accept: 'application/json', 'User-Agent': 'Mosaic/1.0 (https://mosaicmusic.freddiepeyy.workers.dev)' } },
  )
    .then((r) => {
      if (!r.ok) throw 0;
      return r.json();
    })
    .then((j: any) => {
      const cnt: Record<string, number> = {},
        nm: Record<string, string> = {};
      S.reviews.forEach((r) => {
        if (r.via) return;
        const k = fold(r.artist);
        cnt[k] = (cnt[k] || 0) + 1;
        nm[k] = nm[k] || r.artist;
      });
      const seen: Record<string, 1> = {};
      let list: Loc[] = (j.artists || []).map((a: any) => {
        const ar = (a.area && a.area.name) || '',
          ba = (a['begin-area'] && a['begin-area'].name) || '',
          tg = (a.tags || []).slice().sort((x: any, y: any) => (y.count || 0) - (x.count || 0));
        return {
          name: String(a.name || ''),
          place: fold(ba).indexOf(key) > -1 ? ba : fold(ar).indexOf(key) > -1 ? ar : '',
          tag: tg[0] && tg[0].count > 0 ? tg[0].name : '',
          pop: tg.reduce((t: number, x: any) => t + (+x.count || 0), 0),
          n: cnt[fold(a.name)] || 0,
        };
      });
      const mem = kvGet<Record<string, string>>('ln_loc', {}) || {};
      Object.keys(cnt).forEach((k) => {
        const l = mem[k];
        if (typeof l === 'string' && fold(l).indexOf(key) > -1) list.push({ name: nm[k], place: l, tag: '', pop: 1e6, n: cnt[k] });
      });
      list = list
        .filter((a) => {
          const k = fold(a.name);
          if (!a.name || !a.place || seen[k]) return false;
          seen[k] = 1;
          return true;
        })
        .sort((a, b) => b.n - a.n || b.pop - a.pop)
        .slice(0, 30);
      return list;
    })
    .catch(() => {
      delete LOCS[key];
      return null;
    });
  LOCS[key] = p;
  return p;
}
