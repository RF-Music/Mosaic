import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, BackLink, Btn, Empty } from '@/components/bits';
import { Pick } from '@/components/home-tools';
import { MoonFace } from '@/components/moon-face';
import { MosaicGrid } from '@/components/mosaic-grid';
import { useChrome } from '@/components/page';
import { ReviewCard } from '@/components/review-card';
import { TOP_H } from '@/components/top-bar';
import * as api from '@/lib/api';
import { useHideOnScroll } from '@/lib/scroll';
import { moonAge, moonName } from '@/lib/moon';
import { S, acct, followersOf, isFol, likeN, mosOf, mosOpen, mosRevealDay, mosRevealMoon, sortRevs, useStore, MOSN, type Kind } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';
import { UI, nav, useUI } from '@/lib/ui';
import { fold, monthName, numS, okPic, pl } from '@/lib/util';

// Someone's profile (or your own): the picture (tap to see it bigger) with their followers and following (tap for the lists), reviews
// and likes in a column beside it; under the picture the name and when they joined, with the Follow button on someone else's and
// your pencil on yours; the month's mosaic (yours behind the eye); then their reviews, with a magnifying glass to search them.
export function ProfileView({ name, own }: { name: string; own: boolean }) {
  const { t } = useTheme();
  const v = useStore();
  useUI();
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
    if (own && UI.profTop) list.current?.scrollToOffset({ offset: 0, animated: true });
  }, [own, UI.profTop]);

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
      extraData={v}
      keyExtractor={(r) => String(r.id)}
      renderItem={({ item }) => <ReviewCard r={item} v={v} />}
      ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
      contentContainerStyle={{ paddingTop: c.top, paddingBottom: c.bottom + (finding ? SH : 0), paddingHorizontal: 12 }}
      onScroll={onScroll}
      scrollEventThrottle={32}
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
          {pq ? `No reviews match “${pq}”.` : own ? "You haven't logged anything yet. Tap + to log your first song or album." : 'No reviews from this person yet.'}
        </Empty>
      }
    />
  );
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

function ProfileBox({ name, own }: { name: string; own: boolean }) {
  const { t } = useTheme();
  const { width } = useWindowDimensions();
  const a = acct(name)!;
  const rs = S.reviews.filter((r) => r.user === name && !r.anon),
    lk = rs.reduce((x, r) => {
      const v = likeN(r.id);
      return v === Infinity ? x : x + v;
    }, 0);
  const fgl = a.following.filter((n) => acct(n)),
    fll = followersOf(name);
  const [zoom, setZoom] = useState(false);
  const [list, setList] = useState<null | 'fl' | 'fg'>(null);
  const est = a.created ? new Date(a.created).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
  const pic = okPic(a.pic);
  const mos = width - 24 - 32;
  return (
    <View style={[st.box, { backgroundColor: t.surface, borderColor: t.line }]}>
      {/* the picture, and beside it the four counts in one column */}
      <View style={st.phd}>
        <Pressable onPress={() => pic && setZoom(true)} disabled={!pic} accessibilityLabel={pic ? 'See the picture bigger' : undefined}>
          <Avatar a={a} size={72} />
        </Pressable>
        <View style={st.stats}>
          <Stat n={fll.length} w="follower" onPress={() => setList('fl')} />
          <Stat n={fgl.length} w="following" many="following" onPress={() => setList('fg')} />
          <Stat n={rs.length} w="review" />
          <Stat n={lk} w="like" />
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
          <Pressable onPress={nav.editProfile} hitSlop={8} accessibilityLabel="Edit profile" style={[st.pen, { borderColor: t.dark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.16)' }]}>
            <SymbolView name="pencil" size={14} weight="light" tintColor={t.ink} />
          </Pressable>
        ) : S.user ? (
          <Btn label={isFol(name) ? 'Following' : 'Follow'} kind={isFol(name) ? 'ghost' : 'ink'} small onPress={() => api.toggleFol(name)} />
        ) : null}
      </View>
      <MosaicBlock name={name} own={own} size={mos} />
      {zoom && pic ? (
        <Modal transparent animationType="fade" onRequestClose={() => setZoom(false)}>
          <Pressable style={st.zoom} onPress={() => setZoom(false)}>
            <Image source={{ uri: a.pic! }} style={{ width: 300, height: 300, borderRadius: 150 }} />
          </Pressable>
        </Modal>
      ) : null}
      {list ? <PeopleSheet title={list === 'fl' ? 'Followers' : 'Following'} names={list === 'fl' ? fll : fgl} onClose={() => setList(null)} /> : null}
    </View>
  );
}

function Stat({ n, w, many, onPress }: { n: number | null; w: string; many?: string; onPress?: () => void }) {
  const { t } = useTheme();
  const body = (
    <Text style={{ fontFamily: F.regular, fontSize: 16, color: t.ink }}>
      <Text style={{ fontFamily: F.bold }}>{n == null ? '–' : numS(n)}</Text> {n === 1 ? w : many || w + 's'}
      {onPress ? <Text style={{ color: t.soft }}> ›</Text> : null}
    </Text>
  );
  return onPress ? (
    <Pressable onPress={onPress} hitSlop={6}>
      {body}
    </Pressable>
  ) : (
    body
  );
}

// this month's mosaic on a profile: hidden until the month's full moon (then everyone's go public). Someone else's, until then, shows
// tonight's moon, its phase and when the full moon is. Your own isn't laid out here at all: it waits behind the eye, which opens it
// on a page of its own
function MosaicBlock({ name, own, size }: { name: string; own: boolean; size: number }) {
  const { t } = useTheme();
  if (!S.mosOK) return null;
  const tiles = mosOf(name).slice(0, MOSN);
  const mn = monthName(),
    open = mosOpen(),
    moon = mosRevealMoon(),
    rt = mosRevealDay() + ' ' + mn,
    // "until the full moon on 24 December", or just "until 28 February" in a month with no full moon
    until = (moon ? 'the full moon on ' : '') + rt;
  const ph = moonAge();
  // the day before, it already looks full: it isn't quite yet
  const phase = moonName(ph) === 'Full moon' ? 'Almost full' : moonName(ph);
  return (
    <View style={{ marginTop: 18 }}>
      <Text style={{ fontFamily: F.bold, fontSize: 16, color: t.ink, marginBottom: 10 }}>{mn}’s mosaic</Text>
      {own ? (
        <Pressable
          onPress={nav.mosPreview}
          accessibilityRole="button"
          accessibilityLabel={tiles.length ? `See your mosaic: ${pl(tiles.length, 'tile')} so far` : 'See your mosaic: nothing tiled yet'}
          style={({ pressed }) => [st.lock, { width: size, minHeight: 112, borderColor: t.line, gap: 10, opacity: pressed ? 0.7 : 1 }]}>
          <View style={[st.eye, { borderColor: t.dark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.16)' }]}>
            <SymbolView name="eye" size={19} weight="light" tintColor={t.ink} />
          </View>
          <Text style={{ fontFamily: F.regular, fontSize: 13, color: t.soft }}>{tiles.length ? `${pl(tiles.length, 'tile')} so far` : 'Nothing tiled yet'}</Text>
        </Pressable>
      ) : !open ? (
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
      ) : !tiles.length ? (
        <View style={[st.lock, { width: size, minHeight: 90, borderColor: t.line, paddingHorizontal: 18 }]}>
          <Text style={{ fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: t.soft, textAlign: 'center' }}>Nothing tiled this month.</Text>
        </View>
      ) : (
        <MosaicGrid tiles={tiles} size={size} />
      )}
      {own && !open ? (
        <Text style={{ fontFamily: F.regular, fontSize: 12.5, color: t.soft, marginTop: 8 }}>Only you can see this until {until}, when everyone’s go public</Text>
      ) : open ? (
        <Text onPress={nav.mosaics} style={{ fontFamily: F.semibold, fontSize: 13, color: t.ink, textDecorationLine: 'underline', marginTop: 10 }}>
          See everyone’s
        </Text>
      ) : null}
    </View>
  );
}

// a list of people (followers, following): tap one for their profile
export function PeopleSheet({ title, names, onClose }: { title: string; names: string[]; onClose: () => void }) {
  const { t } = useTheme();
  useStore();
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={st.sheetBack} onPress={onClose} />
      <View style={[st.sheet, { backgroundColor: t.surface, paddingBottom: insets.bottom + 12 }]}>
        <View style={st.sheetHead}>
          <Text style={{ fontFamily: F.bold, fontSize: 17, color: t.ink }}>{title}</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
            <Text style={{ fontSize: 24, color: t.soft }}>×</Text>
          </Pressable>
        </View>
        <FlatList
          data={names}
          keyExtractor={(n) => n}
          style={{ maxHeight: 420 }}
          ListEmptyComponent={<Text style={{ fontFamily: F.regular, fontSize: 14, color: t.soft, padding: 16 }}>No one yet.</Text>}
          renderItem={({ item: n }) => {
            const cnt = S.reviews.filter((r) => r.user === n && !r.anon).length;
            return (
              <Pressable
                onPress={() => {
                  onClose();
                  nav.user(n, S.user);
                }}
                style={st.person}>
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
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  box: { borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, padding: 16 },
  phd: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  stats: { flex: 1, gap: 5 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  name: { fontFamily: F.bold, fontSize: 22 },
  est: { fontFamily: F.regular, fontSize: 13, marginTop: 3 },
  pen: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  lock: { borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  eye: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  tools: { height: FIND, marginTop: 16, marginBottom: 12, justifyContent: 'center' },
  toolsSide: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  find: { position: 'absolute', top: 0, height: FIND, borderRadius: FIND / 2, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 8, overflow: 'hidden' },
  findBtn: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  searchIn: { flex: 1, fontFamily: F.regular, fontSize: 15, height: '100%' },
  zoom: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', alignItems: 'center', justifyContent: 'center' },
  sheetBack: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 14 },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, paddingBottom: 8 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 9 },
});
