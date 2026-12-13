import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme, type Theme } from '@/lib/theme';

// Mosaic's glass, as on the home-screen app's bars: real iOS glass where the phone has it (iOS 26 and later), otherwise a frosted
// blur with the look's own tint and a thin bright edge
export function Glass({
  children,
  style,
  radius = 26,
  theme,
  interactive,
}: {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
  theme?: Theme;
  interactive?: boolean;
}) {
  const ctx = useTheme();
  const t = theme || ctx.t;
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
