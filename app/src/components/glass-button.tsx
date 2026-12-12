import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { C } from '@/constants/theme';

// A round button of real iOS glass (on iOS 26 and later), with a thin icon: skinny, not chunky
export function GlassButton({
  icon,
  label,
  accent = false,
  onPress,
}: {
  icon: SymbolViewProps['name'];
  label: string;
  accent?: boolean;
  onPress?: () => void;
}) {
  const glass = isLiquidGlassAvailable();
  const Shell = glass ? GlassView : View;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}>
      <Shell
        {...(glass ? { glassEffectStyle: 'regular' as const, isInteractive: true } : {})}
        style={[s.btn, !glass && s.flat, accent && s.accent]}>
        <SymbolView name={icon} size={19} weight="light" tintColor={C.ink} />
      </Shell>
    </Pressable>
  );
}

const s = StyleSheet.create({
  btn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  flat: { backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: StyleSheet.hairlineWidth, borderColor: C.line },
  accent: { borderWidth: 1, borderColor: 'rgba(255,99,173,0.75)' },
});
