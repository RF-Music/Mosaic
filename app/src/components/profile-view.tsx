import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView } from 'expo-symbols';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  FlatList,
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, BackLink, Btn, Empty, Meta } from '@/components/bits';
import { Pick } from '@/components/home-tools';
import { AnonIcon, LaterIcon, LikedIcon, MosaicIcon, ReviewsIcon } from '@/components/icons';
import { LaterGrid } from '@/components/later-grid';
import { MoonFace } from '@/components/moon-face';
import { MosaicGrid } from '@/components/mosaic-grid';
import { useChrome } from '@/components/page';
import { PopIn, Press } from '@/components/press';
import { ReviewCard } from '@/components/review-card';
import { ScrollThrough } from '@/components/scroll-through';
import { Sheet } from '@/components/sheet';
import { TOP_H } from '@/components/top-bar';
import * as api from '@/lib/api';
import { findReviews, usePlaces } from '@/lib/find';
import { Motion, knock, tick } from '@/lib/motion';
import { useHideOnScroll } from '@/lib/scroll';
import { moonAge, moonName } from '@/lib/moon';
import { S, acct, followersOf, isFol, likeN, likedRevs, mosOf, mosOpen, mosRevealDay, mosRevealMoon, sortRevs, useSel, useStore, useStoreOn, MOSN, type Review } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';
import { P, UI, lockPager, nav, useShowing, useUISel } from '@/lib/ui';
import { monthName, numS, okPic, pl } from '@/lib/util';

// Someone's profile (or your own), set out like TikTok's: who they are at the top, and under that a row of small icons, one for each of
// their pages, which sit side by side: tap one, or swipe across. Yours are your reviews, the month's mosaic, what you've saved to listen
// to later, the reviews you've liked and the ones you posted anonymously. Someone else's has just their reviews and their mosaic: the
// other three are only ever shown to the person they belong to.
// Each page is a list of its own, and the top part lies over them all, going up with whichever is showing until the icons reach the top
// of the screen, where they stay.
type Key = 'rev' | 'mos' | 'later' | 'likes' | 'anon';
const TITLE: Record<Key, string> = { rev: 'Reviews', mos: 'Mosaic', later: 'Listen later', likes: 'Liked reviews', anon: 'Anonymous reviews' };
const TABS = 42;
type Lister = { to: (y: number, animated: boolean) => void };
// what a page needs to know about the top part, and to tell it. top: the room to leave for it; tall: at least how tall to be, so there's
// always enough to scroll it up out of the way; start: how far down to start, level with the page beside it; rest: it's stopped scrolling
type Frame = {
  top: number;
  bottom: number;
  tall: number;
  ys: Record<Key, Animated.Value>;
  start: () => number;
  at: (k: Key, y: number) => boolean;
  rest: () => void;
  list: (k: Key, l: Lister | null) => void;
};

export const ProfileView = memo(function ProfileView({ name, own }: { name: string; own: boolean }) {
  const { t } = useTheme();
  const c = useChrome();
  const insets = useSafeAreaInsets();
  const { width: W, height: SH } = useWindowDimensions();
  // how tall each page is: all of the screen
  const [H, setH] = useState(SH);
  const showing = useShowing();
  const here = useSel(() => !!acct(name));
  const which = useSel(() => ['rev', S.mosOK && 'mos', own && S.laterOK && 'later', own && S.social && 'likes', own && 'anon'].filter(Boolean).join());
  const keys = useMemo(() => which.split(',') as Key[], [which]);

  // the page that's showing, and the ones that have been drawn (the ones either side are got ready once things settle)
  const [at, setAt] = useState(0);
  const [seen, setSeen] = useState<Partial<Record<Key, boolean>>>({ rev: true });
  const now = useRef(0);
  // the one you've tapped, while it's on its way there; and whether a swipe's under way
  const jump = useRef<number | null>(null);
  const going = useRef(false);
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const [x] = useState(() => new Animated.Value(0));

  // how far down each page is, and its list
  const [ys] = useState<Record<Key, Animated.Value>>(() => ({
    rev: new Animated.Value(0),
    mos: new Animated.Value(0),
    later: new Animated.Value(0),
    likes: new Animated.Value(0),
    anon: new Animated.Value(0),
  }));
  const down = useRef<Record<Key, number>>({ rev: 0, mos: 0, later: 0, likes: 0, anon: 0 });
  const been = useRef<Partial<Record<Key, boolean>>>({});
  const lists = useRef<Partial<Record<Key, Lister | null>>>({});

  // the top part's height (measured as soon as it's laid out), and how far it goes up before the icons stop, right under the top bar (or
  // in its place, once that's tucked away)
  const [boxH, setBoxH] = useState(own ? 180 : 214);
  const roll = boxH + c.top - insets.top - TOP_H;
  const cur = keys[Math.min(at, keys.length - 1)];
  const lift = useMemo(() => {
    const y = ys[cur],
      past = Animated.subtract(y, Animated.add(Animated.multiply(UI.hide, TOP_H), roll)).interpolate({
        inputRange: [0, 1],
        outputRange: [0, 1],
        extrapolateLeft: 'clamp',
        extrapolateRight: 'extend',
      });
    return {
      y: Animated.multiply(Animated.subtract(y, past), -1),
      // (once they've stopped, nothing shows through above them)
      stuck: Animated.subtract(y, roll).interpolate({ inputRange: [-6, 0], outputRange: [0, 1], extrapolate: 'clamp' }),
    };
  }, [ys, cur, roll]);

  // before another page comes across: every page that isn't showing is brought level with the one that is, so the top part doesn't move
  // as they change over. While the box is in sight they all sit exactly as far down; once it's gone, each keeps its own place, or starts
  // at its top, right under the icons, if you haven't been down it yet
  const stop = () => roll + (UI.tucked ? TOP_H : 0);
  const level = () => {
    const k0 = keys[now.current],
      a = Math.max(0, down.current[k0]),
      lim = stop();
    keys.forEach((k) => {
      const o = down.current[k],
        to = Math.min(a, lim);
      if (k === k0 || Math.abs(o - to) < 0.5 || (a >= lim && been.current[k] && o >= lim)) return;
      down.current[k] = to;
      // (one that hasn't been drawn yet starts there)
      if (lists.current[k]) lists.current[k]!.to(to, false);
      else ys[k].setValue(to);
    });
  };
  const draw = (...l: number[]) =>
    setSeen((s) => (l.every((i) => !keys[i] || s[keys[i]]) ? s : { ...s, ...Object.fromEntries(l.filter((i) => keys[i]).map((i) => [keys[i], true])) }));
  const show = (i: number) => {
    now.current = i;
    setAt(i);
    draw(i);
  };
  useEffect(() => {
    if (!showing) return;
    const tm = setTimeout(() => draw(at - 1, at + 1), 420);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, showing, which]);

  const go = (i: number) => {
    if (i === now.current) return lists.current[keys[i]]?.to(Math.min(Math.max(0, down.current[keys[i]]), stop()), true);
    tick();
    level();
    jump.current = i;
    show(i);
    pager.current?.scrollTo({ x: i * W, animated: !Motion.calm });
  };

  // tapping Profile while you're on it goes back to the top
  const top = useUISel(() => UI.profTop);
  useEffect(() => {
    if (own && top) lists.current[keys[now.current]]?.to(0, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [own, top]);
  // your profile opens on your reviews again next time, once you've gone to another of the five
  const away = useUISel(() => own && UI.page !== P.profile);
  useEffect(() => {
    if (!away) return;
    const tm = setTimeout(() => {
      if (!now.current) return;
      level();
      jump.current = 0;
      show(0);
      pager.current?.scrollTo({ x: 0, animated: false });
    }, 400);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [away]);
  // past the first of yours, a swipe is only ever between these pages: from the first, swiping back goes to the day's page
  const held = own && showing && at > 0;
  useEffect(() => {
    if (!held) return;
    lockPager(true);
    return () => lockPager(false);
  }, [held]);

  const slide = useMemo(
    () =>
      // (what it reads, it reads as it's swiped, never as it's drawn)
      // eslint-disable-next-line react-hooks/refs
      Animated.event([{ nativeEvent: { contentOffset: { x } } }], {
        useNativeDriver: true,
        listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
          const p = e.nativeEvent.contentOffset.x / W,
            i = Math.max(0, Math.min(keys.length - 1, Math.round(p)));
          // (just setting off: the pages it could be going to are drawn, and level with this one)
          const off = Math.abs(p - Math.round(p)) > 0.004;
          if (off && !going.current) {
            level();
            draw(now.current - 1, now.current + 1);
          }
          going.current = off;
          // (on its way to one you tapped, it goes past the ones between)
          if (jump.current != null) {
            if (i === jump.current) jump.current = null;
            return;
          }
          if (i !== now.current) show(i);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [x, keys, W],
  );

  const frame: Frame = {
    top: c.top + boxH + (keys.length > 1 ? TABS : 0) + 14,
    bottom: c.bottom,
    tall: H + roll + TOP_H,
    ys,
    start: () => Math.min(Math.max(0, down.current[keys[now.current]]), stop()),
    at: (k, y) => {
      down.current[k] = y;
      if (keys[now.current] !== k) return false;
      been.current[k] = y > stop() + 40;
      return true;
    },
    rest: level,
    list: (k, l) => {
      lists.current[k] = l;
    },
  };

  if (!here) return <Empty>That profile isn’t here any more.</Empty>;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }} onLayout={(e) => setH(Math.round(e.nativeEvent.layout.height))}>
      <Animated.ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        bounces={false}
        nestedScrollEnabled
        overScrollMode="never"
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={slide}
        onScrollBeginDrag={() => {
          jump.current = null;
          Keyboard.dismiss();
        }}
        style={{ flex: 1 }}>
        {keys.map((k) => (
          <View key={k} style={{ width: W, height: H }}>
            {!seen[k] ? null : k === 'rev' ? (
              <RevPage name={name} own={own} f={frame} />
            ) : k === 'mos' ? (
              <PlainPage k="mos" f={frame}>
                <MosaicBlock name={name} own={own} size={W - 28} />
              </PlainPage>
            ) : k === 'later' ? (
              <PlainPage k="later" f={frame}>
                <LaterGrid size={W - 28} />
              </PlainPage>
            ) : (
              <MinePage k={k} f={frame} />
            )}
          </View>
        ))}
      </Animated.ScrollView>

      {/* who they are, and the icons, over the top of them all. Only what can be tapped takes a touch: a finger anywhere else here scrolls or
          swipes the page underneath */}
      <Animated.View pointerEvents="box-none" style={[st.over, { transform: [{ translateY: lift.y }] }]}>
        <View pointerEvents="box-none" style={{ paddingTop: c.top }}>
          <View pointerEvents="box-none" style={{ paddingHorizontal: 12, paddingBottom: 6 }} onLayout={(e) => setBoxH(Math.round(e.nativeEvent.layout.height))}>
            {!own ? <BackLink /> : null}
            <ProfileBox name={name} own={own} />
          </View>
        </View>
        <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: boxH - 2, height: c.top + 2, backgroundColor: t.bg, opacity: lift.stuck }} />
        {keys.length > 1 ? <Tabs keys={keys} at={at} x={x} width={W} go={go} /> : null}
      </Animated.View>
    </View>
  );
});

// the row of icons, with a line under the page that's showing: it follows your finger across as you swipe
function Tabs({ keys, at, x, width, go }: { keys: Key[]; at: number; x: Animated.Value; width: number; go: (i: number) => void }) {
  const { t } = useTheme();
  const w = width / keys.length,
    last = keys.length - 1;
  return (
    <View style={[st.tabs, { backgroundColor: t.bg, borderBottomColor: t.dark ? 'rgba(255,255,255,0.13)' : 'rgba(0,0,0,0.12)' }]} accessibilityRole="tablist">
      {keys.map((k, i) => {
        const o = { size: 21, weight: 1.5, color: i === at ? t.ink : t.soft };
        return (
          <Press key={k} onPress={() => go(i)} give={0.86} box={{ flex: 1 }} style={st.tab} accessibilityRole="tab" accessibilityState={{ selected: i === at }} accessibilityLabel={TITLE[k]}>
            {k === 'rev' ? <ReviewsIcon {...o} /> : k === 'mos' ? <MosaicIcon {...o} /> : k === 'later' ? <LaterIcon {...o} /> : k === 'likes' ? <LikedIcon {...o} /> : <AnonIcon {...o} />}
          </Press>
        );
      })}
      <Animated.View pointerEvents="none" style={[st.lineAt, { width: w, transform: [{ translateX: x.interpolate({ inputRange: [0, width * last], outputRange: [0, w * last], extrapolate: 'clamp' }) }] }]}>
        <LinearGradient colors={['#ff63ad', '#8b6cff']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={st.line} />
      </Animated.View>
    </View>
  );
}

// how a page's list goes along with the top part. to: scrolls it; more: anything else that wants to know how far down it is
function useFrame(k: Key, f: Frame, to: Lister['to'], more?: (y: number) => void) {
  const bars = useHideOnScroll();
  const at = useRef(f.at),
    rest = useRef(f.rest),
    list = useRef(f.list),
    move = useRef(to);
  useEffect(() => {
    at.current = f.at;
    rest.current = f.rest;
  });
  const [start] = useState(f.start);
  const y = f.ys[k];
  useEffect(() => {
    const on = list.current;
    on(k, { to: (n, animated) => move.current(n, animated) });
    if (start) y.setValue(start);
    at.current(k, start);
    // (told again once it's laid out, in case it wasn't tall enough yet to start that far down)
    const later = start ? requestAnimationFrame(() => move.current(start, false)) : 0;
    return () => {
      cancelAnimationFrame(later);
      on(k, null);
    };
  }, [k, start, y]);
  const onScroll = useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs
      Animated.event([{ nativeEvent: { contentOffset: { y } } }], {
        useNativeDriver: true,
        listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
          const n = e.nativeEvent.contentOffset.y;
          more?.(n);
          // (one being brought level with another off to the side doesn't move the bars)
          if (at.current(k, n)) bars(e);
        },
      }),
    [k, y, bars, more],
  );
  // (the pages either side come level as soon as this one's still, so they're ready before a swipe starts)
  const still = useCallback(() => rest.current(), []);
  return {
    onScroll,
    onScrollEndDrag: still,
    onMomentumScrollEnd: still,
    scrollEventThrottle: 16,
    contentOffset: { x: 0, y: start },
    style: { flex: 1 },
    pad: { paddingTop: f.top, paddingBottom: f.bottom, minHeight: f.tall },
    keyboardShouldPersistTaps: 'handled' as const,
  };
}

// their reviews (anonymous ones never show here, not even on your own: they've a page to themselves), in the order you pick on your own,
// with a magnifying glass to search them by what they felt, the artist, the song or where the artist is from
function RevPage({ name, own, f }: { name: string; own: boolean; f: Frame }) {
  const v = useStoreOn(useShowing());
  const insets = useSafeAreaInsets();
  const { height: SH } = useWindowDimensions();
  // how far down the list is scrolled, and where the search row sits in it
  const offY = useRef(0);
  const findY = useRef(0);
  const track = useCallback((y: number) => {
    offY.current = y;
  }, []);
  const list = useRef<FlatList<Review>>(null);
  const { pad, ...io } = useFrame('rev', f, (offset, animated) => list.current?.scrollToOffset({ offset, animated }), track);
  // the search box is open: room under the list, so the box can stay in the middle however few reviews match
  const [finding, setFinding] = useState(false);
  const [pq, setPq] = useState('');
  const [sort, setSort] = useState<'new' | 'top' | 'hot'>('new');

  // the search box opens: once the keyboard's coming up, the list moves so the box sits in the middle of what's left of the screen
  // above it (under the top bar if that's showing), ready to type into
  const head = f.top;
  const centreFind = useCallback(() => {
    const go = (kbTop: number) => {
      const at = head + findY.current + FIND / 2;
      // scrolling down tucks the top bar away; scrolling up (or near the top) brings it back
      let to = at - (insets.top + TABS + kbTop) / 2;
      if (to <= offY.current || to < 60) to = at - (insets.top + TOP_H + TABS + kbTop) / 2;
      list.current?.scrollToOffset({ offset: Math.max(0, to), animated: true });
    };
    // (the keyboard's already up: a frame's wait, so the room under the list is there first)
    const m = Keyboard.metrics();
    if (m) return void requestAnimationFrame(() => go(m.screenY));
    let done = false;
    const sub = Keyboard.addListener('keyboardWillShow', (e) => {
      if (done) return;
      done = true;
      sub.remove();
      go(e.endCoordinates.screenY);
    });
    setTimeout(() => {
      if (done) return;
      done = true;
      sub.remove();
      go(SH);
    }, 900);
  }, [head, insets.top, SH]);
  const onFind = useCallback(
    (on: boolean) => {
      setFinding(on);
      if (on) centreFind();
    },
    [centreFind],
  );

  const all = S.reviews.filter((r) => r.user === name && !r.anon);
  const places = usePlaces(all, finding);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const items = useMemo(() => sortRevs(pq ? findReviews(all, pq) : all.slice(), sort), [v, name, pq, sort, places.n]);
  return (
    <Animated.FlatList
      ref={list}
      {...io}
      data={items}
      keyExtractor={revKey}
      renderItem={card}
      ItemSeparatorComponent={Gap}
      initialNumToRender={4}
      windowSize={7}
      contentContainerStyle={[pad, { paddingBottom: f.bottom + (finding ? SH : 0), paddingHorizontal: 12 }]}
      // (a comment being typed stays above the keyboard; the search box looks after itself)
      automaticallyAdjustKeyboardInsets={!finding}
      ListHeaderComponent={
        all.length ? (
          <RevTools
            own={own}
            name={name}
            pq={pq}
            setPq={setPq}
            found={items.length}
            total={all.length}
            looking={places.busy}
            sort={sort}
            setSort={setSort}
            onFind={onFind}
            onY={(y) => (findY.current = y)}
          />
        ) : undefined
      }
      ListEmptyComponent={
        <Empty>
          {pq ? (places.busy ? 'Looking up where these artists are from…' : `No reviews match “${pq}”.`) : own ? "You haven't felt anything yet. Tap + to feel your first song." : 'No reviews from this person yet.'}
        </Empty>
      }
    />
  );
}

// the reviews you've liked, and the ones you posted anonymously: yours to see, and nobody else's
function MinePage({ k, f }: { k: 'likes' | 'anon'; f: Frame }) {
  const v = useStoreOn(useShowing());
  const list = useRef<FlatList<Review>>(null);
  const { pad, ...io } = useFrame(k, f, (offset, animated) => list.current?.scrollToOffset({ offset, animated }));
  const items = useMemo(
    () => (k === 'likes' ? likedRevs() : S.reviews.filter((r) => r.user === S.user && r.anon && !r.via).sort((a, b) => b.id - a.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [v, k],
  );
  return (
    <Animated.FlatList
      ref={list}
      {...io}
      data={items}
      keyExtractor={revKey}
      renderItem={card}
      ItemSeparatorComponent={Gap}
      initialNumToRender={3}
      windowSize={7}
      contentContainerStyle={[pad, { paddingHorizontal: 12 }]}
      automaticallyAdjustKeyboardInsets
      ListHeaderComponent={items.length ? <Meta style={st.note}>{k === 'likes' ? 'Reviews you’ve liked. Only you see this page.' : 'Only you know these are yours.'}</Meta> : undefined}
      ListEmptyComponent={
        <Empty>
          {k === 'likes'
            ? 'Reviews you like will show up here. Double tap a cover on Listen, or tap the heart on a review.'
            : 'You haven’t posted anything anonymously. There’s a switch for it when you feel a song.'}
        </Empty>
      }
    />
  );
}

// a page that isn't a list of reviews: the mosaic, and what you've saved to listen to later
function PlainPage({ k, f, children }: { k: 'mos' | 'later'; f: Frame; children: ReactNode }) {
  const sc = useRef<ComponentRef<typeof ScrollView>>(null);
  const { pad, ...io } = useFrame(k, f, (y, animated) => sc.current?.scrollTo({ y, animated }));
  return (
    <Animated.ScrollView ref={sc} {...io} contentContainerStyle={[pad, { paddingHorizontal: 14 }]}>
      {children}
    </Animated.ScrollView>
  );
}

// (the list's pieces are the same ones every time, so redrawing the page leaves the cards already on it alone)
const revKey = (r: Review) => String(r.id);
const card: ListRenderItem<Review> = ({ item }) => <ReviewCard r={item} />;
function Gap() {
  return <View style={{ height: 14 }} />;
}

// Over someone's reviews, one row: on your own profile the order (Newest) on the left, and in the middle a magnifying glass. Tap it and
// it opens out into a search box across the whole row, with the
// keyboard up, and the page moves so the box sits in the middle of the screen; × folds it back, and so does leaving the box empty.
const FIND = 36;
function RevTools({
  own,
  name,
  pq,
  setPq,
  found,
  total,
  looking,
  sort,
  setSort,
  onFind,
  onY,
}: {
  own: boolean;
  name: string;
  pq: string;
  setPq: (q: string) => void;
  found: number;
  total: number;
  // where some of the artists are from is still being looked up
  looking: boolean;
  sort: 'new' | 'top' | 'hot';
  setSort: (s: 'new' | 'top' | 'hot') => void;
  // the box opening or folding back, and where the row sits
  onFind: (on: boolean) => void;
  onY: (y: number) => void;
}) {
  const { t } = useTheme();
  const [open, setOpenS] = useState(false);
  const setOpen = (on: boolean) => {
    setOpenS(on);
    onFind(on);
  };
  const [rowW, setRowW] = useState(0);
  const [ex] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(ex, { toValue: open ? 1 : 0, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [open, ex]);
  const close = () => {
    setPq('');
    setOpen(false);
    Keyboard.dismiss();
  };
  const whose = own ? 'your' : name + '’s';
  const line = t.dark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.15)';
  const fade = ex.interpolate({ inputRange: [0, 0.5], outputRange: [1, 0], extrapolate: 'clamp' });
  return (
    <View
      style={st.tools}
      onLayout={(e) => {
        setRowW(e.nativeEvent.layout.width);
        onY(e.nativeEvent.layout.y);
      }}>
      {own ? (
        <Animated.View style={[st.toolsSide, { opacity: fade }]} pointerEvents={open ? 'none' : 'auto'}>
          <Pick
            title="Sort"
            opts={[
              ['new', 'Newest'],
              ['top', 'Highest rated'],
              ['hot', 'Most interacted'],
            ]}
            cur={sort}
            set={(x) => setSort(x as 'new' | 'top' | 'hot')}
          />
        </Animated.View>
      ) : null}
      {rowW ? (
        <Animated.View
          style={[
            st.find,
            {
              width: ex.interpolate({ inputRange: [0, 1], outputRange: [FIND, Math.max(FIND, rowW)] }),
              left: ex.interpolate({ inputRange: [0, 1], outputRange: [Math.max(0, (rowW - FIND) / 2), 0] }),
              borderColor: open ? 'rgba(255,99,173,0.7)' : line,
              backgroundColor: t.bg,
              paddingHorizontal: open ? 12 : 0,
            },
          ]}>
          {open ? (
            <>
              <SymbolView name="magnifyingglass" size={14} weight="medium" tintColor={t.soft} />
              <TextInput
                autoFocus
                value={pq}
                onChangeText={setPq}
                placeholder="Feelings, artists, places"
                accessibilityLabel={`Search ${whose} reviews by what was felt, artist or place`}
                placeholderTextColor={t.faint}
                style={[st.searchIn, { color: t.ink }]}
                keyboardAppearance={t.dark ? 'dark' : 'light'}
                autoCorrect={false}
                returnKeyType="search"
                onBlur={() => {
                  if (!pq.trim()) setOpen(false);
                }}
              />
              {pq ? (
                <Text style={{ fontFamily: F.regular, fontSize: 12, color: t.soft }} numberOfLines={1}>
                  {found ? `${found} of ${pl(total, 'review')}` : looking ? 'Looking…' : 'No matches'}
                </Text>
              ) : null}
              <Pressable onPress={close} hitSlop={8} accessibilityLabel="Close the search">
                <SymbolView name="xmark.circle.fill" size={15} tintColor={t.faint} />
              </Pressable>
            </>
          ) : (
            <Pressable onPress={() => setOpen(true)} style={st.findBtn} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Search ${whose} reviews`}>
              <SymbolView name="magnifyingglass" size={15} weight="medium" tintColor={t.ink} />
            </Pressable>
          )}
        </Animated.View>
      ) : null}
    </View>
  );
}

const ProfileBox = memo(function ProfileBox({ name, own }: { name: string; own: boolean }) {
  const { t } = useTheme();
  // (its counts and who follows who are all it keeps an eye on)
  useSel(() => {
    const x = acct(name);
    if (!x) return '';
    let n = 0,
      k = 0;
    S.reviews.forEach((r) => {
      if (r.user !== name || r.anon) return;
      n++;
      const v = likeN(r.id);
      if (v !== Infinity) k += v;
    });
    return [x.pic, x.created, x.following.join(), followersOf(name).join(), n, k, S.user, isFol(name), S.accts.length].join('|');
  });
  const a = acct(name);
  const [zoom, setZoom] = useState(false);
  const [list, setList] = useState<null | 'fl' | 'fg'>(null);
  if (!a) return null;
  const rs = S.reviews.filter((r) => r.user === name && !r.anon),
    lk = rs.reduce((x, r) => {
      const v = likeN(r.id);
      return v === Infinity ? x : x + v;
    }, 0);
  const fgl = a.following.filter((n) => acct(n)),
    fll = followersOf(name);
  const est = a.created ? new Date(a.created).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
  const pic = okPic(a.pic);
  return (
    <View pointerEvents="box-none" style={[st.box, { backgroundColor: t.surface, borderColor: t.line }]}>
      {/* the picture, and beside it the counts in two columns: followers and following, then further across reviews and likes */}
      <View pointerEvents="box-none" style={st.phd}>
        <Press onPress={() => pic && setZoom(true)} disabled={!pic} give={0.94} accessibilityLabel={pic ? 'See the picture bigger' : undefined}>
          <Avatar a={a} size={72} />
        </Press>
        <View pointerEvents="box-none" style={st.stats}>
          <View pointerEvents="box-none" style={st.statCol}>
            <Stat n={fll.length} w="follower" onPress={() => setList('fl')} />
            <Stat n={fgl.length} w="following" many="following" onPress={() => setList('fg')} />
          </View>
          <View pointerEvents="none" style={st.statCol}>
            <Stat n={rs.length} w="review" />
            <Stat n={lk} w="like" />
          </View>
        </View>
      </View>
      {/* under the picture: the name and when they joined, with your pencil or the Follow button at the end */}
      <View pointerEvents="box-none" style={st.who}>
        <View pointerEvents="none" style={{ flex: 1 }}>
          <Text style={[st.name, { color: t.ink }]} numberOfLines={1}>
            {name}
          </Text>
          {est ? <Text style={[st.est, { color: t.soft }]}>Est. {est}</Text> : null}
        </View>
        {own ? (
          <Press onPress={nav.editProfile} hitSlop={8} accessibilityLabel="Edit profile" style={[st.pen, { borderColor: t.dark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.16)' }]}>
            <SymbolView name="pencil" size={14} weight="light" tintColor={t.ink} />
          </Press>
        ) : S.user ? (
          <Btn
            label={isFol(name) ? 'Following' : 'Follow'}
            kind={isFol(name) ? 'ghost' : 'ink'}
            small
            onPress={() => {
              if (isFol(name)) tick();
              else knock();
              api.toggleFol(name);
            }}
          />
        ) : null}
      </View>
      {zoom && pic ? (
        <Modal transparent animationType="fade" onRequestClose={() => setZoom(false)}>
          <Pressable style={st.zoom} onPress={() => setZoom(false)}>
            <PopIn>
              <Image source={{ uri: a.pic! }} style={{ width: 300, height: 300, borderRadius: 150 }} />
            </PopIn>
          </Pressable>
        </Modal>
      ) : null}
      {list ? <PeopleSheet title={list === 'fl' ? 'Followers' : 'Following'} names={list === 'fl' ? fll : fgl} onClose={() => setList(null)} /> : null}
    </View>
  );
});

function Stat({ n, w, many, onPress }: { n: number | null; w: string; many?: string; onPress?: () => void }) {
  const { t } = useTheme();
  const body = (
    <Text numberOfLines={1} style={{ fontFamily: F.regular, fontSize: 16, color: t.ink }}>
      <Text style={{ fontFamily: F.bold }}>{n == null ? '–' : numS(n)}</Text> {n === 1 ? w : many || w + 's'}
      {onPress ? <Text style={{ color: t.soft }}> ›</Text> : null}
    </Text>
  );
  return onPress ? (
    <Press onPress={onPress} hitSlop={6} give={0.95}>
      {body}
    </Press>
  ) : (
    body
  );
}

// this month's mosaic on a profile, as wide as the page: each tile the artwork with its review under it. Your own shows straight away (only you can see it until the month's full moon, when everyone's go public); someone
// else's, until then, shows tonight's moon, its phase and when the full moon is
function MosaicBlock({ name, own, size }: { name: string; own: boolean; size: number }) {
  const { t } = useTheme();
  const sig = useSel(
    () =>
      S.mosOK +
      '|' +
      mosOpen() +
      '|' +
      mosOf(name)
        .map((x) => x.rid + ',' + x.title + ',' + x.artist)
        .join('|'),
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tiles = useMemo(() => mosOf(name).slice(0, MOSN), [name, sig]);
  if (!S.mosOK) return null;
  const mn = monthName(),
    open = mosOpen(),
    moon = mosRevealMoon(),
    rt = mosRevealDay() + ' ' + mn,
    // "until the full moon on 24 December", or just "until 28 February" in a month with no full moon
    until = (moon ? 'the full moon on ' : '') + rt;
  const ph = moonAge();
  // the day before, it already looks full: it isn't quite yet
  const phase = moonName(ph) === 'Full moon' ? 'Almost full' : moonName(ph);
  // an empty one's box: a little under half the width, with its words beside it
  const cs = Math.round(Math.min(size * 0.46, 190));
  return (
    <View style={{ marginTop: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 30, marginBottom: 10 }}>
        <Text style={{ fontFamily: F.bold, fontSize: 16, color: t.ink }}>{mn}’s mosaic</Text>
        {own || open ? <ScrollThrough name={name} /> : null}
      </View>
      {own || open ? (
        <View style={tiles.length ? { gap: 16 } : st.mrow}>
          {tiles.length ? (
            <MosaicGrid tiles={tiles} size={size} />
          ) : (
            <View style={[st.lock, { width: cs, height: cs, borderColor: t.line, paddingHorizontal: 12 }]}>
              <Text style={{ fontFamily: F.regular, fontSize: 12.5, lineHeight: 17, color: t.soft, textAlign: 'center' }}>
                {open ? 'Nothing tiled this month' : 'Nothing tiled yet'}
              </Text>
            </View>
          )}
          <View style={tiles.length ? null : { flex: 1 }}>
            {open ? (
              <Text onPress={nav.mosaics} style={{ fontFamily: F.semibold, fontSize: 13, color: t.ink, textDecorationLine: 'underline' }}>
                See everyone’s
              </Text>
            ) : (
              <Text style={{ fontFamily: F.regular, fontSize: 12.5, lineHeight: 17, color: t.soft }}>Only you can see this until {until}, when everyone’s go public</Text>
            )}
          </View>
        </View>
      ) : (
        <View
          style={[st.lock, { width: size, minHeight: size * 0.5, borderColor: t.line, paddingHorizontal: 22, paddingVertical: 16 }]}
          accessible
          accessibilityLabel={`${phase}. Mosaics are hidden until the full moon, when they're public to everyone. ${moon ? 'This month’s full moon is on ' + rt : 'There’s no full moon this month, so they go public on ' + rt}.`}>
          <MoonFace p={ph} size={44} ink={t.ink} />
          <Text style={{ fontFamily: F.semibold, fontSize: 13.5, color: t.ink, marginTop: 10 }}>
            {phase} · {moon ? 'full moon on ' + rt : 'no full moon this month'}
          </Text>
          <Text style={{ fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: t.soft, textAlign: 'center', marginTop: 4 }}>
            {moon
              ? 'Mosaics are hidden until the full moon, when they’re public to everyone.'
              : 'Mosaics are hidden until the full moon, but with none this month they go public on ' + rt + '.'}
          </Text>
        </View>
      )}
    </View>
  );
}

// a list of people (followers, following): tap one for their profile
export function PeopleSheet({ title, names, onClose }: { title: string; names: string[]; onClose: () => void }) {
  const { t } = useTheme();
  const v = useStore();
  return (
    <Sheet title={title} bg={t.surface} ink={t.ink} soft={t.soft} onClose={onClose}>
      {({ max, close }) => (
        <FlatList
          data={names}
          extraData={v}
          keyExtractor={(n) => n}
          style={{ maxHeight: max }}
          ListEmptyComponent={<Text style={{ fontFamily: F.regular, fontSize: 14, color: t.soft, padding: 16 }}>No one yet.</Text>}
          renderItem={({ item: n }) => {
            const cnt = S.reviews.filter((r) => r.user === n && !r.anon).length;
            return (
              <Pressable
                onPress={() => {
                  close();
                  nav.user(n, S.user);
                }}
                style={({ pressed }) => [st.person, pressed && { backgroundColor: t.dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)' }]}>
                <Avatar a={acct(n)} size={38} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: F.semibold, fontSize: 15, color: t.ink }}>{n}</Text>
                  <Text style={{ fontFamily: F.regular, fontSize: 12.5, color: t.soft }}>
                    {pl(cnt, 'review')} · {pl(followersOf(n).length, 'follower')}
                  </Text>
                </View>
                {n !== S.user ? <Btn label={isFol(n) ? 'Following' : 'Follow'} kind={isFol(n) ? 'ghost' : 'ink'} small onPress={() => api.toggleFol(n)} /> : null}
              </Pressable>
            );
          }}
        />
      )}
    </Sheet>
  );
}

const st = StyleSheet.create({
  over: { position: 'absolute', left: 0, right: 0, top: 0 },
  tabs: { height: TABS, flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { height: TABS, alignItems: 'center', justifyContent: 'center' },
  lineAt: { position: 'absolute', left: 0, bottom: -StyleSheet.hairlineWidth, alignItems: 'center' },
  line: { width: 32, height: 2, borderRadius: 1 },
  note: { marginBottom: 12, textAlign: 'center' },
  box: { borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, padding: 16 },
  phd: { flexDirection: 'row', alignItems: 'center', gap: 22 },
  // two columns the same width, so reviews and likes always start at the same place further across
  stats: { flex: 1, flexDirection: 'row', gap: 12 },
  statCol: { flex: 1, gap: 16 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  name: { fontFamily: F.bold, fontSize: 22 },
  est: { fontFamily: F.regular, fontSize: 13, marginTop: 3 },
  pen: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  lock: { borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  mrow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  tools: { height: FIND, marginBottom: 12, justifyContent: 'center' },
  toolsSide: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  find: { position: 'absolute', top: 0, height: FIND, borderRadius: FIND / 2, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 8, overflow: 'hidden' },
  findBtn: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  searchIn: { flex: 1, fontFamily: F.regular, fontSize: 15, height: '100%' },
  zoom: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', alignItems: 'center', justifyContent: 'center' },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 9 },
});
