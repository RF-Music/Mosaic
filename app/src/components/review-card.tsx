import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Stars } from '@/components/stars';
import { C, F } from '@/constants/theme';
import { artAt, type Review } from '@/lib/feed';

// A review card: artwork on the left, the song and the review on the right, and who logged it with the
// rating and the buttons along the bottom. Behind it all, a soft blur of the artwork, as on the website.
export const ReviewCard = memo(function ReviewCard({ review }: { review: Review }) {
  const r = review;
  return (
    <View style={s.card}>
      {r.art ? (
        <Image source={{ uri: artAt(r.art, 100) }} style={[StyleSheet.absoluteFill, s.glow]} contentFit="cover" blurRadius={36} />
      ) : null}
      <LinearGradient
        colors={['rgba(12,11,15,0.30)', 'rgba(12,11,15,0.62)', 'rgba(12,11,15,0.86)']}
        style={StyleSheet.absoluteFill}
      />

      <View style={s.top}>
        <View style={s.artBox}>
          {r.art ? (
            <Image source={{ uri: artAt(r.art, 600) }} style={s.art} contentFit="cover" transition={160} />
          ) : (
            <View style={[s.art, s.noArt]}>
              <SymbolView name="music.note" size={30} weight="ultraLight" tintColor={C.faint} />
            </View>
          )}
        </View>

        <View style={s.info}>
          <View style={s.head}>
            <View style={{ flex: 1 }}>
              <Text style={s.title} numberOfLines={2}>
                {r.title}
              </Text>
              <Text style={s.artist} numberOfLines={1}>
                {r.artist}
              </Text>
            </View>
            <SymbolView name="ear" size={21} weight="light" tintColor={C.ink} />
          </View>
          {r.body ? (
            <Text style={s.body} numberOfLines={7}>
              {r.body}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={s.foot}>
        <Avatar author={r.author} />
        {r.rating != null ? (
          <View style={s.rate}>
            <Stars value={r.rating} />
            <Text style={s.rateNum}>{r.rating.toFixed(1)}</Text>
          </View>
        ) : null}
        <View style={{ flex: 1 }} />
        <Act icon="square.grid.2x2" label="Tile" />
        <Act icon="heart" label="Likes" count={r.likes} />
        <Act icon="bubble.right" label="Comments" count={r.comments} />
        <Act icon="paperplane" label="Share" />
      </View>
    </View>
  );
});

function Avatar({ author }: { author: Review['author'] }) {
  if (author?.pic) {
    return <Image source={{ uri: author.pic }} style={s.avatar} accessibilityLabel={author.name} />;
  }
  return (
    <View style={[s.avatar, s.noAvatar]} accessibilityLabel={author ? author.name : 'Anonymous'}>
      <SymbolView name="person.fill" size={15} tintColor="rgba(255,255,255,0.75)" />
    </View>
  );
}

function Act({ icon, label, count }: { icon: SymbolViewProps['name']; label: string; count?: number }) {
  return (
    <View style={s.act} accessibilityLabel={count ? `${label}: ${count}` : label}>
      <SymbolView name={icon} size={20} weight="light" tintColor={C.ink} />
      {count ? <Text style={s.count}>{count}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    borderRadius: 26,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.line,
    backgroundColor: C.surface,
    padding: 12,
  },
  glow: { transform: [{ scale: 1.35 }] },
  top: { flexDirection: 'row', gap: 14 },
  artBox: { width: '45%' },
  art: { width: '100%', aspectRatio: 1, borderRadius: 6 },
  noArt: { backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  title: { fontFamily: F.bold, fontSize: 19, lineHeight: 23, color: C.ink },
  artist: { fontFamily: F.medium, fontSize: 15, lineHeight: 20, color: 'rgba(255,255,255,0.88)', marginTop: 3 },
  body: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: C.ink, marginTop: 10 },
  foot: { flexDirection: 'row', alignItems: 'center', marginTop: 12, gap: 2 },
  avatar: { width: 30, height: 30, borderRadius: 15, marginRight: 8 },
  noAvatar: { backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' },
  rate: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rateNum: { fontFamily: F.bold, fontSize: 17, color: C.ink },
  act: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 5 },
  count: { fontFamily: F.medium, fontSize: 13, color: C.ink },
});
