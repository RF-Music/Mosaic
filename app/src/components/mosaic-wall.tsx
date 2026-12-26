import { Image, type ImageRef } from 'expo-image';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Dimensions, Easing, Keyboard, StyleSheet, useWindowDimensions, View } from 'react-native';

import { coverBox } from '@/lib/covers';
import { kvGet, kvSet } from '@/lib/kv';
import { Motion } from '@/lib/motion';
import { itunes, plain } from '@/lib/preview';
import { isSong } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import { play, prime, type Turn } from '@/lib/turns';
import { artAt, fold, okArt, okId, shuffle } from '@/lib/util';

// The sign-in mosaic: review artwork from Mosaic on ~360 small tiles behind the form, a few turning over to new covers all the time.
// Signing in, the tiles turn away to show the app (taking turns: a left-to-right wave, or all at once with a big M that waits a
// second); signing out, they turn in over the app before the sign-in page appears. As on the website. A tile is one picture lying
// flat, which the phone keeps finished (rasterized), so a screen full of them is quick to draw; it only has a second side while it's
// turning over to a new cover.

const N = 360;
const MHOLD = 1000;
const TURN = 380;
// the wave: how long it takes to cross (with a little more for the bottom of the screen), in how many steps
const WAVE = 480,
  DROP = 60,
  STEPS = 26;
const MDIR = ['l', 'u', 'r', 'd'] as const;

type Q = { x: number; y: number; w: number; h: number; m: boolean };

// the tile grid, and which tiles make up the M (it fills most of the screen)
export function mGrid(W: number, H: number, n: number) {
  const tsz = Math.sqrt((W * H) / n),
    cols = Math.max(5, Math.round(W / tsz)),
    rows = Math.max(5, Math.round(H / tsz));
  let mh = H * 0.76;
  const mw = Math.min(W * 0.86, mh * 1.8);
  mh = Math.min(mh, mw / 0.62);
  const mx = (W - mw) / 2,
    my = (H - mh) / 2,
    sw = mw < mh ? 0.21 : 0.17,
    iv = 0.31 + (sw - 0.17) * 1.6,
    ov = mw < mh ? 0.5 : 0.54;
  const P = [
    [0, 0],
    [sw, 0],
    [0.5, ov],
    [1 - sw, 0],
    [1, 0],
    [1, 1],
    [1 - sw, 1],
    [1 - sw, iv],
    [0.5, 0.83],
    [sw, iv],
    [sw, 1],
    [0, 1],
  ];
  function inM(x: number, y: number) {
    const u = (x - mx) / mw,
      v = (y - my) / mh;
    let c = false;
    if (u < 0 || u > 1 || v < 0 || v > 1) return false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const a = P[i],
        b = P[j];
      if (a[1] > v !== b[1] > v && u < ((b[0] - a[0]) * (v - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  const T: Q[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x0 = Math.round((c * W) / cols),
        x1 = Math.round(((c + 1) * W) / cols),
        y0 = Math.round((r * H) / rows),
        y1 = Math.round(((r + 1) * H) / rows);
      T.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, m: inM((x0 + x1) / 2, (y0 + y1) / 2) });
    }
  return { cols, rows, t: T };
}

// covers spread out: no cover stacks up in a column or sits next to itself
export function spread(n: number, C: number, pool: string[]) {
  const P = pool.length,
    out: string[] = [];
  if (!P) return Array(n).fill('');
  const src = shuffle(pool);
  if (P >= n) return src.slice(0, n);
  const use: Record<string, number> = {},
    at: Record<string, number[][]> = {},
    cc: Record<string, Record<number, number>> = {};
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / C),
      c = i % C;
    let best = '',
      bs = -1e9;
    for (let j = 0; j < P; j++) {
      const u = src[(i + j) % P],
        L = at[u];
      let ed = 99;
      if (L)
        for (const k of L) {
          const dr = Math.abs(r - k[0]),
            dc = Math.abs(c - k[1]),
            d = dc ? Math.max(dr, dc) : dr / 3;
          if (d < ed) ed = d;
        }
      const sc = Math.min(ed, 12) - (use[u] || 0) - ((cc[u] && cc[u][c]) || 0) * 6;
      if (sc > bs) {
        bs = sc;
        best = u;
      }
    }
    use[best] = (use[best] || 0) + 1;
    (at[best] = at[best] || []).push([r, c]);
    (cc[best] = cc[best] || {})[c] = ((cc[best] && cc[best][c]) || 0) + 1;
    out.push(best);
  }
  return out;
}

/* ---------- the covers there are for a wall ----------
   Artwork from reviews on Mosaic; while there are only a few, other records by the artists people have reviewed top it up: a handful
   from each, all looked up together by Apple's own ids. Each record goes in once, whatever editions there are of it. Kept for a day,
   with the record each one is. */
type Kept = { t: number; a: string[]; r?: string[] };
const KEEP = 'ln_amz3';
let POOL: string[] = [];
let REC: Record<string, string> = {};
let when = 0;
// which record a cover belongs to. The same record in another edition (deluxe, remastered) has the same cover at another address, so
// this is how two that look the same are told apart from two that don't
export function recKey(t: unknown, who: unknown) {
  const k = fold(t)
    .replace(/\s*[([].*$/, '')
    .replace(/\s+-\s+(?:single|ep)$/, '')
    .replace(/\s+(?:(?:super )?deluxe(?: edition| version)?|(?:expanded|anniversary|remastered|special|collector'?s) (?:edition|version)|remaster(?:ed)?)$/, '');
  return plain(who) + '|' + (plain(k) || plain(t));
}
export const recOf = (u: string) => REC[u] || '';
function fromKept() {
  const c = kvGet<Kept | null>(KEEP, null);
  if (!c || !Array.isArray(c.a) || !c.a.length) return;
  REC = {};
  c.a.forEach((u, i) => (REC[u] = (c.r || [])[i] || ''));
  POOL = c.a.filter(okArt);
  when = +c.t || 0;
}
let asking: Promise<string[]> | null = null;
export function loadPool(): Promise<string[]> {
  if (asking) return asking;
  if (!POOL.length) fromKept();
  if (POOL.length && Date.now() - when < 864e5) return Promise.resolve(POOL);
  asking = lookUp()
    .catch(() => {})
    .then(() => {
      asking = null;
      return POOL;
    });
  return asking;
}
async function lookUp() {
  const r = await supabase.from('reviews').select('art,artist,tid,type').not('art', 'is', null).order('created_at', { ascending: false }).limit(1000);
  const R: any[] = (r.error ? [] : r.data || []).filter(isSong);
  const pool: string[] = [],
    rec: Record<string, string> = {},
    got: Record<string, boolean> = {};
  const add = (u: unknown, k: string) => {
    if (pool.length >= 470 || !okArt(u)) return;
    const a = artAt(u, 160);
    if (rec[a] != null || (k && got[k])) return;
    rec[a] = k;
    if (k) got[k] = true;
    pool.push(a);
  };
  // which record each reviewed song is on, and Apple's id for who it's by
  const ids = [...new Set(R.map((x) => okId(x.tid)).filter(Boolean))].slice(0, 150);
  const T = ids.length ? await itunes('https://itunes.apple.com/lookup?id=' + ids.join(',')).catch(() => []) : [];
  const by: Record<string, any> = {},
    n: Record<string, number> = {};
  T.forEach((t) => {
    if (t.trackId) by[t.trackId] = t;
    if (t.collectionId && !by[t.collectionId]) by[t.collectionId] = t;
  });
  R.forEach((x) => {
    const t = by[x.tid];
    add(x.art, t && t.collectionName ? recKey(t.collectionName, t.collectionArtistName || t.artistName) : '');
    if (t && t.artistId) n[t.artistId] = (n[t.artistId] || 0) + 1;
  });
  if (pool.length < 324) {
    const top = Object.keys(n)
      .sort((x, y) => n[y] - n[x])
      .slice(0, 75);
    const some: string[][] = [];
    for (let i = 0; i < top.length; i += 15) some.push(top.slice(i, i + 15));
    const more = (await Promise.all(some.map((l) => itunes('https://itunes.apple.com/lookup?entity=album&limit=12&id=' + l.join(',')).catch(() => [])))).flat();
    // everyone's first, then everyone's second and so on, so no one artist fills it
    const nth: Record<string, number> = {};
    more
      .filter((t) => t.wrapperType === 'collection' && t.collectionName)
      .map((t) => ({ t, o: (nth[t.artistId] = (nth[t.artistId] || 0) + 1) }))
      .sort((x, y) => x.o - y.o)
      .forEach((x) => add(x.t.artworkUrl100, recKey(x.t.collectionName, x.t.artistName)));
  }
  if (pool.length < 240) {
    // (that came back thin: the most reviewed artists' records are searched for by name instead)
    const cnt: Record<string, number> = {};
    R.forEach((x) => {
      const w = String(x.artist || '').trim();
      if (w) cnt[w] = (cnt[w] || 0) + 1;
    });
    const top = Object.keys(cnt)
      .sort((x, y) => cnt[y] - cnt[x])
      .slice(0, 12);
    await Promise.all(
      top.map((w) =>
        itunes('https://itunes.apple.com/search?media=music&entity=album&limit=25&term=' + encodeURIComponent(w))
          .then((l) =>
            l.forEach((t) => {
              if (String(t.artistName || '').toLowerCase() === w.toLowerCase()) add(t.artworkUrl100, recKey(t.collectionName, t.artistName));
            }),
          )
          .catch(() => {}),
      ),
    );
  }
  if (!pool.length) return;
  when = Date.now();
  kvSet(KEEP, { t: when, a: pool, r: pool.map((u) => rec[u]) });
  POOL = pool;
  REC = rec;
}
// the ones already here, for something that can't wait
export function poolNow() {
  if (!POOL.length) fromKept();
  return POOL;
}

// which animation plays next: even turns the left-to-right wave, odd turns the M (its direction moves on each time)
function nextFx() {
  const n = Math.max(0, Math.floor(+kvGet<number>('ln_tfx', 0) || 0));
  kvSet('ln_tfx', (n + 1) % 1000);
  return n;
}

export type WallMode = 'idle' | 'leave' | 'arrive';

/* ---------- its covers ---------- */
const box = coverBox();
let walls = 0;
// the tiles on this phone, and how big their covers are asked for
function grid(W: number, H: number) {
  const G = mGrid(W, H, N);
  return { ...G, px: Math.min(W / G.cols, H / G.rows) * 3 <= 100 ? 100 : 160 };
}
let dealt: { n: number; pool: string[]; arts: string[] } | null = null;
// dealt out over the tiles (the same as last time, if it's the same covers: so the wall that's got ready is the one that comes in)
function deal(G: ReturnType<typeof grid>, pool: string[]) {
  if (dealt && dealt.n === G.t.length && dealt.pool === pool) return dealt.arts;
  dealt = { n: G.t.length, pool, arts: spread(G.t.length, G.cols, pool).map((u) => u && artAt(u, G.px)) };
  return dealt.arts;
}
// got ready as your menu opens, since that's where Sign out is; and let go again a while after, if there's no wall
export function wallAhead() {
  const { width, height } = Dimensions.get('window');
  loadPool().then(
    (pool) => {
      if (pool.length) box.some(deal(grid(width, height), pool));
    },
    () => {},
  );
}
export function wallAway() {
  setTimeout(() => {
    if (walls) return;
    dealt = null;
    box.clear();
  }, 5000);
}

// a tile's side: its cover, and how it's moving (nothing: it just lies there)
type Side = { n: number; r: ImageRef; how: any };
const swing = Easing.inOut(Easing.back(0.7));

// (reg: the wall keeps hold of each tile's way of being told to turn over)
type Tell = (u: string) => boolean;
const Tile = memo(function Tile({ q, i, u, reg, sway }: { q: Q; i: number; u: string; reg: (i: number, f: Tell | null) => void; sway: any }) {
  // one side, but for while it turns over: then the new one is on its back. Nothing on show is ever swapped: the new side simply stays,
  // and the old one is taken away once it's out of sight. (Until its first cover is ready there's nothing, and then it fades in)
  const [sides, setSides] = useState<Side[]>(() => {
    const r = box.now(u);
    return r ? [{ n: 0, r, how: null }] : [];
  });
  useEffect(() => {
    if (!u) return;
    let live = true;
    const put = (r: ImageRef, how: any) => setSides((x) => (x.length ? x : [{ n: 0, r, how }]));
    const now = box.now(u);
    if (now) put(now, null);
    else
      box.get(u).then((x) => {
        const r = x || box.any();
        if (!live || !r) return;
        const v = new Animated.Value(0);
        put(r, { opacity: v });
        requestAnimationFrame(() => Animated.timing(v, { toValue: 1, duration: 400, useNativeDriver: true }).start());
      });
    return () => {
      live = false;
    };
  }, [u]);
  // told to turn over to a new cover: once that's ready
  useEffect(() => {
    let live = true,
      busy = false;
    reg(i, (to) => {
      if (busy) return false;
      busy = true;
      box.get(to).then((r) => {
        if (!live) return;
        if (!r) return void (busy = false);
        const v = new Animated.Value(0),
          ax = Math.random() < 0.5 ? 'rotateX' : 'rotateY',
          deg = Math.random() < 0.5 ? 180 : -180;
        const turn = (from: number, till: number, show: number[], on: number[]) => ({
          opacity: v.interpolate({ inputRange: show, outputRange: on, extrapolate: 'clamp' }),
          transform: [{ perspective: 600 }, { [ax]: v.interpolate({ inputRange: [0, 1], outputRange: [from + 'deg', till + 'deg'] }) }],
        });
        setSides((x) => {
          const old = x[x.length - 1];
          return [...(old ? [{ ...old, how: turn(0, deg, [0.495, 0.5], [1, 0]) }] : []), { n: old ? old.n + 1 : 0, r, how: turn(-deg, 0, [0.5, 0.505], [0, 1]) }];
        });
        setTimeout(() => {
          if (!live) return;
          Animated.timing(v, { toValue: 1, duration: 640, easing: swing, useNativeDriver: true }).start(() => {
            busy = false;
            if (live) setSides((x) => x.slice(-1));
          });
        }, 50);
      });
      return true;
    });
    return () => {
      live = false;
      reg(i, null);
    };
  }, [i, reg]);
  return (
    // its own layer (never merged into the wall), so a tile turning over can't cut into the tiles and shade around it
    <Animated.View collapsable={false} style={[{ position: 'absolute', left: q.x + 1, top: q.y + 1, width: q.w - 2, height: q.h - 2 }, sway]}>
      {sides.map((x) => (
        <Animated.View key={x.n} shouldRasterizeIOS style={[StyleSheet.absoluteFill, x.how]}>
          <Image source={x.r} style={pic} />
        </Animated.View>
      ))}
    </Animated.View>
  );
});
const pic = { position: 'absolute' as const, left: 0, top: 0, right: 0, bottom: 0, borderRadius: 3 };

// quiet: the part of the screen (from and to, down it) with the sign-in card over it, where no tile turns
export function MosaicWall({ mode, onDone, quiet }: { mode: WallMode; onDone?: () => void; quiet?: { current: { from: number; to: number } | null } }) {
  const { t } = useTheme();
  const { width: W, height: H } = useWindowDimensions();
  const G = useMemo(() => grid(W, H), [W, H]);
  const [pool, setPool] = useState<string[]>(poolNow);
  const arts = useMemo(() => deal(G, pool), [G, pool]);
  const tell = useRef<Record<number, Tell | null>>({});
  const reg = useCallback((i: number, f: Tell | null) => {
    tell.current[i] = f;
  }, []);

  // (fresh covers for a wall that has none yet; one that's up already only takes them as its tiles turn over)
  const more = useRef(pool);
  useEffect(() => {
    let live = true;
    loadPool().then((p) => {
      if (!live || !p.length) return;
      more.current = p;
      setPool((x) => (x.length ? x : p));
    });
    walls++;
    return () => {
      live = false;
      walls--;
      wallAway();
    };
  }, []);

  // a tile turns over to a new cover every half second (not while signing in or out, while you're typing, or with reduced motion)
  useEffect(() => {
    if (mode !== 'idle' || !pool.length) return;
    const on = arts.slice();
    const iv = setInterval(() => {
      const l = more.current;
      if (Motion.calm || AppState.currentState !== 'active' || Keyboard.isVisible() || l.length < 2) return;
      const c = quiet?.current,
        open = G.t.map((_, i) => i).filter((i) => !c || G.t[i].y + G.t[i].h < c.from || G.t[i].y > c.to);
      if (!open.length) return;
      const i = open[Math.floor(Math.random() * open.length)];
      const shown = new Set(on);
      const free = l.map((u) => artAt(u, G.px)).filter((u) => !shown.has(u));
      const u = free.length ? free[Math.floor(Math.random() * free.length)] : artAt(l[Math.floor(Math.random() * l.length)], G.px);
      if (u !== on[i] && tell.current[i]?.(u)) on[i] = u;
    }, 500);
    return () => clearInterval(iv);
  }, [mode, pool, G, arts, quiet]);

  // signing in or out: which tiles turn together, when, and which way. Leaving, they turn up (or, for the M, up, down, left or right);
  // arriving, they turn in the other way
  const move = useMemo(() => {
    if (mode === 'idle') return null;
    const leave = mode === 'leave',
      n = nextFx(),
      useM = n % 2 === 1,
      dr = useM ? MDIR[Math.floor(n / 2) % 4] : 'u';
    const ax = dr === 'l' || dr === 'r' ? 'rotateY' : 'rotateX',
      deg = (dr === 'l' || dr === 'd' ? -90 : 90) * (leave ? 1 : -1) + 'deg';
    const by: Record<number, { turn: Turn; style: any }> = {};
    const of = G.t.map((q) => {
      const across = leave ? q.x / W : 1 - q.x / W;
      const at = useM ? (q.m ? MHOLD : 0) : (Math.round(((across * WAVE + (q.y / H) * DROP) / (WAVE + DROP)) * (STEPS - 1)) / (STEPS - 1)) * (WAVE + DROP);
      if (!by[at]) {
        const v = new Animated.Value(0);
        by[at] = {
          turn: { v, at, ms: TURN },
          style: {
            opacity: v.interpolate({ inputRange: [0, 0.01, 0.99, 1], outputRange: leave ? [1, 1, 1, 0] : [0, 1, 1, 1] }),
            transform: [{ perspective: 600 }, { [ax]: v.interpolate({ inputRange: [0, 1], outputRange: leave ? ['0deg', deg] : [deg, '0deg'] }) }],
          },
        };
      }
      return by[at].style;
    });
    const turns = Object.values(by).map((x) => x.turn);
    return { leave, of, turns, last: Math.max(...turns.map((x) => x.at)) + TURN };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);
  // (arriving, it's put together a few tiles at a time, out of sight, so the app under it never stops)
  const [here, setHere] = useState(mode === 'arrive' ? 0 : G.t.length);
  const all = here >= G.t.length;
  useEffect(() => {
    if (all) return;
    const f = requestAnimationFrame(() => setHere(here + 46));
    return () => cancelAnimationFrame(f);
  }, [here, all]);
  // then it goes, and says when it's done: leaving, once the app has had a moment to be put in place behind it; arriving, once its covers
  // are ready
  useEffect(() => {
    if (!move || !all) return;
    if (Motion.calm) {
      onDone?.();
      return;
    }
    let live = true;
    const tm: ReturnType<typeof setTimeout>[] = [];
    const later = (f: () => void, ms: number) => {
      tm.push(
        setTimeout(() => {
          if (live) f();
        }, ms),
      );
    };
    prime(move.turns.map((x) => x.v));
    const go = () => {
      play(move.turns, move.leave ? (p) => p * p : (p) => p * (2 - p), Date.now(), later);
      later(() => onDone?.(), move.last + 60);
    };
    if (move.leave) later(go, 200);
    else
      box.some(arts, Math.ceil(arts.length * 0.94), 900).then(() => {
        if (live) later(go, 34);
      });
    return () => {
      live = false;
      tm.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [move, all]);
  // the page's colour over them while the form is up: it clears as they leave, and comes over them once they're in
  const idle = mode === 'idle';
  const [wash] = useState(() => new Animated.Value(idle ? 1 : 0));
  useEffect(() => {
    Animated.timing(wash, { toValue: idle ? 1 : 0, duration: idle ? 320 : 180, useNativeDriver: true }).start();
  }, [idle, wash]);

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: idle ? t.bg : 'transparent' }]}>
      {/* (a layer of their own, so a tile's far side can't tip back through what's around them) */}
      <View collapsable={false} style={StyleSheet.absoluteFill}>
        {G.t.map((q, i) => (i < here ? <Tile key={i} q={q} i={i} u={arts[i]} reg={reg} sway={move ? move.of[i] : null} /> : null))}
      </View>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, opacity: wash.interpolate({ inputRange: [0, 1], outputRange: [0, 0.38] }) }]} />
    </View>
  );
}
