import * as Haptics from 'expo-haptics';
import { Image, type ImageRef } from 'expo-image';
import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, AppState, Easing, StyleSheet, useWindowDimensions, View } from 'react-native';

import { loadPool, mGrid, poolNow, spread } from '@/components/mosaic-wall';
import { coverBox } from '@/lib/covers';
import { S, type SdSong } from '@/lib/store';
import { play, prime, turnAway, turnIn, type Turn } from '@/lib/turns';
import { artAt, bigArt, okArt, shuffle } from '@/lib/util';

export type Rect = { x: number; y: number; w: number; h: number };

/* ---------- Song of the Day's opening ----------
   As on the website, one movement about four seconds long: covers grow out from under your finger until they fill the screen, and hold
   still for a second; a wave rolls over them and turns every one; then one near the middle lifts off and turns over into today's song
   as it grows into its place on the page, while the rest turn away from it and let the page through.

   Everything it needs is there before it starts. Its covers are fetched while nothing else is going on (sdAhead), and the wall is put
   together, unseen, while you're still choosing between the song and the word (sdWarm), so it starts the moment you tap (sdGo) with
   every cover already on its tile. The song's page is put in place behind them during the second they hold still.

   Each tile has two sides: the cover it comes in with, and the one the wave turns it over to. The phone keeps a finished picture of
   each side (rasterized) and only ever moves that, one side of a tile at a time, so a screen full of them turns at full speed. */

// how many covers, in how many rings and lines; how many different ones, and how big they're asked for
const N = 96;
const RINGS = 12;
const LINES = 22;
const KINDS = 56;
const PX = 160;
// the timing, in milliseconds from the first cover: the rings come in over IN_S (each takes IN_T) and hold still for HOLD (a second, to
// look at: the last of them settle, and the first turns begin, too gently to see); the wave sets off at WAVE, rolling down over WAVE_S
// (each turn WAVE_T); then the song lifts off and flies for FLY while the rest turn away, from OUT after it, over OUT_S
const IN_S = 380,
  IN_T = 400;
const COVERED = IN_S + IN_T + 10;
const HOLD = 860;
const WAVE = COVERED + HOLD,
  WAVE_S = 560,
  WAVE_T = 460;
const LIFT = WAVE + WAVE_S + WAVE_T + 10;
const FLY = 980,
  OUT = 150,
  OUT_S = 450,
  OUT_T = 330;
const DARK = '#08070b';

/* ---------- its covers: a few dozen for the wall, and today's big one ---------- */
const box = coverBox();
let stock: { art: string; urls: string[]; ok: Promise<void> } | null = null;
// fetched ahead of time. (Today's own isn't among them: it would give the song away)
export function sdAhead(song: SdSong) {
  if (stock && stock.art === song.art) return stock;
  box.clear();
  const k = artAt(song.art, 100);
  const pool = [...new Set(poolNow().concat(S.reviews.map((r) => r.art).filter(okArt)))].filter((u) => artAt(u, 100) !== k);
  const urls = shuffle(pool)
    .slice(0, KINDS)
    .map((u) => artAt(u, PX));
  box.get(bigArt(song.art));
  return (stock = { art: song.art, urls, ok: box.some(urls, 44) });
}
// today's big cover, if it's ready: the page shows the very picture that lands on it
export const sdCover = (art: string) => box.now(bigArt(art));
// the ones that are ready, dealt out over the tiles, two for each. null: there aren't enough of them
function deal(n: number, cols: number) {
  const l = stock ? stock.urls.filter(box.now) : [];
  if (l.length < 8) return null;
  const a = spread(n, cols, l),
    b = spread(n, cols, l);
  // no tile turns over to the cover it's already showing
  b.forEach((u, i) => {
    if (u !== a[i]) return;
    const j = (i + 1) % b.length;
    b[i] = b[j];
    b[j] = u;
  });
  const of = (u: string) => ({ u, r: box.now(u)! });
  return { a: a.map(of), b: b.map(of) };
}

/* ---------- what it's doing: off, made ready, running, the song lifting off (the page shows through), landed ---------- */
type Phase = 'off' | 'ready' | 'run' | 'lift' | 'land';
type Job = { n: number; phase: Phase; song: SdSong | null; at: { x: number; y: number } | null; solid: boolean };
let job: Job = { n: 0, phase: 'off', song: null, at: null, solid: false };
let covered: (() => void) | null = null;
let target: (() => Promise<Rect | null>) | null = null;
let asked = 0;
let spot: { x: number; y: number } | null = null;
const subs = new Set<() => void>();
function set(x: Partial<Job>) {
  job = { ...job, ...x };
  subs.forEach((f) => f());
}
function sub(f: () => void) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}
export function useSdPhase() {
  return useSyncExternalStore(sub, () => job.phase);
}
export const sdRunning = () => job.phase === 'run' || job.phase === 'lift' || job.phase === 'land';
// the page says where its cover sits, for the one that lifts off to land on
export function sdTarget(f: (() => Promise<Rect | null>) | null) {
  target = f;
}
// got ready, out of sight, as soon as its covers are; at: where the tap will most likely be
export function sdWarm(song: SdSong, at: { x: number; y: number }) {
  if (sdRunning() || (job.phase === 'ready' && job.song && job.song.art === song.art)) return;
  const me = ++asked;
  spot = at;
  sdAhead(song).ok.then(() => {
    if (me === asked && !sdRunning()) set({ n: job.n + 1, phase: 'ready', song, at, solid: false });
  });
}
// not wanted after all (you chose the word, or went to another page)
export function sdCool() {
  asked++;
  if (job.phase === 'ready') set({ phase: 'off', song: null });
}
// off it goes. solid: there's nothing to see behind it yet (the page was opened some other way), so it starts on black. then: called
// once the covers hide everything behind them
export function sdGo(song: SdSong, solid: boolean, then: () => void) {
  if (sdRunning()) return;
  asked++;
  covered = then;
  if (job.phase === 'ready' && job.song && job.song.art === song.art && !solid) set({ phase: 'run' });
  else {
    sdAhead(song);
    set({ n: job.n + 1, phase: 'run', song, at: solid ? null : spot, solid });
  }
}
// over, however it ended
function done() {
  const c = covered;
  covered = null;
  c?.();
  set({ phase: 'off', song: null });
  stock = null;
  box.clear();
}
// f, once it's over (straight away if it isn't running); gives back a way to call it off
export function sdAfter(f: () => void) {
  if (!sdRunning()) {
    f();
    return () => {};
  }
  const off = sub(() => {
    if (sdRunning()) return;
    off();
    f();
  });
  return off;
}

// over everything, at the app's root
export function SdIntroHost() {
  const j = useSyncExternalStore(sub, () => job);
  if (j.phase === 'off' || !j.song) return null;
  return <Wall key={j.n} song={j.song} at={j.at} solid={j.solid} run={j.phase !== 'ready'} />;
}

/* ---------- how things move ---------- */
// into place, a hair past and back
const landing = (p: number) => 1 + 2.2 * Math.pow(p - 1, 3) + 1.2 * Math.pow(p - 1, 2);
const away = (p: number) => p * p;
// a spring: springs up, then glides in, a hair past, and settles
const spring = (t: number) => (t <= 0 ? 0 : 1 - Math.exp(-6.4 * t) * (Math.cos(3.6 * t) + (6.4 / 3.6) * Math.sin(3.6 * t)));

type Q = { x: number; y: number; w: number; h: number };
// how far each tile is from a point, 0 to 1
function reach(t: Q[], x: number, y: number) {
  const d = t.map((q) => Math.hypot(q.x + q.w / 2 - x, q.y + q.h / 2 - y)),
    far = Math.max(1, ...d);
  return d.map((v) => v / far);
}
const clamp = 'clamp' as const;

function Wall({ song, at, solid, run }: { song: SdSong; at: { x: number; y: number } | null; solid: boolean; run: boolean }) {
  const { width: W, height: H } = useWindowDimensions();
  const G = useMemo(() => mGrid(W, H, N), [W, H]);
  const [arts, setArts] = useState(() => deal(G.t.length, G.cols));
  // it's put together a few tiles at a time, nearest the finger first, so getting ready never holds up what's on the screen
  const [near] = useState(() => reach(G.t, at ? at.x : W / 2, at ? at.y : H * 0.45));
  const [rank] = useState(() => {
    const r: number[] = [];
    near
      .map((d, i) => [d, i])
      .sort((a, b) => a[0] - b[0])
      .forEach(([, i], k) => (r[i] = k));
    return r;
  });
  const [here, setHere] = useState(0);
  useEffect(() => {
    if (run || here >= G.t.length) return;
    const f = requestAnimationFrame(() => setHere(here + 9));
    return () => cancelAnimationFrame(f);
  }, [run, here, G]);

  // coming in: rings from where you tap
  const [inn] = useState(() =>
    Array.from({ length: RINGS }, (_, k) => {
      const v = new Animated.Value(0);
      return {
        turn: { v, at: (k / (RINGS - 1)) * IN_S, ms: IN_T } as Turn,
        show: v.interpolate({ inputRange: [0, 0.4], outputRange: [0, 1], extrapolate: clamp }),
        grow: v.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }),
      };
    }),
  );
  // the wave: lines from top to bottom, a little ahead on the left, each tile a line early or late so it doesn't march. (The light goes
  // as a side turns edge-on: what's behind it is black)
  const [wave] = useState(() =>
    Array.from({ length: LINES }, (_, k) => {
      const a = new Animated.Value(0),
        b = new Animated.Value(0),
        t = WAVE + (k / (LINES - 1)) * WAVE_S,
        half = WAVE_T / 2;
      return {
        a: { v: a, at: t, ms: half } as Turn,
        b: { v: b, at: t + half, ms: half } as Turn,
        dimA: a.interpolate({ inputRange: [0, 0.5, 0.99, 1], outputRange: [1, 0.78, 0.42, 0], extrapolate: clamp }),
        upA: a.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12], extrapolate: clamp }),
        rotA: a.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] }),
        dimB: b.interpolate({ inputRange: [0, 0.01, 0.5, 1], outputRange: [0, 0.42, 0.78, 1], extrapolate: clamp }),
        upB: b.interpolate({ inputRange: [0, 1], outputRange: [1.12, 1], extrapolate: clamp }),
        rotB: b.interpolate({ inputRange: [0, 1], outputRange: ['-90deg', '0deg'] }),
      };
    }),
  );
  const [of] = useState(() =>
    G.t.map((q) => {
      const d = (q.y / H) * 0.86 + (q.x / W) * 0.14;
      return wave[Math.max(0, Math.min(LINES - 1, Math.round(d * (LINES - 1) + (Math.random() - 0.5) * 1.4)))];
    }),
  );
  const [first] = useState(() =>
    G.t.map((_, i) => {
      const r = inn[Math.round(near[i] * (RINGS - 1))],
        l = of[i];
      return { opacity: Animated.multiply(r.show, l.dimA), transform: [{ perspective: 600 }, { scale: r.grow }, { scale: l.upA }, { rotateX: l.rotA }] };
    }),
  );
  const [second, setSecond] = useState<any[]>(() => of.map((l) => ({ opacity: l.dimB, transform: [{ perspective: 600 }, { scale: l.upB }, { rotateX: l.rotB }] })));
  // (all in place, and still unseen: its first moves are handed over too, a ring at a time)
  const ready = !run && here >= G.t.length;
  useEffect(() => {
    if (!ready) return;
    const tm = inn.map((x, k) => setTimeout(() => prime([x.turn.v]), 30 + k * 17));
    return () => tm.forEach(clearTimeout);
  }, [ready, inn]);
  const [back] = useState(() => new Animated.Value(solid ? 1 : 0));
  const [hush] = useState(() => new Animated.Value(0));
  const [lifted] = useState(() => new Animated.Value(0));
  const [fly] = useState(() => new Animated.Value(0));
  // once the page is in place behind: the tile that becomes the song, where it's going, and how the rest turn away from it
  const [end, setEnd] = useState<{ i: number; r: Rect; out: Turn[] } | null>(null);
  const endR = useRef<typeof end>(null);

  useEffect(() => {
    // the wall's covers are kept up to date for next time
    loadPool().catch(() => {});
  }, []);
  // it answers the tap at once: the page starts to darken. Put down half way through, it's finished when you pick the phone up again
  useEffect(() => {
    if (!run) return;
    if (!solid) Animated.timing(back, { toValue: 1, duration: IN_S + IN_T * 0.5, easing: Easing.in(Easing.quad), useNativeDriver: true }).start();
    const as = AppState.addEventListener('change', (x) => {
      if (x === 'background') done();
    });
    return () => as.remove();
  }, [run, solid, back]);
  // its covers still on their way (you tapped the moment the page came up, or it was opened some other way): it starts as soon as there
  // are enough of them, or goes without if they don't come
  useEffect(() => {
    if (!run || arts) return;
    let live = true;
    box.some(stock ? stock.urls : [], 30, 1200).then(() => {
      if (!live) return;
      const a = deal(G.t.length, G.cols);
      if (a) setArts(a);
      else done();
    });
    return () => {
      live = false;
    };
  }, [run, arts, G]);
  useEffect(() => {
    if (!run || !arts) return;
    let live = true;
    const tm: ReturnType<typeof setTimeout>[] = [];
    const later = (f: () => void, ms: number) => {
      tm.push(
        setTimeout(() => {
          if (live) f();
        }, ms),
      );
    };
    const t0 = Date.now();
    play(
      inn.map((x) => x.turn),
      landing,
      t0,
      later,
    );
    play(
      wave.map((x) => x.a),
      turnAway,
      t0,
      later,
    );
    play(
      wave.map((x) => x.b),
      turnIn,
      t0,
      later,
    );
    // nothing of the page can be seen now, and nothing's moving: the song's page goes in behind
    later(() => {
      const c = covered;
      covered = null;
      c?.();
    }, COVERED + 40);
    // where its cover sits, asked for once it's had time to be laid out
    const aim = async (tries: number) => {
      let r = target ? await target().catch(() => null) : null;
      if (!live || endR.current) return;
      if ((!r || !r.w) && tries > 0) return later(() => aim(tries - 1), 70);
      if (!r || !r.w) {
        const z = Math.min(W * 0.66, H * 0.46, 400);
        r = { x: (W - z) / 2, y: (H - z) / 2, w: z, h: z };
      }
      const cx = r.x + r.w / 2,
        cy = r.y + r.h / 2;
      let i = 0,
        best = 1e18;
      G.t.forEach((q, k) => {
        const d = (q.x + q.w / 2 - cx) ** 2 + (q.y + q.h / 2 - cy) ** 2 + Math.random() * q.w * q.w * 5;
        if (d < best) {
          best = d;
          i = k;
        }
      });
      // the rest turn away from it, ring by ring, each about the side that faces it
      const o = G.t[i],
        ox = o.x + o.w / 2,
        oy = o.y + o.h / 2,
        far = reach(G.t, ox, oy);
      const by: Record<string, { turn: Turn; dim: any; rot: any }> = {};
      const swap = lifted.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
      setSecond(
        G.t.map((q, k) => {
          const l = of[k],
            up = [{ perspective: 600 }, { scale: l.upB }, { rotateX: l.rotB }];
          // (the one that lifts off is swapped for the song that's about to fly, in the same place)
          if (k === i) return { opacity: Animated.multiply(l.dimB, swap), transform: up };
          const dx = q.x + q.w / 2 - ox,
            dy = q.y + q.h / 2 - oy,
            ring = Math.round(far[k] * (RINGS - 1)),
            [rot, deg] = Math.abs(dy) > Math.abs(dx) ? ['rotateX', dy > 0 ? -90 : 90] : ['rotateY', dx > 0 ? 90 : -90];
          let g = by[ring + (rot as string) + deg];
          if (!g) {
            const v = new Animated.Value(0);
            g = by[ring + (rot as string) + deg] = {
              turn: { v, at: LIFT + OUT + (ring / (RINGS - 1)) * OUT_S, ms: OUT_T },
              dim: v.interpolate({ inputRange: [0, 0.6, 0.97, 1], outputRange: [1, 0.75, 0.4, 0], extrapolate: clamp }),
              rot: { [rot]: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', deg + 'deg'] }) },
            };
          }
          return { opacity: Animated.multiply(l.dimB, g.dim), transform: [...up, g.rot] };
        }),
      );
      const out = Object.values(by).map((x) => x.turn);
      endR.current = { i, r, out };
      setEnd(endR.current);
      later(() => {
        if (Date.now() - t0 < WAVE + 100) prime(wave.map((x) => x.b.v));
        if (!off) prime([lifted, fly, hush, ...out.map((x) => x.v)]);
      }, 90);
    };
    // (what's still to come is handed over while they hold still: the wave's first half now, the rest once it's known where it's going)
    later(() => prime(wave.map((x) => x.a.v)), COVERED + 180);
    later(() => aim(8), COVERED + 300);
    // it lifts off, the wall hushes, and the rest turn away from it
    let off = false;
    const lift = () => {
      const e = endR.current;
      if (!e) {
        // (the page is slow to arrive: a moment more, or it's skipped)
        if (Date.now() - t0 < LIFT + 900) return later(lift, 40);
        return done();
      }
      off = true;
      const late = Date.now() - t0 - LIFT;
      e.out.forEach((x) => (x.at += late));
      // (the swap of its tile for it happens on the animation thread too, both in the same frame)
      Animated.timing(lifted, { toValue: 1, duration: 1, useNativeDriver: true }).start();
      Animated.timing(fly, { toValue: 1, duration: FLY, easing: Easing.linear, useNativeDriver: true }).start();
      Animated.timing(hush, { toValue: 1, duration: 720, easing: Easing.linear, useNativeDriver: true }).start();
      Animated.timing(back, { toValue: 0, duration: 420, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start();
      play(e.out, away, t0, later);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      set({ phase: 'lift' });
      later(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft).catch(() => {}), FLY * 0.62);
      // landed: the page shows its own cover, in exactly the same place, before this one goes
      later(() => set({ phase: 'land' }), FLY + 10);
      later(done, FLY + 110);
    };
    later(lift, LIFT);
    return () => {
      live = false;
      tm.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, arts]);

  return (
    <View
      pointerEvents={run ? 'auto' : 'none'}
      style={[StyleSheet.absoluteFill, { zIndex: 800, opacity: run ? 1 : 0 }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: DARK, opacity: back }]} />
      {/* (a layer of their own, so a tile's far side can't tip back through the dark behind it) */}
      <View style={StyleSheet.absoluteFill} collapsable={false}>
        {arts ? G.t.map((q, i) => (run || rank[i] < here ? <Tile key={i} q={q} a={arts.a[i].r} b={arts.b[i].r} fa={first[i]} fb={second[i]} /> : null)) : null}
      </View>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: DARK, opacity: hush.interpolate({ inputRange: [0, 0.36, 0.5, 1], outputRange: [0, 0.46, 0.42, 0] }) }]}
      />
      {end && arts ? <Flyer q={G.t[end.i]} r={end.r} from={arts.b[end.i]} to={bigArt(song.art)} fly={fly} show={lifted} /> : null}
    </View>
  );
}

const Tile = memo(function Tile({ q, a, b, fa, fb }: { q: Q; a: ImageRef; b: ImageRef; fa: any; fb: any }) {
  return (
    <View collapsable={false} style={{ position: 'absolute', left: q.x + 1, top: q.y + 1, width: q.w - 2, height: q.h - 2 }}>
      <Animated.View shouldRasterizeIOS style={[StyleSheet.absoluteFill, fa]}>
        <Image source={a} style={s.pic} />
      </Animated.View>
      <Animated.View shouldRasterizeIOS style={[StyleSheet.absoluteFill, fb]}>
        <Image source={b} style={s.pic} />
      </Animated.View>
    </View>
  );
});

// the cover that becomes today's song: laid out just where the page's own cover is, and moved there from its tile (so it's drawn at its
// full sharpness and nothing has to be laid out as it grows), turning over on the way
const Flyer = memo(function Flyer({ q, r, from, to, fly, show }: { q: Q; r: Rect; from: { u: string; r: ImageRef }; to: string; fly: Animated.Value; show: Animated.Value }) {
  // (its first side is asked for again at full size, in time for it to come up close)
  const [near, setNear] = useState<ImageRef | null>(null);
  const [big] = useState(() => box.now(to));
  useEffect(() => {
    let live = true;
    Image.loadAsync(bigArt(from.u)).then(
      (x) => {
        if (live) setNear(x);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [from.u]);
  const [m] = useState(() => {
    const K = 30,
      sc = (q.w - 2) / r.w,
      dx = q.x + q.w / 2 - (r.x + r.w / 2),
      dy = q.y + q.h / 2 - (r.y + r.h / 2);
    const at: number[] = [],
      x: number[] = [],
      y: number[] = [],
      z: number[] = [],
      f: string[] = [],
      b: string[] = [],
      sh: number[] = [];
    for (let k = 0; k <= K; k++) {
      const p = k / K,
        go = k === K ? 1 : spring(((p - 0.1) / 0.9) * 1.12),
        tn = k === K ? 1 : spring(((p - 0.06) / 0.94) * 1.25);
      at.push(p);
      x.push(dx * (1 - go));
      y.push(dy * (1 - go) - (k === K ? 0 : r.h * 0.05 * Math.sin(Math.PI * Math.min(1, p * 1.3))));
      z.push(sc + (1 - sc) * go + (k === K ? 0 : Math.sin(Math.PI * Math.min(1, p / 0.5)) * 0.3 * sc));
      f.push((-180 * tn).toFixed(2) + 'deg');
      b.push((180 - 180 * tn).toFixed(2) + 'deg');
      sh.push(0.5 * Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, tn)))));
    }
    const along = (o: any[]) => fly.interpolate({ inputRange: at, outputRange: o });
    return { move: [{ translateX: along(x) }, { translateY: along(y) }, { scale: along(z) }] as any, f: along(f), b: along(b), sh: along(sh) };
  });
  const pic = [StyleSheet.absoluteFill, { borderRadius: 6 }];
  const dark = <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: 6, backgroundColor: '#000', opacity: m.sh }]} />;
  return (
    <Animated.View pointerEvents="none" collapsable={false} style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, opacity: show, transform: m.move }}>
      <Animated.View style={[StyleSheet.absoluteFill, s.face, { transform: [{ perspective: 900 }, { rotateY: m.f }] }]}>
        <Image source={near || from.r} style={pic} />
        {dark}
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, s.face, { transform: [{ perspective: 900 }, { rotateY: m.b }] }]}>
        <Image source={big || { uri: to }} placeholder={{ uri: artAt(to, 100) }} style={pic} />
        {dark}
      </Animated.View>
    </Animated.View>
  );
});

const s = StyleSheet.create({
  face: { backfaceVisibility: 'hidden' },
  pic: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, borderRadius: 3 },
});
