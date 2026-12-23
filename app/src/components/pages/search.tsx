import { SymbolView } from 'expo-symbols';
import { memo, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { type Kind } from '@/components/compass';
import { useChrome } from '@/components/page';
import { Press } from '@/components/press';
import { SearchBody } from '@/components/search-body';
import { ease } from '@/lib/motion';
import { addRecent, clearRecents, recents } from '@/lib/recent';
import { useHideOnScroll } from '@/lib/scroll';
import { F, useTheme } from '@/lib/theme';
import { UI, useUISel } from '@/lib/ui';

// what the box asks for, following the compass's needle
const HINT: Record<Kind, string> = {
  reviews: 'Search reviews',
  albums: 'Search albums',
  songs: 'Search songs',
  artists: 'Search artists',
  profiles: 'Search people',
  locations: 'Search a place',
};

// Search, the third page: a slim box to type in, the compass to pick what kind (songs first), and the results under it. Your recent
// searches sit under the box while it's empty. Tap Search in the bar while you're already on it and you're straight in the box.
export const SearchPage = memo(function SearchPage({ on }: { on: boolean }) {
  const { t } = useTheme();
  const again = useUISel(() => UI.findKey);
  const c = useChrome();
  const onScroll = useHideOnScroll();
  const [q, setQ] = useState('');
  const [sq, setSq] = useState('');
  const [kind, setKind] = useState<Kind>('songs');
  const [focus, setFocus] = useState(false);
  const [, redraw] = useState(0);
  const inp = useRef<ComponentRef<typeof TextInput>>(null);

  // the results follow the box a moment after you stop typing
  useEffect(() => {
    const tm = setTimeout(() => setSq(q), 320);
    return () => clearTimeout(tm);
  }, [q]);
  // a second tap on Search: into the box
  useEffect(() => {
    if (again && on) inp.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [again]);
  // leaving the page puts the keyboard away
  useEffect(() => {
    if (!on) inp.current?.blur();
  }, [on]);

  const run = (v: string) => {
    setQ(v);
    setSq(v);
    addRecent(v);
    inp.current?.blur();
  };
  const rc = q.trim().length < 2 ? recents().slice(0, 3) : [];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={{ paddingTop: c.top, paddingBottom: c.bottom, paddingHorizontal: 14 }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      onScroll={onScroll}
      scrollEventThrottle={32}>
      <View style={[s.box, { borderColor: focus ? 'rgba(255,99,173,0.7)' : t.glbd, backgroundColor: t.glf }]}>
        <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={t.ink} strokeWidth={2} strokeLinecap="round" opacity={0.62}>
          <Circle cx={11} cy={11} r={7} />
          <Path d="m21 21-4.3-4.3" />
        </Svg>
        <TextInput
          ref={inp}
          value={q}
          onChangeText={setQ}
          placeholder={HINT[kind]}
          placeholderTextColor={t.faint}
          style={[s.input, { color: t.ink }]}
          returnKeyType="search"
          autoCorrect={false}
          keyboardAppearance={t.dark ? 'dark' : 'light'}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          onSubmitEditing={() => run(q)}
          accessibilityLabel={HINT[kind]}
        />
        {q ? (
          <Press
            onPress={() => {
              setQ('');
              setSq('');
              inp.current?.focus();
            }}
            hitSlop={8}
            accessibilityLabel="Clear the search">
            <SymbolView name="xmark.circle.fill" size={16} tintColor={t.faint} />
          </Press>
        ) : null}
      </View>

      {rc.length ? (
        <View style={s.recent}>
          <View style={s.rh}>
            <Text style={[s.rhT, { color: t.soft }]}>Recent</Text>
            <Text
              onPress={() => {
                clearRecents();
                ease();
                redraw((x) => x + 1);
              }}
              style={[s.rhT, { color: t.ink, fontFamily: F.semibold }]}
              accessibilityRole="button">
              Clear
            </Text>
          </View>
          {rc.map((x) => (
            <Pressable key={x} onPress={() => run(x)} style={({ pressed }) => [s.rr, pressed && { opacity: 0.5 }]}>
              <SymbolView name="clock" size={14} weight="light" tintColor={t.soft} />
              <Text numberOfLines={1} style={[s.rrT, { color: t.ink }]}>
                {x}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={{ marginTop: 14 }}>
        <SearchBody q={sq} kind={kind} setKind={setKind} />
      </View>
    </ScrollView>
  );
});

const s = StyleSheet.create({
  box: { height: 40, borderRadius: 999, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 13 },
  input: { flex: 1, height: '100%', fontFamily: F.regular, fontSize: 16, paddingVertical: 0 },
  recent: { marginTop: 12 },
  rh: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 2 },
  rhT: { fontFamily: F.medium, fontSize: 12.5 },
  rr: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7 },
  rrT: { fontFamily: F.regular, fontSize: 15, flexShrink: 1 },
});
