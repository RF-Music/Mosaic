import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import { ArtBlur } from '@/components/art-blur';
import { BackLink, Empty, PlatLogo, StarBar } from '@/components/bits';
import { Ear } from '@/components/ear';
import { Flip } from '@/components/flip';
import { GenreCloud } from '@/components/genre-cloud';
import { useChrome } from '@/components/page';
import { RatingCurve, starLab } from '@/components/rating-curve';
import { ReviewCard } from '@/components/review-card';
import * as api from '@/lib/api';
import { fmtLen, fmtRel, fmtTotal, useInfo } from '@/lib/info';
import { platUrl } from '@/lib/plat';
import { useHideOnScroll } from '@/lib/scroll';
import { S, emit, gKey, inLater, logged, mosHas, myReview, songReviews, useStore, type SongRef } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';
import { goPage, nav, songFromParams } from '@/lib/ui';
import { artAt, hueGrad, okArt, pl, rnum } from '@/lib/util';

// A song's (or album's) page, as in the home-screen app: behind it the artwork, blurred and as wide as the screen, spreading out from
// the cover as in Listen; the cover big across the top, with the ear (tap it to hear the song) and the G (genres) down its right side. Tap the artwork and it turns over to show the details. Under it, Logged or Not logged with the
// pencil (or the +) right beside it, then the name and who it's by, then the rating and its graph, where you listen, an album's
// tracks, and every review of it.
export default function SongScreen() {
  const { t } = useTheme();
  const v = useStore();
  const c = useChrome();
  const p = useLocalSearchParams<Record<string, string>>();
  const s = useMemo(() => songFromParams(p), [p]) as SongRef;
  const { width } = useWindowDimensions();
  const onScroll = useHideOnScroll();
  const sc = useRef<ComponentRef<typeof ScrollView>>(null);
  const [flip, setFlip] = useState(false);
  const [gOpen, setG] = useState(p.gen === '1');
  const [sdist, setSdist] = useState<number | null>(null);
  const [ys, setYs] = useState<Record<string, number>>({});
  const [listY, setListY] = useState(0);
  // the middle of the cover, so the blur behind it spreads out from it
  const [mid, setMid] = useState<number | null>(null);
  const o = useInfo(s) || {};
  const alb = s.type === 'Album',
    what = alb ? 'album' : 'song';
  const rs = songReviews(s),
    n = rs.length,
    avg = n ? rs.reduce((a, r) => a + rnum(r.rating), 0) / n : 0;
  const mine = myReview(s);
  const shown = (sdist == null ? rs : rs.filter((r) => Math.round(rnum(r.rating) * 10) === Math.round(sdist * 10))).sort((a, b) => b.id - a.id);
  const gk = gKey(s);
  const hl = p.hl || '';
  const A = width - 28 - 52;

  // a link to one review (from a notification): bring it into view
  useEffect(() => {
    if (!hl || ys[hl] == null) return;
    const y = listY + ys[hl];
    setTimeout(() => sc.current?.scrollTo({ y: Math.max(0, y - 140), animated: true }), 250);
  }, [hl, ys, listY]);

  if (!s) return <Empty>That page isn’t here any more.</Empty>;
  const art = okArt(s.art) ? s.art! : '';
  const g = hueGrad(s.title + s.artist);

  const facts: [string, string, boolean][] = alb
    ? [
        ['Released', fmtRel(o), !!o.busy],
        ['From', o.loc || '', !!o.locBusy],
        ['Tracks', o.count ? String(o.count) : '', !!o.busy],
        ['Length', fmtTotal(o.ms), !!o.busy],
        ...(o.genre ? ([['Genre', o.genre, false]] as [string, string, boolean][]) : []),
      ]
    : [
        ['Album', o.album || s.album || '', !!o.busy],
        ['Released', fmtRel(o), !!o.busy],
        ['From', o.loc || '', !!o.locBusy],
        ['Length', fmtLen(o.ms), !!o.busy],
        ['BPM', o.bpm ? String(o.bpm) : '', !!o.busy || !!o.bpmBusy],
      ];

  const tileOn = S.user && S.mosOK ? mosHas(s) : false;
  // edges and the card, see-through so the blur shows
  const edge = art ? (t.dark ? 'rgba(255,255,255,0.24)' : 'rgba(0,0,0,0.18)') : t.line;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {art ? <ArtBlur art={art} t={t} cy={mid ?? undefined} /> : null}
      <ScrollView
        ref={sc}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: c.top, paddingBottom: c.bottom, paddingHorizontal: 14 }}
        onScroll={onScroll}
        scrollEventThrottle={32}
        keyboardShouldPersistTaps="handled">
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
                <View style={{ flex: 1, backgroundColor: '#141218' }}>
                  {art ? <Image source={{ uri: artAt(art, 100) }} style={[StyleSheet.absoluteFill, { opacity: 0.32 }]} blurRadius={24} /> : null}
                  <View style={st.facts}>
                    {facts.map(([k, val, w]) => (
                      <View key={k} style={st.fact}>
                        <Text style={st.factK}>{k}</Text>
                        {k === 'Album' && val && o.albumId ? (
                          <Text
                            style={[st.factV, { textDecorationLine: 'underline' }]}
                            numberOfLines={2}
                            onPress={() => nav.song({ title: val, artist: o.albumArtist || s.artist, type: 'Album', tid: o.albumId, art: s.art })}>
                            {val}
                          </Text>
                        ) : (
                          <Text style={[st.factV, !val && { opacity: 0.5 }]} numberOfLines={2}>
                            {val || (w ? '…' : '—')}
                          </Text>
                        )}
                      </View>
                    ))}
                  </View>
                </View>
              }
            />
          </View>
          <View style={st.col}>
            <Ear k={'song:' + gk} song={s} size={24} color={t.ink} />
            <Pressable onPress={() => setG((x) => !x)} hitSlop={8} accessibilityLabel={`Genres: what people call this ${what}`} style={[st.gBtn, { borderColor: gOpen ? t.pop : edge }]}>
              <Text style={{ fontFamily: F.bold, fontSize: 15, color: gOpen ? t.pop : t.ink }}>G</Text>
            </Pressable>
          </View>
        </View>

        {/* Logged or Not logged, with the pencil (or the +) beside it, Listen later and the Tile button */}
        <View style={st.badge}>
          <View style={[st.dot, { backgroundColor: mine ? t.pop : t.dark ? '#55545c' : '#b9b8b0' }]} />
          <Text style={{ fontFamily: F.semibold, fontSize: 13, color: t.ink }}>{mine ? 'Logged' : 'Not logged'}</Text>
          <Pressable
            onPress={() => (mine ? nav.log({ id: mine.id }) : nav.log({ song: s }))}
            hitSlop={8}
            accessibilityLabel={mine ? 'Edit your review' : `Log this ${what}`}
            style={[st.skb, { borderColor: edge }]}>
            <SymbolView name={mine ? 'pencil' : 'plus'} size={14} weight="light" tintColor={t.ink} />
          </Pressable>
          {S.laterOK && !logged(s) ? (
            <Pressable onPress={() => api.toggleLater(s)} style={[st.later, { borderColor: edge }]} accessibilityRole="button">
              <SymbolView name={inLater(s) ? 'bookmark.fill' : 'bookmark'} size={13} weight="light" tintColor={t.ink} />
              <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: t.ink }}>{inLater(s) ? 'On your list' : 'Listen later'}</Text>
            </Pressable>
          ) : null}
          {S.user && S.mosOK ? (
            <Pressable onPress={() => api.tileToggle(s)} hitSlop={8} style={[st.skb, { borderColor: tileOn ? t.pop : edge }]} accessibilityLabel={tileOn ? 'Take it out of your mosaic' : 'Tile it into your mosaic'}>
              <Svg width={16} height={16} viewBox="0 0 24 24" fill={tileOn ? t.pop : 'none'} stroke={tileOn ? t.pop : t.ink} strokeWidth={1.8} strokeLinejoin="round">
                <Rect x={3.5} y={3.5} width={7} height={7} rx={1.6} />
                <Rect x={13.5} y={3.5} width={7} height={7} rx={1.6} />
                <Rect x={3.5} y={13.5} width={7} height={7} rx={1.6} />
                <Rect x={13.5} y={13.5} width={7} height={7} rx={1.6} />
              </Svg>
            </Pressable>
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

        {gOpen ? (
          <View style={{ marginTop: 14 }}>
            <GenreCloud k={gk} t={t} hl={(p.gs || '').split('|').filter(Boolean)} />
          </View>
        ) : null}

        <View style={[st.info, art ? { backgroundColor: t.dark ? 'rgba(0,0,0,0.26)' : 'rgba(255,255,255,0.5)', borderColor: t.dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.08)' } : { backgroundColor: t.surface, borderColor: t.line }]}>
          {n ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text style={[st.avg, { color: t.ink }]}>{avg.toFixed(2)}</Text>
                <StarBar value={avg} width={120} />
              </View>
              <Text style={[st.meta, { color: t.soft }]}>Average of {pl(n, 'review')} on Mosaic</Text>
              <View style={{ marginTop: 12 }}>
                <RatingCurve rs={rs} ink={t.dark ? '#fff' : '#000'} sel={sdist} onPick={setSdist} />
              </View>
            </>
          ) : (
            <>
              <Text style={[st.avg, { color: t.ink, fontSize: 20 }]}>No ratings yet</Text>
              <Text style={[st.meta, { color: t.soft }]}>Be the first to log this {what}.</Text>
            </>
          )}
          {S.platOK ? (
            <View style={st.listen}>
              {S.plats.length ? (
                <>
                  <Text style={[st.meta, { color: t.soft, marginTop: 0 }]}>Listen on</Text>
                  {S.plats.map((id) => (
                    <Pressable key={id} onPress={() => Linking.openURL(platUrl(id, s)).catch(() => {})} hitSlop={6} accessibilityLabel={'Listen on ' + id}>
                      <PlatLogo id={id} size={24} />
                    </Pressable>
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
            <Text onPress={() => setSdist(null)} style={{ fontFamily: F.semibold, color: t.ink, textDecorationLine: 'underline' }}>
              Show all
            </Text>
          </Text>
        ) : null}
        {n ? (
          <View style={{ gap: 14 }}>
            {shown.map((r) => (
              <View key={r.id} onLayout={(e) => (ys[String(r.id)] == null ? setYs((x) => ({ ...x, [String(r.id)]: e.nativeEvent.layout.y })) : null)}>
                <ReviewCard r={r} v={v} hl={hl === String(r.id)} />
              </View>
            ))}
          </View>
        ) : (
          <Empty>Nobody has logged this {what} yet.</Empty>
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
  hero: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  col: { gap: 16, alignItems: 'center', paddingTop: 4, width: 40 },
  gBtn: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  facts: { flex: 1, padding: 18, justifyContent: 'center', gap: 10 },
  fact: { flexDirection: 'row', gap: 10 },
  factK: { fontFamily: F.medium, fontSize: 13, color: 'rgba(255,255,255,0.7)', width: 74 },
  factV: { fontFamily: F.semibold, fontSize: 14, color: '#fff', flex: 1 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16, flexWrap: 'wrap' },
  dot: { width: 9, height: 9, borderRadius: 5 },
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

