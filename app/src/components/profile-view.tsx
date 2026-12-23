import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  FlatList,
  Keyboard,
  Modal,
  Pressable,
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

import { Avatar, BackLink, Btn, Empty } from '@/components/bits';
import { Pick } from '@/components/home-tools';
import { MoonFace } from '@/components/moon-face';
import { MosaicGrid } from '@/components/mosaic-grid';
import { useChrome } from '@/components/page';
import { PopIn, Press } from '@/components/press';
import { ReviewCard } from '@/components/review-card';
import { Sheet } from '@/components/sheet';
import { TOP_H } from '@/components/top-bar';
import * as api from '@/lib/api';
import { knock, tick } from '@/lib/motion';
import { useHideOnScroll } from '@/lib/scroll';
import { moonAge, moonName } from '@/lib/moon';
import { S, acct, followersOf, isFol, likeN, mosOf, mosOpen, mosRevealDay, mosRevealMoon, sortRevs, useSel, useStore, useStoreOn, MOSN, type Kind, type Review } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';
import { UI, nav, useShowing, useUISel } from '@/lib/ui';
import { fold, monthName, numS, okPic, pl } from '@/lib/util';

// Someone's profile (or your own): the picture (tap to see it bigger) with their followers and following (tap for the lists), reviews
// and likes in a column beside it; under the picture the name and when they joined, with the Follow button on someone else's and
// your pencil on yours; the month's mosaic (yours behind the eye); then their reviews, with a magnifying glass to search them.
export const ProfileView = memo(function ProfileView({ name, own }: { name: string; own: boolean }) {
  const { t } = useTheme();
  const v = useStoreOn(useShowing());
  const top = useUISel(() => UI.profTop);
  const c = useChrome();
  const insets = useSafeAreaInsets();
  const { height: SH } = useWindowDimensions();
  // how far down the list is scrolled, and where the search row sits in it
  const offY = useRef(0);
  const findY = useRef(0);
  const track = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    offY.current = e.nativeEvent.contentOffset.y;
  }, []);
  const onScroll = useHideOnScroll(track);
  const list = useRef<FlatList>(null);
  // the search box is open: room under the list, so the box can stay in the middle however few reviews match
  const [finding, setFinding] = useState(false);
  const [pq, setPq] = useState('');
  const [type, setType] = useState<'All' | Kind>('All');
  const [sort, setSort] = useState<'new' | 'top' | 'hot'>('new');
  // tapping Profile while you're on it goes back to the top
  useEffect(() => {
    if (own && top) list.current?.scrollToOffset({ offset: 0, animated: true });
  }, [own, top]);

  // the search box opens: once the keyboard's coming up, the list moves so the box sits in the middle of what's left of the screen
  // above it (under the top bar if that's showing), ready to type into
  const centreFind = useCallback(() => {
    const go = (kbTop: number) => {
      const at = c.top + findY.current + FIND / 2;
      // scrolling down tucks the top bar away; scrolling up (or near the top) brings it back
      let to = at - (insets.top + kbTop) / 2;
      if (to <= offY.current || to < 60) to = at - (insets.top + TOP_H + kbTop) / 2;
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
  }, [c.top, insets.top, SH]);
  const onFind = useCallback(
    (on: boolean) => {
      setFinding(on);
      if (on) centreFind();
    },
    [centreFind],
  );

  // anonymous reviews never show on a profile, not even on their writer's own (nor in its counts below)
  const all = S.reviews.filter((r) => r.user === name && !r.anon);
  const items = useMemo(() => {
    let l = all.slice();
    if (type !== 'All') l = l.filter((r) => r.type === type);
    if (pq) {
      const ws = fold(pq).split(/\s+/).filter(Boolean);
      l = l.filter((r) => {
        const hay = fold(r.title + ' ' + r.artist);
        return ws.every((w) => hay.includes(w));
      });
    }
    return sortRevs(l, sort);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, name, pq, type, sort]);

  if (!acct(name)) return <Empty>That profile isn’t here any more.</Empty>;
  return (
    <FlatList
      ref={list}
      style={{ flex: 1, backgroundColor: t.bg }}
      data={items}
      keyExtractor={revKey}
      renderItem={card}
      ItemSeparatorComponent={Gap}
      initialNumToRender={4}
      windowSize={7}
      contentContainerStyle={{ paddingTop: c.top, paddingBottom: c.bottom + (finding ? SH : 0), paddingHorizontal: 12 }}
      onScroll={onScroll}
      scrollEventThrottle={32}
      // (a comment being typed stays above the keyboard; the search box looks after itself)
      automaticallyAdjustKeyboardInsets={!finding}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View>
          {!own ? <BackLink /> : null}
          <ProfileBox name={name} own={own} />
          {all.length ? (
            <RevTools
              own={own}
              name={name}
              pq={pq}
              setPq={setPq}
              found={items.length}
              total={all.length}
              type={type}
              setType={setType}
              sort={sort}
              setSort={setSort}
              onFind={onFind}
              onY={(y) => (findY.current = y)}
            />
          ) : (
            <View style={{ height: 14 }} />
          )}
        </View>
      }
      ListEmptyComponent={
        <Empty>
          {pq ? `No reviews match “${pq}”.` : own ? "You haven't felt anything yet. Tap + to feel your first song or album." : 'No reviews from this person yet.'}
        </Empty>
      }
    />
  );
});

// (the list's pieces are the same ones every time, so redrawing the page leaves the cards already on it alone)
const revKey = (r: Review) => String(r.id);
const card: ListRenderItem<Review> = ({ item }) => <ReviewCard r={item} />;
function Gap() {
  return <View style={{ height: 14 }} />;
}

// Over someone's reviews, one row: on your own profile the type (All) on the left and the order (Newest) on the right, and between
// them, in the middle, a magnifying glass. Tap it and it opens out into a search box across the whole row, over the two, with the
// keyboard up, and the page moves so the box sits in the middle of the screen; × folds it back, and so does leaving the box empty.
const FIND = 36;
function RevTools({
  own,
  name,
  pq,
  setPq,
  found,
  total,
  type,
  setType,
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
  type: 'All' | Kind;
  setType: (k: 'All' | Kind) => void;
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
            title="Type"
            opts={[
              ['All', 'All'],
              ['Album', 'Album'],
              ['Song', 'Song'],
            ]}
            cur={type}
            set={(x) => setType(x as 'All' | Kind)}
          />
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
                placeholder={`Search ${whose} reviews`}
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
                  {found ? `${found} of ${pl(total, 'review')}` : 'No matches'}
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
  const { width } = useWindowDimensions();
  // (its counts and who follows who are all it follows, so the mosaic in it isn't drawn again for anything else)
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
  const mos = width - 24 - 32;
  return (
    <View style={[st.box, { backgroundColor: t.surface, borderColor: t.line }]}>
      {/* the picture, and beside it the counts in two columns: followers and following, then further across reviews and likes */}
      <View style={st.phd}>
        <Press onPress={() => pic && setZoom(true)} disabled={!pic} give={0.94} accessibilityLabel={pic ? 'See the picture bigger' : undefined}>
          <Avatar a={a} size={72} />
        </Press>
        <View style={st.stats}>
          <View style={st.statCol}>
            <Stat n={fll.length} w="follower" onPress={() => setList('fl')} />
            <Stat n={fgl.length} w="following" many="following" onPress={() => setList('fg')} />
          </View>
          <View style={st.statCol}>
            <Stat n={rs.length} w="review" />
            <Stat n={lk} w="like" />
          </View>
        </View>
      </View>
      {/* under the picture: the name and when they joined, with your pencil or the Follow button at the end */}
      <View style={st.who}>
        <View style={{ flex: 1 }}>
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
      <MosaicBlock name={name} own={own} size={mos} />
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

// this month's mosaic on a profile, as wide as the box: each tile the artwork with its review under it. Your own shows straight away (only you can see it until the month's full moon, when everyone's go public); someone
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
    <View style={{ marginTop: 18 }}>
      <Text style={{ fontFamily: F.bold, fontSize: 16, color: t.ink, marginBottom: 10 }}>{mn}’s mosaic</Text>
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
  tools: { height: FIND, marginTop: 16, marginBottom: 12, justifyContent: 'center' },
  toolsSide: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  find: { position: 'absolute', top: 0, height: FIND, borderRadius: FIND / 2, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 8, overflow: 'hidden' },
  findBtn: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  searchIn: { flex: 1, fontFamily: F.regular, fontSize: 15, height: '100%' },
  zoom: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', alignItems: 'center', justifyContent: 'center' },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 9 },
});
