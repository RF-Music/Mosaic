import { Image, type ImageRef } from 'expo-image';
import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, AppState, Easing, StyleSheet, useWindowDimensions, View } from 'react-native';

import { loadPool, mGrid, poolNow, spread } from '@/components/mosaic-wall';
import { coverBox } from '@/lib/covers';
import { S, type SdSong } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import { play, prime, type Turn } from '@/lib/turns';
import { artAt, bigArt, okArt, shuffle } from '@/lib/util';

export type Rect = { x: number; y: number; w: number; h: number };

/* ---------- Song of the Day's opening ----------
   As on the website: a wall of covers like the sign-in page, some flipping at random; they stop, one near the middle turns over to
   today's song, and that tile grows to exactly where the page's cover sits as the rest fade out from it into the song's glow. The
   song's preview fades in under the flipping covers, so you hear it before you see what it is. It plays through (about six seconds).

   Everything it needs is there before it starts. Its covers are fetched while nothing else is going on (sdAhead), and the wall is put
   together, unseen, while you're still choosing between the song and the word (sdWarm), so it starts the moment you tap (sdGo) with
   every cover already on its tile. The song's page is put in place behind it before the first tile turns. */

// how many covers; how many different ones, and how big they're asked for
const N = 200;
const KINDS = 72;
const PX = 160;
// the timing, in milliseconds. The covers come in over SHOW; then one sets off turning every BEAT, each taking TURN, for FLIPS (so about
// eleven are mid-turn at any moment); then a beat while the last ones settle, and at REVEAL one more turns over to today's song. GROW
// after that it grows into its place, over FLY, while the rest fade (each over FADE), the furthest starting FAR after the nearest
const SHOW = 250;
const BEAT = 65,
  TURN = 750,
  FLIPS = 2800,
  REVEAL = 3600;
const GROW = 1000,
  FLY = 1000,
  FADE = 450,
  FAR = 650;
const RINGS = 14;
const SWING = Easing.bezier(0.4, 0, 0.2, 1);
const EASE = Easing.bezier(0.2, 0.7, 0.2, 1);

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
  return (stock = { art: song.art, urls, ok: box.some(urls, 56) });
}
// today's big cover, if it's ready: the page shows the very picture that lands on it
export const sdCover = (art: string) => box.now(bigArt(art));
// the ones that are ready, dealt out over the tiles. null: there aren't enough of them
function deal(n: number, cols: number) {
  const l = stock ? stock.urls.filter((u) => box.now(u)) : [];
  return l.length < 8 ? null : spread(n, cols, l);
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
// (the wall keeps hold of each tile's way of being told to turn over to another cover)
type Tell = (u: string) => boolean;

function Wall({ song, solid, run }: { song: SdSong; solid: boolean; run: boolean }) {
  const { t } = useTheme();
  const { width: W, height: H } = useWindowDimensions();
  const G = useMemo(() => mGrid(W, H, N), [W, H]);
  const [arts, setArts] = useState(() => deal(G.t.length, G.cols));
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
      const d = Math.min(FAR, Math.hypot(q.x + q.w / 2 - o.x - o.w / 2, q.y + q.h / 2 - o.y - o.h / 2) * 0.55);
      return rings[Math.round((d / FAR) * (RINGS - 1))].style;
    });
  });
  // the covers coming in, the page's colour behind them, and the song growing
  const [show] = useState(() => new Animated.Value(0));
  const [back] = useState(() => new Animated.Value(solid ? 1 : 0));
  const [fly] = useState(() => new Animated.Value(0));
  // where the page's cover sits, once it's in place behind
  const [rect, setRect] = useState<Rect | null>(null);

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
  // its covers still on their way (you tapped the moment the page came up, or it was opened some other way): it starts as soon as there
  // are enough of them, or goes without if they don't come
  useEffect(() => {
    if (!run || arts) return;
    let live = true;
    box.some(stock ? stock.urls : [], 36, 1200).then(() => {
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
    let iv: ReturnType<typeof setInterval> | undefined;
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
    later(() => {
      const on = arts.slice(),
        pool = [...new Set(arts)],
        free: Record<number, number> = {},
        t0 = Date.now();
      iv = setInterval(() => {
        const now = Date.now() - t0;
        if (now > FLIPS) return clearInterval(iv);
        const i = Math.floor(Math.random() * on.length),
          u = pool[Math.floor(Math.random() * pool.length)];
        if ((free[i] || 0) > now || u === on[i] || !tell.current[i]?.(u)) return;
        on[i] = u;
        free[i] = now + TURN + 100;
      }, BEAT);
      later(reveal, REVEAL);
    }, SHOW + 120);
    // one more tile turns over to today's song. (Its cover still on its way: it's given a moment, or it's skipped. The tile still finishing
    // a turn: it's told again a moment later)
    const reveal = () => {
      aim(8);
      box.some([big], 1, 2000).then(() => {
        if (!live) return;
        if (!box.now(big)) return done();
        const go = () => {
          if (tell.current[hero]?.(big)) later(grow, GROW);
          else later(go, 60);
        };
        go();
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
    // it grows to where the page's cover is, while the rest fade out from it and the glow shows through
    const grow = () => {
      Animated.timing(lifted, { toValue: 1, duration: 1, useNativeDriver: true }).start();
      Animated.timing(fly, { toValue: 1, duration: FLY, easing: EASE, useNativeDriver: true }).start();
      Animated.timing(back, { toValue: 0, duration: 900, easing: Easing.linear, useNativeDriver: true }).start();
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
    later(done, 12000);
    return () => {
      live = false;
      clearInterval(iv);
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
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, opacity: back }]} />
      {/* (a layer of their own, so a tile's far side can't tip back through what's behind it) */}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: show }]} collapsable={false}>
        {arts ? G.t.map((q, i) => (run || i < here ? <Tile key={i} q={q} i={i} u={arts[i]} reg={reg} fade={fades[i]} /> : null)) : null}
      </Animated.View>
      {rect ? <Grown q={G.t[hero]} r={rect} art={bigArt(song.art)} fly={fly} show={lifted} /> : null}
    </View>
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
    reg(i, (to) => {
      const r = box.now(to);
      if (busy || !r) return false;
      busy = true;
      const v = new Animated.Value(0),
        ax = Math.random() < 0.5 ? 'rotateX' : 'rotateY',
        deg = Math.random() < 0.5 ? 180 : -180;
      const turn = (from: number, till: number, at: number[], seen: number[]) => ({
        opacity: v.interpolate({ inputRange: at, outputRange: seen, extrapolate: 'clamp' }),
        transform: [{ perspective: 600 }, { [ax]: v.interpolate({ inputRange: [0, 1], outputRange: [from + 'deg', till + 'deg'] }) }],
      });
      setSides((x) => {
        const old = x[x.length - 1];
        return [...(old ? [{ ...old, how: turn(0, deg, [0.495, 0.5], [1, 0]) }] : []), { n: old ? old.n + 1 : 0, r, how: turn(-deg, 0, [0.5, 0.505], [0, 1]) }];
      });
      // (once its other side is in place)
      setTimeout(() => {
        if (!live) return;
        Animated.timing(v, { toValue: 1, duration: TURN, easing: SWING, useNativeDriver: true }).start(() => {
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
