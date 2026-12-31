import { Image } from 'expo-image';
import { Text, View } from 'react-native';

import { Empty, Meta } from '@/components/bits';
import { Press } from '@/components/press';
import * as api from '@/lib/api';
import { ease, tick } from '@/lib/motion';
import { S, lkey, useSel } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';
import { nav } from '@/lib/ui';
import { artAt, hueGrad, okArt, pl } from '@/lib/util';

// Listen later: everything you've saved, as a mosaic as square as it can be, newest first (on your profile, and a page of its own from your
// menu). Tap a tile for the song (to play it, feel it, or take it off); the × takes it off straight away. size: how wide it can be
export function LaterGrid({ size }: { size: number }) {
  const { t } = useTheme();
  useSel(() => S.later.map(lkey).join('|') + S.platOK + S.plats.length);
  const l = S.later,
    n = l.length;
  const cols = Math.max(1, Math.min(8, Math.ceil(Math.sqrt(n))));
  const sz = Math.floor((size - (cols - 1) * 4) / cols);
  if (!n) return <Empty>Nothing saved yet. Tap the clock on a review, or “Listen later” on a song page, to keep it here.</Empty>;
  return (
    <View>
      <Meta style={{ marginBottom: 12 }}>{pl(n, 'song')} saved. Only you see this.</Meta>
      {S.platOK && !S.plats.length ? (
        <Text onPress={nav.editProfile} style={{ fontFamily: F.semibold, fontSize: 13, color: t.ink, textDecorationLine: 'underline', marginBottom: 12 }}>
          Choose where you listen to open these in your app.
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
        {l.map((it) => (
          <View key={lkey(it)} style={{ width: sz, height: sz }}>
            <Press
              give={0.96}
              box={{ flex: 1 }}
              onPress={() => nav.song({ title: it.title, artist: it.artist, type: it.type, art: it.art, tid: it.tid })}
              style={{ flex: 1, borderRadius: 4, overflow: 'hidden', backgroundColor: hueGrad(it.title + it.artist)[0], justifyContent: 'flex-end', padding: 5 }}
              accessibilityLabel={`${it.title} by ${it.artist}`}>
              {okArt(it.art) ? (
                <Image source={{ uri: artAt(it.art, sz > 120 ? 300 : 160) }} style={{ position: 'absolute', left: 0, top: 0, width: sz, height: sz }} />
              ) : (
                <Text style={{ fontFamily: F.semibold, fontSize: 12, color: '#fff' }}>{it.title.slice(0, 30)}</Text>
              )}
            </Press>
            <Press
              onPress={() => {
                tick();
                ease(300);
                api.toggleLater(it);
              }}
              hitSlop={6}
              box={{ position: 'absolute', top: 4, right: 4 }}
              style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}
              accessibilityLabel={`Take “${it.title}” off listen later`}>
              <Text style={{ color: '#fff', fontSize: 14, lineHeight: 16 }}>×</Text>
            </Press>
          </View>
        ))}
      </View>
    </View>
  );
}
