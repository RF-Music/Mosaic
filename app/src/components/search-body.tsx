import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar, Btn, Empty, StarBar } from '@/components/bits';
import { Compass, type Kind } from '@/components/compass';
import { ReviewCard } from '@/components/review-card';
import * as api from '@/lib/api';
import { Motion } from '@/lib/motion';
import { moreFrom, placesAhead, searchItunes, searchReviews, snippet, songsFrom, type Hit, type Place, type Res } from '@/lib/search';
import { S, emit, followersOf, isFol, myReview, revSong, useStoreOn } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';
import { goPage, nav, useShowing } from '@/lib/ui';
import { pl } from '@/lib/util';

// what a search shows, for whichever kind the wheel points at. While you type, the last results stay where they are, a little fainter,
// until the new ones are here to take their place; a turn of the wheel brings the new kind up softly
export function SearchBody({ q, kind, setKind }: { q: string; kind: Kind; setKind: (k: Kind) => void }) {
  const { t } = useTheme();
  const v = useStoreOn(useShowing());
  const [got, setGot] = useState<{ w: string; r: Res } | null>(null);
  // the songs from a place, for the Location point (and a nudge for when more of them are in)
  const [from, setFrom] = useState<Place | null | 'busy' | 'err'>(null);
  const [, again] = useState(0);
  const [more, setMore] = useState(false);
  const w = q.trim();
  const res = got && got.r;
  const old = !!got && got.w !== w && (kind === 'songs' || kind === 'artists');

  useEffect(() => {
    if (w.length < 2) {
      setGot(null);
      return;
    }
    let live = true;
    searchItunes(w).then((r) => live && setGot({ w, r }));
    return () => {
      live = false;
    };
  }, [w]);
  useEffect(() => {
    if (kind !== 'locations' || w.length < 2) return;
    let live = true;
    setFrom('busy');
    setMore(false);
    const tm = setTimeout(() => songsFrom(w).then((p) => live && setFrom(p || 'err')), 450);
    return () => {
      live = false;
      clearTimeout(tm);
    };
  }, [kind, w]);
  useEffect(() => {
    if (kind !== 'locations') return;
    let live = true;
    placesAhead().then(() => live && again((x) => x + 1));
    return () => {
      live = false;
    };
  }, [kind]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rv = useMemo(() => (kind === 'reviews' && w.length >= 2 ? searchReviews(w) : null), [kind, w, v]);
  // a row, lit as you press it
  const row = ({ pressed }: { pressed: boolean }) => [st.row, { borderColor: t.line }, pressed && { backgroundColor: t.dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)' }];
  const pick = (it: Hit) => (myReview(it) ? nav.song(it) : nav.log({ song: it }));
  // a song: its artwork for its page, the rest to feel it
  const songRow = (it: Hit, i: number) => (
    <Pressable key={i} onPress={() => pick(it)} style={row}>
      <Pressable onPress={() => nav.song(it)} accessibilityLabel={`About “${it.title}”`}>
        {it.thumb ? <Image source={{ uri: it.thumb }} style={st.thumb} /> : <View style={[st.thumb, { backgroundColor: t.sunk }]} />}
      </Pressable>
      <View style={{ flex: 1 }}>
        <Text style={[st.title, { color: t.ink }]} numberOfLines={1}>
          {it.title}
        </Text>
        <Text style={[st.meta, { color: t.soft }]} numberOfLines={1}>
          {it.artist}
          {it.n ? ' · ' + pl(it.n, 'review') : ''}
        </Text>
      </View>
      {myReview(it) ? <Text style={[st.tag, { color: t.ink, borderColor: t.line }]}>Felt</Text> : null}
    </Pressable>
  );
  const seeRevs = (name: string) => {
    S.q = name;
    emit();
    goPage(0);
  };

  // the results: fainter while they're the last ones, and up from nothing when they're of another kind
  const [see] = useState(() => new Animated.Value(1));
  const was = useRef(kind);
  useEffect(() => {
    if (Motion.calm) return see.setValue(1);
    if (was.current !== kind) see.setValue(0.1);
    was.current = kind;
    Animated.timing(see, { toValue: old ? 0.45 : 1, duration: old ? 160 : 220, useNativeDriver: true }).start();
  }, [kind, old, see]);

  let body: React.ReactNode = null;
  if (w.length < 2) body = null;
  else if (kind === 'reviews' && rv) {
    body =
      !rv.groups.length && !rv.mentions.length ? (
        <Empty>No reviews of “{w}” yet, and none mention it.</Empty>
      ) : (
        <View style={{ gap: 14 }}>
          {rv.groups.map((l) => (
            <View key={l[0].id} style={{ gap: 12 }}>
              <Text style={[st.meta, { color: t.soft }]}>
                {pl(l.length, 'review')} of{' '}
                <Text style={{ fontFamily: F.semibold, color: t.ink, textDecorationLine: 'underline' }} onPress={() => nav.song(revSong(l[0]))}>
                  {String(l[0].title).replace(/\s*[([](feat|ft|with)\.?\s[^)\]]*[)\]]/i, '')}
                </Text>{' '}
                by {l[0].artist}
              </Text>
              {l.slice(0, 40).map((r) => (
                <ReviewCard key={r.id} r={r} />
              ))}
            </View>
          ))}
          {rv.mentions.length ? (
            <Text style={[st.meta, { color: t.soft }]}>
              {rv.groups.length
                ? rv.mentions.length === 1
                  ? '1 more review mentions'
                  : rv.mentions.length + ' more reviews mention'
                : pl(rv.mentions.length, 'review') + (rv.mentions.length === 1 ? ' mentions' : ' mention')}{' '}
              “{w}”
            </Text>
          ) : null}
          {rv.mentions.slice(0, 80).map((r) => {
            const sn = snippet(String(r.text), rv.re);
            return (
              <Pressable key={r.id} onPress={() => nav.song(revSong(r))} style={row}>
                {r.art ? <Image source={{ uri: r.art }} style={st.thumb} /> : <View style={[st.thumb, { backgroundColor: t.sunk }]} />}
                <View style={{ flex: 1 }}>
                  <Text style={[st.title, { color: t.ink }]} numberOfLines={1}>
                    {r.title}
                  </Text>
                  <View style={st.by}>
                    <Text style={[st.meta, { color: t.soft, marginTop: 0, flexShrink: 1 }]} numberOfLines={1}>
                      {r.artist} · {r.user}
                    </Text>
                    <StarBar value={r.rating} width={66} label={`${r.rating} out of 5 stars`} />
                  </View>
                  <Text style={[st.snip, { color: t.ink }]} numberOfLines={2}>
                    {sn.pre}
                    <Text style={{ fontFamily: F.bold, backgroundColor: t.dark ? 'rgba(255,99,173,0.25)' : 'rgba(255,79,159,0.18)' }}>{sn.hit}</Text>
                    {sn.post}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      );
  } else if (kind === 'profiles') {
    const l = S.accts.filter((x) => x.name !== S.user && x.name.toLowerCase().includes(w.toLowerCase()));
    body = !l.length ? (
      <Empty>No profiles match “{w}”.</Empty>
    ) : (
      l.map((x) => (
        <Pressable key={x.id} onPress={() => nav.user(x.name, S.user)} style={row}>
          <Avatar a={x} size={46} />
          <View style={{ flex: 1 }}>
            <Text style={[st.title, { color: t.ink }]}>{x.name}</Text>
            <Text style={[st.meta, { color: t.soft }]}>
              {pl(S.reviews.filter((r) => r.user === x.name && !r.anon).length, 'review')} · {pl(followersOf(x.name).length, 'follower')}
            </Text>
          </View>
          <Btn label={isFol(x.name) ? 'Following' : 'Follow'} kind={isFol(x.name) ? 'ghost' : 'ink'} small onPress={() => api.toggleFol(x.name)} />
        </Pressable>
      ))
    );
  } else if (kind === 'locations') {
    body =
      from === 'busy' || from === null ? (
        <Empty>Looking for songs from “{w}”…</Empty>
      ) : from === 'err' ? (
        <Empty>Couldn’t look up places just now. Try again in a moment.</Empty>
      ) : !from.list.length ? (
        <Empty>No songs found from “{w}”.</Empty>
      ) : (
        <View>
          <Text style={[st.meta, { color: t.soft, marginBottom: 8 }]}>
            Songs from “{w}”{from.nm && from.nm < from.list.length ? ', the ones on Mosaic first' : ''}
          </Text>
          {from.list.map(songRow)}
          {from.who.length ? (
            <Text
              onPress={
                more
                  ? undefined
                  : () => {
                      setMore(true);
                      moreFrom(from).then(() => setMore(false));
                    }
              }
              style={[st.more, { color: t.ink, opacity: more ? 0.6 : 1 }]}
              accessibilityRole="button">
              {more ? 'Looking for more…' : `More songs from “${w}”`}
            </Text>
          ) : null}
        </View>
      );
  } else if (!res || (old && !(res[kind as 'songs' | 'artists'] || []).length)) body = <ActivityIndicator color={t.soft} style={{ marginTop: 30 }} />;
  else {
    const items = res[kind as 'songs' | 'artists'];
    if (items === null) body = <Empty>Search isn’t available right now. Profiles still work.</Empty>;
    else if (!items.length) body = <Empty>No {kind} found for “{w}”.</Empty>;
    else if (kind === 'artists')
      body = (res.artists || []).map((a, i) => (
        <View key={i} style={[st.row, { borderColor: t.line }]}>
          <Initial name={a.name} />
          <View style={{ flex: 1 }}>
            <Text style={[st.title, { color: t.ink }]}>{a.name}</Text>
            <Text style={[st.meta, { color: t.soft }]}>{a.genre}</Text>
          </View>
          <Btn label="See reviews" kind="ghost" small onPress={() => seeRevs(a.name)} />
        </View>
      ));
    else
      body = (res.songs || []).map(songRow);
  }

  return (
    <View>
      <Compass value={kind} onChange={setKind} t={t} />
      <Animated.View style={{ marginTop: 14, opacity: see }}>{body}</Animated.View>
    </View>
  );
}

function Initial({ name }: { name: string }) {
  const { t } = useTheme();
  return (
    <View style={[st.init, { backgroundColor: t.sunk }]}>
      <Text style={{ fontFamily: F.semibold, fontSize: 18, color: t.soft }}>{name.charAt(0).toUpperCase()}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  thumb: { width: 48, height: 48, borderRadius: 6 },
  init: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: F.semibold, fontSize: 15 },
  meta: { fontFamily: F.regular, fontSize: 13, marginTop: 2 },
  by: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  snip: { fontFamily: F.regular, fontSize: 13, marginTop: 3 },
  more: { alignSelf: 'center', fontFamily: F.semibold, fontSize: 13.5, textDecorationLine: 'underline', paddingVertical: 18 },
  tag: { fontFamily: F.semibold, fontSize: 11, borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
});
