import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { Avatar } from '@/components/bits';
import { Glass } from '@/components/glass';
import { addRecent, clearRecents, recents } from '@/lib/recent';
import { S, me, myReview, useStore, type SongRef } from '@/lib/store';
import { F, LISTEN_THEME, useTheme, type Theme } from '@/lib/theme';
import { P, UI, goPage, nav, uiEmit, useUI } from '@/lib/ui';
import { dayNum, okArt, ukDay, upArt } from '@/lib/util';

export const BAR_TABS = 50;
export const BAR_H = 6 + 36 + 6 + BAR_TABS + 6; // padding, search box, gap, tabs, padding

type Sug = SongRef & { thumb: string };

// The bottom bar: the search box, then the five pages (Home, Listen, Search, the day, your profile). The bar's
// glass bubble slides along under whichever is showing, following your finger as you swipe. Tap Profile while you're on your profile
// and your menu rises out of the bar. A tap in the search box puts you straight in it (recent searches above), and the bar folds
// down to just the box while you type.
export function BottomBar({ onSignOut, hidden }: { onSignOut: () => void; hidden?: boolean }) {
  const ctx = useTheme();
  useStore();
  useUI();
  const insets = useSafeAreaInsets();
  const onListen = UI.page === P.listen && UI.depth === 0;
  const t: Theme = onListen ? LISTEN_THEME : ctx.t;
  const [w, setW] = useState(0);
  const [focus, setFocus] = useState(false);
  const [q, setQ] = useState('');
  const [sugs, setSugs] = useState<Sug[]>([]);
  const [more, setMore] = useState(false);
  const [kb] = useState(() => new Animated.Value(0));
  const [away] = useState(() => new Animated.Value(0));
  const qi = useRef<ComponentRef<typeof TextInput>>(null);
  const seq = useRef(0);
  const bottom = Math.max(8, insets.bottom - 10);

  // the keyboard: while you type in the search box the bar rides up on top of it; while you type anywhere else the bar steps aside
  useEffect(() => {
    const show = (e: KeyboardEvent) => {
      const h = e.endCoordinates.height;
      if (qi.current?.isFocused()) {
        Animated.timing(kb, { toValue: -(h - bottom - insets.bottom + 18), duration: e.duration || 250, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
      } else Animated.timing(away, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    };
    const hide = (e: KeyboardEvent) => {
      Animated.timing(kb, { toValue: 0, duration: e.duration || 250, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
      Animated.timing(away, { toValue: 0, duration: 220, useNativeDriver: true }).start();
    };
    const a = Keyboard.addListener('keyboardWillShow', show),
      b = Keyboard.addListener('keyboardWillHide', hide);
    return () => {
      a.remove();
      b.remove();
    };
  }, [kb, away, bottom, insets.bottom]);

  // live suggestions from Apple's catalogue as you type (songs, six at a time)
  useEffect(() => {
    const v = q.trim();
    const my = ++seq.current;
    if (v.length < 2) {
      setSugs([]);
      return;
    }
    const tm = setTimeout(() => {
      fetch('https://itunes.apple.com/search?media=music&entity=song&limit=6&term=' + encodeURIComponent(v))
        .then((x) => (x.ok ? x.json() : { results: [] }))
        .then((j: any) => {
          if (my !== seq.current) return;
          setSugs(
            (j.results || [])
              .filter((x: any) => x.trackName && x.artistName && okArt(x.artworkUrl100))
              .map((x: any) => ({
                title: x.trackName,
                artist: x.artistName,
                album: x.collectionName || '',
                art: upArt(x.artworkUrl100),
                thumb: okArt(x.artworkUrl60) ? x.artworkUrl60 : x.artworkUrl100,
                tid: x.trackId,
                type: 'Song' as const,
              })),
          );
        })
        .catch(() => {
          if (my === seq.current) setSugs([]);
        });
    }, 220);
    return () => clearTimeout(tm);
  }, [q]);

  function done() {
    qi.current?.blur();
    setQ('');
    setSugs([]);
    setMore(false);
  }
  function search(v: string) {
    v = v.trim();
    if (v.length < 2) return;
    addRecent(v);
    done();
    nav.search(v);
  }
  function pick(it: Sug) {
    addRecent(q);
    done();
    if (myReview(it)) nav.song(it);
    else nav.log({ song: it });
  }

  if (hidden) return null;
  const a = me();
  const rl = focus && q.trim().length < 2 ? recents() : [];
  const tabW = w / 5;
  const day = dayNum(ukDay());
  const hi = UI.depth > 0 ? (UI.profileDeep ? P.profile : UI.searchDeep ? P.search : -1) : UI.page;

  return (
    <>
      {UI.menu ? (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            UI.menu = false;
            uiEmit();
          }}
        />
      ) : null}
      <Animated.View
        pointerEvents="box-none"
        style={[
          s.wrap,
          { bottom, transform: [{ translateY: kb }, { translateY: away.interpolate({ inputRange: [0, 1], outputRange: [0, 160] }) }] },
        ]}>
        {/* what shows above the bar while you're in the search box: recent searches, or live suggestions */}
        {focus && (rl.length || sugs.length || q.trim().length >= 2) ? (
          <Glass theme={t} radius={20} style={s.sug}>
            <ScrollView keyboardShouldPersistTaps="always" style={{ maxHeight: 340 }}>
              {rl.length ? (
                <View>
                  <View style={s.rh}>
                    <Text style={[s.rhT, { color: t.soft }]}>Recent searches</Text>
                    <Text
                      onPress={() => {
                        clearRecents();
                        setMore(false);
                        setQ((x) => x + '');
                        uiEmit();
                      }}
                      style={[s.rhT, { color: t.ink, fontFamily: F.semibold }]}>
                      Clear
                    </Text>
                  </View>
                  {rl.slice(0, more ? 10 : 2).map((x, i) => (
                    <Pressable key={i} onPress={() => search(x)} style={s.sg}>
                      <SymbolView name="clock" size={15} weight="light" tintColor={t.soft} />
                      <Text numberOfLines={1} style={[s.sgT, { color: t.ink }]}>
                        {x}
                      </Text>
                    </Pressable>
                  ))}
                  {rl.length > 2 && !more ? (
                    <Pressable onPress={() => setMore(true)} style={[s.sg, { justifyContent: 'center' }]} accessibilityLabel={`Show ${rl.length - 2} more recent searches`}>
                      <SymbolView name="chevron.down" size={13} weight="medium" tintColor={t.soft} />
                    </Pressable>
                  ) : null}
                </View>
              ) : (
                <View>
                  {sugs.map((it, i) => (
                    <Pressable key={i} onPress={() => pick(it)} style={s.sg}>
                      <Image source={{ uri: it.thumb }} style={s.th} />
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={[s.sgT, { color: t.ink, fontFamily: F.semibold }]}>
                          {it.title}
                        </Text>
                        <Text numberOfLines={1} style={[s.sgM, { color: t.soft }]}>
                          {it.artist}
                        </Text>
                      </View>
                      {myReview(it) ? <Text style={[s.tag, { color: t.ink, borderColor: t.glbd }]}>Logged</Text> : null}
                    </Pressable>
                  ))}
                  {q.trim().length >= 2 ? (
                    <Pressable onPress={() => search(q)} style={[s.sg, { justifyContent: 'center' }]}>
                      <Text style={[s.sgT, { color: t.ink, fontFamily: F.semibold }]}>See all results for “{q.trim()}”</Text>
                    </Pressable>
                  ) : null}
                </View>
              )}
            </ScrollView>
          </Glass>
        ) : null}

        {/* your menu, rising out of the bar */}
        {UI.menu ? <Menu t={t} onSignOut={onSignOut} /> : null}

        <Glass theme={t} radius={26} style={s.bar}>
          <View style={[s.sw, { borderColor: focus ? 'rgba(255,99,173,0.7)' : t.glbd, backgroundColor: t.glf }]}>
            <Pressable onPress={() => (q.trim().length >= 2 ? search(q) : qi.current?.focus())} hitSlop={6} style={s.mag}>
              <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={t.ink} strokeWidth={2} strokeLinecap="round" opacity={0.62}>
                <Circle cx={11} cy={11} r={7} />
                <Path d="m21 21-4.3-4.3" />
              </Svg>
            </Pressable>
            <TextInput
              ref={qi}
              value={q}
              onChangeText={setQ}
              placeholder="Search songs to log"
              placeholderTextColor={t.dark ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.45)'}
              style={[s.input, { color: t.ink }]}
              returnKeyType="search"
              keyboardAppearance={t.dark ? 'dark' : 'light'}
              autoCorrect={false}
              onFocus={() => {
                setFocus(true);
                UI.menu = false;
                UI.bell = false;
                UI.search = true;
                uiEmit();
              }}
              onBlur={() => {
                setFocus(false);
                setMore(false);
                UI.search = false;
                uiEmit();
              }}
              onSubmitEditing={() => search(q)}
            />
            {q ? (
              <Pressable onPress={done} hitSlop={8} accessibilityLabel="Clear the search">
                <SymbolView name="xmark.circle.fill" size={16} tintColor={t.faint} />
              </Pressable>
            ) : null}
          </View>
          {!focus ? (
            <View style={s.tabs} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
              {w && hi >= 0 ? (
                <Animated.View
                  style={[
                    s.bubble,
                    {
                      width: tabW,
                      backgroundColor: t.glf,
                      borderColor: t.glbd,
                      transform: [{ translateX: UI.depth > 0 ? hi * tabW : Animated.multiply(UI.pos, tabW) }],
                    },
                  ]}
                />
              ) : null}
              <Tab t={t} i={P.home} hi={hi} label="Home">
                <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={t.ink} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M4 10.4 12 4l8 6.4" />
                  <Path d="M6 9v10.5h12V9" />
                  <Path d="M10.2 19.5v-5.2h3.6v5.2" />
                </Svg>
              </Tab>
              <Tab t={t} i={P.listen} hi={hi} label="Listen">
                <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={t.ink} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M6 8.5a6.5 6.5 0 1 1 13 0c0 6-6 6-6 10a3.5 3.5 0 1 1-7 0" />
                  <Path d="M15 8.5a2.5 2.5 0 0 0-5 0v1a2 2 0 1 1 0 4" />
                </Svg>
              </Tab>
              <Tab t={t} i={P.search} hi={hi} label="Search">
                <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={t.ink} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
                  <Circle cx={10.8} cy={10.8} r={6.4} />
                  <Path d="m20 20-4.7-4.7" />
                </Svg>
              </Tab>
              <Tab t={t} i={P.day} hi={hi} label={day} a11y={`${day}: Song of the Day and Word of the Day`}>
                <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={t.ink} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
                  <Circle cx={12} cy={12} r={8.6} />
                  <Path d="M12 3.4a4.3 4.3 0 0 1 0 8.6a4.3 4.3 0 0 0 0 8.6" />
                  <Circle cx={12} cy={7.7} r={1.05} fill={t.ink} stroke="none" />
                  <Circle cx={12} cy={16.3} r={1.05} fill={t.ink} stroke="none" />
                </Svg>
              </Tab>
              <Pressable
                style={({ pressed }) => [s.tab, { transform: [{ scale: pressed ? 0.94 : 1 }] }]}
                accessibilityRole="button"
                accessibilityLabel="Your profile (on your profile: your menu)"
                onPress={() => {
                  if (UI.depth === 0 && UI.page === P.profile) {
                    UI.menu = !UI.menu;
                    UI.bell = false;
                    uiEmit();
                  } else goPage(P.profile);
                }}>
                <Avatar a={a} size={23} style={{ borderWidth: hi === P.profile ? 1.5 : 1, borderColor: hi === P.profile ? t.ink : t.glbd }} />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                  <Text style={[s.tabT, { color: t.ink, opacity: hi === P.profile ? 1 : 0.62 }]}>Profile</Text>
                  {hi === P.profile && UI.depth === 0 ? (
                    <SymbolView name={UI.menu ? 'chevron.down' : 'chevron.up'} size={8} weight="bold" tintColor={t.ink} />
                  ) : null}
                </View>
              </Pressable>
            </View>
          ) : null}
        </Glass>
      </Animated.View>
    </>
  );
}

function Tab({ t, i, hi, label, a11y, children }: { t: Theme; i: number; hi: number; label: string; a11y?: string; children: React.ReactNode }) {
  return (
    <Pressable
      onPress={() => goPage(i)}
      style={({ pressed }) => [s.tab, { transform: [{ scale: pressed ? 0.94 : 1 }] }]}
      accessibilityRole="button"
      accessibilityLabel={a11y || label}
      accessibilityState={{ selected: hi === i }}>
      <View style={{ opacity: hi === i ? 1 : 0.62 }}>{children}</View>
      <Text numberOfLines={1} style={[s.tabT, { color: t.ink, opacity: hi === i ? 1 : 0.62 }]}>
        {label}
      </Text>
    </Pressable>
  );
}

// your menu: Listen later, My likes and comments, Privacy and account, Sign out, Good to know
function Menu({ t, onSignOut }: { t: Theme; onSignOut: () => void }) {
  const close = (f: () => void) => () => {
    UI.menu = false;
    uiEmit();
    f();
  };
  const n = S.later.length;
  return (
    <Glass theme={t} radius={18} style={s.menu}>
      {S.laterOK ? (
        <MItem t={t} label="Listen later" onPress={close(nav.later)}>
          {n ? <Text style={[s.mCount, { color: t.soft }]}>{n}</Text> : null}
          <View style={{ flexDirection: 'row', marginLeft: 'auto' }}>
            {[0, 1, 2].map((k) => (
              <SymbolView key={k} name="bookmark" size={13} weight="light" tintColor={t.ink} style={{ marginLeft: -4, transform: [{ rotate: `${(k - 1) * 12}deg` }] }} />
            ))}
          </View>
        </MItem>
      ) : null}
      <MItem t={t} label="My likes and comments" onPress={close(nav.likes)} />
      <MItem t={t} label="Privacy and account" onPress={close(nav.settings)} />
      <View style={[s.hr, { backgroundColor: t.glbd }]} />
      <MItem t={t} label="Sign out" onPress={close(onSignOut)} />
      <View style={[s.hr, { backgroundColor: t.glbd }]} />
      <MItem t={t} label="Good to know" onPress={close(nav.goodToKnow)} />
    </Glass>
  );
}
function MItem({ t, label, onPress, children }: { t: Theme; label: string; onPress: () => void; children?: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.mItem, pressed && { backgroundColor: t.glf }]} accessibilityRole="menuitem">
      <Text style={[s.mText, { color: t.ink }]}>{label}</Text>
      {children}
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 10, right: 10, zIndex: 700 },
  bar: { padding: 6, gap: 6 },
  sw: { height: 36, borderRadius: 999, borderWidth: 1, flexDirection: 'row', alignItems: 'center', paddingLeft: 2, paddingRight: 10 },
  mag: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, height: '100%', fontFamily: F.regular, fontSize: 16, paddingVertical: 0 },
  tabs: { height: BAR_TABS, flexDirection: 'row' },
  bubble: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  tabT: { fontFamily: F.medium, fontSize: 11 },
  sug: { marginBottom: 12, paddingVertical: 6 },
  rh: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 6 },
  rhT: { fontFamily: F.medium, fontSize: 12.5 },
  sg: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 9 },
  sgT: { fontFamily: F.regular, fontSize: 14.5, flexShrink: 1 },
  sgM: { fontFamily: F.regular, fontSize: 12.5, marginTop: 1 },
  th: { width: 38, height: 38, borderRadius: 5 },
  tag: { fontFamily: F.semibold, fontSize: 11, borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  menu: { position: 'absolute', right: 0, bottom: BAR_H + 10, minWidth: 236, paddingVertical: 6 },
  mItem: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 11 },
  mText: { fontFamily: F.medium, fontSize: 15 },
  mCount: { fontFamily: F.regular, fontSize: 13 },
  hr: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
});
