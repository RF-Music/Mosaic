import MaskedViewBase from '@react-native-masked-view/masked-view';
import { setAudioModeAsync, useAudioPlayer, type AudioStatus } from 'expo-audio';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { memo, useCallback, useEffect, useState, type ComponentType, type ReactElement, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  FlatList,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ListViewToken,
  type ViewProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { BAR_H } from '@/components/bottom-bar';
import { C, F } from '@/constants/theme';
import { artAt } from '@/lib/feed';
import {
  APPS,
  appUrl,
  countText,
  glowOf,
  loadListen,
  markSeen,
  prefetchPreviews,
  previewFor,
  windowFor,
  type App,
  type Slide,
} from '@/lib/listen';

// Listen, as in the home-screen app: swipe up through tiles. Each cover fills the screen and glows while its preview plays
// (the 15 seconds its reviewer picked, or the whole 30); a tap pauses it. Who logged it and their stars sit at the top, the
// song's name above the cover and the review under it; the ear just off the cover's top-right corner drops your apps in a line
// under it; like, comment and share run down the cover's right, listen later and tile down its left; 15s / 30s is top right.

// the masked view's types predate React 19's; it renders the same
const MaskedView = MaskedViewBase as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>;

const BG = '#050507';
const BEAD = 33; // Listen's round glass buttons
const GAP = 5;
const STAR = 21;
const VIEW = { itemVisiblePercentThreshold: 60 };

let LONG = false; // 15 seconds or the whole 30, kept while the app is open

type Note = { track: string; none: boolean };
type Live = { id: string; has: boolean; st: number; end: number; seek: number | null; jump: number };

export function ListenPage({ active }: { active: boolean }) {
  const insets = useSafeAreaInsets();
  const { width: W, height: screenH } = useWindowDimensions();
  const focused = active;
  const [H, setH] = useState(0);
  const [items, setItems] = useState<Slide[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cur, setCur] = useState(0);
  const [long, setLong] = useState(LONG);
  const [held, setHeld] = useState(false); // paused with a tap
  const [awake, setAwake] = useState(AppState.currentState === 'active');
  const [notes, setNotes] = useState<Record<string, Note>>({});
  const [ear, setEar] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);

  const player = useAudioPlayer(null, { updateInterval: 250 });
  const [progress] = useState(() => new Animated.Value(0));
  const [hint] = useState(() => new Animated.Value(1));
  const [live] = useState<{ now: Live; want: boolean; pick?: ReturnType<typeof setTimeout> }>(() => ({
    now: { id: '', has: false, st: 0, end: 0, seek: null, jump: 0 },
    want: false,
  }));

  // the cover's size, as on the site: up to 400px, never crowding the buttons either side, and no taller than about a quarter
  // of the screen twice over
  const cw = Math.round(2 * Math.min(200, W / 2 - 66, screenH * 0.23));

  // previews play even with the ringer switch on silent, and take over from music playing in other apps
  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'doNotMix' }).catch(() => {});
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setAwake(st === 'active'));
    return () => sub.remove();
  }, []);

  const load = useCallback(async () => {
    try {
      setError(null);
      const list = await loadListen();
      prefetchPreviews(list);
      setItems(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // the playing slide's 15 seconds loop round; the whole 30 starts again when it ends. The bar under the cover follows along
  useEffect(() => {
    const sub = player.addListener('playbackStatusUpdate', (st: AudioStatus) => {
      const L = live.now;
      if (!L.has) return;
      if (L.seek != null) {
        if (!st.isLoaded) return;
        const to = L.seek;
        L.seek = null;
        player
          .seekTo(to)
          .then(() => {
            if (live.want && live.now === L) player.play();
          })
          .catch(() => {});
        return;
      }
      if (st.didJustFinish) {
        player
          .seekTo(L.st)
          .then(() => {
            if (live.want && live.now === L) player.play();
          })
          .catch(() => {});
      } else if (L.end && st.currentTime >= L.end - 0.05 && Date.now() - L.jump > 400) {
        L.jump = Date.now();
        player.seekTo(L.st).catch(() => {});
      }
      const t = st.currentTime;
      const p = L.end ? (t - L.st) / (L.end - L.st) : st.duration > 0 ? t / st.duration : 0;
      Animated.timing(progress, {
        toValue: Math.max(0, Math.min(1, p)),
        duration: 250,
        easing: Easing.linear,
        useNativeDriver: true,
      }).start();
    });
    return () => sub.remove();
  }, [player, progress, live]);

  // settling on a slide: stop the last one, look up this one's preview, and play it (from the reviewer's chosen part)
  useEffect(() => {
    const s = items?.[cur];
    if (!s) return;
    let gone = false;
    const L: Live = { id: s.id, has: false, st: 0, end: 0, seek: null, jump: 0 };
    live.now = L;
    player.pause();
    progress.setValue(0);
    setHeld(false);
    setEar(null);
    const seen = setTimeout(() => markSeen(s), 1200);
    previewFor(s).then((p) => {
      if (gone) return;
      setNotes((m) => ({ ...m, [s.id]: { track: s.type === 'Album' ? p.track : '', none: !p.url } }));
      if (!p.url) return;
      const w = windowFor(s, LONG);
      L.st = w.st;
      L.end = w.end;
      L.seek = w.st > 0 ? w.st : null;
      L.has = true;
      player.replace({ uri: p.url });
      if (L.seek == null && live.want) player.play();
    });
    const next = items[cur + 1];
    if (next) previewFor(next);
    return () => {
      gone = true;
      clearTimeout(seen);
    };
  }, [items, cur, player, progress, live]);

  // only plays while Listen is on screen, the app is open and it hasn't been paused with a tap
  useEffect(() => {
    live.want = focused && awake && !held;
    const L = live.now;
    if (!L.has) return;
    if (!live.want) player.pause();
    else if (L.seek == null) player.play();
  }, [focused, awake, held, player, live]);

  useEffect(() => {
    if (moved) Animated.timing(hint, { toValue: 0, duration: 500, useNativeDriver: true }).start();
  }, [moved, hint]);

  const onViewable = useCallback(
    ({ viewableItems }: { viewableItems: ListViewToken[] }) => {
      const v = viewableItems.find((x) => x.isViewable && x.index != null);
      if (v?.index == null) return;
      const i = v.index;
      clearTimeout(live.pick);
      live.pick = setTimeout(() => {
        setCur(i);
        if (i > 0) setMoved(true);
      }, 120);
    },
    [live],
  );

  // a tap on the slide pauses or plays it (and folds the ear's apps away if they're out)
  const onTap = useCallback(
    (i: number) => {
      if (i !== cur) return;
      if (ear) {
        setEar(null);
        return;
      }
      if (live.now.has) setHeld((h) => !h);
    },
    [cur, ear, live],
  );

  const onEar = useCallback((id: string) => setEar((e) => (e === id ? null : id)), []);

  const flipLength = useCallback(() => {
    LONG = !LONG;
    setLong(LONG);
    const s = items?.[cur];
    const L = live.now;
    if (!s || L.id !== s.id || !L.has) return;
    const w = windowFor(s, LONG);
    L.st = w.st;
    L.end = w.end;
    if (L.seek != null) {
      L.seek = w.st;
      return;
    }
    const t = player.currentTime;
    if (w.end && (t < w.st || t >= w.end)) player.seekTo(w.st).catch(() => {});
  }, [items, cur, player, live]);

  const top = insets.top + 60;
  const bottom = Math.max(8, insets.bottom - 10) + BAR_H + 8;

  return (
    <View style={s.page} onLayout={(e) => setH(Math.round(e.nativeEvent.layout.height))}>
      {error ? (
        <View style={s.middle}>
          <Text style={s.noteText}>Couldn't load Listen. {error}</Text>
          <Pressable onPress={load} style={s.retry} accessibilityRole="button">
            <Text style={s.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : items === null || !H ? (
        <View style={s.middle}>
          <ActivityIndicator color={C.ink} />
        </View>
      ) : !items.length ? (
        <View style={s.middle}>
          <Text style={s.noteText}>Nothing to listen to yet.</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(r) => r.id}
          renderItem={({ item, index }) => (
            <SlideView
              s={item}
              i={index}
              W={W}
              H={H}
              cw={cw}
              top={top}
              bottom={bottom}
              active={index === cur}
              held={index === cur && held}
              progress={index === cur ? progress : null}
              note={notes[item.id]}
              earOpen={ear === item.id}
              onTap={onTap}
              onEar={onEar}
            />
          )}
          extraData={`${cur}|${held}|${ear}|${Object.keys(notes).length}|${cw}`}
          getItemLayout={(_, index) => ({ length: H, offset: H * index, index })}
          pagingEnabled
          decelerationRate="fast"
          showsVerticalScrollIndicator={false}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={VIEW}
          initialNumToRender={2}
          maxToRenderPerBatch={2}
          windowSize={3}
          removeClippedSubviews
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
        />
      )}

      {items?.length ? (
        <>
          <View style={[s.lenWrap, { top: insets.top + 18 }]}>
            <Pressable
              onPress={flipLength}
              accessibilityRole="button"
              accessibilityLabel="Preview length"
              accessibilityState={{ selected: long }}
              hitSlop={6}>
              <Glass style={[s.len, long && s.lenOn]} tint={long ? 'rgba(255,99,173,0.38)' : undefined}>
                <Text style={s.lenText}>{long ? '30s' : '15s'}</Text>
              </Glass>
            </Pressable>
          </View>
          <Animated.Text style={[s.hint, { bottom: bottom + 4, opacity: hint }]} pointerEvents="none">
            Swipe up for the next one
          </Animated.Text>
        </>
      ) : null}
    </View>
  );
}

type SlideProps = {
  s: Slide;
  i: number;
  W: number;
  H: number;
  cw: number;
  top: number;
  bottom: number;
  active: boolean;
  held: boolean;
  progress: Animated.Value | null;
  note?: Note;
  earOpen: boolean;
  onTap: (i: number) => void;
  onEar: (id: string) => void;
};

const SlideView = memo(function SlideView({
  s: r,
  i,
  W,
  H,
  cw,
  top,
  bottom,
  active,
  held,
  progress,
  note,
  earOpen,
  onTap,
  onEar,
}: SlideProps) {
  const gl = glowOf(r.rating);
  const gh = 3 * BEAD + 2 * GAP; // like, comment, share
  const glh = 2 * BEAD + GAP; // listen later, tile
  return (
    <Pressable
      onPress={() => onTap(i)}
      style={{ width: W, height: H, overflow: 'hidden', backgroundColor: BG }}
      accessibilityLabel={`${r.title} by ${r.artist}`}
      accessibilityHint={held ? 'Plays the preview' : 'Pauses the preview'}>
      {/* the artwork's blur fills the screen behind, a little brighter the higher the stars */}
      <Image
        source={{ uri: artAt(r.art, 100) }}
        style={[StyleSheet.absoluteFill, { opacity: 0.62 + 0.2 * gl, transform: [{ scale: 1.12 }] }]}
        contentFit="cover"
        blurRadius={40}
      />
      <Shade W={W} H={H} />

      <View style={[s.inner, { paddingTop: top, paddingBottom: bottom }]}>
        <View style={s.by}>
          <Avatar author={r.author} />
          <Text style={s.byName} numberOfLines={1}>
            {r.author ? r.author.name : 'Anonymous'}
          </Text>
        </View>

        <View style={s.rate} accessibilityLabel={`Rated ${r.rating.toFixed(1)} out of 5`}>
          <View style={s.rateSide} />
          <ArcStars value={r.rating} />
          <View style={s.rateSide}>
            <Text style={s.rateNum}>{r.rating.toFixed(1)}</Text>
          </View>
        </View>

        <Text style={s.title} numberOfLines={2}>
          {r.title}
        </Text>
        <Text style={s.artist} numberOfLines={1}>
          {r.artist}
          {r.type === 'Album' ? ' · Album' : ''}
        </Text>

        <View style={[s.coverRow, { height: cw }]}>
          <View style={s.gutter}>
            <View style={[s.colLeft, { top: cw - glh }]}>
              <Act icon="bookmark" label="Listen later" />
              <Act icon="square.grid.2x2" label="Tile" />
            </View>
          </View>

          <View style={{ width: cw, height: cw }}>
            <Glow art={r.art} cw={cw} gl={gl} breathe={active && !held} />
            <Image
              source={{ uri: artAt(r.art, 600) }}
              style={[s.cover, { width: cw, height: cw }]}
              contentFit="cover"
              transition={160}
            />
            {held ? (
              <View style={s.paused} pointerEvents="none">
                <View style={s.playDot}>
                  <SymbolView name="play.fill" size={26} tintColor="#fff" />
                </View>
              </View>
            ) : null}
          </View>

          <View style={s.gutter}>
            <View
              style={[s.colRight, { top: cw - gh, opacity: earOpen ? 0 : 1 }]}
              pointerEvents={earOpen ? 'none' : 'auto'}>
              <Act icon="heart" label="Like" count={r.likes} />
              <Act icon="bubble.right" label="Comments" count={r.comments} />
              <Act icon="paperplane" label="Share" count={r.shares} />
            </View>
            <Ear r={r} open={earOpen} onPress={() => onEar(r.id)} />
          </View>
        </View>

        <View style={[s.bar, { width: cw }]}>
          {progress ? (
            <Animated.View
              style={[
                s.barFill,
                { transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-cw, 0] }) }] },
              ]}
            />
          ) : null}
        </View>

        {r.body ? (
          <Text style={[s.quote, { width: Math.min(440, W - 40) }]} numberOfLines={3}>
            “{r.body}”
          </Text>
        ) : null}
        {note?.track ? <Text style={s.small}>Playing “{note.track}”</Text> : null}
        {note?.none ? <Text style={s.small}>No preview for this one</Text> : null}
      </View>
    </Pressable>
  );
});

// darker towards the edges and the bottom, so the words and the cover stand out from the blur
function Shade({ W, H }: { W: number; H: number }) {
  return (
    <>
      <Svg width={W} height={H} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <RadialGradient id="shade" cx="0.5" cy="0.42" r="0.78" fx="0.5" fy="0.42">
            <Stop offset="0" stopColor={BG} stopOpacity={0.1} />
            <Stop offset="1" stopColor={BG} stopOpacity={0.72} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width={W} height={H} fill="url(#shade)" />
      </Svg>
      <LinearGradient
        colors={['rgba(5,5,7,0.15)', 'rgba(5,5,7,0.5)']}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
    </>
  );
}

// the cover's glow: its own artwork, blurred and spread past every edge, fading out softly; wider and brighter the higher the
// stars, and breathing gently while it plays
function Glow({ art, cw, gl, breathe }: { art: string; cw: number; gl: number; breathe: boolean }) {
  const [scale] = useState(() => new Animated.Value(1));
  const pad = Math.round(cw * (0.26 + 0.12 * gl));
  const size = cw + 2 * pad;

  useEffect(() => {
    if (!breathe) {
      scale.stopAnimation();
      Animated.timing(scale, { toValue: 1, duration: 300, useNativeDriver: true }).start();
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scale, { toValue: 1.04, duration: 2500, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(scale, { toValue: 1, duration: 2500, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [breathe, scale]);

  return (
    <Animated.View
      pointerEvents="none"
      style={{ position: 'absolute', left: -pad, top: -pad, width: size, height: size, transform: [{ scale }] }}>
      <MaskedView
        style={StyleSheet.absoluteFill}
        maskElement={
          <Svg width={size} height={size}>
            <Defs>
              <RadialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
                <Stop offset="0.45" stopColor="#000" stopOpacity={1} />
                <Stop offset="1" stopColor="#000" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width={size} height={size} fill="url(#glow)" />
          </Svg>
        }>
        <Image
          source={{ uri: artAt(art, 100) }}
          style={[StyleSheet.absoluteFill, { opacity: 0.95 }]}
          contentFit="cover"
          blurRadius={28 * (1 + 0.35 * gl)}
        />
      </MaskedView>
    </Animated.View>
  );
}

// five stars rising gently towards the middle one, filled to the exact rating; the number hangs off to their right
function ArcStars({ value }: { value: number }) {
  return (
    <View style={s.stars}>
      {[0, 1, 2, 1, 0].map((k, i) => {
        const f = Math.max(0, Math.min(1, value - i));
        return (
          <View key={i} style={[s.star, { transform: [{ translateY: -3.2 * k }] }]}>
            <SymbolView name="star.fill" size={STAR} tintColor="rgba(255,255,255,0.2)" />
            {f > 0 ? (
              <View style={[s.starFill, { width: STAR * f }]}>
                <SymbolView name="star.fill" size={STAR} tintColor="#fff" />
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function Avatar({ author }: { author: Slide['author'] }) {
  if (author?.pic) return <Image source={{ uri: author.pic }} style={s.avatar} />;
  return (
    <View style={[s.avatar, s.noAvatar]}>
      <SymbolView name="person.fill" size={12} tintColor="rgba(255,255,255,0.75)" />
    </View>
  );
}

// a round button of glass (real iOS glass on iOS 26 and later): see-through, with a thin icon
function Glass({ children, style, tint }: { children: ReactNode; style?: any; tint?: string }) {
  const glass = isLiquidGlassAvailable();
  if (glass) {
    return (
      <GlassView glassEffectStyle="clear" isInteractive tintColor={tint} style={style}>
        {children}
      </GlassView>
    );
  }
  return <View style={[s.flat, style, tint ? { backgroundColor: tint } : null]}>{children}</View>;
}

function Bead({ label, children, onPress, on = false }: { label: string; children: ReactNode; onPress?: () => void; on?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={3}>
      <Glass style={s.bead} tint={on ? 'rgba(255,255,255,0.18)' : undefined}>
        {children}
      </Glass>
    </Pressable>
  );
}

// like, comment, share, listen later and tile, with their counts on a little white pill at the corner
function Act({ icon, label, count }: { icon: SymbolViewProps['name']; label: string; count?: number }) {
  const n = count ? countText(count) : '';
  return (
    <View>
      <Bead label={n ? `${label}: ${n}` : label}>
        <SymbolView name={icon} size={17} weight="regular" tintColor="#fff" />
      </Bead>
      {n ? (
        <View style={s.badge} pointerEvents="none">
          <Text style={s.badgeText}>{n}</Text>
        </View>
      ) : null}
    </View>
  );
}

// the ear: a tap drops your apps in a line straight down under it; a tap on one opens the song there
function Ear({ r, open, onPress }: { r: Slide; open: boolean; onPress: () => void }) {
  return (
    <View style={s.ear}>
      <Bead label={open ? 'Hide your apps' : 'Listen on your apps'} onPress={onPress} on={open}>
        <View style={s.earIn}>
          <SymbolView name="ear" size={17} weight="regular" tintColor="#fff" />
          <SymbolView
            name="chevron.down"
            size={7}
            weight="bold"
            tintColor="#fff"
            style={open ? { transform: [{ rotate: '180deg' }] } : undefined}
          />
        </View>
      </Bead>
      {open ? APPS.map((a, i) => <AppBead key={a.id} app={a} i={i} r={r} />) : null}
    </View>
  );
}

function AppBead({ app, i, r }: { app: App; i: number; r: Slide }) {
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(t, {
      toValue: 1,
      duration: 450,
      delay: i * 45,
      easing: Easing.bezier(0.2, 0.7, 0.2, 1),
      useNativeDriver: true,
    }).start();
  }, [t, i]);
  const y = 41 + i * 40;
  return (
    <Animated.View
      style={[
        s.app,
        {
          opacity: t,
          transform: [
            { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, y] }) },
            { scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) },
          ],
        },
      ]}>
      <Pressable
        onPress={() => Linking.openURL(appUrl(app.id, r)).catch(() => {})}
        accessibilityRole="link"
        accessibilityLabel={`Listen on ${app.name}`}
        style={s.appHit}>
        <Svg width={15} height={15} viewBox="0 0 24 24">
          <Path d={app.d} fill={app.color} />
        </Svg>
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: BG },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 30, gap: 14 },
  noteText: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: C.soft, textAlign: 'center' },
  retry: {
    paddingHorizontal: 16,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.line,
    justifyContent: 'center',
  },
  retryText: { fontFamily: F.semibold, fontSize: 13, color: C.ink },

  inner: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  by: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '80%' },
  byName: { fontFamily: F.bold, fontSize: 14, color: '#fff' },
  avatar: { width: 22, height: 22, borderRadius: 11 },
  noAvatar: { backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' },

  rate: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', marginTop: 10 },
  rateSide: { flex: 1, alignItems: 'flex-start' },
  rateNum: { fontFamily: F.bold, fontSize: 21, color: '#fff', marginLeft: 18 },
  stars: { flexDirection: 'row', gap: 15, paddingTop: 7, alignItems: 'flex-end' },
  star: { width: STAR, height: STAR },
  starFill: { position: 'absolute', left: 0, top: 0, height: STAR, overflow: 'hidden' },

  title: {
    fontFamily: F.semibold,
    fontSize: 22,
    lineHeight: 27,
    color: '#fff',
    textAlign: 'center',
    marginTop: 12,
    paddingHorizontal: 24,
  },
  artist: {
    fontFamily: F.regular,
    fontSize: 15,
    lineHeight: 20,
    color: 'rgba(255,255,255,0.75)',
    textAlign: 'center',
    marginTop: 3,
    marginBottom: 18,
    paddingHorizontal: 24,
  },

  coverRow: { flexDirection: 'row', alignSelf: 'stretch' },
  gutter: { flex: 1 },
  cover: { borderRadius: 10, boxShadow: '0px 30px 60px -22px rgba(0,0,0,0.75)' },
  paused: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  playDot: { padding: 20, borderRadius: 40, backgroundColor: 'rgba(0,0,0,0.5)' },

  colRight: { position: 'absolute', left: 10, gap: GAP },
  colLeft: { position: 'absolute', right: 10, gap: GAP },
  ear: { position: 'absolute', left: 10, top: 0, width: BEAD, alignItems: 'center' },
  earIn: { flexDirection: 'row', alignItems: 'center', gap: 1 },

  bead: { width: BEAD, height: BEAD, borderRadius: BEAD / 2, alignItems: 'center', justifyContent: 'center' },
  flat: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    boxShadow:
      'inset 0px 1px 0px rgba(255,255,255,0.45), inset 0px -1px 0px rgba(255,255,255,0.08), inset 0px 0px 0px 0.6px rgba(255,255,255,0.22), 0px 8px 18px -10px rgba(0,0,0,0.6)',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -6,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0px 2px 5px rgba(0,0,0,0.35)',
  },
  badgeText: { fontFamily: F.semibold, fontSize: 9.5, color: '#111' },

  app: {
    position: 'absolute',
    top: 0,
    left: (BEAD - 32) / 2,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#25242a',
    borderWidth: 1,
    borderColor: '#37353d',
    boxShadow: '0px 4px 10px rgba(0,0,0,0.25)',
  },
  appHit: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  bar: { height: 3, marginTop: 14, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)', overflow: 'hidden' },
  barFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#fff', borderRadius: 2 },

  quote: {
    fontFamily: F.regular,
    fontSize: 16,
    lineHeight: 22,
    color: 'rgba(255,255,255,0.92)',
    textAlign: 'center',
    marginTop: 16,
  },
  small: { fontFamily: F.regular, fontSize: 12.5, color: 'rgba(255,255,255,0.6)', marginTop: 6, textAlign: 'center' },

  lenWrap: { position: 'absolute', right: 16 },
  len: { height: 34, paddingHorizontal: 14, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  lenOn: {},
  lenText: { fontFamily: F.semibold, fontSize: 13, color: '#fff', fontVariant: ['tabular-nums'] },
  hint: {
    position: 'absolute',
    left: 0,
    right: 0,
    textAlign: 'center',
    fontFamily: F.regular,
    fontSize: 12,
    color: 'rgba(255,255,255,0.65)',
  },
});
