import { okPic, rowsOf } from './feed';
import { supabase } from './supabase';

// Listen, as on the website and the home-screen app: one tile per song, in a different order each time, each one playing
// Apple's 30-second preview (or the 15 seconds its reviewer picked). The previews come from Apple's iTunes search.

export type Slide = {
  id: string;
  title: string;
  artist: string;
  type: 'Song' | 'Album';
  art: string;
  tid: string;
  clip: number | null;
  rating: number;
  body: string;
  tracks: { t: string; r: number }[];
  userId: string | null;
  anon: boolean;
  createdAt: string;
  author: { name: string; pic: string | null } | null;
  likes: number;
  comments: number;
  reposts: number;
  shares: number;
};

export type Preview = { url: string; link: string; track: string; bad?: boolean };

// how much of a preview plays: the reviewer's chosen 15 seconds (or the first 15), unless you've picked the whole 30
const CLIP = 15;
export function windowFor(s: Slide, long: boolean) {
  const c = s.type === 'Song' && s.clip != null ? s.clip : 0;
  return long ? { st: 0, end: 0 } : { st: c, end: c + CLIP };
}

// how much a slide glows from its stars: nothing at 3 or under, a little at 3.5, a soft glow at 4, the full glow at 5
export function glowOf(v: number) {
  return Math.pow(Math.max(0, Math.min(1, (v - 3) / 2)), 1.3);
}

export function countText(n: number) {
  return n === Infinity ? '∞' : String(n);
}

export function okArt(u: unknown): u is string {
  return typeof u === 'string' && /^https:\/\/[\w.-]+\.mzstatic\.com\//.test(u);
}
function okId(v: unknown) {
  return /^\d{1,15}$/.test(String(v)) ? String(v) : '';
}
function okPrev(u: unknown) {
  const s = String(u ?? '');
  return /^https:\/\/[a-z0-9.-]+\.(apple\.com|mzstatic\.com)\/[^\s"'<>]+$/i.test(s) ? s : '';
}
function okLink(u: unknown) {
  const s = String(u ?? '');
  return /^https:\/\/(music|itunes|geo\.music)\.apple\.com\/[^\s"'<>]+$/i.test(s) ? s : '';
}
function rnum(v: unknown) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(5, Math.max(0, Math.round(n * 10) / 10)) : 0;
}
function songKey(s: { type: string; tid: string; title: string; artist: string }) {
  return s.type + '|' + (okId(s.tid) ? s.tid : s.title.toLowerCase() + '|' + s.artist.toLowerCase());
}
function tracksOf(a: unknown): { t: string; r: number }[] {
  if (!Array.isArray(a)) return [];
  return a
    .slice(0, 300)
    .filter((x) => x && typeof x.t === 'string' && x.t)
    .map((x) => ({ t: String(x.t).slice(0, 200), r: rnum(x.r) }));
}
function countBy(rows: any[]) {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = String(r.review_id);
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

/* ---------- the order, as on the site. Each tile gets a score:
   - newer tiles count a bit more (fading over about a month)
   - more likes, comments, reposts and shares push a tile a bit harder, on a log scale so one huge count can't take over
   - anything you've already seen in Listen is pushed right down and comes back gradually over the next few weeks; a song you've
     heard through someone else's tile is pushed down half as hard, and each extra time you've seen something pushes it a bit more
   - reviews people linger on are pushed up and ones people skip past are held back (once there are a few views)
   Then the order is drawn at random, weighted by score, one tile per song (the best-scoring one), up to 100.
   What you've seen is remembered while the app is open. ---------- */
type Seen = { n: number; t: number };
const SEEN = new Map<string, Seen>();

export function markSeen(s: Slide) {
  const now = Date.now();
  for (const k of ['r:' + s.id, 's:' + songKey(s)]) {
    const e = SEEN.get(k);
    SEEN.set(k, { n: Math.min(9, (e?.n ?? 0) + 1), t: now });
  }
}

function fade(e: Seen, now: number) {
  const d = Math.max(0, (now - e.t) / 864e5);
  return (0.1 + 0.9 * (1 - Math.exp(-d / 10))) * Math.pow(0.8, Math.max(0, (e.n || 1) - 1));
}

type Dwell = { v: number; ms: number; k: number };
function dwellBoost(d?: Dwell) {
  if (!d || !d.v) return 1;
  const avg = d.ms / d.v / 1000;
  const sk = d.k / d.v;
  const raw = Math.max(0.35, Math.min(2.6, (0.45 + avg / 10) * (1.15 - 0.7 * sk)));
  const w = d.v / (d.v + 4);
  return 1 + w * (raw - 1);
}

function score(s: Slide, dw: Dwell | undefined, now: number) {
  let I = s.likes + 2 * s.comments + 2 * s.reposts + s.shares;
  I = Number.isFinite(I) ? Math.min(1000, I) : 1000;
  const t = Date.parse(s.createdAt);
  const age = Number.isFinite(t) ? Math.max(0, (now - t) / 864e5) : 0;
  const fresh = 0.55 + Math.exp(-age / 30);
  const eng = 1 + 0.3 * Math.log2(1 + I);
  const er = SEEN.get('r:' + s.id);
  const es = SEEN.get('s:' + songKey(s));
  const sf = er ? fade(er, now) : es ? 0.5 + 0.5 * fade(es, now) : 1;
  return fresh * eng * sf * dwellBoost(dw);
}

export async function loadListen(): Promise<Slide[]> {
  const { data, error } = await supabase.from('reviews').select('*').order('created_at', { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  const rows: any[] = (data ?? []).filter((r: any) => okArt(r.art));

  const [likes, comments, reposts, boosts, dwells] = await Promise.all([
    rowsOf(supabase.from('review_likes').select('review_id')),
    rowsOf(supabase.from('review_comments').select('review_id')),
    rowsOf(supabase.from('review_reposts').select('review_id')),
    rowsOf(supabase.from('like_boosts').select('review_id,n,inf,cm_inf,rp_inf,sh_inf')),
    rowsOf(supabase.from('review_dwell').select('review_id,views,total_ms,skips')),
  ]);
  const likeN = countBy(likes);
  const cmN = countBy(comments);
  const rpN = countBy(reposts);
  const bx = new Map(boosts.map((b) => [String(b.review_id), b]));
  const dw = new Map<string, Dwell>(
    dwells.map((d) => [String(d.review_id), { v: +d.views || 0, ms: +d.total_ms || 0, k: +d.skips || 0 }]),
  );

  const now = Date.now();
  const best = new Map<string, { s: Slide; sc: number }>();
  for (const r of rows) {
    const id = String(r.id);
    const b = bx.get(id);
    const s: Slide = {
      id,
      title: String(r.title ?? ''),
      artist: String(r.artist ?? ''),
      type: r.type === 'Album' ? 'Album' : 'Song',
      art: r.art,
      tid: okId(r.tid),
      clip: r.clip == null || !Number.isFinite(+r.clip) ? null : +r.clip,
      rating: rnum(r.rating),
      body: String(r.body ?? ''),
      tracks: tracksOf(r.tracks),
      userId: r.user_id ? String(r.user_id) : null,
      anon: !!r.anon,
      createdAt: String(r.created_at ?? ''),
      author: null,
      likes: (likeN.get(id) ?? 0) + (b ? (b.inf ? Infinity : +b.n || 0) : 0),
      comments: (cmN.get(id) ?? 0) + (b?.cm_inf ? Infinity : 0),
      reposts: (rpN.get(id) ?? 0) + (b?.rp_inf ? Infinity : 0),
      shares: b?.sh_inf ? Infinity : 0,
    };
    const k = songKey(s);
    const sc = score(s, dw.get(id), now);
    const was = best.get(k);
    if (!was || sc > was.sc) best.set(k, { s, sc });
  }

  const pool = [...best.values()]
    .map((x) => ({ s: x.s, w: Math.pow(Math.random(), 1 / Math.max(1e-6, x.sc)) }))
    .sort((a, b) => b.w - a.w)
    .slice(0, 100)
    .map((x) => x.s);

  // who wrote them (anonymous ones stay anonymous)
  const users = [...new Set(pool.filter((s) => !s.anon && s.userId).map((s) => s.userId as string))];
  const profiles = users.length ? await rowsOf(supabase.from('profiles').select('id,username,pic').in('id', users)) : [];
  const who = new Map(profiles.map((p) => [String(p.id), p]));
  for (const s of pool) {
    const p = s.anon || !s.userId ? null : who.get(s.userId);
    s.author = p ? { name: String(p.username ?? ''), pic: okPic(p.pic) ? p.pic : null } : null;
  }
  return pool;
}

/* ---------- previews: a song's 30 seconds and its Apple Music link; for an album, the reviewer's favourite track if they rated
   tracks, otherwise the first. Each is looked up once and kept while the app is open ---------- */
const PREV = new Map<string, Promise<Preview>>();
const NONE: Preview = { url: '', link: '', track: '' };

async function itunes(u: string): Promise<any[]> {
  const res = await fetch(u);
  if (!res.ok) throw new Error('bad');
  const j = await res.json();
  return Array.isArray(j?.results) ? j.results : [];
}

export function previewFor(s: Slide): Promise<Preview> {
  const k = songKey(s);
  const had = PREV.get(k);
  if (had) return had;
  const p = (async (): Promise<Preview> => {
    const alb = s.type === 'Album';
    const low = (v: unknown) => String(v ?? '').toLowerCase();
    let id = okId(s.tid);
    if (!id) {
      const hits = await itunes(
        `https://itunes.apple.com/search?media=music&limit=10&entity=${alb ? 'album' : 'song'}&term=${encodeURIComponent(
          s.title + ' ' + s.artist,
        )}`,
      );
      const hit = hits.find(
        (x) => low(alb ? x.collectionName : x.trackName) === low(s.title) && low(x.artistName) === low(s.artist),
      );
      id = hit ? okId(alb ? hit.collectionId : hit.trackId) : '';
      if (!id) return NONE;
    }
    const rows = await itunes(`https://itunes.apple.com/lookup?id=${id}${alb ? '&entity=song&limit=200' : ''}`);
    if (!alb) {
      const t = rows.find((x) => x.wrapperType === 'track');
      return { url: t ? okPrev(t.previewUrl) : '', link: t ? okLink(t.trackViewUrl) : '', track: '' };
    }
    const col = rows.find((x) => x.wrapperType === 'collection');
    const tr = rows
      .filter((x) => x.wrapperType === 'track' && okPrev(x.previewUrl))
      .sort((a, b) => (a.discNumber || 1) - (b.discNumber || 1) || (a.trackNumber || 0) - (b.trackNumber || 0));
    const fav = [...s.tracks].sort((a, b) => b.r - a.r)[0];
    const t2 = (fav ? tr.find((x) => low(x.trackName) === low(fav.t)) : undefined) ?? tr[0];
    return {
      url: t2 ? okPrev(t2.previewUrl) : '',
      link: okLink(col?.collectionViewUrl) || (t2 ? okLink(t2.trackViewUrl) : ''),
      track: t2 ? String(t2.trackName ?? '') : '',
    };
  })().catch((): Preview => {
    PREV.delete(k);
    return { ...NONE, bad: true };
  });
  PREV.set(k, p);
  return p;
}

// songs with an iTunes id are looked up many at a time, so swiping fast doesn't run into Apple's limits
export function prefetchPreviews(list: Slide[]) {
  const ids: string[] = [];
  const by = new Map<string, Slide>();
  for (const s of list) {
    const id = okId(s.tid);
    if (s.type !== 'Song' || !id || PREV.has(songKey(s)) || by.has(id)) continue;
    ids.push(id);
    by.set(id, s);
  }
  const some = ids.slice(0, 100);
  if (!some.length) return;
  const req = itunes(`https://itunes.apple.com/lookup?id=${some.join(',')}`);
  for (const id of some) {
    const s = by.get(id) as Slide;
    const k = songKey(s);
    PREV.set(
      k,
      req.then(
        (rows): Preview | Promise<Preview> => {
          const t = rows.find((x) => x.wrapperType === 'track' && String(x.trackId) === id);
          if (t) return { url: okPrev(t.previewUrl), link: okLink(t.trackViewUrl), track: '' };
          PREV.delete(k);
          return previewFor(s);
        },
        () => {
          PREV.delete(k);
          return previewFor(s);
        },
      ),
    );
  }
}

/* ---------- where you listen: the ear's apps. Until signing in comes to the app, it shows the three the site shows anyone who
   hasn't picked theirs. Logos are each service's own mark (Simple Icons, CC0), as on the site ---------- */
export type App = { id: string; name: string; color: string; d: string };
export const APPS: App[] = [
  {
    id: 'spotify',
    name: 'Spotify',
    color: '#1ED760',
    d: 'M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z',
  },
  {
    id: 'applemusic',
    name: 'Apple Music',
    color: '#FA243C',
    d: 'M23.994 6.124a9.23 9.23 0 00-.24-2.19c-.317-1.31-1.062-2.31-2.18-3.043a5.022 5.022 0 00-1.877-.726 10.496 10.496 0 00-1.564-.15c-.04-.003-.083-.01-.124-.013H5.986c-.152.01-.303.017-.455.026-.747.043-1.49.123-2.193.4-1.336.53-2.3 1.452-2.865 2.78-.192.448-.292.925-.363 1.408-.056.392-.088.785-.1 1.18 0 .032-.007.062-.01.093v12.223c.01.14.017.283.027.424.05.815.154 1.624.497 2.373.65 1.42 1.738 2.353 3.234 2.801.42.127.856.187 1.293.228.555.053 1.11.06 1.667.06h11.03a12.5 12.5 0 001.57-.1c.822-.106 1.596-.35 2.295-.81a5.046 5.046 0 001.88-2.207c.186-.42.293-.87.37-1.324.113-.675.138-1.358.137-2.04-.002-3.8 0-7.595-.003-11.393zm-6.423 3.99v5.712c0 .417-.058.827-.244 1.206-.29.59-.76.962-1.388 1.14-.35.1-.706.157-1.07.173-.95.045-1.773-.6-1.943-1.536a1.88 1.88 0 011.038-2.022c.323-.16.67-.25 1.018-.324.378-.082.758-.153 1.134-.24.274-.063.457-.23.51-.516a.904.904 0 00.02-.193c0-1.815 0-3.63-.002-5.443a.725.725 0 00-.026-.185c-.04-.15-.15-.243-.304-.234-.16.01-.318.035-.475.066-.76.15-1.52.303-2.28.456l-2.325.47-1.374.278c-.016.003-.032.01-.048.013-.277.077-.377.203-.39.49-.002.042 0 .086 0 .13-.002 2.602 0 5.204-.003 7.805 0 .42-.047.836-.215 1.227-.278.64-.77 1.04-1.434 1.233-.35.1-.71.16-1.075.172-.96.036-1.755-.6-1.92-1.544-.14-.812.23-1.685 1.154-2.075.357-.15.73-.232 1.108-.31.287-.06.575-.116.86-.177.383-.083.583-.323.6-.714v-.15c0-2.96 0-5.922.002-8.882 0-.123.013-.25.042-.37.07-.285.273-.448.546-.518.255-.066.515-.112.774-.165.733-.15 1.466-.296 2.2-.444l2.27-.46c.67-.134 1.34-.27 2.01-.403.22-.043.442-.088.663-.106.31-.025.523.17.554.482.008.073.012.148.012.223.002 1.91.002 3.822 0 5.732z',
  },
  {
    id: 'youtubemusic',
    name: 'YouTube Music',
    color: '#FF0000',
    d: 'M12 0C5.376 0 0 5.376 0 12s5.376 12 12 12 12-5.376 12-12S18.624 0 12 0zm0 19.104c-3.924 0-7.104-3.18-7.104-7.104S8.076 4.896 12 4.896s7.104 3.18 7.104 7.104-3.18 7.104-7.104 7.104zm0-13.332c-3.432 0-6.228 2.796-6.228 6.228S8.568 18.228 12 18.228s6.228-2.796 6.228-6.228S15.432 5.772 12 5.772zM9.684 15.54V8.46L15.816 12l-6.132 3.54z',
  },
];

function appleStore() {
  try {
    const m = /[-_]([A-Za-z]{2})(?:[-_]|$)/.exec(Intl.DateTimeFormat().resolvedOptions().locale || '');
    return m ? m[1].toLowerCase() : 'us';
  } catch {
    return 'us';
  }
}

export function appUrl(id: string, s: { title: string; artist: string }) {
  const q = encodeURIComponent((s.title + ' ' + s.artist).slice(0, 160));
  if (id === 'spotify') return `https://open.spotify.com/search/${q}`;
  if (id === 'applemusic') return `https://music.apple.com/${appleStore()}/search?term=${q}`;
  return `https://music.youtube.com/search?q=${q}`;
}
