import { useEffect, useState, useSyncExternalStore } from 'react';

import { fullMoonDay } from './moon';
import { validPlats } from './plat';
import { supabase } from './supabase';
import { fold, monthKey, okArt, okId, okPic, rhalf, rnum, ukDay, upArt } from './util';

// Everything the app knows, in one place, loaded the way the website loads it (one round of requests for it all). Screens read
// from S and redraw whenever something changes (emit()).

// Mosaic is for songs. (There used to be albums too: any still in the database are left where they are, and never loaded)
export type Kind = 'Song';
const isSong = (x: any) => !!x && x.type !== 'Album';
export type Review = {
  id: number;
  title: string;
  artist: string;
  type: Kind;
  art: string;
  tid: string | number | null;
  clip: number | null;
  rating: number;
  text: string;
  rename: boolean;
  user: string;
  date: string;
  at: string;
  anon: boolean;
  via?: string;
};
export type SongRef = { title: string; artist: string; type: Kind; art?: string; tid?: string | number | null; album?: string };
export type Note = { id: number; by: string; date: string; read: boolean; kind?: string; rid?: number | null };
export type Acct = {
  id: string;
  name: string;
  created: string;
  following: string[];
  plats: string[];
  pic?: string;
  email?: string;
  notes?: Note[];
};
// pid: the comment it's a reply to
export type Comment = { id: number; user: string; text: string; date: string; pid: number | null };
export type Msg = {
  id: number | string;
  from: string;
  to: string;
  body: string;
  rid: number | string | null;
  at: string;
  t: number;
  read: boolean;
  pend?: boolean;
  fail?: boolean;
};
export type Tile = { title: string; artist: string; type: Kind; art: string; tid: string | number | null; rid: string | null };
export type LaterItem = { title: string; artist: string; type: Kind; art: string; tid: number | null };
export type SdSong = { title: string; artist: string; album: string; art: string; tid: number | null; type: 'Song' };
export type SdEntry = { user: string; rid: number; at: string };

export const ANON = 'Anonymous';
export const MOSN = 16;

export const S = {
  uid: null as string | null,
  email: '',
  user: null as string | null,
  accts: [] as Acct[],
  reviews: [] as Review[],
  likes: {} as Record<string, string[]>,
  likeAt: {} as Record<string, Record<string, string>>,
  reposts: {} as Record<string, string[]>,
  comments: {} as Record<string, Comment[]>,
  // the database can keep replies to comments
  repOK: false,
  social: false,
  msgOK: false,
  dm: [] as Msg[],
  dmPend: [] as Msg[],
  dmLive: false,
  later: [] as LaterItem[],
  laterOK: false,
  plats: [] as string[],
  platOK: false,
  boost: {} as Record<string, number>,
  bx: {} as Record<string, { c: number; r: number; s: number }>,
  dwell: {} as Record<string, { v: number; ms: number; k: number }>,
  mos: {} as Record<string, Tile[]>,
  mosOK: false,
  sotd: { days: {} as Record<string, SdSong>, entries: {} as Record<string, SdEntry[]>, admin: false },
  sotdOK: false,
  wotd: { days: {} as Record<string, string>, admin: false },
  wotdOK: false,
  loadedAt: 0,
  mut: 0,
  // the home page's filters (kept while the app is open, like the site)
  scope: 'all' as 'all' | 'fol' | 'unl',
  sort: 'new' as 'new' | 'top' | 'hot',
  q: '',
  // comments open under a review, and what you'd started typing in them
  cm: {} as Record<string, boolean>,
  draft: {} as Record<string, string>,
  // reviews already sent to someone from a share tray this visit ("rid:name")
  sent: {} as Record<string, boolean>,
};

/* ---------- redrawing ---------- */
let version = 0;
const subs = new Set<() => void>();
export function emit() {
  version++;
  subs.forEach((f) => f());
}
function subscribe(f: () => void) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}
// a screen that reads S calls this so it redraws whenever anything changes; it returns a number that changes each time
export function useStore() {
  return useSyncExternalStore(subscribe, () => version);
}
// a part of a screen that redraws only when what it shows changes: pick boils that down to one value. (A tap has to wait for
// everything it redraws, so a like should redraw one review's card and nothing else)
export function useSel<T extends string | number | boolean | null | undefined>(pick: () => T): T {
  return useSyncExternalStore(subscribe, pick);
}
// one of the pages side by side: while it's showing it redraws whenever anything changes; off to the side it catches up a moment
// after things settle, so it never holds up the page you're on
export function useStoreOn(on: boolean) {
  const [v, set] = useState(version);
  useEffect(() => {
    let tm: ReturnType<typeof setTimeout> | undefined;
    const now = () => set(version);
    if (on) now();
    const off = subscribe(() => {
      clearTimeout(tm);
      if (on) now();
      else tm = setTimeout(now, 350);
    });
    return () => {
      off();
      clearTimeout(tm);
    };
  }, [on]);
  return v;
}

/* ---------- people ---------- */
export function acct(n: string | null | undefined) {
  if (!n) return undefined;
  return S.accts.find((x) => x.name === n);
}
export function acctById(id: string) {
  return S.accts.find((x) => x.id === id);
}
export function me() {
  return acct(S.user);
}
export function isFol(n: string) {
  const a = me();
  return !!a && a.following.includes(n);
}
export function followersOf(n: string) {
  return S.accts.filter((x) => x.following.includes(n)).map((x) => x.name);
}

/* ---------- counts: likes include any added by hand (like_boosts); comments, reposts and shares can be set to infinite by hand ---------- */
export function likeN(id: number | string) {
  return (S.likes[id] || []).length + (S.boost[id] || 0);
}
export function cmN(id: number | string) {
  return (S.comments[id] || []).length + ((S.bx[id] || { c: 0 }).c || 0);
}
export function rpN(id: number | string) {
  return (S.reposts[id] || []).length + ((S.bx[id] || { r: 0 }).r || 0);
}
export function shN(id: number | string) {
  return (S.bx[id] || { s: 0 }).s || 0;
}
export function interN(r: Review) {
  return likeN(r.id) + cmN(r.id) + rpN(r.id) + shN(r.id);
}
export function liked(id: number | string) {
  return !!S.user && (S.likes[id] || []).includes(S.user);
}

/* ---------- songs ---------- */
export function revSong(r: Review): SongRef {
  return { title: r.title, artist: r.artist, type: r.type, art: r.art || '', tid: r.tid || null, album: '' };
}
export function infoKey(s: SongRef) {
  return s.type + '|' + (okId(s.tid) ? String(s.tid) : s.title.toLowerCase() + '|' + s.artist.toLowerCase());
}
export function gKey(s: SongRef) {
  return (s.type || 'Song') + '|' + fold(s.title) + '|' + fold(s.artist);
}
export function songReviews(s: SongRef) {
  const t = s.title.toLowerCase(),
    a = s.artist.toLowerCase();
  return S.reviews.filter((r) => r.type === s.type && r.title.toLowerCase() === t && r.artist.toLowerCase() === a);
}
// how everyone's rated a song, for the cards of its reviews: 0 until more than one person has felt it (with just one it'd only be their own
// stars again). Every song's is added up once each time something changes rather than once for every review on the screen
let AVGS: { v: number; l: Review[]; n: number; k: Map<string, { n: number; sum: number }> } | null = null;
export function songAvg(s: SongRef) {
  if (!AVGS || AVGS.v !== version || AVGS.l !== S.reviews || AVGS.n !== S.reviews.length) {
    const k = new Map<string, { n: number; sum: number }>();
    S.reviews.forEach((r) => {
      const m = mosKey(r),
        x = k.get(m) || { n: 0, sum: 0 };
      x.n++;
      x.sum += rnum(r.rating);
      k.set(m, x);
    });
    AVGS = { v: version, l: S.reviews, n: S.reviews.length, k };
  }
  const x = AVGS.k.get(mosKey(s));
  return x && x.n > 1 ? x.sum / x.n : 0;
}
// have you felt this song? (once you have, there's no Feel later for it)
export function logged(it: SongRef | null | undefined) {
  if (!it || !S.user) return false;
  return mineKeys().has(mosKey({ type: it.type, title: it.title || '', artist: it.artist || '' }));
}
// what you've logged, gone through once each time something changes rather than once for every review on the screen
let MINE: { v: number; l: Review[]; n: number; u: string | null; k: Set<string> } | null = null;
function mineKeys() {
  if (!MINE || MINE.v !== version || MINE.l !== S.reviews || MINE.n !== S.reviews.length || MINE.u !== S.user) {
    const k = new Set<string>();
    S.reviews.forEach((r) => {
      if (r.user === S.user && !r.via) k.add(mosKey(r));
    });
    MINE = { v: version, l: S.reviews, n: S.reviews.length, u: S.user, k };
  }
  return MINE.k;
}
// your review of this song, if you've felt it
export function myReview(it: SongRef | null | undefined, skip?: number | string) {
  if (!it || !S.user) return null;
  const t = String(it.title).toLowerCase(),
    a = String(it.artist).toLowerCase();
  return (
    S.reviews.find(
      (r) =>
        r.user === S.user &&
        !r.via &&
        String(r.id) !== String(skip) &&
        r.title.toLowerCase() === t &&
        r.artist.toLowerCase() === a,
    ) || null
  );
}
export function revOf(id: number | string | null | undefined) {
  if (id == null) return undefined;
  return S.reviews.find((r) => String(r.id) === String(id));
}

/* ---------- this month's mosaics. Each month starts a fresh one, up to 16 tiles; a review can be tiled, not just its song ---------- */
export function mosOf(n: string | null | undefined): Tile[] {
  if (!n) return [];
  const t = S.mos['u:' + n];
  return Array.isArray(t) ? t : [];
}
export function mosKey(t: { type?: string; title: string; artist: string }) {
  return 'Song|' + String(t.title).toLowerCase() + '|' + String(t.artist).toLowerCase();
}
export function mosHas(t: SongRef) {
  const k = mosKey(t);
  return mosOf(S.user).some((x) => x && mosKey(x) === k);
}
export function mosHasRev(id: number | string | null | undefined) {
  return id != null && mosOf(S.user).some((x) => x && x.rid && x.rid === String(id));
}
// everyone's mosaics are hidden until the month's full moon (the first, if it has two): from midnight UK time at the start of the day
// it falls on, they're public to everyone until the month ends. In a month with no full moon (a February, now and then), they go
// public on its last day. The website and the database (mosaic_reveal_day) hold them back the same way
export function mosRevealDay() {
  const d = ukDay(),
    y = +d.slice(0, 4),
    m = +d.slice(5, 7);
  return fullMoonDay(y, m) || new Date(Date.UTC(y, m, 0)).getUTCDate();
}
// whether this month's mosaics go public at a full moon (false only in a month without one)
export function mosRevealMoon() {
  const d = ukDay();
  return fullMoonDay(+d.slice(0, 4), +d.slice(5, 7)) > 0;
}
export function mosOpen() {
  return +ukDay().slice(8, 10) >= mosRevealDay();
}
export function mosItem(t: Partial<Tile> & { title: string; artist: string }, rid?: string | number | null): Tile {
  const rv = rid !== undefined ? rid : t.rid;
  return {
    rid: rv != null && rv !== '' ? String(rv) : null,
    title: String(t.title || '').slice(0, 200),
    artist: String(t.artist || '').slice(0, 200),
    type: 'Song',
    art: okArt(t.art) ? upArt(t.art) : '',
    tid: okId(t.tid) ? Number(t.tid) : null,
  };
}
// how this month's tiles share the square: about as many rows as the square root of the count, the rows with fewer (bigger) tiles first
export function mosRows(n: number) {
  if (!n) return [] as number[];
  const r = Math.max(1, Math.round(Math.sqrt(n))),
    b = Math.floor(n / r),
    x = n - b * r,
    o: number[] = [];
  for (let i = 0; i < r; i++) o.push(b + (i >= r - x ? 1 : 0));
  return o;
}

/* ---------- Feel later (its table is still called listen_later) ---------- */
export function lkey(t: { type?: string; title: string; artist: string }) {
  return 'Song|' + fold(t.title) + '|' + fold(t.artist);
}
export function laterItem(t: { title: string; artist: string; type?: string; art?: string; tid?: unknown }): LaterItem {
  return {
    title: String(t.title || '').slice(0, 80),
    artist: String(t.artist || '').slice(0, 80),
    type: 'Song',
    art: okArt(t.art) ? t.art : '',
    tid: /^\d{1,15}$/.test(String(t.tid)) ? Number(t.tid) : null,
  };
}
export function inLater(t: { type?: string; title: string; artist: string }) {
  if (!LATER || LATER.l !== S.later) LATER = { l: S.later, k: new Set(S.later.map(lkey)) };
  return !!S.later.length && LATER.k.has(lkey(t));
}
let LATER: { l: LaterItem[]; k: Set<string> } | null = null;

/* ---------- Song of the Day: everyone's review of the day's song is in; likes given that day (not your own) decide the places ---------- */
export function sdSame(r: { type?: string; title: string; artist: string } | null | undefined, s: SdSong | null | undefined) {
  return (
    !!(r && s) &&
    String(r!.title).toLowerCase() === String(s!.title).toLowerCase() &&
    String(r!.artist).toLowerCase() === String(s!.artist).toLowerCase()
  );
}
export function dayLikes(r: Review, day: string) {
  const at = S.likeAt[r.id] || {};
  return (S.likes[r.id] || []).filter((u) => u !== r.user && at[u] === day).length;
}
export function standings(day: string) {
  const s = S.sotd.days[day],
    out: { r: Review; user: string; at: string; likes: number }[] = [],
    en: Record<string, SdEntry> = {},
    seen: Record<string, 1> = {};
  if (!s) return out;
  (S.sotd.entries[day] || []).forEach((e) => {
    en[e.user] = e;
  });
  S.reviews.forEach((r) => {
    if (r.via || !r.user || seen[r.user] || !sdSame(r, s)) return;
    seen[r.user] = 1;
    const e = en[r.user];
    out.push({ r, user: r.user, at: String((e && e.at) || r.at || r.date || ''), likes: dayLikes(r, day) });
  });
  return out.sort((a, b) => b.likes - a.likes || (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}
// Song of the Day reviews would crowd the feed: each day only the two doing best (and your own) stay in it
function sdThin(l: Review[]) {
  const E = S.sotdOK && S.sotd.entries,
    D = S.sotd.days;
  if (!E) return l;
  const on: Record<string, Review> = {},
    cut: Record<string, 1> = {};
  let any = 0;
  l.forEach((r) => {
    on[r.id] = r;
  });
  Object.keys(E).forEach((d) => {
    const s = D[d];
    if (!s) return;
    const c: { r: Review; at: string; k: number }[] = [];
    (E[d] || []).forEach((e) => {
      const r = on[e.rid];
      if (r && r.user === e.user && sdSame(r, s)) c.push({ r, at: String(e.at || ''), k: dayLikes(r, d) });
    });
    if (c.length < 3) return;
    c.sort((a, b) => b.k - a.k || (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
    let n = 0;
    c.forEach((x) => {
      if (x.r.user === S.user) return;
      if (n < 2) n++;
      else {
        cut[x.r.id] = 1;
        any = 1;
      }
    });
  });
  return any ? l.filter((r) => !cut[r.id]) : l;
}

/* ---------- the home page's list: Everyone / People I follow / Unreviewed, Newest / Highest rated / Most
   interacted, and the artist (or other) search chip ---------- */
export function feed() {
  let l = S.reviews.slice();
  if (S.scope === 'fol') {
    const fl = me()?.following || [];
    l = l.filter((r) => fl.includes(r.user));
  }
  if (S.scope === 'unl' && S.user) l = l.filter((r) => r.user !== S.user && !logged(revSong(r)));
  if (!S.q) l = sdThin(l);
  if (S.q) {
    const q = S.q.toLowerCase();
    l = l.filter((r) => (r.title + ' ' + r.artist + ' ' + r.text + ' ' + r.user).toLowerCase().includes(q));
  }
  return sortRevs(l, S.sort);
}
// what that list is made from, as one value: it changes when the filters do, when a review is added, edited or taken away, and when
// everything's loaded again. (Likes aren't in it: a like doesn't move reviews about under your finger)
export function feedSig() {
  let h = 0;
  S.reviews.forEach((r) => {
    h = (Math.imul(h, 31) + r.id + r.rating * 10 + r.text.length * 7 + r.title.length) | 0;
  });
  return [S.scope, S.sort, S.q, S.user, S.loadedAt, S.reviews.length, h, S.scope === 'fol' ? me()?.following.join() : '', S.sotdOK].join('|');
}
// everything a review's card shows that can change while it's on the screen, as one value
export function cardSig(r: Review) {
  const id = r.id,
    s = revSong(r),
    open = !!S.cm[id];
  return [
    r.title,
    r.artist,
    r.art,
    r.rating,
    r.text,
    r.date,
    r.anon,
    r.clip,
    S.user,
    S.social,
    S.mosOK,
    S.laterOK,
    S.msgOK,
    S.platOK ? S.plats.join() : '',
    liked(id),
    likeN(id),
    cmN(id),
    shN(id),
    songAvg(s),
    mosHasRev(id),
    inLater(s),
    logged(s),
    acct(r.user)?.pic,
    open,
    open ? (S.comments[id] || []).map((c) => c.id).join() : '',
  ].join('|');
}
export function sortRevs(l: Review[], sort: string) {
  return l.sort((a, b) =>
    sort === 'top' ? b.rating - a.rating || b.id - a.id : sort === 'hot' ? interN(b) - interN(a) || b.id - a.id : b.id - a.id,
  );
}

/* ---------- messages ---------- */
export const DMC = 'id,sender,recipient,review_id,body,read,created_at';
function dmT(at: unknown) {
  const t = Date.parse(String(at || '').replace(/(\.\d{3})\d+/, '$1'));
  return Number.isNaN(t) ? Date.now() : t;
}
export function dmMk(
  id: number | string,
  from: string,
  to: string,
  body: unknown,
  rid: unknown,
  at: unknown,
  read: unknown,
): Msg {
  return {
    id,
    from,
    to,
    body: body == null ? '' : String(body),
    rid: rid == null || rid === '' ? null : (rid as number),
    at: String(at || ''),
    t: dmT(at),
    read: !!read,
  };
}
export function dmCmp(a: Msg, b: Msg) {
  return a.t - b.t || (+a.id || 0) - (+b.id || 0);
}
// a database row as a message (null until both people's accounts are loaded)
export function dmRow(x: any): Msg | null {
  if (!x) return null;
  const f = acctById(x.sender),
    t = acctById(x.recipient);
  return f && t ? dmMk(x.id, f.name, t.name, x.body, x.review_id, x.created_at, x.read) : null;
}
export function dmAll() {
  return S.dmPend.length ? S.dm.concat(S.dmPend).sort(dmCmp) : S.dm;
}
export function dmOther(x: Msg) {
  return x.from === S.user ? x.to : x.from;
}
export function dmUnread() {
  let n = 0;
  S.dm.forEach((x) => {
    if (x.to === S.user && x.from !== S.user && !x.read) n++;
  });
  return n;
}
export function dmThreads() {
  const m: Record<string, { u: string; last: Msg; un: number }> = {},
    l: { u: string; last: Msg; un: number }[] = [];
  dmAll().forEach((x) => {
    const o = dmOther(x);
    if (!o || o === S.user) return;
    let t = m[o];
    if (!t) {
      t = m[o] = { u: o, last: x, un: 0 };
      l.push(t);
    }
    if (dmCmp(x, t.last) >= 0) t.last = x;
    if (x.to === S.user && !x.read) t.un++;
  });
  return l.sort((a, b) => dmCmp(b.last, a.last));
}
// fold messages in: new ones are added (the placeholder of something you just sent gives way to the real thing), read receipts updated
export let DMIN: Msg | null = null;
export function takeIncoming() {
  const x = DMIN;
  DMIN = null;
  return x;
}
export function dmMerge(list: (Msg | null)[], own?: boolean) {
  let ch = false;
  const ix: Record<string, number> = {};
  S.dm.forEach((x, i) => {
    ix[String(x.id)] = i;
  });
  (list || []).forEach((x) => {
    if (!x || x.id == null) return;
    const i = ix[String(x.id)];
    if (i == null) {
      S.dm.push(x);
      ix[String(x.id)] = S.dm.length - 1;
      ch = true;
      if (x.from === S.user) {
        if (!own) {
          const k = S.dmPend.findIndex((p) => !p.fail && p.to === x.to && p.body === x.body && String(p.rid) === String(x.rid));
          if (k > -1) S.dmPend.splice(k, 1);
        }
      } else if (!x.read) DMIN = x;
    } else {
      const o = S.dm[i];
      if (o.read !== x.read || o.body !== x.body) {
        o.read = x.read;
        o.body = x.body;
        ch = true;
      }
    }
  });
  if (ch) S.dm.sort(dmCmp);
  return ch;
}
export function dmGone(id: number | string) {
  const n = S.dm.length;
  S.dm = S.dm.filter((x) => String(x.id) !== String(id));
  return S.dm.length !== n;
}

/* ---------- loading ---------- */
function revRow(x: any, name: string): Review {
  return {
    anon: !!x.anon,
    id: x.id,
    title: String(x.title ?? ''),
    artist: String(x.artist ?? ''),
    type: 'Song',
    art: x.art || '',
    tid: x.tid ?? null,
    clip: x.clip == null || !Number.isFinite(+x.clip) ? null : +x.clip,
    rating: rhalf(x.rating),
    text: x.body || '',
    rename: !!x.rename,
    user: name,
    date: String(x.created_at).slice(0, 10),
    at: x.created_at,
  };
}
export { revRow, isSong };

export async function loadLater() {
  try {
    const r = await supabase.from('listen_later').select('title,artist,type,art,tid').order('created_at', { ascending: false });
    if (r.error) return false;
    S.later = (r.data || []).filter(isSong).map(laterItem);
    return true;
  } catch {
    return false;
  }
}
async function loadPlats() {
  try {
    const r = await supabase.from('profiles').select('platforms').eq('id', S.uid!).maybeSingle();
    if (r.error) return false;
    S.plats = validPlats(r.data && (r.data as any).platforms);
    return true;
  } catch {
    return false;
  }
}
function mosQ() {
  return supabase
    .from('month_tiles')
    .select('user_id,title,artist,type,art,tid,review_id,created_at')
    .eq('month', monthKey())
    .order('created_at');
}
export async function loadMosaic(pre?: PromiseLike<any>) {
  try {
    const r: any = await (pre || mosQ());
    if (r.error) return false;
    const m: Record<string, Tile[]> = {};
    (r.data || []).filter(isSong).forEach((x: any) => {
      const n = acctById(x.user_id)?.name;
      if (!n) return;
      const k = 'u:' + n;
      (m[k] = m[k] || []).push({
        title: x.title,
        artist: x.artist,
        type: 'Song',
        art: okArt(x.art) ? x.art : '',
        tid: x.tid,
        rid: x.review_id != null ? String(x.review_id) : null,
      });
    });
    S.mos = m;
    return true;
  } catch {
    return false;
  }
}
function sdItem(it: any): SdSong {
  return {
    title: String(it.title || '').slice(0, 80),
    artist: String(it.artist || '').slice(0, 80),
    album: String(it.album || '').slice(0, 200),
    art: okArt(it.art) ? upArt(it.art) : '',
    tid: okId(it.tid) ? Number(it.tid) : null,
    type: 'Song',
  };
}
export { sdItem };
function sotdQ() {
  return Promise.all([
    supabase.from('daily_songs').select('day,title,artist,album,art,tid'),
    supabase.from('daily_entries').select('day,user_id,review_id,created_at'),
    S.uid ? supabase.rpc('is_admin') : Promise.resolve({ data: false, error: null }),
  ]);
}
export async function loadSotd(pre?: Promise<any[]>) {
  try {
    const rs: any[] = await (pre || sotdQ());
    if (rs[0].error || rs[1].error) return false;
    const days: Record<string, SdSong> = {},
      en: Record<string, SdEntry[]> = {};
    (rs[0].data || []).forEach((x: any) => {
      days[x.day] = sdItem(x);
    });
    (rs[1].data || []).forEach((x: any) => {
      const n = acctById(x.user_id)?.name;
      if (n) (en[x.day] = en[x.day] || []).push({ user: n, rid: x.review_id, at: x.created_at });
    });
    S.sotd = { days, entries: en, admin: !rs[2].error && rs[2].data === true };
    return true;
  } catch {
    return false;
  }
}
function wotdQ() {
  return Promise.all([
    supabase.from('daily_words').select('day,word'),
    S.uid ? supabase.rpc('is_admin') : Promise.resolve({ data: false, error: null }),
  ]);
}
export async function loadWotd(pre?: Promise<any[]>) {
  try {
    const rs: any[] = await (pre || wotdQ());
    if (rs[0].error) return false;
    const days: Record<string, string> = {};
    (rs[0].data || []).forEach((x: any) => {
      days[x.day] = x.word;
    });
    S.wotd = { days, admin: !rs[1].error && rs[1].data === true };
    return true;
  } catch {
    return false;
  }
}

function safe<T>(q: PromiseLike<T>): Promise<T | { error: unknown; data: null }> {
  return Promise.resolve(q).then(null, (e) => ({ error: e || {}, data: null }));
}

// the full load: every request goes out at once. It runs when you sign in, when the app opens, and quietly when you come back to
// it after a minute or more; actions don't trigger it
export async function loadRemote() {
  const uid = S.uid!;
  const mosP = safe(mosQ()),
    sdP = sotdQ(),
    wdP = wotdQ();
  sdP.catch(() => {});
  wdP.catch(() => {});
  const rs: any[] = await Promise.all([
    supabase.from('profiles').select('id,username,pic,created_at,platforms'),
    supabase.from('reviews').select('*').order('created_at', { ascending: false }),
    supabase.from('follows').select('follower,following'),
    supabase.from('notifications').select('id,actor_id,read,created_at').order('created_at', { ascending: false }).limit(30),
    safe(
      supabase
        .from('messages')
        .select(DMC)
        .or('sender.eq.' + uid + ',recipient.eq.' + uid)
        .order('created_at', { ascending: false })
        .limit(500),
    ),
    safe(supabase.from('review_likes').select('review_id,user_id,created_at')),
    safe(supabase.from('review_reposts').select('review_id,user_id')),
    safe(supabase.from('review_comments').select('*').order('created_at', { ascending: true })),
    safe(supabase.from('notifications').select('id,kind,review_id')),
    loadLater(),
    loadPlats(),
    safe(supabase.from('like_boosts').select('review_id,n,inf,cm_inf,rp_inf,sh_inf')),
    safe(supabase.from('review_dwell').select('review_id,views,total_ms,skips')),
    safe(supabase.rpc('anon_reviews')),
  ]);
  for (let i = 0; i < 4; i++) if (rs[i].error) throw rs[i].error;
  const by: Record<string, Acct> = {};
  S.accts = (rs[0].data || []).map((x: any) => {
    const o: Acct = { id: x.id, name: x.username, created: x.created_at, following: [], plats: validPlats(x.platforms) };
    if (okPic(x.pic)) o.pic = x.pic;
    by[x.id] = o;
    return o;
  });
  (rs[2].data || []).forEach((f: any) => {
    if (by[f.follower] && by[f.following]) by[f.follower].following.push(by[f.following].name);
  });
  let reviews: Review[] = (rs[1].data || []).filter(isSong).map((x: any) => revRow(x, by[x.user_id] ? by[x.user_id].name : 'Unknown'));
  // other people's anonymous reviews come without a writer: they show as Anonymous
  if (rs[13] && !rs[13].error)
    reviews = reviews
      .concat(
        (rs[13].data || []).filter(isSong).map((x: any) => {
          const o = revRow(x, ANON);
          o.anon = true;
          return o;
        }),
      )
      .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  // (a review that's the same as it was keeps being the very same one, so a refresh leaves its card alone)
  const had = new Map(S.reviews.map((r) => [r.id, r] as const));
  S.reviews = reviews.map((r) => {
    const o = had.get(r.id);
    return o && JSON.stringify(o) === JSON.stringify(r) ? o : r;
  });
  const m = by[uid];
  S.user = m ? m.name : null;
  if (m) {
    m.email = S.email;
    m.notes = (rs[3].data || []).map((n: any) => ({
      id: n.id,
      by: by[n.actor_id] ? by[n.actor_id].name : 'Someone',
      date: String(n.created_at).slice(0, 10),
      read: n.read,
    }));
  }
  const mr = rs[4];
  S.msgOK = !mr.error;
  const dl: Msg[] = [];
  if (!mr.error && m)
    (mr.data || []).forEach((x: any) => {
      const f = by[x.sender],
        t = by[x.recipient];
      if (f && t) dl.push(dmMk(x.id, f.name, t.name, x.body, x.review_id, x.created_at, x.read));
    });
  S.dm = dl.sort(dmCmp);
  S.social = false;
  S.likes = {};
  S.likeAt = {};
  S.reposts = {};
  S.comments = {};
  try {
    const sr = [rs[5], rs[6], rs[7], rs[8]];
    if (!sr[0].error && !sr[1].error && !sr[2].error) {
      S.social = true;
      (sr[0].data || []).forEach((x: any) => {
        if (!by[x.user_id]) return;
        const nm = by[x.user_id].name;
        (S.likes[x.review_id] = S.likes[x.review_id] || []).push(nm);
        (S.likeAt[x.review_id] = S.likeAt[x.review_id] || {})[nm] = ukDay(x.created_at);
      });
      (sr[1].data || []).forEach((x: any) => {
        if (by[x.user_id]) (S.reposts[x.review_id] = S.reposts[x.review_id] || []).push(by[x.user_id].name);
      });
      (sr[2].data || []).forEach((x: any) => {
        if (by[x.user_id])
          (S.comments[x.review_id] = S.comments[x.review_id] || []).push({
            id: x.id,
            user: by[x.user_id].name,
            text: x.body,
            date: ukDay(x.created_at),
            pid: x.parent_id ?? null,
          });
      });
      S.repOK = (sr[2].data || []).some((x: any) => 'parent_id' in x);
      if (m && !sr[3].error) {
        const km: Record<string, any> = {};
        (sr[3].data || []).forEach((x: any) => {
          km[x.id] = x;
        });
        m.notes!.forEach((n) => {
          const x = km[n.id];
          if (x && x.kind && x.kind !== 'follow') {
            n.kind = x.kind;
            n.rid = x.review_id;
          }
        });
        // genres aren't part of the app, so a note about one (nominated on the website) doesn't show
        m.notes = m.notes!.filter((n) => n.kind !== 'genre');
      }
    }
  } catch {
    S.social = false;
  }
  S.laterOK = rs[9];
  if (!S.laterOK) S.later = [];
  S.platOK = rs[10];
  if (!S.platOK) S.plats = [];
  S.boost = {};
  S.bx = {};
  if (!rs[11].error)
    (rs[11].data || []).forEach((x: any) => {
      const v = x.inf ? Infinity : +x.n;
      if (v > 0) S.boost[x.review_id] = v;
      if (x.cm_inf || x.rp_inf || x.sh_inf)
        S.bx[x.review_id] = { c: x.cm_inf ? Infinity : 0, r: x.rp_inf ? Infinity : 0, s: x.sh_inf ? Infinity : 0 };
    });
  S.dwell = {};
  if (rs[12] && !rs[12].error)
    (rs[12].data || []).forEach((x: any) => {
      S.dwell[x.review_id] = { v: +x.views || 0, ms: +x.total_ms || 0, k: +x.skips || 0 };
    });
  const more = await Promise.all([loadMosaic(mosP), loadSotd(sdP), loadWotd(wdP)]);
  S.mosOK = more[0];
  S.sotdOK = more[1];
  S.wotdOK = more[2];
  S.loadedAt = Date.now();
  emit();
}

export function resetStore() {
  S.user = null;
  S.uid = null;
  S.email = '';
  S.accts = [];
  S.reviews = [];
  S.later = [];
  S.plats = [];
  S.mos = {};
  S.platOK = false;
  S.laterOK = false;
  S.mosOK = false;
  S.dm = [];
  S.dmPend = [];
  S.likes = {};
  S.likeAt = {};
  S.reposts = {};
  S.comments = {};
  S.sotd = { days: {}, entries: {}, admin: false };
  S.sotdOK = false;
  S.wotd = { days: {}, admin: false };
  S.wotdOK = false;
  S.scope = 'all';
  S.sort = 'new';
  S.q = '';
  S.cm = {};
  S.draft = {};
  S.sent = {};
  emit();
}
