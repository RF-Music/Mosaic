import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';

import { F, type Theme } from '@/lib/theme';
import { lockPager } from '@/lib/ui';

// The search wheel, as on the website: a compass lying on the table, seen from in front. Six segments, one per kind (Reviews and
// Albums along the left, Songs at the top, Artists and Profiles on the right, Location at the front), stay put; the needle swings
// round to point at your choice. Tap a segment and the heavy needle swings the short way round to it, overshooting a little before
// it settles; or drag the needle round and it settles on the nearest segment when you let go.

export const KINDS = ['reviews', 'albums', 'songs', 'artists', 'profiles', 'locations'] as const;
export type Kind = (typeof KINDS)[number];
const LAB: Record<Kind, string> = { reviews: 'Reviews', albums: 'Albums', songs: 'Songs', artists: 'Artists', profiles: 'Profiles', locations: 'Location' };
const Q = 0.56; // how squashed the face looks
const SEG = 360 / KINDS.length;
const angOf = (i: number) => (i - 2) * SEG; // Songs at the top

export function Compass({ value, onChange, t, size = 230 }: { value: Kind; onChange: (k: Kind) => void; t: Theme; size?: number }) {
  const R = size / 2 - 14;
  const cx = size / 2,
    cy = R * Q + 16;
  const H = cy + R * Q + 26;
  const idx = KINDS.indexOf(value);
  const [ang] = useState(() => new Animated.Value(angOf(idx)));
  const cur = useRef(angOf(idx));
  const [hover, setHover] = useState(idx);
  useEffect(() => {
    const id = ang.addListener(({ value: v }) => {
      cur.current = v;
      const k = (((Math.round(v / SEG) + 2) % 6) + 6) % 6;
      setHover((h) => (h === k ? h : k));
    });
    return () => ang.removeListener(id);
  }, [ang]);

  const swing = (i: number) => {
    const target = angOf(i);
    const d = ((((target - cur.current) % 360) + 540) % 360) - 180;
    Animated.spring(ang, { toValue: cur.current + d, friction: 5, tension: 38, useNativeDriver: true }).start();
  };
  useEffect(() => {
    swing(idx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);

  // which way a point is from the compass's middle, unsquashed back onto the round face (degrees, 0 at the top, clockwise)
  const dirOf = (x: number, y: number) => (Math.atan2(x - cx, -(y - cy) / Q) * 180) / Math.PI;
  const nearest = (deg: number) => (((Math.round(deg / SEG) + 2) % 6) + 6) % 6;
  const start = useRef({ x: 0, y: 0, moved: false });
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          lockPager(true);
          start.current = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY, moved: false };
        },
        onPanResponderMove: (e, g) => {
          if (Math.abs(g.dx) + Math.abs(g.dy) < 6) return;
          start.current.moved = true;
          const deg = dirOf(start.current.x + g.dx, start.current.y + g.dy);
          // the needle trails your finger the short way round
          const d = ((((deg - cur.current) % 360) + 540) % 360) - 180;
          ang.setValue(cur.current + d * 0.6);
        },
        onPanResponderRelease: (e, g) => {
          lockPager(false);
          const deg = start.current.moved ? dirOf(start.current.x + g.dx, start.current.y + g.dy) : dirOf(start.current.x, start.current.y);
          const k = nearest(deg);
          if (KINDS[k] === value) swing(k);
          else onChange(KINDS[k]);
        },
        onPanResponderTerminate: () => {
          lockPager(false);
          swing(idx);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [value, idx, size],
  );

  const pt = (deg: number, r: number) => [cx + r * Math.sin((deg * Math.PI) / 180), cy - r * Math.cos((deg * Math.PI) / 180) * Q];
  const ticks = [];
  for (let d = 0; d < 360; d += 6) {
    const onKind = Math.abs(((d - angOf(0) + 360) % SEG)) < 0.01;
    const border = Math.abs(((d - angOf(0) + SEG / 2 + 360) % SEG)) < 0.01;
    const len = onKind ? 9 : border ? 6 : 3;
    const [x1, y1] = pt(d, R - 2),
      [x2, y2] = pt(d, R - 2 - len);
    const k = nearest(d);
    ticks.push(<Line key={d} x1={x1} y1={y1} x2={x2} y2={y2} stroke={onKind && k === hover ? '#ff63ad' : t.dark ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.45)'} strokeWidth={onKind ? 1.6 : 1} />);
  }
  const ink = t.dark ? '#fff' : '#000';
  return (
    <View style={{ width: size, height: H, alignSelf: 'center' }} {...pan.panHandlers} accessibilityRole="adjustable" accessibilityLabel={`Search ${LAB[value]}`}>
      <Svg width={size} height={H}>
        <Defs>
          <RadialGradient id="face" cx="50%" cy="40%" r="60%">
            <Stop offset="0" stopColor={t.dark ? '#2a2830' : '#ffffff'} />
            <Stop offset="1" stopColor={t.dark ? '#131217' : '#e6e5de'} />
          </RadialGradient>
          <LinearGradient id="rim" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={t.dark ? '#5a5862' : '#d9d8d0'} />
            <Stop offset="1" stopColor={t.dark ? '#1c1b21' : '#a9a8a0'} />
          </LinearGradient>
        </Defs>
        {/* its shadow on the page, the case's side, the rim, then the sunken face */}
        <Ellipse cx={cx} cy={cy + 14} rx={R + 6} ry={(R + 6) * Q} fill="rgba(0,0,0,0.25)" />
        <Ellipse cx={cx} cy={cy + 8} rx={R + 2} ry={(R + 2) * Q} fill={t.dark ? '#0b0a0e' : '#8e8d86'} />
        <Ellipse cx={cx} cy={cy} rx={R + 2} ry={(R + 2) * Q} fill="url(#rim)" />
        <Ellipse cx={cx} cy={cy} rx={R - 4} ry={(R - 4) * Q} fill="url(#face)" />
        {KINDS.map((k, i) => {
          const a0 = angOf(i) - SEG / 2;
          const [x, y] = pt(a0, R - 4),
            [xi, yi] = pt(a0, 18);
          return <Line key={k} x1={xi} y1={yi} x2={x} y2={y} stroke={t.dark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)'} strokeWidth={1} />;
        })}
        <G>{ticks}</G>
        {/* the glass over it all */}
        <Ellipse cx={cx} cy={cy - R * Q * 0.35} rx={R * 0.75} ry={R * Q * 0.4} fill="rgba(255,255,255,0.06)" />
      </Svg>
      {KINDS.map((k, i) => {
        const [x, y] = pt(angOf(i), R * 0.66);
        const on = i === hover;
        return (
          <Text
            key={k}
            pointerEvents="none"
            style={[st.lab, { left: x - 40, top: y - 8, color: on ? '#ff63ad' : ink, opacity: on ? 1 : 0.7, fontFamily: on ? F.bold : F.medium }]}>
            {LAB[k]}
          </Text>
        );
      })}
      {/* the needle on its silver pin: drawn upright, turned, then squashed onto the face */}
      <View pointerEvents="none" style={[st.needleWrap, { left: cx - R, top: cy - R, width: 2 * R, height: 2 * R, transform: [{ scaleY: Q }] }]}>
        <Animated.View style={{ width: 2 * R, height: 2 * R, transform: [{ rotate: ang.interpolate({ inputRange: [-3600, 3600], outputRange: ['-3600deg', '3600deg'] }) }] }}>
          <Svg width={2 * R} height={2 * R}>
            <Path d={`M${R} ${R - R * 0.62} L${R + 6} ${R} L${R} ${R + R * 0.3} L${R - 6} ${R} Z`} fill="#ff63ad" />
            <Path d={`M${R} ${R - R * 0.62} L${R} ${R + R * 0.3} L${R - 6} ${R} Z`} fill="rgba(0,0,0,0.18)" />
            <Circle cx={R} cy={R} r={6} fill={t.dark ? '#d8d8de' : '#bdbcb6'} stroke="rgba(0,0,0,0.25)" strokeWidth={1} />
          </Svg>
        </Animated.View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  lab: { position: 'absolute', width: 80, textAlign: 'center', fontSize: 11.5 },
  needleWrap: { position: 'absolute' },
});
