import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';

import { tick } from '@/lib/motion';
import { F, type Theme } from '@/lib/theme';
import { lockPager } from '@/lib/ui';

// The search wheel, as on the website: a compass lying on the table, seen from in front. Five segments, one per kind (Songs at
// the top, Artists and Profiles round the right, Location and Reviews round the left), stay put; the needle swings
// round to point at your choice. Tap a segment and the heavy needle swings the short way round to it, overshooting a little before
// it settles; or drag the needle round and it settles on the nearest segment when you let go.

export const KINDS = ['reviews', 'songs', 'artists', 'profiles', 'locations'] as const;
export type Kind = (typeof KINDS)[number];
const LAB: Record<Kind, string> = { reviews: 'Reviews', songs: 'Songs', artists: 'Artists', profiles: 'Profiles', locations: 'Location' };
const Q = 0.56; // how squashed the face looks
const N = KINDS.length;
const SEG = 360 / N;
const TOP = KINDS.indexOf('songs'); // Songs at the top
const angOf = (i: number) => (i - TOP) * SEG;
// the kind nearest a direction (degrees, 0 at the top, clockwise)
const kindAt = (deg: number) => (((Math.round(deg / SEG) + TOP) % N) + N) % N;

// where things are on a face this big
function face(size: number) {
  const R = size / 2 - 14;
  const cx = size / 2,
    cy = R * Q + 16;
  const H = cy + R * Q + 26;
  const pt = (deg: number, r: number) => [cx + r * Math.sin((deg * Math.PI) / 180), cy - r * Math.cos((deg * Math.PI) / 180) * Q];
  return { R, cx, cy, H, pt };
}

export function Compass({ value, onChange, t, size = 230 }: { value: Kind; onChange: (k: Kind) => void; t: Theme; size?: number }) {
  const { R, cx, cy, H, pt } = face(size);
  const idx = KINDS.indexOf(value);
  const [ang] = useState(() => new Animated.Value(angOf(idx)));
  const cur = useRef(angOf(idx));
  const [hover, setHover] = useState(idx);
  // your finger's on the needle: it clicks round, a light tick at each kind
  const held = useRef(false);
  const at = useRef(idx);
  useEffect(() => {
    const id = ang.addListener(({ value: v }) => {
      cur.current = v;
      const k = kindAt(v);
      if (k === at.current) return;
      at.current = k;
      if (held.current) tick();
      setHover(k);
    });
    return () => ang.removeListener(id);
  }, [ang]);

  const aim = useRef(idx);
  const swing = (i: number) => {
    aim.current = i;
    const target = angOf(i);
    const d = ((((target - cur.current) % 360) + 540) % 360) - 180;
    Animated.spring(ang, { toValue: cur.current + d, friction: 5, tension: 38, useNativeDriver: true }).start();
  };
  // (picked some other way than with the needle)
  useEffect(() => {
    if (aim.current !== idx) swing(idx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);

  // which way a point is from the compass's middle, unsquashed back onto the round face (degrees, 0 at the top, clockwise)
  const dirOf = (x: number, y: number) => (Math.atan2(x - cx, -(y - cy) / Q) * 180) / Math.PI;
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
          held.current = true;
          const deg = dirOf(start.current.x + g.dx, start.current.y + g.dy);
          // the needle trails your finger the short way round
          const d = ((((deg - cur.current) % 360) + 540) % 360) - 180;
          ang.setValue(cur.current + d * 0.6);
        },
        onPanResponderRelease: (e, g) => {
          lockPager(false);
          held.current = false;
          const deg = start.current.moved ? dirOf(start.current.x + g.dx, start.current.y + g.dy) : dirOf(start.current.x, start.current.y);
          const k = kindAt(deg);
          // off it swings at once; what it's pointing at follows a frame later, so drawing that can't hold it up
          swing(k);
          if (KINDS[k] === value) return;
          if (!start.current.moved) tick();
          requestAnimationFrame(() => onChange(KINDS[k]));
        },
        onPanResponderTerminate: () => {
          lockPager(false);
          held.current = false;
          swing(idx);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [value, idx, size],
  );

  const ink = t.dark ? '#fff' : '#000';
  return (
    <View style={{ width: size, height: H, alignSelf: 'center' }} {...pan.panHandlers} accessibilityRole="adjustable" accessibilityLabel={`Search ${LAB[value]}`}>
      <Face size={size} dark={t.dark} />
      {/* the mark of the kind it's pointing at, in pink */}
      <Svg width={size} height={H} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Mark d={angOf(hover)} size={size} len={9} w={1.6} c="#ff63ad" />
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

// one of the marks round the edge
function Mark({ d, size, len, w, c }: { d: number; size: number; len: number; w: number; c: string }) {
  const { R, pt } = face(size);
  const [x1, y1] = pt(d, R - 2),
    [x2, y2] = pt(d, R - 2 - len);
  return <Line x1={x1} y1={y1} x2={x2} y2={y2} stroke={c} strokeWidth={w} />;
}
// the compass itself, without its needle: drawn once
const Face = memo(function Face({ size, dark }: { size: number; dark: boolean }) {
  const { R, cx, cy, H, pt } = face(size);
  const ticks = [];
  for (let d = 0; d < 360; d += 6) {
    const onKind = Math.abs((d - angOf(0) + 360) % SEG) < 0.01;
    const border = Math.abs((d - angOf(0) + SEG / 2 + 360) % SEG) < 0.01;
    ticks.push(<Mark key={d} d={d} size={size} len={onKind ? 9 : border ? 6 : 3} w={onKind ? 1.6 : 1} c={dark ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.45)'} />);
  }
  return (
    <Svg width={size} height={H}>
      <Defs>
        <RadialGradient id="face" cx="50%" cy="40%" r="60%">
          <Stop offset="0" stopColor={dark ? '#2a2830' : '#ffffff'} />
          <Stop offset="1" stopColor={dark ? '#131217' : '#e6e5de'} />
        </RadialGradient>
        <LinearGradient id="rim" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={dark ? '#5a5862' : '#d9d8d0'} />
          <Stop offset="1" stopColor={dark ? '#1c1b21' : '#a9a8a0'} />
        </LinearGradient>
      </Defs>
      {/* its shadow on the page, the case's side, the rim, then the sunken face */}
      <Ellipse cx={cx} cy={cy + 14} rx={R + 6} ry={(R + 6) * Q} fill="rgba(0,0,0,0.25)" />
      <Ellipse cx={cx} cy={cy + 8} rx={R + 2} ry={(R + 2) * Q} fill={dark ? '#0b0a0e' : '#8e8d86'} />
      <Ellipse cx={cx} cy={cy} rx={R + 2} ry={(R + 2) * Q} fill="url(#rim)" />
      <Ellipse cx={cx} cy={cy} rx={R - 4} ry={(R - 4) * Q} fill="url(#face)" />
      {KINDS.map((k, i) => {
        const a0 = angOf(i) - SEG / 2;
        const [x, y] = pt(a0, R - 4),
          [xi, yi] = pt(a0, 18);
        return <Line key={k} x1={xi} y1={yi} x2={x} y2={y} stroke={dark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)'} strokeWidth={1} />;
      })}
      <G>{ticks}</G>
      {/* the glass over it all */}
      <Ellipse cx={cx} cy={cy - R * Q * 0.35} rx={R * 0.75} ry={R * Q * 0.4} fill="rgba(255,255,255,0.06)" />
    </Svg>
  );
});

const st = StyleSheet.create({
  lab: { position: 'absolute', width: 80, textAlign: 'center', fontSize: 11.5 },
  needleWrap: { position: 'absolute' },
});
