import { SymbolView } from 'expo-symbols';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Avatar } from '@/components/bits';
import { Press } from '@/components/press';
import * as api from '@/lib/api';
import { ease, tick } from '@/lib/motion';
import { S, acct, me, useSel, type Comment } from '@/lib/store';
import { F } from '@/lib/theme';
import { nav } from '@/lib/ui';
import { daysAgo } from '@/lib/util';

// The comments under a review, wherever it is (Listen's sheet, a card on the home page, the Song of the Day). Each hangs off its writer's
// picture: their name with what they said just under it, together as tall as the picture; then how long ago, Reply, and how many
// replies there are, which open up under it three at first.
// fill: they've a space of their own to fill (Listen's sheet), so the list scrolls and the box to write in stays put along the bottom.

// how many replies a thread shows when it's opened, and how many more each time after that
const FIRST = 3,
  MORE = 10;

export function Comments({ r, fill }: { r: { id: number }; fill?: boolean }) {
  useSel(() => (S.comments[r.id] || []).map((c) => c.id).join() + '|' + S.repOK + '|' + S.user);
  const all = S.comments[r.id] || [];
  const [txt, setTxt] = useState(S.draft[r.id] || '');
  const [busy, setBusy] = useState(false);
  // who you're replying to, and the threads that are open (how many replies each is showing)
  const [to, setTo] = useState<Comment | null>(null);
  const [open, setOpen] = useState<Record<number, number>>({});
  const box = useRef<ComponentRef<typeof TextInput>>(null);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  // the reply you've just posted is brought into view, if it's landed further down than the list is showing
  const [fresh, setFresh] = useState(0);
  const frame = useRef<ComponentRef<typeof View>>(null);
  const down = useRef(0);
  const bring = (v: ComponentRef<typeof View> | null) => {
    if (!v || !fill) return;
    setTimeout(
      () =>
        frame.current?.measureInWindow((_x, top, _w, tall) =>
          v.measureInWindow((_x2, y, _w2, h) => {
            const past = y + h + 14 - (top + tall);
            if (past > 0) list.current?.scrollTo({ y: down.current + past, animated: true });
            setFresh(0);
          }),
        ),
      320,
    );
  };

  const post = async () => {
    const v = txt.trim();
    if (!v || busy) return;
    setBusy(true);
    // (a reply to a reply goes in the same thread, so it says who it's to)
    const body = ((to?.pid ? '@' + to.user + ' ' : '') + v).slice(0, 300);
    const under = to ? to.pid || to.id : null;
    const res = await api.addComment(r.id, body, under);
    setBusy(false);
    if (res.error) return;
    setTxt('');
    S.draft[r.id] = '';
    setTo(null);
    if (under) {
      setOpen((x) => ({ ...x, [under]: 999 }));
      setFresh(res.id || 0);
    }
    else if (fill) setTimeout(() => list.current?.scrollToEnd({ animated: true }), 80);
  };
  const reply = (c: Comment) => {
    tick();
    setTo(c);
    box.current?.focus();
  };
  const show = (id: number, n: number) => {
    ease(220);
    setOpen((x) => ({ ...x, [id]: n }));
  };
  const drop = (c: Comment, n: number) => {
    if (!n) return void api.delComment(c.id, r.id);
    Alert.alert('Delete this comment?', n === 1 ? 'The reply to it goes too.' : `The ${n} replies to it go too.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => api.delComment(c.id, r.id) },
    ]);
  };

  const rows = all
    .filter((c) => !c.pid || !all.some((p) => p.id === c.pid))
    .map((c) => {
      const under = all.filter((x) => x.pid === c.id),
        n = under.length,
        k = Math.min(n, open[c.id] || 0);
      return (
        <Row key={c.id} c={c} onReply={S.repOK && S.user ? reply : undefined} onDelete={() => drop(c, n)}>
          {n ? (
            <View style={st.thread}>
              {under.slice(0, k).map((x) => (
                <Row key={x.id} c={x} small at={x.id === fresh ? bring : undefined} onReply={S.repOK && S.user ? reply : undefined} onDelete={() => drop(x, 0)} />
              ))}
              <View style={st.more}>
                <View style={st.dash} />
                {k ? (
                  <>
                    {k < n ? <Fold label="Show more" icon="chevron.down" onPress={() => show(c.id, k + MORE)} /> : null}
                    <Fold label="Close" icon="chevron.up" onPress={() => show(c.id, 0)} />
                  </>
                ) : (
                  <Fold label={n === 1 ? '1 reply' : `${n} replies`} icon="chevron.down" onPress={() => show(c.id, FIRST)} />
                )}
              </View>
            </View>
          ) : null}
        </Row>
      );
    });

  const form = (
    <View style={[st.form, fill && st.formFill]}>
      <Avatar a={me()} size={30} />
      <View style={st.box}>
        <TextInput
          ref={box}
          value={txt}
          onChangeText={(x) => {
            setTxt(x);
            S.draft[r.id] = x;
          }}
          // (put down with nothing written, it goes back to being a comment of its own)
          onBlur={() => !txt.trim() && setTo(null)}
          placeholder={to ? `Reply to ${to.user}` : 'Add a comment'}
          placeholderTextColor="rgba(255,255,255,0.45)"
          maxLength={to?.pid ? 298 - to.user.length : 300}
          style={st.input}
          keyboardAppearance="dark"
          returnKeyType="send"
          submitBehavior="submit"
          onSubmitEditing={post}
        />
        {to ? (
          <Pressable onPress={() => setTo(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Stop replying to ${to.user}`}>
            <SymbolView name="xmark" size={10} weight="light" tintColor="rgba(255,255,255,0.7)" />
          </Pressable>
        ) : null}
      </View>
      {txt.trim() ? (
        <Press onPress={post} give={0.9} hitSlop={6} accessibilityLabel="Post" style={[st.send, busy && { opacity: 0.45 }]}>
          <SymbolView name="arrow.up" size={14} weight="light" tintColor="#fff" />
        </Press>
      ) : null}
    </View>
  );

  if (!fill)
    return (
      <View style={{ gap: 14 }}>
        {rows}
        {form}
      </View>
    );
  return (
    <View style={{ flex: 1 }}>
      <View ref={frame} style={{ flex: 1 }} collapsable={false}>
        <ScrollView
          ref={list}
          onScroll={(e) => (down.current = e.nativeEvent.contentOffset.y)}
          scrollEventThrottle={32}
          style={{ flex: 1 }}
          contentContainerStyle={st.list}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {rows.length ? rows : <Text style={st.none}>No comments yet. Be the first.</Text>}
        </ScrollView>
      </View>
      {form}
    </View>
  );
}

// one comment (small: a reply), and what goes under it
function Row({
  c,
  small,
  at: put,
  onReply,
  onDelete,
  children,
}: {
  c: Comment;
  small?: boolean;
  // told once it's on the page
  at?: (v: ComponentRef<typeof View> | null) => void;
  onReply?: (c: Comment) => void;
  onDelete: () => void;
  children?: ReactNode;
}) {
  const who = () => nav.user(c.user, S.user);
  const size = small ? 30 : 36;
  // who a reply to a reply is to
  const at = c.pid ? S.accts.filter((a) => c.text.startsWith('@' + a.name + ' ')).sort((a, b) => b.name.length - a.name.length)[0] : undefined;
  return (
    <View ref={put} collapsable={false} style={{ flexDirection: 'row', gap: 10 }}>
      <Pressable onPress={who} accessibilityRole="button" accessibilityLabel={`${c.user}’s profile`} style={{ width: size, height: size }}>
        <Avatar a={acct(c.user)} size={size} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <Text style={small ? st.nameS : st.name} numberOfLines={1} onPress={who} suppressHighlighting>
          {c.user}
        </Text>
        <Text style={small ? st.textS : st.text}>
          {at ? <Text style={st.at}>@{at.name}</Text> : null}
          {at ? c.text.slice(at.name.length + 1) : c.text}
        </Text>
        <View style={st.under}>
          <Text style={st.meta}>{daysAgo(c.date)}</Text>
          {onReply ? (
            <Pressable onPress={() => onReply(c)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Reply to ${c.user}`}>
              <Text style={[st.meta, st.act]}>Reply</Text>
            </Pressable>
          ) : null}
          {c.user === S.user ? (
            <Pressable onPress={onDelete} hitSlop={10} accessibilityRole="button" accessibilityLabel="Delete your comment">
              <Text style={st.meta}>Delete</Text>
            </Pressable>
          ) : null}
        </View>
        {children}
      </View>
    </View>
  );
}

function Fold({ label, icon, onPress }: { label: string; icon: 'chevron.down' | 'chevron.up'; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" style={({ pressed }) => [st.fold, pressed && { opacity: 0.5 }]}>
      <Text style={[st.meta, st.act]}>{label}</Text>
      <SymbolView name={icon} size={8} weight="light" tintColor="rgba(255,255,255,0.72)" />
    </Pressable>
  );
}

const st = StyleSheet.create({
  list: { paddingTop: 6, paddingBottom: 14, gap: 18 },
  none: { fontFamily: F.regular, fontSize: 13.5, color: 'rgba(255,255,255,0.6)', textAlign: 'center', marginTop: 30 },
  // a name and one line of what they said: 16 + 20, as tall as the picture (36). A reply's: 13 + 17 (30)
  name: { fontFamily: F.semibold, fontSize: 13, lineHeight: 16, color: 'rgba(255,255,255,0.66)' },
  text: { fontFamily: F.regular, fontSize: 14.5, lineHeight: 20, color: '#fff' },
  nameS: { fontFamily: F.semibold, fontSize: 11.5, lineHeight: 13, color: 'rgba(255,255,255,0.66)' },
  textS: { fontFamily: F.regular, fontSize: 13.5, lineHeight: 17, color: '#fff' },
  at: { fontFamily: F.semibold, color: '#ff8fc4' },
  under: { flexDirection: 'row', alignItems: 'center', gap: 20, marginTop: 5 },
  meta: { fontFamily: F.regular, fontSize: 12, lineHeight: 15, color: 'rgba(255,255,255,0.55)' },
  act: { fontFamily: F.medium, color: 'rgba(255,255,255,0.72)' },
  thread: { marginTop: 11, gap: 13 },
  more: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  dash: { width: 20, height: StyleSheet.hairlineWidth * 2, marginRight: -8, backgroundColor: 'rgba(255,255,255,0.3)' },
  fold: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  form: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  formFill: { paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.14)' },
  box: { flex: 1, height: 36, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: 'rgba(255,255,255,0.2)', paddingLeft: 13, paddingRight: 13, flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, height: '100%', padding: 0, color: '#fff', fontFamily: F.regular, fontSize: 14 },
  send: { width: 32, height: 32, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: '#ff63ad', alignItems: 'center', justifyContent: 'center' },
});
