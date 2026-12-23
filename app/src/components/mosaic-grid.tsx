import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TipHost } from '@/components/bits';
import { PopIn, Press } from '@/components/press';
import { ReviewCard } from '@/components/review-card';
import { WordBoxHost } from '@/components/word-box';
import { NOSP } from '@/lib/dict';
import { mosRows, revOf, useSel, type Review, type Tile } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';
import { hideTip } from '@/lib/tip';
import { nav } from '@/lib/ui';
import { artAt, hueGrad, okArt } from '@/lib/util';

// One mosaic, as on the website: every tile is the artwork, whole, square and gently rounded, with its review straight under it. Nothing
// sits behind the words, every review starts level with its artwork's left edge, and it's closer to its own artwork than to the next
// row's. About as many rows as the square root of the count, the rows with fewer (bigger) tiles first; the words grow with the tile, and
// tiles of the same width share one size. Tap a tile for the review that was tiled (or, for one from before reviews could be tiled,
// which has its song's name under it, for its song).
const GAP = 7;
const ROW = 14;
export const MosaicGrid = memo(function MosaicGrid({ tiles, size }: { tiles: Tile[]; size: number }) {
  const { t } = useTheme();
  const [rev, setRev] = useState<Review | null>(null);
  useSel(() => tiles.map((x) => (x.rid ? revOf(x.rid)?.text : '')).join('|'));
  const rows = mosRows(tiles.length);
  const px = tiles.length <= 2 ? 600 : tiles.length <= 6 ? 400 : 300;
  const all = tiles.map((it) => {
    const rv = it.rid ? revOf(it.rid) : undefined;
    const words = rv?.text || '';
    return { it, rv, words, em: longest(words || it.title) };
  });
  // the longest word that still fits the smallest tile at a size you can read sets every tile's words; one longer only shrinks its own
  const common = Math.max(1, ...all.map((x) => (x.em <= 7.6 ? x.em : 1)));
  let k = 0;
  return (
    <View style={{ width: size, gap: ROW }}>
      {rows.map((c, ri) => {
        const w = (size - GAP * (c - 1)) / c;
        const round = Math.max(6, Math.min(13, w * 0.065));
        return (
          <View key={ri} style={{ flexDirection: 'row', gap: GAP }}>
            {all.slice(k, (k += c)).map(({ it, rv, words, em }, j) => {
              const art = okArt(it.art) ? it.art : '';
              const fs = Math.max(9, Math.min(17, Math.max(11, 7 + 0.044 * w), w / Math.max(common, em)));
              return (
                <Press
                  key={j}
                  give={0.95}
                  style={{ width: w }}
                  onPress={() => (rv ? setRev(rv) : nav.song({ title: it.title, artist: it.artist, type: it.type, art: it.art, tid: it.tid }))}
                  accessibilityLabel={`${words ? `“${words}”: ` : ''}${rv ? rv.user + '’s review of ' : ''}${it.title} by ${it.artist}`}>
                  <View style={{ width: w, height: w, borderRadius: round, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                    <LinearGradient colors={hueGrad(it.title + it.artist, 50, 38)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                    <Text style={{ fontFamily: F.bold, fontSize: 18, color: '#fff' }}>{String(it.title).charAt(0).toUpperCase()}</Text>
                    {art ? <Image source={{ uri: artAt(art, px) }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                    {/* a hairline round the artwork, so a dark cover keeps its edge on a dark page and a white one on a white page */}
                    <View style={[StyleSheet.absoluteFill, { borderRadius: round, borderWidth: StyleSheet.hairlineWidth, borderColor: t.dark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.14)' }]} />
                  </View>
                  <Text allowFontScaling={false} numberOfLines={4} style={{ marginTop: Math.max(6, Math.min(10, w * 0.05)), fontFamily: words ? F.medium : F.regular, fontSize: fs, lineHeight: fs * 1.28, letterSpacing: -0.015 * fs, color: t.ink, opacity: words ? 1 : 0.62 }}>
                    {words || it.title}
                  </Text>
                </Press>
              );
            })}
          </View>
        );
      })}
      {rev ? <RevSheet r={rev} onClose={() => setRev(null)} /> : null}
    </View>
  );
});

const longest = (text: string) => Math.max(1, ...text.split(/[\s-]+/).map(wordEm));
// about how wide a word is in Montserrat, in ems (languages without spaces can break anywhere, so they never need shrinking)
function wordEm(word: string) {
  if (NOSP.test(word)) return 1;
  let n = 0;
  for (const c of word) n += /[iljI'’.,!:;]/.test(c) ? 0.3 : /[tfr]/.test(c) ? 0.41 : /[sczJ]/.test(c) ? 0.54 : /[mwMW]/.test(c) ? 1.03 : /[A-ZÀ-Þ]/.test(c) ? 0.76 : 0.645;
  return n;
}

// a tiled review, opened from a mosaic: its card, just as the home page draws it, over the page
export function RevSheet({ r, onClose }: { r: Review; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      {/* a sheet sits over the app's own touches, so it closes the ?'s label itself, and draws it over itself */}
      <Pressable style={[s.back, { paddingTop: insets.top + 30 }]} onPress={onClose} onTouchStart={hideTip}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
          <PopIn>
            <Pressable onPress={() => {}}>
              <Pressable onPress={onClose} style={s.x} hitSlop={10} accessibilityLabel="Close">
                <Text style={{ color: '#fff', fontSize: 26 }}>×</Text>
              </Pressable>
              <ReviewCard r={r} />
            </Pressable>
          </PopIn>
        </ScrollView>
      </Pressable>
      <TipHost />
      <WordBoxHost />
    </Modal>
  );
}

const s = StyleSheet.create({
  back: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 12, paddingBottom: 30 },
  x: { alignSelf: 'flex-end', paddingHorizontal: 6, marginBottom: 6 },
});
