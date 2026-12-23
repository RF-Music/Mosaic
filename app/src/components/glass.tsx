import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme, type Theme } from '@/lib/theme';

// where the phone has real glass, a button of it swells and lights up under your finger by itself: how small such a button should get
// as it's pressed (not at all then; a little where the glass is only drawn)
export const GLASS_GIVE = isLiquidGlassAvailable() ? 1 : 0.88;

// Mosaic's glass, as on the home-screen app's bars: real iOS glass where the phone has it (iOS 26 and later), otherwise a frosted
// blur with the look's own tint and a thin bright edge. frost: always the frosted blur, a thicker one, for a bar that pages scroll
// under (clear glass shows what's under it too sharply, and can't be resized smoothly)
export function Glass({
  children,
  style,
  radius = 26,
  theme,
  interactive,
  frost,
}: {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
  theme?: Theme;
  interactive?: boolean;
  frost?: boolean;
}) {
  const ctx = useTheme();
  const t = theme || ctx.t;
  if (frost) {
    return (
      <View style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
        <BlurView intensity={80} tint={t.dark ? 'systemMaterialDark' : 'systemMaterialLight'} style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: halfTint(t.glbar), borderRadius: radius, borderWidth: StyleSheet.hairlineWidth, borderColor: t.glbd }]} />
        {children}
      </View>
    );
  }
  if (isLiquidGlassAvailable()) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive={interactive} colorScheme={t.dark ? 'dark' : 'light'} style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
        {children}
      </GlassView>
    );
  }
  return (
    <View style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
      <BlurView intensity={30} tint={t.dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: t.glbar, borderRadius: radius, borderWidth: 1, borderColor: t.glbd }]} />
      {children}
    </View>
  );
}

// the look's bar tint at half strength (the thick blur already shades it)
function halfTint(c: string) {
  return c.replace(/rgba\(([^)]*),\s*([\d.]+)\)/, (_m, rgb: string, a: string) => `rgba(${rgb},${(Number(a) / 2).toFixed(2)})`);
}
