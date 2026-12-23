import { useEffect } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, Ico } from '@/components/bits';
import { Glass } from '@/components/glass';
import { usePresence } from '@/components/press';
import { PushRow } from '@/components/push-row';
import { TOP_H } from '@/components/top-bar';
import * as api from '@/lib/api';
import { S, acct, me, revOf, revSong, useStore, type Note } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { UI, nav, uiEmit, useUISel } from '@/lib/ui';

// The bell's notifications: likes, comments, follows, and your logs being tiled into someone's
// mosaic (who tiled stays private). It springs out of the bell, and opening it marks them read; tapping one goes to the review.
export function NotesPop() {
  const insets = useSafeAreaInsets();
  const open = useUISel(() => UI.bell);
  const { here, a } = usePresence(open);
  if (!here) return null;
  const close = () => {
    UI.bell = false;
    uiEmit();
  };
  return (
    <>
      {open ? <Pressable style={[StyleSheet.absoluteFill, { zIndex: 46 }]} onPress={close} /> : null}
      <Animated.View
        pointerEvents={open ? 'auto' : 'none'}
        style={[
          s.pop,
          {
            top: insets.top + TOP_H + 4,
            transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [-22, 0] }) }, { scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.08, 1] }) }],
          },
        ]}>
        <Notes close={close} />
      </Animated.View>
    </>
  );
}

function Notes({ close }: { close: () => void }) {
  const { t } = useTheme();
  useStore();
  const notes = me()?.notes || [];
  useEffect(() => {
    if (!(me()?.notes || []).some((n) => !n.read)) return;
    // (a moment after it's opened: marking them redraws it, and it's still springing open)
    let done = false;
    const mark = () => {
      if (!done) api.markRead();
      done = true;
    };
    const tm = setTimeout(mark, 420);
    return () => {
      clearTimeout(tm);
      mark();
    };
  }, []);
  return (
    <Glass radius={20} style={{ padding: 14 }}>
      <Text style={[s.h, { color: t.ink }]}>Notifications</Text>
      <PushRow />
      {notes.length ? (
        <ScrollView style={{ maxHeight: 300 }}>
          {notes.slice(0, 30).map((n) => (
            <NoteRow key={n.id} n={n} close={close} />
          ))}
        </ScrollView>
      ) : (
        <Text style={[s.meta, { color: t.soft }]}>Nothing new yet.</Text>
      )}
    </Glass>
  );
}

function NoteRow({ n, close }: { n: Note; close: () => void }) {
  const { t } = useTheme();
  const rv = n.rid != null ? revOf(n.rid) : undefined;
  const anon = n.kind === 'tile' || n.kind === 'rtile';
  const what =
    n.kind === 'like'
      ? 'liked'
      : n.kind === 'comment'
        ? 'commented on'
        : n.kind === 'repost'
          ? 'reposted'
          : '';
  // a link to one review: its song's page, with that review brought into view
  const go = () => {
    close();
    if (!rv) {
      toast('That review isn’t there any more');
      return;
    }
    nav.song(revSong(rv), { hl: String(rv.id) });
  };
  const link = (label: string) => (
    <Text onPress={go} style={{ fontFamily: F.semibold, color: t.ink, textDecorationLine: 'underline' }}>
      {label}
    </Text>
  );
  return (
    <View style={[s.note, !n.read && { backgroundColor: t.dark ? 'rgba(255,99,173,0.08)' : 'rgba(255,79,159,0.07)' }]}>
      {anon ? (
        <View style={[s.anon, { borderColor: t.glbd }]}>
          <Ico name="square.grid.2x2" size={15} />
        </View>
      ) : (
        <Pressable
          onPress={() => {
            close();
            nav.user(n.by, S.user);
          }}>
          <Avatar a={acct(n.by)} size={28} />
        </Pressable>
      )}
      <Text style={[s.text, { color: t.ink }]}>
        {anon ? (
          n.kind === 'rtile' ? (
            <>
              {rv ? link('Your review of ' + rv.title) : 'Your review'} was tiled into someone’s mosaic
            </>
          ) : (
            <>
              {rv ? (
                <>
                  {link(rv.title)}, which you felt,
                </>
              ) : (
                'A song you felt'
              )}{' '}
              was tiled into someone’s mosaic
            </>
          )
        ) : (
          <>
            <Text
              onPress={() => {
                close();
                nav.user(n.by, S.user);
              }}
              style={{ fontFamily: F.bold }}>
              {n.by}
            </Text>{' '}
            {what ? (
              <>
                {what} {rv ? link('your review of ' + rv.title) : 'your review'}
              </>
            ) : (
              'started following you'
            )}
          </>
        )}
        <Text style={{ color: t.soft }}> · {n.date}</Text>
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  // (out of the bell, just over its top-left corner)
  pop: { position: 'absolute', left: 10, right: 10, zIndex: 47, maxWidth: 440, transformOrigin: [23, 0, 0] },
  h: { fontFamily: F.bold, fontSize: 16, marginBottom: 10 },
  meta: { fontFamily: F.regular, fontSize: 13.5 },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 12 },
  anon: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, fontFamily: F.regular, fontSize: 13.5, lineHeight: 19 },
});
