import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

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
const D = ROWS.flatMap((row, y) =>
  [...row].map((ch, x) => (ch === '#' ? `M${x} ${y}h1v1h-1z` : '')).filter(Boolean)
).join('');

export function Logo({ height = 24 }: { height?: number }) {
  return (
    <Svg width={(height * W) / H} height={height} viewBox={`0 0 ${W} ${H}`} accessibilityLabel="Mosaic">
      <Defs>
        <LinearGradient id="mosaic" x1="0" y1="0" x2={W} y2="0" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#ff63ad" />
          <Stop offset="0.5" stopColor="#c767dc" />
          <Stop offset="1" stopColor="#8b6cff" />
        </LinearGradient>
      </Defs>
      <Path d={D} fill="url(#mosaic)" />
    </Svg>
  );
}
