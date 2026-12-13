import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { AppsPicker } from '@/components/apps-picker';
import { Avatar, Btn, Card, H } from '@/components/bits';
import { Page } from '@/components/page';
import * as api from '@/lib/api';
import { S, me, useStore } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';
import { toast } from '@/lib/toast';

// Edit profile, as on the website: your picture, your username, where you listen, and your account's details
export default function EditProfileScreen() {
  const { t } = useTheme();
  useStore();
  const a = me();
  const [name, setName] = useState(S.user || '');
  const [nErr, setNErr] = useState('');
  const [nBusy, setNBusy] = useState(false);
  const [sel, setSel] = useState<string[]>(S.plats.slice());
  const [pBusy, setPBusy] = useState(false);
  const [pErr, setPErr] = useState('');
  const [picBusy, setPicBusy] = useState(false);
  const since = a?.created ? new Date(a.created).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : '';

  // a new picture: cropped square, then made small enough to keep with your profile (the site only shows small JPEGs)
  async function pick() {
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
      if (r.canceled || !r.assets?.[0]) return;
      setPicBusy(true);
      const uri = r.assets[0].uri;
      let d = '';
      for (const [px, q] of [
        [320, 0.85],
        [320, 0.72],
        [256, 0.72],
        [160, 0.8],
      ]) {
        const out = await manipulateAsync(uri, [{ resize: { width: px, height: px } }], { compress: q, format: SaveFormat.JPEG, base64: true });
        d = 'data:image/jpeg;base64,' + (out.base64 || '');
        if (d.length < 78000) break;
      }
      await api.setPic(d);
    } catch {
      toast("Couldn't update your picture. Try again.");
    } finally {
      setPicBusy(false);
    }
  }

  return (
    <Page back="Back to my profile">
      <H>Edit profile</H>
      <Card style={st.sec}>
        <Text style={[st.h3, { color: t.ink }]}>Profile picture</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <Avatar a={a} size={76} />
          <View style={{ gap: 8 }}>
            <Btn label="Change picture" kind="ghost" small busy={picBusy} onPress={pick} />
            {a?.pic ? <Btn label="Remove picture" kind="ghost" small onPress={() => api.setPic(null)} /> : null}
          </View>
        </View>
      </Card>
      <Card style={st.sec}>
        <Text style={[st.h3, { color: t.ink }]}>Username</Text>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TextInput
            value={name}
            onChangeText={(x) => {
              setName(x);
              setNErr('');
            }}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            keyboardAppearance={t.dark ? 'dark' : 'light'}
            style={[st.in, { color: t.ink, borderColor: t.line }]}
            accessibilityLabel="Username"
          />
          <Btn
            label="Save"
            small
            busy={nBusy}
            onPress={async () => {
              const v = name.trim();
              if (!v) return setNErr('Choose a username.');
              if (v.length > 200) return setNErr('That username is too long.');
              if (v === S.user) return setNErr("That's already your username.");
              setNBusy(true);
              const r = await api.setName(v).catch(() => ({ error: "Couldn't save. Check your connection and try again." }));
              setNBusy(false);
              if (r && (r as any).error) return setNErr((r as any).error);
              toast('Username saved');
            }}
          />
        </View>
        {nErr ? <Text style={[st.err, { color: t.bad }]}>{nErr}</Text> : null}
      </Card>
      {S.platOK ? (
        <Card style={st.sec}>
          <AppsPicker sel={sel} onChange={setSel} />
          {pErr ? <Text style={[st.err, { color: t.bad }]}>{pErr}</Text> : null}
          <Btn
            label="Save listening apps"
            small
            busy={pBusy}
            style={{ alignSelf: 'flex-end', marginTop: 14 }}
            onPress={async () => {
              setPBusy(true);
              setPErr('');
              const r = await api.setPlats(sel);
              setPBusy(false);
              if (r.error) setPErr("Couldn't save. Check your connection and try again.");
              else toast('Listening apps saved');
            }}
          />
        </Card>
      ) : null}
      <Card style={st.sec}>
        <Text style={[st.h3, { color: t.ink }]}>Account</Text>
        <Text style={[st.k, { color: t.soft }]}>Email</Text>
        <Text style={[st.v, { color: t.ink }]}>{a?.email || S.email}</Text>
        {since ? (
          <>
            <Text style={[st.k, { color: t.soft, marginTop: 10 }]}>Joined</Text>
            <Text style={[st.v, { color: t.ink }]}>{since}</Text>
          </>
        ) : null}
      </Card>
    </Page>
  );
}

const st = StyleSheet.create({
  sec: { marginTop: 14 },
  h3: { fontFamily: F.bold, fontSize: 15, marginBottom: 12 },
  in: { flex: 1, height: 40, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontFamily: F.regular, fontSize: 16 },
  err: { fontFamily: F.medium, fontSize: 13, marginTop: 8 },
  k: { fontFamily: F.medium, fontSize: 12.5 },
  v: { fontFamily: F.regular, fontSize: 15, marginTop: 2 },
});
