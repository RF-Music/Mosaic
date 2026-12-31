import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';

import { StarBar } from '@/components/bits';
import { Motion } from '@/lib/motion';
import type { Review } from '@/lib/store';
import { F } from '@/lib/theme';
import { useHoldStill } from '@/lib/ui';
import { pl, rnum } from '@/lib/util';

// How everyone rated a song: ten bars, half a star on the left to five on the right. Every review adds one to its bar, so they climb as
// reviews come in: one review is a third of the way up, two are two thirds, and from then on the tallest keeps climbing towards the
// top by smaller steps, with the rest in proportion to it. Slide along them to read off how many gave each rating; let go on one (or
// tap it) to see just those reviews, and again for all of them. While a finger's on it the page holds still: it doesn't scroll, and
// Listen doesn't move on to the next song or across to another page. (The website's are the very same)
const N = 10;
const TIP = 132;
export function RatingBars({
  rs,
  height = 96,
  ink = '#fff',
  sel,
  onPick,
  onTap,
}: {
  rs: Review[];
  // the bars' room; the little stars under them take 16 more
  height?: number;
  ink?: string;
  // the rating picked (to show just those reviews), and what happens when one is picked
  sel?: number | null;
  onPick?: (v: number | null) => void;
  // a quick tap on it, rather than a slide along it (on the back of Listen's cover, which a tap turns over)
  onTap?: (e: GestureResponderEvent) => void;
}) {
  const [W, setW] = useState(0);
  const got = rs.map((r) => Math.round(rnum(r.rating) * 2) - 1).join();
  const n = useMemo(() => {
    const c: number[] = Array(N).fill(0);
    if (got) got.split(',').forEach((i) => +i >= 0 && +i < N && c[+i]++);
    return c;
  }, [got]);
  const top = Math.max(3, Math.max(...n) + 1);
  const up = (i: number) => (n[i] ? Math.max(4, Math.round((height * n[i]) / top)) : 2);
  // the bar under the finger, and the one whose reviews are showing
  const [cur, setCur] = useState<number | null>(null);
  const on = sel != null ? Math.round(sel * 2) - 1 : null;
  const lit = cur ?? on;

  // the first time they show, they grow up from nothing
  const [grow] = useState(() => new Animated.Value(Motion.calm ? 1 : 0));
  useEffect(() => {
    Animated.timing(grow, { toValue: 1, duration: 620, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [grow]);

  const hold = useHoldStill();
  const down = useRef(0);
  const tm = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(tm.current), []);
  const pan = useMemo(() => {
    const at = (e: GestureResponderEvent) => Math.min(N - 1, Math.max(0, Math.floor((e.nativeEvent.locationX / Math.max(1, W)) * N)));
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // a finger on them keeps them until it lets go: nothing else gets to scroll or swipe in the meantime
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        clearTimeout(tm.current);
        down.current = Date.now();
        hold(true);
        setCur(at(e));
      },
      onPanResponderMove: (e) => setCur(at(e)),
      onPanResponderRelease: (e, g) => {
        hold(false);
        if (onTap && Date.now() - down.current < 250 && Math.hypot(g.dx, g.dy) < 8) {
          setCur(null);
          return onTap(e);
        }
        const i = at(e);
        if (onPick) {
          setCur(null);
          if (n[i]) onPick(on === i ? null : (i + 1) / 2);
        } else tm.current = setTimeout(() => setCur(null), 1400);
      },
      onPanResponderTerminate: () => {
        hold(false);
        setCur(null);
      },
    });
  }, [W, n, on, onPick, onTap, hold]);

  const faint = ink === '#fff' ? 'rgba(255,255,255,' : 'rgba(0,0,0,';
  return (
    <View
      onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}
      style={{ height: height + 16 }}
      accessible
      accessibilityLabel={'Ratings. ' + n.map((k, i) => (k ? `${(i + 1) / 2} ${i < 2 ? 'star' : 'stars'}: ${pl(k, 'review')}` : '')).filter(Boolean).join(', ')}
      {...pan.panHandlers}>
      {/* (nothing in here takes the touch itself, so where the finger is is always measured from the whole graph's edge) */}
      <View pointerEvents="none">
        <Animated.View style={[st.bars, { height, transform: [{ scaleY: grow }] }]}>
          {n.map((k, i) =>
            k ? (
              <LinearGradient key={i} colors={['#ff63ad', '#8b6cff']} style={[st.bar, { height: up(i), opacity: lit == null || lit === i ? 1 : 0.32 }]} />
            ) : (
              <View key={i} style={[st.bar, st.none, { backgroundColor: faint + '0.17)' }]} />
            ),
          )}
        </Animated.View>
        <View style={st.ends}>
          <StarBar value={1} width={46} color={faint + '0.6)'} empty="transparent" />
          <StarBar value={5} width={46} color={faint + '0.6)'} />
        </View>
        {cur != null && W ? (
          <View style={[st.tipAt, { left: Math.max(0, Math.min(((cur + 0.5) * W) / N - TIP / 2, W - TIP)), top: Math.max(-24, height - up(cur) - 28) }]}>
            <View style={st.tip}>
              <StarBar value={(cur + 1) / 2} width={52} color="#fff" empty="rgba(255,255,255,0.25)" />
              <Text style={st.tipT}>{n[cur] ? pl(n[cur], 'review') : 'none'}</Text>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, transformOrigin: '50% 100% 0' },
  bar: { flex: 1, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  none: { height: 2, borderTopLeftRadius: 1, borderTopRightRadius: 1 },
  ends: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  tipAt: { position: 'absolute', width: TIP, alignItems: 'center' },
  tip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(20,18,24,0.94)', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  tipT: { fontFamily: F.semibold, fontSize: 11, color: '#fff' },
});
