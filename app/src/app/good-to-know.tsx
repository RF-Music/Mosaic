import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Btn, H } from '@/components/bits';
import { Page } from '@/components/page';
import { S, useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { F, useTheme, type Theme } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { nav } from '@/lib/ui';

// Good to know, as on the website: the future features (what's on its way: vote them up or down, or suggest one; Fred puts them
// forward and sees everyone's ideas), and your lifetime mosaic
type Feat = { id: number; title: string; created_at: string; ups: number; downs: number };
type Sug = { id: number; idea: string; by: string };

export default function GoodToKnowScreen() {
  const { t } = useTheme();
  useStore();
  const [fOpen, setFOpen] = useState(false);
  const [feats, setFeats] = useState<Feat[] | null>(null);
  const [vote, setVote] = useState<Record<string, number>>({});
  const [admin, setAdmin] = useState(false);
  const [sugs, setSugs] = useState<Sug[]>([]);

  useEffect(() => {
    Promise.all([
      supabase.from('future_features').select('id,title,created_at,ups,downs').order('created_at', { ascending: true }),
      S.uid ? supabase.rpc('is_admin') : Promise.resolve({ data: false, error: null }),
      S.uid ? supabase.from('feature_votes').select('feature_id,vote') : Promise.resolve({ data: [], error: null }),
    ]).then(async (r: any[]) => {
      const f: Feat[] = r[0].error ? [] : r[0].data || [];
      const v: Record<string, number> = {};
      (r[2].error ? [] : r[2].data || []).forEach((x: any) => (v[x.feature_id] = x.vote));
      const ad = !!S.uid && !r[1].error && r[1].data === true;
      setVote(v);
      setAdmin(ad);
      setFeats(f);
      if (ad) {
        const x = await supabase.from('feature_suggestions').select('id,idea,user_id,created_at').order('created_at', { ascending: true });
        setSugs(x.error ? [] : ((x.data as any[]) || []).map((y) => ({ id: y.id, idea: y.idea, by: S.accts.find((a) => a.id === y.user_id)?.name || '' })));
      }
    }, () => setFeats([]));
  }, []);

  const sorted = (feats || []).slice().sort((a, b) => {
    const d = (b.ups || 0) - (b.downs || 0) - ((a.ups || 0) - (a.downs || 0));
    return d || (String(a.created_at) < String(b.created_at) ? -1 : 1);
  });

  // a vote shows straight away; if it doesn't go through it's put back
  const doVote = (f: Feat, d: number) => {
    if (!S.user || !S.uid) return toast('Sign in to vote');
    const was = vote[f.id] || 0,
      now = was === d ? 0 : d;
    const tally = (x: Feat, a: number, b: number) => ({ ...x, ups: (x.ups || 0) - +(a === 1) + +(b === 1), downs: (x.downs || 0) - +(a === -1) + +(b === -1) });
    setFeats((l) => (l || []).map((x) => (x.id === f.id ? tally(x, was, now) : x)));
    setVote((v) => ({ ...v, [f.id]: now }));
    const q = now ? supabase.from('feature_votes').upsert({ feature_id: f.id, user_id: S.uid, vote: now }, { onConflict: 'feature_id,user_id' }) : supabase.from('feature_votes').delete().eq('feature_id', f.id).eq('user_id', S.uid);
    Promise.resolve(q).then(
      (r) => {
        if (r && r.error) throw r.error;
      },
      (e) => {
        throw e;
      },
    ).catch(() => {
      setFeats((l) => (l || []).map((x) => (x.id === f.id ? tally(x, now, was) : x)));
      setVote((v) => ({ ...v, [f.id]: was }));
      toast('Couldn’t count that vote. Try again.');
    });
  };
  const add = async (title: string, sid?: number) => {
    const r = await supabase.from('future_features').insert({ title: title.slice(0, 120) }).select('id,title,created_at,ups,downs').single();
    if (r.error) return toast('Couldn’t add that. Try again.'), false;
    setFeats((l) => (l || []).concat([r.data as Feat]));
    if (sid != null) clearSug(sid, true);
    toast('Added to future features');
    return true;
  };
  const del = async (id: number) => {
    const r = await supabase.from('future_features').delete().eq('id', id);
    if (r.error) return toast('Couldn’t take that off. Try again.');
    setFeats((l) => (l || []).filter((x) => x.id !== id));
  };
  const suggest = async (t0: string) => {
    const r = await supabase.from('feature_suggestions').insert({ idea: t0.slice(0, 140) });
    if (r.error) return toast(/plenty/.test(r.error.message || '') ? 'That’s plenty of ideas for today' : 'Couldn’t send that. Try again.'), false;
    toast('Thanks, your idea is in');
    return true;
  };
  const clearSug = async (id: number, quiet?: boolean) => {
    const r = await supabase.from('feature_suggestions').delete().eq('id', id);
    if (r.error) {
      if (!quiet) toast('Couldn’t clear that. Try again.');
      return;
    }
    setSugs((l) => l.filter((x) => x.id !== id));
  };

  return (
    <Page back="Back to my profile">
      <H>Good to know</H>
      <Fold t={t} label="Future features" n={feats ? String(feats.length) : ''} open={fOpen} onPress={() => setFOpen((x) => !x)} />
      {fOpen ? (
        <View style={st.body}>
          <Box
            t={t}
            label={admin ? 'Put forward a feature you’re planning. Only you can add to this list.' : 'Got an idea for Mosaic? Suggest a feature and we’ll take a look.'}
            ph={admin ? 'A feature on its way' : 'Suggest a feature'}
            btn={admin ? 'Add' : 'Suggest'}
            max={admin ? 120 : 140}
            onSend={async (v) => {
              const raw = v.trim().replace(/\s+/g, ' ');
              if (raw.length < 3) return toast(admin ? 'Type the feature you’re planning' : 'Type your idea for a feature'), false;
              return admin ? add(raw) : suggest(raw);
            }}
          />
          {!feats ? (
            <Text style={[st.meta, { color: t.soft }]}>Loading…</Text>
          ) : !sorted.length ? (
            <Text style={[st.meta, { color: t.soft }]}>Nothing announced yet. Check back soon.</Text>
          ) : (
            sorted.map((f) => {
              const v = vote[f.id] || 0,
                n = (f.ups || 0) - (f.downs || 0);
              return (
                <View key={f.id} style={[st.feat, { borderColor: t.line }]}>
                  <Text style={[st.featT, { color: t.ink }]}>{f.title}</Text>
                  <View style={st.votes}>
                    <Pressable onPress={() => doVote(f, 1)} hitSlop={6} accessibilityLabel="Upvote">
                      <SymbolView name={v === 1 ? 'arrowtriangle.up.fill' : 'arrowtriangle.up'} size={15} tintColor={v === 1 ? t.pop : t.ink} />
                    </Pressable>
                    <Text style={[st.n, { color: n > 0 ? t.pop : t.ink }]}>{String(n).replace('-', '−')}</Text>
                    <Pressable onPress={() => doVote(f, -1)} hitSlop={6} accessibilityLabel="Downvote">
                      <SymbolView name={v === -1 ? 'arrowtriangle.down.fill' : 'arrowtriangle.down'} size={15} tintColor={v === -1 ? t.pop : t.ink} />
                    </Pressable>
                  </View>
                  {admin ? (
                    <Pressable onPress={() => del(f.id)} hitSlop={6} accessibilityLabel={`Take “${f.title}” off the list`}>
                      <Text style={{ color: t.soft, fontSize: 18 }}>×</Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })
          )}
          {admin && sugs.length ? (
            <>
              <Text style={[st.h4, { color: t.ink }]}>
                Suggested by others <Text style={{ color: t.soft }}>{sugs.length}</Text>
              </Text>
              {sugs.map((x) => (
                <View key={x.id} style={[st.feat, { borderColor: t.line }]}>
                  <Text style={[st.featT, { color: t.ink }]}>
                    {x.idea}
                    {x.by ? <Text style={{ color: t.soft }}> · {x.by}</Text> : null}
                  </Text>
                  <Btn label="Add" kind="ghost" small onPress={() => add(x.idea, x.id)} />
                  <Pressable onPress={() => clearSug(x.id)} hitSlop={6} accessibilityLabel="Clear this idea">
                    <Text style={{ color: t.soft, fontSize: 18 }}>×</Text>
                  </Pressable>
                </View>
              ))}
            </>
          ) : null}
        </View>
      ) : null}
      {S.user ? (
        <Pressable onPress={() => nav.life(S.user!)} style={[st.fold, { borderColor: t.line }]}>
          <SymbolView name="square.grid.2x2" size={15} weight="light" tintColor={t.ink} />
          <Text style={[st.foldT, { color: t.ink }]}>Lifetime mosaic</Text>
          <SymbolView name="chevron.right" size={12} weight="semibold" tintColor={t.soft} style={{ marginLeft: 'auto' }} />
        </Pressable>
      ) : null}
    </Page>
  );
}

function Fold({ t, label, n, open, onPress }: { t: Theme; label: string; n: string; open: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[st.fold, { borderColor: t.line }]} accessibilityState={{ expanded: open }}>
      <Text style={[st.foldT, { color: t.ink }]}>
        {label} <Text style={{ color: t.soft, fontFamily: F.regular }}>{n}</Text>
      </Text>
      <SymbolView name={open ? 'chevron.up' : 'chevron.down'} size={12} weight="semibold" tintColor={t.soft} style={{ marginLeft: 'auto' }} />
    </Pressable>
  );
}

function Box({ t, label, ph, btn, max, onSend }: { t: Theme; label: string; ph: string; btn: string; max: number; onSend: (v: string) => Promise<boolean> }) {
  const [v, setV] = useState('');
  const go = async () => {
    const raw = v;
    setV('');
    const ok = await onSend(raw);
    if (!ok) setV(raw);
  };
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={[st.meta, { color: t.soft, marginBottom: 8 }]}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput
          value={v}
          onChangeText={setV}
          maxLength={max}
          placeholder={ph}
          placeholderTextColor={t.faint}
          keyboardAppearance={t.dark ? 'dark' : 'light'}
          returnKeyType="send"
          onSubmitEditing={go}
          style={[st.in, { color: t.ink, borderColor: t.line }]}
        />
        <Btn label={btn} small onPress={go} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  fold: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth, marginTop: 4 },
  foldT: { fontFamily: F.semibold, fontSize: 16 },
  body: { paddingVertical: 14 },
  meta: { fontFamily: F.regular, fontSize: 13, lineHeight: 18 },
  in: { flex: 1, height: 38, borderRadius: 19, borderWidth: 1, paddingHorizontal: 14, fontFamily: F.regular, fontSize: 15 },
  feat: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  featT: { flex: 1, fontFamily: F.regular, fontSize: 14.5, lineHeight: 20 },
  votes: { alignItems: 'center', gap: 2, width: 30 },
  n: { fontFamily: F.bold, fontSize: 13 },
  h4: { fontFamily: F.bold, fontSize: 14, marginTop: 18, marginBottom: 4 },
});
