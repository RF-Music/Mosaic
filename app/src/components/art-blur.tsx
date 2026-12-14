import MaskedViewBase from '@react-native-masked-view/masked-view';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect, useState, type ComponentType, type ReactElement } from 'react';
import { Animated, Easing, StyleSheet, View, useWindowDimensions, type ViewProps } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import type { Theme } from '@/lib/theme';
import { artAt } from '@/lib/util';

const MaskedView = MaskedViewBase as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>;

// a look's background colour, see-through
function see(hex: string, a: number) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return m ? `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})` : `rgba(0,0,0,${a})`;
}

// The page behind a song, as in Listen: its artwork blurred right across the screen, staying put while the page scrolls over it,
// darker towards the edges and the bottom so the words stand out. In the light look it's a soft wash of the artwork's colours
// instead, so dark words still read.
export const ArtBlur = memo(function ArtBlur({ art, t }: { art: string; t: Theme }) {
  const { width: W, height: H } = useWindowDimensions();
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, overflow: 'hidden' }]}>
      <Image source={{ uri: artAt(art, 100) }} style={[StyleSheet.absoluteFill, { opacity: t.dark ? 0.72 : 0.85, transform: [{ scale: 1.12 }] }]} contentFit="cover" blurRadius={40} />
      {t.dark ? null : <View style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, opacity: 0.45 }]} />}
      <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="artshade" cx="0.5" cy="0.42" r="0.78" fx="0.5" fy="0.42">
            <Stop offset="0" stopColor={t.bg} stopOpacity={0.1} />
            <Stop offset="1" stopColor={t.bg} stopOpacity={t.dark ? 0.72 : 0.6} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width={W} height={H} fill="url(#artshade)" />
      </Svg>
      <LinearGradient colors={[see(t.bg, 0.15), see(t.bg, t.dark ? 0.5 : 0.4)]} style={StyleSheet.absoluteFill} />
    </View>
  );
});

// a cover's glow: its own artwork, blurred and spread past every edge; wider and brighter the higher the stars (gl, 0 to 1),
// breathing while it plays
export const ArtGlow = memo(function ArtGlow({ art, cw, gl, breathe }: { art: string; cw: number; gl: number; breathe: boolean }) {
  const [scale] = useState(() => new Animated.Value(1));
  const pad = Math.round(cw * (0.26 + 0.12 * gl));
  const size = cw + 2 * pad;
  useEffect(() => {
    if (!breathe) {
      scale.stopAnimation();
      Animated.timing(scale, { toValue: 1, duration: 300, useNativeDriver: true }).start();
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scale, { toValue: 1.04, duration: 2500, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(scale, { toValue: 1, duration: 2500, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [breathe, scale]);
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: -pad, top: -pad, width: size, height: size, transform: [{ scale }] }}>
      <MaskedView
        style={StyleSheet.absoluteFill}
        maskElement={
          <Svg width={size} height={size}>
            <Defs>
              <RadialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
                <Stop offset="0.45" stopColor="#000" stopOpacity={1} />
                <Stop offset="1" stopColor="#000" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width={size} height={size} fill="url(#glow)" />
          </Svg>
        }>
        <Image source={{ uri: artAt(art, 100) }} style={[StyleSheet.absoluteFill, { opacity: 0.95 }]} contentFit="cover" blurRadius={28 * (1 + 0.35 * gl)} />
      </MaskedView>
    </Animated.View>
  );
});
