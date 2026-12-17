import { Image } from 'expo-image';
import { View, Text, useWindowDimensions } from 'react-native';

import { Btn, Card, Empty, H, Meta } from '@/components/bits';
import { MosaicGrid } from '@/components/mosaic-grid';
import { Page } from '@/components/page';
import { ReviewCard } from '@/components/review-card';
import * as api from '@/lib/api';
import { S, mosOf, mosOpen, mosRevealDay, mosRevealMoon, revOf, useStore, MOSN, type Review } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';
import { P, UI, goPage, nav } from '@/lib/ui';
import { artAt, monthName, okArt } from '@/lib/util';

// Your mosaic, behind the eye on your profile: as everyone will see it, then every tile listed to scroll through, with Listen for
// the tiled reviews and a way to take each tiled song out
export default function MosaicPreviewScreen() {
  const { t } = useTheme();
  const v = useStore();
  const { width } = useWindowDimensions();
  const mn = monthName(),
    tl = mosOf(S.user).slice(0, MOSN),
    open = mosOpen();
  const revs = tl.map((it) => (it.rid ? revOf(it.rid) : undefined)).filter((r): r is Review => !!r);
  const songs = tl.filter((it) => !it.rid || !revOf(it.rid));
  return (
    <Page back="Back to my profile">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <H>Your {mn} mosaic</H>
        {revs.some((r) => okArt(r.art)) ? (
          <Btn
            label="Listen"
            kind="ghost"
            small
            onPress={() => {
              UI.listenSrc = 'mosaic';
              goPage(P.listen);
            }}
          />
        ) : null}
      </View>
      <Meta style={{ marginTop: 4, marginBottom: 14 }}>
        {open
          ? 'Everyone can see it now, until the month ends.'
          : `This is how everyone will see it ${mosRevealMoon() ? 'at the full moon, on' : 'on'} ${mosRevealDay()} ${mn}. Until then it’s only yours.`}
      </Meta>
      {!tl.length ? (
        <Empty>Nothing tiled yet. Tile the reviews you love and they’ll show up here.</Empty>
      ) : (
        <>
          <Card>
            <MosaicGrid tiles={tl} size={width - 28 - 32} />
          </Card>
          {revs.length ? (
            <>
              <Text style={{ fontFamily: F.bold, fontSize: 17, color: t.ink, marginTop: 22, marginBottom: 12 }}>Tiled reviews</Text>
              <View style={{ gap: 14 }}>
                {revs.map((r) => (
                  <ReviewCard key={r.id} r={r} v={v} />
                ))}
              </View>
            </>
          ) : null}
          {songs.length ? (
            <>
              <Text style={{ fontFamily: F.bold, fontSize: 17, color: t.ink, marginTop: 22, marginBottom: 12 }}>Tiled songs</Text>
              {songs.map((it, i) => (
                <Card key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10, padding: 10 }}>
                  {okArt(it.art) ? <Image source={{ uri: artAt(it.art, 300) }} style={{ width: 56, height: 56, borderRadius: 6 }} /> : <View style={{ width: 56, height: 56, borderRadius: 6, backgroundColor: t.sunk }} />}
                  <View style={{ flex: 1 }}>
                    <Text onPress={() => nav.song({ title: it.title, artist: it.artist, type: it.type, art: it.art, tid: it.tid })} style={{ fontFamily: F.semibold, fontSize: 15, color: t.ink }} numberOfLines={1}>
                      {it.title}
                    </Text>
                    <Meta lines={1}>{it.artist}</Meta>
                  </View>
                  <Btn label="Take out" kind="ghost" small onPress={() => api.tileToggle({ title: it.title, artist: it.artist, type: it.type, art: it.art, tid: it.tid })} />
                </Card>
              ))}
            </>
          ) : null}
        </>
      )}
    </Page>
  );
}
