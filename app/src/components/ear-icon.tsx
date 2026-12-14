import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

// Mosaic's ear ("2A, Ripples"): a fine ear with three waves rolling out of it, fading as they go. While a song plays the waves turn
// pink and pulse outwards, one after another; while a preview is loading they pulse in white. Each wave is its own layer, so the
// pulse runs on the phone's side and costs nothing.
const EAR = ['M6 8.5a6.5 6.5 0 1 1 13 0c0 6-6 6-6 10a3.5 3.5 0 1 1-7 0', 'M15 8.5a2.5 2.5 0 0 0-5 0v1a2 2 0 1 1 0 4'];
const WAVES = ['M15.99 9.33a2.6 2.6 0 0 1 0 3.34', 'M17.54 7.46a5 5 0 0 1 0 7.08', 'M19.37 5.63a7.6 7.6 0 0 1 0 10.74'];
// at rest: brightest nearest the ear
const REST = [0.55, 0.38, 0.22];
// the pulse, 1.4 seconds round: each wave rises to full over 40% of it and fades back over the rest, each a fifth of a second after
// the one inside it
const PULSE = [
  { inputRange: [0, 0.4, 1], outputRange: [0.22, 1, 0.22] },
  { inputRange: [0, 0.143, 0.543, 1], outputRange: [0.406, 0.22, 1, 0.406] },
  { inputRange: [0, 0.286, 0.686, 1], outputRange: [0.592, 0.22, 1, 0.592] },
];
export const EAR_PINK = '#ff63ad';

export function EarIcon({
  size = 24,
  color = '#fff',
  state = 'idle',
  weight = 1.3,
}: {
  size?: number;
  color?: string;
  state?: 'idle' | 'busy' | 'playing';
  weight?: number;
}) {
  const [t] = useState(() => new Animated.Value(0));
  const on = state !== 'idle';
  useEffect(() => {
    if (!on) return;
    t.setValue(0);
    const loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: 1400, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [on, t]);
  const wave = state === 'playing' ? EAR_PINK : color;
  return (
    <View style={{ width: size, height: size }} pointerEvents="none">
      <Svg width={size} height={size} viewBox="0 0 24 24" style={StyleSheet.absoluteFill}>
        <G transform="translate(-0.2 2.6) scale(0.78)">
          {EAR.map((d) => (
            <Path key={d} d={d} fill="none" stroke={color} strokeWidth={weight / 0.78} strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </G>
      </Svg>
      {WAVES.map((d, i) => (
        <Animated.View key={d} style={[StyleSheet.absoluteFill, { opacity: on ? t.interpolate(PULSE[i]) : REST[i] }]}>
          <Svg width={size} height={size} viewBox="0 0 24 24">
            <Path d={d} fill="none" stroke={wave} strokeWidth={weight} strokeLinecap="round" />
          </Svg>
        </Animated.View>
      ))}
    </View>
  );
}
