import { Image } from 'expo-image';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { StyleSheet, Text, View } from 'react-native';

import { MapLink } from '@/components/map-link';
import { F } from '@/lib/theme';
import { artAt, okArt } from '@/lib/util';

// one detail on the back of a cover: its icon, its name, what it is ('' while not known), whether it's still on its way, and
// whether it's a place (which gets the little globe that opens it on a map)
export type Fact = [SymbolViewProps['name'], string, string, boolean, boolean?];

// The back of a cover as the home page's cards have it, at any size: how everyone rated it big along the top, then (for a song) its
// album, with room for two lines, then four details in a two-by-two grid, each under its icon and name. Everything grows with k (1 on
// a card), so a big cover's back (a song's own page) is laid out just like a card's; that one also has where the artist is from on a
// line of its own under the album (the whole width, so a town and country fit), with its globe. Nothing moves as the details arrive,
// and the details are all one size: one too long for its room is cut off with … rather than shrunk.
export function CoverBack({
  art,
  avg,
  n,
  album,
  onAlbum,
  place,
  facts,
  k = 1,
}: {
  art?: string | null;
  avg: number;
  n: number;
  // a song's album: its name ('' while not known) and whether it's still on its way. An album's own back has none
  album?: [string, boolean];
  // tapping the album's name opens its page
  onAlbum?: () => void;
  // where the artist is from ('' while not known) and whether it's still on its way
  place?: [string, boolean];
  facts: Fact[];
  k?: number;
}) {
  // the details' one size, and their line
  const fs = 12 * k,
    lh = 15 * k;
  const cell = ([ic, name, val, wait, place]: Fact) => (
    <View key={name} style={st.cell}>
      <View style={[st.cellK, { gap: 3 * k }]}>
        <SymbolView name={ic} size={9 * k} weight="medium" tintColor="rgba(255,255,255,0.6)" />
        <Text style={[st.name, { fontSize: 9 * k, lineHeight: 12 * k }]} numberOfLines={1}>
          {name}
        </Text>
      </View>
      <View style={[st.valRow, { marginTop: 2 * k, height: lh, gap: 4 * k }]}>
        <Text style={[st.val, { fontSize: fs, lineHeight: lh }, !val && { opacity: 0.5 }]} numberOfLines={1}>
          {val || (wait ? '…' : '—')}
        </Text>
        {place && val ? <MapLink place={val} size={10 * k} /> : null}
      </View>
    </View>
  );
  const albumName = album ? album[0] : '';
  return (
    <View style={st.wrap}>
      {okArt(art) ? <Image source={{ uri: artAt(art, 100) }} style={[StyleSheet.absoluteFill, { opacity: 0.35 }]} blurRadius={20} /> : null}
      <View style={[st.back, { padding: 11 * k }]}>
        <Text style={[st.avg, { fontSize: 21 * k, lineHeight: 25 * k }]} numberOfLines={1}>
          {avg ? avg.toFixed(2) : '–'} <Text style={[st.sub, { fontSize: 9.5 * k }]}>{n === 1 ? 'from 1 rating' : n ? `avg of ${n}` : 'no ratings yet'}</Text>
        </Text>
        {album ? (
          // two lines' room whatever the name, so nothing under it moves
          <View style={[st.alb, { gap: 5 * k, height: 2 * lh }]}>
            <SymbolView name="square.stack" size={10 * k} weight="medium" tintColor="rgba(255,255,255,0.6)" style={{ marginTop: 2.5 * k }} />
            <Text
              style={[st.val, st.albT, { fontSize: fs, lineHeight: lh }, !albumName && { opacity: 0.5 }, !!(albumName && onAlbum) && st.link]}
              numberOfLines={2}
              onPress={albumName && onAlbum ? onAlbum : undefined}
              suppressHighlighting>
              {albumName || (album[1] ? '…' : '—')}
            </Text>
          </View>
        ) : null}
        {place ? (
          <View style={[st.valRow, { gap: 5 * k, height: lh }]}>
            <SymbolView name="mappin.and.ellipse" size={10 * k} weight="medium" tintColor="rgba(255,255,255,0.6)" />
            <View style={[st.valRow, { flex: 1, gap: 4 * k }]}>
              <Text style={[st.val, { fontSize: fs, lineHeight: lh }, !place[0] && { opacity: 0.5 }]} numberOfLines={1}>
                {place[0] || (place[1] ? '…' : '—')}
              </Text>
              {place[0] ? <MapLink place={place[0]} size={10 * k} /> : null}
            </View>
          </View>
        ) : null}
        <View style={{ gap: 8 * k }}>
          <View style={[st.row, { gap: 8 * k }]}>{facts.slice(0, 2).map(cell)}</View>
          <View style={[st.row, { gap: 8 * k }]}>{facts.slice(2, 4).map(cell)}</View>
        </View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#141218' },
  back: { flex: 1, justifyContent: 'space-between' },
  avg: { fontFamily: F.bold, color: '#fff' },
  sub: { fontFamily: F.medium, color: 'rgba(255,255,255,0.65)' },
  alb: { flexDirection: 'row', alignItems: 'flex-start' },
  albT: { flex: 1, flexShrink: 1 },
  link: { textDecorationLine: 'underline' },
  row: { flexDirection: 'row' },
  cell: { flex: 1 },
  cellK: { flexDirection: 'row', alignItems: 'center' },
  name: { fontFamily: F.medium, color: 'rgba(255,255,255,0.6)', flexShrink: 1 },
  valRow: { flexDirection: 'row', alignItems: 'center' },
  val: { fontFamily: F.semibold, color: '#fff', flexShrink: 1 },
});
