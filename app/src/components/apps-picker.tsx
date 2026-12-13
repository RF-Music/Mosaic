import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PlatLogo } from '@/components/bits';
import { PLAT } from '@/lib/plat';
import { F, useTheme } from '@/lib/theme';

// "Where do you listen?": the ten biggest streaming apps; pick your main one first, up to four in all (as on the website)
export function AppsPicker({ sel, onChange }: { sel: string[]; onChange: (s: string[]) => void }) {
  const { t } = useTheme();
  const [warn, setWarn] = useState(false);
  const full = sel.length >= 4;
  return (
    <View>
      <Text style={{ fontFamily: F.semibold, fontSize: 15, color: t.ink }}>Where do you listen?</Text>
      <Text style={{ fontFamily: F.regular, fontSize: 12.5, lineHeight: 17, color: warn ? t.bad : t.soft, marginTop: 3 }}>
        {warn
          ? "You can pick up to four. Tap one you've picked to swap it out."
          : 'Pick your main app first. You can choose up to four, and change them any time.'}
      </Text>
      <View style={s.grid}>
        {PLAT.map((p) => {
          const on = sel.includes(p.id);
          const lim = full && !on;
          return (
            <Pressable
              key={p.id}
              onPress={() => {
                if (!on && full) {
                  setWarn(true);
                  return;
                }
                onChange(on ? sel.filter((x) => x !== p.id) : sel.concat([p.id]));
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={p.name}
              style={({ pressed }) => [
                s.app,
                {
                  borderColor: on ? t.pop : t.dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.12)',
                  backgroundColor: on ? (t.dark ? 'rgba(255,99,173,0.12)' : 'rgba(255,79,159,0.08)') : 'transparent',
                  opacity: lim ? 0.4 : pressed ? 0.7 : 1,
                },
              ]}>
              <PlatLogo id={p.id} size={20} />
              <Text numberOfLines={1} style={{ fontFamily: F.medium, fontSize: 12.5, color: t.ink, flexShrink: 1 }}>
                {p.name}
              </Text>
              {on ? (
                <View style={[s.num, { backgroundColor: t.pop }]}>
                  <Text style={{ fontFamily: F.bold, fontSize: 10, color: '#2a0a1c' }}>{sel.indexOf(p.id) + 1}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  app: {
    width: '48.5%',
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
  },
  num: { marginLeft: 'auto', width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
