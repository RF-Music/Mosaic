import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassButton } from '@/components/glass-button';
import { Logo } from '@/components/logo';
import { C } from '@/constants/theme';

// The top bar, as on the home-screen app: bell and messages on the left, the logo in the middle, + on the right.
// It sits on the solid background and the page scrolls below it, so nothing slides under the clock or gets blurred.
export function TopBar() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.bar, { paddingTop: insets.top + 6 }]}>
      <View style={s.side}>
        <GlassButton icon="bell" label="Notifications" />
        <GlassButton icon="message" label="Messages" />
      </View>
      <Logo height={24} />
      <View style={[s.side, s.right]}>
        <GlassButton icon="plus" label="Log a song" accent />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingBottom: 10,
    backgroundColor: C.bg,
  },
  side: { flex: 1, flexDirection: 'row', gap: 8 },
  right: { justifyContent: 'flex-end' },
});
