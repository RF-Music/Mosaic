import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { BackLink, Empty, H } from '@/components/bits';
import { useChrome } from '@/components/page';
import { Press } from '@/components/press';
import { ReviewCard } from '@/components/review-card';
import { tick } from '@/lib/motion';
import { useHideOnScroll } from '@/lib/scroll';
import { S, useStore, type Review } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';

type Row = { r: Review; said?: string; n?: number };

// My likes and comments: the reviews you've liked (most recently liked first) and the ones you've commented on (most recent comment
// first, with your last comment over each), switched with the two pills at the top
export default function LikesScreen() {
  const { t } = useTheme();
  const v = useStore();
  const c = useChrome();
  const onScroll = useHideOnScroll();
  const [tab, setTab] = useState<'likes' | 'comments'>('likes');

  const { likes, comments } = useMemo(() => {
    const me = S.user;
    const byId = new Map(S.reviews.map((r) => [String(r.id), r] as const));
    const likes: Row[] = [];
    const comments: (Row & { at: string; cid: number })[] = [];
    if (me) {
      Object.keys(S.likes).forEach((rid) => {
        const r = byId.get(rid);
        if (r && (S.likes[rid] || []).includes(me)) likes.push({ r });
      });
      const at = (x: Row) => (S.likeAt[x.r.id] || {})[me] || '';
      likes.sort((a, b) => (at(a) < at(b) ? 1 : at(a) > at(b) ? -1 : Number(b.r.id) - Number(a.r.id)));
      Object.keys(S.comments).forEach((rid) => {
        const mine = (S.comments[rid] || []).filter((x) => x.user === me);
        const r = byId.get(rid);
        if (!r || !mine.length) return;
        const last = mine[mine.length - 1];
        comments.push({ r, said: last.text, n: mine.length, at: last.date, cid: Number(last.id) || 0 });
      });
      comments.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.cid - a.cid));
    }
    return { likes, comments };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v]);

  const rows: Row[] = tab === 'likes' ? likes : comments;
  const pill = (k: 'likes' | 'comments', label: string, n: number) => {
    const on = tab === k;
    return (
      <Press
        give={0.94}
        onPress={() => {
          if (!on) tick();
          setTab(k);
        }}
        style={[st.pill, on ? { backgroundColor: t.ink, borderColor: t.ink } : { borderColor: t.dark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.15)' }]}
        accessibilityState={{ selected: on }}>
        <Text style={[st.pillT, { color: on ? t.bg : t.ink }]}>
          {label} <Text style={{ fontFamily: F.regular, opacity: 0.7 }}>{n}</Text>
        </Text>
      </Press>
    );
  };

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: t.bg }}
      data={S.social ? rows : []}
      extraData={v}
      keyExtractor={(x) => tab + ':' + x.r.id}
      renderItem={({ item }) => (
        <View>
          {item.said ? (
            <Text style={[st.said, { color: t.soft }]} numberOfLines={2}>
              You{item.n && item.n > 1 ? ` (${item.n} comments)` : ''}: <Text style={{ color: t.ink }}>“{item.said}”</Text>
            </Text>
          ) : null}
          <ReviewCard r={item.r} />
        </View>
      )}
      ItemSeparatorComponent={Gap}
      contentContainerStyle={{ paddingTop: c.top, paddingBottom: c.bottom, paddingHorizontal: 12 }}
      onScroll={onScroll}
      scrollEventThrottle={32}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      initialNumToRender={4}
      windowSize={7}
      ListHeaderComponent={
        <View style={{ marginBottom: 14 }}>
          <BackLink />
          <H>My likes and comments</H>
          <View style={st.pills}>
            {pill('likes', 'Likes', likes.length)}
            {pill('comments', 'Comments', comments.length)}
          </View>
        </View>
      }
      ListEmptyComponent={
        <Empty>
          {!S.social
            ? 'Likes and comments aren’t available right now. Try again in a moment.'
            : tab === 'likes'
              ? 'Reviews you like will show up here. Double tap a cover on Listen, or tap the heart on a review.'
              : 'Reviews you comment on will show up here.'}
        </Empty>
      }
    />
  );
}

function Gap() {
  return <View style={{ height: 14 }} />;
}

const st = StyleSheet.create({
  pills: { flexDirection: 'row', gap: 8, marginTop: 12 },
  pill: { height: 32, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, justifyContent: 'center' },
  pillT: { fontFamily: F.semibold, fontSize: 13 },
  said: { fontFamily: F.regular, fontSize: 13, lineHeight: 18, marginBottom: 6, marginHorizontal: 4 },
});
