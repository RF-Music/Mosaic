import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, View, type ViewStyle } from 'react-native';

// The little tile beside Logged / Not logged, as on the website: pink once you've logged it, flat grey (a bit glum) until then.
// It keeps turning over: a quick snap every 1.5 seconds, round each way in turn (right, down, left, up). It holds still when the
// phone's Reduce Motion is on.
// It's two-sided, the same on both faces: a front, and a back turned the other way round, each hidden while it faces away. Whichever
// way it has turned, one face is towards you, so the tile never goes missing between turns (with one face, it vanished for every
// other rest, while its back was towards you).
// It turns inside a layer of its own (collapsable off keeps that layer from being merged into the row and the page around it, as with
// the covers' Flip and the mosaic wall's tiles). Merged in, the tilted tile sat right alongside the blurred artwork behind the page,
// and iOS sorted the whole page against it: everything on one side of the line the tile turns about went behind the artwork, so the
// blur bled over the cover and the words with every turn.

const SNAP = 420;
const REST = 1080;
const EASE = Easing.bezier(0.2, 0.7, 0.2, 1);

export function LoggedMark({ on, size = 11, light = false }: { on: boolean; size?: number; light?: boolean }) {
  const [rx] = useState(() => new Animated.Value(0));
  const [ry] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let live = true;
    let loop: Animated.CompositeAnimation | null = null;
    const turn = (v: Animated.Value, to: number) =>
      Animated.sequence([Animated.timing(v, { toValue: to, duration: SNAP, easing: EASE, useNativeDriver: true }), Animated.delay(REST)]);
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((still) => {
        if (!live || still) return;
        loop = Animated.loop(Animated.sequence([turn(ry, 1), turn(rx, 1), turn(ry, 0), turn(rx, 0)]));
        loop.start();
      });
    return () => {
      live = false;
      loop?.stop();
    };
  }, [rx, ry]);
  const deg = (v: Animated.Value) => v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const r = Math.max(2, Math.round(size * 0.27));
  const face: ViewStyle = { position: 'absolute', left: 0, top: 0, width: size, height: size, borderRadius: r, overflow: 'hidden', backfaceVisibility: 'hidden' };
  const fill = on ? (
    <View style={{ flex: 1, backgroundColor: '#ff63ad' }} />
  ) : (
    <LinearGradient colors={light ? ['#b9b9c0', '#9a9aa2'] : ['#6a6a72', '#45454c']} start={{ x: 0.33, y: 0 }} end={{ x: 0.67, y: 1 }} style={{ flex: 1 }} />
  );
  return (
    <View collapsable={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
      <Animated.View style={[face, { transform: [{ perspective: 36 }, { rotateX: deg(rx) }, { rotateY: deg(ry) }] }]}>{fill}</Animated.View>
      <Animated.View style={[face, { transform: [{ perspective: 36 }, { rotateX: deg(rx) }, { rotateY: deg(ry) }, { rotateY: '180deg' }] }]}>{fill}</Animated.View>
    </View>
  );
}
