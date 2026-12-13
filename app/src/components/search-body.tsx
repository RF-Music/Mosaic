import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar, Btn, Empty } from '@/components/bits';
import { Compass, type Kind } from '@/components/compass';
import { ReviewCard } from '@/components/review-card';
import * as api from '@/lib/api';
import { locSearch, searchItunes, searchReviews, snippet, type Hit, type Loc, type Res } from '@/lib/search';
import { S, emit, followersOf, isFol, myReview, revSong, useStore } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';
import { goPage, nav } from '@/lib/ui';
import { pl, rnum } from '@/lib/util';

// what a search shows, for whichever kind the wheel points at
export function SearchBody({ q, kind, setKind }: { q: string; kind: Kind; setKind: (k: Kind) => void }) {
  const { t } = useTheme();
  const v = useStore();
  const [res, setRes] = useState<Res | null>(null);
  const [locs, setLocs] = useState<Loc[] | null | 'busy' | 'err'>(null);
  const w = q.trim();

  useEffect(() => {
    if (w.length < 2) {
      setRes(null);
      return;
    }
    let live = true;
    setRes(null);
    searchItunes(w).then((r) => live && setRes(r));
    return () => {
      live = false;
    };
  }, [w]);
  useEffect(() => {
    if (kind !== 'locations' || w.length < 2) return;
    let live = true;
    setLocs('busy');
    const tm = setTimeout(() => locSearch(w).then((l) => live && setLocs(l === null ? 'err' : l)), 450);
    return () => {
      live = false;
      clearTimeout(tm);
    };
  }, [kind, w]);

  const rv = useMemo(() => (kind === 'reviews' && w.length >= 2 ? searchReviews(w) : null), [kind, w, v]);
  const pick = (it: Hit) => (myReview(it) ? nav.song(it) : nav.log({ song: it }));
  const seeRevs = (name: string) => {
    S.q = name;
    emit();
    goPage(0);
  };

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
                <ReviewCard key={r.id} r={r} v={v} />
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
              <Pressable key={r.id} onPress={() => nav.song(revSong(r))} style={[st.row, { borderColor: t.line }]}>
                {r.art ? <Image source={{ uri: r.art }} style={st.thumb} /> : <View style={[st.thumb, { backgroundColor: t.sunk }]} />}
                <View style={{ flex: 1 }}>
                  <Text style={[st.title, { color: t.ink }]} numberOfLines={1}>
                    {r.title}
                  </Text>
                  <Text style={[st.meta, { color: t.soft }]} numberOfLines={1}>
                    {r.artist} · {r.user} · {rnum(r.rating).toFixed(1)}★
                  </Text>
                  <Text style={[st.snip, { color: r.rename ? '#16894a' : t.ink }]} numberOfLines={2}>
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
        <Pressable key={x.id} onPress={() => nav.user(x.name, S.user)} style={[st.row, { borderColor: t.line }]}>
          <Avatar a={x} size={46} />
          <View style={{ flex: 1 }}>
            <Text style={[st.title, { color: t.ink }]}>{x.name}</Text>
            <Text style={[st.meta, { color: t.soft }]}>
              {pl(S.reviews.filter((r) => r.user === x.name).length, 'review')} · {pl(followersOf(x.name).length, 'follower')}
            </Text>
          </View>
          <Btn label={isFol(x.name) ? 'Following' : 'Follow'} kind={isFol(x.name) ? 'ghost' : 'ink'} small onPress={() => api.toggleFol(x.name)} />
        </Pressable>
      ))
    );
  } else if (kind === 'locations') {
    body =
      locs === 'busy' || locs === null ? (
        <Empty>Looking for artists from “{w}”…</Empty>
      ) : locs === 'err' ? (
        <Empty>Couldn’t look up places just now. Try again in a moment.</Empty>
      ) : !locs.length ? (
        <Empty>No artists found from “{w}”.</Empty>
      ) : (
        <View>
          <Text style={[st.meta, { color: t.soft, marginBottom: 8 }]}>Artists from “{w}”, the ones on Mosaic first</Text>
          {locs.map((a) => (
            <View key={a.name} style={[st.row, { borderColor: t.line }]}>
              <Initial name={a.name} />
              <View style={{ flex: 1 }}>
                <Text style={[st.title, { color: t.ink }]}>{a.name}</Text>
                <Text style={[st.meta, { color: t.soft }]} numberOfLines={1}>
                  {[a.place, a.tag].filter(Boolean).join(' · ')}
                  {a.n ? ' · ' + pl(a.n, 'review') + ' on Mosaic' : ''}
                </Text>
              </View>
              {a.n ? (
                <Btn label="See reviews" kind="ghost" small onPress={() => seeRevs(a.name)} />
              ) : (
                <Btn label="Find songs" kind="ghost" small onPress={() => nav.search(a.name)} />
              )}
            </View>
          ))}
        </View>
      );
  } else if (!res) body = <ActivityIndicator color={t.soft} style={{ marginTop: 30 }} />;
  else {
    const items = res[kind as 'songs' | 'albums' | 'artists'];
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
      body = (res[kind as 'songs' | 'albums'] || []).map((it, i) => (
        <Pressable key={i} onPress={() => pick(it)} style={[st.row, { borderColor: t.line }]}>
          <Pressable onPress={() => nav.song(it)} accessibilityLabel={`About “${it.title}”`}>
            <Image source={{ uri: it.thumb }} style={st.thumb} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={[st.title, { color: t.ink }]} numberOfLines={1}>
              {it.title}
            </Text>
            <Text style={[st.meta, { color: t.soft }]} numberOfLines={1}>
              {it.artist}
              {it.type === 'Album' && it.album ? ' · ' + it.album : ''}
            </Text>
          </View>
          {myReview(it) ? <Text style={[st.tag, { color: t.ink, borderColor: t.line }]}>Logged</Text> : null}
        </Pressable>
      ));
  }

  return (
    <View>
      <Compass value={kind} onChange={setKind} t={t} />
      <View style={{ marginTop: 14 }}>{body}</View>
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
  snip: { fontFamily: F.regular, fontSize: 13, marginTop: 3 },
  tag: { fontFamily: F.semibold, fontSize: 11, borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
});
