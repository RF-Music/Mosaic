import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glass, GLASS_GIVE } from '@/components/glass';
import { Logo } from '@/components/logo';
import { Press } from '@/components/press';
import { tick } from '@/lib/motion';
import { S, dmUnread, me, useSel } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';
import { UI, goPage, nav, uiEmit, useUISel } from '@/lib/ui';

export const TOP_H = 54;

// The top bar, as in the home-screen app: the bell and messages on the left, the logo in the middle (back to Home), the + on the
// right to log a song. It tucks itself away as you scroll down a page and glides back the moment you scroll up.
export function TopBar() {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const unread = useSel(() => (me()?.notes || []).filter((n) => !n.read).length);
  const munread = useSel(() => (S.user ? dmUnread() : 0));
  const msgs = useSel(() => S.msgOK);
  const bell = useUISel(() => UI.bell);
  const h = insets.top + TOP_H;
  return (
    <Animated.View
      style={[
        s.wrap,
        { paddingTop: insets.top + 6, transform: [{ translateY: UI.hide.interpolate({ inputRange: [0, 1], outputRange: [0, -h] }) }] },
      ]}
      pointerEvents="box-none">
      <View style={s.side}>
        <Round
          icon="bell"
          label={unread ? `Notifications, ${unread} new` : 'Notifications'}
          on={bell}
          onPress={() => {
            tick();
            UI.bell = !UI.bell;
            UI.menu = false;
            uiEmit();
          }}>
          {unread ? <View style={[s.dot, { backgroundColor: t.pop }]} /> : null}
        </Round>
        {msgs ? (
          <Round icon="message" label={munread ? `Messages, ${munread} unread` : 'Messages'} onPress={() => nav.messages()}>
            {munread ? (
              <View style={[s.badge, { backgroundColor: t.pop }]}>
                <Text style={s.badgeText}>{munread > 9 ? '9+' : munread}</Text>
              </View>
            ) : null}
          </Round>
        ) : null}
      </View>
      <Press onPress={() => goPage(0)} accessibilityLabel="Mosaic home" hitSlop={8} give={0.94}>
        <Logo height={22} wave />
      </Press>
      <View style={[s.side, { justifyContent: 'flex-end' }]}>
        <Round icon="plus" label="Feel something" accent onPress={() => nav.logSearch()} />
      </View>
    </Animated.View>
  );
}

function Round({
  icon,
  label,
  onPress,
  accent,
  on,
  children,
}: {
  icon: SymbolViewProps['name'];
  label: string;
  onPress: () => void;
  accent?: boolean;
  on?: boolean;
  children?: React.ReactNode;
}) {
  const { t } = useTheme();
  return (
    <Press onPress={onPress} accessibilityLabel={label} hitSlop={6} give={GLASS_GIVE}>
      <Glass radius={21} interactive style={[s.btn, accent && { borderWidth: 1, borderColor: 'rgba(255,99,173,0.75)' }, on && { borderWidth: 1, borderColor: t.ink }]}>
        <SymbolView name={icon} size={18} weight="light" tintColor={t.ink} />
      </Glass>
      {children}
    </Press>
  );
}

const s = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    zIndex: 45,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 6,
  },
  side: { flex: 1, flexDirection: 'row', gap: 8 },
  btn: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 8, right: 9, width: 8, height: 8, borderRadius: 4 },
  badge: { position: 'absolute', top: -2, right: -3, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: F.bold, fontSize: 10, color: '#2a0a1c' },
});
