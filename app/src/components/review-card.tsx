import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView } from 'expo-symbols';
import { memo, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import { Vivid } from '@/components/art-blur';
import { AnonAvatar, Avatar, StarBar } from '@/components/bits';
import { Comments } from '@/components/comments';
import { CoverBack } from '@/components/cover-back';
import { Ear } from '@/components/ear';
import { Flip } from '@/components/flip';
import { Pop, Press } from '@/components/press';
import { ShareTray } from '@/components/share-tray';
import { WordText } from '@/components/word-box';
import * as api from '@/lib/api';
import { ease, knock, tick } from '@/lib/motion';
import { ANON, S, acct, cardSig, cmN, emit, inLater, likeN, liked, logged, mosHasRev, revSong, shN, songAvg, useSel, type Review } from '@/lib/store';
import { F } from '@/lib/theme';
import { nav } from '@/lib/ui';
import { artAt, hueGrad, numS, okArt } from '@/lib/util';

// A review card, as the home page draws it, everywhere reviews are listed: artwork on the left (tap it and it turns over to show the
// song's details), the song and the review on the right, the ear at the top right (tap to hear it; your apps drop down) with your
// pencil on your own, and along the bottom who felt it and their stars (centred together under the artwork), and tile, like, comment,
// share and feel later. Under who it's by is the song's average, to two places, once more than one person has felt it (avg off leaves it out:
// the song's own page has it big at the top). Behind it all, a soft blur of the artwork (light enough that its colours and shapes still
// show). Words are white on every look, as on the website.
// Each card keeps an eye on what it shows (cardSig) and redraws itself only when that changes: a like redraws the one you liked.
export const ReviewCard = memo(function ReviewCard({ r, hl, avg = true }: { r: Review; hl?: boolean; avg?: boolean }) {
  useSel(() => cardSig(r));
  // the card itself: its song plays from the ear only while some of it is on screen
  const card = useRef<ComponentRef<typeof View>>(null);
  const [flip, setFlip] = useState(false);
  const [share, setShare] = useState(false);
  const own = r.user === S.user && !r.via;
  // posted anonymously (yours too): the hat and glasses, never the writer's picture
  const an = r.anon || r.user === ANON;
  const s = revSong(r);
  const av = avg ? songAvg(s) : 0;
  const open = !!S.cm[r.id];
  const g = hueGrad(r.title + r.artist, 34, 24);
  return (
    <View ref={card} style={[st.card, hl && st.hl]}>
      {/* the glow is several layers blended together, which is slow to draw: the phone keeps the finished picture of it (rasterized),
          so scrolling only moves that along */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none" collapsable={false} shouldRasterizeIOS renderToHardwareTextureAndroid>
        {okArt(r.art) ? (
          <Image source={{ uri: artAt(r.art, 200) }} style={[StyleSheet.absoluteFill, st.glow]} contentFit="cover" blurRadius={20} />
        ) : (
          <LinearGradient colors={g} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        )}
        <LinearGradient colors={['rgba(12,11,15,0.26)', 'rgba(12,11,15,0.56)', 'rgba(12,11,15,0.84)']} style={StyleSheet.absoluteFill} />
        {/* the artwork's colours back over the shade: a vivid glow, no lighter under the words */}
        {okArt(r.art) ? (
          <Vivid>
            <Image source={{ uri: artAt(r.art, 200) }} style={[StyleSheet.absoluteFill, st.glow]} contentFit="cover" blurRadius={20} />
          </Vivid>
        ) : null}
      </View>

      {r.via ? <Text style={st.via}>↻ {r.via} reposted</Text> : null}
      <View style={st.top}>
        <Flip
          on={flip}
          onChange={setFlip}
          style={st.artBox}
          front={<Cover r={r} />}
          back={<CoverBack s={s} size={150} posted={r.date} />}
        />
        <View style={st.info}>
          <View style={st.head}>
            <View style={{ flex: 1 }}>
              <Text style={st.title} numberOfLines={2} onPress={() => nav.song(s)} suppressHighlighting>
                {r.title}
              </Text>
              <Text style={st.artist} numberOfLines={1}>
                {r.artist}
              </Text>
              {av ? (
                <View style={st.avg} accessible accessibilityLabel={`Average ${av.toFixed(2)} out of 5 stars`}>
                  <Text style={st.avgT}>Avg</Text>
                  <Text style={[st.avgT, { fontFamily: F.semibold }]}>{av.toFixed(2)}</Text>
                  <StarBar value={av} width={64} color="#fff" empty="rgba(255,255,255,0.28)" />
                </View>
              ) : null}
            </View>
            <View style={st.tr}>
              <Ear k={'rv:' + r.id} song={s} clip={r.clip} size={21} within={card} />
              {own ? (
                <Press onPress={() => nav.log({ id: r.id })} hitSlop={8} accessibilityLabel="Edit your review" box={{ marginTop: 10 }}>
                  <SymbolView name="pencil" size={15} weight="light" tintColor="#fff" />
                </Press>
              ) : null}
            </View>
          </View>
          {/* the review, in the middle of the space left under the title */}
          {r.text ? (
            <View style={st.words}>
              <WordText text={r.text} style={st.body} lines={7} />
            </View>
          ) : null}
        </View>
      </View>

      <View style={st.foot}>
        {/* as wide as the artwork, with the picture and the stars in the middle of it. (The stars leave a sliver empty after the last one, so
            they're let out by that much: it's what you see that's centred) */}
        <View style={st.who}>
          {an ? (
            <View accessibilityLabel="Posted anonymously" style={{ marginRight: 8 }}>
              <AnonAvatar size={30} />
            </View>
          ) : (
            <Press onPress={() => nav.user(r.user, S.user)} accessibilityLabel={r.user + "'s profile"} box={{ marginRight: 8 }}>
              <Avatar a={acct(r.user)} size={30} />
            </Press>
          )}
          <View style={{ marginRight: -3 }}>
            <StarBar value={r.rating} width={96} color="#fff" empty="rgba(255,255,255,0.22)" label={`${r.rating} out of 5 stars`} />
          </View>
        </View>
        <View style={{ flex: 1 }} />
        <Acts
          r={r}
          open={open}
          share={share}
          onShare={() => {
            ease();
            setShare((x) => !x);
          }}
        />
      </View>

      {share ? <ShareTray r={r} /> : null}
      {open && S.social ? (
        <View style={st.cmts}>
          <Comments r={r} />
        </View>
      ) : null}
    </View>
  );
});

function Cover({ r }: { r: Review }) {
  const g = hueGrad(r.title + r.artist);
  return (
    <View style={{ flex: 1 }}>
      <LinearGradient colors={g} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { padding: 8, justifyContent: 'flex-end' }]}>
        <Text style={st.coverT} numberOfLines={3}>
          {r.title.slice(0, 22)}
        </Text>
      </LinearGradient>
      {okArt(r.art) ? <Image source={{ uri: artAt(r.art, 600) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={160} /> : null}
    </View>
  );
}

const GRID = (
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={1.8} strokeLinejoin="round">
    <Rect x={3.5} y={3.5} width={7} height={7} rx={1.6} />
    <Rect x={13.5} y={3.5} width={7} height={7} rx={1.6} />
    <Rect x={3.5} y={13.5} width={7} height={7} rx={1.6} />
    <Rect x={13.5} y={13.5} width={7} height={7} rx={1.6} />
  </Svg>
);
const GRID_ON = (
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="#ff63ad" stroke="#ff63ad" strokeWidth={1.8} strokeLinejoin="round">
    <Rect x={3.5} y={3.5} width={7} height={7} rx={1.6} />
    <Rect x={13.5} y={3.5} width={7} height={7} rx={1.6} />
    <Rect x={3.5} y={13.5} width={7} height={7} rx={1.6} />
    <Rect x={13.5} y={13.5} width={7} height={7} rx={1.6} />
  </Svg>
);

// tile, like, comments, share and feel later; like, comments and share with their counts (an infinite one is ∞), tile just on or off
function Acts({ r, open, share, onShare }: { r: Review; open: boolean; share: boolean; onShare: () => void }) {
  const lk = liked(r.id);
  const tl = mosHasRev(r.id);
  const s = revSong(r);
  return (
    <View style={st.acts}>
      {S.user && S.mosOK ? (
        <Act
          label={tl ? 'Tiled: take this review out of your mosaic' : 'Tile this review'}
          onPress={() => {
            if (tl) tick();
            else knock();
            api.tileToggle(s, r.id);
          }}>
          <Pop on={tl}>{tl ? GRID_ON : GRID}</Pop>
        </Act>
      ) : null}
      {S.social ? (
        <>
          <Act
            label="Like"
            n={likeN(r.id)}
            onPress={() => {
              if (lk) tick();
              else knock();
              api.toggleLike(r.id);
            }}>
            <Pop on={lk}>
              <SymbolView name={lk ? 'heart.fill' : 'heart'} size={21} weight="light" tintColor={lk ? '#ff63ad' : '#fff'} />
            </Pop>
          </Act>
          <Act
            label="Comments"
            n={cmN(r.id)}
            onPress={() => {
              ease();
              S.cm[r.id] = !open;
              emit();
            }}>
            <SymbolView name={open ? 'bubble.right.fill' : 'bubble.right'} size={20} weight="light" tintColor="#fff" />
          </Act>
        </>
      ) : null}
      <Act label="Share" n={shN(r.id)} onPress={onShare}>
        <SymbolView name={share ? 'paperplane.fill' : 'paperplane'} size={20} weight="light" tintColor="#fff" />
      </Act>
      {S.laterOK && !logged(s) ? (
        <Act
          label={inLater(s) ? 'Remove from feel later' : 'Feel later'}
          onPress={() => {
            tick();
            api.toggleLater(s);
          }}>
          <Pop on={inLater(s)}>
            <SymbolView name={inLater(s) ? 'bookmark.fill' : 'bookmark'} size={19} weight="light" tintColor="#fff" />
          </Pop>
        </Act>
      ) : null}
    </View>
  );
}

function Act({ label, n, onPress, children }: { label: string; n?: number; onPress: () => void; children: React.ReactNode }) {
  return (
    <Press onPress={onPress} hitSlop={4} style={st.act} accessibilityLabel={n ? `${label}: ${numS(n)}` : label}>
      {children}
      {n ? <Text style={[st.count, n === Infinity && { fontSize: 15, marginTop: -6 }]}>{numS(n)}</Text> : null}
    </Press>
  );
}

const st = StyleSheet.create({
  card: { borderRadius: 26, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.14)', backgroundColor: '#16151a', padding: 12 },
  hl: { borderColor: '#ff63ad', borderWidth: 1.5 },
  glow: { transform: [{ scale: 1.2 }] },
  via: { fontFamily: F.medium, fontSize: 12, color: 'rgba(255,255,255,0.75)', marginBottom: 8 },
  top: { flexDirection: 'row', gap: 14 },
  artBox: { width: '45%', aspectRatio: 1 },
  coverT: { fontFamily: F.semibold, fontSize: 14, color: '#fff' },
  info: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  tr: { alignItems: 'center', minWidth: 24, zIndex: 5 },
  title: { fontFamily: F.bold, fontSize: 18, lineHeight: 22, color: '#fff' },
  artist: { fontFamily: F.medium, fontSize: 14.5, lineHeight: 19, color: 'rgba(255,255,255,0.88)', marginTop: 3 },
  avg: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5, opacity: 0.8 },
  avgT: { fontFamily: F.medium, fontSize: 12, color: '#fff' },
  body: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: '#fff', textAlign: 'center' },
  words: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 2 },
  foot: { flexDirection: 'row', alignItems: 'center', marginTop: 12, gap: 2 },
  // (artBox's width; it gives way first if the buttons need more room)
  who: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', width: '45%', minWidth: 134, flexShrink: 1 },
  acts: { flexDirection: 'row', alignItems: 'center' },
  act: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 4, minHeight: 32 },
  count: { fontFamily: F.medium, fontSize: 12.5, color: '#fff' },
  cmts: { marginTop: 12, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.18)' },
});
