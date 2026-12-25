import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Animated, Linking, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { ArtBlur } from '@/components/art-blur';
import { BackLink, Empty, PlatLogo, StarBar } from '@/components/bits';
import { CoverBack, type Fact } from '@/components/cover-back';
import { Ear } from '@/components/ear';
import { Flip } from '@/components/flip';
import { LoggedMark } from '@/components/logged-mark';
import { useChrome } from '@/components/page';
import { Pop, Press, usePresence } from '@/components/press';
import { RatingCurve, starLab } from '@/components/rating-curve';
import { ReviewCard } from '@/components/review-card';
import * as api from '@/lib/api';
import { fmtDay, fmtLen, fmtRel, fmtTotal, okDate, useInfo } from '@/lib/info';
import { knock, Motion, tick, useSettled } from '@/lib/motion';
import { platUrl } from '@/lib/plat';
import { useHideOnScroll } from '@/lib/scroll';
import { S, emit, gKey, inLater, logged, myReview, songReviews, useSel, type SongRef } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';
import { goPage, nav, songFromParams, useStill } from '@/lib/ui';
import { artAt, hueGrad, okArt, pl, rnum } from '@/lib/util';

// A song's (or album's) page, as in the home-screen app: behind it the artwork, blurred and as wide as the screen, spreading out from
// the cover as in Listen; the cover big across the top. Tap the artwork and it turns over to show the details, laid out as on the
// home page's cards (plus where the artist is from, with its globe). Under it, Felt or Not felt with the pencil (or the +) and
// the ear (tap it to hear the song) right beside it, then the name and who it's by, then the rating and its graph, where you
// listen, an album's tracks, and every review of it. Songs aren't tiled from here: tiles come from reviews.
export default function SongScreen() {
  const { t } = useTheme();
  const c = useChrome();
  const p = useLocalSearchParams<Record<string, string>>();
  const s = useMemo(() => songFromParams(p), [p]) as SongRef;
  // (what this page shows, as one value: it redraws when its own reviews or your lists change, not for every like. Its cards look
  // after themselves)
  const sig = useSel(() =>
    s
      ? [
          songReviews(s)
            .map((r) => r.id + ':' + r.rating)
            .join(),
          S.loadedAt,
          S.user,
          myReview(s)?.id,
          logged(s),
          inLater(s),
          S.laterOK,
          S.platOK ? S.plats.join() : '-',
        ].join('|')
      : '',
  );
  // once it's slid in: the reviews further down, which would hold up its opening
  const settled = useSettled();
  const { width } = useWindowDimensions();
  const onScroll = useHideOnScroll();
  // a finger sliding along the rating graph holds the page still
  const still = useStill();
  const sc = useRef<ComponentRef<typeof ScrollView>>(null);
  const [flip, setFlip] = useState(false);
  // your apps, open beside the ear: Listen later steps aside for them
  const [apps, setApps] = useState(false);
  const later = usePresence(!apps);
  const [sdist, setSdist] = useState<number | null>(null);
  const [ys, setYs] = useState<Record<string, number>>({});
  const [listY, setListY] = useState(0);
  // the middle of the cover, so the blur behind it spreads out from it
  const [mid, setMid] = useState<number | null>(null);
  const o = useInfo(s) || {};
  const alb = s.type === 'Album',
    what = alb ? 'album' : 'song';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rs = useMemo(() => (s ? songReviews(s) : []), [s, sig]);
  const n = rs.length,
    avg = n ? rs.reduce((a, r) => a + rnum(r.rating), 0) / n : 0;
  const mine = myReview(s);
  const shown = (sdist == null ? rs : rs.filter((r) => Math.round(rnum(r.rating) * 10) === Math.round(sdist * 10))).sort((a, b) => b.id - a.id);
  // one rating's reviews, or all of them again: the new list comes up softly
  const [show] = useState(() => new Animated.Value(1));
  const [pickRating] = useState(() => (v: number | null) => {
    tick();
    setSdist(v);
    if (Motion.calm) return;
    show.setValue(0.1);
    Animated.timing(show, { toValue: 1, duration: 260, useNativeDriver: true }).start();
  });
  const gk = gKey(s);
  const hl = p.hl || '';
  const A = width - 28;

  // a link to one review (from a notification): bring it into view
  useEffect(() => {
    if (!hl || ys[hl] == null) return;
    const y = listY + ys[hl];
    setTimeout(() => sc.current?.scrollTo({ y: Math.max(0, y - 140), animated: true }), 250);
  }, [hl, ys, listY]);

  if (!s) return <Empty>That page isn’t here any more.</Empty>;
  const art = okArt(s.art) ? s.art! : '';
  const g = hueGrad(s.title + s.artist);

  // the back of the cover: the home page's card back, blown up to fit this cover. Where a card has when its review was posted, this
  // has when someone first logged it here; where the artist is from gets a line of its own (with its globe) under the album
  const first = rs
    .map((r) => okDate(r.date))
    .filter(Boolean)
    .sort()[0];
  const facts: Fact[] = alb
    ? [
        ['calendar', 'Released', fmtRel(o), !!o.busy],
        ['clock', 'Length', fmtTotal(o.ms), !!o.busy],
        ['music.note.list', 'Tracks', o.count ? String(o.count) : '', !!o.busy],
        ['pencil.line', 'First felt', fmtDay(first), false],
      ]
    : [
        ['calendar', 'Released', fmtRel(o), !!o.busy],
        ['clock', 'Length', fmtLen(o.ms), !!o.busy],
        ['metronome', 'BPM', o.bpm ? String(o.bpm) : '', !!o.busy || !!o.bpmBusy],
        ['pencil.line', 'First felt', fmtDay(first), false],
      ];
  const albName = o.album || s.album || '';

  // edges and the card, see-through so the blur shows
  const edge = art ? (t.dark ? 'rgba(255,255,255,0.24)' : 'rgba(0,0,0,0.18)') : t.line;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {/* ...and can't be taken for a swipe back */}
      <Stack.Screen options={{ gestureEnabled: !still }} />
      {art ? <ArtBlur art={art} t={t} cy={mid ?? undefined} /> : null}
      <ScrollView
        ref={sc}
        style={{ flex: 1 }}
        scrollEnabled={!still}
        contentContainerStyle={{ paddingTop: c.top, paddingBottom: c.bottom, paddingHorizontal: 14 }}
        onScroll={onScroll}
        scrollEventThrottle={32}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive">
        <BackLink />
        <View style={st.hero} onLayout={(e) => setMid(Math.round(e.nativeEvent.layout.y + A / 2))}>
          <View>
            <Flip
              on={flip}
              onChange={setFlip}
              radius={10}
              style={{ width: A, height: A }}
              front={
                <View style={{ flex: 1 }}>
                  <LinearGradient colors={g} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { padding: 14, justifyContent: 'flex-end' }]}>
                    <Text style={{ fontFamily: F.semibold, fontSize: 20, color: '#fff' }}>{s.title.slice(0, 40)}</Text>
                  </LinearGradient>
                  {art ? <Image source={{ uri: artAt(art, 600) }} style={StyleSheet.absoluteFill} transition={160} /> : null}
                </View>
              }
              back={
                <CoverBack
                  art={art}
                  avg={avg}
                  n={n}
                  album={alb ? undefined : [albName, !!o.busy]}
                  onAlbum={
                    albName && o.albumId
                      ? () => nav.song({ title: albName, artist: o.albumArtist || s.artist, type: 'Album', tid: o.albumId, art: s.art })
                      : undefined
                  }
                  place={[o.loc || '', !!o.locBusy]}
                  facts={facts}
                  k={A / 216}
                />
              }
            />
          </View>
        </View>

        {/* Felt or Not felt, with the pencil (or the +) and the ear beside it (your apps open out to its right), and Listen
            later */}
        <View style={st.badge}>
          <LoggedMark on={!!mine} size={11} light={!t.dark} />
          <Text style={{ fontFamily: F.semibold, fontSize: 13, color: t.ink }}>{mine ? 'Felt' : 'Not felt'}</Text>
          <Press
            onPress={() => (mine ? nav.log({ id: mine.id }) : nav.log({ song: s }))}
            hitSlop={8}
            accessibilityLabel={mine ? 'Edit your review' : `Feel this ${what}`}
            style={[st.skb, { borderColor: edge }]}>
            <SymbolView name={mine ? 'pencil' : 'plus'} size={14} weight="light" tintColor={t.ink} />
          </Press>
          <View style={[st.skb, { borderColor: edge }]}>
            <Ear k={'song:' + gk} song={s} size={15} color={t.ink} across onOpen={setApps} />
          </View>
          {S.laterOK && !logged(s) ? (
            <Animated.View pointerEvents={apps ? 'none' : 'auto'} style={{ opacity: later.a }}>
              <Press
                onPress={() => {
                  if (inLater(s)) tick();
                  else knock();
                  api.toggleLater(s);
                }}
                give={0.94}
                style={[st.later, { borderColor: edge }]}>
                <Pop on={inLater(s)}>
                  <SymbolView name={inLater(s) ? 'bookmark.fill' : 'bookmark'} size={13} weight="light" tintColor={t.ink} />
                </Pop>
                <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: t.ink }}>{inLater(s) ? 'On your list' : 'Listen later'}</Text>
              </Press>
            </Animated.View>
          ) : null}
        </View>

        <Text style={[st.h1, { color: t.ink }]}>{s.title}</Text>
        <Text
          style={[st.artist, { color: t.soft }]}
          onPress={() => {
            S.q = s.artist;
            emit();
            goPage(0);
          }}
          accessibilityHint="See Mosaic reviews by this artist">
          {s.artist}
        </Text>

        <View style={[st.info, art ? { backgroundColor: t.dark ? 'rgba(0,0,0,0.26)' : 'rgba(255,255,255,0.5)', borderColor: t.dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.08)' } : { backgroundColor: t.surface, borderColor: t.line }]}>
          {n ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text style={[st.avg, { color: t.ink }]}>{avg.toFixed(2)}</Text>
                <StarBar value={avg} width={120} />
              </View>
              <Text style={[st.meta, { color: t.soft }]}>Average of {pl(n, 'review')} on Mosaic</Text>
              <View style={{ marginTop: 12 }}>
                <RatingCurve rs={rs} ink={t.dark ? '#fff' : '#000'} sel={sdist} onPick={pickRating} />
              </View>
            </>
          ) : (
            <>
              <Text style={[st.avg, { color: t.ink, fontSize: 20 }]}>No ratings yet</Text>
              <Text style={[st.meta, { color: t.soft }]}>Be the first to feel this {what}.</Text>
            </>
          )}
          {S.platOK ? (
            <View style={st.listen}>
              {S.plats.length ? (
                <>
                  <Text style={[st.meta, { color: t.soft, marginTop: 0 }]}>Listen on</Text>
                  {S.plats.map((id) => (
                    <Press key={id} onPress={() => Linking.openURL(platUrl(id, s)).catch(() => {})} hitSlop={6} accessibilityLabel={'Listen on ' + id}>
                      <PlatLogo id={id} size={24} />
                    </Press>
                  ))}
                </>
              ) : (
                <Text onPress={nav.editProfile} style={{ fontFamily: F.semibold, fontSize: 13, color: t.ink, textDecorationLine: 'underline' }}>
                  Choose where you listen
                </Text>
              )}
            </View>
          ) : null}
          {alb && o.tracks && o.tracks.length ? <AlbumTracks s={s} /> : null}
        </View>

        <View style={st.revH} onLayout={(e) => setListY(e.nativeEvent.layout.y)}>
          <Text style={[st.h2, { color: t.ink }]}>
            Reviews{n ? <Text style={{ color: t.soft, fontSize: 15 }}> {n}</Text> : null}
          </Text>
        </View>
        {sdist != null ? (
          <Text style={[st.meta, { color: t.soft, marginBottom: 10 }]}>
            Showing the {pl(shown.length, 'review')} rated {starLab(sdist)}{' '}
            <Text onPress={() => pickRating(null)} style={{ fontFamily: F.semibold, color: t.ink, textDecorationLine: 'underline' }}>
              Show all
            </Text>
          </Text>
        ) : null}
        {n ? (
          <Animated.View style={{ gap: 14, opacity: show }}>
            {(settled || hl ? shown : shown.slice(0, 2)).map((r) => (
              <View key={r.id} onLayout={(e) => (ys[String(r.id)] == null ? setYs((x) => ({ ...x, [String(r.id)]: e.nativeEvent.layout.y })) : null)}>
                <ReviewCard r={r} hl={hl === String(r.id)} />
              </View>
            ))}
          </Animated.View>
        ) : (
          <Empty>Nobody has felt this {what} yet.</Empty>
        )}
      </ScrollView>
    </View>
  );
}

// an album's tracks, with the average rating each got from people who rated tracks on Mosaic
function AlbumTracks({ s }: { s: SongRef }) {
  const { t } = useTheme();
  const o = useInfo(s) || {};
  const av: Record<string, number[]> = {};
  songReviews(s).forEach((r) =>
    (r.tracks || []).forEach((x) => {
      const k = x.t.toLowerCase();
      (av[k] = av[k] || []).push(x.r);
    }),
  );
  const multi = (o.tracks || []).some((x) => x.d > 1);
  let disc = 0;
  return (
    <View style={{ marginTop: 16 }}>
      <Text style={[st.h2, { color: t.ink, fontSize: 17, marginBottom: 6 }]}>Tracks</Text>
      {(o.tracks || []).map((x, i) => {
        const a = av[x.title.toLowerCase()];
        const m = a ? a.reduce((p, q) => p + q, 0) / a.length : 0;
        const head = multi && x.d !== disc ? ((disc = x.d), true) : false;
        return (
          <View key={i}>
            {head ? <Text style={[st.meta, { color: t.soft, marginTop: 8 }]}>Disc {x.d}</Text> : null}
            <View style={st.track}>
              <Text style={[st.tn, { color: t.soft }]}>{x.n || ''}</Text>
              <Text style={[st.tt, { color: t.ink }]} numberOfLines={1}>
                {x.title}
              </Text>
              {a ? <Text style={[st.ta, { color: t.ink }]}>★ {m.toFixed(2)}</Text> : null}
              <Text style={[st.td, { color: t.soft }]}>{fmtLen(x.ms)}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  hero: { alignItems: 'center' },
  // above the name, so the ear's apps drop down over it
  badge: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16, flexWrap: 'wrap', zIndex: 5 },
  skb: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  later: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1 },
  h1: { fontFamily: F.bold, fontSize: 26, lineHeight: 31, marginTop: 14 },
  artist: { fontFamily: F.medium, fontSize: 16, marginTop: 4, textDecorationLine: 'underline' },
  info: { marginTop: 18, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, padding: 16 },
  avg: { fontFamily: F.bold, fontSize: 30 },
  meta: { fontFamily: F.regular, fontSize: 13, marginTop: 4 },
  listen: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 16, flexWrap: 'wrap' },
  track: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  tn: { fontFamily: F.medium, fontSize: 12, width: 20, textAlign: 'right' },
  tt: { flex: 1, fontFamily: F.regular, fontSize: 14 },
  ta: { fontFamily: F.semibold, fontSize: 12.5 },
  td: { fontFamily: F.regular, fontSize: 12, width: 40, textAlign: 'right' },
  revH: { marginTop: 26, marginBottom: 12 },
  h2: { fontFamily: F.bold, fontSize: 20 },
});

