import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { kvGet, kvSet } from '@/lib/kv';
import { Motion, tick } from '@/lib/motion';
import { shuffle } from '@/lib/util';

// The six ways a cover turns over anywhere in the app, as on the website: right, left, down, up and the two diagonals (corner to
// corner). They're dealt from a shuffled bag, so the next one is always a surprise but over time each comes up exactly as often as
// the others, 1 in 6; the bag is kept between visits so it evens out over time.
type Dir = { ax: 'X' | 'Y' | 'D1' | 'D2'; sg: 1 | -1 };
const DIRS: Dir[] = [
  { ax: 'Y', sg: 1 },
  { ax: 'Y', sg: -1 },
  { ax: 'X', sg: 1 },
  { ax: 'X', sg: -1 },
  { ax: 'D1', sg: 1 },
  { ax: 'D2', sg: 1 },
];
export function flipDir(): Dir {
  let bag = kvGet<number[]>('ln_flipbag', []);
  if (!Array.isArray(bag) || !bag.length || bag.some((i) => !(i >= 0 && i < 6))) bag = shuffle([0, 1, 2, 3, 4, 5]);
  const i = bag.shift()!;
  kvSet('ln_flipbag', bag);
  const d = DIRS[i] || DIRS[0];
  // the diagonals turn either way round
  return d.ax === 'D1' || d.ax === 'D2' ? { ax: d.ax, sg: Math.random() < 0.5 ? 1 : -1 } : d;
}
// a turn about the chosen axis (a diagonal is the X axis tilted 45 degrees either way), standing a little proud of the page halfway
function turnTf(d: Dir, a: Animated.AnimatedInterpolation<string>, up: Animated.AnimatedInterpolation<number>): any[] {
  if (d.ax === 'X') return [{ perspective: 1000 }, { scale: up }, { rotateX: a }];
  if (d.ax === 'Y') return [{ perspective: 1000 }, { scale: up }, { rotateY: a }];
  const z = d.ax === 'D1' ? 45 : -45;
  return [{ perspective: 1000 }, { scale: up }, { rotateZ: z + 'deg' }, { rotateX: a }, { rotateZ: -z + 'deg' }];
}

// A cover that turns over to show what's on its back. Tap it to turn it, at any moment and at any angle (the square it turns in takes
// the tap, not the side that's tipping away), unless tap is off (Listen turns its covers with its i button alone). It springs up off the page as it goes, the light leaves it as it passes edge-on, and it swings a touch past
// before it settles; turned back mid-turn, it goes straight back from wherever it had got to, at the speed it was going. The turn
// happens inside a layer of its own (collapsable off keeps that layer from being merged into the card around it, which let the half
// tipping away from you slip behind the card's background and get cut off). At rest neither side is tilted at all and the hidden side
// is simply invisible, so nothing is left at an angle to slice through the card; the back is only drawn while it's showing or
// turning, and stays drawn until it has turned away.
export function Flip({
  on,
  onChange,
  front,
  back,
  style,
  radius = 6,
  tap = true,
}: {
  on: boolean;
  onChange?: (on: boolean) => void;
  front: ReactNode;
  back: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
  tap?: boolean;
}) {
  const [p] = useState(() => new Animated.Value(on ? 1 : 0));
  // which way it turns (a new way each time it's turned, kept if it's turned back mid-turn), and whether it's turning
  const [st, setSt] = useState<{ on: boolean; dir: Dir; moving: boolean }>({ on, dir: DIRS[0], moving: false });
  if (st.on !== on) setSt({ on, dir: st.moving ? st.dir : flipDir(), moving: true });
  useEffect(() => {
    if (!st.moving) return;
    const over = () => setSt((x) => (x.on === on && x.moving ? { ...x, moving: false } : x));
    if (Motion.calm) {
      p.setValue(on ? 1 : 0);
      over();
      return;
    }
    // (a spring picks up the speed the last one was going at, so turning it back mid-turn never jolts)
    Animated.spring(p, { toValue: on ? 1 : 0, stiffness: 112, damping: 15.4, mass: 1, restDisplacementThreshold: 0.0015, restSpeedThreshold: 0.02, useNativeDriver: true }).start(
      ({ finished }) => {
        if (finished) over();
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, p]);

  const { dir, moving } = st;
  const fr = p.interpolate({ inputRange: [0, 1], outputRange: ['0deg', 180 * dir.sg + 'deg'] });
  const br = p.interpolate({ inputRange: [0, 1], outputRange: [-180 * dir.sg + 'deg', '0deg'] });
  const up = p.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [1, 1.055, 1.08, 1.055, 1], extrapolate: 'clamp' });
  const shade = p.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, 0.25, 0.5, 0.25, 0], extrapolate: 'clamp' });
  const face = { position: 'absolute' as const, left: 0, right: 0, top: 0, bottom: 0, backfaceVisibility: 'hidden' as const, borderRadius: radius, overflow: 'hidden' as const };
  const frontSt = moving ? { transform: turnTf(dir, fr, up) } : on ? { opacity: 0 } : null;
  const backSt = moving ? { transform: turnTf(dir, br, up) } : on ? null : { opacity: 0 };
  const showBack = on || moving;
  const dark = moving ? <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: shade }]} /> : null;
  const faces = (
    <>
      <Animated.View style={[face, frontSt]} pointerEvents={on ? 'none' : 'auto'}>
        {front}
        {dark}
      </Animated.View>
      <Animated.View style={[face, backSt]} pointerEvents={on ? 'auto' : 'none'}>
        {showBack ? back : null}
        {showBack ? dark : null}
      </Animated.View>
    </>
  );
  if (!tap)
    return (
      <View style={style} collapsable={false}>
        {faces}
      </View>
    );
  return (
    <Pressable
      style={style}
      collapsable={false}
      onPress={() => {
        tick();
        onChange?.(!on);
      }}
      accessibilityRole="button"
      accessibilityLabel={on ? 'Hide the details' : 'Show the details'}>
      {faces}
    </Pressable>
  );
}
