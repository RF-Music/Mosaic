import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { genSubmit, genSuggest, genToggle, genWords, useGenres } from '@/lib/genres';
import { S } from '@/lib/store';
import { F, type Theme } from '@/lib/theme';

// The genre cloud, as on a song's page (the G) and in Listen (the i): the words people have given this song, biggest (most votes)
// in the middle; tap a word to add your vote or take yours away. Under it, the box to nominate a genre, suggesting genres as you type.
export function GenreCloud({ k, t, hl = [], box = true }: { k: string; t: Theme; hl?: string[]; box?: boolean }) {
  const rows = useGenres(k);
  const [q, setQ] = useState('');
  const ws = rows ? genWords(k) : [];
  // the biggest word in the middle, the rest spreading out either side of it
  const order: typeof ws = [];
  ws.forEach((w, i) => (i % 2 ? order.push(w) : order.unshift(w)));
  const sug = genSuggest(q);
  return (
    <View>
      {rows && !ws.length ? (
        <Text style={[st.none, { color: t.soft }]}>No genres yet. Nominate the first.</Text>
      ) : null}
      <View style={st.cloud}>
        {order.map((x, i) => (
          <Word key={x.w} x={x} i={i} t={t} hl={hl.includes(x.w)} onPress={() => genToggle(k, x.w)} />
        ))}
      </View>
      {box && S.user ? (
        <View style={{ marginTop: 10 }}>
          {sug.length ? (
            <View style={st.sugs}>
              {sug.map((g) => (
                <Pressable
                  key={g}
                  onPress={() => {
                    setQ('');
                    genSubmit(g, k);
                  }}
                  style={[st.sug, { borderColor: t.dark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.15)' }]}>
                  <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: t.ink }}>{g}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Nominate a genre"
            placeholderTextColor={t.faint}
            maxLength={24}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
            keyboardAppearance={t.dark ? 'dark' : 'light'}
            onSubmitEditing={() => setQ(genSubmit(q, k))}
            style={[st.in, { color: t.ink, borderColor: t.dark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.15)' }]}
            accessibilityLabel="Nominate a genre for this song"
          />
        </View>
      ) : null}
    </View>
  );
}

function Word({ x, i, t, hl, onPress }: { x: { w: string; n: number; mine: boolean; t: number }; i: number; t: Theme; hl: boolean; onPress: () => void }) {
  const [a] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: 380, delay: 60 + i * 40, easing: Easing.bezier(0.2, 0.7, 0.2, 1), useNativeDriver: true }).start();
  }, [a, i]);
  const vt = x.n + (x.n === 1 ? ' vote' : ' votes') + (x.mine ? ' · incl. yours' : '');
  return (
    <Animated.View style={{ opacity: a, transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }] }}>
      <Pressable onPress={onPress} hitSlop={4} accessibilityLabel={`${x.w}, ${vt}. ${x.mine ? 'Tap to take yours away' : 'Tap to add yours'}`}>
        <Text
          style={{
            fontFamily: F.bold,
            fontSize: Math.round(15 + 25 * x.t),
            opacity: 0.6 + 0.4 * x.t,
            color: hl ? t.pop : x.mine ? t.pop : t.ink,
            textShadowColor: hl ? 'rgba(255,99,173,0.6)' : 'transparent',
            textShadowRadius: hl ? 10 : 0,
            paddingHorizontal: 5,
          }}>
          {x.w}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  cloud: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', rowGap: 2 },
  none: { fontFamily: F.regular, fontSize: 13, textAlign: 'center', marginVertical: 8 },
  sugs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  sug: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  in: { height: 40, borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, fontFamily: F.regular, fontSize: 15 },
});
