import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { Motion } from '@/lib/motion';

// How the app answers a touch: what you press gives and springs back, an icon you turn on jumps, and menus spring open. All of it runs
// on the phone's own animation thread, so it keeps moving whatever the app is busy with. With reduced motion on, things just change.

// Something to press. It gives as you touch it (small things more than big ones: give is how small it gets) and springs back past its
// size as you let go. box: the touchable round it, for one that has to stretch. A touch that's really the start of a scroll leaves it be
export function Press({
  children,
  style,
  box,
  give = 0.88,
  onPressIn,
  onPressOut,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & { children?: ReactNode; style?: StyleProp<ViewStyle>; box?: StyleProp<ViewStyle>; give?: number }) {
  const [a] = useState(() => new Animated.Value(0));
  return (
    <Pressable
      unstable_pressDelay={45}
      accessibilityRole="button"
      {...rest}
      style={box}
      onPressIn={(e) => {
        if (!Motion.calm) Animated.spring(a, { toValue: 1, stiffness: 1100, damping: 52, mass: 1, useNativeDriver: true }).start();
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (!Motion.calm) Animated.spring(a, { toValue: 0, stiffness: 420, damping: 15, mass: 1, useNativeDriver: true }).start();
        onPressOut?.(e);
      }}>
      <Animated.View style={[style, { transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [1, give] }) }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

// a card that comes up over the page (a tiled review, a question): it settles into place as the page dims behind it
export function PopIn({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const [a] = useState(() => new Animated.Value(Motion.calm ? 1 : 0));
  useEffect(() => {
    if (!Motion.calm) Animated.spring(a, { toValue: 1, stiffness: 360, damping: 27, mass: 1, useNativeDriver: true }).start();
  }, [a]);
  return (
    <Animated.View
      style={[
        style,
        { transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }, { scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] },
      ]}>
      {children}
    </Animated.View>
  );
}

// an icon that's on or off: it jumps as it's turned on, and dips as it's turned off (not as it first appears)
export function Pop({ on, children }: { on: boolean; children: ReactNode }) {
  const [a] = useState(() => new Animated.Value(1));
  const was = useRef(on);
  useEffect(() => {
    if (was.current === on) return;
    was.current = on;
    if (Motion.calm) return;
    a.setValue(on ? 0.62 : 0.8);
    Animated.spring(a, { toValue: 1, stiffness: on ? 520 : 460, damping: on ? 11 : 24, mass: 1, useNativeDriver: true }).start();
  }, [on, a]);
  return <Animated.View style={{ transform: [{ scale: a }] }}>{children}</Animated.View>;
}

// Something that comes and goes (a menu, a pop-over): here says whether it's drawn at all, and a runs from 0 (gone) to 1 (open): it
// springs open, and is quick to leave. What it does with a is up to it. (Glass can't be faded, it draws wrongly, so those grow out of
// the button they belong to instead)
export function usePresence(open: boolean) {
  const [a] = useState(() => new Animated.Value(open ? 1 : 0));
  const [here, setHere] = useState(open);
  if (open && !here) setHere(true);
  useEffect(() => {
    if (Motion.calm) {
      a.setValue(open ? 1 : 0);
      if (!open) setHere(false);
      return;
    }
    if (open) {
      const s = Animated.spring(a, { toValue: 1, stiffness: 460, damping: 30, mass: 1, useNativeDriver: true });
      s.start();
      return () => s.stop();
    }
    const s = Animated.timing(a, { toValue: 0, duration: 130, easing: Easing.in(Easing.quad), useNativeDriver: true });
    s.start(({ finished }) => {
      if (finished) setHere(false);
    });
    return () => s.stop();
  }, [open, a]);
  return { here: here || open, a };
}
