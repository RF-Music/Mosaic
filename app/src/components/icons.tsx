import type { ReactNode } from 'react';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

// Mosaic's own icons, drawn in the same thin line as the website's.

type Icon = { size?: number; color?: string; weight?: number };
function Ico({ size = 20, color = '#fff', weight = 1.6, children }: Icon & { children: ReactNode }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round">
      {children}
    </Svg>
  );
}

// listen later: a clock, with an arrow sweeping round it and off to the right. Its face fills in once the song's on your list (hands: what
// colour they are then)
export function LaterIcon({ on, hands = '#16131c', ...o }: Icon & { on?: boolean; hands?: string }) {
  const c = o.color ?? '#fff';
  return (
    <Ico {...o}>
      <Path d="M11.2 2.7a8.3 8.3 0 0 0 0 16.6h9.2" />
      <Path d="m17.8 16.6 2.7 2.7-2.7 2.7" />
      <Circle cx={11.2} cy={11} r={5} fill={on ? c : 'none'} />
      <Path d="M11.2 8.4V11h2.1" stroke={on ? hands : c} />
    </Ico>
  );
}

// a profile's pages: reviews (a cover with its words beside it), the mosaic, reviews you've liked, and the ones posted anonymously (someone
// drawn in dashes)
export function ReviewsIcon(o: Icon) {
  return (
    <Ico {...o}>
      <Rect x={3.5} y={4.8} width={8.4} height={8.4} rx={1.8} />
      <Path d="M15.4 6.6h5.1M15.4 11.2h3.4M3.5 17.2h17M3.5 20.4h10" />
    </Ico>
  );
}
export function MosaicIcon(o: Icon) {
  return (
    <Ico {...o}>
      <Rect x={3.8} y={3.8} width={7} height={7} rx={1.6} />
      <Rect x={13.2} y={3.8} width={7} height={7} rx={1.6} />
      <Rect x={3.8} y={13.2} width={7} height={7} rx={1.6} />
      <Rect x={13.2} y={13.2} width={7} height={7} rx={1.6} />
    </Ico>
  );
}
export function LikedIcon(o: Icon) {
  return (
    <Ico {...o}>
      <Path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z" />
    </Ico>
  );
}
export function AnonIcon(o: Icon) {
  return (
    <Ico {...o}>
      <G strokeDasharray="2.5 2.7">
        <Circle cx={12} cy={8.3} r={4.3} />
        <Path d="M4.2 20.4c.6-4 3.6-6.2 7.8-6.2s7.2 2.2 7.8 6.2" />
      </G>
    </Ico>
  );
}
