import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { kvGet, kvSet } from '@/lib/kv';
import { shuffle } from '@/lib/util';

// The ways a cover turns over anywhere in the app: right, left, down and up. They're dealt from a shuffled bag, so the next one is
// always a surprise but over time each comes up as often as the others; the bag is kept between visits so it evens out over time.
type Dir = { ax: 'X' | 'Y'; sg: 1 | -1 };
const DIRS: Dir[] = [
  { ax: 'Y', sg: 1 },
  { ax: 'Y', sg: -1 },
  { ax: 'X', sg: 1 },
  { ax: 'X', sg: -1 },
];
export function flipDir(): Dir {
  let bag = kvGet<number[]>('ln_flipbag', []);
  if (!Array.isArray(bag) || !bag.length) bag = shuffle([0, 1, 2, 3]);
  const i = bag.shift()!;
  kvSet('ln_flipbag', bag);
  return DIRS[i] || DIRS[0];
}

// a cover that turns over to show what's on its back; tap either side to turn it
export function Flip({
  on,
  onChange,
  front,
  back,
  style,
  radius = 6,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  front: ReactNode;
  back: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
}) {
  const [p] = useState(() => new Animated.Value(on ? 1 : 0));
  const [dir, setDir] = useState<Dir>(DIRS[0]);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    Animated.timing(p, { toValue: on ? 1 : 0, duration: 560, easing: Easing.bezier(0.4, 0, 0.2, 1), useNativeDriver: true }).start();
  }, [on, p]);
  const turn = (v: boolean) => {
    setDir(flipDir());
    onChange(v);
  };
  const k = dir.ax === 'X' ? 'rotateX' : 'rotateY';
  const fr = p.interpolate({ inputRange: [0, 1], outputRange: ['0deg', 180 * dir.sg + 'deg'] });
  const br = p.interpolate({ inputRange: [0, 1], outputRange: [-180 * dir.sg + 'deg', '0deg'] });
  const face = { position: 'absolute' as const, left: 0, right: 0, top: 0, bottom: 0, backfaceVisibility: 'hidden' as const, borderRadius: radius, overflow: 'hidden' as const };
  return (
    <View style={style}>
      <Animated.View style={[face, { transform: [{ perspective: 800 }, { [k]: fr } as any] }]} pointerEvents={on ? 'none' : 'auto'}>
        <Pressable style={{ flex: 1 }} onPress={() => turn(true)} accessibilityRole="button" accessibilityLabel="Show the details">
          {front}
        </Pressable>
      </Animated.View>
      <Animated.View style={[face, { transform: [{ perspective: 800 }, { [k]: br } as any] }]} pointerEvents={on ? 'auto' : 'none'}>
        <Pressable style={{ flex: 1 }} onPress={() => turn(false)} accessibilityRole="button" accessibilityLabel="Hide the details">
          {back}
        </Pressable>
      </Animated.View>
    </View>
  );
}
