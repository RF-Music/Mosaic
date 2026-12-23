import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Animated, Easing, type StyleProp, type ViewStyle } from 'react-native';

import { Motion } from '@/lib/motion';

// Things that arrive one after another (the words of a meaning): each fades in and rises into place just after the one before. One
// animation, on the phone's own thread, moves them all, however many there are.
const STEP = 13,
  RISE = 300,
  MOST = 26;
const ALL = MOST * STEP + RISE;

const Clock = createContext<Animated.Value | null>(null);

// starts as it appears. Something that turns up later (the word a word comes from) goes in an Arrive of its own
export function Arrive({ children }: { children: ReactNode }) {
  const [a] = useState(() => new Animated.Value(Motion.calm ? 1 : 0));
  useEffect(() => {
    if (!Motion.calm) Animated.timing(a, { toValue: 1, duration: ALL, easing: Easing.linear, useNativeDriver: true }).start();
  }, [a]);
  return <Clock.Provider value={a}>{children}</Clock.Provider>;
}

// i: its place in the queue
export function Rise({ i, children, style }: { i: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const a = useContext(Clock);
  const at = (Math.min(i, MOST) * STEP) / ALL,
    to = at + RISE / ALL;
  const how = useMemo(
    () =>
      a && {
        opacity: a.interpolate({ inputRange: [at, to], outputRange: [0, 1], extrapolate: 'clamp' }),
        transform: [{ translateY: a.interpolate({ inputRange: [at, at + (to - at) * 0.4, to], outputRange: [7, 2, 0], extrapolate: 'clamp' }) }],
      },
    [a, at, to],
  );
  return <Animated.View style={[style, how]}>{children}</Animated.View>;
}

// soft lines where the words will be, breathing while they're looked up. Once the words are here (gone) they fade out on top of them, so
// there's never a blank moment in between
export function Lines({ widths, ink, gone, style }: { widths: `${number}%`[]; ink: string; gone: boolean; style?: StyleProp<ViewStyle> }) {
  const [a] = useState(() => new Animated.Value(0.55));
  const [here, setHere] = useState(true);
  useEffect(() => {
    if (gone) {
      const s = Animated.timing(a, { toValue: 0, duration: Motion.calm ? 0 : 200, useNativeDriver: true });
      s.start(({ finished }) => {
        if (finished) setHere(false);
      });
      return () => s.stop();
    }
    if (Motion.calm) return;
    const l = Animated.loop(
      Animated.sequence([
        Animated.timing(a, { toValue: 1, duration: 620, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(a, { toValue: 0.45, duration: 620, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    l.start();
    return () => l.stop();
  }, [a, gone]);
  if (!here) return null;
  return (
    <Animated.View pointerEvents="none" style={[{ gap: 10 }, style, gone && { position: 'absolute', left: 0, right: 0, top: 0 }, { opacity: a }]}>
      {widths.map((w, i) => (
        <Animated.View key={i} style={{ width: w, height: i || widths.length < 4 ? 13 : 9, borderRadius: 7, backgroundColor: ink }} />
      ))}
    </Animated.View>
  );
}
