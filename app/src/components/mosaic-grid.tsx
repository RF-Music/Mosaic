import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TipHost } from '@/components/bits';
import { ReviewCard } from '@/components/review-card';
import { S, mosRows, revOf, useStore, type Review, type Tile } from '@/lib/store';
import { F } from '@/lib/theme';
import { hideTip } from '@/lib/tip';
import { nav } from '@/lib/ui';
import { artAt, hueGrad, okArt } from '@/lib/util';

// One mosaic: a collage of the covers tiled into it, pressed close together inside one rounded square, about as many rows as the
// square root of the count, the rows with fewer (bigger) tiles first. Just the artwork, no pictures of who wrote what; tap a tile
// for its song, or for the review that was tiled.
export function MosaicGrid({ tiles, size, gap = 2 }: { tiles: Tile[]; size: number; gap?: number }) {
  const [rev, setRev] = useState<Review | null>(null);
  const rows = mosRows(tiles.length);
  const rh = rows.length ? (size - gap * (rows.length - 1)) / rows.length : size;
  const px = tiles.length <= 2 ? 600 : tiles.length <= 6 ? 300 : 200;
  let k = 0;
  return (
    <View style={{ width: size, height: size, gap, borderRadius: Math.min(12, size * 0.06), overflow: 'hidden' }}>
      {rows.map((c, ri) => (
        <View key={ri} style={{ flexDirection: 'row', height: rh, gap }}>
          {Array.from({ length: c }, () => tiles[k++]).map((it, j) => {
            const rv = it.rid ? revOf(it.rid) : undefined;
            const g = hueGrad(it.title + it.artist, 50, 38);
            return (
              <Pressable
                key={j}
                style={{ flex: 1, overflow: 'hidden' }}
                onPress={() => (rv ? setRev(rv) : nav.song({ title: it.title, artist: it.artist, type: it.type, art: it.art, tid: it.tid }))}
                accessibilityLabel={`${it.title} by ${it.artist}${rv ? ', ' + rv.user + '’s review' : ''}`}>
                <LinearGradient colors={g} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
                  <Text style={{ fontFamily: F.bold, fontSize: 18, color: '#fff' }}>{String(it.title).charAt(0).toUpperCase()}</Text>
                </LinearGradient>
                {okArt(it.art) ? <Image source={{ uri: artAt(it.art, px) }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
              </Pressable>
            );
          })}
        </View>
      ))}
      {rev ? <RevSheet r={rev} onClose={() => setRev(null)} /> : null}
    </View>
  );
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
