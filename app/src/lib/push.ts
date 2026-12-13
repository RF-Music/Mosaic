import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';

import * as api from './api';
import { kvGet, kvSet } from './kv';
import { dmUnread, me, S } from './store';
import { supabase } from './supabase';
import { toast } from './toast';
import { goPage, nav, UI, uiEmit } from './ui';

/* ---------- phone notifications, as on the website: turned on per phone from the bell. This phone's push token is saved with
   Mosaic (save_push_sub, kind 'expo'); when someone likes, comments, follows, tiles or messages, Supabase's "push" function sends
   it through Expo to this phone. Tapping one opens the bell or the chat. The app's icon shows how many notifications and
   messages are unread ---------- */
export const PUSH = {
  ok: Device.isDevice && Platform.OS === 'ios',
  on: false,
  busy: false,
  perm: 'undetermined' as 'granted' | 'denied' | 'undetermined',
  token: null as string | null,
};
let v = 0;
const subs = new Set<() => void>();
function bump() {
  v++;
  subs.forEach((f) => f());
}
export function usePush() {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => {
        subs.delete(f);
      };
    },
    () => v,
  );
}
export function pushState(): 'on' | 'off' | 'blocked' | 'none' {
  if (!PUSH.ok) return 'none';
  if (PUSH.perm === 'denied') return 'blocked';
  return PUSH.on ? 'on' : 'off';
}

// you turned them off on this phone, so opening the app doesn't turn them back on
const OFF = 'ln_push_off';
function projectId(): string | undefined {
  return (Constants.expoConfig?.extra as any)?.eas?.projectId ?? (Constants as any).easConfig?.projectId;
}
async function token() {
  if (PUSH.token) return PUSH.token;
  const t = await Notifications.getExpoPushTokenAsync({ projectId: projectId() });
  PUSH.token = t.data;
  return t.data;
}
async function save(tk: string) {
  const r = await supabase.rpc('save_push_sub', { p_endpoint: tk, p_key: '', p_auth: '', p_kind: 'expo' });
  if (r.error) throw r.error;
}
function permOf(p: Notifications.NotificationPermissionsStatus): typeof PUSH.perm {
  return p.granted ? 'granted' : p.status === 'denied' ? 'denied' : 'undetermined';
}

export async function pushOn() {
  if (!PUSH.ok || PUSH.busy) return;
  PUSH.busy = true;
  bump();
  try {
    const p = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: true } });
    PUSH.perm = permOf(p);
    if (!p.granted) return;
    await save(await token());
    kvSet(OFF, false);
    PUSH.on = true;
    supabase.rpc('push_test').then(
      () => {},
      () => {},
    );
    badge(true);
  } catch {
    toast('Couldn’t turn on notifications just now. Try again in a moment.');
  } finally {
    PUSH.busy = false;
    bump();
  }
}
export async function pushOff() {
  try {
    const tk = PUSH.token || (await token().catch(() => null));
    if (tk) await supabase.rpc('drop_push_sub', { p_endpoint: tk });
  } catch {}
  kvSet(OFF, true);
  PUSH.on = false;
  bump();
}
// signing out: forget this phone for that account (it can be turned on again for whoever signs in next)
export function pushForget(): Promise<void> {
  Notifications.setBadgeCountAsync(0).catch(() => {});
  LAST = -1;
  const tk = PUSH.token;
  PUSH.on = false;
  bump();
  if (!PUSH.ok || !tk) return Promise.resolve();
  return Promise.race([
    Promise.resolve(supabase.rpc('drop_push_sub', { p_endpoint: tk })).then(
      () => {},
      () => {},
    ),
    new Promise<void>((ok) => setTimeout(ok, 1500)),
  ]);
}
// on opening: if this phone already has notifications on, its token is saved again under whoever's signed in
export async function pushSync() {
  if (!PUSH.ok || !S.user) return;
  try {
    const p = await Notifications.getPermissionsAsync();
    PUSH.perm = permOf(p);
    if (p.granted && !kvGet<boolean>(OFF, false)) {
      await save(await token());
      PUSH.on = true;
    } else PUSH.on = false;
  } catch {
    PUSH.on = false;
  }
  bump();
  badge(true);
}

// the number on the app's icon: unread notifications and messages
let LAST = -1;
export function badge(force?: boolean) {
  if (!PUSH.ok || PUSH.perm !== 'granted') return;
  const a = S.user ? me() : null;
  const n = a ? (a.notes || []).filter((x) => !x.read).length + dmUnread() : 0;
  if (n === LAST && !force) return;
  LAST = n;
  Notifications.setBadgeCountAsync(n).catch(() => {});
}

// a notification tapped: the bell for likes, comments, follows and tiles; the chat for a message
function openUrl(url: string) {
  const o = /[?&]open=(\w+)/.exec(url);
  if (!o || !S.user) return;
  if (o[1] === 'msgs' && S.msgOK) {
    const w = /[?&]with=([^&]+)/.exec(url);
    let who: string | null = null;
    try {
      who = w ? decodeURIComponent(w[1]) : null;
    } catch {}
    nav.messages(who);
  } else if (o[1] === 'notes') {
    goPage(0);
    UI.bell = true;
    uiEmit();
  }
}
const urlOf = (r: Notifications.NotificationResponse | null) => String((r && (r.notification.request.content.data as any)?.url) || '');

// while you're in the app: a message from the person whose chat is open doesn't pop up (it's right there), and anything new
// fetches the latest
Notifications.setNotificationHandler({
  handleNotification: async (n) => {
    const url = String((n.request.content.data as any)?.url || '');
    const w = /[?&]open=msgs&with=([^&]+)/.exec(url);
    let inChat = false;
    try {
      inChat = !!w && api.DMWATCH.with === decodeURIComponent(w[1]);
    } catch {}
    return { shouldShowBanner: !inChat, shouldShowList: !inChat, shouldPlaySound: false, shouldSetBadge: false };
  },
});

export function usePushWiring(inApp: boolean) {
  useEffect(() => {
    api.setPushForget(pushForget);
  }, []);
  useEffect(() => {
    if (!PUSH.ok || !inApp) return;
    pushSync();
    const a = Notifications.addNotificationResponseReceivedListener((r) => {
      openUrl(urlOf(r));
      Notifications.clearLastNotificationResponseAsync().catch(() => {});
    });
    const b = Notifications.addNotificationReceivedListener(() => api.bgRefresh(true));
    // opened by tapping one while the app was closed
    Notifications.getLastNotificationResponseAsync().then(
      (r) => {
        if (!r) return;
        openUrl(urlOf(r));
        Notifications.clearLastNotificationResponseAsync().catch(() => {});
      },
      () => {},
    );
    // back in the app (perhaps from turning them on in the phone's settings)
    const st = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      Notifications.getPermissionsAsync().then(
        (p) => {
          if (permOf(p) !== PUSH.perm) pushSync();
          else badge(true);
        },
        () => {},
      );
    });
    return () => {
      a.remove();
      b.remove();
      st.remove();
    };
  }, [inApp]);
}
