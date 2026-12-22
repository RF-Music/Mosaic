import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { type Kind } from '@/components/compass';
import { Page } from '@/components/page';
import { SearchBody } from '@/components/search-body';
import { addRecent, recents } from '@/lib/recent';
import { F, useTheme } from '@/lib/theme';

// The + (Log): the search page with its wheel and a box to type in right there; pick a song or album from the results to log it
// (one you've already logged opens its page)
export default function LogSearchScreen() {
  const { t } = useTheme();
  const [q, setQ] = useState('');
  const [sq, setSq] = useState('');
  const [kind, setKind] = useState<Kind>('songs');
  const inp = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    const tm = setTimeout(() => setSq(q), 320);
    return () => clearTimeout(tm);
  }, [q]);
  useEffect(() => {
    const tm = setTimeout(() => inp.current?.focus(), 350);
    return () => clearTimeout(tm);
  }, []);
  const rc = recents().slice(0, 2);
  return (
    <Page>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, height: 46, borderRadius: 23, borderWidth: 1, borderColor: t.dark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.15)', paddingHorizontal: 14, marginBottom: 16 }}>
        <SymbolView name="plus" size={16} weight="semibold" tintColor={t.pop} />
        <TextInput
          ref={inp}
          value={q}
          onChangeText={setQ}
          placeholder="Search for something to feel"
          placeholderTextColor={t.faint}
          style={{ flex: 1, fontFamily: F.regular, fontSize: 16, color: t.ink, height: '100%' }}
          returnKeyType="search"
          autoCorrect={false}
          keyboardAppearance={t.dark ? 'dark' : 'light'}
          onSubmitEditing={() => {
            addRecent(q);
            setSq(q);
          }}
          accessibilityLabel="Search for a song or album to feel"
        />
      </View>
      {q.trim().length < 2 ? (
        <View style={{ marginBottom: 12 }}>
          {rc.length ? (
            <View style={{ marginBottom: 10 }}>
              <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: t.soft, marginBottom: 6 }}>Recent</Text>
              {rc.map((x) => (
                <Pressable key={x} onPress={() => setQ(x)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7 }}>
                  <SymbolView name="clock" size={14} weight="light" tintColor={t.soft} />
                  <Text style={{ fontFamily: F.regular, fontSize: 15, color: t.ink }}>{x}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <Text style={{ fontFamily: F.regular, fontSize: 13.5, color: t.soft }}>Search for a song or album, then pick it to feel it.</Text>
        </View>
      ) : null}
      <SearchBody q={sq} kind={kind} setKind={setKind} />
    </Page>
  );
}
