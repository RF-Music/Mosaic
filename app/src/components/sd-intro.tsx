import { Image, type ImageRef } from 'expo-image';
import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, AppState, Easing, StyleSheet, useWindowDimensions, View } from 'react-native';

import { loadPool, mGrid, poolNow, recKey, recOf } from '@/components/mosaic-wall';
import { coverBox } from '@/lib/covers';
import { knock, tick } from '@/lib/motion';
import { S, type SdSong } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import { play, prime, type Turn } from '@/lib/turns';
import { artAt, bigArt, okArt, shuffle } from '@/lib/util';

export type Rect = { x: number; y: number; w: number; h: number };

/* ---------- Song of the Day's opening ----------
   As on the website: a wall of covers like the sign-in page, every one of them different. They start turning over one at a time, slowly;
   then more and more of them, faster and faster; then they thin out and slow down again, and the last, near the middle, turns over to
   today's song. That tile grows slowly to exactly where the page's cover sits, as the rest fade out from it into the song's glow. The
   song's preview fades in under the turning covers, so you hear it before you see what it is. It plays through (about eight seconds).

   Everything it needs is there before it starts. Its covers are fetched while nothing else is going on (sdAhead), and the wall is put
   together, unseen, while you're still choosing between the song and the word (sdWarm), so it starts the moment you tap (sdGo) with
   every cover already on its tile. The song's page is put in place behind it before the first tile turns. */

// about how many covers, how many more turn up as tiles turn over, and how big they're asked for
const N = 200;
const FLIPS = 42;
const PX = 160;
// the timing, in milliseconds. The covers come in over SHOW, and then tiles set off turning: SLOW between the first and the second, each gap
// after that a bit shorter than the last (SHRINK) down to FAST, then longer and longer again. A tile takes LONG to turn while they're few,
// and QUICK when they're coming fast. REVEAL after the last sets off, one more turns over to today's song. GROW after that it grows into its
// place, over FLY, while the rest fade (each over FADE), the furthest starting FAR after the nearest
const SHOW = 250;
const SLOW = 340,
  FAST = 42,
  SHRINK = 0.78,
  LONG = 950,
  QUICK = 480,
  REVEAL = 430;
const GROW = 1180,
  FADE = 900,
  FAR = 1200;
export const FLY = 2400;
const RINGS = 14;
// a tile's turn: plain and even, stopping where it lands rather than gliding to a halt
const FLAP = Easing.bezier(0.45, 0, 0.5, 1);
const EASE = Easing.bezier(0.6, 0, 0.2, 1);
// when each of n turns sets off, and how long it takes
function beats(n: number) {
  const ramp = Math.min(9, Math.floor(n / 3)),
    least = Math.max(FAST, SLOW * SHRINK ** ramp);
  const gap = (i: number) => Math.max(least, SLOW * SHRINK ** Math.min(i, n - 2 - i));
  const l: { at: number; ms: number; slow: boolean }[] = [];
  for (let i = 0, at = 0; i < n; i++) {
    const g = gap(Math.min(i, n - 2));
    l.push({ at, ms: Math.round(QUICK + ((LONG - QUICK) * (g - FAST)) / (SLOW - FAST)), slow: g > 110 });
    at += g;
  }
  return l;
}

/* ---------- its covers: a couple of hundred for the wall, and today's big one ---------- */
const box = coverBox();
type Stock = { art: string; urls: string[]; ok: Promise<void> };
let stock: Stock | null = null;
// fetched ahead of time: every one different, and none of them today's in any edition, so nothing comes up twice (or gives the song away)
export function sdAhead(song: SdSong): Stock {
  if (stock && stock.art === song.art) return stock;
  box.clear();
  box.get(bigArt(song.art));
  const me: Stock = { art: song.art, urls: [], ok: Promise.resolve() };
  const key = artAt(song.art, PX),
    own = song.album ? recKey(song.album, song.artist) : '';
  me.ok = (poolNow().length ? Promise.resolve(poolNow()) : loadPool()).then((pool) => {
    if (stock !== me) return;
    const l = pool.length < 60 ? pool.concat(S.reviews.map((r) => r.art).filter(okArt)) : pool;
    const all = [...new Set(l.map((u) => artAt(u, PX)))].filter((u) => u !== key && !(own && recOf(u) === own));
    me.urls = shuffle(all).slice(0, N + FLIPS + 30);
    return box.some(me.urls, Math.ceil(me.urls.length * 0.92));
  });
  return (stock = me);
}
// today's big cover, if it's ready: the page shows the very picture that lands on it
export const sdCover = (art: string) => box.now(bigArt(art));
// the ones that are ready, dealt out: as many tiles as there are covers for (up to about 200), with one kept back for each turn, so no
// cover comes up twice. null: there aren't enough of them
type Plan = { G: ReturnType<typeof mGrid>; arts: string[]; more: string[] };
function deal(W: number, H: number): Plan | null {
  const l = stock ? stock.urls.filter((u) => box.now(u)) : [];
  if (l.length < 40) return null;
  const turns = Math.min(FLIPS, Math.floor(l.length / 4));
  let n = N,
    G = mGrid(W, H, n);
  while (G.t.length + turns > l.length && n > 20) {
    n = Math.floor(n * 0.94);
    G = mGrid(W, H, n);
  }
  return { G, arts: l.slice(0, G.t.length), more: l.slice(G.t.length, G.t.length + turns) };
}

/* ---------- what it's doing: off, made ready, running, the song growing into its place (the page shows through), landed ---------- */
type Phase = 'off' | 'ready' | 'run' | 'lift' | 'land';
type Job = { n: number; phase: Phase; song: SdSong | null; solid: boolean };
let job: Job = { n: 0, phase: 'off', song: null, solid: false };
let covered: (() => void) | null = null;
let target: (() => Promise<Rect | null>) | null = null;
let asked = 0;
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
// the page says where its cover sits, for the tile that becomes it to grow to
export function sdTarget(f: (() => Promise<Rect | null>) | null) {
  target = f;
}
// got ready, out of sight, as soon as its covers are
export function sdWarm(song: SdSong) {
  if (sdRunning() || (job.phase === 'ready' && job.song && job.song.art === song.art)) return;
  const me = ++asked;
  sdAhead(song).ok.then(() => {
    if (me === asked && !sdRunning()) set({ n: job.n + 1, phase: 'ready', song, solid: false });
  });
}
// not wanted after all (you chose the word, or went to another page)
export function sdCool() {
  asked++;
  if (job.phase === 'ready') set({ phase: 'off', song: null });
}
// off it goes. solid: there's nothing to see behind it yet (the page was opened some other way), so it hides it at once. then: called
// once the covers hide everything behind them
export function sdGo(song: SdSong, solid: boolean, then: () => void) {
  if (sdRunning()) return;
  asked++;
  covered = then;
  if (job.phase === 'ready' && job.song && job.song.art === song.art && !solid) set({ phase: 'run' });
  else {
    sdAhead(song);
    set({ n: job.n + 1, phase: 'run', song, solid });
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
  return <Wall key={j.n} song={j.song} solid={j.solid} run={j.phase !== 'ready'} />;
}

type Q = { x: number; y: number; w: number; h: number };
// (the wall keeps hold of each tile's way of being told to turn over to another cover, and how long to take over it)
type Tell = (u: string, ms: number) => boolean;

function Wall({ song, solid, run }: { song: SdSong; solid: boolean; run: boolean }) {
  const { t } = useTheme();
  const { width: W, height: H } = useWindowDimensions();
  const [plan, setPlan] = useState(() => deal(W, H));
  // the page's colour behind the covers
  const [back] = useState(() => new Animated.Value(solid ? 1 : 0));
  useEffect(() => {
    // the wall's covers are kept up to date for next time
    loadPool().catch(() => {});
  }, []);
  // it answers the tap at once. Put down half way through, it's finished when you pick the phone up again
  useEffect(() => {
    if (!run) return;
    if (!solid) Animated.timing(back, { toValue: 1, duration: SHOW, useNativeDriver: true }).start();
    const as = AppState.addEventListener('change', (x) => {
      if (x === 'background') done();
    });
    return () => as.remove();
  }, [run, solid, back]);
  // its covers still on their way (you tapped the moment the page came up, or it was opened some other way): it starts once most of them
  // are here, or after a moment with however many there are, or goes without if there are hardly any
  useEffect(() => {
    if (!run || plan) return;
    let live = true;
    const go = () => {
      if (!live) return;
      live = false;
      const p = deal(W, H);
      if (p) setPlan(p);
      else done();
    };
    stock?.ok.then(go, go);
    const tm = setTimeout(go, 1500);
    return () => {
      live = false;
      clearTimeout(tm);
    };
  }, [run, plan, W, H]);
  return (
    <View
      pointerEvents={run ? 'auto' : 'none'}
      style={[StyleSheet.absoluteFill, { zIndex: 800, opacity: run ? 1 : 0 }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, opacity: back }]} />
      {plan ? <Covers plan={plan} song={song} run={run} back={back} W={W} H={H} /> : null}
    </View>
  );
}

function Covers({ plan, song, run, back, W, H }: { plan: Plan; song: SdSong; run: boolean; back: Animated.Value; W: number; H: number }) {
  const { G, arts, more } = plan;
  // it's put together a few tiles at a time, so getting ready never holds up what's on the screen
  const [here, setHere] = useState(0);
  useEffect(() => {
    if (run || here >= G.t.length) return;
    const f = requestAnimationFrame(() => setHere(here + 16));
    return () => cancelAnimationFrame(f);
  }, [run, here, G]);
  const tell = useRef<Record<number, Tell | null>>({});
  const reg = useCallback((i: number, f: Tell | null) => {
    tell.current[i] = f;
  }, []);

  // the tile near the middle that becomes today's song
  const [hero] = useState(() => {
    let i = 0,
      best = 1e18;
    G.t.forEach((q, k) => {
      const d = (q.x + q.w / 2 - W / 2) ** 2 + (q.y + q.h / 2 - H / 2) ** 2 + Math.random() * q.w * q.w * 8;
      if (d < best) {
        best = d;
        i = k;
      }
    });
    return i;
  });
  // the rest fade out from it, ring by ring. (It's swapped for the cover that grows, in the same place)
  const [rings] = useState(() =>
    Array.from({ length: RINGS }, (_, k) => {
      const v = new Animated.Value(0);
      return { turn: { v, at: (k / (RINGS - 1)) * FAR, ms: FADE } as Turn, style: { opacity: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) } };
    }),
  );
  const [lifted] = useState(() => new Animated.Value(0));
  const [fades] = useState(() => {
    const o = G.t[hero],
      gone = { opacity: lifted.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) };
    return G.t.map((q, i) => {
      if (i === hero) return gone;
      const d = Math.min(FAR, Math.hypot(q.x + q.w / 2 - o.x - o.w / 2, q.y + q.h / 2 - o.y - o.h / 2) * 1.2);
      return rings[Math.round((d / FAR) * (RINGS - 1))].style;
    });
  });
  // the covers coming in, and the song growing
  const [show] = useState(() => new Animated.Value(0));
  const [fly] = useState(() => new Animated.Value(0));
  // where the page's cover sits, once it's in place behind
  const [rect, setRect] = useState<Rect | null>(null);

  useEffect(() => {
    if (!run) return;
    let live = true;
    const tm: ReturnType<typeof setTimeout>[] = [];
    const later = (f: () => void, ms: number) => {
      tm.push(
        setTimeout(() => {
          if (live) f();
        }, ms),
      );
    };
    const big = bigArt(song.art);
    Animated.timing(show, { toValue: 1, duration: SHOW, useNativeDriver: true }).start();
    // nothing of the page can be seen now, and nothing's turning yet: the song's page goes in behind, and what's to come at the end is
    // handed to the phone's animation thread
    later(() => {
      const c = covered;
      covered = null;
      c?.();
      prime([lifted, fly, ...rings.map((x) => x.turn.v)]);
    }, SHOW + 20);
    // the turns. The slow ones are near the middle, where you'll see them, each with a light tick as it lands; the rest are anywhere. (Never
    // the tile that's to be today's song)
    later(() => {
      const free: Record<number, number> = {},
        all = G.t.map((_, i) => i).filter((i) => i !== hero),
        mid = all.filter((i) => Math.abs(G.t[i].x + G.t[i].w / 2 - W / 2) < W * 0.38 && Math.abs(G.t[i].y + G.t[i].h / 2 - H / 2) < H * 0.3);
      const l = beats(more.length);
      l.forEach(({ at, ms, slow }, k) => {
        const open = (slow ? mid : all).filter((i) => (free[i] || 0) <= at),
          i = open[Math.floor(Math.random() * open.length)];
        if (i == null) return;
        free[i] = at + ms + 150;
        later(() => {
          if (tell.current[i]?.(more[k], ms) && slow) later(tick, ms * 0.88);
        }, at);
      });
      later(reveal, (l.length ? l[l.length - 1].at : 0) + REVEAL);
    }, SHOW + 200);
    // the last one turns over to today's song. (Its cover still on its way: it's given a moment, or it's skipped)
    const reveal = () => {
      aim(8);
      box.some([big], 1, 2000).then(() => {
        if (!live) return;
        if (!box.now(big) || !tell.current[hero]?.(big, 1000)) return done();
        later(knock, 900);
        later(grow, GROW);
      });
    };
    const aim = async (tries: number) => {
      const r = target ? await target().catch(() => null) : null;
      if (!live) return;
      if (r && r.w) return setRect(r);
      if (tries > 0) return later(() => aim(tries - 1), 70);
      const z = Math.min(W * 0.66, H * 0.46, 400);
      setRect({ x: (W - z) / 2, y: (H - z) / 2, w: z, h: z });
    };
    // it grows slowly to where the page's cover is, while the rest fade out from it and the glow shows through
    const grow = () => {
      Animated.timing(lifted, { toValue: 1, duration: 1, useNativeDriver: true }).start();
      Animated.timing(fly, { toValue: 1, duration: FLY, easing: EASE, useNativeDriver: true }).start();
      Animated.timing(back, { toValue: 0, delay: 300, duration: 1600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start();
      play(
        rings.map((x) => x.turn),
        (p) => p,
        Date.now(),
        later,
      );
      set({ phase: 'lift' });
      // landed: the page shows its own cover, in exactly the same place, before this one goes
      later(() => set({ phase: 'land' }), FLY + 10);
      later(done, Math.max(FLY, FAR + FADE) + 110);
    };
    // whatever happens, it never holds you up for longer than this
    later(done, 14000);
    return () => {
      live = false;
      tm.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  return (
    <>
      {/* (a layer of their own, so a tile's far side can't tip back through what's behind it) */}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: show }]} collapsable={false}>
        {G.t.map((q, i) => (run || i < here ? <Tile key={i} q={q} i={i} u={arts[i]} reg={reg} fade={fades[i]} /> : null))}
      </Animated.View>
      {rect ? <Grown q={G.t[hero]} r={rect} art={bigArt(song.art)} fly={fly} show={lifted} /> : null}
    </>
  );
}

// a tile's side: its cover, and how it's moving (nothing: it just lies there)
type Side = { n: number; r: ImageRef; how: any };

const Tile = memo(function Tile({ q, i, u, reg, fade }: { q: Q; i: number; u: string; reg: (i: number, f: Tell | null) => void; fade: any }) {
  // one side, but for while it turns over: then the new one is on its back, and the old one is taken away once it has gone round
  const [sides, setSides] = useState<Side[]>(() => {
    const r = box.now(u);
    return r ? [{ n: 0, r, how: null }] : [];
  });
  useEffect(() => {
    let live = true,
      busy = false;
    reg(i, (to, ms) => {
      const r = box.now(to);
      if (busy || !r) return false;
      busy = true;
      // they all turn the same way, top over, like a departure board
      const v = new Animated.Value(0);
      const turn = (from: number, till: number, at: number[], seen: number[]) => ({
        opacity: v.interpolate({ inputRange: at, outputRange: seen, extrapolate: 'clamp' }),
        transform: [{ perspective: 600 }, { rotateX: v.interpolate({ inputRange: [0, 1], outputRange: [from + 'deg', till + 'deg'] }) }],
      });
      setSides((x) => {
        const old = x[x.length - 1];
        return [...(old ? [{ ...old, how: turn(0, -180, [0.495, 0.5], [1, 0]) }] : []), { n: old ? old.n + 1 : 0, r, how: turn(180, 0, [0.5, 0.505], [0, 1]) }];
      });
      // (once its other side is in place)
      setTimeout(() => {
        if (!live) return;
        Animated.timing(v, { toValue: 1, duration: ms, easing: FLAP, useNativeDriver: true }).start(() => {
          busy = false;
          if (live) setSides((x) => x.slice(-1));
        });
      }, 50);
      return true;
    });
    return () => {
      live = false;
      reg(i, null);
    };
  }, [i, reg]);
  return (
    <Animated.View collapsable={false} style={[{ position: 'absolute', left: q.x + 1, top: q.y + 1, width: q.w - 2, height: q.h - 2 }, fade]}>
      {sides.map((x) => (
        <Animated.View key={x.n} shouldRasterizeIOS style={[StyleSheet.absoluteFill, x.how]}>
          <Image source={x.r} style={s.pic} />
        </Animated.View>
      ))}
    </Animated.View>
  );
});

// today's cover, growing out of its tile: laid out just where the page's own cover is, and moved there from the tile (so it's drawn at its
// full sharpness, and nothing has to be laid out as it grows)
const Grown = memo(function Grown({ q, r, art, fly, show }: { q: Q; r: Rect; art: string; fly: Animated.Value; show: Animated.Value }) {
  const [move] = useState(() => {
    const from = (a: number, b: number) => fly.interpolate({ inputRange: [0, 1], outputRange: [a, b] });
    return [
      { translateX: from(q.x + q.w / 2 - r.x - r.w / 2, 0) },
      { translateY: from(q.y + q.h / 2 - r.y - r.h / 2, 0) },
      { scaleX: from((q.w - 2) / r.w, 1) },
      { scaleY: from((q.h - 2) / r.h, 1) },
    ];
  });
  return (
    <Animated.View pointerEvents="none" collapsable={false} style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, opacity: show, transform: move }}>
      <Image source={box.now(art) || { uri: art }} style={[StyleSheet.absoluteFill, { borderRadius: 6 }]} />
    </Animated.View>
  );
});

const s = StyleSheet.create({
  pic: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, borderRadius: 3 },
});
