import { setAudioModeAsync, useAudioPlayer, type AudioStatus } from 'expo-audio';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import Svg, { Path } from 'react-native-svg';
import { isValidElement, memo, useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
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
import { Comments } from '@/components/comments';
import { Stats, useStats } from '@/components/cover-back';
import { EarIcon } from '@/components/ear-icon';
import { Flip } from '@/components/flip';
import { GLASS_GIVE } from '@/components/glass';
import { LaterIcon } from '@/components/icons';
import { Pop, Press, usePresence } from '@/components/press';
import { RatingBars } from '@/components/rating-bars';
import { ShareTray } from '@/components/share-tray';
import { Sheet } from '@/components/sheet';
import { WordText, wordJustShut } from '@/components/word-box';
import * as api from '@/lib/api';
import { glowOf, listenItems, logDwell, markSeen } from '@/lib/listen';
import { fmtDay } from '@/lib/info';
import { knock, Motion, tick } from '@/lib/motion';
import { BIG3, PLATIDX, platUrl } from '@/lib/plat';
import { prefetchPrev, prevFor, pvLong, pvStop, setPvLong } from '@/lib/preview';
import { ANON, S, acct, cardSig, cmN, inLater, likeN, liked, logged, mosHasRev, myReview, revSong, shN, songReviews, useSel, type Review } from '@/lib/store';
import { F, LISTEN_THEME } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { UI, lockPager, nav, useStill } from '@/lib/ui';
import { artAt, numS, pl } from '@/lib/util';

// Listen, as in the home-screen app: swipe up through tiles. Behind each cover is the same artwork, blurred and as wide as the
// screen, its top and bottom edges carried on up and down, a touch brighter the higher the stars. Each plays its preview (the
// 15 seconds its reviewer picked, or the whole 30). A tap on the cover turns it over, for the details and the rating graph under them (you can
// still swipe on to the next song, or across to another page, with it turned over, except while a finger slides along the graph, which
// holds everything still), and a double tap likes. Who felt it, their stars (in a flat line) and the review under them sit above the
// cover, the song's name at the bottom, and when it was posted, small, in the bottom-left corner just over the bar. Just off the cover's top corners: pause on the left, and the ear on the right, its arrow
// under it, which drops your apps straight down, each in a bubble of its own, never over like, comment and share. Those run up from the
// cover's bottom-right corner, listen later and tile up from its bottom-left; 15s / 30s is top right. The tiles come from Home (with its
// filters), or from someone's mosaic, to scroll through it (with Fred's mosaic × top left to go back to Home's). Swipe off to another
// page and back and it's the same song, carrying on where it was.

const BG = '#050507';
const BEAD = 33;
const GAP = 5;
const STARS_W = 158;
// the ear's apps: the gap between them and the ear (and between them and like, comment and share)
const EAR_GAP = 6;
// the room kept over the cover, under the review
const OVER = 18;
const VIEW = { itemVisiblePercentThreshold: 60 };
const CLIP = 15;

// Home's filters, which shape Listen's list
const homeKey = () => [S.scope, S.q].join('|');

type Note = { none: boolean; bad?: boolean };
type Live = { id: number; has: boolean; st: number; end: number; seek: number | null; jump: number };
// what's showing now, for the handlers to look at (so they stay the same ones, and a slide only redraws when something on it changes)
type At = { cur: number; ear: number | null; info: number | null; items: Review[] | null };

function windowFor(r: Review, long: boolean) {
  const c = r.clip ?? 0;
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
    tap: { t: number; was: number | null | undefined };
    pick?: ReturnType<typeof setTimeout>;
    dw: { r?: Review; t: number; hid: number; hs: number };
  }>(() => ({
    now: { id: -1, has: false, st: 0, end: 0, seek: null, jump: 0 },
    want: false,
    at: { cur: 0, ear: null, info: null, items: null },
    tap: { t: 0, was: undefined },
    dw: { t: 0, hid: 0, hs: 0 },
  }));
  useEffect(() => {
    live.at = { cur, ear, info, items };
  }, [live, cur, ear, info, items]);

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

  // fill Listen afresh (a new order each time), from Home's list, or with someone's mosaic
  const src = useRef<{ who: string | null; key: string } | null>(null);
  const [mosaic, setMosaic] = useState<string | null>(null);
  const fill = useCallback((who: string | null) => {
    const l = listenItems(who);
    src.current = { who, key: homeKey() };
    setMosaic(who);
    prefetchPrev(l.map(revSong));
    setItems(l);
    setCur(0);
    setEar(null);
    setInfo(null);
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }, []);

  // opening Listen. Back from another page it's the same song, carrying on where it was, with nothing filled or loaded again. It's
  // only filled afresh the first time, to scroll through a mosaic, after Home's filters change, or once you've got to the end
  useEffect(() => {
    if (!active) {
      dwEnd();
      // the cover turns back and the ear's apps tuck away, so the swipe between pages isn't held off while you're elsewhere
      setEar(null);
      setInfo(null);
      return;
    }
    pvStop();
    const want = UI.listenTo;
    UI.listenTo = null;
    const was = src.current;
    const keep = !want && !!items?.length && !!was && (!!was.who || was.key === homeKey()) && cur < items.length - 1;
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
      prevFor(revSong(r)).then((p) => {
        if (gone) return;
        if (p.bad && !last) {
          again = setTimeout(() => load(true), 4000);
          return;
        }
        setNotes((m) => ({ ...m, [r.id]: { none: !p.url, bad: p.bad } }));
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
    if (next) prevFor(revSong(next));
    return () => {
      gone = true;
      clearTimeout(seen);
      clearTimeout(again);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, cur, active]);

  // only plays while Listen is showing, the app is open, and it hasn't been paused
  useEffect(() => {
    live.want = active && awake && !held && !sheet;
    const L = live.now;
    if (!L.has) return;
    if (!live.want) player.pause();
    else if (L.seek == null) player.play();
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

  // a tap on the cover turns it over straight away, and back again; a second tap close behind makes it a like, with a heart where you
  // tapped, and puts the cover back how it was. A tap anywhere else puts away what's open: the apps, a word's meaning, or the details
  const [heart, setHeart] = useState<{ x: number; y: number; k: number } | null>(null);
  const onTap = useCallback(
    (i: number, e: GestureResponderEvent, cover: boolean) => {
      const { cur: c, ear: apps, info: side, items: l } = live.at;
      if (i !== c || wordJustShut()) return;
      const t = Date.now(),
        x = e.nativeEvent.pageX,
        y = e.nativeEvent.pageY;
      const r = l?.[i];
      if (!r) return;
      if (t - live.tap.t < 280) {
        const was = live.tap.was;
        live.tap = { t: 0, was: undefined };
        if (was !== undefined) setInfo(was);
        if (S.social) {
          knock();
          api.toggleLike(r.id, 'on');
          setHeart({ x, y, k: t });
        }
        return;
      }
      live.tap = { t, was: undefined };
      if (apps != null) {
        setEar(null);
        if (!cover) return;
      }
      if (!cover && side == null) return;
      live.tap.was = side;
      tick();
      setInfo(side === r.id ? null : cover ? r.id : null);
    },
    [live],
  );
  const onHold = useCallback(() => {
    tick();
    setHeld((h) => !h);
  }, []);
  const onEar = useCallback((id: number) => {
    tick();
    setEar((e) => (e === id ? null : id));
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
  const hintFits = (H - cw) / 2 - bottom > 170 || !(at && (at.title.length > 26 || under?.none));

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
              onHold={onHold}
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

      {mosaic ? (
        <View style={[s.srcWrap, { top: insets.top + 12 }]}>
          <Press onPress={() => fill(null)} accessibilityLabel={`Scrolling through ${mosaic === S.user ? 'your' : mosaic + '’s'} mosaic. Back to everything`} hitSlop={6} give={GLASS_GIVE}>
            <Glass style={s.src}>
              <Text style={[s.lenText, { flexShrink: 1 }]} numberOfLines={1}>
                {mosaic === S.user ? 'Your' : mosaic + '’s'} mosaic
              </Text>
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
      {/* (comments always come up as far as the top of the like button) */}
      {sheet ? <Below kind={sheet.kind} r={sheet.r} top={Math.round((H + cw + OVER) / 2 - 3 * BEAD - 2 * GAP)} open={active} onClose={() => setSheet(null)} /> : null}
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
  onTap: (i: number, e: GestureResponderEvent, cover: boolean) => void;
  onEar: (id: number) => void;
  onHold: () => void;
  onSheet: (kind: 'cm' | 'share', r: Review) => void;
};

const SlideView = memo(function SlideView({ r, i, W, H, cw, bottom, held, progress, note, earOpen, infoOpen, playing, onTap, onEar, onHold, onSheet }: SlideProps) {
  useSel(() => cardSig(r));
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
  // posted anonymously (yours too): the hat and glasses, and no name
  const an = r.anon || r.user === ANON;
  return (
    <Pressable onPress={(e) => onTap(i, e, false)} accessible={false} style={{ width: W, height: H, overflow: 'hidden', backgroundColor: BG }}>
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

          <View style={s.rate}>
            <StarBar value={r.rating} width={STARS_W} color="#fff" empty="rgba(255,255,255,0.2)" label={`${r.rating} out of 5 stars`} />
          </View>

          {r.text ? (
            <View style={{ width: Math.min(440, W - 40), marginTop: 12 }}>
              <WordText text={r.text} style={s.quote} lines={3} />
            </View>
          ) : null}
        </View>

        <View style={[s.coverRow, { height: cw }]}>
          <View style={s.gutter}>
            <View style={[s.pauseAt, note?.none && { opacity: 0.4 }]}>
              <Bead label={held ? 'Play' : 'Pause'} on={held} onPress={note?.none ? undefined : onHold}>
                <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
                  <Path d={held ? 'M7.6 4.9v14.2L19 12z' : 'M8.6 5v14M15.4 5v14'} />
                </Svg>
              </Bead>
            </View>
            <View style={s.colLeft}>
              {S.laterOK && !logged(song) ? (
                <Act
                  icon={<LaterIcon size={20} on={inLater(song)} color={inLater(song) ? '#ff63ad' : '#fff'} />}
                  lit={inLater(song)}
                  label={inLater(song) ? 'Remove from listen later' : 'Listen later'}
                  onPress={() => api.toggleLater(song)}
                />
              ) : null}
              {S.user && S.mosOK ? (
                <Act
                  icon={mosHasRev(r.id) ? 'square.grid.2x2.fill' : 'square.grid.2x2'}
                  lit={mosHasRev(r.id)}
                  on={mosHasRev(r.id)}
                  label={mosHasRev(r.id) ? 'Tiled: take this review out of your mosaic' : 'Tile this review'}
                  onPress={() => api.tileToggle(song, r.id)}
                />
              ) : null}
            </View>
          </View>

          {/* the cover: a tap turns it over, and back (a finger sliding along the graph on its back is only ever that) */}
          <Pressable
            onPress={(e) => onTap(i, e, true)}
            style={{ width: cw, height: cw }}
            accessibilityRole="button"
            accessibilityLabel={`${r.title} by ${r.artist}`}
            accessibilityHint={infoOpen ? 'Hides the details' : 'Shows the details'}>
            <Flip
              on={infoOpen}
              tap={false}
              radius={10}
              style={{ width: cw, height: cw }}
              front={<Image source={{ uri: artAt(r.art, 600) }} style={[s.cover, { width: cw, height: cw }]} contentFit="cover" transition={160} />}
              back={<Back r={r} size={cw} onTap={(e) => onTap(i, e, true)} />}
            />
          </Pressable>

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
            <Text style={s.loggedT}>{mine ? 'Felt' : 'Not felt'}</Text>
            {mine ? (
              <Press onPress={() => nav.log({ id: mine.id })} hitSlop={8} accessibilityLabel="Edit your review">
                <SymbolView name="pencil" size={13} weight="light" tintColor="#fff" />
              </Press>
            ) : null}
          </View>

          <Text style={[s.title, { marginTop: nameTop }]} numberOfLines={under < 155 && note?.none ? 1 : 2} onPress={() => nav.song(song)} suppressHighlighting>
            {r.title}
          </Text>
          {/* (on a short phone it comes down level with the date, so a long one stops short of it) */}
          <Text style={[s.artist, under < 155 && { paddingHorizontal: 78 }]} numberOfLines={1}>
            {r.artist}
          </Text>
          {note?.none ? <Text style={s.small}>{note.bad ? 'Couldn’t load the preview' : 'No preview for this one'}</Text> : null}
        </View>
      </View>

      {/* when it was posted, level with the hint */}
      <Text style={[s.when, { bottom: bottom + 4 }]} accessibilityLabel={`Posted ${fmtDay(r.date)}`}>
        {fmtDay(r.date)}
      </Text>
    </Pressable>
  );
});

// the back of Listen's cover: the same details as every other cover's back, all one size, then the rating graph a song's page has along
// the bottom
const ROW = 25;
function Back({ r, size, onTap }: { r: Review; size: number; onTap: (e: GestureResponderEvent) => void }) {
  const s0 = revSong(r);
  useSel(() =>
    songReviews(s0)
      .map((x) => x.rating)
      .join(),
  );
  const list = useStats(s0, null);
  const rs = songReviews(s0);
  // the graph's height: whatever the details leave, the same every time
  const [gh, setGh] = useState(0);
  const scale = useWindowDimensions().fontScale;
  return (
    <View style={{ flex: 1, backgroundColor: '#141218' }}>
      <Image source={{ uri: artAt(r.art, 100) }} style={[StyleSheet.absoluteFill, { opacity: 0.35 }]} blurRadius={24} />
      <View style={s.backIn}>
        <View style={{ height: list.length * ROW * Math.max(1, scale) }}>
          <Stats list={list} size={size} globe="left" />
        </View>
        <View style={s.backGraph}>
          <View style={{ flex: 1 }} onLayout={(e) => setGh(Math.floor(e.nativeEvent.layout.height))}>
            {gh > 50 ? <RatingBars rs={rs} height={gh - 16} ink="#fff" onTap={onTap} /> : null}
          </View>
        </View>
      </View>
    </View>
  );
}

// comments and the share tray, in a sheet over Listen (which goes back down if you open a page from it). top: where the comments' top edge
// always comes up to
function Below({ kind, r, top, open, onClose }: { kind: 'cm' | 'share'; r: Review; top: number; open: boolean; onClose: () => void }) {
  const n = useSel(() => cmN(r.id));
  const look = { open, bg: '#1b1a1f', ink: '#fff', soft: 'rgba(255,255,255,0.7)', pad: 16, onClose };
  if (kind === 'cm')
    return (
      <Sheet {...look} title={n ? pl(n, 'comment') : 'Comments'} top={top}>
        {() => <Comments r={r} fill />}
      </Sheet>
    );
  return (
    <Sheet {...look} title="Share">
      {({ max }) => (
        <ScrollView style={{ maxHeight: max, flexGrow: 0, paddingHorizontal: 16 }} keyboardShouldPersistTaps="handled">
          <ShareTray r={r} />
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
// like, comment, share, listen later and tile, the first three with their counts on a little white pill at the corner. lit: whether it's on, for the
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
  // one of the phone's own icons, by name, or one of Mosaic's
  icon: SymbolViewProps['name'] | ReactElement;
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
          {isValidElement(icon) ? icon : <SymbolView name={icon as SymbolViewProps['name']} size={17} weight="regular" tintColor={pink || on ? '#ff63ad' : '#fff'} />}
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
  above: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: OVER },
  below: { flex: 1, alignItems: 'center', justifyContent: 'flex-start' },
  byBox: { maxWidth: '80%' },
  by: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  byName: { fontFamily: F.bold, fontSize: 14, color: '#fff' },
  rate: { marginTop: 10 },
  title: { fontFamily: F.semibold, fontSize: 22, lineHeight: 27, color: '#fff', textAlign: 'center', paddingHorizontal: 24 },
  artist: { fontFamily: F.regular, fontSize: 15, lineHeight: 20, color: 'rgba(255,255,255,0.75)', textAlign: 'center', marginTop: 3, paddingHorizontal: 24 },
  coverRow: { flexDirection: 'row', alignSelf: 'stretch' },
  gutter: { flex: 1 },
  cover: { borderRadius: 10 },
  colRight: { position: 'absolute', left: 10, bottom: 0, gap: GAP },
  colLeft: { position: 'absolute', right: 10, bottom: 0, gap: GAP },
  pauseAt: { position: 'absolute', right: 10, top: 0 },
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
  srcWrap: { position: 'absolute', left: 16, maxWidth: '62%' },
  src: { height: 34, paddingHorizontal: 14, borderRadius: 17, flexDirection: 'row', alignItems: 'center', gap: 7 },
  len: { height: 34, paddingHorizontal: 14, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  lenText: { fontFamily: F.semibold, fontSize: 13, color: '#fff', fontVariant: ['tabular-nums'] },
  when: { position: 'absolute', left: 20, fontFamily: F.regular, fontSize: 12, color: 'rgba(255,255,255,0.65)' },
  hint: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontFamily: F.regular, fontSize: 12, color: 'rgba(255,255,255,0.65)' },
  backIn: { flex: 1, paddingHorizontal: 13, paddingTop: 5, paddingBottom: 9 },
  // (the same thin line over it as between the details)
  backGraph: { flex: 1, paddingTop: 9, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.16)' },
});
