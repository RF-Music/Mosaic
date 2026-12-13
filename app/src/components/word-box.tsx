import { useEffect, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';

import { cleanWord, dictLook, dictRoot, dictShort, DWORD, type Look, type Sense } from '@/lib/dict';
import { F, useTheme } from '@/lib/theme';

// Tap a word in a review and a small box says what it means (as on the website, where a long press or a click does it). Any word
// inside a meaning can be tapped too, for a short meaning of its own tucked under its line.

let open: { word: string; orig: string } | null = null;
let v = 0;
const subs = new Set<() => void>();
export function openWord(orig: string) {
  const word = cleanWord(orig);
  if (!word) return;
  open = { word, orig };
  v++;
  subs.forEach((f) => f());
}
function close() {
  open = null;
  v++;
  subs.forEach((f) => f());
}

// a piece of text whose words can each be tapped for their meaning
export function WordText({ text, style, lines, words = true }: { text: string; style?: StyleProp<TextStyle>; lines?: number; words?: boolean }) {
  if (!words) return <Text style={style} numberOfLines={lines}>{text}</Text>;
  const parts: { w: boolean; t: string }[] = [];
  let last = 0,
    m: RegExpExecArray | null;
  const re = new RegExp(DWORD.source, 'gu');
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ w: false, t: text.slice(last, m.index) });
    parts.push({ w: true, t: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ w: false, t: text.slice(last) });
  return (
    <Text style={style} numberOfLines={lines}>
      {parts.map((p, i) =>
        p.w ? (
          <Text key={i} onPress={() => openWord(p.t)} suppressHighlighting={false}>
            {p.t}
          </Text>
        ) : (
          p.t
        ),
      )}
    </Text>
  );
}

export function WordBoxHost() {
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => {
        subs.delete(f);
      };
    },
    () => v,
  );
  if (!open) return null;
  return <WordBox key={open.word + v} word={open.word} orig={open.orig} />;
}

function WordBox({ word, orig }: { word: string; orig: string }) {
  const { t } = useTheme();
  const [look, setLook] = useState<Look | null>(null);
  const [root, setRoot] = useState<{ w: string; s: Sense } | null>(null);
  const [sub, setSub] = useState<{ i: number; w: string; t: string | null } | null>(null);
  useEffect(() => {
    let live = true;
    dictLook(word, orig).then((l) => {
      if (!live) return;
      setLook(l);
      if (l.senses && !l.ai)
        dictRoot(word).then((r) => {
          if (live && r) setRoot(r);
        });
    });
    return () => {
      live = false;
    };
  }, [word, orig]);

  const tapInner = (i: number, w: string) => {
    if (sub && sub.i === i && sub.w === w) {
      setSub(null);
      return;
    }
    setSub({ i, w, t: null });
    dictShort(cleanWord(w), w).then((x) => setSub((c) => (c && c.i === i && c.w === w ? { ...c, t: x || 'No short meaning found.' } : c)));
  };
  // the words of a meaning, each one tappable
  const inner = (txt: string, i: number) => {
    const parts: { w: boolean; t: string }[] = [];
    let last = 0,
      m: RegExpExecArray | null;
    const re = new RegExp(DWORD.source, 'gu');
    while ((m = re.exec(txt))) {
      if (m.index > last) parts.push({ w: false, t: txt.slice(last, m.index) });
      parts.push({ w: true, t: m[0] });
      last = m.index + m[0].length;
    }
    if (last < txt.length) parts.push({ w: false, t: txt.slice(last) });
    return (
      <View key={'d' + i}>
        <Text style={[s.def, { color: t.ink }]}>
          {parts.map((p, k) =>
            p.w ? (
              <Text
                key={k}
                onPress={() => tapInner(i, p.t)}
                style={sub && sub.i === i && sub.w === p.t ? { textDecorationLine: 'underline', color: t.pop } : undefined}>
                {p.t}
              </Text>
            ) : (
              p.t
            ),
          )}
        </Text>
        {sub && sub.i === i ? (
          <Text style={[s.sub, { color: sub.t ? t.soft : t.faint, borderLeftColor: t.line }]}>{sub.t || '…'}</Text>
        ) : null}
      </View>
    );
  };

  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <Pressable style={s.back} onPress={close}>
        <Pressable style={[s.box, { backgroundColor: t.surface, borderColor: t.line }]} onPress={() => {}}>
          <View style={s.head}>
            <Text style={[s.word, { color: t.ink }]}>{orig.replace(/^[-'’]+|[-'’]+$/g, '')}</Text>
            <Pressable onPress={close} hitSlop={10} accessibilityLabel="Close">
              <Text style={{ fontSize: 22, color: t.soft }}>×</Text>
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: 380 }}>
            {!look ? (
              <View style={{ paddingVertical: 14, alignItems: 'flex-start' }}>
                <ActivityIndicator color={t.soft} />
              </View>
            ) : look.err ? (
              <Text style={[s.na, { color: t.soft }]}>Couldn’t look that up just now.</Text>
            ) : look.senses ? (
              <>
                {look.ph ? <Text style={[s.ph, { color: t.soft }]}>{look.ph}</Text> : null}
                {look.senses.map((x, i) => (
                  <View key={i} style={{ marginTop: 8 }}>
                    {x.p ? <Text style={[s.pos, { color: t.soft }]}>{x.p}</Text> : null}
                    {inner(x.t, i)}
                  </View>
                ))}
                {root ? (
                  <View style={[s.root, { borderTopColor: t.line }]}>
                    <Text style={[s.pos, { color: t.soft }]}>
                      From <Text style={{ fontFamily: F.bold, color: t.ink }}>{root.w}</Text>
                    </Text>
                    {root.s.p ? <Text style={[s.pos, { color: t.soft, marginTop: 4 }]}>{root.s.p}</Text> : null}
                    {inner(root.s.t, 99)}
                  </View>
                ) : null}
                <Text onPress={() => Linking.openURL('https://en.wiktionary.org/wiki/' + encodeURIComponent(word))} style={[s.src, { color: t.soft }]}>
                  More on Wiktionary ↗
                </Text>
              </>
            ) : look.wiki ? (
              <>
                {inner(look.wiki.d, 0)}
                {look.wiki.u ? (
                  <Text onPress={() => Linking.openURL(look.wiki!.u)} style={[s.src, { color: t.soft }]}>
                    More on Wikipedia ↗
                  </Text>
                ) : null}
              </>
            ) : (
              <>
                <Text style={[s.na, { color: t.soft }]}>No definition found.</Text>
                <Text onPress={() => Linking.openURL('https://en.wiktionary.org/wiki/' + encodeURIComponent(word))} style={[s.src, { color: t.soft }]}>
                  Search Wiktionary ↗
                </Text>
              </>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  back: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: 24 },
  box: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, padding: 18, maxWidth: 420, alignSelf: 'center', width: '100%' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  word: { fontFamily: F.bold, fontSize: 20 },
  ph: { fontFamily: F.regular, fontSize: 13, marginTop: 2 },
  pos: { fontFamily: F.medium, fontSize: 12, fontStyle: 'italic' },
  def: { fontFamily: F.regular, fontSize: 15, lineHeight: 21, marginTop: 2 },
  sub: { fontFamily: F.regular, fontSize: 13, lineHeight: 18, marginTop: 4, paddingLeft: 10, borderLeftWidth: 2 },
  root: { marginTop: 14, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  src: { fontFamily: F.medium, fontSize: 12.5, marginTop: 14 },
  na: { fontFamily: F.regular, fontSize: 14, marginTop: 6 },
});
