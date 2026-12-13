import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Linking, Pressable, StyleSheet, View } from 'react-native';

import { PlatLogo } from '@/components/bits';
import { platUrl } from '@/lib/plat';
import { PV, pvToggle, usePV } from '@/lib/preview';
import { S, type SongRef } from '@/lib/store';

// A song's ear, as on the home-screen app: a tap plays its preview (a tap again stops it), and your listening apps drop down
// under it, each opening the song there
export function Ear({
  k,
  song,
  clip,
  size = 20,
  color = '#fff',
  apps,
  bead,
  auto,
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
}) {
  usePV();
  const [open, setOpen] = useState(false);
  const playing = PV.key === k;
  const busy = PV.busy === k;
  const ids = apps || (S.platOK ? S.plats : []);
  useEffect(() => {
    if (!playing && !busy) setOpen(false);
    else if (playing && auto) setOpen(true);
  }, [playing, busy, auto]);
  return (
    <View style={{ alignItems: 'center' }}>
      <Pressable
        onPress={() => {
          setOpen(!(playing || busy));
          pvToggle(k, song, clip);
        }}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={playing ? 'Stop the preview' : 'Play a preview'}>
        {busy ? (
          <ActivityIndicator size="small" color={color} style={{ width: size + 2, height: size + 2 }} />
        ) : (
          <SymbolView name={playing ? 'ear.badge.waveform' : 'ear'} size={size} weight="light" tintColor={playing ? '#ff63ad' : color} />
        )}
      </Pressable>
      {open && ids.length ? (
        <View style={s.drop}>
          {ids.map((id, i) => (
            <AppBead key={id} id={id} i={i} song={song} bg={bead} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function AppBead({ id, i, song, bg }: { id: string; i: number; song: SongRef; bg?: string }) {
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(t, { toValue: 1, duration: 380, delay: i * 45, easing: Easing.bezier(0.2, 0.7, 0.2, 1), useNativeDriver: true }).start();
  }, [t, i]);
  return (
    <Animated.View style={{ opacity: t, transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] }) }, { scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }] }}>
      <Pressable
        onPress={() => Linking.openURL(platUrl(id, song)).catch(() => {})}
        style={[s.bead, { backgroundColor: bg || 'rgba(255,255,255,0.92)' }]}
        accessibilityRole="link"
        accessibilityLabel={'Listen on ' + id}>
        <PlatLogo id={id} size={15} />
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  drop: { position: 'absolute', top: 28, alignItems: 'center', gap: 6, zIndex: 20 },
  bead: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } },
});
