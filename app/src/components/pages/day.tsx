import MaskedViewRaw from '@react-native-masked-view/masked-view';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView } from 'expo-symbols';
import React, { memo, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, Alert, Animated, Easing, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient as SvgGrad, Path, RadialGradient, Stop, Text as SvgText } from 'react-native-svg';

import { Arrive, Lines, Rise } from '@/components/arrive';
import { AnonAvatar, Avatar, Btn, Count } from '@/components/bits';
import { SdGlow, WdIntro } from '@/components/day-intros';
import { Ear } from '@/components/ear';
import { MoonDisc } from '@/components/moon-face';
import { useChrome } from '@/components/page';
import { Pop, Press } from '@/components/press';
import { Comments } from '@/components/review-card';
import { FLY, sdAfter, sdAhead, sdCool, sdCover, sdGo, sdRunning, sdTarget, sdWarm, useSdPhase, type Rect } from '@/components/sd-intro';
import * as api from '@/lib/api';
import { cleanWord, dictFull, dictRoot, dictShort, DWORD, type Full, type Sense } from '@/lib/dict';
import { kvGet, kvSet } from '@/lib/kv';
import { moonAge, moonName } from '@/lib/moon';
import { ease, knock, tick } from '@/lib/motion';
import { PV, pvStop, pvToggle } from '@/lib/preview';
import { loadRelease, useReleaseText } from '@/lib/release';
import { showTopBar, useHideOnScroll } from '@/lib/scroll';
import { searchItunes, type Hit } from '@/lib/search';
import { ANON, acct, cmN, emit, likeN, liked, myReview, revSong, S, standings, useStoreOn, type Review, type SdSong, type SongRef } from '@/lib/store';
import { F, useTheme, type Theme } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { nav, openDay, P, UI, useUISel } from '@/lib/ui';
import { artAt, bigArt, dayAdd, dayName, dayNum, hue, leftText, nth, okArt, pl, reEsc, rnum, ukDay, weekdayName } from '@/lib/util';

/* The day page, as on the website: a yin and yang to choose between today's Song of the Day and Word of the Day. Fred (the admin)
   picks a song and a word for each day, and today's go up for everyone at midnight UK time. */

const EASE = Easing.bezier(0.2, 0.7, 0.2, 1);
// (its class typing predates React 19's, so it's given a plain component type)
const MaskedView = MaskedViewRaw as unknown as (p: { maskElement: React.ReactElement; children?: ReactNode }) => React.ReactElement;
// reduced motion: no spins or intros
let CALM = false;
AccessibilityInfo.isReduceMotionEnabled().then(
  (v) => (CALM = v),
  () => {},
);
AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => (CALM = v));

// the intros play when you open a part and there's something new: always for a new day's song or word, otherwise not again within
// ten minutes of the last time they played for you on this phone (and always the first time after you sign in)
const GAP = 10 * 60 * 1000;
function introSeen(k: string) {
  const v = kvGet<any>(k, 0);
  if (!v || typeof v !== 'object' || v.u !== S.user) return false;
  const d = Date.now() - (+v.t || 0);
  return v.d === ukDay() && d >= 0 && d < GAP;
}
function introMark(k: string) {
  kvSet(k, { t: Date.now(), d: ukDay(), u: S.user });
}
// whether opening Song of the Day now would play its intro (worked out as the page is drawn, so the song can't show first)
const sdIntroDue = (s?: SdSong) => !!s && !!S.user && !CALM && !!s.art && okArt(s.art) && !introSeen('ln_sdintro');
// the standings move during the day: fresh ones when Song of the Day opens, at most once a minute
let SDAT = 0;
const sdRef = (s: SdSong): SongRef => ({ title: s.title, artist: s.artist, type: 'Song', art: s.art, tid: s.tid, album: s.album });
// the Song of the Day's ear: your apps, or the big three if you haven't picked any
const sdPlats = () => (S.platOK && S.plats.length ? S.plats : ['spotify', 'applemusic', 'youtubemusic']);
const measure = (v: ComponentRef<typeof View> | null) =>
  new Promise<Rect | null>((res) => {
    if (!v) return res(null);
    v.measureInWindow((x, y, w, h) => res({ x, y, w, h }));
  });

export const DayPage = memo(function DayPage() {
  const on = useUISel(() => UI.page === P.day && UI.depth === 0);
  useUISel(() => UI.day + UI.dayKey);
  useStoreOn(on);
  const part = UI.day === 'sotd' && S.sotdOK ? 'sotd' : UI.day === 'wotd' && S.wotdOK ? 'wotd' : 'today';
  // the Song of the Day's song stops when you leave it
  useEffect(() => {
    if ((part !== 'sotd' || !on) && PV.key && PV.key.startsWith('sotd:')) pvStop();
  }, [part, on]);
  // where and when the song came out is looked up ahead of time, and if its opening is due so are the covers for it: a moment after the app
  // opens, or now if you're here already
  const song = S.sotdOK ? S.sotd.days[ukDay()] : undefined;
  const art = song && song.art;
  useEffect(() => {
    if (!song) return;
    const tm = setTimeout(
      () => {
        if (sdIntroDue(song)) sdAhead(song);
        loadRelease(sdRef(song)).catch(() => {});
      },
      on ? 0 : 1500,
    );
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [art, on]);
  if (part === 'sotd') return <Sotd key={'s' + UI.dayKey} on={on} />;
  if (part === 'wotd') return <Wotd key={'w' + UI.dayKey} on={on} />;
  return <Today key={'t' + UI.dayKey} on={on} />;
});

/* ---------- the choice: a yin and yang in black glass, Song of the Day on one side and Word of the Day on the other ---------- */
function Today({ on }: { on: boolean }) {
  const { t } = useTheme();
  const c = useChrome();
  const { width: W, height: H } = useWindowDimensions();
  const today = ukDay();
  // the yin and yang and the moon under it: two circles of one size, as big as lets both be on the screen at once
  const size = Math.max(180, Math.min(360, W * 0.86, (H - c.top - c.bottom - 112) / 2));
  const spin = useRef(new Animated.Value(CALM ? 1 : 0)).current;
  const [press, setPress] = useState<'sotd' | 'wotd' | null>(null);
  useEffect(() => {
    if (!on) return;
    if (CALM) return spin.setValue(1);
    spin.setValue(0);
    Animated.timing(spin, { toValue: 1, duration: 800, easing: EASE, useNativeDriver: true }).start();
  }, [on, spin]);
  // while you're choosing, both are got ready: the song's wall of covers (if its opening will play), to start the moment you tap Song, and
  // what the word means
  useEffect(() => {
    if (!on) return;
    const a = setTimeout(() => {
      const s = S.sotdOK ? S.sotd.days[today] : undefined;
      if (s && sdIntroDue(s)) sdWarm(s);
    }, 120);
    const b = setTimeout(() => {
      const w = S.wotdOK && S.wotd.days[today];
      if (w) dictFull(w.toLowerCase().trim(), w);
    }, 860);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
      sdCool();
    };
  }, [on, today]);
  const go = (k: 'sotd' | 'wotd') => {
    if (k === 'sotd' ? !S.sotdOK : !S.wotdOK) return;
    Haptics.selectionAsync().catch(() => {});
    // the covers come in over this page, and the song's page takes its place once they hide it. (A page loaded on an earlier day gets
    // today's song first, so that opens the ordinary way)
    const s = S.sotd.days[today];
    if (k === 'sotd' && sdIntroDue(s) && !(S.loadedAt && ukDay(S.loadedAt) !== ukDay())) {
      introMark('ln_sdintro');
      showTopBar();
      sdGo(s, false, () => openDay('sotd'));
      return;
    }
    openDay(k);
  };
  const ink = 'rgba(244,242,247,0.92)';
  const moon = moonAge();
  const side = (k: 'sotd' | 'wotd') => {
    const ok = k === 'sotd' ? S.sotdOK : S.wotdOK,
      p = press === k,
      one = k === 'sotd';
    return (
      <G
        key={k}
        onPressIn={() => ok && setPress(k)}
        onPressOut={() => setPress(null)}
        onPress={() => go(k)}
        opacity={ok ? 1 : 0.45}
        scale={p ? 1.07 : 1}>
        <Path
          d={one ? 'M0 -150A150 150 0 0 0 0 150A75 75 0 0 1 0 0A75 75 0 0 0 0 -150Z' : 'M0 -150A150 150 0 0 1 0 150A75 75 0 0 1 0 0A75 75 0 0 0 0 -150Z'}
          fill={one ? 'url(#yyG1)' : 'url(#yyG2)'}
          stroke="url(#yyRim)"
          strokeWidth={p ? 2 : 1.6}
        />
        <Circle cx={0} cy={one ? -75 : 75} r={19} fill="#050507" stroke="url(#yyRim)" strokeWidth={1.4} />
        {one ? (
          <G transform="translate(-74 -84) scale(1.25)">
            <Path d="M-3 9V-4l12-2v13" fill="none" stroke={ink} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
            <Circle cx={-6} cy={9} r={3.2} fill={ink} />
            <Circle cx={6} cy={7} r={3.2} fill={ink} />
          </G>
        ) : (
          <SvgText x={74} y={92} fill={ink} fontSize={22} fontFamily={F.semibold} textAnchor="middle" letterSpacing={0.9}>
            Abc
          </SvgText>
        )}
        <SvgText x={one ? -58 : 58} y={one ? -30 : 24} fill={ink} fontSize={31} fontFamily={F.semibold} textAnchor="middle">
          {one ? 'Song' : 'Word'}
        </SvgText>
        <SvgText x={one ? -58 : 58} y={one ? -6 : 48} fill={ink} fillOpacity={0.8} fontSize={15} fontFamily={F.semibold} textAnchor="middle">
          of the Day
        </SvgText>
      </G>
    );
  };
  // the side you're pressing comes up on top (it grows a little)
  const order: ('sotd' | 'wotd')[] = press === 'sotd' ? ['wotd', 'sotd'] : ['sotd', 'wotd'];
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: c.top, paddingBottom: c.bottom, paddingHorizontal: 14, alignItems: 'center' }}>
      <Text style={[st.kick, { color: t.ink, alignSelf: 'flex-start', marginBottom: 2 }]}>{weekdayName(today)}</Text>
      <Text style={[st.dayh, { color: t.ink }]}>{dayNum(today)}</Text>
      {!S.sotdOK && !S.wotdOK ? (
        <Text style={[st.meta, { color: t.soft, textAlign: 'center', marginTop: 30 }]}>Song of the Day and Word of the Day aren’t available right now. Try again in a moment.</Text>
      ) : (
        <>
          <Animated.View
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel="Song of the Day or Word of the Day"
            accessibilityActions={[
              ...(S.sotdOK ? [{ name: 'sotd', label: 'Song of the Day' }] : []),
              ...(S.wotdOK ? [{ name: 'wotd', label: 'Word of the Day' }] : []),
            ]}
            onAccessibilityAction={(e) => go(e.nativeEvent.actionName as 'sotd' | 'wotd')}
            style={{
              width: size,
              height: size,
              opacity: spin,
              shadowColor: '#000',
              shadowOpacity: 0.4,
              shadowRadius: 26,
              shadowOffset: { width: 0, height: 12 },
              transform: [
                { rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['-140deg', '0deg'] }) },
                { scale: spin.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] }) },
              ],
            }}>
            <Svg viewBox="-160 -160 320 320" width={size} height={size}>
              <Defs>
                <SvgGrad id="yyRim" gradientUnits="userSpaceOnUse" x1={-150} y1={-150} x2={150} y2={150}>
                  <Stop offset={0} stopColor="#fff" stopOpacity={0.95} />
                  <Stop offset={0.28} stopColor="#fff" stopOpacity={0.3} />
                  <Stop offset={0.52} stopColor="#fff" stopOpacity={0.07} />
                  <Stop offset={0.78} stopColor="#fff" stopOpacity={0.34} />
                  <Stop offset={1} stopColor="#fff" stopOpacity={0.8} />
                </SvgGrad>
                <RadialGradient id="yyG1" gradientUnits="userSpaceOnUse" cx={-62} cy={-92} r={200}>
                  <Stop offset={0} stopColor="#2c2c34" />
                  <Stop offset={0.45} stopColor="#0f0f13" />
                  <Stop offset={1} stopColor="#040405" />
                </RadialGradient>
                <RadialGradient id="yyG2" gradientUnits="userSpaceOnUse" cx={62} cy={92} r={200}>
                  <Stop offset={0} stopColor="#25252c" />
                  <Stop offset={0.45} stopColor="#0b0b0e" />
                  <Stop offset={1} stopColor="#030304" />
                </RadialGradient>
              </Defs>
              <Circle r={150} fill="none" stroke="url(#yyRim)" strokeWidth={2.6} />
              {order.map(side)}
            </Svg>
          </Animated.View>
          {/* under it, a circle of the same size: the moon as it is tonight, and the name of its phase */}
          <View style={st.moon}>
            <MoonDisc p={moon} size={size} />
          </View>
          <Text style={[st.moonT, { color: t.ink }]}>{moonName(moon)}</Text>
        </>
      )}
    </ScrollView>
  );
}

function DayBack({ today }: { today: string }) {
  const { t } = useTheme();
  return (
    <Pressable onPress={() => openDay('today')} hitSlop={10} accessibilityRole="button" style={{ alignSelf: 'flex-start', marginBottom: 14 }}>
      <Text style={{ fontFamily: F.semibold, fontSize: 14, color: t.ink }}>← Back to {dayNum(today)}</Text>
    </Pressable>
  );
}
function H3({ children, n }: { children: ReactNode; n?: number }) {
  const { t } = useTheme();
  return (
    <Text style={[st.h3, { color: t.ink }]}>
      {children}
      {n ? <Text style={{ fontFamily: F.regular, fontSize: 13, color: t.soft }}>{'  ' + n}</Text> : null}
    </Text>
  );
}

/* ---------- Song of the Day ----------
   Today's song big, with its preview, and a way in: log it, enter the review you'd already written, or edit your entry. Review it
   and say how it makes you feel; the most-liked review by midnight wins. Then the standings, yesterday's winner, and (for Fred) the days
   ahead to pick songs for. */
function Sotd({ on }: { on: boolean }) {
  const { t } = useTheme();
  const c = useChrome();
  const { width: W, height: H } = useWindowDimensions();
  const onScroll = useHideOnScroll();
  const sc = useRef<ComponentRef<typeof ScrollView>>(null);
  const cover = useRef<ComponentRef<typeof View>>(null);
  const popY = useRef(0);
  const today = ukDay();
  const s = S.sotd.days[today];
  const sl = standings(today);
  const ent = sl.find((x) => x.user === S.user);
  const mine = s && !ent ? myReview({ title: s.title, artist: s.artist, type: 'Song' }) : null;
  // the opening: while it runs the page is in place behind the covers, all but its own cover, its words and its ear. The words rise in
  // (rise, 0 to 1) as the song settles into its place, the cover comes up under the one that's landing on it, and the ear slides in last
  const ph = useSdPhase();
  const opening = ph === 'run' || ph === 'lift';
  // until it's been worked out whether the opening plays this time, a page that might play it stays empty: the song never shows for a
  // moment before it (and not while the page is off to the side either, so it can't show as you swipe across to it)
  const [armed, setArmed] = useState(true);
  const veil = armed && sdIntroDue(s);
  const earIn = useRef(new Animated.Value(sdRunning() ? 0 : 1)).current;
  const rise = useRef(new Animated.Value(sdRunning() ? 0 : 1)).current;
  useEffect(() => {
    if (ph === 'lift') Animated.timing(rise, { toValue: 1, delay: FLY - 850, duration: 940, easing: Easing.linear, useNativeDriver: true }).start();
    else if (ph === 'land') Animated.timing(earIn, { toValue: 1, duration: 500, delay: 120, easing: Easing.bezier(0.2, 0.8, 0.3, 1), useNativeDriver: true }).start();
    else if (ph === 'off') {
      // (however it ended, everything's there)
      rise.setValue(1);
      const tm = setTimeout(() => earIn.setValue(1), 700);
      return () => clearTimeout(tm);
    }
  }, [ph, rise, earIn]);
  useEffect(() => {
    if (!on) return;
    sdTarget(() => measure(cover.current));
    return () => sdTarget(null);
  }, [on]);
  // one of the page's lines, rising into place: from, to: its share of the way through
  const line = (from: number, to: number, full = 1) => ({
    opacity: rise.interpolate({ inputRange: [from, to], outputRange: [0, full], extrapolate: 'clamp' }),
    transform: [{ translateY: rise.interpolate({ inputRange: [from, from + (to - from) * 0.45, to], outputRange: [14, 3.5, 0], extrapolate: 'clamp' }) }],
  });
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  const k = 'sotd:' + today;
  const z = Math.min(W * 0.66, H * 0.46, 400);

  // the countdown moves on every 20 seconds; a new day fetches the new song
  useEffect(() => {
    if (!on) return;
    const d0 = ukDay();
    const iv = setInterval(() => {
      if (ukDay() !== d0) {
        clearInterval(iv);
        api.refresh().catch(() => {});
        return;
      }
      tick((x) => x + 1);
    }, 20000);
    return () => clearInterval(iv);
  }, [on]);
  // opening it: a page loaded on an earlier day gets today's song first; then the intro (or, without one, just the song). Leaving it,
  // it's ready to work that out again next time
  useEffect(() => {
    if (!on) {
      setArmed(true);
      return;
    }
    let live = true;
    let late: (() => void) | undefined;
    const play = (d: string, s2: SdSong, fade: boolean) => {
      if (PV.key !== 'sotd:' + d && PV.busy !== 'sotd:' + d) pvToggle('sotd:' + d, sdRef(s2), null, fade);
    };
    // fresh standings, at most once a minute
    const fresh = () => {
      if (Date.now() - SDAT < 60000) return;
      SDAT = Date.now();
      api.refresh().catch(() => {});
    };
    // opened by its own opening, behind the covers: the song fades in under them (and anything that would redraw the page waits until
    // they've gone)
    if (sdRunning()) {
      setArmed(false);
      const d = ukDay(),
        s2 = S.sotd.days[d];
      if (s2) play(d, s2, true);
      late = sdAfter(fresh);
      return () => {
        live = false;
        late?.();
      };
    }
    (async () => {
      if (S.loadedAt && ukDay(S.loadedAt) !== ukDay()) await api.refresh().catch(() => {});
      if (!live) return;
      const d = ukDay(),
        s2 = S.sotd.days[d];
      if (!s2 || !S.user || introSeen('ln_sdintro')) {
        fresh();
        return setArmed(false);
      }
      const due = sdIntroDue(s2);
      introMark('ln_sdintro');
      if (due) {
        sc.current?.scrollTo({ y: 0, animated: false });
        showTopBar();
        earIn.setValue(0);
        rise.setValue(0);
        sdGo(s2, true, () => {});
        late = sdAfter(fresh);
      } else fresh();
      setArmed(false);
      play(d, s2, due);
    })();
    return () => {
      live = false;
      late?.();
    };
  }, [on, earIn, rise]);

  const enter = async () => {
    setBusy(true);
    const r = await api.enterDaily().catch(() => ({ error: 'Couldn’t enter your review. Try again.' }));
    setBusy(false);
    if (r && r.error) toast(r.error);
  };
  const stat = (() => {
    if (!s) return '';
    if (ent) {
      const i = sl.indexOf(ent);
      return ent.likes ? `You’re ${nth(i + 1)} with ${pl(ent.likes, 'like')} today.` : 'You’re in. Likes from today decide the places.';
    }
    return mine ? 'You reviewed this before it was picked. Enter that review, or edit it first.' : '';
  })();
  const yd = dayAdd(today, -1),
    ys = S.sotd.days[yd],
    yst = ys ? standings(yd) : [],
    yw = yst[0] && yst[0].likes ? yst[0] : null;

  return (
    <View style={{ flex: 1 }}>
      {s ? (
        <View style={[StyleSheet.absoluteFill, { opacity: veil ? 0 : 1 }]} pointerEvents="none">
          <SdGlow song={s} hu={hue(s.title + s.artist)} />
        </View>
      ) : null}
      <ScrollView
        ref={sc}
        style={{ flex: 1, opacity: veil ? 0 : 1 }}
        contentContainerStyle={{ paddingTop: c.top, paddingBottom: c.bottom, paddingHorizontal: 14 }}
        onScroll={onScroll}
        scrollEventThrottle={32}
        keyboardShouldPersistTaps="handled">
        <DayBack today={today} />
        {!s ? (
          <>
            <Text style={[st.h2, { color: t.ink }]}>
              Song of the Day <Text style={[st.meta, { color: t.soft }]}>{dayNum(today)}</Text>
            </Text>
            <Text style={[st.empty, { color: t.soft }]}>{S.sotd.admin ? 'You haven’t picked today’s song yet. Pick one below.' : 'Today’s song isn’t up yet. Check back soon.'}</Text>
          </>
        ) : (
          <>
            <View style={{ minHeight: H - c.top - c.bottom, alignItems: 'center', justifyContent: 'center', paddingBottom: 8 }}>
              <Animated.Text style={[st.kick, { color: t.ink }, line(0.02, 0.4, 0.8)]}>Song of the Day · {dayNum(today)}</Animated.Text>
              {/* the cover, with the ear just off its top right corner as on the website (your apps drop down beside the cover) */}
              <View style={{ alignSelf: 'stretch', alignItems: 'center', zIndex: 10 }}>
                <Animated.View style={{ opacity: opening ? rise.interpolate({ inputRange: [0.62, 0.95], outputRange: [0, 1], extrapolate: 'clamp' }) : 1 }}>
                  <Press onPress={() => nav.song(sdRef(s))} give={0.97} accessibilityLabel={`About “${s.title}”`} style={st.heroSh}>
                    <View ref={cover} collapsable={false}>
                      <HeroCover s={s} size={z} />
                    </View>
                  </Press>
                </Animated.View>
                <Animated.View
                  style={[
                    st.earAt,
                    {
                      marginLeft: z / 2 + 8,
                      opacity: earIn.interpolate({ inputRange: [0, 0.9], outputRange: [0, 1], extrapolate: 'clamp' }),
                      transform: [{ translateX: earIn.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] }) }],
                    },
                  ]}>
                  <Ear k={k} song={sdRef(s)} apps={sdPlats()} size={19} color={t.ink} auto />
                </Animated.View>
              </View>
              <Animated.Text onPress={() => nav.song(sdRef(s))} style={[st.sdt, { color: t.ink }, line(0.2, 0.62)]}>
                {s.title}
              </Animated.Text>
              <Animated.Text style={[st.sdby, { color: t.ink }, line(0.27, 0.69, 0.75)]}>{s.artist}</Animated.Text>
              <Animated.View style={[st.btns, line(0.34, 0.76)]}>
                {ent ? (
                  <Btn label="Edit your entry" onPress={() => nav.log({ id: ent.r.id })} />
                ) : mine ? (
                  <>
                    <Btn label="Enter your review" busy={busy} onPress={enter} />
                    <Btn label="Edit it first" kind="ghost" onPress={() => nav.log({ id: mine.id })} />
                  </>
                ) : (
                  <Btn label="Feel it" onPress={() => nav.log({ song: sdRef(s), from: 'sotd' })} />
                )}
              </Animated.View>
              {/* where it came out, and when */}
              <Animated.View style={line(0.38, 0.8)}>
                <CameOut s={s} ink={t.ink} />
              </Animated.View>
              <Animated.Text style={[st.sdst, { color: t.ink }, line(0.41, 0.83, 0.72)]}>
                {stat ? stat + ' ' : ''}How does this make you feel? The most-liked review by midnight wins. Closes in {leftText()}.
              </Animated.Text>
              <Pressable onPress={() => sc.current?.scrollTo({ y: popY.current - c.top + 10, animated: true })} hitSlop={10} accessibilityLabel="Scroll to popular reviews" style={{ marginTop: 14, opacity: 0.6 }}>
                <SymbolView name="chevron.down" size={20} weight="medium" tintColor={t.ink} />
              </Pressable>
            </View>
            <View onLayout={(e) => (popY.current = e.nativeEvent.layout.y)}>
              <H3 n={sl.length}>Popular reviews</H3>
            </View>
            {sl.length ? (
              <View style={{ gap: 8 }}>
                {sl.map((x) => (
                  <SdRow key={x.r.id} r={x.r} t={t} />
                ))}
              </View>
            ) : (
              <Text style={[st.empty, { color: t.soft }]}>No reviews yet. Be the first.</Text>
            )}
          </>
        )}
        {ys ? (
          <>
            <H3>Yesterday</H3>
            <View style={[st.box, { backgroundColor: t.surface + 'db', borderColor: t.line }]}>
              <Thumb art={ys.art} title={ys.title} artist={ys.artist} size={56} />
              <View style={{ flex: 1 }}>
                <Text style={[st.b, { color: t.ink }]} numberOfLines={2}>
                  {ys.title} <Text style={[st.meta, { color: t.soft }]}>{ys.artist}</Text>
                </Text>
                {yw ? (
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 4, marginTop: 4 }}>
                    <SymbolView name="crown.fill" size={13} tintColor={t.soft} style={{ marginTop: 2 }} />
                    <Text style={[st.p, { color: t.ink, flex: 1 }]}>
                      <Text style={{ fontFamily: F.semibold }} onPress={() => nav.user(yw.user, S.user)}>
                        {yw.user}
                      </Text>{' '}
                      won
                      {yw.r.text ? (
                        <>
                          {' with '}
                          <Text style={{ color: t.ink, fontStyle: 'italic' }}>“{yw.r.text}”</Text>
                        </>
                      ) : null}{' '}
                      <Text style={{ color: t.soft }}>{pl(yw.likes, 'like')}</Text>
                    </Text>
                  </View>
                ) : (
                  <Text style={[st.p, { color: t.ink, marginTop: 4 }]}>{yst.length ? 'Nobody got a like, so nobody won.' : 'Nobody entered.'}</Text>
                )}
              </View>
            </View>
          </>
        ) : null}
        {S.sotd.admin ? <SdAdmin today={today} /> : null}
      </ScrollView>
    </View>
  );
}

// "Released in the UK on 11 July 1969". (Its line is kept for it while it's looked up, and it fades in if it's late)
function CameOut({ s, ink }: { s: SdSong; ink: string }) {
  const text = useReleaseText(sdRef(s));
  const [v] = useState(() => new Animated.Value(text ? 1 : 0));
  useEffect(() => {
    if (text) Animated.timing(v, { toValue: 1, duration: CALM ? 0 : 450, useNativeDriver: true }).start();
  }, [text, v]);
  return <Animated.Text style={[st.sdrel, { color: ink, opacity: v }]}>{text}</Animated.Text>;
}

// the big cover: the song's colours with its name, and the artwork over them once it loads
function HeroCover({ s, size }: { s: SdSong; size: number }) {
  const h = hue(s.title + s.artist);
  // (behind its opening, it's the very picture that lands on it)
  const [ready] = useState(() => (s.art ? sdCover(s.art) : null));
  return (
    <View style={{ width: size, height: size, borderRadius: 6, overflow: 'hidden' }}>
      <LinearGradient colors={[`hsl(${h},70%,48%)`, `hsl(${(h + 60) % 360},75%,36%)`]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Text style={{ padding: 16, fontFamily: F.semibold, fontSize: 20, color: '#fff', textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 }} numberOfLines={4}>
        {s.title.slice(0, 40)}
      </Text>
      {s.art && okArt(s.art) ? (
        <Image source={ready || { uri: bigArt(s.art) }} style={StyleSheet.absoluteFill} transition={ready ? 0 : 200} accessibilityLabel={`Cover of ${s.title}`} />
      ) : null}
    </View>
  );
}
function Thumb({ art, title, artist, size }: { art?: string; title: string; artist: string; size: number }) {
  const h = hue(title + artist);
  return (
    <View style={{ width: size, height: size, borderRadius: 6, overflow: 'hidden' }}>
      <LinearGradient colors={[`hsl(${h},70%,48%)`, `hsl(${(h + 60) % 360},75%,36%)`]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {art && okArt(art) ? <Image source={{ uri: artAt(art, Math.ceil(size * 3)) }} style={StyleSheet.absoluteFill} /> : null}
    </View>
  );
}

// one line per review: who, rating, the review, likes and comments (comments open underneath)
function SdRow({ r, t }: { r: Review; t: Theme }) {
  const open = !!S.cm[r.id];
  const lk = liked(r.id);
  return (
    <View>
      <View style={[st.sdr, { backgroundColor: t.surface + 'db', borderColor: t.line }]}>
        {r.anon || r.user === ANON ? (
          <AnonAvatar size={24} />
        ) : (
          <Pressable onPress={() => nav.user(r.user, S.user)} hitSlop={6} accessibilityLabel={`${r.user}’s profile`}>
            <Avatar a={acct(r.user)} size={24} />
          </Pressable>
        )}
        <View style={st.sdrr} accessible accessibilityLabel={`Rated ${rnum(r.rating).toFixed(1)} out of 5`}>
          <SymbolView name="star.fill" size={12} tintColor="#e0a526" />
          <Text style={{ fontFamily: F.semibold, fontSize: 13, color: t.ink }}>{rnum(r.rating).toFixed(1)}</Text>
        </View>
        <Text style={{ flex: 1, fontFamily: F.regular, fontSize: 14, color: t.ink }} numberOfLines={1}>
          {r.text || ''}
        </Text>
        {S.social ? (
          <>
            <Press
              onPress={() => {
                if (lk) tick();
                else knock();
                api.toggleLike(r.id);
              }}
              hitSlop={4}
              style={st.act}
              accessibilityLabel={lk ? 'Unlike' : 'Like'}>
              <Pop on={lk}>
                <SymbolView name={lk ? 'heart.fill' : 'heart'} size={16} weight="light" tintColor={lk ? '#ff63ad' : t.ink} />
              </Pop>
              <Count n={likeN(r.id)} />
            </Press>
            <Press
              onPress={() => {
                ease();
                S.cm[r.id] = !open;
                emit();
              }}
              hitSlop={4}
              style={st.act}
              accessibilityLabel="Comments"
              accessibilityState={{ expanded: open }}>
              <SymbolView name={open ? 'bubble.right.fill' : 'bubble.right'} size={15} weight="light" tintColor={t.ink} />
              <Count n={cmN(r.id)} />
            </Press>
          </>
        ) : null}
      </View>
      {S.social && open ? (
        <View style={st.cmBox}>
          <Comments r={r} />
        </View>
      ) : null}
    </View>
  );
}

// Fred picks the songs for the days ahead (only he sees this)
function SdAdmin({ today }: { today: string }) {
  const { t } = useTheme();
  const [span, setSpan] = useState(7);
  const [pick, setPick] = useState<string | null>(null);
  const rows: ReactNode[] = [];
  for (let i = 0; i < span; i++) {
    const day = dayAdd(today, i),
      s = S.sotd.days[day],
      nm = dayName(day, today);
    rows.push(
      <View key={day} style={[st.pickRow, { borderTopColor: t.line, borderTopWidth: i ? StyleSheet.hairlineWidth : 0 }]}>
        <Text style={[st.pickD, { color: t.ink }]}>{nm}</Text>
        {s ? (
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <Thumb art={s.art} title={s.title} artist={s.artist} size={36} />
            <View style={{ flex: 1 }}>
              <Text style={[st.b, { color: t.ink }]} numberOfLines={1}>
                {s.title}
              </Text>
              <Text style={[st.meta, { color: t.soft }]} numberOfLines={1}>
                {s.artist}
              </Text>
            </View>
          </View>
        ) : (
          <Text style={[st.meta, { color: t.soft, flex: 1 }]}>No song yet</Text>
        )}
        <Btn
          label={s ? 'Change' : 'Pick'}
          kind="ghost"
          small
          onPress={() => {
            if (day === today && standings(today).length)
              Alert.alert('Change today’s song?', 'Changing today’s song clears today’s entries.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Change it', style: 'destructive', onPress: () => setPick(day) },
              ]);
            else setPick(day);
          }}
        />
        {s ? (
          <Pressable
            hitSlop={8}
            accessibilityLabel={`Remove the song for ${nm}`}
            onPress={() =>
              Alert.alert(day === today && standings(today).length ? 'Remove today’s song? Today’s entries go with it.' : `Remove the song for ${dayNum(day)}?`, undefined, [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Remove',
                  style: 'destructive',
                  onPress: () =>
                    api.clearDaily(day).then((r) => {
                      if (r.error) toast(r.error);
                    }),
                },
              ])
            }>
            <Text style={{ fontSize: 20, color: t.soft }}>×</Text>
          </Pressable>
        ) : null}
      </View>,
    );
  }
  return (
    <>
      <H3>
        Pick the songs <Text style={[st.meta, { color: t.soft }]}> Only you can see this</Text>
      </H3>
      <View style={[st.pick, { backgroundColor: t.surface + 'eb', borderColor: t.line }]}>{rows}</View>
      {span < 84 ? <More onPress={() => setSpan((x) => Math.min(x + 14, 84))} /> : null}
      {pick ? <SongPick day={pick} onClose={() => setPick(null)} /> : null}
    </>
  );
}
function More({ onPress }: { onPress: () => void }) {
  const { t } = useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityLabel="Show more days" style={{ alignSelf: 'center', padding: 10, opacity: 0.7 }}>
      <SymbolView name="chevron.down" size={18} weight="medium" tintColor={t.ink} />
    </Pressable>
  );
}

// picking a day's song: search, and tap one
function SongPick({ day, onClose }: { day: string; onClose: () => void }) {
  const { t } = useTheme();
  const today = ukDay();
  const when = day === today ? 'today' : day === dayAdd(today, 1) ? 'tomorrow' : dayNum(day);
  const [q, setQ] = useState('');
  const [res, setRes] = useState<Hit[] | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const tk = useRef(0);
  useEffect(() => {
    const v = q.trim(),
      my = ++tk.current;
    if (v.length < 2) {
      setRes(null);
      setMsg('');
      return;
    }
    const tm = setTimeout(async () => {
      setMsg('Searching…');
      try {
        const r = await searchItunes(v);
        if (my !== tk.current) return;
        if (!r.songs) {
          setRes(null);
          setMsg('Search isn’t available right now. Try again in a moment.');
          return;
        }
        const l = r.songs.slice(0, 8);
        setRes(l);
        setMsg(l.length ? '' : 'Nothing found. Try a different spelling.');
      } catch {
        if (my !== tk.current) return;
        setRes(null);
        setMsg('Search isn’t available right now. Try again in a moment.');
      }
    }, 300);
    return () => clearTimeout(tm);
  }, [q]);
  const long = (it: Hit) => it.title.length > 80 || it.artist.length > 80;
  const pick = async (it: Hit) => {
    if (saving || long(it)) return;
    setErr('');
    setSaving(true);
    const r = await api.setDaily(day, { ...it, art: it.art || it.thumb }).catch(() => ({ error: 'Couldn’t save. Check your connection and try again.' }));
    setSaving(false);
    if (r && r.error) return setErr(r.error);
    onClose();
  };
  return (
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[st.sheet, { backgroundColor: t.bg }]}>
        <Text style={[st.sheetH, { color: t.ink }]}>Song of the Day for {when}</Text>
        <Text style={[st.meta, { color: t.soft, marginBottom: 12 }]}>
          {day === today ? 'Everyone sees it on Song of the Day straight away.' : `It goes up for everyone on ${dayNum(day)}. Until then only you can see it.`}
        </Text>
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search songs"
          placeholderTextColor={t.faint}
          autoFocus
          autoCorrect={false}
          returnKeyType="search"
          keyboardAppearance={t.dark ? 'dark' : 'light'}
          style={[st.in, { color: t.ink, borderColor: t.line }]}
        />
        <ScrollView style={{ flex: 1, marginTop: 8 }} keyboardShouldPersistTaps="handled">
          {(res || []).map((it, i) => {
            const bad = long(it);
            return (
              <Pressable key={i} onPress={() => pick(it)} disabled={bad || saving} style={[st.res, { borderColor: t.line, opacity: bad ? 0.5 : 1 }]}>
                <Thumb art={it.art || it.thumb} title={it.title} artist={it.artist} size={44} />
                <View style={{ flex: 1 }}>
                  <Text style={[st.b, { color: t.ink }]} numberOfLines={1}>
                    {it.title}
                  </Text>
                  <Text style={[st.meta, { color: t.soft }]} numberOfLines={1}>
                    {it.artist}
                    {bad ? ' · Name too long to review on Mosaic' : ''}
                  </Text>
                </View>
              </Pressable>
            );
          })}
          {msg ? <Text style={[st.meta, { color: t.soft, marginTop: 6 }]}>{msg}</Text> : null}
          {err ? <Text style={[st.meta, { color: t.bad, marginTop: 6 }]}>{err}</Text> : null}
        </ScrollView>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingTop: 8 }}>
          <Btn label="Cancel" kind="ghost" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

/* ---------- Word of the Day ----------
   The word big, what it means (and what the word it's built on means; any word in a meaning can be tapped for a short meaning of its
   own), the reviews that use it in any form, and yesterday's word */
// the stem a word's family shares: syncopate → syncop (syncopated, syncopating, syncopation, syncope), harmony → harmon. Never cut
// shorter than five letters, so lyric stays lyric
const WDSUF = [
  'izations', 'isations', 'ization', 'isation', 'ations', 'ation', 'ically', 'ities', 'ments', 'ating', 'izing', 'ising', 'ings', 'ical', 'ness', 'ment', 'ance', 'ence', 'ated', 'ates', 'ized', 'ised', 'izes', 'ises', 'ions', 'ious', 'ists', 'ity', 'ate', 'ize', 'ise', 'ing', 'ies', 'ied', 'ous', 'ism', 'ist', 'ion', 'ers', 'ors', 'ant', 'ent', 'ly', 'ed', 'es', 'ic', 'al', 'er', 'or', 'y', 's', 'e',
].sort((a, b) => b.length - a.length);
function wdStem(w0: string) {
  const w = String(w0).toLowerCase();
  for (const x of WDSUF) if (w.length - x.length >= 5 && w.slice(-x.length) === x) return w.slice(0, -x.length);
  return w;
}
// a word and its whole family as it might turn up in a review: syncopate also finds syncopated, syncopating, syncopation and
// unsyncopated. A short word (pop, riff) only takes its usual endings (pops, popped, popping), so it doesn't catch popular
function wdRe(w0: string) {
  const w = String(w0).trim(),
    B = '(^|[^\\p{L}\\p{N}])',
    E = '(?![\\p{L}\\p{N}])';
  if (!/^\p{L}+$/u.test(w)) return new RegExp(B + '(' + reEsc(w) + "(?:s|es|ed|d|ing|ly|'s|’s)?)" + E, 'iu');
  const s = wdStem(w),
    pre = '(?:un|non|re|over|under)?';
  if (s.length >= 5) return new RegExp(B + '(' + pre + reEsc(s) + "[\\p{L}'’]*)" + E, 'iu');
  return new RegExp(B + '(' + pre + reEsc(s) + '(?:' + reEsc(s.slice(-1)) + "?(?:ing|ed|er|ers|est|y|ier|iest|ily|ish)|s|es|d|ful|less|ness|ly|'s|’s)?)" + E, 'iu');
}
// a short piece of a review around its first use of the word, with the word marked
function rsn(t: string, re: RegExp) {
  const m = re.exec(t);
  if (!m) return { pre: t.slice(0, 140), hit: '', post: '' };
  const a = m.index + m[1].length,
    b = a + m[2].length;
  let s0 = Math.max(0, a - 32),
    en = Math.min(t.length, b + 90);
  s0 = s0 > 0 ? t.lastIndexOf(' ', s0) + 1 || s0 : 0;
  const e2 = t.indexOf(' ', en);
  en = e2 > -1 && en < t.length ? e2 : t.length;
  return { pre: (s0 > 0 ? '…' : '') + t.slice(s0, a), hit: t.slice(a, b), post: t.slice(b, en) + (en < t.length ? '…' : '') };
}

function Wotd({ on }: { on: boolean }) {
  const { t } = useTheme();
  const c = useChrome();
  const { width: W } = useWindowDimensions();
  const onScroll = useHideOnScroll();
  const sc = useRef<ComponentRef<typeof ScrollView>>(null);
  const wref = useRef<ComponentRef<typeof View>>(null);
  const today = ukDay();
  const w = S.wotd.days[today];
  const yw = S.wotd.days[dayAdd(today, -1)];
  const [intro, setIntro] = useState(false);
  const [hide, setHide] = useState(false);
  const size = Math.round(Math.max(40, Math.min(72, W * 0.11)));
  useEffect(() => {
    if (!on) return;
    let live = true;
    (async () => {
      if (S.loadedAt && ukDay(S.loadedAt) !== ukDay()) await api.refresh().catch(() => {});
      if (!live) return;
      const w2 = S.wotd.days[ukDay()];
      if (!w2 || !S.user || CALM || introSeen('ln_wdintro')) return;
      introMark('ln_wdintro');
      sc.current?.scrollTo({ y: 0, animated: false });
      showTopBar();
      setHide(true);
      setIntro(true);
    })();
    return () => {
      live = false;
    };
  }, [on]);
  const wh = w ? hue(w) : 0;
  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        ref={sc}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: c.top, paddingBottom: c.bottom, paddingHorizontal: 14 }}
        onScroll={onScroll}
        scrollEventThrottle={32}
        keyboardShouldPersistTaps="handled">
        <DayBack today={today} />
        {!w ? (
          <>
            <Text style={[st.h2, { color: t.ink }]}>
              Word of the Day <Text style={[st.meta, { color: t.soft }]}>{dayNum(today)}</Text>
            </Text>
            <Text style={[st.empty, { color: t.soft }]}>{S.wotd.admin ? 'You haven’t picked today’s word yet. Pick one below.' : 'Today’s word isn’t up yet. Check back soon.'}</Text>
          </>
        ) : (
          <>
            <View style={[st.wdhero, { borderColor: t.line, backgroundColor: t.surface }]}>
              <LinearGradient colors={[`hsla(${wh},85%,70%,0.3)`, `hsla(${wh},85%,70%,0)`]} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 0.75 }} style={[StyleSheet.absoluteFill, { borderRadius: 18 }]} />
              <Text style={[st.kick, { color: t.ink, textAlign: 'center', marginBottom: 8 }]}>Word of the Day · {dayNum(today)}</Text>
              <View ref={wref} collapsable={false} style={{ alignSelf: 'center', opacity: hide ? 0 : 1, maxWidth: W - 80 }}>
                <GradWord word={w} size={size} wh={wh} />
              </View>
              <Meaning key={w} word={w} t={t} />
            </View>
            <UsedIn w={w} t={t} />
          </>
        )}
        {yw ? (
          <>
            <H3>Yesterday</H3>
            <Yesterday w={yw} t={t} />
          </>
        ) : null}
        {S.wotd.admin ? <WdAdmin today={today} /> : null}
      </ScrollView>
      {intro && w ? (
        <WdIntro
          word={w}
          size={size}
          target={() => measure(wref.current)}
          onReveal={() => setHide(false)}
          onDone={() => {
            setIntro(false);
            setHide(false);
          }}
        />
      ) : null}
    </View>
  );
}

// the word in its colours (a gradient running along it)
function GradWord({ word, size, wh }: { word: string; size: number; wh: number }) {
  const ts = { fontFamily: F.semibold, fontSize: size, lineHeight: Math.round(size * 1.14), letterSpacing: -0.02 * size, textAlign: 'center' as const };
  return (
    <MaskedView maskElement={<Text style={ts}>{word}</Text>}>
      <LinearGradient colors={[`hsl(${wh},78%,44%)`, `hsl(${(wh + 50) % 360},78%,40%)`]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }}>
        <Text style={[ts, { opacity: 0 }]}>{word}</Text>
      </LinearGradient>
    </MaskedView>
  );
}

// text whose words can each be tapped: the word's short meaning appears tucked under that line (tap it again, or another, to swap)
type Sub = { k: string; w: string; t: string | null } | null;
function TapText({ id, text, style, sub, setSub, t }: { id: string; text: string; style: any; sub: Sub; setSub: (s: Sub) => void; t: Theme }) {
  const parts: { w: boolean; t: string }[] = [];
  const re = new RegExp(DWORD.source, 'gu');
  let last = 0,
    m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ w: false, t: text.slice(last, m.index) });
    parts.push({ w: true, t: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ w: false, t: text.slice(last) });
  const tap = (w: string) => {
    if (sub && sub.k === id && sub.w === w) return setSub(null);
    setSub({ k: id, w, t: null });
    dictShort(cleanWord(w), w).then((x) => setSub({ k: id, w, t: x || 'No short meaning found.' }));
  };
  return (
    <View>
      <Text style={style}>
        {parts.map((p, i) =>
          p.w ? (
            <Text key={i} onPress={() => tap(p.t)} style={sub && sub.k === id && sub.w === p.t ? { color: t.pop, textDecorationLine: 'underline' } : undefined}>
              {p.t}
            </Text>
          ) : (
            p.t
          ),
        )}
      </Text>
      {sub && sub.k === id ? <Text style={[st.dict2, { color: t.soft, borderLeftColor: t.pop + 'b3' }]}>{sub.t || '…'}</Text> : null}
    </View>
  );
}

// what the word means: the AI model's senses (each with its example), or the dictionary's, then the word it's built on
function Meaning({ word, t }: { word: string; t: Theme }) {
  const [f, setF] = useState<Full | null>(null);
  const [root, setRoot] = useState<{ w: string; s: Sense } | null>(null);
  const [sub, setSubRaw] = useState<Sub>(null);
  const subRef = useRef<Sub>(null);
  // a short meaning that arrives after you've moved on to another word is dropped
  const setSub = (x: Sub) => {
    const c0 = subRef.current;
    if (x && x.t != null && !(c0 && c0.k === x.k && c0.w === x.w)) return;
    ease(240);
    subRef.current = x;
    setSubRaw(x);
  };
  useEffect(() => {
    let live = true;
    const k = word.toLowerCase().trim(),
      t0 = Date.now();
    dictFull(k, word).then((x) => {
      if (!live) return;
      // the card grows to fit as it arrives, carrying what's under it down with it (nothing to see if it was here already)
      if (Date.now() - t0 > 60) ease(320, false);
      setF(x);
      if (!x.ai && x.groups)
        dictRoot(k).then((r) => {
          if (!live || !r) return;
          ease(300, false);
          setRoot(r);
        });
    });
    return () => {
      live = false;
    };
  }, [word]);
  const tt = (id: string, text: string, style: any) => <TapText key={id} id={id} text={text} style={style} sub={sub} setSub={setSub} t={t} />;
  const lines = <Lines gone={!!f} widths={['14%', '96%', '88%', '52%']} ink={t.dark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.1)'} />;
  if (!f) return <View style={{ marginTop: 16, marginBottom: 6 }}>{lines}</View>;
  if (f.err) return <Text style={[st.na, { color: t.soft }]}>Couldn’t look that up just now.</Text>;
  const link = (label: string, url: string) =>
    url ? (
      <Text onPress={() => Linking.openURL(url).catch(() => {})} style={[st.src, { color: t.soft }]}>
        {label}
      </Text>
    ) : null;
  // (its lines arrive one after another, a few steps apart)
  let n = 0;
  const at = () => (n += 5) - 5;
  return (
    <View style={{ marginTop: 12 }}>
      <Arrive>
        {f.ph ? (
          <Rise i={at()}>
            <Text style={[st.ph, { color: t.soft }]}>{f.ph}</Text>
          </Rise>
        ) : null}
        {f.groups ? (
          f.groups.map((g, gi) => (
            <Rise key={gi} i={at()}>
              {g.p ? <Text style={[st.pos, { color: t.pop }]}>{g.p}</Text> : null}
              {g.l.map((d, di) => (
                <Rise key={di} i={at()} style={{ flexDirection: 'row', marginTop: 7 }}>
                  {g.l.length > 1 ? <Text style={[st.num, { color: t.soft }]}>{di + 1}.</Text> : null}
                  <View style={{ flex: 1 }}>
                    {tt(`d${gi}.${di}`, d.t, [st.def, { color: t.ink }])}
                    {d.ex ? tt(`e${gi}.${di}`, '“' + d.ex + '”', [st.ex, { color: t.soft }]) : null}
                  </View>
                </Rise>
              ))}
              {g.sy.length ? (
                <View style={{ flexDirection: 'row', marginTop: 8 }}>
                  <Text style={[st.sy, { color: t.soft }]}>Similar: </Text>
                  <View style={{ flex: 1 }}>{tt(`s${gi}`, g.sy.join(', '), [st.sy, { color: t.soft }])}</View>
                </View>
              ) : null}
            </Rise>
          ))
        ) : f.wiki ? (
          tt('w', f.wiki.d, [st.def, { color: t.ink }])
        ) : (
          <Text style={[st.def, { color: t.soft }]}>No definition found.</Text>
        )}
        {root ? (
          <Arrive>
            <Rise i={0} style={[st.root, { borderTopColor: t.line }]}>
              <Text style={[st.sy, { color: t.soft }]}>
                From <Text style={{ fontFamily: F.bold, color: t.ink }}>{root.w}</Text>
              </Text>
              {root.s.p ? <Text style={[st.pos, { color: t.pop, marginTop: 5 }]}>{root.s.p}</Text> : null}
              {tt('r', root.s.t, [st.def, { color: t.ink }])}
            </Rise>
          </Arrive>
        ) : null}
        <Rise i={at()}>{f.wiki ? link('More on Wikipedia ↗', f.wiki.u) : f.none ? link('Search Wiktionary ↗', f.src) : link('More on Wiktionary ↗', f.src)}</Rise>
      </Arrive>
      {lines}
    </View>
  );
}

// under the meaning: the reviews that use the word (any form of it), whenever they were written, newest first
function UsedIn({ w, t }: { w: string; t: Theme }) {
  const re = wdRe(w);
  const l = S.reviews
    .filter((r) => !r.via && r.text && re.test(String(r.text)))
    .sort((a, b) => {
      const x = String(a.at || a.date),
        y = String(b.at || b.date);
      return x < y ? 1 : x > y ? -1 : (+b.id || 0) - (+a.id || 0);
    });
  return (
    <>
      <H3 n={l.length}>Used in reviews</H3>
      {!l.length ? (
        <Text style={[st.empty, { color: t.soft }]}>Nobody’s used “{w}”, or any form of it, in a review yet. Be the first.</Text>
      ) : (
        <View style={{ gap: 8 }}>
          {l.slice(0, 60).map((r) => {
            const sn = rsn(String(r.text), re);
            return (
              <Pressable key={r.id} onPress={() => nav.song(revSong(r))} style={[st.ri, { borderColor: t.line, backgroundColor: t.surface }]}>
                <Thumb art={r.art} title={r.title} artist={r.artist} size={56} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[st.b, { color: t.ink }]} numberOfLines={1}>
                    {r.title}
                  </Text>
                  <Text style={[st.meta, { color: t.soft }]} numberOfLines={1}>
                    {r.artist} ·{' '}
                    <Text style={{ fontFamily: F.semibold, color: t.ink }} onPress={() => nav.user(r.user, S.user)}>
                      {r.user}
                    </Text>{' '}
                    · {rnum(r.rating).toFixed(1)}★
                  </Text>
                  <Text style={[st.rsn, { color: t.ink }]}>
                    {sn.pre}
                    {sn.hit ? <Text style={{ backgroundColor: t.pop + '4d' }}>{sn.hit}</Text> : null}
                    {sn.post}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </>
  );
}

function Yesterday({ w, t }: { w: string; t: Theme }) {
  const [m, setM] = useState('');
  useEffect(() => {
    let live = true;
    dictShort(w.toLowerCase(), w).then((x) => live && setM(x));
    return () => {
      live = false;
    };
  }, [w]);
  return (
    <Text style={[st.p, { color: t.ink }]}>
      <Text style={{ fontFamily: F.bold }}>{w}</Text>
      {m ? <Text style={{ color: t.soft }}>{'  ' + m}</Text> : null}
    </Text>
  );
}

// Fred picks the words for the days ahead (only he sees this)
function WdAdmin({ today }: { today: string }) {
  const { t } = useTheme();
  const [span, setSpan] = useState(7);
  const [pick, setPick] = useState<string | null>(null);
  const rows: ReactNode[] = [];
  for (let i = 0; i < span; i++) {
    const day = dayAdd(today, i),
      w = S.wotd.days[day],
      nm = dayName(day, today);
    rows.push(
      <View key={day} style={[st.pickRow, { borderTopColor: t.line, borderTopWidth: i ? StyleSheet.hairlineWidth : 0 }]}>
        <Text style={[st.pickD, { color: t.ink }]}>{nm}</Text>
        {w ? (
          <Text style={[st.b, { color: t.ink, flex: 1 }]} numberOfLines={1}>
            {w}
          </Text>
        ) : (
          <Text style={[st.meta, { color: t.soft, flex: 1 }]}>No word yet</Text>
        )}
        <Btn label={w ? 'Change' : 'Pick'} kind="ghost" small onPress={() => setPick(day)} />
        {w ? (
          <Pressable
            hitSlop={8}
            accessibilityLabel={`Remove the word for ${nm}`}
            onPress={() =>
              Alert.alert(`Remove the word for ${day === today ? 'today' : dayNum(day)}?`, undefined, [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Remove',
                  style: 'destructive',
                  onPress: () =>
                    api.clearWord(day).then((r) => {
                      if (r.error) toast(r.error);
                    }),
                },
              ])
            }>
            <Text style={{ fontSize: 20, color: t.soft }}>×</Text>
          </Pressable>
        ) : null}
      </View>,
    );
  }
  return (
    <>
      <H3>
        Pick the words <Text style={[st.meta, { color: t.soft }]}> Only you can see this</Text>
      </H3>
      <View style={[st.pick, { backgroundColor: t.surface + 'eb', borderColor: t.line }]}>{rows}</View>
      {span < 84 ? <More onPress={() => setSpan((x) => Math.min(x + 14, 84))} /> : null}
      {pick ? <WordPick day={pick} onClose={() => setPick(null)} /> : null}
    </>
  );
}

// picking a day's word: type it and see what it means before saving
function WordPick({ day, onClose }: { day: string; onClose: () => void }) {
  const { t } = useTheme();
  const today = ukDay();
  const when = day === today ? 'today' : day === dayAdd(today, 1) ? 'tomorrow' : dayNum(day);
  const [v, setV] = useState(S.wotd.days[day] || '');
  const [pv, setPv] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const tk = useRef(0);
  const clean = (x: string) => String(x || '').replace(/\s+/g, ' ').trim();
  useEffect(() => {
    const w = clean(v),
      my = ++tk.current;
    setErr('');
    if (!w) return setPv('');
    const tm = setTimeout(() => {
      setPv('Looking it up…');
      dictShort(w.toLowerCase(), w).then((x) => {
        if (my === tk.current) setPv(x ? 'Means: ' + x : 'No definition found, so it’ll show without one.');
      });
    }, 350);
    return () => clearTimeout(tm);
  }, [v]);
  const save = async () => {
    const w = clean(v);
    if (!w) return setErr('Type a word first.');
    if (!/^\p{L}[\p{L}\p{M}'’ -]*$/u.test(w)) return setErr('Just letters, spaces, hyphens and apostrophes.');
    setSaving(true);
    const r = await api.setWord(day, w).catch(() => ({ error: 'Couldn’t save. Check your connection and try again.' }));
    setSaving(false);
    if (r && r.error) return setErr(r.error);
    onClose();
  };
  return (
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[st.sheet, { backgroundColor: t.bg }]}>
        <Text style={[st.sheetH, { color: t.ink }]}>Word of the Day for {when}</Text>
        <Text style={[st.meta, { color: t.soft, marginBottom: 12 }]}>
          {day === today ? 'Everyone sees it on Word of the Day straight away.' : `It goes up for everyone on ${dayNum(day)}. Until then only you can see it.`}
        </Text>
        <TextInput
          value={v}
          onChangeText={setV}
          maxLength={40}
          placeholder="Type the word"
          placeholderTextColor={t.faint}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="done"
          onSubmitEditing={save}
          keyboardAppearance={t.dark ? 'dark' : 'light'}
          style={[st.in, { color: t.ink, borderColor: t.line }]}
        />
        {pv ? <Text style={[st.meta, { color: t.soft, marginTop: 10 }]}>{pv}</Text> : null}
        {err ? <Text style={[st.meta, { color: t.bad, marginTop: 6 }]}>{err}</Text> : null}
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
          <Btn label="Cancel" kind="ghost" onPress={onClose} />
          <Btn label="Save" busy={saving} onPress={save} />
        </View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  kick: { fontFamily: F.semibold, fontSize: 12, opacity: 0.8, marginBottom: 14 },
  dayh: { fontFamily: F.semibold, fontSize: 40, letterSpacing: -0.8, alignSelf: 'flex-start', marginBottom: 20, fontVariant: ['tabular-nums'] },
  moon: { marginTop: 4, shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 26, shadowOffset: { width: 0, height: 12 } },
  moonT: { fontFamily: F.medium, fontSize: 13, marginTop: 4 },
  h2: { fontFamily: F.bold, fontSize: 24, marginBottom: 14 },
  h3: { fontFamily: F.medium, fontSize: 18, marginTop: 34, marginBottom: 14 },
  meta: { fontFamily: F.regular, fontSize: 13, lineHeight: 18 },
  empty: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, textAlign: 'center', paddingVertical: 30, paddingHorizontal: 20 },
  heroSh: { borderRadius: 6, shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 30, shadowOffset: { width: 0, height: 24 } },
  earAt: { position: 'absolute', top: 0, left: '50%' },
  sdt: { fontFamily: F.semibold, fontSize: 28, lineHeight: 32, letterSpacing: -0.5, marginTop: 22, textAlign: 'center' },
  sdby: { fontFamily: F.regular, fontSize: 16, opacity: 0.75, marginTop: 6, marginBottom: 18, textAlign: 'center' },
  btns: { flexDirection: 'row', gap: 8, justifyContent: 'center', flexWrap: 'wrap' },
  sdrel: { fontFamily: F.medium, fontSize: 14, lineHeight: 20, minHeight: 20, marginTop: 14, textAlign: 'center', maxWidth: 330 },
  sdst: { fontFamily: F.regular, fontSize: 13, lineHeight: 19, opacity: 0.72, marginTop: 8, textAlign: 'center', maxWidth: 330 },
  sdr: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, paddingLeft: 10, paddingRight: 6, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  sdrr: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  act: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 5 },
  cmBox: { marginTop: 4, marginBottom: 2, borderRadius: 10, backgroundColor: '#1b1a20', paddingHorizontal: 12, paddingVertical: 8 },
  box: { flexDirection: 'row', gap: 12, alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 14 },
  b: { fontFamily: F.semibold, fontSize: 14.5 },
  p: { fontFamily: F.regular, fontSize: 14, lineHeight: 20 },
  pick: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10 },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 14 },
  pickD: { width: 86, fontFamily: F.medium, fontSize: 13.5 },
  sheet: { flex: 1, padding: 20, paddingTop: 24 },
  sheetH: { fontFamily: F.bold, fontSize: 20, marginBottom: 2 },
  in: { height: 44, borderRadius: 22, borderWidth: 1, paddingHorizontal: 16, fontFamily: F.regular, fontSize: 16 },
  res: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  wdhero: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, paddingTop: 30, paddingHorizontal: 20, paddingBottom: 24, overflow: 'hidden' },
  na: { fontFamily: F.regular, fontSize: 15, marginTop: 14, textAlign: 'center' },
  ph: { fontFamily: F.regular, fontSize: 15, textAlign: 'center', marginBottom: 4 },
  pos: { fontFamily: F.semibold, fontSize: 11.5, fontStyle: 'italic', marginTop: 14 },
  num: { fontFamily: F.semibold, fontSize: 13, width: 20, marginTop: 2 },
  def: { fontFamily: F.regular, fontSize: 16, lineHeight: 23 },
  ex: { fontFamily: F.regular, fontSize: 15, lineHeight: 21, fontStyle: 'italic', marginTop: 3 },
  sy: { fontFamily: F.regular, fontSize: 14, lineHeight: 20 },
  dict2: { fontFamily: F.regular, fontSize: 13.5, lineHeight: 19, marginTop: 4, marginBottom: 2, paddingLeft: 8, borderLeftWidth: 2 },
  root: { marginTop: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  src: { fontFamily: F.regular, fontSize: 12.5, marginTop: 14, textDecorationLine: 'underline' },
  ri: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 10, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  rsn: { fontFamily: F.regular, fontSize: 13.5, lineHeight: 19, marginTop: 3 },
});
