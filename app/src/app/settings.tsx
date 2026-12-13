import * as Location from 'expo-location';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { AppsPicker } from '@/components/apps-picker';
import { Btn, Card, H, PlatLogo } from '@/components/bits';
import { Page } from '@/components/page';
import * as api from '@/lib/api';
import { PLATIDX } from '@/lib/plat';
import { S, me, useStore } from '@/lib/store';
import { F, circTimes, hm, useTheme, type ThemeName } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { UI, uiEmit } from '@/lib/ui';

// Privacy and account, as on the website: your details, where you listen, the look (Light, Dark or Evening, or circadian mode,
// which changes it through the day), and deleting your account
export default function SettingsScreen() {
  const { t, chosen, circ, setTheme, setCirc } = useTheme();
  useStore();
  const a = me();
  const [apps, setApps] = useState(false);
  const [del, setDel] = useState(false);
  const since = a?.created ? new Date(a.created).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : '';
  const times = circTimes(circ, new Date());
  const sun = !!(circ.sun && Number.isFinite(circ.lat));
  const looks: [ThemeName, string, 'sun.max' | 'moon' | 'sparkles'][] = [
    ['light', 'Light', 'sun.max'],
    ['dark', 'Dark', 'moon'],
    ['nice', 'Evening', 'sparkles'],
  ];

  async function followSun(on: boolean) {
    if (!on) {
      setCirc({ on: circ.on, sun: false });
      return;
    }
    try {
      const p = await Location.requestForegroundPermissionsAsync();
      if (p.status !== 'granted') throw 0;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Lowest });
      setCirc({ ...circ, sun: true, lat: Math.round(pos.coords.latitude * 100) / 100, lon: Math.round(pos.coords.longitude * 100) / 100, at: Date.now() });
    } catch {
      toast('Couldn’t get your location. Check Mosaic’s location permission in Settings.');
    }
  }

  return (
    <Page>
      <H>Privacy and account</H>
      <Card style={{ marginTop: 16 }}>
        <Row k="Username" v={S.user || ''} />
        <Row k="Email" v={a?.email || S.email} />
        {since ? <Row k="Account established" v={since} /> : null}
        <Row k="Your data" v="Your profile and reviews are saved to your Mosaic account." last />
      </Card>

      {S.platOK ? (
        <>
          <Text style={[st.h3, { color: t.ink }]}>Where you listen</Text>
          <View style={st.apps}>
            {S.plats.length ? (
              S.plats.map((id) => (
                <View key={id} style={[st.app, { borderColor: t.line }]}>
                  <PlatLogo id={id} size={18} />
                  <Text style={{ fontFamily: F.medium, fontSize: 13, color: t.ink }}>{PLATIDX[id]?.name}</Text>
                </View>
              ))
            ) : (
              <Text style={{ fontFamily: F.regular, fontSize: 13.5, color: t.soft }}>You haven’t picked any apps yet.</Text>
            )}
          </View>
          <Btn label={S.plats.length ? 'Change' : 'Choose apps'} kind="ghost" small onPress={() => setApps(true)} style={{ alignSelf: 'flex-start', marginTop: 10 }} />
        </>
      ) : null}

      <Text style={[st.h3, { color: t.ink }]}>Appearance</Text>
      <View style={st.looks}>
        {looks.map(([k, label, ic]) => {
          const on = !circ.on && chosen === k;
          return (
            <Pressable
              key={k}
              onPress={() => setTheme(k)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={[st.look, { borderColor: on ? t.pop : t.line, backgroundColor: on ? (t.dark ? 'rgba(255,99,173,0.1)' : 'rgba(255,79,159,0.07)') : 'transparent' }]}>
              <SymbolView name={ic} size={17} weight="light" tintColor={t.ink} />
              <Text style={{ fontFamily: F.semibold, fontSize: 13, color: t.ink }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={st.tgl}>
        <View style={{ flex: 1 }}>
          <Text style={[st.tglH, { color: t.ink }]}>Circadian mode</Text>
          <Text style={[st.tglM, { color: t.soft }]}>
            {circ.on
              ? `Light from ${hm(times.light)}, evening from ${hm(times.evening)}, dark from ${hm(times.dark % 24)}`
              : 'The look changes with the time of day: light from 8am, evening from 5pm, dark from 11pm'}
          </Text>
        </View>
        <Switch value={!!circ.on} onValueChange={(on) => setCirc({ ...circ, on })} trackColor={{ true: t.pop }} />
      </View>
      <View style={[st.tgl, { opacity: circ.on ? 1 : 0.45, paddingLeft: 14 }]}>
        <View style={{ flex: 1 }}>
          <Text style={[st.tglH, { color: t.ink }]}>Follow the sun where I am</Text>
          <Text style={[st.tglM, { color: t.soft }]}>Light from sunrise, evening from sunset, dark two hours after it. Asks for your location once; it stays on this phone.</Text>
        </View>
        <Switch value={sun} disabled={!circ.on} onValueChange={followSun} trackColor={{ true: t.pop }} />
      </View>

      <Text style={[st.h3, { color: t.ink }]}>Delete account</Text>
      <Text style={{ fontFamily: F.regular, fontSize: 13.5, lineHeight: 19, color: t.soft }}>
        This deletes your account and everything on it: your reviews, mosaic, likes, comments, messages and follows. It can’t be undone.
      </Text>
      <Btn label="Delete account" kind="danger" onPress={() => setDel(true)} style={{ alignSelf: 'flex-start', marginTop: 12 }} />

      {apps ? <AppsSheet onClose={() => setApps(false)} /> : null}
      {del ? <DeleteSheet onClose={() => setDel(false)} /> : null}
    </Page>
  );
}

function Row({ k, v, last }: { k: string; v: string; last?: boolean }) {
  const { t } = useTheme();
  return (
    <View style={[st.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line }]}>
      <Text style={{ fontFamily: F.medium, fontSize: 12.5, color: t.soft }}>{k}</Text>
      <Text style={{ fontFamily: F.regular, fontSize: 15, color: t.ink, marginTop: 2 }}>{v}</Text>
    </View>
  );
}

// choosing where you listen
export function AppsSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTheme();
  const [sel, setSel] = useState<string[]>(S.plats.slice());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={st.back}>
        <View style={[st.sheet, { backgroundColor: t.surface }]}>
          <AppsPicker sel={sel} onChange={setSel} />
          {err ? <Text style={{ fontFamily: F.medium, fontSize: 13, color: t.bad, marginTop: 10 }}>{err}</Text> : null}
          <View style={st.btns}>
            <Btn label="Cancel" kind="ghost" onPress={onClose} />
            <Btn
              label="Save"
              busy={busy}
              onPress={async () => {
                setBusy(true);
                setErr('');
                const r = await api.setPlats(sel);
                setBusy(false);
                if (r.error) setErr('Couldn’t save. Check your connection and try again.');
                else {
                  toast('Listening apps saved');
                  onClose();
                }
              }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

// deleting: type your username to be sure, then it's gone and you're signed out
function DeleteSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTheme();
  const nm = S.user || '';
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={st.back}>
        <View style={[st.sheet, { backgroundColor: t.surface }]}>
          <Text style={{ fontFamily: F.bold, fontSize: 20, color: t.ink }}>Delete your account?</Text>
          <Text style={{ fontFamily: F.regular, fontSize: 13.5, lineHeight: 19, color: t.soft, marginTop: 6 }}>
            Your reviews, mosaic, likes, comments, messages and follows will all be deleted, and you won’t be able to get them back. Type your username,{' '}
            <Text style={{ fontFamily: F.bold, color: t.ink }}>{nm}</Text>, to confirm.
          </Text>
          <TextInput
            value={q}
            onChangeText={setQ}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardAppearance={t.dark ? 'dark' : 'light'}
            style={[st.in, { color: t.ink, borderColor: t.line }]}
            accessibilityLabel="Your username"
          />
          {err ? <Text style={{ fontFamily: F.medium, fontSize: 13, color: t.bad, marginTop: 8 }}>{err}</Text> : null}
          <View style={st.btns}>
            <Btn label="Cancel" kind="ghost" onPress={onClose} />
            <Btn
              label="Delete my account"
              kind="danger"
              disabled={q.trim() !== nm}
              busy={busy}
              onPress={async () => {
                setBusy(true);
                setErr('');
                const r = await api.deleteAccount();
                setBusy(false);
                if (r.error) {
                  setErr(r.error);
                  return;
                }
                onClose();
                toast('Your account has been deleted.');
                UI.signOutNow?.();
                uiEmit();
              }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  h3: { fontFamily: F.bold, fontSize: 16, marginTop: 26, marginBottom: 10 },
  row: { paddingVertical: 10 },
  apps: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  app: { flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6 },
  looks: { flexDirection: 'row', gap: 8 },
  look: { flex: 1, height: 64, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 5 },
  tgl: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16 },
  tglH: { fontFamily: F.semibold, fontSize: 14.5 },
  tglM: { fontFamily: F.regular, fontSize: 12.5, lineHeight: 17, marginTop: 2 },
  back: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 18 },
  sheet: { borderRadius: 22, padding: 18 },
  btns: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end', marginTop: 16 },
  in: { height: 44, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, marginTop: 14, fontFamily: F.regular, fontSize: 16 },
});
