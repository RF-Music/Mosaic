import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Keyboard, Modal, PanResponder, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Motion } from '@/lib/motion';
import { F } from '@/lib/theme';

// A sheet that springs up from the bottom of the screen: comments and sharing in Listen, a list of followers. The page behind it
// dims where it is (only the sheet moves), it rides up with the keyboard so what you're typing is never under it, and pulling its top
// down puts it away, following your finger. A tap on the page or the × puts it away too, and so does whatever it belongs to going
// out of sight (open false). What's in it is told how tall it may be (max) and how to close it (close).
export function Sheet({
  title,
  open = true,
  bg,
  ink,
  soft,
  pad = 18,
  top,
  onKeys,
  onClose,
  children,
}: {
  title: string;
  open?: boolean;
  bg: string;
  ink: string;
  soft: string;
  // the room either side of its title
  pad?: number;
  // how far down the screen its top edge always is, however much is in it (which then fills it). Without one it's as tall as what's in it
  top?: number;
  // the keyboard's come up
  onKeys?: () => void;
  onClose: () => void;
  children: (o: { max: number; close: () => void }) => ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { height: H } = useWindowDimensions();
  // a: how open it is (0 down out of sight, 1 up). drag: how far your finger's pulled it. up: how far the keyboard's lifted it
  const [a] = useState(() => new Animated.Value(0));
  const [drag] = useState(() => new Animated.Value(0));
  const [up] = useState(() => new Animated.Value(0));
  const [h, setH] = useState(0);
  const [keys, setKeys] = useState(0);
  const [live] = useState({ h: 0, going: false, onClose, onKeys });
  const started = useRef(false);
  useEffect(() => {
    live.h = h;
    live.onClose = onClose;
    live.onKeys = onKeys;
  });

  // up it comes, as soon as it's been laid out
  useEffect(() => {
    if (!h || started.current) return;
    started.current = true;
    if (Motion.calm) a.setValue(1);
    else Animated.spring(a, { toValue: 1, stiffness: 340, damping: 33, mass: 1, useNativeDriver: true }).start();
  }, [h, a]);

  const [close] = useState(() => () => {
    if (live.going) return;
    live.going = true;
    Keyboard.dismiss();
    const end = () => live.onClose();
    if (Motion.calm) return end();
    Animated.timing(a, { toValue: 0, duration: 190, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(end);
  });
  useEffect(() => {
    if (!open) close();
  }, [open, close]);

  useEffect(() => {
    const go = (to: number, ms?: number) => Animated.timing(up, { toValue: to, duration: ms || 250, easing: Easing.bezier(0.2, 0.75, 0.25, 1), useNativeDriver: true }).start();
    const s1 = Keyboard.addListener('keyboardWillShow', (e) => {
      const k = Math.max(0, e.endCoordinates.height - insets.bottom);
      setKeys(k);
      go(k, e.duration);
      live.onKeys?.();
    });
    const s2 = Keyboard.addListener('keyboardWillHide', (e) => {
      setKeys(0);
      go(0, e.duration);
    });
    return () => {
      s1.remove();
      s2.remove();
    };
  }, [up, insets.bottom, live]);

  const pull = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 5 && Math.abs(g.dy) > Math.abs(g.dx),
        // (it only gives a little upwards)
        onPanResponderMove: (_e, g) => drag.setValue(g.dy > 0 ? g.dy : g.dy * 0.15),
        onPanResponderRelease: (_e, g) => {
          if (g.vy > 0.6 || g.dy > live.h * 0.32) close();
          else Animated.spring(drag, { toValue: 0, velocity: g.vy * 1000, stiffness: 340, damping: 33, mass: 1, useNativeDriver: true }).start();
        },
        onPanResponderTerminate: () => Animated.spring(drag, { toValue: 0, stiffness: 340, damping: 33, mass: 1, useNativeDriver: true }).start(),
      }),
    [drag, live, close],
  );

  // (never so tall that the keyboard pushes its top off the screen)
  const tall = top == null ? undefined : Math.round(Math.min(H - top, H - insets.top - 10 - keys));
  const y = Animated.subtract(Animated.add(a.interpolate({ inputRange: [0, 1], outputRange: [h || H, 0] }), drag), up);
  return (
    <Modal transparent animationType="none" onRequestClose={close} statusBarTranslucent>
      <Animated.View
        style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.42)', opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }) }]}
      />
      <Pressable style={{ flex: 1 }} onPress={close} accessibilityRole="button" accessibilityLabel="Close" />
      <Animated.View
        onLayout={(e) => setH(Math.ceil(e.nativeEvent.layout.height))}
        style={[s.sheet, { backgroundColor: bg, paddingBottom: insets.bottom + (tall ? 8 : 14), transform: [{ translateY: y }] }, tall ? { height: tall } : null]}>
        <View style={[s.head, { paddingHorizontal: pad }]} {...pull.panHandlers}>
          {/* (at a set height its title sits in the middle) */}
          {tall ? <View style={s.side} /> : null}
          <Text style={[tall ? s.titleMid : s.title, { color: ink }]}>{title}</Text>
          <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close" style={tall ? s.side : null}>
            <Text style={{ color: soft, fontSize: 24, lineHeight: 26, textAlign: 'right' }}>×</Text>
          </Pressable>
        </View>
        {tall ? (
          <View style={{ flex: 1, paddingHorizontal: pad }}>{children({ max: tall, close })}</View>
        ) : (
          children({ max: Math.min(420, H - insets.top - insets.bottom - keys - 84), close })
        )}
        {/* (more of it below the bottom of the screen, for when it springs or is pulled up a little) */}
        <View style={[s.under, { backgroundColor: bg }]} />
      </Animated.View>
    </Modal>
  );
}

const s = StyleSheet.create({
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 14, paddingBottom: 8 },
  title: { fontFamily: F.bold, fontSize: 17 },
  titleMid: { fontFamily: F.semibold, fontSize: 13.5 },
  side: { width: 24 },
  under: { position: 'absolute', left: 0, right: 0, top: '100%', height: 80 },
});
