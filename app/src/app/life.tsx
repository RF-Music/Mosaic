import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';

import { BackLink, Meta } from '@/components/bits';
import { useChrome } from '@/components/page';
import { S, acct, isSong, revRow, revSong, useStore, type Review } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { F, useTheme } from '@/lib/theme';
import { nav } from '@/lib/ui';
import { artAt, hueGrad, okArt, rnum } from '@/lib/util';

// The lifetime mosaic, as on the website: everything someone has logged, oldest first, as one wall of covers, as big as it can be
// with every tile on screen at once. The first tile of each month carries the month.
const LIFE: Record<string, Review[]> = {};
function lifeMonth(d: string, o: Intl.DateTimeFormatOptions) {
  try {
    return new Date(String(d).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-GB', o);
  } catch {
    return '';
  }
}

export default function LifeScreen() {
  const { t } = useTheme();
  useStore();
  const c = useChrome();
  const { width, height } = useWindowDimensions();
  const { name } = useLocalSearchParams<{ name: string }>();
  const u = String(name || '');
  const mine = u === S.user;
  const [, bump] = useState(0);

  // the page draws straight away from what's loaded, then fetches the whole history (the main load only carries the latest)
  useEffect(() => {
    const a = acct(u);
    if (!a) return;
    let all: any[] = [];
    let live = true;
    const page = (from: number) => {
      Promise.resolve(supabase.from('reviews').select('*').eq('user_id', a.id).order('created_at', { ascending: true }).range(from, from + 999)).then(
        (r) => {
          if (!live || r.error) return;
          const d = (r.data as any[]) || [];
          all = all.concat(d);
          if (d.length === 1000 && from < 20000) {
            page(from + 1000);
            return;
          }
          LIFE[u] = all.filter(isSong).map((x) => revRow(x, u));
          bump((x) => x + 1);
        },
        () => {},
      );
    };
    page(0);
    return () => {
      live = false;
    };
  }, [u]);

  const l = (LIFE[u] || S.reviews.filter((r) => r.user === u && !r.via)).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (+a.id || 0) - (+b.id || 0)));
  const n = l.length;
  const W = width - 28;
  const availH = height - c.top - c.bottom - 90;
  // as many columns as fit every tile on screen at once
  let cols = Math.max(1, Math.ceil(Math.sqrt(n)));
  while (cols < n && Math.ceil(n / cols) * (W / cols) > availH) cols++;
  const sz = Math.floor((W - (cols - 1) * 2) / cols);
  let prev = '';
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: c.top, paddingHorizontal: 14 }}>
      <BackLink />
      <Text style={{ fontFamily: F.bold, fontSize: 22, color: t.ink }}>{mine ? 'Your' : u + '’s'} lifetime mosaic</Text>
      <Meta style={{ marginTop: 4, marginBottom: 12 }}>
        {n ? `${n} felt since ${lifeMonth(l[0].date, { month: 'long', year: 'numeric' })}, oldest first` : mine ? 'Nothing felt yet. Tap + to start.' : 'Nothing felt yet.'}
      </Meta>
      {/* (hundreds of covers: the phone keeps the finished picture of them, so the page slides in and out as easily as any other) */}
      <View collapsable={false} shouldRasterizeIOS style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 2 }}>
        {l.map((r) => {
          const m = String(r.date).slice(0, 7),
            mk = m !== prev;
          prev = m;
          return (
            <Pressable
              key={r.id}
              onPress={() => nav.song(revSong(r))}
              style={{ width: sz, height: sz, borderRadius: 2, overflow: 'hidden', backgroundColor: hueGrad(r.title + r.artist)[0] }}
              accessibilityLabel={`${r.title} by ${r.artist}, ${rnum(r.rating).toFixed(1)} stars, ${lifeMonth(r.date, { day: 'numeric', month: 'short', year: 'numeric' })}`}>
              {okArt(r.art) ? <Image source={{ uri: artAt(r.art, sz > 60 ? 160 : 100) }} style={{ width: sz, height: sz }} /> : null}
              {mk && sz >= 26 ? (
                <Text style={{ position: 'absolute', left: 2, bottom: 2, fontFamily: F.bold, fontSize: 8, color: '#fff', backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 3, borderRadius: 3, overflow: 'hidden' }}>
                  {lifeMonth(r.date, { month: 'short', year: '2-digit' })}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
