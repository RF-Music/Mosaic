import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, BackLink, StarBar } from '@/components/bits';
import { useChrome } from '@/components/page';
import { Press } from '@/components/press';
import { TOP_H } from '@/components/top-bar';
import * as api from '@/lib/api';
import { ease, tick } from '@/lib/motion';
import { ANON, S, acct, dmAll, dmThreads, isFol, revOf, revSong, useStore, type Msg } from '@/lib/store';
import { F, useTheme, type Theme } from '@/lib/theme';
import { UI, nav, uiEmit } from '@/lib/ui';

// Messages, as on the website: text, and reviews shared from a review's share tray (each lands in your chat with that person). New
// messages arrive live, with a quiet check as a backstop; opening a chat marks it read and the sender sees "Seen".
export default function MessagesScreen() {
  const { t } = useTheme();
  useStore();
  const p = useLocalSearchParams<{ with?: string }>();
  const [w, setW] = useState<string | null>(p.with && acct(p.with) ? String(p.with) : null);
  const [neu, setNeu] = useState(false);

  // while you're here the backstop check runs often; in a chat the bottom bar steps aside for the message box
  useEffect(() => {
    api.DMWATCH.on = true;
    return () => {
      api.DMWATCH.on = false;
      api.DMWATCH.with = null;
      UI.noBar = false;
      uiEmit();
    };
  }, []);
  useEffect(() => {
    api.DMWATCH.with = w;
    UI.noBar = !!w;
    uiEmit();
    if (w) api.dmRead(w);
  }, [w]);
  // new messages in the open chat are read straight away
  useEffect(() => {
    if (w && S.dm.some((x) => x.from === w && x.to === S.user && !x.read)) api.dmRead(w);
  });

  if (w) return <Chat t={t} w={w} onBack={() => setW(null)} />;
  return neu ? <People t={t} onPick={(n) => (setNeu(false), setW(n))} onCancel={() => setNeu(false)} /> : <List t={t} onOpen={setW} onNew={() => setNeu(true)} />;
}

/* ---------- times: "now", "5m", "3h", "Tue", "12 Nov"; in a chat, day breaks ("Today", "Yesterday", "Tuesday") and 24-hour times ---------- */
function dmDay(t: number) {
  const d = new Date(t);
  return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
}
function dmClock(t: number) {
  try {
    return new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}
function dmDayLabel(t: number) {
  const d = new Date(t),
    n = new Date(),
    y = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1);
  if (dmDay(t) === dmDay(n.getTime())) return 'Today';
  if (dmDay(t) === dmDay(y.getTime())) return 'Yesterday';
  const o: Intl.DateTimeFormatOptions =
    n.getTime() - d.getTime() < 6 * 864e5 ? { weekday: 'long' } : d.getFullYear() === n.getFullYear() ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' };
  try {
    return d.toLocaleDateString('en-GB', o);
  } catch {
    return d.toDateString();
  }
}
function dmAgo(t: number) {
  const g = Date.now() - t;
  if (g < 6e4) return 'now';
  if (g < 36e5) return Math.floor(g / 6e4) + 'm';
  if (g < 864e5) return Math.floor(g / 36e5) + 'h';
  const d = new Date(t),
    n = new Date(),
    o: Intl.DateTimeFormatOptions = g < 6 * 864e5 ? { weekday: 'short' } : d.getFullYear() === n.getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: '2-digit' };
  try {
    return d.toLocaleDateString('en-GB', o);
  } catch {
    return '';
  }
}

// a row as you press it
const lit = (t: Theme) => ({ backgroundColor: t.dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)' });

function List({ t, onOpen, onNew }: { t: Theme; onOpen: (u: string) => void; onNew: () => void }) {
  const c = useChrome();
  const th = dmThreads();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingTop: c.top, paddingBottom: c.bottom, paddingHorizontal: 14 }}>
      <BackLink />
      <View style={st.head}>
        <Text style={[st.h, { color: t.ink }]}>Messages</Text>
        <Press onPress={onNew} hitSlop={8} accessibilityLabel="New message" style={[st.round, { borderColor: t.line }]}>
          <SymbolView name="square.and.pencil" size={16} weight="light" tintColor={t.ink} />
        </Press>
      </View>
      {!th.length ? (
        <View style={st.empty}>
          <SymbolView name="bubble.left.and.bubble.right" size={42} weight="ultraLight" tintColor={t.soft} />
          <Text style={[st.emptyH, { color: t.ink }]}>Your messages</Text>
          <Text style={[st.meta, { color: t.soft, textAlign: 'center' }]}>Chat with anyone on Mosaic, and send them reviews from any review’s share button.</Text>
          <Press onPress={onNew} give={0.95} style={[st.newBtn, { backgroundColor: t.accent }]}>
            <Text style={{ fontFamily: F.semibold, fontSize: 13, color: t.accentInk }}>New message</Text>
          </Press>
        </View>
      ) : (
        th.map((x) => {
          const m = x.last,
            mine = m.from === S.user,
            r = m.rid != null ? revOf(m.rid) : null;
          const pv = m.fail
            ? 'Couldn’t send'
            : m.pend
              ? 'Sending…'
              : m.rid != null
                ? (mine ? 'You shared ' : 'Shared ') + (r ? '“' + r.title + '”' : 'a review')
                : (mine ? 'You: ' : '') + m.body.replace(/\s+/g, ' ');
          return (
            <Pressable key={x.u} onPress={() => onOpen(x.u)} style={({ pressed }) => [st.row, { borderColor: t.line }, pressed && lit(t)]}>
              <Avatar a={acct(x.u)} size={46} />
              <View style={{ flex: 1 }}>
                <Text style={[st.name, { color: t.ink }]}>{x.u}</Text>
                <Text style={[st.meta, { color: x.un ? t.ink : t.soft, fontFamily: x.un ? F.semibold : F.regular }]} numberOfLines={1}>
                  {pv}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Text style={[st.meta, { color: t.soft }]}>{dmAgo(m.t)}</Text>
                {x.un ? (
                  <View style={[st.un, { backgroundColor: t.pop }]}>
                    <Text style={st.unT}>{x.un > 9 ? '9+' : x.un}</Text>
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })
      )}
    </ScrollView>
  );
}

// who you can message: people you follow or who follow you first, then everyone else
function People({ t, onPick, onCancel }: { t: Theme; onPick: (n: string) => void; onCancel: () => void }) {
  const c = useChrome();
  const [q, setQ] = useState('');
  const me = S.accts.find((a) => a.name === S.user);
  const l = useMemo(() => {
    const fol = (me?.following || []).filter((n) => acct(n)),
      fb = S.accts.filter((x) => x.name !== S.user && x.following.includes(S.user!)).map((x) => x.name);
    let all: string[] = [];
    fol.concat(fb).forEach((n) => {
      if (n !== S.user && !all.includes(n)) all.push(n);
    });
    S.accts.forEach((a) => {
      if (a.name !== S.user && !all.includes(a.name)) all.push(a.name);
    });
    const v = q.trim().toLowerCase();
    if (v) all = all.filter((n) => n.toLowerCase().includes(v)).sort((a, b) => +!!a.toLowerCase().indexOf(v) - +!!b.toLowerCase().indexOf(v));
    return all.slice(0, 40);
  }, [q, me]);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingTop: c.top, paddingBottom: c.bottom, paddingHorizontal: 14 }} keyboardShouldPersistTaps="handled">
      <View style={st.head}>
        <Text style={[st.h, { color: t.ink }]}>New message</Text>
        <Pressable onPress={onCancel} hitSlop={8} accessibilityLabel="Cancel new message">
          <Text style={{ fontSize: 24, color: t.soft }}>×</Text>
        </Pressable>
      </View>
      <View style={[st.to, { borderColor: t.line }]}>
        <Text style={{ fontFamily: F.semibold, fontSize: 14, color: t.soft }}>To</Text>
        <TextInput value={q} onChangeText={setQ} placeholder="Search people" placeholderTextColor={t.faint} autoFocus autoCapitalize="none" autoCorrect={false} keyboardAppearance={t.dark ? 'dark' : 'light'} style={{ flex: 1, fontFamily: F.regular, fontSize: 15, color: t.ink, height: '100%' }} />
      </View>
      {!l.length ? (
        <Text style={[st.meta, { color: t.soft, marginTop: 12 }]}>{q ? `No one called “${q}”.` : 'No one to message yet.'}</Text>
      ) : (
        l.map((n) => {
          const a = acct(n),
            f = isFol(n),
            b = !!a && a.following.includes(S.user!);
          return (
            <Pressable key={n} onPress={() => onPick(n)} style={({ pressed }) => [st.row, { borderColor: t.line }, pressed && lit(t)]}>
              <Avatar a={a} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={[st.name, { color: t.ink }]}>{n}</Text>
                {f || b ? <Text style={[st.meta, { color: t.soft }]}>{f && b ? 'You follow each other' : f ? 'You follow them' : 'Follows you'}</Text> : null}
              </View>
            </Pressable>
          );
        })
      )}
    </ScrollView>
  );
}

// what you'd started typing to each person, kept while the app is open
const DRAFT: Record<string, string> = {};

// one chat: day breaks, runs of messages grouped (same person, a few minutes apart), their picture by each run, and "Seen"
function Chat({ t, w, onBack }: { t: Theme; w: string; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const sc = useRef<ComponentRef<typeof ScrollView>>(null);
  const [txt, setTxt0] = useState(DRAFT[w] || '');
  const setTxt = (v: string) => {
    DRAFT[w] = v;
    setTxt0(v);
  };
  const [sel, setSel] = useState<string | null>(null);
  const ua = acct(w);
  const l = dmAll().filter((x) => (x.from === w && x.to === S.user) || (x.from === S.user && x.to === w));
  const send = () => {
    const v = txt.trim();
    if (!v) return;
    tick();
    setTxt('');
    ease(240);
    near.current = true;
    api.dmSend(w, v, null);
  };
  // it opens at the latest message; from then on it glides down to each new one, unless you've scrolled up to read (near: whether
  // you're at the bottom)
  const [born] = useState(() => Date.now());
  const near = useRef(true);
  const toEnd = () => {
    if (near.current) sc.current?.scrollToEnd({ animated: Date.now() - born > 600 });
  };

  const blocks: React.ReactNode[] = [];
  let day = '',
    g: { mine: boolean; t: number; items: Msg[] } | null = null;
  const flush = () => {
    if (!g) return;
    const gg = g;
    blocks.push(
      <View key={'g' + gg.items[0].id} style={[st.run, gg.mine ? { alignSelf: 'flex-end', alignItems: 'flex-end' } : { alignSelf: 'flex-start' }]}>
        {!gg.mine ? <Avatar a={ua} size={22} style={{ marginRight: 6, alignSelf: 'flex-end' }} /> : null}
        <View style={{ gap: 3, alignItems: gg.mine ? 'flex-end' : 'flex-start', maxWidth: '82%' }}>
          {gg.items.map((x) => (
            <Bubble key={String(x.id)} t={t} x={x} mine={gg.mine} sel={sel === String(x.id)} onSel={() => (ease(200), setSel((s) => (s === String(x.id) ? null : String(x.id))))} />
          ))}
        </View>
      </View>,
    );
    g = null;
  };
  l.forEach((x) => {
    const k = dmDay(x.t),
      mine = x.from === S.user;
    if (k !== day) {
      flush();
      blocks.push(
        <Text key={'d' + k} style={[st.day, { color: t.soft }]}>
          {dmDayLabel(x.t)}
        </Text>,
      );
      day = k;
    }
    if (!g || g.mine !== mine || x.t - g.t > 3e5) {
      flush();
      g = { mine, t: x.t, items: [] };
    }
    g.t = x.t;
    g.items.push(x);
  });
  flush();
  const z = l[l.length - 1];

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.bg }} keyboardVerticalOffset={0}>
      <View style={[st.chatHead, { paddingTop: insets.top + TOP_H + 4, borderColor: t.line }]}>
        <Pressable onPress={onBack} hitSlop={10} accessibilityLabel="Back to your messages">
          <SymbolView name="chevron.left" size={18} weight="semibold" tintColor={t.ink} />
        </Pressable>
        <Pressable onPress={() => nav.user(w, S.user)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Avatar a={ua} size={30} />
          <Text style={[st.name, { color: t.ink }]}>{w}</Text>
        </Pressable>
      </View>
      <ScrollView
        ref={sc}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 14, gap: 8 }}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        onScroll={(e) => {
          const { contentOffset: o, layoutMeasurement: m, contentSize: z0 } = e.nativeEvent;
          near.current = o.y + m.height > z0.height - 90;
        }}
        scrollEventThrottle={32}
        // (a new message, or the keyboard coming up)
        onContentSizeChange={toEnd}
        onLayout={toEnd}>
        {!l.length ? (
          <View style={st.empty}>
            <Avatar a={ua} size={64} />
            <Text style={[st.emptyH, { color: t.ink }]}>{w}</Text>
            <Text style={[st.meta, { color: t.soft, textAlign: 'center' }]}>No messages yet. Say hi, or send them a review from its share button.</Text>
          </View>
        ) : (
          blocks
        )}
        {z && z.from === S.user && !z.fail ? <Text style={[st.seen, { color: t.soft }]}>{z.pend ? 'Sending…' : z.read ? 'Seen' : 'Sent'}</Text> : null}
      </ScrollView>
      <View style={[st.box, { paddingBottom: insets.bottom + 8, borderColor: t.line, backgroundColor: t.bg }]}>
        <TextInput
          value={txt}
          onChangeText={setTxt}
          placeholder={`Message ${w}…`}
          placeholderTextColor={t.faint}
          multiline
          maxLength={1000}
          keyboardAppearance={t.dark ? 'dark' : 'light'}
          style={[st.in, { color: t.ink, borderColor: t.line }]}
        />
        <Press onPress={send} disabled={!txt.trim()} style={[st.send, { backgroundColor: txt.trim() ? t.pop : t.sunk }]} accessibilityLabel="Send">
          <SymbolView name="arrow.up" size={16} weight="bold" tintColor={txt.trim() ? '#2a0a1c' : t.faint} />
        </Press>
      </View>
    </KeyboardAvoidingView>
  );
}

function Bubble({ t, x, mine, sel, onSel }: { t: Theme; x: Msg; mine: boolean; sel: boolean; onSel: () => void }) {
  const r = x.rid != null ? revOf(x.rid) : null;
  const bg = mine ? t.pop : t.dark ? '#25242a' : '#e9e8e2';
  const fg = mine ? '#2a0a1c' : t.ink;
  return (
    <Pressable onPress={onSel} style={{ opacity: x.pend ? 0.6 : 1, alignItems: mine ? 'flex-end' : 'flex-start' }}>
      {x.rid != null ? (
        r ? (
          <Pressable onPress={() => nav.song(revSong(r))} style={[st.rv, { borderColor: t.line, backgroundColor: t.surface }]} accessibilityLabel={`${r.anon ? 'An anonymous' : r.user + '’s'} review of ${r.title} by ${r.artist}`}>
            {r.art ? <Image source={{ uri: r.art }} style={{ width: 54, height: 54, borderRadius: 6 }} /> : null}
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 14, color: t.ink }} numberOfLines={1}>
                {r.title}
              </Text>
              <Text style={{ fontFamily: F.regular, fontSize: 12.5, color: t.soft }} numberOfLines={1}>
                {r.artist}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 }}>
                <StarBar value={r.rating} width={64} label={`${r.rating} out of 5 stars`} />
                <Text style={{ flexShrink: 1, fontFamily: F.regular, fontSize: 12, color: t.soft }} numberOfLines={1}>
                  · {r.anon ? ANON : r.user}
                </Text>
              </View>
              {r.text ? (
                <Text style={{ fontFamily: F.regular, fontSize: 12.5, color: t.ink, marginTop: 2 }} numberOfLines={2}>
                  “{r.text}”
                </Text>
              ) : null}
            </View>
          </Pressable>
        ) : (
          <View style={[st.bub, { backgroundColor: bg }]}>
            <Text style={{ fontFamily: F.regular, fontSize: 14, color: fg, fontStyle: 'italic' }}>This review was deleted.</Text>
          </View>
        )
      ) : (
        <View style={[st.bub, { backgroundColor: bg }]}>
          <MsgText text={x.body} color={fg} />
        </View>
      )}
      {x.fail ? (
        <Text onPress={() => api.dmRetry(x)} style={{ fontFamily: F.semibold, fontSize: 12, color: t.bad, marginTop: 3 }}>
          Couldn’t send. Tap to retry
        </Text>
      ) : sel ? (
        <Text style={{ fontFamily: F.regular, fontSize: 11.5, color: t.soft, marginTop: 3 }}>
          {dmClock(x.t)}
          {mine && !x.pend ? (
            <Text
              onPress={() =>
                Alert.alert('Unsend this message?', 'It’ll disappear for both of you.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Unsend', style: 'destructive', onPress: () => api.dmUnsend(x) },
                ])
              }
              style={{ fontFamily: F.semibold, color: t.ink }}>
              {' · Unsend'}
            </Text>
          ) : null}
        </Text>
      ) : null}
    </Pressable>
  );
}

// message text: links tappable, line breaks kept
function MsgText({ text, color }: { text: string; color: string }) {
  const parts: { u?: string; t: string }[] = [];
  const re = /https?:\/\/[^\s<>"']+/g;
  let i = 0,
    m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const u = m[0].replace(/[.,:;!?)\]]+$/, '');
    parts.push({ t: text.slice(i, m.index) });
    parts.push({ u, t: u });
    i = m.index + u.length;
    re.lastIndex = i;
  }
  parts.push({ t: text.slice(i) });
  return (
    <Text style={{ fontFamily: F.regular, fontSize: 15, lineHeight: 20, color }}>
      {parts.map((p, k) =>
        p.u ? (
          <Text key={k} onPress={() => Linking.openURL(p.u!).catch(() => {})} style={{ textDecorationLine: 'underline' }}>
            {p.t}
          </Text>
        ) : (
          p.t
        ),
      )}
    </Text>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  h: { fontFamily: F.bold, fontSize: 24 },
  round: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  name: { fontFamily: F.semibold, fontSize: 15 },
  meta: { fontFamily: F.regular, fontSize: 13, marginTop: 2 },
  un: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  unT: { fontFamily: F.bold, fontSize: 10.5, color: '#2a0a1c' },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 50, paddingHorizontal: 30 },
  emptyH: { fontFamily: F.bold, fontSize: 17, marginTop: 6 },
  newBtn: { marginTop: 10, paddingHorizontal: 16, height: 34, borderRadius: 17, justifyContent: 'center' },
  to: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 42, borderRadius: 21, borderWidth: 1, paddingHorizontal: 14, marginBottom: 8 },
  chatHead: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  run: { flexDirection: 'row' },
  day: { fontFamily: F.medium, fontSize: 12, textAlign: 'center', marginVertical: 8 },
  bub: { borderRadius: 18, paddingHorizontal: 13, paddingVertical: 8 },
  rv: { flexDirection: 'row', gap: 10, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 8, width: 260 },
  seen: { fontFamily: F.medium, fontSize: 11.5, alignSelf: 'flex-end', marginTop: 2 },
  box: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
  in: { flex: 1, minHeight: 40, maxHeight: 130, borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, fontFamily: F.regular, fontSize: 15 },
  send: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', marginBottom: 1 },
});
