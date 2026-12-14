import { Image } from 'expo-image';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, StyleSheet, useWindowDimensions, View } from 'react-native';

import { kvGet, kvSet } from '@/lib/kv';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import { artAt, okArt, shuffle } from '@/lib/util';

// The sign-in mosaic: review artwork from Mosaic on ~360 small tiles behind the form, a few turning over to new covers all the time.
// Signing in, the tiles turn away to show the app (taking turns: a left-to-right wave, or all at once with a big M that waits a
// second); signing out, they turn in over the app before the sign-in page appears. As on the website.

const N = 360;
const MHOLD = 1000;
const TURN = 450;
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

// artwork from reviews on Mosaic; while there are only a few, other releases by the reviewed artists top it up (kept for a day)
let POOL: string[] = [];
export async function loadPool(): Promise<string[]> {
  const c = kvGet<{ t: number; a: string[] } | null>('ln_amz2', null);
  if (c && Array.isArray(c.a) && c.a.length) {
    POOL = c.a.filter(okArt);
    if (Date.now() - (+c.t || 0) < 864e5) return POOL;
  }
  try {
    const r = await supabase.from('reviews').select('art,artist').not('art', 'is', null).order('created_at', { ascending: false }).limit(1000);
    const R: any[] = r.error ? [] : r.data || [];
    let arts = [...new Set(R.map((x) => x.art).filter(okArt))];
    if (arts.length < 324) {
      const cnt: Record<string, number> = {};
      R.forEach((x) => {
        const n = String(x.artist || '').trim();
        if (n) cnt[n] = (cnt[n] || 0) + 1;
      });
      const top = Object.keys(cnt)
        .sort((x, y) => cnt[y] - cnt[x])
        .slice(0, 12);
      const more = await Promise.all(
        top.map((n) =>
          fetch('https://itunes.apple.com/search?media=music&entity=album&limit=25&term=' + encodeURIComponent(n))
            .then((x) => (x.ok ? x.json() : { results: [] }))
            .then((j: any) =>
              (j.results || [])
                .filter((t: any) => String(t.artistName || '').toLowerCase() === n.toLowerCase() && okArt(t.artworkUrl100))
                .map((t: any) => t.artworkUrl100 as string),
            )
            .catch(() => [] as string[]),
        ),
      );
      arts = [...new Set(arts.concat(...more))].slice(0, 470);
    }
    if (arts.length) {
      kvSet('ln_amz2', { t: Date.now(), a: arts });
      POOL = arts;
    }
  } catch {}
  return POOL;
}
export function addToPool(arts: string[]) {
  POOL = [...new Set(POOL.concat(arts.filter(okArt)))];
}

// which animation plays next: even turns the left-to-right wave, odd turns the M (its direction moves on each time)
function nextFx() {
  const n = Math.max(0, Math.floor(+kvGet<number>('ln_tfx', 0) || 0));
  kvSet('ln_tfx', (n + 1) % 1000);
  return n;
}

export type WallMode = 'idle' | 'leave' | 'arrive';

type Fx = { useM: boolean; dr: (typeof MDIR)[number] };

const Tile = memo(function Tile({
  q,
  i,
  art,
  px,
  reg,
  prog,
  mode,
  fx,
  W,
  H,
}: {
  q: Q;
  i: number;
  art: string;
  px: number;
  reg: { current: Record<number, (u: string) => boolean> };
  prog: Animated.Value;
  mode: WallMode;
  fx: Fx;
  W: number;
  H: number;
}) {
  const [front, setFront] = useState(art);
  const [back, setBack] = useState<string | null>(null);
  const [flip] = useState(() => new Animated.Value(0));
  const how = useRef<{ ax: 'X' | 'Y'; sg: number }>({ ax: 'Y', sg: 1 });
  useEffect(() => setFront(art), [art]);
  useEffect(() => {
    reg.current[i] = (u: string) => {
      if (back) return false;
      how.current = { ax: Math.random() < 0.5 ? 'X' : 'Y', sg: Math.random() < 0.5 ? 1 : -1 };
      setBack(u);
      return true;
    };
  }, [back, i, reg]);
  useEffect(() => {
    if (!back) return;
    flip.setValue(0);
    Animated.timing(flip, { toValue: 1, duration: 600, easing: Easing.bezier(0.4, 0, 0.2, 1), useNativeDriver: true }).start(() => {
      setFront(back);
      setBack(null);
      flip.setValue(0);
    });
  }, [back, flip]);

  // signing in or out: this tile's turn starts after its delay
  let outer: any = undefined;
  if (mode !== 'idle') {
    const leave = mode === 'leave';
    const d = fx.useM ? (q.m ? MHOLD : 0) : leave ? Math.round((q.x / W) * 480 + (q.y / H) * 60) : Math.round((1 - q.x / W) * 480 + (q.y / H) * 60);
    const dir = fx.useM ? fx.dr : 'w';
    const ax = dir === 'l' || dir === 'r' ? 'rotateY' : 'rotateX';
    // leaving: w and u turn up (X 90), d down (X -90), l to the left (Y -90), r to the right (Y 90); arriving turns in the other way
    const end = leave
      ? dir === 'l'
        ? -90
        : dir === 'r'
          ? 90
          : dir === 'd'
            ? -90
            : 90
      : dir === 'l'
        ? 90
        : dir === 'r'
          ? -90
          : dir === 'd'
            ? 90
            : -90;
    const rot = prog.interpolate({
      inputRange: [d, d + TURN / 2, d + TURN],
      outputRange: leave ? ['0deg', end * 0.25 + 'deg', end + 'deg'] : [end + 'deg', end * 0.25 + 'deg', '0deg'],
      extrapolate: 'clamp',
    });
    const op = prog.interpolate({
      inputRange: leave ? [d + TURN - 5, d + TURN] : [d, d + 5],
      outputRange: leave ? [1, 0] : [0, 1],
      extrapolate: 'clamp',
    });
    outer = { opacity: op, transform: [{ perspective: 600 }, ax === 'rotateY' ? { rotateY: rot } : { rotateX: rot }] };
  }

  const g = (i * 47) % 360;
  const face = { position: 'absolute' as const, left: 0, top: 0, right: 0, bottom: 0, borderRadius: 3, overflow: 'hidden' as const, backfaceVisibility: 'hidden' as const, backgroundColor: `hsl(${g},45%,32%)` };
  const { ax, sg } = how.current;
  const fr = flip.interpolate({ inputRange: [0, 1], outputRange: ['0deg', 180 * sg + 'deg'] });
  const br = flip.interpolate({ inputRange: [0, 1], outputRange: [-180 * sg + 'deg', '0deg'] });
  const rk = ax === 'X' ? 'rotateX' : 'rotateY';
  return (
    // its own layer (never merged into the wall), so a tile turning over can't cut into the tiles and shade around it
    <Animated.View collapsable={false} style={[{ position: 'absolute', left: q.x + 1, top: q.y + 1, width: q.w - 2, height: q.h - 2 }, outer]}>
      <Animated.View style={[face, back ? { transform: [{ perspective: 600 }, { [rk]: fr } as any] } : null]}>
        {front ? <Image source={{ uri: artAt(front, px) }} style={StyleSheet.absoluteFill} transition={400} /> : null}
      </Animated.View>
      {back ? (
        <Animated.View style={[face, { transform: [{ perspective: 600 }, { [rk]: br } as any] }]}>
          <Image source={{ uri: artAt(back, px) }} style={StyleSheet.absoluteFill} />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
});

export function MosaicWall({ mode, onDone }: { mode: WallMode; onDone?: () => void }) {
  const { t } = useTheme();
  const { width: W, height: H } = useWindowDimensions();
  const G = useMemo(() => mGrid(W, H, N), [W, H]);
  const px = Math.min(W / G.cols, H / G.rows) * 3 <= 100 ? 100 : 160;
  const [pool, setPool] = useState<string[]>(POOL);
  const arts = useMemo(() => spread(G.t.length, G.cols, pool), [G, pool]);
  const reg = useRef<Record<number, (u: string) => boolean>>({});
  const [prog] = useState(() => new Animated.Value(0));
  const fx = useMemo<Fx>(() => {
    if (mode === 'idle') return { useM: false, dr: 'l' };
    const n = nextFx();
    return { useM: n % 2 === 1, dr: MDIR[Math.floor(n / 2) % 4] };
  }, [mode]);
  const [calm, setCalm] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setCalm, () => {});
    let live = true;
    loadPool().then((p) => {
      if (live && p.length && p !== pool) setPool(p);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // a tile turns over to a new cover every half second (not while signing in or out, or with reduced motion)
  useEffect(() => {
    if (mode !== 'idle' || calm || pool.length < 2) return;
    const iv = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      const i = Math.floor(Math.random() * G.t.length);
      const shown = new Set(arts);
      const free = pool.filter((u) => !shown.has(u));
      const u = free.length ? free[Math.floor(Math.random() * free.length)] : pool[Math.floor(Math.random() * pool.length)];
      if (u && u !== arts[i]) {
        reg.current[i]?.(u);
        arts[i] = u;
      }
    }, 500);
    return () => clearInterval(iv);
  }, [mode, calm, pool, G, arts]);

  // signing in or out: run the turn, then say so
  useEffect(() => {
    if (mode === 'idle') return;
    if (calm) {
      onDone?.();
      return;
    }
    let mx = 0;
    G.t.forEach((q) => {
      const d = fx.useM ? (q.m ? MHOLD : 0) : Math.round(480 + (q.y / H) * 60);
      if (d > mx) mx = d;
    });
    prog.setValue(0);
    const total = mx + TURN + 40;
    Animated.timing(prog, { toValue: total, duration: total, easing: Easing.linear, useNativeDriver: true }).start(() => onDone?.());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, calm]);

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: mode === 'leave' ? 'transparent' : mode === 'arrive' ? 'transparent' : t.bg }]}>
      {G.t.map((q, i) => (
        <Tile key={i} q={q} i={i} art={arts[i]} px={px} reg={reg} prog={prog} mode={mode} fx={fx} W={W} H={H} />
      ))}
      {mode === 'idle' ? <View style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, opacity: 0.38 }]} /> : null}
    </View>
  );
}
