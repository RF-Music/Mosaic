import { SymbolView } from 'expo-symbols';
import { StyleSheet, Text } from 'react-native';

import { Press } from '@/components/press';
import { mosaicReviews } from '@/lib/listen';
import { tick } from '@/lib/motion';
import { useSel } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';
import { scrollMosaic } from '@/lib/ui';

// A thin button beside someone's mosaic: scroll through it, one tiled review at a time with its song playing (in Listen, which then
// has a × to go back to everything). Not there if there's nothing in the mosaic to play.
export function ScrollThrough({ name }: { name: string }) {
  const { t } = useTheme();
  const any = useSel(() => mosaicReviews(name).length > 0);
  if (!any) return null;
  return (
    <Press
      onPress={() => {
        tick();
        scrollMosaic(name);
      }}
      give={0.94}
      hitSlop={6}
      accessibilityLabel={`Scroll through ${name}’s mosaic`}
      style={[s.pill, { borderColor: t.dark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.18)' }]}>
      <Text style={[s.text, { color: t.ink }]}>Scroll through</Text>
      <SymbolView name="chevron.up.chevron.down" size={11} weight="light" tintColor={t.ink} />
    </Press>
  );
}

const s = StyleSheet.create({
  pill: { height: 30, paddingLeft: 12, paddingRight: 9, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth * 2, flexDirection: 'row', alignItems: 'center', gap: 5 },
  text: { fontFamily: F.medium, fontSize: 12.5 },
});
