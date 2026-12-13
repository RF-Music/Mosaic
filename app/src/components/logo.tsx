import MaskedViewRaw from '@react-native-masked-view/masked-view';
import { LinearGradient as LG } from 'expo-linear-gradient';
import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

// (its class typing predates React 19's, so it's given a plain component type)
const MaskedView = MaskedViewRaw as unknown as (p: { maskElement: React.ReactElement; children?: ReactNode; style?: any }) => React.ReactElement;

// The website's pixel logo: the M drawn as three beamed notes, then "osaic", fading pink to violet
const ROWS = [
  '...###########..............................',
  '...#....#....#......................#.......',
  '...#....#....#..............................',
  '...#....#....#..####...#####..####..#..#####',
  '...#....#....#.#....#.#...........#.#.#.....',
  '...#....#....#.#....#.#...........#.#.#.....',
  '...#....#....#.#....#..####...#####.#.#.....',
  '...#....#....#.#....#......#.#....#.#.#.....',
  '...#....#....#.#....#......#.#....#.#.#.....',
  '...#....#....#..####..#####...#####.#..#####',
  '.###..###..###..............................',
  '####.####.####..............................',
  '###..###..###...............................',
];
const W = 44;
const H = 13;

// every lit pixel as one shape, so there are no hairline seams between pixels
const D = ROWS.flatMap((row, y) => [...row].map((ch, x) => (ch === '#' ? `M${x} ${y}h1v1h-1z` : '')).filter(Boolean)).join('');

let CALM = false;
AccessibilityInfo.isReduceMotionEnabled().then(
  (v) => (CALM = v),
  () => {},
);
AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => (CALM = v));

// one side of the wordmark: the front fades pink to violet, the back violet to pink
function Mark({ height, back }: { height: number; back?: boolean }) {
  const id = back ? 'mosaicB' : 'mosaic';
  const c = back ? ['#8b6cff', '#c767dc', '#ff63ad'] : ['#ff63ad', '#c767dc', '#8b6cff'];
  return (
    <Svg width={(height * W) / H} height={height} viewBox={`0 0 ${W} ${H}`}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2={W} y2="0" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={c[0]} />
          <Stop offset="0.5" stopColor={c[1]} />
          <Stop offset="1" stopColor={c[2]} />
        </LinearGradient>
      </Defs>
      <Path d={D} fill={`url(#${id})`} />
    </Svg>
  );
}

// wave: la ola, as on the website. Every 15 seconds the word sweeps over to its other side, column after column from left to
// right, each tile melting from one side's colour to the other's (two seconds)
export function Logo({ height = 24, wave }: { height?: number; wave?: boolean }) {
  const w = (height * W) / H;
  const E = w * 0.48;
  const [bk, setBk] = useState(false);
  const [dir, setDir] = useState<boolean | null>(null);
  const side = useRef(false);
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!wave) return;
    let tm: ReturnType<typeof setTimeout>;
    const go = () => {
      if (!CALM && AppState.currentState === 'active') {
        side.current = !side.current;
        setDir(side.current);
      }
      tm = setTimeout(go, 15000);
    };
    tm = setTimeout(go, 1500);
    return () => clearTimeout(tm);
  }, [wave]);
  useEffect(() => {
    if (dir == null) return;
    x.setValue(-(w + E));
    const a = Animated.timing(x, { toValue: 0, duration: 2000, easing: Easing.linear, useNativeDriver: true });
    a.start(() => {
      setBk(dir);
      setDir(null);
    });
    return () => a.stop();
  }, [dir, x, w, E]);
  return (
    <View style={{ width: w, height }} accessible accessibilityLabel="Mosaic">
      <Mark height={height} back={bk} />
      {dir != null ? (
        <MaskedView
          style={StyleSheet.absoluteFill}
          maskElement={
            <View style={{ width: w, height, overflow: 'hidden' }}>
              <Animated.View style={{ width: 3 * w, height, transform: [{ translateX: x }] }}>
                <LG colors={['#000', '#000', 'rgba(0,0,0,0)', 'rgba(0,0,0,0)']} locations={[0, 1 / 3, (w + E) / (3 * w), 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} />
              </Animated.View>
            </View>
          }>
          <Mark height={height} back={dir} />
        </MaskedView>
      ) : null}
    </View>
  );
}
