import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, LayoutAnimation, Modal, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Vivid } from '@/components/art-blur';
import type { Rect } from '@/components/sd-intro';
import { F, useTheme } from '@/lib/theme';
import { artAt, hue, okArt, shuffle } from '@/lib/util';

const EASE = Easing.bezier(0.2, 0.7, 0.2, 1);

// the page's backdrop: the song's colours with its cover softly blurred over them, fading into the page at the top and bottom. (It's
// several layers blended together, so the phone keeps the finished picture of it: whatever moves over it costs no more than over a plain
// page)
export function SdGlow({ song, hu }: { song: { art?: string }; hu: number }) {
  const { t } = useTheme();
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: t.bg }]} pointerEvents="none" collapsable={false} shouldRasterizeIOS>
      <LinearGradient colors={[`hsl(${hu},70%,34%)`, `hsl(${(hu + 60) % 360},74%,24%)`]} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={[StyleSheet.absoluteFill, { opacity: 0.62 }]} />
      {song.art && okArt(song.art) ? <Image source={{ uri: artAt(song.art, 100) }} blurRadius={36} contentFit="cover" style={[StyleSheet.absoluteFill, { opacity: 0.62 }]} /> : null}
      <LinearGradient colors={[t.bg + 'aa', t.bg + '00']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 170 }} />
      <LinearGradient colors={[t.bg + '00', t.bg + '80']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '45%' }} />
      {/* the cover's own colours back over all of it, for a more vivid glow that's no lighter */}
      {song.art && okArt(song.art) ? (
        <Vivid amount={0.7}>
          <Image source={{ uri: artAt(song.art, 100) }} blurRadius={36} contentFit="cover" style={StyleSheet.absoluteFill} />
        </Vivid>
      ) : null}
    </View>
  );
}

/* ---------- Word of the Day intro ----------
   As on the website: a row of slot-machine reels. The lever is hauled down against its ratchet and springs back; the reels spin
   while the word keeps changing length (reels slide in and out at both ends); it settles on the right number of letters, then the
   letters are revealed one at a time in a random order, each reel slowing onto its letter with a little bounce, a clack and a ding
   that climbs with each one; the frame lights up and chimes, the machine melts away and the word flies to its place on the page.
   About five and a half seconds, and it plays through. The sounds are quiet and follow the ring/silent switch. */
const SND = {
  pull: require('@/assets/sounds/pull.wav'),
  spin: require('@/assets/sounds/spin.wav'),
  win: require('@/assets/sounds/win.wav'),
  stop: [
    require('@/assets/sounds/stop0.wav'),
    require('@/assets/sounds/stop1.wav'),
    require('@/assets/sounds/stop2.wav'),
    require('@/assets/sounds/stop3.wav'),
    require('@/assets/sounds/stop4.wav'),
    require('@/assets/sounds/stop5.wav'),
    require('@/assets/sounds/stop6.wav'),
    require('@/assets/sounds/stop7.wav'),
    require('@/assets/sounds/stop8.wav'),
    require('@/assets/sounds/stop9.wav'),
    require('@/assets/sounds/stop10.wav'),
  ],
};
const AZ = 'abcdefghijklmnopqrstuvwxyz';
const rl = () => AZ[(Math.random() * 26) | 0];
const L = 90;
const BK = 4.2;
type ReelApi = { stop: (c: string, color: string, onLock: () => void) => void };

export function WdIntro({ word, size, target, onReveal, onDone }: { word: string; size: number; target: () => Promise<Rect | null>; onReveal: () => void; onDone: () => void }) {
  const { t } = useTheme();
  const { width: W, height: H } = useWindowDimensions();
  const T = Array.from(word),
    n = T.length;
  const FS = Math.max(20, Math.min(104, (W * 0.84) / ((n + 3) * 0.73 + 4.2), H * 0.085));
  const CH = FS * 1.2,
    SPW = FS * 0.64;
  const wh = hue(word);
  const lo = Math.max(1, n - 3),
    hi = n + 3;
  const seq = useRef(0);
  const [ids, setIds] = useState<number[]>(() => {
    const c0 = Math.max(lo, Math.min(hi, n + ((Math.random() * 7) | 0) - 3));
    return Array.from({ length: c0 }, () => ++seq.current);
  });
  const idsR = useRef(ids);
  idsR.current = ids;
  const api = useRef<Record<number, ReelApi>>({});
  const [go, setGo] = useState(false);
  const [phase, setPhase] = useState<'in' | 'win' | 'close' | 'fly'>('in');
  const done = useRef(false);
  const stopping = useRef(false);
  const fadeIn = useRef(new Animated.Value(0)).current;
  const lever = useRef(new Animated.Value(0)).current;
  const lit = useRef(new Animated.Value(0)).current;
  const melt = useRef(new Animated.Value(0)).current;
  const fly = useRef(new Animated.Value(0)).current;
  const [dest, setDest] = useState<{ dx: number; dy: number; sc: number } | null>(null);
  const players = useRef<Record<string, AudioPlayer>>({});
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (f: () => void, ms: number) => timers.current.push(setTimeout(f, ms));

  const snd = (k: string) => {
    const p = players.current[k];
    if (!p) return;
    try {
      p.seekTo(0).catch(() => {});
      p.play();
    } catch {}
  };
  const hush = (k: string) => {
    try {
      players.current[k]?.pause();
    } catch {}
  };

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
    try {
      players.current.pull = createAudioPlayer(SND.pull);
      players.current.spin = createAudioPlayer(SND.spin);
      players.current.win = createAudioPlayer(SND.win);
      SND.stop.forEach((s, i) => (players.current['s' + i] = createAudioPlayer(s)));
      Object.values(players.current).forEach((p) => (p.volume = 0.8));
    } catch {}
    Animated.timing(fadeIn, { toValue: 1, duration: 300, useNativeDriver: true }).start();
    // the lever is hauled down against its ratchet (1.4s), clunks at the bottom and springs back: the moment it turns, the reels spin
    later(() => {
      snd('pull');
      Animated.timing(lever, { toValue: 1, duration: 1400, easing: Easing.bezier(0.5, 0, 0.6, 1), useNativeDriver: true }).start();
    }, 260);
    later(() => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      Animated.spring(lever, { toValue: 0, friction: 5, tension: 90, useNativeDriver: true }).start();
      setGo(true);
      snd('spin');
    }, 1660);
    later(wiggle, 1800);
    later(stopAll, 3150);
    const safety = setTimeout(finish, 12000);
    return () => {
      timers.current.forEach(clearTimeout);
      clearTimeout(safety);
      done.current = true;
      Object.values(players.current).forEach((p) => {
        try {
          p.remove();
        } catch {}
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const t0 = useRef(Date.now()).current;
  const change = (f: (l: number[]) => number[]) => {
    LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity'));
    setIds((l) => f(l));
  };
  const mk = (front: boolean) => change((l) => (front ? [++seq.current, ...l] : [...l, ++seq.current]));
  const rm = (front: boolean) => change((l) => (l.length < 2 ? l : front ? l.slice(1) : l.slice(0, -1)));
  // the word keeps changing length: a reel slides in or out at the front or the end every fifth of a second or so; from 2.75s it
  // heads for the real length
  function wiggle() {
    if (done.current || stopping.current) return;
    const el = Date.now() - t0,
      c = idsR.current.length,
      fr = Math.random() < 0.5;
    if (el > 2750) {
      if (c < n) mk(fr);
      else if (c > n) rm(fr);
      if (c !== n) later(wiggle, 110);
      return;
    }
    if (c <= lo ? true : c >= hi ? false : Math.random() < 0.5) mk(fr);
    else rm(fr);
    later(wiggle, 160 + Math.random() * 140);
  }
  // at 3.15s the letters are revealed one at a time in a random order, each a quarter of a second or so after the last
  function stopAll() {
    if (done.current) return;
    stopping.current = true;
    let l = idsR.current.slice();
    while (l.length < n) l = Math.random() < 0.5 ? [++seq.current, ...l] : [...l, ++seq.current];
    while (l.length > n) l = Math.random() < 0.5 ? l.slice(1) : l.slice(0, -1);
    if (l.length !== idsR.current.length || l.some((x, i) => x !== idsR.current[i])) {
      LayoutAnimation.configureNext(LayoutAnimation.create(200, 'easeInEaseOut', 'opacity'));
      setIds(l);
    }
    const st = Math.min(260, 2200 / n);
    const ord = shuffle(l.map((_, i) => i));
    let locked = 0;
    l.forEach((id, i) => {
      const color = `hsl(${(wh + (50 * i) / Math.max(1, n - 1)).toFixed(1)},78%,${(44 - (4 * i) / Math.max(1, n - 1)).toFixed(1)}%)`;
      later(
        () => {
          if (done.current) return;
          const go2 = () =>
            api.current[id]
              ? api.current[id].stop(T[i] === ' ' ? ' ' : T[i], color, () => {
                  snd('s' + Math.min(10, Math.round((ord[i] * 10) / Math.max(1, n - 1))));
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  if (++locked === n) later(win, 260);
                })
              : later(go2, 30);
          go2();
        },
        ord[i] * st + 60,
      );
    });
  }
  // the word's in: the frame lights up, the glow swells and it chimes; then the machine melts away, the letters close up into the
  // word, and it flies to where it sits on the page as the backdrop fades
  function win() {
    if (done.current) return;
    hush('spin');
    snd('win');
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setPhase('win');
    Animated.timing(lit, { toValue: 1, duration: 420, easing: EASE, useNativeDriver: true }).start();
    later(() => {
      if (done.current) return;
      setPhase('close');
      Animated.timing(melt, { toValue: 1, duration: 380, easing: EASE, useNativeDriver: true }).start();
      later(flyOff, 380);
    }, 850);
  }
  async function flyOff() {
    if (done.current) return;
    const r = await target().catch(() => null);
    if (!r || !r.w) return finish();
    setDest({ dx: r.x + r.w / 2 - W / 2, dy: r.y + r.h / 2 - H / 2, sc: size / FS });
    setPhase('fly');
    Animated.timing(fly, { toValue: 1, duration: 700, easing: EASE, useNativeDriver: true }).start();
    later(finish, 720);
  }
  function finish() {
    if (done.current) return;
    done.current = true;
    timers.current.forEach(clearTimeout);
    hush('spin');
    onReveal();
    Animated.timing(fadeIn, { toValue: 0, duration: 240, useNativeDriver: true }).start(() => onDone());
  }

  const gl = `hsl(${wh},85%,60%)`;
  const lab = phase === 'fly' ? 0 : 1;
  return (
    <Modal transparent animationType="none" visible onRequestClose={() => {}} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: fadeIn }]}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: t.dark ? '#060609' : '#f4f3ef', opacity: phase === 'fly' ? fly.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) : 1 }]} />
        {/* the glow behind the machine, swelling when the word comes in */}
        <Animated.View
          pointerEvents="none"
          style={[
            st.glow,
            {
              width: W * 1.3,
              height: W * 1.3,
              left: -W * 0.15,
              top: H / 2 - W * 0.65,
              borderRadius: W,
              backgroundColor: gl,
              opacity: Animated.multiply(
                lit.interpolate({ inputRange: [0, 1], outputRange: [0.16, 0.34] }),
                melt.interpolate({ inputRange: [0, 1], outputRange: [1, 0.4] }),
              ),
              transform: [{ scale: lit.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.05] }) }],
            },
          ]}
        />
        <View style={st.center}>
          {/* the machine: its label, the frame round the window, and the lever */}
          <Animated.View style={{ opacity: melt.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), alignItems: 'center' }}>
            <Text style={[st.lab, { color: t.ink, opacity: 0.8 * lab }]}>Word of the Day</Text>
          </Animated.View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View>
              <Animated.View
                style={[
                  st.frame,
                  {
                    borderColor: t.dark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.14)',
                    backgroundColor: t.dark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)',
                    opacity: melt.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
                  },
                ]}>
                <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: 16, borderWidth: 1.5, borderColor: gl, opacity: lit }]} />
              </Animated.View>
              <View style={{ height: CH, paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'center' }}>
                <Animated.View style={{ flexDirection: 'row', opacity: melt.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 0.4, 0] }) }}>
                  {ids.map((id) => (
                    <Reel key={id} id={id} api={api} go={go} CH={CH} SPW={SPW} FS={FS} ink={t.ink} />
                  ))}
                </Animated.View>
              </View>
            </View>
            {/* the lever */}
            <Animated.View style={[st.lever, { height: CH * 1.5, opacity: melt.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
              <View style={[st.track, { backgroundColor: t.dark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.18)' }]} />
              <Animated.View
                style={[st.knob, { backgroundColor: gl, transform: [{ translateY: lever.interpolate({ inputRange: [0, 1], outputRange: [0, CH * 1.5 - 18] }) }] }]}
              />
            </Animated.View>
          </View>
        </View>
        {/* the word itself, closing up out of the reels and flying to its place */}
        {phase === 'close' || phase === 'fly' ? (
          <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none">
            <Animated.Text
              style={{
                fontFamily: F.semibold,
                fontSize: FS,
                letterSpacing: -0.02 * FS,
                color: `hsl(${wh},78%,44%)`,
                opacity: melt,
                transform: dest
                  ? [
                      { translateX: fly.interpolate({ inputRange: [0, 1], outputRange: [0, dest.dx] }) },
                      { translateY: fly.interpolate({ inputRange: [0, 1], outputRange: [0, dest.dy] }) },
                      { scale: fly.interpolate({ inputRange: [0, 1], outputRange: [1, dest.sc] }) },
                    ]
                  : [{ scale: melt.interpolate({ inputRange: [0, 1], outputRange: [1.04, 1] }) }],
              }}>
              {word}
            </Animated.Text>
          </View>
        ) : null}
      </Animated.View>
    </Modal>
  );
}

// a reel: a strip of letters sliding down through a window one letter high; stopping, it slows onto its letter with a bounce
function Reel({ id, api, go, CH, SPW, FS, ink }: { id: number; api: { current: Record<number, ReelApi> }; go: boolean; CH: number; SPW: number; FS: number; ink: string }) {
  const [letters, setLetters] = useState(() => Array.from({ length: L }, rl));
  const [color, setColor] = useState<string | null>(null);
  const v = useRef(13 + Math.random() * 7).current;
  const o = useRef(new Animated.Value(L - 1 - Math.random() * 3)).current;
  const locked = useRef(false);
  useEffect(() => {
    if (!go || locked.current) return;
    o.stopAnimation((cur) => {
      Animated.timing(o, { toValue: 1, duration: ((cur - 1) / v) * 1000, easing: Easing.linear, useNativeDriver: true }).start();
    });
  }, [go, o, v]);
  useEffect(() => {
    api.current[id] = {
      stop: (c, col, onLock) => {
        o.stopAnimation((cur) => {
          const k = Math.max(3, Math.round((v * 0.6) / BK)),
            tgt = Math.max(1, Math.floor(cur) - k);
          setLetters((l) => {
            const x = l.slice();
            x[tgt] = c;
            return x;
          });
          setColor(col);
          Animated.timing(o, { toValue: tgt, duration: ((BK * Math.max(0.5, cur - tgt)) / v) * 1000, easing: Easing.out(Easing.back(1.2)), useNativeDriver: true }).start(
            () => {
              locked.current = true;
              onLock();
            },
          );
        });
      },
    };
    return () => {
      delete api.current[id];
      o.stopAnimation();
    };
  }, [api, id, o, v]);
  return (
    <View style={{ width: SPW, height: CH, overflow: 'hidden' }}>
      <Animated.View style={{ transform: [{ translateY: Animated.multiply(o, -CH) }] }}>
        {letters.map((c, i) => (
          <Text key={i} style={{ height: CH, lineHeight: CH, textAlign: 'center', fontFamily: F.bold, fontSize: FS, color: color || ink }} allowFontScaling={false}>
            {c}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

const st = StyleSheet.create({
  glow: { position: 'absolute' },
  center: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  lab: { fontFamily: F.semibold, fontSize: 13, letterSpacing: 0.4, marginBottom: 16 },
  frame: { position: 'absolute', left: 0, right: 0, top: -14, bottom: -14, borderRadius: 16, borderWidth: 1 },
  lever: { width: 18, marginLeft: 14, alignItems: 'center' },
  track: { position: 'absolute', top: 6, bottom: 6, width: 3, borderRadius: 2 },
  knob: { width: 18, height: 18, borderRadius: 9 },
});
