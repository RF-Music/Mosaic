import { setAudioModeAsync } from 'expo-audio';
import { BlurView } from 'expo-blur';
import * as Speech from 'expo-speech';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentRef } from 'react';
import {
  Animated,
  Easing,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

import { Arrive, Lines, Rise } from '@/components/arrive';
import { BAR_H } from '@/components/bottom-bar';
import { Press } from '@/components/press';
import { cleanWord, dictLook, dictRoot, dictShort, MOODS, NOSP, READ, wordBits, type Look, type Sense } from '@/lib/dict';
import { ease, Motion, tick } from '@/lib/motion';
import { F, useTheme, type Theme } from '@/lib/theme';

// Tap a word in a review, in any language, and a box beside it says what it means in yours, as on the website. The box takes on the
// word's own feeling: two colours, set by its mood, drift behind it at that feeling's pace, and the tapped word wears them too. It
// grows out of the word, on the side of the review with more room, so the review stays in view and under your thumb; its first meaning
// is the biggest thing in it, and arrives a word at a time. A word that isn't in your language also gets its language, how it sounds
// (tap to hear it), the closest word in yours, and what the whole review says. Any word of a meaning can be tapped for a short meaning
// of its own. A tap anywhere else puts it away.

type At = { x: number; top: number; bottom: number };
type Open = { n: number; word: string; orig: string; c: string; at: At; from: number; i: number; col: string; shut?: boolean };

let open: Open | null = null;
let v = 0,
  ids = 0;
const subs = new Set<() => void>();
function paint() {
  v++;
  subs.forEach((f) => f());
}
function sub(f: () => void) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}
function openWord(o: Omit<Open, 'n' | 'word' | 'col' | 'shut'>) {
  const word = cleanWord(o.orig);
  if (!word) return;
  // (the word whose box your touch has just put away: that was to close it, not to open it again)
  if (gone.k === o.from + ':' + o.i && wordJustShut()) return;
  tick();
  open = { ...o, n: ++ids, word, col: MOODS.neutral[0] };
  paint();
}
// a touch anywhere else puts it away, and still does whatever it was for: a like likes, another word opens
let gone = { k: '', t: 0 };
// (whether this very touch has just done that: for something that only takes a tap when there's no word to put away, like Listen's pause)
export const wordJustShut = () => Date.now() - gone.t < 600;
// (only for a word over the pages: over an open sheet, the tap that puts it away does nothing else, or it would close the sheet too)
export function wordTouch() {
  if (!open || open.shut || !hosts[hosts.length - 1]?.through) return;
  gone = { k: open.from + ':' + open.i, t: Date.now() };
  close();
}
// it goes back into its word (and lets go of it straight away, so the next word you tap can open at once)
function close() {
  if (!open || open.shut) return;
  open.shut = true;
  Speech.stop().catch(() => {});
  paint();
  const n = open.n;
  setTimeout(
    () => {
      if (!open || open.n !== n) return;
      open = null;
      paint();
    },
    Motion.calm ? 0 : 130,
  );
}

// two colours mixed: a of the first
function mix(p: string, q: string, a: number) {
  const n = (h: string) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
  const x = n(p),
    y = n(q);
  return `rgb(${x.map((c, k) => Math.round(c * a + y[k] * (1 - a))).join(',')})`;
}

// a review whose words can each be tapped for their meaning
export function WordText({ text, style, lines, words = true }: { text: string; style?: StyleProp<TextStyle>; lines?: number; words?: boolean }) {
  const [id] = useState(() => ++ids);
  const box = useRef<ComponentRef<typeof Text>>(null);
  const bits = useMemo(() => wordBits(text), [text]);
  // only the review the open word is in redraws
  const lit = useSyncExternalStore(sub, () => (open && !open.shut && open.from === id ? open.i + ' ' + open.col : ''));
  if (!words)
    return (
      <Text style={style} numberOfLines={lines}>
        {text}
      </Text>
    );
  const [li, col] = lit.split(' ');
  const press = (i: number, t: string, e: GestureResponderEvent) => {
    const { pageX, pageY } = e.nativeEvent;
    const go = (top: number, bottom: number) => openWord({ orig: t, c: text, at: { x: pageX, top, bottom }, from: id, i });
    if (box.current) box.current.measureInWindow((_x, y, _w, h) => (h ? go(y, y + h) : go(pageY - 16, pageY + 16)));
    else go(pageY - 16, pageY + 16);
  };
  return (
    <Text ref={box} style={style} numberOfLines={lines}>
      {bits.map((p, i) =>
        p.w ? (
          <Text
            key={i}
            onPress={(e) => press(i, p.t, e)}
            suppressHighlighting
            style={lit && li === String(i) ? { color: mix(col, '#ffffff', 0.6), textDecorationLine: 'underline', textDecorationColor: col } : undefined}>
            {p.t}
          </Text>
        ) : (
          p.t
        ),
      )}
    </Text>
  );
}

// where the box is drawn: over everything at the app's root (bar: clear of the bottom bar), or inside a sheet that's open over it. The
// newest one draws it
const hosts: { id: number; through: boolean }[] = [];
// (through: touches outside it go through to the page, which puts it away as they land (wordTouch); in a sheet, the first tap only
// puts it away)
export function WordBoxHost({ bar, through }: { bar?: boolean; through?: boolean }) {
  const [id] = useState(() => ++ids);
  useEffect(() => {
    const me = { id, through: !!through };
    hosts.push(me);
    return () => {
      hosts.splice(hosts.indexOf(me), 1);
      // (gone with the sheet it was in: nothing of it to put back)
      if (!open) return;
      Speech.stop().catch(() => {});
      open = null;
      paint();
    };
  }, [id, through]);
  useSyncExternalStore(sub, () => v);
  if (!open || hosts[hosts.length - 1]?.id !== id) return null;
  return <WordBox key={open.n} o={open} shut={!!open.shut} bar={!!bar} through={!!through} />;
}

// the phone's voices, asked for once
let VOICES: Promise<string[]> | null = null;
function voiceFor(code: string): Promise<string> {
  if (!code) return Promise.resolve('');
  VOICES = VOICES || Speech.getAvailableVoicesAsync().then((l) => l.map((x) => String(x.language).replace('_', '-')));
  return VOICES.then(
    (l) => {
      const mine = l.filter((x) => x.toLowerCase().split('-')[0] === code);
      if (code !== READ) return mine[0] || '';
      let here = '';
      try {
        here = Intl.DateTimeFormat().resolvedOptions().locale;
      } catch {}
      return mine.find((x) => x === here) || mine[0] || '';
    },
    () => {
      VOICES = null;
      return '';
    },
  );
}

function WordBox({ o, shut, bar, through }: { o: Open; shut: boolean; bar: boolean; through: boolean }) {
  const { t } = useTheme();
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [look, setLook] = useState<Look | null>(null);
  const [root, setRoot] = useState<{ w: string; s: Sense } | null>(null);
  const [short, setShort] = useState<{ k: string; w: string; t: string | null } | null>(null);
  const [voice, setVoice] = useState('');
  const [saying, setSaying] = useState(false);
  // it springs out of the word to its full size. (It's never faded: the frosted glass behind it can't be, and flickers if it is)
  const [inn] = useState(() => new Animated.Value(Motion.calm ? 1 : 0));
  const [over, setOver] = useState(false);
  // the word's own colours come up a moment after its meaning, so drawing them doesn't hold the words up
  const [felt, setFelt] = useState(false);
  const mood = MOODS[look?.mood || ''] || MOODS.neutral;

  // the side with more room, decided as it opens so it never jumps across
  const foot = (bar ? Math.max(8, insets.bottom - 10) + BAR_H : insets.bottom) + 12;
  const dn = H - foot - o.at.bottom - 8,
    up = o.at.top - insets.top - 12;
  const above = dn < 260 && up > dn;
  const w = Math.min(W - 24, 360);
  const left = Math.max(12, Math.min(W - 12 - w, o.at.x - w / 2));
  const most = Math.max(90, Math.min(330, (above ? up : dn) - 58));

  useEffect(() => {
    if (Motion.calm) return;
    if (shut) Animated.timing(inn, { toValue: 0, duration: 125, easing: Easing.in(Easing.quad), useNativeDriver: true }).start();
    else Animated.spring(inn, { toValue: 1, stiffness: 400, damping: 31, mass: 1, useNativeDriver: true }).start();
  }, [inn, shut]);
  useEffect(() => {
    let live = true;
    let tm: ReturnType<typeof setTimeout> | undefined;
    dictLook(o.word, o.orig, o.c).then((l) => {
      if (!live) return;
      // the box grows to fit in one movement as the words arrive in it
      ease(300, false);
      setLook(l);
      tm = setTimeout(() => setFelt(true), 140);
      if (open && open.n === o.n) {
        open.col = (MOODS[l.mood || ''] || MOODS.neutral)[0];
        paint();
      }
      voiceFor(l.code || '').then((x) => live && setVoice(x));
      if (l.senses && !l.ai)
        dictRoot(o.word).then((r) => {
          if (!live || !r) return;
          ease(280, false);
          setRoot(r);
        });
    });
    return () => {
      live = false;
      clearTimeout(tm);
    };
  }, [o]);

  const say = () => {
    if (saying) {
      Speech.stop().catch(() => {});
      setSaying(false);
      return;
    }
    setSaying(true);
    const off = () => setSaying(false);
    // heard even with the phone on silent, as the songs are
    setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'doNotMix' })
      .catch(() => {})
      .then(() => Speech.speak(o.orig, { language: voice, rate: 0.82, onDone: off, onStopped: off, onError: off }));
  };
  const tapInner = useCallback(
    (k: string, word: string) => {
      tick();
      ease(240);
      if (short && short.k === k && short.w === word) return setShort(null);
      setShort({ k, w: word, t: null });
      dictShort(cleanWord(word), word).then((x) => {
        ease(240);
        setShort((c) => (c && c.k === k && c.w === word ? { ...c, t: x || 'No short meaning found.' } : c));
      });
    },
    [short],
  );

  // the pieces arrive in order: each one's place in the queue
  let n = 0;
  const meaning = (k: string, text: string, big?: boolean, at?: number) => {
    const from = at ?? n;
    if (at == null) n += text.split(/\s+/).length;
    return (
      <>
        <Words k={k} text={text} from={from} t={t} big={big} hit={mood[0]} on={short && short.k === k ? short.w : ''} onWord={tapInner} />
        {short && short.k === k ? <Text style={[s.short, { color: t.soft, borderLeftColor: mood[0] }]}>{short.t || '…'}</Text> : null}
      </>
    );
  };
  const tone = mix(mood[0], t.ink, 0.62);
  const pos = (p: string) =>
    p ? (
      <Rise i={n++}>
        <Text style={[s.pos, { color: tone }]}>{p}</Text>
      </Rise>
    ) : null;
  const link = (label: string, url: string) => (
    <Rise i={n++}>
      <Text onPress={() => Linking.openURL(url)} suppressHighlighting style={[s.src, { color: t.soft }]}>
        {label}
      </Text>
    </Rise>
  );
  const wikt = 'https://en.wiktionary.org/wiki/' + encodeURIComponent(o.word);

  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 940 }]} pointerEvents={shut ? 'none' : 'box-none'} accessibilityViewIsModal>
      {through ? null : <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Close" />}
      <Animated.View
        onTouchStart={(e) => e.stopPropagation()}
        style={[
          s.card,
          { left, width: w, borderColor: mix(mood[0], t.dark ? '#2c2a33' : '#d5d3cc', 0.4), shadowColor: mood[0], transformOrigin: [o.at.x - left, above ? '100%' : '0%', 0] },
          above ? { bottom: H - o.at.top + 8 } : { top: o.at.bottom + 8 },
          { transform: [{ scale: inn.interpolate({ inputRange: [0, 1], outputRange: [0.24, 1] }) }] },
        ]}>
        <View style={s.clip}>
          <BlurView intensity={60} tint={t.dark ? 'systemMaterialDark' : 'systemMaterialLight'} style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: t.surface, opacity: 0.62 }]} />
          <Glow c={MOODS.neutral} on={!felt} dark={t.dark} />
          {look && felt ? <Glow c={mood} on dark={t.dark} /> : null}

          {/* its language and how it sounds, then hear it and close */}
          <Animated.View style={{ opacity: inn.interpolate({ inputRange: [0.3, 0.85], outputRange: [0, 1], extrapolate: 'clamp' }) }}>
            <View style={s.head}>
              <Text style={[s.lang, { color: t.ink }]} numberOfLines={2}>
                {look?.lang || ''}
                <Text style={{ fontFamily: F.regular, color: t.soft }}>{look ? (look.lang && look.say ? '  ' : '') + (look.say || '') : 'Looking it up'}</Text>
              </Text>
              {voice ? <Key icon={saying ? 'speaker.wave.2.fill' : 'speaker.wave.2'} label={saying ? 'Stop' : 'Hear it'} t={t} tint={saying ? tone : undefined} onPress={say} /> : null}
              <Key icon="xmark" label="Close" t={t} onPress={close} />
            </View>

            <View>
              {look ? (
                <ScrollView
                  style={{ flexGrow: 0, maxHeight: most }}
                  scrollEnabled={over}
                  showsVerticalScrollIndicator={false}
                  bounces={false}
                  onContentSizeChange={(_w, h) => setOver(h > most + 1)}
                  contentContainerStyle={s.body}>
                  <Arrive>
                    {look.err ? (
                      <Text style={[s.na, { color: t.soft }]}>Couldn’t look that up just now. Try again in a moment.</Text>
                    ) : look.senses ? (
                      <>
                        {look.tr ? (
                          <Rise i={n++}>
                            <Text style={[s.tr, { color: tone }]}>{look.tr}</Text>
                          </Rise>
                        ) : null}
                        {look.senses.map((x, i) => (
                          <View key={i} style={i ? { marginTop: 12 } : null}>
                            {pos(x.p)}
                            {meaning('m' + i, x.t, !i && !look.tr)}
                          </View>
                        ))}
                        {root ? (
                          <Arrive>
                            <Rise i={0}>
                              <View style={[s.more, { borderTopColor: t.glbd }]}>
                                <Text style={[s.small, { color: t.soft }]}>
                                  From <Text style={{ fontFamily: F.semibold, color: t.ink }}>{root.w}</Text>
                                </Text>
                                {root.s.p ? <Text style={[s.pos, { color: tone }]}>{root.s.p}</Text> : null}
                              </View>
                            </Rise>
                            {meaning('root', root.s.t, false, 1)}
                          </Arrive>
                        ) : null}
                        {look.line ? (
                          <Rise i={n++}>
                            <View style={[s.more, { borderTopColor: t.glbd }]}>
                              <Text style={[s.small, { color: t.soft }]}>In full</Text>
                              <Text style={[s.def, { color: t.ink }]}>{look.line}</Text>
                            </View>
                          </Rise>
                        ) : null}
                        {link('More on Wiktionary ↗', wikt)}
                      </>
                    ) : look.wiki ? (
                      <>
                        {meaning('wiki', look.wiki.d, true)}
                        {look.wiki.u ? link('More on Wikipedia ↗', look.wiki.u) : null}
                      </>
                    ) : (
                      <>
                        <Text style={[s.na, { color: t.soft }]}>No meaning found for this one.</Text>
                        {link('Search Wiktionary ↗', wikt)}
                      </>
                    )}
                  </Arrive>
                </ScrollView>
              ) : null}
              <Lines gone={!!look} widths={['16%', '94%', '82%', '46%']} ink={t.dark ? 'rgba(255,255,255,0.17)' : 'rgba(0,0,0,0.12)'} style={s.lines} />
            </View>
          </Animated.View>
        </View>
      </Animated.View>
    </View>
  );
}

// a slim round button, easy to hit
function Key({ icon, label, t, tint, onPress }: { icon: 'xmark' | 'speaker.wave.2' | 'speaker.wave.2.fill'; label: string; t: Theme; tint?: string; onPress: () => void }) {
  return (
    <Press onPress={onPress} hitSlop={8} accessibilityLabel={label} style={[s.key, { borderColor: tint || (t.dark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.18)') }]}>
      <SymbolView name={icon} size={icon === 'xmark' ? 11 : 14} weight="light" tintColor={tint || t.ink} />
    </Press>
  );
}

// a meaning, laid out a word at a time so each can arrive (and be tapped) on its own; punctuation stays with the word before it
function Words({ k, text, from, t, big, hit, on, onWord }: { k: string; text: string; from: number; t: Theme; big?: boolean; hit: string; on: string; onWord: (k: string, w: string) => void }) {
  const toks = useMemo(() => {
    const out: { w: string; t: string; gap: boolean }[] = [];
    let gap = true;
    wordBits(text).forEach((b) => {
      if (b.w) {
        out.push({ w: b.t, t: b.t, gap });
        gap = false;
        return;
      }
      const m = /^(\S*)([\s\S]*)$/.exec(b.t)!;
      if (m[1] && out.length && !gap) out[out.length - 1].t += m[1];
      const rest = (out.length ? m[2] : b.t).split(/\s+/).filter(Boolean);
      rest.forEach((x) => out.push({ w: '', t: x, gap: true }));
      gap = /\s$/.test(b.t) || (!m[1] && !!m[2]);
    });
    return out;
  }, [text]);
  const st = big ? s.lead : s.def;
  const space = NOSP.test(text) ? 0 : (big ? 19 : 15.5) * 0.27;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }} accessible accessibilityLabel={text}>
      {toks.map((x, i) => (
        <Rise key={i} i={from + i}>
          <Text
            onPress={x.w ? () => onWord(k, x.w) : undefined}
            suppressHighlighting
            style={[st, { color: t.ink, marginRight: toks[i + 1]?.gap === false ? 0 : space }, on && on === x.w ? { color: mix(hit, t.ink, 0.62), textDecorationLine: 'underline' } : null]}>
            {x.t}
          </Text>
        </Rise>
      ))}
    </View>
  );
}

// the feeling behind the words: two soft lights in its colours, drifting at its own pace
function Glow({ c, on, dark }: { c: [string, string, number]; on: boolean; dark: boolean }) {
  const [show] = useState(() => new Animated.Value(0));
  const [d1] = useState(() => new Animated.Value(0));
  const [d2] = useState(() => new Animated.Value(0));
  const [id] = useState(() => 'g' + ++ids);
  useEffect(() => {
    Animated.timing(show, { toValue: on ? 1 : 0, duration: 600, useNativeDriver: true }).start();
  }, [on, show]);
  useEffect(() => {
    if (Motion.calm) return;
    const go = (a: Animated.Value, ms: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(a, { toValue: 1, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(a, { toValue: 0, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      );
    const l = [go(d1, c[2] * 1000), go(d2, c[2] * 1250)];
    l.forEach((x) => x.start());
    return () => l.forEach((x) => x.stop());
  }, [c, d1, d2]);
  const D = 340;
  const ball = (k: number, a: Animated.Value, x: [number, number], y: [number, number], at: object) => (
    <Animated.View
      style={[
        { position: 'absolute', width: D, height: D },
        at,
        { transform: [{ translateX: a.interpolate({ inputRange: [0, 1], outputRange: x }) }, { translateY: a.interpolate({ inputRange: [0, 1], outputRange: y }) }] },
      ]}>
      <Svg width={D} height={D}>
        <Defs>
          <RadialGradient id={id + k} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={c[k]} stopOpacity={dark ? 0.62 : 0.5} />
            <Stop offset="0.55" stopColor={c[k]} stopOpacity={dark ? 0.26 : 0.22} />
            <Stop offset="1" stopColor={c[k]} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={D / 2} cy={D / 2} r={D / 2} fill={`url(#${id + k})`} />
      </Svg>
    </Animated.View>
  );
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: show }]}>
      {ball(0, d1, [0, 110], [0, 26], { left: -130, top: -190 })}
      {ball(1, d2, [0, -110], [0, -30], { right: -140, bottom: -200 })}
    </Animated.View>
  );
}

const s = StyleSheet.create({
  card: { position: 'absolute', borderRadius: 24, borderWidth: StyleSheet.hairlineWidth * 2, shadowOpacity: 0.34, shadowRadius: 26, shadowOffset: { width: 0, height: 10 } },
  clip: { borderRadius: 23, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 18, paddingRight: 11, paddingTop: 10, minHeight: 42 },
  lang: { flex: 1, fontFamily: F.semibold, fontSize: 13, lineHeight: 17 },
  key: { width: 30, height: 30, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth * 2, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: 18, paddingTop: 4, paddingBottom: 16 },
  lines: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 18 },
  tr: { fontFamily: F.semibold, fontSize: 27, lineHeight: 33, letterSpacing: -0.4, marginBottom: 8 },
  pos: { fontFamily: F.medium, fontSize: 13, lineHeight: 18, fontStyle: 'italic' },
  lead: { fontFamily: F.medium, fontSize: 19, lineHeight: 26 },
  def: { fontFamily: F.regular, fontSize: 15.5, lineHeight: 22 },
  short: { fontFamily: F.regular, fontSize: 14, lineHeight: 19, marginTop: 6, paddingLeft: 10, borderLeftWidth: 2 },
  more: { marginTop: 13, paddingTop: 11, borderTopWidth: StyleSheet.hairlineWidth * 2 },
  small: { fontFamily: F.regular, fontSize: 13, lineHeight: 18 },
  src: { fontFamily: F.regular, fontSize: 12.5, marginTop: 14, textDecorationLine: 'underline' },
  na: { fontFamily: F.regular, fontSize: 15.5, lineHeight: 22 },
});
