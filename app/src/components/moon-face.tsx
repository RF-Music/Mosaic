import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';

import { moonPath } from '@/lib/moon';

// The moon as it is tonight: the lit part filled in the page's ink over a faint disc with a fine rim, like the phone's own moon
// symbols, so it reads on light and dark looks alike
export function MoonFace({ p, size = 44, ink = '#fff' }: { p: number; size?: number; ink?: string }) {
  const c = size / 2,
    r = c - 1;
  return (
    <Svg width={size} height={size} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Circle cx={c} cy={c} r={r} fill={ink} fillOpacity={0.08} stroke={ink} strokeOpacity={0.35} strokeWidth={1} />
      <Path d={moonPath(p, r, c)} fill={ink} fillOpacity={0.92} />
    </Svg>
  );
}

// The day page's moon, a circle to match the yin and yang above it (the same drawing size, so at the same size they're the same
// circle): its dark side in the same black glass and its lit side pale, with its seas (x, y, rx, ry) showing
const SEAS = [
  [-34, -72, 50, 43],
  [-88, -16, 40, 60],
  [-66, -52, 34, 34],
  [-52, 44, 42, 30],
  [-14, 60, 30, 21],
  [-84, 62, 18, 17],
  [30, -62, 31, 28],
  [60, -24, 38, 30],
  [91, 17, 21, 30],
  [61, 38, 16, 16],
  [107, -50, 14, 11],
];
export function MoonDisc({ p, size }: { p: number; size: number }) {
  const lit = moonPath(p, 150, 0);
  return (
    <Svg viewBox="-160 -160 320 320" width={size} height={size} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <LinearGradient id="moRim" gradientUnits="userSpaceOnUse" x1={-150} y1={-150} x2={150} y2={150}>
          <Stop offset={0} stopColor="#fff" stopOpacity={0.95} />
          <Stop offset={0.28} stopColor="#fff" stopOpacity={0.3} />
          <Stop offset={0.52} stopColor="#fff" stopOpacity={0.07} />
          <Stop offset={0.78} stopColor="#fff" stopOpacity={0.34} />
          <Stop offset={1} stopColor="#fff" stopOpacity={0.8} />
        </LinearGradient>
        <RadialGradient id="moDark" gradientUnits="userSpaceOnUse" cx={62} cy={92} r={200}>
          <Stop offset={0} stopColor="#25252c" />
          <Stop offset={0.45} stopColor="#0b0b0e" />
          <Stop offset={1} stopColor="#030304" />
        </RadialGradient>
        <RadialGradient id="moLit" gradientUnits="userSpaceOnUse" cx={-42} cy={-56} r={235}>
          <Stop offset={0} stopColor="#fbfaf7" />
          <Stop offset={0.5} stopColor="#dfdde5" />
          <Stop offset={1} stopColor="#9f9cac" />
        </RadialGradient>
        <RadialGradient id="moSea" cx="50%" cy="50%" r="50%">
          <Stop offset={0} stopColor="#6f6c80" stopOpacity={0.34} />
          <Stop offset={0.55} stopColor="#6f6c80" stopOpacity={0.27} />
          <Stop offset={1} stopColor="#6f6c80" stopOpacity={0} />
        </RadialGradient>
        <ClipPath id="moClip">
          <Path d={lit} />
        </ClipPath>
      </Defs>
      <Circle r={150} fill="url(#moDark)" />
      <Path d={lit} fill="url(#moLit)" />
      <G clipPath="url(#moClip)">
        {SEAS.map(([x, y, rx, ry], i) => (
          <Ellipse key={i} cx={x} cy={y} rx={rx} ry={ry} fill="url(#moSea)" />
        ))}
      </G>
      <Circle r={150} fill="none" stroke="url(#moRim)" strokeWidth={2.6} />
    </Svg>
  );
}
