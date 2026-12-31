import { Image } from 'expo-image';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { StyleSheet, Text, View } from 'react-native';

import { StarBar } from '@/components/bits';
import { MapLink } from '@/components/map-link';
import { fmtDay, fmtLen, fmtRel, okDate, useInfo } from '@/lib/info';
import { songReviews, useSel, type SongRef } from '@/lib/store';
import { F } from '@/lib/theme';
import { artAt, okArt, rnum } from '@/lib/util';

// What's on the back of a cover, wherever covers turn over (a review's card, Listen, a song's own page): the same facts about the song
// in the same order, a line each, and every one of them the same size. The size goes with the cover, and on a small one (a card's) the
// icons say what each is and the names are left off. One still on its way shows …, one that's unknown a dash, so nothing moves as they
// arrive; one too long for its line is cut off with … rather than shrunk. Where the artist's from has its globe, to see it on a map.

type Stat = { icon: SymbolViewProps['name']; name: string; val: string; wait?: boolean; place?: boolean; stars?: number };

// how everyone rated it, to two decimal places (and how many did), where the artist's from, when it came out, how long it is, and when this review was
// posted (or, without one, when someone first felt it here). null leaves that last one off: Listen has it in the corner of the screen
export function useStats(s: SongRef, posted?: string | null): Stat[] {
  const got = useSel(() =>
    songReviews(s)
      .map((x) => rnum(x.rating) + '/' + okDate(x.date))
      .join(),
  );
  const o = useInfo(s) || {};
  const l = got ? got.split(',').map((x) => x.split('/')) : [];
  const avg = l.length ? l.reduce((a, x) => a + +x[0], 0) / l.length : 0;
  const felt = l
    .map((x) => x[1])
    .filter(Boolean)
    .sort()[0];
  return [
    { icon: 'star', name: 'Average', val: l.length ? `(${l.length})` : '', stars: l.length ? avg : undefined },
    { icon: 'mappin.and.ellipse', name: 'From', val: o.loc || '', wait: !!o.locBusy, place: true },
    { icon: 'calendar', name: 'Released', val: fmtRel(o), wait: !!o.busy },
    { icon: 'clock', name: 'Length', val: fmtLen(o.ms), wait: !!o.busy },
    ...(posted === null ? [] : [{ icon: 'pencil.line' as const, name: posted != null ? 'Posted' : 'First felt', val: fmtDay(posted ?? felt) }]),
  ];
}

// size: how wide the cover is. globe: which side of the place its globe goes (on the left in Listen)
export function Stats({ list, size, globe = 'right' }: { list: Stat[]; size: number; globe?: 'left' | 'right' }) {
  const names = size >= 210,
    fs = names ? Math.max(13.5, Math.min(17, size * 0.054)) : 12;
  return (
    <View style={{ flex: 1 }}>
      {list.map((x, i) => (
        <View key={x.name} style={[st.row, i > 0 && st.line, { gap: fs * 0.6 }]} accessible={!x.place} accessibilityLabel={`${x.name}: ${x.stars ? `${x.stars.toFixed(2)} out of 5 stars ` : ''}${x.val || (x.wait ? 'looking it up' : 'not known')}`}>
          <SymbolView name={x.icon} size={fs} weight="regular" tintColor="rgba(255,255,255,0.62)" style={{ width: fs * 1.25 }} />
          {names ? <Text style={[st.name, { fontSize: fs }]}>{x.name}</Text> : null}
          <View style={[st.val, { gap: fs * 0.4, justifyContent: names ? 'flex-end' : 'flex-start' }]}>
            {x.stars ? <Text style={[st.valT, { fontSize: fs, flexShrink: 0 }]}>{x.stars.toFixed(2)}</Text> : null}
            {/* (no stars on a small one: there's no room, and the row's own star says what it is) */}
            {x.stars && names ? <StarBar value={x.stars} width={fs * 4.4} color="#fff" empty="rgba(255,255,255,0.25)" /> : null}
            {globe === 'left' && x.place && x.val ? <MapLink place={x.val} size={fs} /> : null}
            <Text style={[st.valT, { fontSize: fs }, !x.val && { opacity: 0.5 }]} numberOfLines={1}>
              {x.val || (x.wait ? '…' : '—')}
            </Text>
            {globe === 'right' && x.place && x.val ? <MapLink place={x.val} size={fs} /> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

// the whole back of a cover: the artwork, darkened and softened, with the facts down it
export function CoverBack({ s, size, posted }: { s: SongRef; size: number; posted?: string }) {
  const list = useStats(s, posted);
  return (
    <View style={st.wrap}>
      {okArt(s.art) ? <Image source={{ uri: artAt(s.art, 100) }} style={[StyleSheet.absoluteFill, { opacity: 0.35 }]} blurRadius={20} /> : null}
      <View style={{ flex: 1, paddingHorizontal: Math.max(11, size * 0.055), paddingVertical: Math.max(5, size * 0.035) }}>
        <Stats list={list} size={size} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#141218' },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.16)' },
  name: { fontFamily: F.medium, color: 'rgba(255,255,255,0.62)' },
  val: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  valT: { flexShrink: 1, fontFamily: F.semibold, color: '#fff' },
});
