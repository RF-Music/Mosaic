import { BlurView } from 'expo-blur';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppsPicker } from '@/components/apps-picker';
import { Btn } from '@/components/bits';
import { Logo } from '@/components/logo';
import { MosaicWall, type WallMode } from '@/components/mosaic-wall';
import * as api from '@/lib/api';
import { Motion } from '@/lib/motion';
import { F, useTheme } from '@/lib/theme';

// The sign-in page, as on the website: the mosaic of covers behind a frosted card. Sign in with your email or username, or create
// an account (username, email, password, and where you listen).
export function AuthScreen({ wall, form, onSignedIn, onWallDone }: { wall: WallMode; form: boolean; onSignedIn: () => void; onWallDone: () => void }) {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [dn, setDn] = useState('');
  const [em, setEm] = useState('');
  const [pw, setPw] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const [err, setErr] = useState('');
  const [badDn, setBadDn] = useState(false);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  // where the card is, so the tiles under it can keep still
  const card = useRef<ComponentRef<typeof View>>(null);
  const quiet = useRef<{ from: number; to: number } | null>(null);
  const look = () => card.current?.measureInWindow((_x, y, _w, h) => (quiet.current = { from: y, to: y + h }));
  // the form slides up over the wall once that's in, and back down out of its way as you sign in. (Only ever moved, never faded: it's
  // frosted)
  const { height: H } = useWindowDimensions();
  const [down] = useState(() => new Animated.Value(form ? 0 : 1));
  const [here, setHere] = useState(form);
  if (form && !here) setHere(true);
  useEffect(() => {
    if (Motion.calm) {
      down.setValue(form ? 0 : 1);
      setHere(form);
    } else if (form) Animated.spring(down, { toValue: 0, stiffness: 150, damping: 21, mass: 1, useNativeDriver: true }).start(look);
    else
      Animated.timing(down, { toValue: 1, duration: 300, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(({ finished }) => {
        if (finished) setHere(false);
      });
  }, [form, down]);
  const emRef = useRef<ComponentRef<typeof TextInput>>(null);
  const pwRef = useRef<ComponentRef<typeof TextInput>>(null);

  async function go() {
    if (busy) return;
    const e = em.trim().toLowerCase();
    setErr('');
    if (mode === 'up' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return setErr('Enter a valid email address.');
    if (mode === 'in' && !e) return setErr('Enter your email or username.');
    if (!pw) return setErr('Enter your password.');
    setBusy(true);
    try {
      if (mode === 'up') {
        const d = dn.trim();
        if (!d) {
          setBadDn(true);
          return setErr('Choose a username.');
        }
        if (d.length > 200) {
          setBadDn(true);
          return setErr('That username is too long.');
        }
        if (pw.length < 6) return setErr('Password must be at least 6 characters.');
        const r: any = await api.signUp(d, e, pw, sel);
        if (r.error) {
          if (r.field === 'dn') setBadDn(true);
          return setErr(r.error);
        }
      } else {
        const r: any = await api.signIn(e, pw);
        if (r.error) return setErr(r.error);
      }
      setPw('');
      Keyboard.dismiss();
      onSignedIn();
    } catch {
      setErr("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const field: TextInputProps = {
    placeholderTextColor: t.faint,
    keyboardAppearance: t.dark ? 'dark' : 'light',
    autoCapitalize: 'none',
    autoCorrect: false,
    spellCheck: false,
  };
  const input = [s.input, { color: t.ink, borderColor: t.dark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.15)', backgroundColor: t.dark ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.55)' }];
  const label = [s.label, { color: t.ink }];

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={form ? 'auto' : 'none'}>
      <MosaicWall mode={wall} onDone={onWallDone} quiet={quiet} />
      {here ? (
        <Animated.View style={{ flex: 1, transform: [{ translateY: down.interpolate({ inputRange: [0, 1], outputRange: [0, H] }) }] }}>
          <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
            <ScrollView
              contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 16, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive">
              <View style={s.brandWrap}>
                <View style={[s.brand, { backgroundColor: t.surface }]}>
                  <Logo height={26} />
                </View>
              </View>
              <View ref={card} onLayout={look} style={[s.card, { borderColor: t.dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)' }]}>
                <BlurView intensity={40} tint={t.dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
                <View style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, opacity: 0.4 }]} />
                <Text style={[s.h, { color: t.ink }]}>{mode === 'up' ? 'Create your account' : 'Welcome back'}</Text>
                {mode === 'up' ? (
                  <>
                    <Text style={label}>Username</Text>
                    <TextInput
                      {...field}
                      value={dn}
                      onChangeText={(v) => {
                        setDn(v);
                        if (badDn) setBadDn(false);
                      }}
                      style={[input, badDn && { borderColor: t.bad }]}
                      textContentType="username"
                      autoComplete="username-new"
                      returnKeyType="next"
                      onSubmitEditing={() => emRef.current?.focus()}
                    />
                  </>
                ) : null}
                <Text style={label}>{mode === 'up' ? 'Email' : 'Email or username'}</Text>
                <TextInput
                  {...field}
                  ref={emRef}
                  value={em}
                  onChangeText={setEm}
                  style={input}
                  keyboardType={mode === 'up' ? 'email-address' : 'default'}
                  textContentType={mode === 'up' ? 'emailAddress' : 'username'}
                  autoComplete={mode === 'up' ? 'email' : 'username'}
                  returnKeyType="next"
                  onSubmitEditing={() => pwRef.current?.focus()}
                />
                <Text style={label}>Password</Text>
                <View>
                  <TextInput
                    {...field}
                    ref={pwRef}
                    value={pw}
                    onChangeText={setPw}
                    secureTextEntry={!show}
                    style={[input, { paddingRight: 44 }]}
                    textContentType={mode === 'up' ? 'newPassword' : 'password'}
                    autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
                    returnKeyType="go"
                    onSubmitEditing={go}
                  />
                  {/* the eye: hold it to see the password */}
                  <Pressable
                    onPressIn={() => setShow(true)}
                    onPressOut={() => setShow(false)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Show password while holding"
                    style={s.eye}>
                    <SymbolView name={show ? 'eye' : 'eye.slash'} size={17} weight="light" tintColor={t.soft} />
                  </Pressable>
                </View>
                {mode === 'up' ? (
                  <View style={{ marginTop: 18 }}>
                    <AppsPicker sel={sel} onChange={setSel} />
                  </View>
                ) : null}
                {err ? <Text style={[s.err, { color: t.bad }]}>{err}</Text> : null}
                <Btn label={mode === 'up' ? 'Create account' : 'Sign in'} onPress={go} busy={busy} style={{ marginTop: 16 }} />
                <Btn
                  label={mode === 'up' ? 'Sign in' : 'Create account'}
                  kind="ghost"
                  onPress={() => {
                    setMode(mode === 'up' ? 'in' : 'up');
                    setErr('');
                  }}
                  style={{ marginTop: 10 }}
                />
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </Animated.View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  brandWrap: { alignItems: 'center', marginBottom: 22 },
  brand: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 6 },
  },
  card: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 390,
    borderRadius: 20,
    overflow: 'hidden',
    padding: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  h: { fontFamily: F.bold, fontSize: 22, marginBottom: 6 },
  label: { fontFamily: F.semibold, fontSize: 13, marginTop: 14, marginBottom: 6 },
  input: { height: 44, borderRadius: 12, borderWidth: 1, paddingHorizontal: 13, fontFamily: F.regular, fontSize: 16 },
  eye: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 44, alignItems: 'center', justifyContent: 'center' },
  err: { fontFamily: F.medium, fontSize: 13, lineHeight: 18, marginTop: 12 },
});
