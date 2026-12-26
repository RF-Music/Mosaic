import { kvGet, kvSet } from './kv';
import { MOSN, S, cmN, feed, infoKey, likeN, mosKey, mosOf, revOf, revSong, rpN, shN, type Review } from './store';
import { supabase } from './supabase';
import { okArt } from './util';

// What Listen plays, and in what order, as on the website. Each tile gets a score:
// - newer tiles count a bit more (fading over about a month)
// - tiles with more likes, comments, reposts and shares are pushed a bit harder, on a log scale so one huge count can't take over
// - anything you've already seen in Listen is pushed right down, and comes back gradually over the next few weeks; a song you've
//   heard through someone else's tile is pushed down half as hard, and each extra time you've seen something pushes it a bit more
// - your own tiles count for half
// - reviews people linger on are pushed up and ones people skip past are held back (once there are a few views)
// The order is then drawn at random, weighted by score, so it's different every time you open Listen. The tiles come from the home
// page with its filters (or someone's mosaic, in its own order); one per song, the best-scoring one. What you've seen is remembered on
// this phone.

const LSEEN = 'ln_lseen';
type Seen = { n: number; t: number };
function seenAll(): Record<string, Seen> {
  const o = kvGet<Record<string, Seen>>(LSEEN, {});
  return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
}
export function markSeen(r: Review) {
  const o = { ...seenAll() },
    now = Date.now();
  ['r:' + r.id, 's:' + infoKey(revSong(r))].forEach((k) => {
    const e = o[k] || { n: 0, t: 0 };
    o[k] = { n: Math.min(9, (+e.n || 0) + 1), t: now };
  });
  const ks = Object.keys(o);
  if (ks.length > 800)
    ks.sort((a, b) => o[a].t - o[b].t)
      .slice(0, ks.length - 700)
      .forEach((k) => delete o[k]);
  kvSet(LSEEN, o);
}
function fade(e: Seen, now: number) {
  const d = Math.max(0, (now - e.t) / 864e5);
  return (0.1 + 0.9 * (1 - Math.exp(-d / 10))) * Math.pow(0.8, Math.max(0, (+e.n || 1) - 1));
}
function dwellBoost(id: number) {
  const d = S.dwell[id];
  if (!d || !d.v) return 1;
  const avg = d.ms / d.v / 1000,
    sk = d.k / d.v,
    raw = Math.max(0.35, Math.min(2.6, (0.45 + avg / 10) * (1.15 - 0.7 * sk))),
    w = d.v / (d.v + 4);
  return 1 + w * (raw - 1);
}
function score(r: Review, seen: Record<string, Seen>, now: number) {
  let I = likeN(r.id) + 2 * cmN(r.id) + 2 * rpN(r.id) + shN(r.id);
  I = Number.isFinite(I) ? Math.min(1000, I) : 1000;
  const t = Date.parse(r.date),
    age = Number.isFinite(t) ? Math.max(0, (now - t) / 864e5) : 0,
    fresh = 0.55 + Math.exp(-age / 30),
    eng = 1 + 0.3 * Math.log2(1 + I),
    er = seen['r:' + r.id],
    es = seen['s:' + infoKey(revSong(r))],
    sf = er ? fade(er, now) : es ? 0.5 + 0.5 * fade(es, now) : 1;
  return fresh * eng * sf * (r.user === S.user ? 0.5 : 1) * dwellBoost(r.id);
}

// a mosaic's reviews, in the order they were tiled, to scroll through. (A tile from before reviews could be tiled has only its song: that
// person's own review of it, if they've written one)
export function mosaicReviews(name: string | null | undefined): Review[] {
  return mosOf(name)
    .slice(0, MOSN)
    .map((it) => (it.rid ? revOf(it.rid) : undefined) || S.reviews.find((r) => r.user === name && !r.anon && !r.via && mosKey(r) === mosKey(it)))
    .filter((r, i, l): r is Review => !!r && okArt(r.art) && l.indexOf(r) === i);
}

// Listen's tiles: from the home page's list (its filters), or someone's mosaic
export function listenItems(who: string | null): Review[] {
  if (who) return mosaicReviews(who);
  const seen = seenAll(),
    now = Date.now(),
    best: Record<string, { r: Review; sc: number }> = {};
  feed().forEach((r) => {
    if (!okArt(r.art) || r.via) return;
    const k = infoKey(revSong(r)),
      sc = score(r, seen, now);
    if (!best[k] || sc > best[k].sc) best[k] = { r, sc };
  });
  return Object.values(best)
    .map((x) => ({ r: x.r, w: Math.pow(Math.random(), 1 / Math.max(1e-6, x.sc)) }))
    .sort((a, b) => b.w - a.w)
    .slice(0, 100)
    .map((x) => x.r);
}

// Listen learns from how long people stay: every slide you settle on records how long you stayed (up to 45s; under 2.5s counts as
// a skip). Your own reviews don't count, and the database counts you once per review per half hour
export function logDwell(r: Review | undefined, ms: number) {
  if (!r || !S.user || r.user === S.user || !(ms >= 0)) return;
  ms = Math.min(45000, Math.round(ms));
  const d = (S.dwell[r.id] = S.dwell[r.id] || { v: 0, ms: 0, k: 0 });
  d.v++;
  d.ms += ms;
  if (ms < 2500) d.k++;
  if (S.uid) Promise.resolve(supabase.rpc('log_listen', { rid: r.id, ms })).catch(() => {});
}

// how much a slide glows from its stars: nothing at 3 or under, a little at 3.5, a soft glow at 4, the full glow at 5
export function glowOf(v: number) {
  return Math.pow(Math.max(0, Math.min(1, (v - 3) / 2)), 1.3);
}
