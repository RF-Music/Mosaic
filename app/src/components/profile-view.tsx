import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, FlatList, Keyboard, Modal, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, BackLink, Btn, Empty } from '@/components/bits';
import { Pick } from '@/components/home-tools';
import { MoonFace } from '@/components/moon-face';
import { MosaicGrid } from '@/components/mosaic-grid';
import { useChrome } from '@/components/page';
import { ReviewCard } from '@/components/review-card';
import * as api from '@/lib/api';
import { useHideOnScroll } from '@/lib/scroll';
import { moonAge, moonName } from '@/lib/moon';
import { S, acct, followersOf, isFol, likeN, mosOf, mosOpen, mosRevealDay, mosRevealMoon, sortRevs, useStore, MOSN, type Kind } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { F, useTheme } from '@/lib/theme';
import { UI, nav, useUI } from '@/lib/ui';
import { fold, monthName, numS, okPic, pl } from '@/lib/util';

// genres nominated: how many times someone has given a song a genre (counted when their profile is shown)
const GN: Record<string, number> = {};
function useGenresNominated(name: string) {
  const [n, setN] = useState<number | null>(GN[name] ?? null);
  useEffect(() => {
    const a = acct(name);
    if (!a) return;
    let live = true;
    Promise.resolve(supabase.from('song_genres').select('song_key', { count: 'exact', head: true }).eq('user_id', a.id)).then(
      (r) => {
        if (!live || r.error || r.count == null) return;
        GN[name] = r.count;
        setN(r.count);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [name]);
  return n;
}

// Someone's profile (or your own), as on the website: the picture (tap to see it bigger) with the name and when they joined; their
// followers and following (tap for the lists) and, on someone else's, the Follow button; their reviews, likes and genres nominated;
// your pencil to edit yours; the month's mosaic; then their reviews, with a magnifying glass to search them.
export function ProfileView({ name, own }: { name: string; own: boolean }) {
  const { t } = useTheme();
  const v = useStore();
  useUI();
  const c = useChrome();
  const onScroll = useHideOnScroll();
  const list = useRef<FlatList>(null);
  const [pq, setPq] = useState('');
  const [type, setType] = useState<'All' | Kind>('All');
  const [sort, setSort] = useState<'new' | 'top' | 'hot'>('new');
  // tapping Profile while you're on it goes back to the top
  useEffect(() => {
    if (own && UI.profTop) list.current?.scrollToOffset({ offset: 0, animated: true });
  }, [own, UI.profTop]);

  const all = S.reviews.filter((r) => r.user === name);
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
      contentContainerStyle={{ paddingTop: c.top, paddingBottom: c.bottom, paddingHorizontal: 12 }}
      onScroll={onScroll}
      scrollEventThrottle={32}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View>
          {!own ? <BackLink /> : null}
          <ProfileBox name={name} own={own} />
          {all.length ? (
            <RevTools own={own} name={name} pq={pq} setPq={setPq} found={items.length} total={all.length} type={type} setType={setType} sort={sort} setSort={setSort} />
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
// keyboard up; × folds it back, and so does leaving the box empty.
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
}) {
  const { t } = useTheme();
  const [open, setOpen] = useState(false);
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
    <View style={st.tools} onLayout={(e) => setRowW(e.nativeEvent.layout.width)}>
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
  const rs = S.reviews.filter((r) => r.user === name),
    lk = rs.reduce((x, r) => {
      const v = likeN(r.id);
      return v === Infinity ? x : x + v;
    }, 0);
  const fgl = a.following.filter((n) => acct(n)),
    fll = followersOf(name);
  const gn = useGenresNominated(name);
  const [zoom, setZoom] = useState(false);
  const [list, setList] = useState<null | 'fl' | 'fg'>(null);
  const est = a.created ? new Date(a.created).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
  const pic = okPic(a.pic);
  const mos = width - 24 - 32;
  return (
    <View style={[st.box, { backgroundColor: t.surface, borderColor: t.line }]}>
      <View style={st.phd}>
        <Pressable onPress={() => pic && setZoom(true)} disabled={!pic} accessibilityLabel={pic ? 'See the picture bigger' : undefined}>
          <Avatar a={a} size={72} />
        </Pressable>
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
        ) : null}
      </View>
      <View style={st.cols}>
        <View style={{ gap: 6, flex: 1 }}>
          <Stat n={fll.length} w="follower" onPress={() => setList('fl')} />
          <Stat n={fgl.length} w="following" many="following" onPress={() => setList('fg')} />
          {!own && S.user ? (
            <Btn label={isFol(name) ? 'Following' : 'Follow'} kind={isFol(name) ? 'ghost' : 'ink'} small onPress={() => api.toggleFol(name)} style={{ alignSelf: 'flex-start', marginTop: 4 }} />
          ) : null}
        </View>
        <View style={{ gap: 6, flex: 1 }}>
          <Stat n={rs.length} w="review" />
          <Stat n={lk} w="like" />
          <Stat n={gn} w="genre" tail=" nominated" />
        </View>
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

function Stat({ n, w, many, tail, onPress }: { n: number | null; w: string; many?: string; tail?: string; onPress?: () => void }) {
  const { t } = useTheme();
  const body = (
    <Text style={{ fontFamily: F.regular, fontSize: 14, color: t.ink }}>
      <Text style={{ fontFamily: F.bold }}>{n == null ? '–' : numS(n)}</Text> {n === 1 ? w : many || w + 's'}
      {tail || ''}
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
// tonight's moon, its phase and when the full moon is; the eye beside your own opens the preview page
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
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <Text style={{ fontFamily: F.bold, fontSize: 16, color: t.ink }}>{mn}’s mosaic</Text>
        {own && tiles.length ? (
          <Pressable onPress={nav.mosPreview} hitSlop={8} accessibilityLabel="Preview your mosaic the way everyone will see it">
            <SymbolView name="eye" size={16} weight="light" tintColor={t.ink} />
          </Pressable>
        ) : null}
      </View>
      {!own && !open ? (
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
          <Text style={{ fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: t.soft, textAlign: 'center' }}>
            {own ? 'Tile the songs, albums and reviews you love this month and they’ll build your mosaic here.' : 'Nothing tiled this month.'}
          </Text>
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
            const cnt = S.reviews.filter((r) => r.user === n).length;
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
  phd: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { fontFamily: F.bold, fontSize: 22 },
  est: { fontFamily: F.regular, fontSize: 13, marginTop: 3 },
  pen: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  cols: { flexDirection: 'row', gap: 12, marginTop: 16 },
  lock: { borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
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
