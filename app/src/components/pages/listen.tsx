import { setAudioModeAsync, useAudioPlayer, type AudioStatus } from 'expo-audio';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { memo, useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  FlatList,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type ListViewToken,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ArtBlur } from '@/components/art-blur';
import { AnonAvatar, Avatar, PlatLogo, StarBar } from '@/components/bits';
import { BAR_H } from '@/components/bottom-bar';
import { EarIcon } from '@/components/ear-icon';
import { Flip } from '@/components/flip';
import { GLASS_GIVE } from '@/components/glass';
import { LoggedMark } from '@/components/logged-mark';
import { MapLink } from '@/components/map-link';
import { Pop, Press, usePresence } from '@/components/press';
import { RatingCurve } from '@/components/rating-curve';
import { Comments } from '@/components/review-card';
import { ShareTray } from '@/components/share-tray';
import { Sheet } from '@/components/sheet';
import { WordText, wordJustShut } from '@/components/word-box';
import * as api from '@/lib/api';
import { fmtDay, fmtLen, fmtRel, fmtTotal, useInfo } from '@/lib/info';
import { glowOf, listenItems, logDwell, markSeen } from '@/lib/listen';
import { knock, Motion, tick } from '@/lib/motion';
import { BIG3, PLATIDX, platUrl } from '@/lib/plat';
import { prefetchPrev, prevFor, pvLong, pvStop, setPvLong } from '@/lib/preview';
import { ANON, S, acct, cardSig, cmN, inLater, likeN, liked, logged, mosHasRev, myReview, revSong, shN, songReviews, tileN, useSel, type Review } from '@/lib/store';
import { F, LISTEN_THEME } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { UI, lockPager, nav, useStill } from '@/lib/ui';
import { artAt, numS, rnum } from '@/lib/util';

// Listen, as in the home-screen app: swipe up through tiles. Behind each cover is the same artwork, blurred and as wide as the
// screen, its top and bottom edges carried on up and down, a touch brighter the higher the stars. Each plays its preview (the
// 15 seconds its reviewer picked, or the whole 30); a tap pauses it and a double tap likes. Who logged it, their stars (in a flat
// line) and the review under them sit above the cover, and the song's name at the bottom. Just off the cover's top corners: the i on the
// left, the only way to turn the cover over (a tap on it pauses), showing the rating graph and the details (you can still swipe on
// to the next song, or across to another page, with it turned over, except while a finger slides along the graph, which holds
// everything still), and the ear on the right, its arrow under it, which drops
// your apps straight down, each in a bubble of its own, never over like, comment and share. Those run up from the cover's
// bottom-right corner, listen later and tile up from its bottom-left; 15s / 30s is top right. The tiles come from Home (with its
// filters), or your mosaic (with Your mosaic × top left to go back to Home's). Swipe off to another page and back and it's the
// same song, carrying on where it was.

const BG = '#050507';
const BEAD = 33;
const GAP = 5;
const STARS_W = 158;
// the ear's apps: the gap between them and the ear (and between them and like, comment and share)
const EAR_GAP = 6;
const VIEW = { itemVisiblePercentThreshold: 60 };
const CLIP = 15;

// Home's filters, which shape Listen's list
const homeKey = () => [S.scope, S.type, S.q].join('|');

type Note = { track: string; none: boolean; bad?: boolean };
type Live = { id: number; has: boolean; st: number; end: number; seek: number | null; jump: number };
// what's showing now, for the handlers to look at (so they stay the same ones, and a slide only redraws when something on it changes)
type At = { cur: number; ear: number | null; held: boolean; items: Review[] | null };

function windowFor(r: Review, long: boolean) {
  const c = r.type === 'Song' && r.clip != null ? r.clip : 0;
  return long ? { st: 0, end: 0 } : { st: c, end: c + CLIP };
}

export const ListenPage = memo(function ListenPage({ active }: { active: boolean }) {
  const insets = useSafeAreaInsets();
  const { width: W, height: screenH } = useWindowDimensions();
  // a finger sliding along a turned-over cover's graph holds the list still (no moving on to the next song)
  const still = useStill();
  const [H, setH] = useState(0);
  const [items, setItems] = useState<Review[] | null>(null);
  const [cur, setCur] = useState(0);
  const [long, setLong] = useState(pvLong());
  const [held, setHeld] = useState(false);
  const [awake, setAwake] = useState(AppState.currentState === 'active');
  const [notes, setNotes] = useState<Record<string, Note>>({});
  const [ear, setEar] = useState<number | null>(null);
  const [info, setInfo] = useState<number | null>(null);
  const [sheet, setSheet] = useState<null | { kind: 'cm' | 'share'; r: Review }>(null);
  const [moved, setMoved] = useState(false);
  const list = useRef<FlatList>(null);

  const player = useAudioPlayer(null, { updateInterval: 250 });
  const [progress] = useState(() => new Animated.Value(0));
  const [hint] = useState(() => new Animated.Value(1));
  const [live] = useState<{
    now: Live;
    want: boolean;
    at: At;
    tap: { t: number; was: boolean | null };
    pick?: ReturnType<typeof setTimeout>;
    dw: { r?: Review; t: number; hid: number; hs: number };
  }>(() => ({
    now: { id: -1, has: false, st: 0, end: 0, seek: null, jump: 0 },
    want: false,
    at: { cur: 0, ear: null, held: false, items: null },
    tap: { t: 0, was: null },
    dw: { t: 0, hid: 0, hs: 0 },
  }));
  useEffect(() => {
    live.at = { cur, ear, held, items };
  }, [live, cur, ear, held, items]);

  // the cover's size: up to 400 across, never crowding the buttons either side
  const cw = Math.round(2 * Math.min(200, W / 2 - 66, screenH * 0.23));

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'doNotMix' }).catch(() => {});
    const sub = AppState.addEventListener('change', (st) => {
      setAwake(st === 'active');
      // time with the app in the background doesn't count towards how long you stayed
      const d = live.dw;
      if (st !== 'active') d.hs = Date.now();
      else if (d.hs) {
        d.hid += Date.now() - d.hs;
        d.hs = 0;
      }
    });
    return () => sub.remove();
  }, [live]);

  const dwEnd = useCallback(() => {
    const d = live.dw;
    if (!d.r) return;
    const now = Date.now();
    logDwell(d.r, now - d.t - d.hid - (d.hs ? now - d.hs : 0));
    d.r = undefined;
  }, [live]);

  // fill Listen afresh (a new order each time), from Home's list or your mosaic's tiles
  const src = useRef<{ from: 'home' | 'mosaic'; key: string } | null>(null);
  const [fromMos, setFromMos] = useState(false);
  const fill = useCallback((from: 'home' | 'mosaic') => {
    const l = listenItems(from);
    src.current = { from, key: homeKey() };
    setFromMos(from === 'mosaic');
    prefetchPrev(l.map((r) => ({ ...revSong(r), tracks: r.tracks })));
    setItems(l);
    setCur(0);
    setEar(null);
    setInfo(null);
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }, []);

  // opening Listen. Back from another page it's the same song, carrying on where it was, with nothing filled or loaded again. It's
  // only filled afresh the first time, for your mosaic, after Home's filters change, or once you've got to the end
  useEffect(() => {
    if (!active) {
      dwEnd();
      // the cover turns back and the ear's apps tuck away, so the swipe between pages isn't held off while you're elsewhere
      setEar(null);
      setInfo(null);
      return;
    }
    pvStop();
    const want = UI.listenSrc;
    UI.listenSrc = 'home';
    const was = src.current;
    const keep = want !== 'mosaic' && !!items?.length && !!was && (was.from === 'mosaic' || was.key === homeKey()) && cur < items.length - 1;
    if (!keep) fill(want);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // the playing slide's 15 seconds loop round; the whole 30 starts again when it ends; the bar under the cover follows along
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
      Animated.timing(progress, { toValue: Math.max(0, Math.min(1, p)), duration: 250, easing: Easing.linear, useNativeDriver: true }).start();
    });
    return () => sub.remove();
  }, [player, progress, live]);

  // settling on a slide: stop the last one, look up this one's preview, and play it (from the reviewer's chosen part)
  useEffect(() => {
    const r = items?.[cur];
    if (!r || !active) return;
    // back on the slide that was already playing (after a look at another page): it just carries on
    if (live.now.id === r.id && live.now.has) return;
    let gone = false;
    const L: Live = { id: r.id, has: false, st: 0, end: 0, seek: null, jump: 0 };
    live.now = L;
    player.pause();
    progress.setValue(0);
    setHeld(false);
    setEar(null);
    setInfo(null);
    dwEnd();
    live.dw = { r, t: Date.now(), hid: 0, hs: 0 };
    const seen = setTimeout(() => markSeen(r), 1200);
    // a lookup that doesn't get through is tried once more while you're still here
    let again: ReturnType<typeof setTimeout> | undefined;
    const load = (last: boolean) =>
      prevFor({ ...revSong(r), tracks: r.tracks }).then((p) => {
        if (gone) return;
        if (p.bad && !last) {
          again = setTimeout(() => load(true), 4000);
          return;
        }
        setNotes((m) => ({ ...m, [r.id]: { track: r.type === 'Album' ? p.track : '', none: !p.url, bad: p.bad } }));
        if (!p.url) return;
        const w = windowFor(r, pvLong());
        L.st = w.st;
        L.end = w.end;
        L.seek = w.st > 0 ? w.st : null;
        L.has = true;
        player.replace({ uri: p.url });
        if (L.seek == null && live.want) player.play();
      });
    load(false);
    const next = items[cur + 1];
    if (next) prevFor({ ...revSong(next), tracks: next.tracks });
    return () => {
      gone = true;
      clearTimeout(seen);
      clearTimeout(again);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, cur, active]);

  // only plays while Listen is showing, the app is open, and it hasn't been paused with a tap. (A tap shows at once and its sound
  // follows a blink later: a second one in that time makes it a like, and the song plays on without a gap)
  useEffect(() => {
    live.want = active && awake && !held && !sheet;
    const L = live.now;
    if (!L.has) return;
    const go = () => {
      if (live.now !== L) return;
      if (!live.want) player.pause();
      else if (L.seek == null) player.play();
    };
    if (Date.now() - live.tap.t > 80) return go();
    const tm = setTimeout(go, 190);
    return () => clearTimeout(tm);
  }, [active, awake, held, sheet, player, live]);

  useEffect(() => {
    if (moved) Animated.timing(hint, { toValue: 0, duration: 500, useNativeDriver: true }).start();
  }, [moved, hint]);

  // the swipe between pages holds off while the ear's apps are out. A turned-over cover doesn't hold anything off: its graph holds
  // everything still itself (the swipe up to the next song and the swipe across), only while a finger is on it
  useEffect(() => {
    const on = ear != null;
    if (on) lockPager(true);
    return () => {
      if (on) lockPager(false);
    };
  }, [ear]);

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

  // a tap on the slide pauses or plays it (or puts away the apps, or a word's meaning); a double tap likes, with a heart where you
  // tapped, and leaves the song as it was
  const [heart, setHeart] = useState<{ x: number; y: number; k: number } | null>(null);
  const onTap = useCallback(
    (i: number, e: GestureResponderEvent) => {
      const { cur: c, ear: apps, held: h, items: l } = live.at;
      if (i !== c || wordJustShut()) return;
      const t = Date.now(),
        x = e.nativeEvent.pageX,
        y = e.nativeEvent.pageY;
      const r = l?.[i];
      if (t - live.tap.t < 280) {
        const was = live.tap.was;
        live.tap = { t: 0, was: null };
        if (was != null) setHeld(was);
        if (r && S.social) {
          knock();
          api.toggleLike(r.id, 'on');
          setHeart({ x, y, k: t });
        }
        return;
      }
      live.tap = { t, was: null };
      if (apps != null) {
        setEar(null);
        return;
      }
      // the cover only turns with the i, never with a tap; a tap still pauses or plays
      if (!live.now.has) return;
      live.tap.was = h;
      setHeld(!h);
    },
    [live],
  );
  const onEar = useCallback((id: number) => {
    tick();
    setEar((e) => (e === id ? null : id));
  }, []);
  const onInfo = useCallback((id: number) => {
    tick();
    setInfo((x) => (x === id ? null : id));
  }, []);
  const onSheet = useCallback((kind: 'cm' | 'share', r: Review) => setSheet({ kind, r }), []);

  const flipLength = useCallback(() => {
    tick();
    const on = !pvLong();
    setPvLong(on);
    setLong(on);
    toast(on ? 'Previews play the whole 30 seconds' : 'Previews play 15 seconds');
    const r = items?.[cur];
    const L = live.now;
    if (!r || L.id !== r.id || !L.has) return;
    const w = windowFor(r, on);
    L.st = w.st;
    L.end = w.end;
    if (L.seek != null) {
      L.seek = w.st;
      return;
    }
    const t = player.currentTime;
    if (w.end && (t < w.st || t >= w.end)) player.seekTo(w.st).catch(() => {});
  }, [items, cur, player, live]);

  const bottom = Math.max(8, insets.bottom - 10) + BAR_H + 8;

  // on a short phone a long song name, or a line under it, comes down as far as the hint, so the hint steps aside for it
  const at = items?.[cur];
  const under = at && notes[at.id];
  const hintFits = (H - cw) / 2 - bottom > 170 || !(at && (at.title.length > 26 || under?.none || under?.track));

  return (
    <View style={s.page} onLayout={(e) => setH(Math.round(e.nativeEvent.layout.height))}>
      {items === null || !H ? (
        <View style={s.middle}>
          <ActivityIndicator color="#fff" />
        </View>
      ) : !items.length ? (
        <View style={s.middle}>
          <Text style={s.noteText}>Nothing to listen to yet.</Text>
        </View>
      ) : (
        <FlatList
          ref={list}
          data={items}
          keyExtractor={(r) => String(r.id)}
          renderItem={({ item, index }) => (
            <SlideView
              r={item}
              i={index}
              W={W}
              H={H}
              cw={cw}
              bottom={bottom}
              held={index === cur && held}
              progress={index === cur ? progress : null}
              note={notes[item.id]}
              earOpen={ear === item.id}
              infoOpen={info === item.id}
              playing={active && awake && !sheet && index === cur && !held && !!notes[item.id] && !notes[item.id].none}
              onTap={onTap}
              onEar={onEar}
              onInfo={onInfo}
              onSheet={onSheet}
            />
          )}
          getItemLayout={(_, index) => ({ length: H, offset: H * index, index })}
          scrollEnabled={!still}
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

      {fromMos ? (
        <View style={[s.srcWrap, { top: insets.top + 12 }]}>
          <Press onPress={() => fill('home')} accessibilityLabel="Playing your mosaic. Back to everything" hitSlop={6} give={GLASS_GIVE}>
            <Glass style={s.src}>
              <Text style={s.lenText}>Your mosaic</Text>
              <SymbolView name="xmark" size={9} weight="semibold" tintColor="#fff" />
            </Glass>
          </Press>
        </View>
      ) : null}
      {items?.length ? (
        <>
          <View style={[s.lenWrap, { top: insets.top + 12 }]}>
            <Press onPress={flipLength} accessibilityLabel="Preview length" accessibilityState={{ selected: long }} hitSlop={6} give={GLASS_GIVE}>
              <Glass style={s.len} tint={long ? 'rgba(255,99,173,0.38)' : undefined}>
                <Text style={s.lenText}>{long ? '30s' : '15s'}</Text>
              </Glass>
            </Press>
          </View>
          {hintFits ? (
            <Animated.Text style={[s.hint, { bottom: bottom + 4, opacity: hint }]} pointerEvents="none">
              Swipe up for the next one
            </Animated.Text>
          ) : null}
        </>
      ) : null}
      {heart ? <Heart key={heart.k} x={heart.x} y={heart.y} onDone={() => setHeart(null)} /> : null}
      {sheet ? <Below kind={sheet.kind} r={sheet.r} open={active} onClose={() => setSheet(null)} /> : null}
    </View>
  );
});

type SlideProps = {
  r: Review;
  i: number;
  W: number;
  H: number;
  cw: number;
  // how far up from the bottom of the screen the bar (with a little room over it) reaches
  bottom: number;
  held: boolean;
  progress: Animated.Value | null;
  note?: Note;
  earOpen: boolean;
  infoOpen: boolean;
  playing: boolean;
  onTap: (i: number, e: GestureResponderEvent) => void;
  onEar: (id: number) => void;
  onInfo: (id: number) => void;
  onSheet: (kind: 'cm' | 'share', r: Review) => void;
};

const SlideView = memo(function SlideView({ r, i, W, H, cw, bottom, held, progress, note, earOpen, infoOpen, playing, onTap, onEar, onInfo, onSheet }: SlideProps) {
  useSel(() => cardSig(r));
  const stopped = usePresence(held && !infoOpen);
  const gl = glowOf(r.rating);
  // like, comment and share (just share when the social side is off), up from the cover's bottom-right corner
  const nAct = S.social ? 3 : 1;
  const gh = nAct * BEAD + (nAct - 1) * GAP;
  // the room between the ear and like, comment and share, for the ear's apps
  const room = cw - gh - BEAD - 2 * EAR_GAP;
  // the song's name sits a little under Felt: up to 22 down, less where two lines of it would reach the bar at the bottom. On the
  // shortest phones it keeps to one line when there's another line to fit under it
  const under = (H - cw) / 2 - bottom;
  const nameTop = Math.max(10, Math.min(22, Math.floor(under - 120)));
  const song = revSong(r);
  const mine = myReview(song);
  // posted anonymously (yours too): the ? picture and no name
  const an = r.anon || r.user === ANON;
  return (
    <Pressable onPress={(e) => onTap(i, e)} style={{ width: W, height: H, overflow: 'hidden', backgroundColor: BG }} accessibilityLabel={`${r.title} by ${r.artist}`} accessibilityHint={held ? 'Plays the preview' : 'Pauses the preview'}>
      <ArtBlur art={r.art} t={LISTEN_THEME} w={W} h={H} cy={H / 2} dim={0.46 - 0.12 * gl} />

      {/* the cover sits in the very middle of the screen: who logged it, the stars and the review stack up from its top edge, and
          the rest, down to the song's name, hangs from its bottom edge */}
      <View style={s.inner}>
        <View style={s.above}>
          <Press box={s.byBox} style={s.by} give={0.94} onPress={() => !an && nav.user(r.user, S.user)} disabled={an}>
            {an ? <AnonAvatar size={22} /> : <Avatar a={acct(r.user)} size={22} />}
            {an ? null : (
              <Text style={s.byName} numberOfLines={1}>
                {r.user}
              </Text>
            )}
          </Press>

        <View style={s.rate} accessibilityLabel={`Rated ${r.rating.toFixed(1)} out of 5`}>
          <View style={s.rateSide} />
          <StarBar value={r.rating} width={STARS_W} color="#fff" empty="rgba(255,255,255,0.2)" />
          <View style={s.rateSide}>
            <Text style={s.rateNum}>{r.rating.toFixed(1)}</Text>
          </View>
        </View>

          {r.text ? (
            <View style={{ width: Math.min(440, W - 40), marginTop: 12 }}>
              <WordText text={r.text} style={s.quote} lines={3} />
            </View>
          ) : null}
        </View>

        <View style={[s.coverRow, { height: cw }]}>
          <View style={s.gutter}>
            <View style={s.infoAt}>
              <Bead label={infoOpen ? 'Hide the details' : 'Details'} on={infoOpen} onPress={() => onInfo(r.id)}>
                <SymbolView name="info" size={15} weight="medium" tintColor="#fff" />
              </Bead>
            </View>
            <View style={s.colLeft}>
              {S.laterOK && !logged(song) ? (
                <Act
                  icon={inLater(song) ? 'bookmark.fill' : 'bookmark'}
                  lit={inLater(song)}
                  label={inLater(song) ? 'Remove from listen later' : 'Listen later'}
                  onPress={() => api.toggleLater(song)}
                />
              ) : null}
              {S.user && S.mosOK ? (
                <Act
                  icon="square.grid.2x2"
                  lit={mosHasRev(r.id)}
                  on={mosHasRev(r.id)}
                  label={mosHasRev(r.id) ? 'Tiled: take this review out of your mosaic' : 'Tile this review'}
                  count={tileN(r.id)}
                  onPress={() => api.tileToggle(song, r.id)}
                />
              ) : null}
            </View>
          </View>

          <View style={{ width: cw, height: cw }}>
            <Flip
              on={infoOpen}
              tap={false}
              radius={10}
              style={{ width: cw, height: cw }}
              front={<Image source={{ uri: artAt(r.art, 600) }} style={[s.cover, { width: cw, height: cw }]} contentFit="cover" transition={160} />}
              back={<Back r={r} />}
            />
            {stopped.here ? (
              <Animated.View
                style={[
                  s.paused,
                  {
                    opacity: stopped.a.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
                    transform: [{ scale: stopped.a.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }],
                  },
                ]}
                pointerEvents="none">
                <View style={s.playDot}>
                  <SymbolView name="play.fill" size={26} tintColor="#fff" />
                </View>
              </Animated.View>
            ) : null}
          </View>

          <View style={s.gutter}>
            <View style={s.colRight}>
              {S.social ? (
                <>
                  <Act icon={liked(r.id) ? 'heart.fill' : 'heart'} lit={liked(r.id)} pink={liked(r.id)} label="Like" count={likeN(r.id)} onPress={() => api.toggleLike(r.id)} />
                  <Act icon="bubble.right" label="Comments" count={cmN(r.id)} onPress={() => onSheet('cm', r)} />
                </>
              ) : null}
              <Act icon="paperplane" label="Share" count={shN(r.id)} onPress={() => onSheet('share', r)} />
            </View>
            <Ear r={r} open={earOpen} room={room} playing={playing} onPress={() => onEar(r.id)} />
          </View>
        </View>

        <View style={s.below}>
          <View style={[s.bar, { width: cw }]}>
            {progress ? <Animated.View style={[s.barFill, { transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-cw, 0] }) }] }]} /> : null}
          </View>

          {/* Felt or Not felt, with the pencil to edit your review */}
          <View style={s.logged}>
            <LoggedMark on={!!mine} size={10} />
            <Text style={s.loggedT}>{mine ? 'Felt' : 'Not felt'}</Text>
            {mine ? (
              <Press onPress={() => nav.log({ id: mine.id })} hitSlop={8} accessibilityLabel="Edit your review">
                <SymbolView name="pencil" size={13} weight="light" tintColor="#fff" />
              </Press>
            ) : null}
          </View>

          <Text style={[s.title, { marginTop: nameTop }]} numberOfLines={under < 155 && (note?.none || note?.track) ? 1 : 2} onPress={() => nav.song(song)} suppressHighlighting>
            {r.title}
          </Text>
          <Text style={s.artist} numberOfLines={1}>
            {r.artist}
            {r.type === 'Album' ? ' · Album' : ''}
          </Text>
          {note?.track ? <Text style={s.small}>Playing “{note.track}”</Text> : null}
          {note?.none ? <Text style={s.small}>{note.bad ? 'Couldn’t load the preview' : 'No preview for this one'}</Text> : null}
        </View>
      </View>
    </Pressable>
  );
});

// the back of Listen's cover, laid out exactly the same way on every song: the average along the top, the same rating graph as a
// song's page, and always the same five details along the bottom (a song's album, release, where the artist is from, length and
// BPM; an album's release, where from, tracks, length and when it was posted). One still on its way shows …, one that's unknown a
// dash, so nothing ever grows or shrinks with what's known. The details are all one size: one too long for its line (a long album
// name, say) is cut off with … rather than shrunk. Where the artist is from has its globe, to see it on a map
function Back({ r }: { r: Review }) {
  const s0 = revSong(r);
  useSel(() =>
    songReviews(s0)
      .map((x) => x.rating)
      .join(),
  );
  const o = useInfo(s0) || {};
  const rs = songReviews(s0);
  // the graph's height: whatever the average and the five details leave, the same every time
  const [gh, setGh] = useState(0);
  // every row in both columns is the same height, so each name sits level with its detail. It grows and shrinks with the phone's text
  // size, as the words in it do (the names used to follow the text size while the details' rows stayed put, so they drifted apart)
  const rowH = 21 * useWindowDimensions().fontScale;
  const rows: [string, string, boolean][] =
    r.type === 'Album'
      ? [
          ['Released', fmtRel(o), !!o.busy],
          ['From', o.loc || '', !!o.locBusy],
          ['Tracks', o.count ? String(o.count) : '', !!o.busy],
          ['Length', fmtTotal(o.ms), !!o.busy],
          ['Posted', fmtDay(r.date), false],
        ]
      : [
          ['Album', o.album || '', !!o.busy],
          ['Released', fmtRel(o), !!o.busy],
          ['From', o.loc || '', !!o.locBusy],
          ['Length', fmtLen(o.ms), !!o.busy],
          ['BPM', o.bpm ? String(o.bpm) : '', !!o.busy || !!o.bpmBusy],
        ];
  const avg = rs.length ? rs.reduce((a, x) => a + rnum(x.rating), 0) / rs.length : 0;
  return (
    <View style={{ flex: 1, backgroundColor: '#141218' }}>
      <Image source={{ uri: artAt(r.art, 100) }} style={[StyleSheet.absoluteFill, { opacity: 0.35 }]} blurRadius={24} />
      <View style={s.backIn}>
        <Text style={s.backH}>
          {avg ? avg.toFixed(2) : '–'} <Text style={s.backS}>avg of {rs.length}</Text>
        </Text>
        <View style={s.backGraph} onLayout={(e) => setGh(Math.floor(e.nativeEvent.layout.height))}>
          {gh > 50 ? <RatingCurve rs={rs} height={gh - 18} ink="#fff" /> : null}
        </View>
        {/* the names in one column, as wide as the longest, and the details in the other, so each detail gets all the width left;
            row for row the two columns are the same height, so they stay level */}
        <View style={s.backRows}>
          <View>
            {rows.map(([k]) => (
              <View key={k} style={[s.backKRow, { height: rowH }]}>
                <Text style={s.backK}>{k}</Text>
              </View>
            ))}
          </View>
          <View style={{ flex: 1 }}>
            {rows.map(([k, v, w]) => (
              <View key={k} style={[s.backVRow, { height: rowH }]}>
                <Text style={[s.backV, !v && { opacity: 0.5 }]} numberOfLines={1}>
                  {v || (w ? '…' : '—')}
                </Text>
                {k === 'From' && v ? <MapLink place={v} size={13} /> : null}
              </View>
            ))}
          </View>
        </View>
      </View>
    </View>
  );
}

// comments and the share tray, in a sheet over Listen (which goes back down if you open a page from it)
function Below({ kind, r, open, onClose }: { kind: 'cm' | 'share'; r: Review; open: boolean; onClose: () => void }) {
  const sc = useRef<ComponentRef<typeof ScrollView>>(null);
  // (the box to type in is the last thing in it)
  const end = () => kind === 'cm' && setTimeout(() => sc.current?.scrollToEnd({ animated: true }), 60);
  const any = useSel(() => cmN(r.id));
  return (
    <Sheet title={kind === 'cm' ? 'Comments' : 'Share'} open={open} bg="#1b1a1f" ink="#fff" soft="rgba(255,255,255,0.7)" pad={16} onKeys={end} onClose={onClose}>
      {({ max }) => (
        <ScrollView ref={sc} style={{ maxHeight: max, flexGrow: 0, paddingHorizontal: 16 }} keyboardShouldPersistTaps="handled">
          {kind === 'cm' ? any || S.user ? <Comments r={r} /> : null : <ShareTray r={r} />}
        </ScrollView>
      )}
    </Sheet>
  );
}

function Heart({ x, y, onDone }: { x: number; y: number; onDone: () => void }) {
  const [a] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: 750, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(onDone);
  }, [a, onDone]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: x - 40,
        top: y - 40,
        opacity: a.interpolate({ inputRange: [0, 0.2, 0.75, 1], outputRange: [0, 1, 1, 0] }),
        transform: [{ scale: a.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.4, 1.15, 1.3] }) }, { translateY: a.interpolate({ inputRange: [0, 1], outputRange: [0, -30] }) }],
      }}>
      <SymbolView name="heart.fill" size={80} tintColor="#ff63ad" />
    </Animated.View>
  );
}

// a round button of glass (real iOS glass on iOS 26 and later): see-through, with a thin icon
function Glass({ children, style, tint }: { children: ReactNode; style?: any; tint?: string }) {
  if (isLiquidGlassAvailable()) {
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
    <Press onPress={onPress} accessibilityLabel={label} hitSlop={3} give={GLASS_GIVE}>
      <Glass style={s.bead} tint={on ? 'rgba(255,255,255,0.18)' : undefined}>
        {children}
      </Glass>
    </Press>
  );
}
// like, comment, share, listen later and tile, with their counts on a little white pill at the corner. lit: whether it's on, for the
// ones you turn on and off: they jump as you do, with a light tap under your finger
function Act({
  icon,
  label,
  count,
  onPress,
  on,
  pink,
  lit,
}: {
  icon: SymbolViewProps['name'];
  label: string;
  count?: number;
  onPress: () => void;
  on?: boolean;
  pink?: boolean;
  lit?: boolean;
}) {
  const n = count ? numS(count) : '';
  const go = () => {
    if (lit === false) knock();
    else tick();
    onPress();
  };
  return (
    <View>
      <Bead label={n ? `${label}: ${n}` : label} onPress={go} on={on}>
        <Pop on={!!lit}>
          <SymbolView name={icon} size={17} weight="regular" tintColor={pink || on ? '#ff63ad' : '#fff'} />
        </Pop>
      </Bead>
      {n ? (
        <View style={s.badge} pointerEvents="none">
          <Text style={s.badgeText}>{n}</Text>
        </View>
      ) : null}
    </View>
  );
}

// the ear, with its little arrow under it: a tap drops your apps (or the big three, if you haven't picked any) straight down under
// it, each in a glass bubble of its own, sized to fit the room above like, comment and share so they stay put
function Ear({ r, open, room, playing, onPress }: { r: Review; open: boolean; room: number; playing: boolean; onPress: () => void }) {
  const ids = S.platOK && S.plats.length ? S.plats : BIG3;
  const { here, a } = usePresence(open);
  return (
    <View style={s.ear}>
      {/* they go back up into the ear together */}
      {here ? (
        <Animated.View
          pointerEvents={open ? 'auto' : 'none'}
          style={[
            s.drop,
            {
              transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [-BEAD, 0] }) }, { scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.02, 1] }) }],
            },
          ]}>
          <AppDrop ids={ids} r={r} room={room} />
        </Animated.View>
      ) : null}
      <Bead label={open ? 'Hide your apps' : 'Listen on your apps'} onPress={onPress} on={open}>
        <View style={s.earIn}>
          <EarIcon size={19} state={playing ? 'playing' : 'idle'} />
          <Animated.View style={[s.earChev, { transform: [{ rotate: a.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }]}>
            <SymbolView name="chevron.down" size={8} weight="bold" tintColor="#fff" />
          </Animated.View>
        </View>
      </Bead>
    </View>
  );
}
// the apps in a column of separate bubbles: as big as the other buttons when they all fit, otherwise all shrunk by the same amount
// (and the gaps closed up a little) so the last one still stops short of like, comment and share
function AppDrop({ ids, r, room }: { ids: string[]; r: Review; room: number }) {
  const n = Math.max(1, ids.length);
  let gap = GAP;
  let size = Math.floor((room - (n - 1) * gap) / n);
  if (size < 24) {
    gap = 3;
    size = Math.floor((room - (n - 1) * gap) / n);
  }
  size = Math.max(18, Math.min(BEAD, size));
  return (
    <View style={{ alignItems: 'center', gap }}>
      {ids.map((id, i) => (
        <AppBubble key={id} id={id} i={i} r={r} size={size} gap={gap} />
      ))}
    </View>
  );
}
// one app's bubble, popping out just after the one above it (it only grows and drops into place, as fading glass in and out
// draws it wrong)
function AppBubble({ id, i, r, size, gap }: { id: string; i: number; r: Review; size: number; gap: number }) {
  const [t] = useState(() => new Animated.Value(Motion.calm ? 1 : 0));
  useEffect(() => {
    if (!Motion.calm) Animated.spring(t, { toValue: 1, delay: i * 40, stiffness: 380, damping: 22, mass: 1, useNativeDriver: true }).start();
  }, [t, i]);
  const p = PLATIDX[id];
  const slop = Math.floor(gap / 2);
  return (
    <Animated.View
      style={{
        transform: [
          { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] }) },
          { scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.01, 1] }) },
        ],
      }}>
      <Press
        onPress={() => Linking.openURL(platUrl(id, r)).catch(() => {})}
        give={GLASS_GIVE}
        accessibilityRole="link"
        accessibilityLabel={`Listen on ${p ? p.name : id}`}
        hitSlop={{ left: 8, right: 8, top: slop, bottom: slop }}>
        <Glass style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}>
          <PlatLogo id={id} size={Math.min(17, Math.round(size * 0.56))} color={p && (p.ink || p.dark) ? '#fff' : undefined} />
        </Glass>
      </Press>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: BG },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 30, gap: 14 },
  noteText: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.72)', textAlign: 'center' },
  inner: { flex: 1 },
  above: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 18 },
  below: { flex: 1, alignItems: 'center', justifyContent: 'flex-start' },
  byBox: { maxWidth: '80%' },
  by: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  byName: { fontFamily: F.bold, fontSize: 14, color: '#fff' },
  rate: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', marginTop: 10 },
  rateSide: { flex: 1, alignItems: 'flex-start' },
  rateNum: { fontFamily: F.bold, fontSize: 21, color: '#fff', marginLeft: 18 },
  title: { fontFamily: F.semibold, fontSize: 22, lineHeight: 27, color: '#fff', textAlign: 'center', paddingHorizontal: 24 },
  artist: { fontFamily: F.regular, fontSize: 15, lineHeight: 20, color: 'rgba(255,255,255,0.75)', textAlign: 'center', marginTop: 3, paddingHorizontal: 24 },
  coverRow: { flexDirection: 'row', alignSelf: 'stretch' },
  gutter: { flex: 1 },
  cover: { borderRadius: 10 },
  paused: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  playDot: { padding: 20, borderRadius: 40, backgroundColor: 'rgba(0,0,0,0.5)' },
  colRight: { position: 'absolute', left: 10, bottom: 0, gap: GAP },
  colLeft: { position: 'absolute', right: 10, bottom: 0, gap: GAP },
  infoAt: { position: 'absolute', right: 10, top: 0 },
  ear: { position: 'absolute', left: 10, top: 0, width: BEAD, alignItems: 'center', zIndex: 5 },
  // the ear with its arrow tucked in under it, the pair sitting in the middle of the bead
  earIn: { alignItems: 'center', marginTop: -1 },
  earChev: { marginTop: -3 },
  drop: { position: 'absolute', top: BEAD + EAR_GAP, left: 0, right: 0, alignItems: 'center', transformOrigin: 'top' },
  bead: { width: BEAD, height: BEAD, borderRadius: BEAD / 2, alignItems: 'center', justifyContent: 'center' },
  flat: { backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 0.6, borderColor: 'rgba(255,255,255,0.22)' },
  badge: { position: 'absolute', top: -4, right: -6, minWidth: 16, height: 16, paddingHorizontal: 4, borderRadius: 8, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: F.semibold, fontSize: 9.5, color: '#111' },
  bar: { height: 3, marginTop: 14, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)', overflow: 'hidden' },
  barFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#fff', borderRadius: 2 },
  logged: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  loggedT: { fontFamily: F.semibold, fontSize: 12, color: 'rgba(255,255,255,0.85)' },
  quote: { fontFamily: F.regular, fontSize: 22, lineHeight: 27, color: 'rgba(255,255,255,0.92)', textAlign: 'center' },
  small: { fontFamily: F.regular, fontSize: 12.5, color: 'rgba(255,255,255,0.6)', marginTop: 6, textAlign: 'center' },
  lenWrap: { position: 'absolute', right: 16 },
  srcWrap: { position: 'absolute', left: 16 },
  src: { height: 34, paddingHorizontal: 14, borderRadius: 17, flexDirection: 'row', alignItems: 'center', gap: 7 },
  len: { height: 34, paddingHorizontal: 14, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  lenText: { fontFamily: F.semibold, fontSize: 13, color: '#fff', fontVariant: ['tabular-nums'] },
  hint: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontFamily: F.regular, fontSize: 12, color: 'rgba(255,255,255,0.65)' },
  backIn: { flex: 1, paddingHorizontal: 12, paddingTop: 9, paddingBottom: 11 },
  backH: { fontFamily: F.bold, fontSize: 18, lineHeight: 22, color: '#fff' },
  backS: { fontFamily: F.regular, fontSize: 11, color: 'rgba(255,255,255,0.7)' },
  backGraph: { flex: 1, marginTop: 4, marginBottom: 6 },
  backRows: { flexDirection: 'row', gap: 12 },
  // the details about as big as the average above them, all one size; each name and its detail sit in rows of one height (Back's
  // rowH), so they stay level
  backK: { fontFamily: F.medium, fontSize: 16, lineHeight: 21, color: 'rgba(255,255,255,0.68)' },
  backKRow: { justifyContent: 'center' },
  backVRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  backV: { flexShrink: 1, fontFamily: F.semibold, fontSize: 16, lineHeight: 21, color: '#fff' },
});
