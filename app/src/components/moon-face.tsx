import Svg, { Circle, Path } from 'react-native-svg';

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
