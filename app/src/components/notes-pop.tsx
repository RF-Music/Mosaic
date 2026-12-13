import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, Ico } from '@/components/bits';
import { Glass } from '@/components/glass';
import { PushRow } from '@/components/push-row';
import { TOP_H } from '@/components/top-bar';
import * as api from '@/lib/api';
import { S, acct, me, revOf, revSong, useStore, type Note } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { UI, nav, uiEmit, useUI } from '@/lib/ui';

// The bell's notifications: likes, comments, follows, genres nominated on your logs, and your logs being tiled into someone's
// mosaic (who tiled stays private). Opening it marks them read; tapping one goes to the review.
export function NotesPop() {
  const { t } = useTheme();
  useStore();
  useUI();
  const insets = useSafeAreaInsets();
  const a = me();
  const notes = (a && a.notes) || [];
  const open = UI.bell;

  useEffect(() => {
    if (open && notes.some((n) => !n.read)) api.markRead();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;
  const close = () => {
    UI.bell = false;
    uiEmit();
  };
  return (
    <>
      <Pressable style={[StyleSheet.absoluteFill, { zIndex: 46 }]} onPress={close} />
      <Glass radius={20} style={[s.pop, { top: insets.top + TOP_H + 4 }]}>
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
    </>
  );
}

function genList(gs?: string[]) {
  const w = (gs || []).filter(Boolean);
  if (!w.length) return 'a genre';
  return (w.length === 1 ? w[0] : w.slice(0, -1).join(', ') + ' and ' + w[w.length - 1]) + (w.length === 1 ? ' as a genre' : ' as genres');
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
          : n.kind === 'genre'
            ? 'nominated ' + genList(n.gs) + ' on'
            : '';
  // a link to one review: its song's page, with that review brought into view; a genre note opens the genre cloud too
  const go = () => {
    close();
    if (!rv) {
      toast('That review isn’t there any more');
      return;
    }
    if (n.kind === 'genre') nav.song(revSong(rv), { gen: '1', gs: (n.gs || []).join('|') });
    else nav.song(revSong(rv), { hl: String(rv.id) });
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
                  {link(rv.title)}, which you logged,
                </>
              ) : (
                'A song you logged'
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
  pop: { position: 'absolute', left: 10, right: 10, zIndex: 47, padding: 14, maxWidth: 440 },
  h: { fontFamily: F.bold, fontSize: 16, marginBottom: 10 },
  meta: { fontFamily: F.regular, fontSize: 13.5 },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 12 },
  anon: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, fontFamily: F.regular, fontSize: 13.5, lineHeight: 19 },
});
