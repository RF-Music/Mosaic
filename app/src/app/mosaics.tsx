import { Pressable, Text, View, useWindowDimensions } from 'react-native';

import { Avatar, Card, Empty, H, Meta } from '@/components/bits';
import { MosaicGrid } from '@/components/mosaic-grid';
import { Page } from '@/components/page';
import { ScrollThrough } from '@/components/scroll-through';
import { S, acct, me, mosOf, mosOpen, mosRevealDay, mosRevealMoon, useStore, MOSN } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';
import { nav } from '@/lib/ui';
import { monthName, pl } from '@/lib/util';

// The reveal, as on the website: from the month's full moon everyone's mosaics are public, and this page scrolls through
// them all (yours first, then the people you follow, then the fullest)
export default function MosaicsScreen() {
  const { t } = useTheme();
  useStore();
  const { width } = useWindowDimensions();
  const mn = monthName();
  const fl = me()?.following || [];
  if (!mosOpen())
    return (
      <Page>
        <H>{mn}’s mosaics</H>
        <Empty>
          Everyone’s {mn} mosaics go public {mosRevealMoon() ? 'at the full moon, on' : 'on'} {mosRevealDay() + ' ' + mn}.
        </Empty>
      </Page>
    );
  const rank = (n: string) => (n === S.user ? 0 : fl.includes(n) ? 1 : 2);
  const names = Object.keys(S.mos)
    .filter((k) => k.indexOf('u:') === 0 && S.mos[k].length)
    .map((k) => k.slice(2))
    .filter((n) => acct(n))
    .sort((a, b) => rank(a) - rank(b) || mosOf(b).length - mosOf(a).length || a.localeCompare(b));
  return (
    <Page>
      <H>{mn}’s mosaics</H>
      <Meta style={{ marginTop: 4, marginBottom: 14 }}>Public until the month ends. Tap a tile for its song, or for the review that was tiled.</Meta>
      {!names.length ? <Empty>No one has tiled anything this month yet.</Empty> : null}
      <View style={{ gap: 14 }}>
        {names.map((n) => {
          const tl = mosOf(n).slice(0, MOSN),
            rc = tl.filter((x) => x.rid).length;
          return (
            <Card key={n}>
              {/* whose it is (tap for their profile), and beside that a way to scroll through it, one review at a time */}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                <Pressable onPress={() => nav.user(n, S.user)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Avatar a={acct(n)} size={34} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: F.semibold, fontSize: 15, color: t.ink }} numberOfLines={1}>
                      {n}
                      {n === S.user ? ' (you)' : ''}
                    </Text>
                    <Meta>
                      {pl(tl.length, 'tile')}
                      {rc ? ' · ' + pl(rc, 'review') : ''}
                    </Meta>
                  </View>
                </Pressable>
                <ScrollThrough name={n} />
              </View>
              <MosaicGrid tiles={tl} size={width - 28 - 32} />
            </Card>
          );
        })}
      </View>
    </Page>
  );
}
