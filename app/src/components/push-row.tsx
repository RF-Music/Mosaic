import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { pushOff, pushOn, pushState, PUSH, usePush } from '@/lib/push';
import { F, useTheme } from '@/lib/theme';

// Phone notifications: the row at the top of the bell's list to turn them on or off, as on the website
export function PushRow() {
  const { t } = useTheme();
  usePush();
  const k = pushState();
  if (k === 'none') return null;
  const btn = (label: string, onPress: () => void, go?: boolean) => (
    <Pressable
      onPress={onPress}
      disabled={PUSH.busy}
      hitSlop={6}
      style={({ pressed }) => [s.b, go ? { backgroundColor: t.pop, borderColor: t.pop } : { borderColor: t.line }, { opacity: pressed || PUSH.busy ? 0.6 : 1 }]}>
      <Text style={[s.bt, { color: go ? t.popInk : t.ink }]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={[s.row, { borderColor: t.line }]}>
      <Text style={[s.t, { color: t.ink }]}>
        {k === 'on' ? 'Phone notifications are on' : k === 'off' ? 'Get these on your phone too' : 'Notifications are off for Mosaic in your phone’s settings'}
      </Text>
      {k === 'on' ? btn('Turn off', pushOff) : k === 'off' ? btn('Turn on', pushOn, true) : btn('Settings', () => Linking.openSettings().catch(() => {}))}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 6, marginBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  t: { flex: 1, fontFamily: F.regular, fontSize: 13, lineHeight: 18 },
  b: { height: 28, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, justifyContent: 'center' },
  bt: { fontFamily: F.semibold, fontSize: 12.5 },
});
