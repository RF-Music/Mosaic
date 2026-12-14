import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Animated, Keyboard, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { Avatar } from '@/components/bits';
import { Glass } from '@/components/glass';
import { S, me, useStore } from '@/lib/store';
import { F, LISTEN_THEME, useTheme, type Theme } from '@/lib/theme';
import { P, UI, goPage, nav, uiEmit, untuck, useUI } from '@/lib/ui';
import { dayNum, ukDay } from '@/lib/util';

export const BAR_TABS = 50;
// the tabs' height once the bar has shrunk, and how far in from each side it then draws
const BAR_MINI = 36;
const MINI_IN = 48;
export const BAR_H = 6 + BAR_TABS + 6; // padding, tabs, padding

// how the bar shrinks as you scroll down a page (UI.mini: 0 full size, 1 small). The bar itself really gets narrower and shorter
// (its blur is never scaled, which drew it wrong); the words fade out and tuck away under the icons, the icons a touch smaller and
// fainter; the bubble keeps to its tab all the way
function useMini(W: number) {
  const m = UI.mini;
  const full = (W - 20 - 12) / 5,
    small = (W - 20 - 2 * MINI_IN - 8) / 5;
  return {
    inset: m.interpolate({ inputRange: [0, 1], outputRange: [0, MINI_IN] }),
    pad: m.interpolate({ inputRange: [0, 1], outputRange: [6, 4] }),
    tabW: m.interpolate({ inputRange: [0, 1], outputRange: [full, small] }),
    row: m.interpolate({ inputRange: [0, 1], outputRange: [BAR_TABS, BAR_MINI] }),
    icon: m.interpolate({ inputRange: [0, 1], outputRange: [1, 0.9] }),
    dim: m.interpolate({ inputRange: [0, 1], outputRange: [1, 0.75] }),
    word: m.interpolate({ inputRange: [0, 0.5], outputRange: [1, 0], extrapolate: 'clamp' }),
    wordH: m.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }),
    wordGap: m.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }),
  };
}
type Mini = ReturnType<typeof useMini>;

// The bottom bar: the five pages (Home, Listen, Search, the day, your profile). Its glass bubble slides along under whichever is
// showing, following your finger as you swipe. Scroll down a page and the bar shrinks out of the way, the same icons only smaller
// and quieter; scroll back up, change page or tap it and it's full size again. Tap Profile while you're on your profile and your
// menu rises out of the bar. While you type anywhere, the bar steps aside.
export function BottomBar({ onSignOut, hidden }: { onSignOut: () => void; hidden?: boolean }) {
  const ctx = useTheme();
  useStore();
  useUI();
  const insets = useSafeAreaInsets();
  const { width: W } = useWindowDimensions();
  const onListen = UI.page === P.listen && UI.depth === 0;
  const t: Theme = onListen ? LISTEN_THEME : ctx.t;
  const [away] = useState(() => new Animated.Value(0));
  const mini = useMini(W);
  const bottom = Math.max(8, insets.bottom - 10);

  useEffect(() => {
    const a = Keyboard.addListener('keyboardWillShow', () => Animated.timing(away, { toValue: 1, duration: 200, useNativeDriver: true }).start());
    const b = Keyboard.addListener('keyboardWillHide', () => Animated.timing(away, { toValue: 0, duration: 220, useNativeDriver: true }).start());
    return () => {
      a.remove();
      b.remove();
    };
  }, [away]);

  if (hidden) return null;
  const a = me();
  const day = dayNum(ukDay());
  const hi = UI.depth > 0 ? (UI.profileDeep ? P.profile : UI.searchDeep ? P.search : -1) : UI.page;
  const ink = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: t.ink, strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

  return (
    <>
      {UI.menu ? (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            UI.menu = false;
            uiEmit();
          }}
        />
      ) : null}
      <Animated.View
        pointerEvents="box-none"
        style={[s.wrap, { bottom, transform: [{ translateY: away.interpolate({ inputRange: [0, 1], outputRange: [0, 160] }) }] }]}>
        {/* your menu, rising out of the bar */}
        {UI.menu ? <Menu t={t} onSignOut={onSignOut} /> : null}

        <Animated.View style={{ marginHorizontal: mini.inset }}>
          <Glass theme={t} radius={26} frost>
            <Animated.View style={[s.tabs, { height: mini.row, margin: mini.pad }]}>
              {hi >= 0 ? (
                <Animated.View
                  style={[
                    s.bubble,
                    {
                      width: mini.tabW,
                      backgroundColor: t.glf,
                      borderColor: t.glbd,
                      transform: [{ translateX: UI.depth > 0 ? Animated.multiply(mini.tabW, hi) : Animated.multiply(UI.pos, mini.tabW) }],
                    },
                  ]}
                />
              ) : null}
              <Tab t={t} i={P.home} hi={hi} label="Home" mini={mini}>
                <Svg {...ink}>
                  <Path d="M4 10.4 12 4l8 6.4" />
                  <Path d="M6 9v10.5h12V9" />
                  <Path d="M10.2 19.5v-5.2h3.6v5.2" />
                </Svg>
              </Tab>
              <Tab t={t} i={P.listen} hi={hi} label="Listen" mini={mini}>
                <Svg {...ink}>
                  <Path d="M6 8.5a6.5 6.5 0 1 1 13 0c0 6-6 6-6 10a3.5 3.5 0 1 1-7 0" />
                  <Path d="M15 8.5a2.5 2.5 0 0 0-5 0v1a2 2 0 1 1 0 4" />
                </Svg>
              </Tab>
              <Tab t={t} i={P.search} hi={hi} label="Search" mini={mini}>
                <Svg {...ink}>
                  <Circle cx={10.8} cy={10.8} r={6.4} />
                  <Path d="m20 20-4.7-4.7" />
                </Svg>
              </Tab>
              <Tab t={t} i={P.day} hi={hi} label={day} a11y={`${day}: Song of the Day and Word of the Day`} mini={mini}>
                <Svg {...ink}>
                  <Circle cx={12} cy={12} r={8.6} />
                  <Path d="M12 3.4a4.3 4.3 0 0 1 0 8.6a4.3 4.3 0 0 0 0 8.6" />
                  <Circle cx={12} cy={7.7} r={1.05} fill={t.ink} stroke="none" />
                  <Circle cx={12} cy={16.3} r={1.05} fill={t.ink} stroke="none" />
                </Svg>
              </Tab>
              <Pressable
                style={({ pressed }) => [s.tab, { transform: [{ scale: pressed ? 0.94 : 1 }] }]}
                accessibilityRole="button"
                accessibilityLabel="Your profile (on your profile: your menu)"
                onPress={() => {
                  untuck(true);
                  if (UI.depth === 0 && UI.page === P.profile) {
                    UI.menu = !UI.menu;
                    UI.bell = false;
                    uiEmit();
                  } else goPage(P.profile);
                }}>
                <Animated.View style={{ opacity: mini.dim, transform: [{ scale: mini.icon }] }}>
                  <Avatar a={a} size={23} style={{ borderWidth: hi === P.profile ? 1.5 : 1, borderColor: hi === P.profile ? t.ink : t.glbd }} />
                </Animated.View>
                <Animated.View style={[s.word, { flexDirection: 'row', alignItems: 'center', gap: 3, opacity: mini.word, height: mini.wordH, marginTop: mini.wordGap }]}>
                  <Text style={[s.tabT, { color: t.ink, opacity: hi === P.profile ? 1 : 0.62 }]}>Profile</Text>
                  {hi === P.profile && UI.depth === 0 ? (
                    <SymbolView name={UI.menu ? 'chevron.down' : 'chevron.up'} size={8} weight="bold" tintColor={t.ink} />
                  ) : null}
                </Animated.View>
              </Pressable>
            </Animated.View>
          </Glass>
        </Animated.View>
      </Animated.View>
    </>
  );
}

function Tab({ t, i, hi, label, a11y, mini, children }: { t: Theme; i: number; hi: number; label: string; a11y?: string; mini: Mini; children: React.ReactNode }) {
  const on = hi === i;
  return (
    <Pressable
      onPress={() => {
        untuck(true);
        goPage(i);
      }}
      style={({ pressed }) => [s.tab, { transform: [{ scale: pressed ? 0.94 : 1 }] }]}
      accessibilityRole="button"
      accessibilityLabel={a11y || label}
      accessibilityState={{ selected: on }}>
      <Animated.View style={{ opacity: on ? mini.dim : Animated.multiply(mini.dim, 0.62), transform: [{ scale: mini.icon }] }}>{children}</Animated.View>
      <Animated.View style={[s.word, { opacity: mini.word, height: mini.wordH, marginTop: mini.wordGap }]}>
        <Text numberOfLines={1} style={[s.tabT, { color: t.ink, opacity: on ? 1 : 0.62 }]}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

// your menu: Listen later, My likes and comments, Privacy and account, Sign out, Good to know
function Menu({ t, onSignOut }: { t: Theme; onSignOut: () => void }) {
  const close = (f: () => void) => () => {
    UI.menu = false;
    uiEmit();
    f();
  };
  const n = S.later.length;
  return (
    <Glass theme={t} radius={18} style={s.menu}>
      {S.laterOK ? (
        <MItem t={t} label="Listen later" onPress={close(nav.later)}>
          {n ? <Text style={[s.mCount, { color: t.soft }]}>{n}</Text> : null}
          <View style={{ flexDirection: 'row', marginLeft: 'auto' }}>
            {[0, 1, 2].map((k) => (
              <SymbolView key={k} name="bookmark" size={13} weight="light" tintColor={t.ink} style={{ marginLeft: -4, transform: [{ rotate: `${(k - 1) * 12}deg` }] }} />
            ))}
          </View>
        </MItem>
      ) : null}
      <MItem t={t} label="My likes and comments" onPress={close(nav.likes)} />
      <MItem t={t} label="Privacy and account" onPress={close(nav.settings)} />
      <View style={[s.hr, { backgroundColor: t.glbd }]} />
      <MItem t={t} label="Sign out" onPress={close(onSignOut)} />
      <View style={[s.hr, { backgroundColor: t.glbd }]} />
      <MItem t={t} label="Good to know" onPress={close(nav.goodToKnow)} />
    </Glass>
  );
}
function MItem({ t, label, onPress, children }: { t: Theme; label: string; onPress: () => void; children?: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.mItem, pressed && { backgroundColor: t.glf }]} accessibilityRole="menuitem">
      <Text style={[s.mText, { color: t.ink }]}>{label}</Text>
      {children}
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 10, right: 10, zIndex: 700 },
  tabs: { flexDirection: 'row' },
  bubble: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  word: { overflow: 'hidden', justifyContent: 'center' },
  tabT: { fontFamily: F.medium, fontSize: 11 },
  menu: { position: 'absolute', right: 0, bottom: BAR_H + 10, minWidth: 236, paddingVertical: 6 },
  mItem: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 11 },
  mText: { fontFamily: F.medium, fontSize: 15 },
  mCount: { fontFamily: F.regular, fontSize: 13 },
  hr: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
});
