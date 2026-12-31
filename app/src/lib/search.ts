import { tidy } from './find';
import { askPlaces, mbGet, placeOf, placeWords } from './places';
import { regionCode } from './regions';
import { S, gKey, type Review, type SongRef } from './store';
import { fold, okArt, reEsc, upArt } from './util';

// Search, as on the website: songs and artists from Apple's catalogue; reviews on Mosaic (a song's own reviews when you
// searched its name, slips in spelling let off, then reviews that mention the words); profiles; and songs from a place.

// n: how many reviews it has on Mosaic (for songs from a place)
export type Hit = SongRef & { thumb: string; album: string; n?: number };
export type Res = { songs: Hit[] | null; artists: { name: string; genre: string }[] | null };

// one of Apple's songs, as a search result
const hitFrom = (t: any): Hit => ({
  title: t.trackName,
  artist: t.artistName,
  album: t.collectionName || '',
  art: upArt(t.artworkUrl100),
  thumb: okArt(t.artworkUrl60) ? t.artworkUrl60 : t.artworkUrl100,
  tid: t.trackId,
  type: 'Song',
});

export async function searchItunes(q: string): Promise<Res> {
  const base = 'https://itunes.apple.com/search?media=music&limit=20&term=' + encodeURIComponent(q);
  const r = await Promise.all(
    ['song', 'musicArtist'].map((en) =>
      fetch(base + '&entity=' + en)
        .then((x) => {
          if (!x.ok) throw 0;
          return x.json();
        })
        .then((j: any) => (j.results || []) as any[])
        .catch(() => null),
    ),
  );
  return {
    songs:
      r[0] &&
      r[0]
        .filter((t) => t.trackName && t.artistName && okArt(t.artworkUrl100))
        .map(hitFrom),
    artists: r[1] && r[1].filter((t) => t.artistName).map((t) => ({ name: t.artistName, genre: t.primaryGenreName || '' })),
  };
}

/* ---------- reviews: when what you searched is a song's name, that song's reviews first. Slips in spelling are let off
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

/* ---------- the Location point: songs from a place ----------
   The ones on Mosaic come first (most felt first), by artists known to be from there; then the best known songs of the place's best known
   artists, eight artists at a time. MusicBrainz says who's from a place (where they're based, or where they started), and Apple which of
   an artist's songs people play most. Each place is asked about once. (The website does the same) */
type Who = { term: string; names: string[]; pop: number };
export type Place = {
  q: string;
  // the songs so far, and how many of them, at the top, are on Mosaic
  list: Hit[];
  nm: number;
  // the artists still to go
  who: Who[];
  // what's in the list already, and who's from there
  has: Set<string>;
  is: Set<string>;
  bad: boolean;
  more: Promise<void> | null;
};
const PLACES: Record<string, Promise<Place | null> | undefined> = {};
const built: Place[] = [];

// whether a place (Barcelona, Spain) is in, or is, the one that was searched
const isIn = (p: string, q: string) => (' ' + tidy(placeWords(p)) + ' ').includes(' ' + tidy(q) + ' ');
// everyone a song's credited to: together, then one by one
const credited = (a: unknown) =>
  [String(a ?? ''), ...String(a ?? '').split(/\s+(?:&|and|x|y|con|feat\.?|ft\.?|featuring|with)\s+|\s*,\s*/i)].map((x) => fold(x).trim()).filter(Boolean);

// null if it couldn't be looked up just now
export function songsFrom(q: string): Promise<Place | null> {
  const key = fold(q),
    had = PLACES[key];
  if (had) return had;
  const qq = q.replace(/["\\]/g, ''),
    cc = regionCode(q);
  const p = mbGet('artist/?limit=100&query=' + encodeURIComponent(`area:"${qq}" OR beginarea:"${qq}"` + (cc ? ` OR country:${cc}` : '')), true)
    .then(async (j: any) => {
      const o: Place = { q, list: [], nm: 0, who: [], has: new Set(), is: new Set(), bad: false, more: null };
      ((j.artists || []) as any[]).forEach((a) => {
        const n = String(a.name || ''),
          k = fold(n),
          also = ((a.aliases || []) as any[]).filter((x) => x && x.name),
          en = also.find((x) => x.locale === 'en');
        if (!n || o.is.has(k)) return;
        o.is.add(k);
        const tags = ((a.tags || []) as any[]).slice().sort((x, y) => (y.count || 0) - (x.count || 0));
        const pop = tags.reduce((t, x) => t + (+x.count || 0), 0),
          classical = tags.slice(0, 2).some((x) => /classical|composer|opera|baroque|orchestra|choral/.test(String(x.name)));
        // (a name in another alphabet is looked for by its English one too; and pop songs come before études)
        o.who.push({ term: /[a-z]/i.test(k) || !en ? n : en.name, names: [k, ...also.map((x) => fold(x.name))], pop: classical ? pop * 0.3 : pop });
      });
      o.who = o.who.sort((a, b) => b.pop - a.pop).slice(0, 48);
      onMosaic(o);
      await moreFrom(o);
      if (o.list.length < 12 && o.who.length && !o.bad) await moreFrom(o);
      if (o.bad && !o.list.length) throw new Error('songs');
      built.push(o);
      return o;
    })
    .catch(() => {
      delete PLACES[key];
      return null;
    });
  PLACES[key] = p;
  return p;
}

// the songs on Mosaic by artists from there that aren't in the list yet, after the ones that are
function onMosaic(o: Place) {
  const by = new Map<string, Hit>();
  S.reviews.forEach((r) => {
    if (r.via) return;
    const k = gKey(r),
      x = by.get(k);
    if (x) {
      x.n = (x.n || 0) + 1;
      return;
    }
    if (o.has.has(k)) return;
    const p = placeOf(r.artist);
    if (p ? !isIn(p, o.q) : !credited(r.artist).some((n) => o.is.has(n))) return;
    by.set(k, { title: r.title, artist: r.artist, album: '', art: r.art, thumb: r.art, tid: r.tid, type: 'Song', n: 1 });
  });
  by.forEach((_, k) => o.has.add(k));
  const l = [...by.values()].sort((a, b) => (b.n || 0) - (a.n || 0));
  o.list = [...o.list.slice(0, o.nm), ...l, ...o.list.slice(o.nm)];
  o.nm += l.length;
}

// the next eight artists' best known songs, up to three each (not three versions of the same one), a song from each in turn
export function moreFrom(o: Place): Promise<void> {
  if (o.more) return o.more;
  const next = o.who.splice(0, 8);
  const one = async (a: Who): Promise<Hit[]> => {
    try {
      const x = await fetch('https://itunes.apple.com/search?media=music&entity=song&attribute=artistTerm&limit=15&term=' + encodeURIComponent(a.term));
      if (!x.ok) throw 0;
      const j: any = await x.json(),
        seen = new Set<string>();
      return ((j.results || []) as any[])
        .filter((t) => {
          if (!t.trackName || !t.artistName || !okArt(t.artworkUrl100) || !credited(t.artistName).some((n) => a.names.includes(n))) return false;
          const b = fold(t.trackName.replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/\s+[-–—]\s+.*$/, ''));
          return seen.has(b) ? false : !!seen.add(b);
        })
        .slice(0, 3)
        .map(hitFrom);
    } catch {
      o.bad = true;
      return [];
    }
  };
  o.more = Promise.all(next.map(one)).then((ls) => {
    o.more = null;
    for (let i = 0; i < 3; i++)
      ls.forEach((l) => {
        const k = l[i] && gKey(l[i]);
        if (!k || o.has.has(k)) return;
        o.has.add(k);
        o.list.push(l[i]);
      });
  });
  return o.more;
}

// once the needle's on Location: where the artists on Mosaic are from, for any not known yet, so their songs can come up too
let asked = -1;
export async function placesAhead() {
  if (asked === S.reviews.length) return;
  asked = S.reviews.length;
  const who = [...new Set(S.reviews.map((r) => r.artist))].filter((a) => placeOf(a) === null);
  if (!who.length) return;
  await askPlaces(who);
  built.forEach(onMosaic);
}
