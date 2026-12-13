import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/bits';
import { ReviewCard } from '@/components/review-card';
import { S, acct, mosRows, revOf, useStore, type Review, type Tile } from '@/lib/store';
import { F } from '@/lib/theme';
import { nav } from '@/lib/ui';
import { artAt, hueGrad, okArt } from '@/lib/util';

// One mosaic's grid: about as many rows as the square root of the count, the rows with fewer (bigger) tiles first. A tiled review
// shows its writer's picture in the tile's corner; tap a tile for its song, or for the review that was tiled.
export function MosaicGrid({ tiles, size, gap = 3 }: { tiles: Tile[]; size: number; gap?: number }) {
  const [rev, setRev] = useState<Review | null>(null);
  const rows = mosRows(tiles.length);
  const rh = rows.length ? (size - gap * (rows.length - 1)) / rows.length : size;
  const px = tiles.length <= 2 ? 600 : tiles.length <= 6 ? 300 : 200;
  let k = 0;
  return (
    <View style={{ width: size, height: size, gap }}>
      {rows.map((c, ri) => (
        <View key={ri} style={{ flexDirection: 'row', height: rh, gap }}>
          {Array.from({ length: c }, () => tiles[k++]).map((it, j) => {
            const rv = it.rid ? revOf(it.rid) : undefined;
            const g = hueGrad(it.title + it.artist, 50, 38);
            return (
              <Pressable
                key={j}
                style={{ flex: 1, borderRadius: 4, overflow: 'hidden' }}
                onPress={() => (rv ? setRev(rv) : nav.song({ title: it.title, artist: it.artist, type: it.type, art: it.art, tid: it.tid }))}
                accessibilityLabel={`${it.title} by ${it.artist}${rv ? ', ' + rv.user + '’s review' : ''}`}>
                <LinearGradient colors={g} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
                  <Text style={{ fontFamily: F.bold, fontSize: 18, color: '#fff' }}>{String(it.title).charAt(0).toUpperCase()}</Text>
                </LinearGradient>
                {okArt(it.art) ? <Image source={{ uri: artAt(it.art, px) }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                {rv ? (
                  <View style={s.av}>
                    <Avatar a={acct(rv.user)} size={16} />
                  </View>
                ) : null}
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
      <Pressable style={[s.back, { paddingTop: insets.top + 30 }]} onPress={onClose}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }} keyboardShouldPersistTaps="handled">
          <Pressable onPress={() => {}}>
            <Pressable onPress={onClose} style={s.x} hitSlop={10} accessibilityLabel="Close">
              <Text style={{ color: '#fff', fontSize: 26 }}>×</Text>
            </Pressable>
            <ReviewCard r={r} v={v} />
          </Pressable>
        </ScrollView>
      </Pressable>
    </Modal>
  );
}

export function useMosaicVersion() {
  return useStore() + (S.mosOK ? 1 : 0);
}

const s = StyleSheet.create({
  av: { position: 'absolute', right: 3, bottom: 3, borderRadius: 9, borderWidth: 1, borderColor: 'rgba(255,255,255,0.8)' },
  back: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 12, paddingBottom: 30 },
  x: { alignSelf: 'flex-end', paddingHorizontal: 6, marginBottom: 6 },
});
