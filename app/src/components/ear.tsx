import { useNavigation } from 'expo-router';
import { useContext, useEffect, useState, type ComponentRef, type RefObject } from 'react';
import { Animated, Dimensions, Linking, StyleSheet, View } from 'react-native';

import { PlatLogo } from '@/components/bits';
import { EarIcon } from '@/components/ear-icon';
import { Press, usePresence } from '@/components/press';
import { Motion, tick } from '@/lib/motion';
import { platUrl } from '@/lib/plat';
import { pvToggle, seenBy, usePV } from '@/lib/preview';
import { S, type SongRef } from '@/lib/store';
import { PageCtx, UI } from '@/lib/ui';

// A song's ear (Mosaic's ear: its waves pulse while it loads, and pink while it plays): a tap plays its preview (a tap again stops
// it), and your listening apps drop down under it, each opening the song there. What it plays stops once what the ear belongs to
// is no longer on screen: its review's card (within), or with none given, the page it's on
export function Ear({
  k,
  song,
  clip,
  size = 20,
  color = '#fff',
  apps,
  bead,
  auto,
  within,
}: {
  k: string;
  song: SongRef & { tracks?: { t: string; r: number }[] | null };
  clip?: number | null;
  size?: number;
  color?: string;
  // whose apps drop down (default: yours)
  apps?: string[];
  bead?: string;
  // started for you (Song of the Day starts its song when the page opens): its apps drop down while it plays
  auto?: boolean;
  // the review card it sits on, which has to stay on screen while it plays
  within?: RefObject<ComponentRef<typeof View> | null>;
}) {
  const state = usePV(k);
  const [open, setOpen] = useState(false);
  const playing = state === 'playing';
  const busy = state === 'busy';
  const ids = apps || (S.platOK ? S.plats : []);
  const drop = usePresence(open && ids.length > 0);
  const page = useContext(PageCtx);
  const navi = useNavigation();
  useEffect(() => {
    if (!playing && !busy) setOpen(false);
    else if (playing && auto) setOpen(true);
  }, [playing, busy, auto]);
  // whether it's still on screen: its page is the one showing (one of the five, with nothing slid in over it, or the page on top),
  // and its card, if it's on one, still has some of itself between the top and bottom of the screen
  useEffect(
    () =>
      seenBy(k, () => {
        let top = true;
        try {
          top = navi.isFocused();
        } catch {}
        if (!top || (page >= 0 && (UI.page !== page || UI.depth > 0))) return false;
        if (!within) return true;
        const box = within.current;
        if (!box) return false;
        return new Promise<boolean>((res) => {
          let done = false;
          const end = (b: boolean) => {
            if (done) return;
            done = true;
            res(b);
          };
          setTimeout(() => end(true), 600);
          box.measureInWindow((_x, y, _w, h) => end(h > 0 && y + h > 4 && y < Dimensions.get('window').height - 4));
        });
      }),
    [k, page, navi, within],
  );
  return (
    <View style={{ alignItems: 'center' }}>
      <Press
        onPress={() => {
          tick();
          setOpen(!(playing || busy));
          pvToggle(k, song, clip, false, true);
        }}
        hitSlop={8}
        accessibilityLabel={playing ? 'Stop the preview' : 'Play a preview'}>
        <EarIcon size={Math.round(size * 1.2)} color={color} state={state} />
      </Press>
      {/* the apps drop out of the ear one after another, and go back up into it together */}
      {drop.here ? (
        <Animated.View
          pointerEvents={open ? 'auto' : 'none'}
          style={[
            s.drop,
            {
              opacity: drop.a,
              transform: [
                { translateY: drop.a.interpolate({ inputRange: [0, 1], outputRange: [-14, 0] }) },
                { scale: drop.a.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) },
              ],
            },
          ]}>
          {ids.map((id, i) => (
            <AppBead key={id} id={id} i={i} song={song} bg={bead} />
          ))}
        </Animated.View>
      ) : null}
    </View>
  );
}

function AppBead({ id, i, song, bg }: { id: string; i: number; song: SongRef; bg?: string }) {
  const [t] = useState(() => new Animated.Value(Motion.calm ? 1 : 0));
  useEffect(() => {
    if (!Motion.calm) Animated.spring(t, { toValue: 1, delay: i * 38, stiffness: 380, damping: 21, mass: 1, useNativeDriver: true }).start();
  }, [t, i]);
  return (
    <Animated.View
      style={{
        opacity: t.interpolate({ inputRange: [0, 0.6], outputRange: [0, 1], extrapolate: 'clamp' }),
        transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) }, { scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }],
      }}>
      <Press
        onPress={() => Linking.openURL(platUrl(id, song)).catch(() => {})}
        style={[s.bead, { backgroundColor: bg || 'rgba(255,255,255,0.92)' }]}
        accessibilityRole="link"
        accessibilityLabel={'Listen on ' + id}>
        <PlatLogo id={id} size={15} />
      </Press>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  drop: { position: 'absolute', top: 28, alignItems: 'center', gap: 6, zIndex: 20, transformOrigin: 'top' },
  bead: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } },
});
