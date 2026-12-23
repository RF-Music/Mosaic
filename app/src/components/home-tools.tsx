import { SymbolView } from 'expo-symbols';
import { ActionSheetIOS, StyleSheet, Text, View } from 'react-native';

import { Press } from '@/components/press';
import { tick } from '@/lib/motion';
import { S, emit, useSel } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';

// The home page's filters, as on the website: who (Everyone, People I follow, Unreviewed), what (All, Album, Song) and the order
// (Newest, Highest rated, Most interacted); and the chip for a search, such as an artist's reviews, with its × to clear it
const SCOPES: [typeof S.scope, string][] = [
  ['all', 'Everyone'],
  ['fol', 'People I follow'],
  ['unl', 'Unreviewed'],
];
const TYPES: [typeof S.type, string][] = [
  ['All', 'All'],
  ['Album', 'Album'],
  ['Song', 'Song'],
];
const SORTS: [typeof S.sort, string][] = [
  ['new', 'Newest'],
  ['top', 'Highest rated'],
  ['hot', 'Most interacted'],
];

export function HomeTools() {
  useSel(() => [S.scope, S.type, S.sort, S.q].join('|'));
  return (
    <View style={{ marginBottom: 12 }}>
      {S.q ? (
        <View style={s.chips}>
          <Meta>Showing reviews for</Meta>
          <Chip
            label={S.q + '  ×'}
            onPress={() => {
              S.q = '';
              emit();
            }}
          />
        </View>
      ) : null}
      <View style={s.row}>
        <Pick title="Show" opts={SCOPES} cur={S.scope} set={(v) => (S.scope = v)} />
        <Pick title="Type" opts={TYPES} cur={S.type} set={(v) => (S.type = v)} />
        <Pick title="Sort" opts={SORTS} cur={S.sort} set={(v) => (S.sort = v)} />
      </View>
    </View>
  );
}

// one filter: a thin pill that opens the choices
export function Pick<T extends string>({ title, opts, cur, set }: { title: string; opts: [T, string][]; cur: T; set: (v: T) => void }) {
  const { t } = useTheme();
  const label = (opts.find((o) => o[0] === cur) || opts[0])[1];
  return (
    <Press
      give={0.94}
      onPress={() => {
        tick();
        ActionSheetIOS.showActionSheetWithOptions(
          { title, options: opts.map((o) => o[1]).concat(['Cancel']), cancelButtonIndex: opts.length, userInterfaceStyle: t.dark ? 'dark' : 'light' },
          (i) => {
            if (i < opts.length) {
              set(opts[i][0]);
              emit();
            }
          },
        );
      }}
      box={{ flexShrink: 1 }}
      style={[s.pick, { borderColor: t.dark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.15)' }]}
      accessibilityLabel={`${title}: ${label}`}>
      <Text style={[s.pickT, { color: t.ink }]} numberOfLines={1}>
        {label}
      </Text>
      <SymbolView name="chevron.down" size={9} weight="semibold" tintColor={t.soft} />
    </Press>
  );
}

function Chip({ label, onPress }: { label: string; onPress: () => void }) {
  const { t } = useTheme();
  return (
    <Press onPress={onPress} give={0.94} style={[s.chip, { backgroundColor: t.accent }]} accessibilityLabel="Clear the search">
      <Text style={{ fontFamily: F.semibold, fontSize: 12.5, color: t.accentInk }}>{label}</Text>
    </Press>
  );
}
function Meta({ children }: { children: React.ReactNode }) {
  const { t } = useTheme();
  return <Text style={{ fontFamily: F.regular, fontSize: 13, color: t.soft }}>{children}</Text>;
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  chips: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  chip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1 },
  pickT: { fontFamily: F.medium, fontSize: 12.5, flexShrink: 1 },
});
