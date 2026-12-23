import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView } from 'expo-symbols';
import { memo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import { Vivid } from '@/components/art-blur';
import { AnonAvatar, Avatar, StarBar } from '@/components/bits';
import { CoverBack, type Fact } from '@/components/cover-back';
import { Ear } from '@/components/ear';
import { Flip } from '@/components/flip';
import { Pop, Press } from '@/components/press';
import { ShareTray } from '@/components/share-tray';
import { WordText } from '@/components/word-box';
import * as api from '@/lib/api';
import { fmtDay, fmtLen, fmtRel, fmtTotal, useInfo } from '@/lib/info';
import { ease, knock, tick } from '@/lib/motion';
import { ANON, S, acct, cardSig, cmN, emit, inLater, likeN, liked, logged, mosHasRev, revSong, shN, songReviews, tileN, useSel, type Review } from '@/lib/store';
import { F } from '@/lib/theme';
import { nav } from '@/lib/ui';
import { artAt, hueGrad, numS, okArt, pl, rnum } from '@/lib/util';

// A review card, as the home page draws it, everywhere reviews are listed: artwork on the left (tap it and it turns over to show the
// song's details), the song and the review on the right, the ear at the top right (tap to hear it; your apps drop down) with your
// pencil on your own, and along the bottom who logged it, the stars, and tile, like, comment, share and listen later. Behind it all,
// a soft blur of the artwork (light enough that its colours and shapes still show). Words are white on every look, as on the website.
// Each card keeps an eye on what it shows (cardSig) and redraws itself only when that changes: a like redraws the one you liked.
export const ReviewCard = memo(function ReviewCard({ r, hl }: { r: Review; hl?: boolean }) {
  useSel(() => cardSig(r));
  // the card itself: its song plays from the ear only while some of it is on screen
  const card = useRef<ComponentRef<typeof View>>(null);
  const [flip, setFlip] = useState(false);
  const [share, setShare] = useState(false);
  const [tracks, setTracks] = useState(false);
  const own = r.user === S.user && !r.via;
  // posted anonymously (yours too): the ? picture, never the writer's
  const an = r.anon || r.user === ANON;
  const s = revSong(r);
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
          back={<Back r={r} />}
        />
        <View style={st.info}>
          <View style={st.head}>
            <View style={{ flex: 1 }}>
              <Text style={st.title} numberOfLines={2} onPress={() => nav.song(s)} suppressHighlighting>
                {r.title}
              </Text>
              <View style={st.artistRow}>
                <Text style={st.artist} numberOfLines={1}>
                  {r.artist}
                </Text>
                {r.type === 'Album' ? (
                  <Pressable
                    onPress={() => {
                      if (!r.tracks) return;
                      ease();
                      setTracks((x) => !x);
                    }}
                    style={st.albTag}
                    hitSlop={6}
                    accessibilityLabel={r.tracks ? `Show the ${pl(r.tracks.length, 'song')} ${r.user} rated on this album` : 'Album'}>
                    <Text style={st.albT}>Album</Text>
                    {r.tracks ? <SymbolView name={tracks ? 'chevron.down' : 'chevron.right'} size={8} weight="bold" tintColor="#fff" /> : null}
                  </Pressable>
                ) : null}
              </View>
            </View>
            <View style={st.tr}>
              <Ear k={'rv:' + r.id} song={{ ...s, tracks: r.tracks }} clip={r.clip} size={21} within={card} />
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

      {tracks && r.tracks ? <Tracks r={r} /> : null}

      <View style={st.foot}>
        {an ? (
          <View accessibilityLabel="Posted anonymously" style={{ marginRight: 8 }}>
            <AnonAvatar size={30} />
          </View>
        ) : (
          <Press onPress={() => nav.user(r.user, S.user)} accessibilityLabel={r.user + "'s profile"} box={{ marginRight: 8 }}>
            <Avatar a={acct(r.user)} size={30} />
          </Press>
        )}
        <View style={st.rate}>
          <StarBar value={r.rating} width={90} color="#fff" empty="rgba(255,255,255,0.22)" />
          <Text style={st.rateNum}>{rnum(r.rating).toFixed(1)}</Text>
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
      {open && S.social ? <Comments r={r} /> : null}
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

// the back of a cover, laid out to fill its square: how everyone rated it big at the top, then (for a song) its album with room for
// two lines, then the rest in a two-by-two grid; the details fill in as they arrive (a song's own page has the same back, bigger)
function Back({ r }: { r: Review }) {
  const s = revSong(r);
  useSel(() =>
    songReviews(s)
      .map((x) => x.rating)
      .join(),
  );
  const o = useInfo(s) || {};
  const rs = songReviews(s),
    n = rs.length,
    av = n ? rs.reduce((a, x) => a + rnum(x.rating), 0) / n : 0;
  const w = !!o.busy;
  // short (14 Dec, or Sep 2025 for an older one) so it fits at the details' one size
  const posted = fmtDay(r.date);
  const facts: Fact[] =
    r.type === 'Album'
      ? [
          ['calendar', 'Released', fmtRel(o), w],
          ['clock', 'Length', fmtTotal(o.ms), w],
          ['music.note.list', 'Tracks', o.count ? String(o.count) : '', w],
          ['pencil.line', 'Posted', posted, false],
        ]
      : [
          ['calendar', 'Released', fmtRel(o), w],
          ['clock', 'Length', fmtLen(o.ms), w],
          ['metronome', 'BPM', o.bpm ? String(o.bpm) : '', w || !!o.bpmBusy],
          ['pencil.line', 'Posted', posted, false],
        ];
  return <CoverBack art={r.art} avg={av} n={n} album={r.type !== 'Album' ? [o.album || '', w] : undefined} facts={facts} />;
}

// an album review's rated songs, best first (same rating: album order); equal ratings share a place, 1-3 get gold, silver and bronze
const MEDAL = ['', '#e2b33c', '#c9ccd3', '#c9824a'];
function Tracks({ r }: { r: Review }) {
  const t = r.tracks!.map((x, i) => ({ x, i, v: rnum(x.r) })).sort((a, b) => b.v - a.v || a.i - b.i);
  let rk = 0,
    pv: number | null = null;
  return (
    <View style={st.trk}>
      <Text style={st.trkH}>{pl(t.length, 'song')} rated</Text>
      {t.map((o, j) => {
        if (o.v !== pv) {
          rk = j + 1;
          pv = o.v;
        }
        return (
          <View key={j} style={st.trkRow}>
            <View style={[st.trkN, rk < 4 && { borderColor: MEDAL[rk], borderWidth: 1.5 }]}>
              <Text style={[st.trkNT, rk < 4 && { color: MEDAL[rk] }]}>{rk}</Text>
            </View>
            <Text style={st.trkT} numberOfLines={1}>
              {o.x.t}
            </Text>
            <Text style={st.trkV}>★ {o.v.toFixed(1)}</Text>
          </View>
        );
      })}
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

// tile, like, comments, share and listen later, with their counts (an infinite one is ∞)
function Acts({ r, open, share, onShare }: { r: Review; open: boolean; share: boolean; onShare: () => void }) {
  const lk = liked(r.id);
  const tl = mosHasRev(r.id);
  const s = revSong(r);
  return (
    <View style={st.acts}>
      {S.user && S.mosOK ? (
        <Act
          label={tl ? 'Tiled: take this review out of your mosaic' : 'Tile this review'}
          n={tileN(r.id)}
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
          label={inLater(s) ? 'Remove from listen later' : 'Listen later'}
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

// the comments under a review: read them, add yours, take yours away
export function Comments({ r }: { r: Review }) {
  useSel(() => (S.comments[r.id] || []).map((c) => c.id).join());
  const cm = S.comments[r.id] || [];
  const [txt, setTxt] = useState(S.draft[r.id] || '');
  const [busy, setBusy] = useState(false);
  const post = async () => {
    const v = txt.trim();
    if (!v || busy) return;
    setBusy(true);
    const res = await api.addComment(r.id, v.slice(0, 300));
    setBusy(false);
    if (!res.error) {
      setTxt('');
      S.draft[r.id] = '';
    }
  };
  return (
    <View style={st.cmts}>
      {cm.map((c) => (
        <View key={c.id} style={st.cm}>
          <Text style={st.cmT}>
            <Text style={{ fontFamily: F.bold }} onPress={() => nav.user(c.user, S.user)}>
              {c.user}
            </Text>{' '}
            {c.text} <Text style={{ color: 'rgba(255,255,255,0.55)', fontSize: 11.5 }}>{c.date}</Text>
          </Text>
          {c.user === S.user ? (
            <Pressable onPress={() => api.delComment(c.id, r.id)} hitSlop={8} accessibilityLabel="Delete comment">
              <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 16 }}>×</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
      <View style={st.cmf}>
        <TextInput
          value={txt}
          onChangeText={(x) => {
            setTxt(x);
            S.draft[r.id] = x;
          }}
          placeholder="Add a comment"
          placeholderTextColor="rgba(255,255,255,0.45)"
          maxLength={300}
          style={st.cmIn}
          keyboardAppearance="dark"
          returnKeyType="send"
          onSubmitEditing={post}
        />
        <Press onPress={post} give={0.93} style={[st.post, (!txt.trim() || busy) && { opacity: 0.5 }]}>
          <Text style={st.postT}>Post</Text>
        </Press>
      </View>
    </View>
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
  artistRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  artist: { fontFamily: F.medium, fontSize: 14.5, lineHeight: 19, color: 'rgba(255,255,255,0.88)', flexShrink: 1 },
  albTag: { flexDirection: 'row', alignItems: 'center', gap: 3, borderWidth: 0.75, borderColor: 'rgba(255,255,255,0.45)', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 },
  albT: { fontFamily: F.semibold, fontSize: 10, color: '#fff' },
  body: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: '#fff', textAlign: 'center' },
  words: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 2 },
  foot: { flexDirection: 'row', alignItems: 'center', marginTop: 12, gap: 2 },
  rate: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rateNum: { fontFamily: F.bold, fontSize: 16, color: '#fff' },
  acts: { flexDirection: 'row', alignItems: 'center' },
  act: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 4, minHeight: 32 },
  count: { fontFamily: F.medium, fontSize: 12.5, color: '#fff' },
  trk: { marginTop: 10, padding: 10, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.3)' },
  trkH: { fontFamily: F.semibold, fontSize: 12, color: 'rgba(255,255,255,0.75)', marginBottom: 6 },
  trkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3 },
  trkN: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  trkNT: { fontFamily: F.bold, fontSize: 10.5, color: '#fff' },
  trkT: { flex: 1, fontFamily: F.regular, fontSize: 13, color: '#fff' },
  trkV: { fontFamily: F.semibold, fontSize: 12, color: '#fff' },
  cmts: { marginTop: 12, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.18)', gap: 6 },
  cm: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  cmT: { flex: 1, fontFamily: F.regular, fontSize: 13.5, lineHeight: 19, color: '#fff' },
  cmf: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  cmIn: { flex: 1, height: 36, borderRadius: 18, borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', paddingHorizontal: 12, color: '#fff', fontFamily: F.regular, fontSize: 14 },
  post: { height: 32, paddingHorizontal: 14, borderRadius: 16, backgroundColor: '#fff', justifyContent: 'center' },
  postT: { fontFamily: F.semibold, fontSize: 12.5, color: '#16151a' },
});
