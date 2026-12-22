import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TipHost } from '@/components/bits';
import { ReviewCard } from '@/components/review-card';
import { WordBoxHost } from '@/components/word-box';
import { NOSP } from '@/lib/dict';
import { S, mosRows, revOf, useStore, type Review, type Tile } from '@/lib/store';
import { F } from '@/lib/theme';
import { hideTip } from '@/lib/tip';
import { nav } from '@/lib/ui';
import { artAt, hueGrad, okArt } from '@/lib/util';

// One mosaic, as on the website: every tile is the artwork, whole and square, with its review under it on a strip of the artwork's own
// colours (blurred and darkened, so the words always read), pressed close together inside one rounded box. About as many rows as the
// square root of the count, the rows with fewer (bigger) tiles first; the words grow with the tile. Tap a tile for the review that was
// tiled (or, for one from before reviews could be tiled, which has its song's name under it, for its song).
export const MosaicGrid = memo(function MosaicGrid({ tiles, size, gap = 2 }: { tiles: Tile[]; size: number; gap?: number }) {
  const [rev, setRev] = useState<Review | null>(null);
  const rows = mosRows(tiles.length);
  const px = tiles.length <= 2 ? 600 : tiles.length <= 6 ? 400 : 300;
  let k = 0;
  return (
    <View style={{ width: size, gap, borderRadius: 14, overflow: 'hidden' }}>
      {rows.map((c, ri) => {
        const w = (size - gap * (c - 1)) / c;
        return (
          <View key={ri} style={{ flexDirection: 'row', gap }}>
            {Array.from({ length: c }, () => tiles[k++]).map((it, j) => {
              const rv = it.rid ? revOf(it.rid) : undefined;
              const g = hueGrad(it.title + it.artist, 50, 38);
              const words = rv?.text || '';
              const art = okArt(it.art) ? it.art : '';
              const fs = fitWords(words || it.title, w);
              return (
                <Pressable
                  key={j}
                  style={({ pressed }) => ({ width: w, overflow: 'hidden', opacity: pressed ? 0.85 : 1 })}
                  onPress={() => (rv ? setRev(rv) : nav.song({ title: it.title, artist: it.artist, type: it.type, art: it.art, tid: it.tid }))}
                  accessibilityRole="button"
                  accessibilityLabel={`${words ? `“${words}”: ` : ''}${rv ? rv.user + '’s review of ' : ''}${it.title} by ${it.artist}`}>
                  <LinearGradient colors={g} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                  <View style={{ width: w, height: w, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontFamily: F.bold, fontSize: 18, color: '#fff' }}>{String(it.title).charAt(0).toUpperCase()}</Text>
                    {art ? <Image source={{ uri: artAt(art, px) }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                  </View>
                  <View style={{ flex: 1, justifyContent: 'center', overflow: 'hidden', paddingHorizontal: Math.max(3, w * 0.036), paddingTop: Math.max(6, w * 0.05), paddingBottom: Math.max(7, w * 0.055) }}>
                    {art ? <Image source={{ uri: artAt(art, 100) }} style={[StyleSheet.absoluteFill, { transform: [{ scale: 1.3 }] }]} contentFit="cover" contentPosition="bottom" blurRadius={16} /> : null}
                    <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(11,10,15,0.56)' }]} />
                    <Text allowFontScaling={false} numberOfLines={4} style={{ fontFamily: words ? F.semibold : F.regular, fontSize: fs, lineHeight: fs * 1.24, letterSpacing: -0.02 * fs, color: words ? '#fff' : 'rgba(255,255,255,0.82)', textAlign: 'center' }}>
                      {words || it.title}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        );
      })}
      {rev ? <RevSheet r={rev} onClose={() => setRev(null)} /> : null}
    </View>
  );
});

// the words' size on a tile w wide: 11 on the smallest up to 21, a little smaller where that keeps a long word in one piece
function fitWords(text: string, w: number) {
  const base = Math.max(11, Math.min(21, 5.5 + 0.065 * w));
  const long = Math.max(1, ...text.split(/[\s-]+/).map(wordEm));
  return Math.max(9, Math.min(base, (w - 6) / long));
}
// about how wide a word is in Montserrat, in ems (languages without spaces can break anywhere, so they never need shrinking)
function wordEm(word: string) {
  if (NOSP.test(word)) return 1;
  let n = 0;
  for (const c of word) n += /[iljI'’.,!:;]/.test(c) ? 0.3 : /[tfr]/.test(c) ? 0.41 : /[sczJ]/.test(c) ? 0.54 : /[mwMW]/.test(c) ? 1.03 : /[A-ZÀ-Þ]/.test(c) ? 0.76 : 0.645;
  return n;
}

// a tiled review, opened from a mosaic: its card, just as the home page draws it, over the page
export function RevSheet({ r, onClose }: { r: Review; onClose: () => void }) {
  const v = useStore();
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      {/* a sheet sits over the app's own touches, so it closes the ?'s label itself, and draws it over itself */}
      <Pressable style={[s.back, { paddingTop: insets.top + 30 }]} onPress={onClose} onTouchStart={hideTip}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }} keyboardShouldPersistTaps="handled">
          <Pressable onPress={() => {}}>
            <Pressable onPress={onClose} style={s.x} hitSlop={10} accessibilityLabel="Close">
              <Text style={{ color: '#fff', fontSize: 26 }}>×</Text>
            </Pressable>
            <ReviewCard r={r} v={v} />
          </Pressable>
        </ScrollView>
      </Pressable>
      <TipHost />
      <WordBoxHost />
    </Modal>
  );
}

export function useMosaicVersion() {
  return useStore() + (S.mosOK ? 1 : 0);
}

const s = StyleSheet.create({
  back: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 12, paddingBottom: 30 },
  x: { alignSelf: 'flex-end', paddingHorizontal: 6, marginBottom: 6 },
});
