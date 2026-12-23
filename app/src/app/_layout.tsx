// one import per weight, so only these four font files go into the app
import { Montserrat_400Regular } from '@expo-google-fonts/montserrat/400Regular';
import { Montserrat_500Medium } from '@expo-google-fonts/montserrat/500Medium';
import { Montserrat_600SemiBold } from '@expo-google-fonts/montserrat/600SemiBold';
import { Montserrat_700Bold } from '@expo-google-fonts/montserrat/700Bold';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavTheme, router, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AuthScreen } from '@/components/auth-screen';
import { TipHost, ToastHost } from '@/components/bits';
import { BAR_H, BottomBar } from '@/components/bottom-bar';
import { NotesPop } from '@/components/notes-pop';
import { SdIntroHost } from '@/components/sd-intro';
import { WordBoxHost, wordTouch } from '@/components/word-box';
import type { WallMode } from '@/components/mosaic-wall';
import { TopBar } from '@/components/top-bar';
import * as api from '@/lib/api';
import { kvInit } from '@/lib/kv';
import { badge, usePushWiring } from '@/lib/push';
import { dmUnread, me, S, useSel } from '@/lib/store';
import { hideTip } from '@/lib/tip';
import { ThemeProvider, useTheme } from '@/lib/theme';
import { P, UI, uiEmit, untuck, useUISel } from '@/lib/ui';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, failed] = useFonts({
    Montserrat_400Regular,
    Montserrat_500Medium,
    Montserrat_600SemiBold,
    Montserrat_700Bold,
  });
  const [kv, setKv] = useState(false);
  useEffect(() => {
    kvInit().then(() => setKv(true));
  }, []);
  if (!(loaded || failed) || !kv) return null;
  return (
    <ThemeProvider>
      <Shell />
    </ThemeProvider>
  );
}

// your profile's own pages light up Profile in the bottom bar
const PROFILE_PAGES = /^\/(likes|settings|later|edit-profile|good-to-know|mosaic-preview)/;

function Shell() {
  const { t } = useTheme();
  // (only what the frame itself shows: a like, say, doesn't redraw any of this)
  const user = useSel(() => !!S.user);
  const unread = useSel(() => (S.user ? (me()?.notes || []).filter((n) => !n.read).length + dmUnread() : 0));
  const onListen = useUISel(() => UI.page === P.listen && UI.depth === 0);
  const noBar = useUISel(() => UI.noBar);
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const [phase, setPhase] = useState<'boot' | 'out' | 'in'>('boot');
  const [wall, setWall] = useState<WallMode | null>(null);

  // opening the app: signed in already? Then straight in; otherwise the sign-in page
  useEffect(() => {
    api
      .start()
      .then(
        (ok) => {
          setPhase(ok ? 'in' : 'out');
          if (!ok) setWall('idle');
        },
        () => {
          setPhase('out');
          setWall('idle');
        },
      )
      .finally(() => SplashScreen.hideAsync());
  }, []);

  // which page is showing: one of the five, or one that slid in over them
  useEffect(() => {
    UI.depth = pathname === '/' ? 0 : 1;
    UI.profileDeep = PROFILE_PAGES.test(pathname);
    UI.searchDeep = /^\/search/.test(pathname);
    UI.noBar = /^\/messages/.test(pathname) && UI.noBar;
    untuck(true);
    uiEmit();
  }, [pathname]);

  const signedIn = () => {
    UI.page = 0;
    UI.pos.setValue(0);
    setPhase('in');
    setWall('leave');
  };
  // signing out: the tiles turn in over the app, then the sign-in page appears in front of them
  const signOut = () => setWall('arrive');
  const wallDone = () => {
    if (wall === 'leave') setWall(null);
    else if (wall === 'arrive') {
      api.signOut().finally(() => {
        try {
          if (router.canDismiss()) router.dismissAll();
        } catch {}
        UI.page = 0;
        UI.pos.setValue(0);
        UI.menu = false;
        UI.bell = false;
        uiEmit();
        setPhase('out');
        setWall('idle');
      });
    }
  };

  UI.signOutNow = () => {
    try {
      if (router.canDismiss()) router.dismissAll();
    } catch {}
    UI.page = 0;
    UI.pos.setValue(0);
    setPhase('out');
    setWall('idle');
  };

  const inApp = phase === 'in' && user;
  usePushWiring(inApp);
  // the number on the app's icon follows what's unread
  useEffect(() => {
    if (inApp) badge();
  }, [inApp, unread]);
  const nav = t.dark ? DarkTheme : DefaultTheme;
  return (
    <NavTheme value={{ ...nav, colors: { ...nav.colors, background: t.bg, card: t.bg, primary: t.pop, text: t.ink, border: t.line } }}>
      {/* any touch starting anywhere (a scroll, another button) fades out the label under a tapped ?, and puts away an open word */}
      <View
        style={{ flex: 1, backgroundColor: t.bg }}
        onTouchStart={() => {
          hideTip();
          wordTouch();
        }}>
        <StatusBar style={t.dark || (onListen && inApp) ? 'light' : 'dark'} />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
          {/* iPhones take a slide to the right, anywhere on a page, as "go back": on the Log page that would be the stars or the part
              that plays being slid along, so it's off there (Back and Cancel leave it) */}
          <Stack.Screen name="log" options={{ gestureEnabled: false, fullScreenGestureEnabled: false }} />
        </Stack>
        {inApp && !onListen ? <TopBar /> : null}
        {inApp ? <NotesPop /> : null}
        {inApp ? <BottomBar onSignOut={signOut} hidden={noBar} /> : null}
        {inApp ? <SdIntroHost /> : null}
        <WordBoxHost bar={inApp && !noBar} through />
        <ToastHost bottom={inApp && !noBar ? Math.max(8, insets.bottom - 10) + BAR_H + 12 : insets.bottom + 20} />
        <TipHost />
        {wall ? <AuthScreen wall={wall} form={phase === 'out' && wall === 'idle'} onSignedIn={signedIn} onWallDone={wallDone} /> : null}
      </View>
    </NavTheme>
  );
}
