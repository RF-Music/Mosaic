import { Image } from 'expo-image';
import { Text, View, useWindowDimensions } from 'react-native';

import { Empty, H, Meta } from '@/components/bits';
import { Page } from '@/components/page';
import { Press } from '@/components/press';
import * as api from '@/lib/api';
import { ease, tick } from '@/lib/motion';
import { S, lkey, useStore } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';
import { nav } from '@/lib/ui';
import { artAt, hueGrad, okArt, pl } from '@/lib/util';

// Listen later, as on the website: everything you've saved, as a mosaic as square as it can be, newest first. Tap a tile for the
// song (to play it, log it, or take it off); the × takes it off straight away
export default function LaterScreen() {
  const { t } = useTheme();
  useStore();
  const { width } = useWindowDimensions();
  const l = S.later,
    n = l.length;
  const cols = Math.max(1, Math.min(8, Math.ceil(Math.sqrt(n))));
  const sz = Math.floor((width - 28 - (cols - 1) * 4) / cols);
  return (
    <Page back="Back to my profile">
      <H>Listen later</H>
      {n ? <Meta style={{ marginTop: 4, marginBottom: 12 }}>{pl(n, 'song')} saved. Tap one to open it.</Meta> : null}
      {S.platOK && n && !S.plats.length ? (
        <Text onPress={nav.editProfile} style={{ fontFamily: F.semibold, fontSize: 13, color: t.ink, textDecorationLine: 'underline', marginBottom: 12 }}>
          Choose where you listen to open these in your app.
        </Text>
      ) : null}
      {!n ? (
        <Empty>Nothing saved yet. Tap the bookmark on a review, or “Listen later” on a song page, to keep it here.</Empty>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          {l.map((it) => (
            <View key={lkey(it)} style={{ width: sz, height: sz }}>
              <Press
                give={0.96}
                box={{ flex: 1 }}
                onPress={() => nav.song({ title: it.title, artist: it.artist, type: it.type, art: it.art, tid: it.tid })}
                style={{ flex: 1, borderRadius: 4, overflow: 'hidden', backgroundColor: hueGrad(it.title + it.artist)[0], justifyContent: 'flex-end', padding: 5 }}
                accessibilityLabel={`${it.title} by ${it.artist}`}>
                {okArt(it.art) ? <Image source={{ uri: artAt(it.art, sz > 120 ? 300 : 160) }} style={{ position: 'absolute', left: 0, top: 0, width: sz, height: sz }} /> : <Text style={{ fontFamily: F.semibold, fontSize: 12, color: '#fff' }}>{it.title.slice(0, 30)}</Text>}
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
      )}
    </Page>
  );
}
