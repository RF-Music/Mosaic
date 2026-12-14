import MaskedViewBase from '@react-native-masked-view/masked-view';
import { setAudioModeAsync, useAudioPlayer, type AudioStatus } from 'expo-audio';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { memo, useCallback, useEffect, useRef, useState, type ComponentType, type ReactElement, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  FlatList,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type ListViewToken,
  type ViewProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Avatar, PlatLogo, StarBar } from '@/components/bits';
import { BAR_H } from '@/components/bottom-bar';
import { EarIcon } from '@/components/ear-icon';
import { Flip } from '@/components/flip';
import { RatingCurve } from '@/components/rating-curve';
import { ReviewWords } from '@/components/rename';
import { Comments } from '@/components/review-card';
import { ShareTray } from '@/components/share-tray';
import * as api from '@/lib/api';
import { fmtLen, fmtRel, useInfo } from '@/lib/info';
import { glowOf, listenItems, logDwell, markSeen } from '@/lib/listen';
import { BIG3, PLATIDX, platUrl } from '@/lib/plat';
import { prefetchPrev, prevFor, pvLong, pvStop, setPvLong } from '@/lib/preview';
import { ANON, S, acct, cmN, inLater, likeN, liked, logged, mosHasRev, myReview, revSong, shN, songReviews, tileN, useStore, type Review } from '@/lib/store';
import { F } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { UI, lockPager, nav, useUI } from '@/lib/ui';
import { artAt, numS, rnum } from '@/lib/util';

// Listen, as in the home-screen app: swipe up through tiles. Each cover fills the screen and glows while its preview plays (the
// 15 seconds its reviewer picked, or the whole 30); a tap pauses it and a double tap likes. Who logged it and their stars (in a
// flat line) sit at the top, the song's name above the cover and the review under it. Just off the cover's top corners: the i on the
// left, the only way to turn the cover over (a tap on it pauses), showing the rating graph and the details, and the ear on the
// right, which drops your apps in a slim strip under it, never over like, comment and share. Those run up from the cover's
// bottom-right corner, listen later and tile up from its bottom-left; 15s / 30s is top right. The tiles come from Home (with its
// filters), or your mosaic.

const MaskedView = MaskedViewBase as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>;

const BG = '#050507';
const BEAD = 33;
const GAP = 5;
const STARS_W = 158;
// the ear's apps: a slim strip under it, its gap from the ear (and from like, comment and share), its width and inner padding
const EAR_GAP = 6;
const STRIP_W = 26;
const STRIP_PAD = 4;
const VIEW = { itemVisiblePercentThreshold: 60 };
const CLIP = 15;

type Note = { track: string; none: boolean };
type Live = { id: number; has: boolean; st: number; end: number; seek: number | null; jump: number };

function windowFor(r: Review, long: boolean) {
  const c = r.type === 'Song' && r.clip != null ? r.clip : 0;
  return long ? { st: 0, end: 0 } : { st: c, end: c + CLIP };
}

export function ListenPage({ active }: { active: boolean }) {
  const insets = useSafeAreaInsets();
  const { width: W, height: screenH } = useWindowDimensions();
  useStore();
  useUI();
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
  const [live] = useState<{ now: Live; want: boolean; pick?: ReturnType<typeof setTimeout>; dw: { r?: Review; t: number; hid: number; hs: number } }>(() => ({
    now: { id: -1, has: false, st: 0, end: 0, seek: null, jump: 0 },
    want: false,
    dw: { t: 0, hid: 0, hs: 0 },
  }));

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

  // opening Listen: fill it afresh (a new order each time), from Home or from your mosaic
  const dwEnd = useCallback(() => {
    const d = live.dw;
    if (!d.r) return;
    const now = Date.now();
    logDwell(d.r, now - d.t - d.hid - (d.hs ? now - d.hs : 0));
    d.r = undefined;
  }, [live]);
  useEffect(() => {
    if (!active) {
      dwEnd();
      return;
    }
    pvStop();
    const l = listenItems(UI.listenSrc);
    UI.listenSrc = 'home';
    prefetchPrev(l.map((r) => ({ ...revSong(r), tracks: r.tracks })));
    setItems(l);
    setCur(0);
    setEar(null);
    setInfo(null);
    list.current?.scrollToOffset({ offset: 0, animated: false });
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
    prevFor({ ...revSong(r), tracks: r.tracks }).then((p) => {
      if (gone) return;
      setNotes((m) => ({ ...m, [r.id]: { track: r.type === 'Album' ? p.track : '', none: !p.url } }));
      if (!p.url) return;
      const w = windowFor(r, pvLong());
      L.st = w.st;
      L.end = w.end;
      L.seek = w.st > 0 ? w.st : null;
      L.has = true;
      player.replace({ uri: p.url });
      if (L.seek == null && live.want) player.play();
    });
    const next = items[cur + 1];
    if (next) prevFor({ ...revSong(next), tracks: next.tracks });
    return () => {
      gone = true;
      clearTimeout(seen);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, cur, active]);

  // only plays while Listen is showing, the app is open, and it hasn't been paused with a tap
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

  // the swipe between pages holds off while a cover is turned over or the ear's apps are out
  useEffect(() => {
    const on = info != null || ear != null;
    if (on) lockPager(true);
    return () => {
      if (on) lockPager(false);
    };
  }, [info, ear]);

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

  // a tap on the slide pauses or plays it (or puts away the apps); a double tap likes, with a heart where you tapped
  const tap = useRef({ t: 0, tm: null as ReturnType<typeof setTimeout> | null });
  const [heart, setHeart] = useState<{ x: number; y: number; k: number } | null>(null);
  const onTap = useCallback(
    (i: number, e: GestureResponderEvent) => {
      if (i !== cur) return;
      const now = Date.now(),
        x = e.nativeEvent.pageX,
        y = e.nativeEvent.pageY;
      const r = items?.[i];
      if (now - tap.current.t < 280) {
        if (tap.current.tm) clearTimeout(tap.current.tm);
        tap.current.t = 0;
        if (r && S.social) {
          api.toggleLike(r.id, 'on');
          setHeart({ x, y, k: now });
        }
        return;
      }
      tap.current.t = now;
      tap.current.tm = setTimeout(() => {
        if (ear != null) {
          setEar(null);
          return;
        }
        // the cover only turns with the i, never with a tap; a tap still pauses or plays
        if (live.now.has) setHeld((h) => !h);
      }, 280);
    },
    [cur, ear, live, items],
  );

  const flipLength = useCallback(() => {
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
              active={index === cur}
              held={index === cur && held}
              progress={index === cur ? progress : null}
              note={notes[item.id]}
              earOpen={ear === item.id}
              infoOpen={info === item.id}
              playing={active && awake && !sheet && index === cur && !held && !!notes[item.id] && !notes[item.id].none}
              onTap={onTap}
              onEar={(id) => setEar((e) => (e === id ? null : id))}
              onInfo={(id) => setInfo((x) => (x === id ? null : id))}
              onSheet={(kind, r) => setSheet({ kind, r })}
            />
          )}
          extraData={`${cur}|${held}|${ear}|${info}|${Object.keys(notes).length}|${cw}|${S.mut}|${active}|${awake}|${!!sheet}`}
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
          scrollEnabled={info == null}
        />
      )}

      {items?.length ? (
        <>
          <View style={[s.lenWrap, { top: insets.top + 12 }]}>
            <Pressable onPress={flipLength} accessibilityRole="button" accessibilityLabel="Preview length" accessibilityState={{ selected: long }} hitSlop={6}>
              <Glass style={s.len} tint={long ? 'rgba(255,99,173,0.38)' : undefined}>
                <Text style={s.lenText}>{long ? '30s' : '15s'}</Text>
              </Glass>
            </Pressable>
          </View>
          <Animated.Text style={[s.hint, { bottom: bottom + 4, opacity: hint }]} pointerEvents="none">
            Swipe up for the next one
          </Animated.Text>
        </>
      ) : null}
      {heart ? <Heart key={heart.k} x={heart.x} y={heart.y} onDone={() => setHeart(null)} /> : null}
      {sheet ? <Sheet kind={sheet.kind} r={sheet.r} onClose={() => setSheet(null)} /> : null}
    </View>
  );
}

type SlideProps = {
  r: Review;
  i: number;
  W: number;
  H: number;
  cw: number;
  active: boolean;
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

const SlideView = memo(function SlideView({ r, i, W, H, cw, active, held, progress, note, earOpen, infoOpen, playing, onTap, onEar, onInfo, onSheet }: SlideProps) {
  useStore();
  const gl = glowOf(r.rating);
  const gh = 3 * BEAD + 2 * GAP;
  // the room between the ear and like, comment and share, for the ear's apps
  const room = cw - gh - BEAD - 2 * EAR_GAP;
  const song = revSong(r);
  const mine = myReview(song);
  const an = r.user === ANON;
  return (
    <Pressable onPress={(e) => onTap(i, e)} style={{ width: W, height: H, overflow: 'hidden', backgroundColor: BG }} accessibilityLabel={`${r.title} by ${r.artist}`} accessibilityHint={held ? 'Plays the preview' : 'Pauses the preview'}>
      <Image source={{ uri: artAt(r.art, 100) }} style={[StyleSheet.absoluteFill, { opacity: 0.62 + 0.2 * gl, transform: [{ scale: 1.12 }] }]} contentFit="cover" blurRadius={40} />
      <Shade W={W} H={H} />

      {/* the cover sits in the very middle of the screen: who logged it, the stars and the name stack up from its top edge, and
          the rest hangs down from its bottom edge */}
      <View style={s.inner}>
        <View style={s.above}>
        <Pressable style={s.by} onPress={() => !an && nav.user(r.user, S.user)} disabled={an}>
          <Avatar a={an ? null : acct(r.user)} size={22} />
          <Text style={s.byName} numberOfLines={1}>
            {an ? 'Anonymous' : r.user}
          </Text>
        </Pressable>

        <View style={s.rate} accessibilityLabel={`Rated ${r.rating.toFixed(1)} out of 5`}>
          <View style={s.rateSide} />
          <StarBar value={r.rating} width={STARS_W} color="#fff" empty="rgba(255,255,255,0.2)" />
          <View style={s.rateSide}>
            <Text style={s.rateNum}>{r.rating.toFixed(1)}</Text>
          </View>
        </View>

        <Text style={s.title} numberOfLines={2} onPress={() => nav.song(song)} suppressHighlighting>
          {r.title}
        </Text>
        <Text style={s.artist} numberOfLines={1}>
          {r.artist}
          {r.type === 'Album' ? ' · Album' : ''}
        </Text>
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
                <Act icon={inLater(song) ? 'bookmark.fill' : 'bookmark'} label={inLater(song) ? 'Remove from listen later' : 'Listen later'} onPress={() => api.toggleLater(song)} />
              ) : null}
              {S.user && S.mosOK ? (
                <Act icon="square.grid.2x2" on={mosHasRev(r.id)} label={mosHasRev(r.id) ? 'Tiled: take this review out of your mosaic' : 'Tile this review'} count={tileN(r.id)} onPress={() => api.tileToggle(song, r.id)} />
              ) : null}
            </View>
          </View>

          <View style={{ width: cw, height: cw }}>
            <Glow art={r.art} cw={cw} gl={gl} breathe={active && !held} />
            <Flip
              on={infoOpen}
              tap={false}
              radius={10}
              style={{ width: cw, height: cw }}
              front={<Image source={{ uri: artAt(r.art, 600) }} style={[s.cover, { width: cw, height: cw }]} contentFit="cover" transition={160} />}
              back={<Back r={r} cw={cw} />}
            />
            {held && !infoOpen ? (
              <View style={s.paused} pointerEvents="none">
                <View style={s.playDot}>
                  <SymbolView name="play.fill" size={26} tintColor="#fff" />
                </View>
              </View>
            ) : null}
          </View>

          <View style={s.gutter}>
            <View style={s.colRight}>
              {S.social ? (
                <>
                  <Act icon={liked(r.id) ? 'heart.fill' : 'heart'} pink={liked(r.id)} label="Like" count={likeN(r.id)} onPress={() => api.toggleLike(r.id)} />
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

        {/* Logged or Not logged, with the pencil to edit your review */}
        <View style={s.logged}>
          <View style={[s.dot, { backgroundColor: mine ? '#ff63ad' : '#55545c' }]} />
          <Text style={s.loggedT}>{mine ? 'Logged' : 'Not logged'}</Text>
          {mine ? (
            <Pressable onPress={() => nav.log({ id: mine.id })} hitSlop={8} accessibilityLabel="Edit your review">
              <SymbolView name="pencil" size={13} weight="light" tintColor="#fff" />
            </Pressable>
          ) : null}
        </View>

        {r.text ? (
          <View style={{ width: Math.min(440, W - 40), marginTop: 10 }}>
            <ReviewWords text={'“' + r.text + '”'} rename={r.rename} style={s.quote} lines={3} />
          </View>
        ) : null}
        {note?.track ? <Text style={s.small}>Playing “{note.track}”</Text> : null}
        {note?.none ? <Text style={s.small}>No preview for this one</Text> : null}
        </View>
      </View>
    </Pressable>
  );
});

// the back of Listen's cover: the same rating graph as a song's page, sized to the cover, then the details
function Back({ r, cw }: { r: Review; cw: number }) {
  const s0 = revSong(r);
  const o = useInfo(s0) || {};
  const rs = songReviews(s0);
  const rows: [string, string, boolean][] =
    r.type === 'Album'
      ? [
          ['Released', fmtRel(o), !!o.busy],
          ['From', o.loc || '', !!o.locBusy],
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
      <View style={{ flex: 1, padding: 12, justifyContent: 'center' }}>
        <Text style={s.backH}>
          {avg ? avg.toFixed(2) : '–'} <Text style={s.backS}>avg of {rs.length}</Text>
        </Text>
        <RatingCurve rs={rs} height={Math.round(cw * 0.3)} ink="#fff" lock />
        {rows.map(([k, v, w]) => (
          <View key={k} style={{ flexDirection: 'row', gap: 6, marginTop: 3 }}>
            <Text style={s.backK}>{k}</Text>
            <Text style={[s.backV, !v && { opacity: 0.5 }]} numberOfLines={1}>
              {v || (w ? '…' : '—')}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

// comments and the share tray, in a sheet over Listen
function Sheet({ kind, r, onClose }: { kind: 'cm' | 'share'; r: Review; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  useStore();
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 14 }]}>
        <View style={s.sheetHead}>
          <Text style={s.sheetH}>{kind === 'cm' ? 'Comments' : 'Share'}</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
            <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 24 }}>×</Text>
          </Pressable>
        </View>
        <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
          {kind === 'cm' ? (cmN(r.id) || S.user ? <Comments r={r} /> : null) : <ShareTray r={r} />}
        </ScrollView>
      </View>
    </Modal>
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
      <LinearGradient colors={['rgba(5,5,7,0.15)', 'rgba(5,5,7,0.5)']} style={StyleSheet.absoluteFill} pointerEvents="none" />
    </>
  );
}

// the cover's glow: its own artwork, blurred and spread past every edge; wider and brighter the higher the stars, breathing while it plays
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
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: -pad, top: -pad, width: size, height: size, transform: [{ scale }] }}>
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
        <Image source={{ uri: artAt(art, 100) }} style={[StyleSheet.absoluteFill, { opacity: 0.95 }]} contentFit="cover" blurRadius={28 * (1 + 0.35 * gl)} />
      </MaskedView>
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
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={3}>
      <Glass style={s.bead} tint={on ? 'rgba(255,255,255,0.18)' : undefined}>
        {children}
      </Glass>
    </Pressable>
  );
}
// like, comment, share, listen later and tile, with their counts on a little white pill at the corner
function Act({ icon, label, count, onPress, on, pink }: { icon: SymbolViewProps['name']; label: string; count?: number; onPress: () => void; on?: boolean; pink?: boolean }) {
  const n = count ? numS(count) : '';
  return (
    <View>
      <Bead label={n ? `${label}: ${n}` : label} onPress={onPress} on={on}>
        <SymbolView name={icon} size={17} weight="regular" tintColor={pink || on ? '#ff63ad' : '#fff'} />
      </Bead>
      {n ? (
        <View style={s.badge} pointerEvents="none">
          <Text style={s.badgeText}>{n}</Text>
        </View>
      ) : null}
    </View>
  );
}

// the ear: a tap drops your apps (or the big three, if you haven't picked any) in a slim strip straight down under it, sized to fit
// in the room above like, comment and share so they stay put
function Ear({ r, open, room, playing, onPress }: { r: Review; open: boolean; room: number; playing: boolean; onPress: () => void }) {
  const ids = S.platOK && S.plats.length ? S.plats : BIG3;
  return (
    <View style={s.ear}>
      <Bead label={open ? 'Hide your apps' : 'Listen on your apps'} onPress={onPress} on={open}>
        <View style={s.earIn}>
          <EarIcon size={21} state={playing ? 'playing' : 'idle'} />
          <SymbolView name="chevron.down" size={7} weight="bold" tintColor="#fff" style={open ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </View>
      </Bead>
      {open ? <AppStrip ids={ids} r={r} room={room} /> : null}
    </View>
  );
}
function AppStrip({ ids, r, room }: { ids: string[]; r: Review; room: number }) {
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(t, { toValue: 1, duration: 340, easing: Easing.bezier(0.2, 0.7, 0.2, 1), useNativeDriver: true }).start();
  }, [t]);
  const step = Math.max(18, Math.min(26, Math.floor((room - 2 * STRIP_PAD) / Math.max(1, ids.length))));
  const logo = Math.min(15, step - 7);
  return (
    <Animated.View
      style={[
        s.strip,
        { height: ids.length * step + 2 * STRIP_PAD, opacity: t, transform: [{ scaleY: t.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }) }] },
      ]}>
      {ids.map((id, i) => {
        const a = 0.25 + 0.12 * i;
        const p = PLATIDX[id];
        return (
          <Animated.View key={id} style={{ height: step, opacity: t.interpolate({ inputRange: [a, Math.min(1, a + 0.4)], outputRange: [0, 1], extrapolate: 'clamp' }) }}>
            <Pressable
              onPress={() => Linking.openURL(platUrl(id, r)).catch(() => {})}
              accessibilityRole="link"
              accessibilityLabel={`Listen on ${p ? p.name : id}`}
              hitSlop={{ left: 8, right: 8 }}
              style={s.appHit}>
              <PlatLogo id={id} size={logo} color={p && (p.ink || p.dark) ? '#fff' : undefined} />
            </Pressable>
          </Animated.View>
        );
      })}
    </Animated.View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: BG },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 30, gap: 14 },
  noteText: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.72)', textAlign: 'center' },
  inner: { flex: 1 },
  above: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  below: { flex: 1, alignItems: 'center', justifyContent: 'flex-start' },
  by: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '80%' },
  byName: { fontFamily: F.bold, fontSize: 14, color: '#fff' },
  rate: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', marginTop: 10 },
  rateSide: { flex: 1, alignItems: 'flex-start' },
  rateNum: { fontFamily: F.bold, fontSize: 21, color: '#fff', marginLeft: 18 },
  title: { fontFamily: F.semibold, fontSize: 22, lineHeight: 27, color: '#fff', textAlign: 'center', marginTop: 12, paddingHorizontal: 24 },
  artist: { fontFamily: F.regular, fontSize: 15, lineHeight: 20, color: 'rgba(255,255,255,0.75)', textAlign: 'center', marginTop: 3, marginBottom: 18, paddingHorizontal: 24 },
  coverRow: { flexDirection: 'row', alignSelf: 'stretch' },
  gutter: { flex: 1 },
  cover: { borderRadius: 10 },
  paused: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  playDot: { padding: 20, borderRadius: 40, backgroundColor: 'rgba(0,0,0,0.5)' },
  colRight: { position: 'absolute', left: 10, bottom: 0, gap: GAP },
  colLeft: { position: 'absolute', right: 10, bottom: 0, gap: GAP },
  infoAt: { position: 'absolute', right: 10, top: 0 },
  ear: { position: 'absolute', left: 10, top: 0, width: BEAD, alignItems: 'center', zIndex: 5 },
  earIn: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  bead: { width: BEAD, height: BEAD, borderRadius: BEAD / 2, alignItems: 'center', justifyContent: 'center' },
  flat: { backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 0.6, borderColor: 'rgba(255,255,255,0.22)' },
  badge: { position: 'absolute', top: -4, right: -6, minWidth: 16, height: 16, paddingHorizontal: 4, borderRadius: 8, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: F.semibold, fontSize: 9.5, color: '#111' },
  strip: {
    position: 'absolute',
    top: BEAD + EAR_GAP,
    left: (BEAD - STRIP_W) / 2,
    width: STRIP_W,
    paddingVertical: STRIP_PAD,
    borderRadius: STRIP_W / 2,
    backgroundColor: 'rgba(12,11,15,0.38)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.28)',
    transformOrigin: 'top',
  },
  appHit: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 3, marginTop: 14, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)', overflow: 'hidden' },
  barFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#fff', borderRadius: 2 },
  logged: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  loggedT: { fontFamily: F.semibold, fontSize: 12, color: 'rgba(255,255,255,0.85)' },
  quote: { fontFamily: F.regular, fontSize: 16, lineHeight: 22, color: 'rgba(255,255,255,0.92)', textAlign: 'center' },
  small: { fontFamily: F.regular, fontSize: 12.5, color: 'rgba(255,255,255,0.6)', marginTop: 6, textAlign: 'center' },
  lenWrap: { position: 'absolute', right: 16 },
  len: { height: 34, paddingHorizontal: 14, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  lenText: { fontFamily: F.semibold, fontSize: 13, color: '#fff', fontVariant: ['tabular-nums'] },
  hint: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontFamily: F.regular, fontSize: 12, color: 'rgba(255,255,255,0.65)' },
  backH: { fontFamily: F.bold, fontSize: 18, color: '#fff', marginBottom: 4 },
  backS: { fontFamily: F.regular, fontSize: 11, color: 'rgba(255,255,255,0.7)' },
  backK: { fontFamily: F.medium, fontSize: 10.5, color: 'rgba(255,255,255,0.7)', width: 56 },
  backV: { fontFamily: F.semibold, fontSize: 11, color: '#fff', flex: 1 },
  sheet: { backgroundColor: '#1b1a1f', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingTop: 14 },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  sheetH: { fontFamily: F.bold, fontSize: 17, color: '#fff' },
});
