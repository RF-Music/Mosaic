import { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, PanResponder, StyleSheet, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';

import { StarBar } from '@/components/bits';
import { useHoldStill } from '@/lib/ui';
import { pl, rnum } from '@/lib/util';
import type { Review } from '@/lib/store';
import { F } from '@/lib/theme';

// The rating spread, as on a song's page: a smooth curve of how many reviews sit around each rating (each review adds a bump one
// review tall), a dot for each rating people gave, the average's dotted line, and both axes. Touch or slide along it and it snaps
// to the nearest rating someone gave, showing how many gave exactly that; let go on one to see just those reviews. While a finger is
// on it the page holds still: it doesn't scroll, and Listen doesn't move on to the next song or across to another page.

// each review's bump is wide and gentle (about a star and a half across for a lone review, narrowing a little as more come in), so
// the line rolls rather than jumping up into a spike for every single rating
function rdRaw(rs: Review[]) {
  const h = Math.max(0.3, 0.6 * Math.pow(rs.length || 1, -0.2)),
    v = rs.map((r) => rnum(r.rating)),
    d: number[] = [];
  for (let i = 0; i <= 50; i++) {
    const x = i / 10;
    let y = 0;
    v.forEach((a) => {
      const z = (x - a) / h;
      y += Math.exp((-z * z) / 2);
    });
    d.push(y);
  }
  return d;
}
function rdAxis(mx: number) {
  const st = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
  let k = 0;
  while (k < st.length - 1 && Math.ceil(mx / st[k] - 1e-9) > 4) k++;
  const s = st[k],
    top = Math.max(s, Math.ceil(mx / s - 1e-9) * s),
    t: number[] = [];
  for (let v = 0; v <= top; v += s) t.push(v);
  return { top, ticks: t };
}
function rdPath(d: number[], W: number, H: number, L: number) {
  const p = d.map((y, i) => [L + (i / 50) * (W - L), H - 2 - y * (H - 9)]);
  const f = (n: number) => n.toFixed(1);
  let s = 'M' + f(p[0][0]) + ' ' + f(p[0][1]);
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] || p[i],
      b = p[i],
      c = p[i + 1],
      e = p[i + 2] || c;
    s +=
      ' C' +
      f(b[0] + (c[0] - a[0]) / 6) + ' ' + f(b[1] + (c[1] - a[1]) / 6) + ' ' +
      f(c[0] - (e[0] - b[0]) / 6) + ' ' + f(c[1] - (e[1] - b[1]) / 6) + ' ' +
      f(c[0]) + ' ' + f(c[1]);
  }
  return s;
}

// room left on the right of the graph, so a dot (or the pointer) on 5 stars isn't cut in half by the edge
const R = 7;

export function RatingCurve({
  rs,
  height = 120,
  ink = '#fff',
  sel,
  onPick,
  onTap,
}: {
  rs: Review[];
  height?: number;
  ink?: string;
  // the rating picked (to show just those reviews), and what happens when one is picked
  sel?: number | null;
  onPick?: (v: number | null) => void;
  // a quick tap on it, rather than a slide along it (on the back of Listen's cover, which a tap turns over)
  onTap?: (e: GestureResponderEvent) => void;
}) {
  const [W, setW] = useState(0);
  const H = height;
  const raw = useMemo(() => rdRaw(rs), [rs]);
  const pc = useMemo(() => {
    const c: Record<number, number> = {};
    rs.forEach((r) => {
      const i = Math.round(rnum(r.rating) * 10);
      c[i] = (c[i] || 0) + 1;
    });
    return c;
  }, [rs]);
  const maxN = Math.max(1, ...Object.values(pc));
  const ax = rdAxis(Math.max(maxN, Math.max(...raw)) || 1);
  const d = raw.map((y) => y / ax.top);
  const L = ax.top >= 10 ? 22 : 15;
  const avg = rs.length ? rs.reduce((a, r) => a + rnum(r.rating), 0) / rs.length : 0;
  const [cur, setCur] = useState<number | null>(sel != null ? Math.round(sel * 10) : null);
  const [touch, setTouch] = useState(false);
  const [draw] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(draw, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [draw]);
  // holds the page still while a finger is on the graph (and lets go if it's taken away mid-slide)
  const hold = useHoldStill();
  const [down] = useState(() => ({ at: 0 }));
  useEffect(() => {
    setCur(sel != null ? Math.round(sel * 10) : null);
  }, [sel]);

  const cnt = (i: number) => pc[i] || 0;
  // the pointer snaps to the nearest rating someone gave (within a third of a star)
  const snap = (i: number) => {
    if (cnt(i)) return i;
    for (let dd = 1; dd <= 3; dd++) {
      if (i - dd >= 1 && cnt(i - dd)) return i - dd;
      if (i + dd <= 50 && cnt(i + dd)) return i + dd;
    }
    return i;
  };
  // the 5 stars' end of the graph, short of the right edge
  const X1 = W - R;
  const xOf = (v: number) => L + (v / 5) * (X1 - L);
  const at = (x: number) => Math.min(50, Math.max(1, Math.round(((x - L) / Math.max(1, X1 - L)) * 50)));
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        // a finger on the graph keeps it until it lets go: nothing else gets to scroll or swipe in the meantime
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          down.at = Date.now();
          hold(true);
          setTouch(true);
          setCur(snap(at(e.nativeEvent.locationX)));
        },
        onPanResponderMove: (e) => setCur(snap(at(e.nativeEvent.locationX))),
        onPanResponderRelease: (e, g) => {
          hold(false);
          setTouch(false);
          if (onTap && Date.now() - down.at < 250 && Math.hypot(g.dx, g.dy) < 8) {
            setCur(null);
            return onTap(e);
          }
          const i = snap(at(e.nativeEvent.locationX));
          if (onPick && cnt(i)) onPick(sel != null && Math.round(sel * 10) === i ? null : i / 10);
        },
        onPanResponderTerminate: () => {
          hold(false);
          setTouch(false);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [W, pc, sel, onPick, onTap],
  );

  const line = W ? rdPath(d, X1, H, L) : '';
  const px = cur != null ? xOf(cur / 10) : 0;
  const k = cur != null ? cnt(cur) : 0;
  const py = cur != null ? (k ? H - 2 - (k / ax.top) * (H - 9) : H - 2 - d[cur] * (H - 9)) : 0;
  const faint = ink === '#fff' ? 'rgba(255,255,255,' : 'rgba(0,0,0,';
  return (
    <View onLayout={(e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width))} style={{ height: H + 18 }} {...pan.panHandlers}>
      {W ? (
        <Svg width={W} height={H + 4}>
          <Defs>
            <LinearGradient id="rdg" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#ff63ad" stopOpacity={0.4} />
              <Stop offset="1" stopColor="#8b6cff" stopOpacity={0.02} />
            </LinearGradient>
            <LinearGradient id="rdl" x1={L} y1="0" x2={X1} y2="0" gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor="#ff63ad" />
              <Stop offset="1" stopColor="#8b6cff" />
            </LinearGradient>
          </Defs>
          {ax.ticks.map((v) => {
            const y = H - 2 - (v / ax.top) * (H - 9);
            return (
              <G key={v}>
                {v ? <Line x1={L} x2={X1} y1={y} y2={y} stroke={faint + '0.08)'} strokeWidth={1} /> : null}
                <Line x1={L - 3} x2={L} y1={y} y2={y} stroke={faint + '0.4)'} strokeWidth={1} />
                <SvgText x={L - 6} y={y + 3} fontSize={8} fill={faint + '0.6)'} textAnchor="end">
                  {v}
                </SvgText>
              </G>
            );
          })}
          <Line x1={L} x2={L} y1={2} y2={H - 2} stroke={faint + '0.35)'} strokeWidth={1} />
          <Line x1={L} x2={X1} y1={H - 2} y2={H - 2} stroke={faint + '0.35)'} strokeWidth={1} />
          {[1, 2, 3, 4, 5].map((v) => {
            const x = xOf(v);
            return <Line key={v} x1={x} x2={x} y1={H - 2} y2={H + 2} stroke={faint + '0.4)'} strokeWidth={1} />;
          })}
          <Path d={line + ` L${X1} ${H - 2} L${L} ${H - 2} Z`} fill="url(#rdg)" />
          {avg > 0 ? (
            <>
              <Line x1={xOf(avg)} x2={xOf(avg)} y1={H - 2} y2={2} stroke={faint + '0.45)'} strokeWidth={1} strokeDasharray="2,3" />
              <SvgText x={xOf(avg) + (avg > 4.4 ? -4 : 4)} y={9} fontSize={8} fill={faint + '0.65)'} textAnchor={avg > 4.4 ? 'end' : 'start'}>
                avg
              </SvgText>
            </>
          ) : null}
          <Path d={line} stroke="url(#rdl)" strokeWidth={2.2} fill="none" />
          {Object.keys(pc).map((i) => {
            const n = pc[+i];
            return <Circle key={i} r={3 + Math.min(2.5, (n - 1) * 0.5)} cx={xOf(+i / 10)} cy={H - 2 - (n / ax.top) * (H - 9)} fill={ink} />;
          })}
          {cur != null && (touch || sel != null) ? (
            <>
              <Line x1={px} x2={px} y1={py} y2={H - 2} stroke={ink} strokeWidth={1} opacity={0.6} />
              <Circle r={5} cx={px} cy={py} fill="#ff63ad" stroke={ink} strokeWidth={1.5} />
            </>
          ) : null}
        </Svg>
      ) : null}
      {W ? (
        <View style={[st.labs, { left: 0, width: W }]}>
          {[1, 2, 3, 4, 5].map((v) => (
            <Text key={v} style={[st.lab, { left: xOf(v) - 12, color: faint + '0.6)' }]}>
              {v}★
            </Text>
          ))}
        </View>
      ) : null}
      {cur != null && (touch || sel != null) && W ? (
        <View pointerEvents="none" style={[st.tip, { left: Math.max(0, Math.min(px + 10 + 130 <= W ? px + 10 : px - 140, W - 130)), top: Math.max(0, Math.min(py - 10, H - 20)) }]}>
          <StarBar value={(cur ?? 0) / 10} width={52} color="#fff" empty="rgba(255,255,255,0.25)" label={`${(cur ?? 0) / 10} stars`} />
          <Text style={st.tipT}>{k ? pl(k, 'review') : 'none'}</Text>
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  labs: { position: 'absolute', bottom: 0, height: 14 },
  lab: { position: 'absolute', width: 24, textAlign: 'center', fontFamily: F.medium, fontSize: 9 },
  tip: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(20,18,24,0.92)', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  tipT: { fontFamily: F.semibold, fontSize: 11, color: '#fff' },
});
