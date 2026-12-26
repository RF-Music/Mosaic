import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useRef, useSyncExternalStore } from 'react';
import { Animated, Easing } from 'react-native';

import type { SongRef } from './store';

// The app's frame: five pages side by side (Home, Listen, Search, the day's Song and Word of the Day, and your profile) that you
// swipe between or tap in the bottom bar; other pages (a song, someone's profile, settings...) slide in over them.
// This keeps track of which page is showing, the bar's bubble, the menus, and how to open each page.

export const PAGES = ['home', 'listen', 'search', 'day', 'profile'] as const;
// where each page sits, in the pager and in the bottom bar
export const P = { home: 0, listen: 1, search: 2, day: 3, profile: 4 } as const;
// which of the five pages something is drawn on (-1: on a page that slid in over them), so it can tell whether it's showing
export const PageCtx = createContext(-1);

type Pager = { setPage: (i: number) => void; setPageWithoutAnimation: (i: number) => void; setScrollEnabled: (on: boolean) => void };

export const UI = {
  page: 0,
  // the page the bottom bar's bubble sits under, following your finger while you swipe
  pos: new Animated.Value(0),
  pager: null as Pager | null,
  // over the five pages: how many pages deep you've gone (0: on the five), and whether that page is one of your profile's own
  // (settings, Feel later...), so the bar lights up Profile, or a search's results, so it lights up Search
  depth: 0,
  profileDeep: false,
  searchDeep: false,
  // the bottom bar steps aside (a chat with someone)
  noBar: false,
  // straight back to the sign-in page (after deleting your account)
  signOutNow: null as null | (() => void),
  menu: false,
  bell: false,
  // which part of the day page shows: the choice, Song of the Day or Word of the Day
  day: 'today' as 'today' | 'sotd' | 'wotd',
  dayKey: 0,
  // the top bar tucks away as you scroll down a page (0 showing, 1 hidden), and the bottom bar shrinks (0 full size, 1 small);
  // tucked: whether they're tucked away right now
  hide: new Animated.Value(0),
  mini: new Animated.Value(0),
  tucked: false,
  // something on a page is being dragged sideways (a slider, a graph): the swipe between pages holds off
  locks: 0,
  // asks a page to scroll back to its top (Home, when you tap Home while on it; Profile likewise); tapping Search while on it puts
  // you in its box
  topKey: 0,
  profTop: 0,
  findKey: 0,
  // until when a jump between pages far apart is under way (the pager's own reports wait, so the bar's bubble can glide)
  jumpUntil: 0,
  // whose mosaic Listen scrolls through next time it opens (null: Home's list, with its filters)
  listenTo: null as string | null,
};

let v = 0;
const subs = new Set<() => void>();
export function uiEmit() {
  v++;
  subs.forEach((f) => f());
}
function sub(f: () => void) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}
export function useUI() {
  return useSyncExternalStore(sub, () => v);
}
// for something that only needs one thing about the frame (which page is showing, say): it redraws when that changes, not every time
export function useUISel<T extends string | number | boolean | null | undefined>(pick: () => T): T {
  return useSyncExternalStore(sub, pick);
}
// whether the page this is drawn on is the one showing (a page that slid in over the five always counts)
export function useShowing() {
  const page = useContext(PageCtx);
  return useUISel(() => page < 0 || (UI.page === page && UI.depth === 0));
}

export function closePops() {
  if (UI.menu || UI.bell) {
    UI.menu = false;
    UI.bell = false;
    uiEmit();
  }
}

export function lockPager(on: boolean) {
  UI.locks = Math.max(0, UI.locks + (on ? 1 : -1));
  UI.pager?.setScrollEnabled(UI.locks === 0);
}

// a finger is on a rating graph, sliding along it: the page holds still (no scrolling up or down, no swipe to the next song or
// across to another page) until it lets go. Each holdStill(true) is paired with one holdStill(false)
let still = 0;
const stillSubs = new Set<() => void>();
export function holdStill(on: boolean) {
  const was = still > 0;
  still = Math.max(0, still + (on ? 1 : -1));
  lockPager(on);
  if (was !== still > 0) stillSubs.forEach((f) => f());
}
// for anything a finger slides along (a rating graph, the stars, the part that plays): hold(true) as the finger lands and
// hold(false) as it lets go, and the page holds still in between; it lets go by itself if the thing goes away mid-slide
export function useHoldStill() {
  const on = useRef(false);
  useEffect(
    () => () => {
      if (on.current) {
        on.current = false;
        holdStill(false);
      }
    },
    [],
  );
  return useCallback((v: boolean) => {
    if (on.current === v) return;
    on.current = v;
    holdStill(v);
  }, []);
}
// for a page that scrolls: whether to hold still right now
export function useStill() {
  return useSyncExternalStore(
    (f) => {
      stillSubs.add(f);
      return () => {
        stillSubs.delete(f);
      };
    },
    () => still > 0,
  );
}

// show one of the five pages: from a page over them, go back down to the five first. A page next door slides in; one further away
// (Home to your profile, say) is shown straight away, without sliding through and drawing every page between, while the bar's
// bubble glides across to it
export function goPage(i: number, animate = true, keepDay = false) {
  closePops();
  if (UI.depth > 0) {
    try {
      if (router.canDismiss()) router.dismissAll();
    } catch {}
    UI.depth = 0;
    animate = false;
  }
  if (UI.page === i) {
    if (i === P.home) UI.topKey++;
    if (i === P.search) UI.findKey++;
    if (i === P.profile) UI.profTop++;
    if (i === P.day && UI.day !== 'today' && !keepDay) {
      UI.day = 'today';
      UI.dayKey++;
    }
    uiEmit();
    return;
  }
  const far = Math.abs(i - UI.page) > 1;
  UI.page = i;
  if (animate && !far) UI.pager?.setPage(i);
  else if (animate) {
    UI.jumpUntil = Date.now() + 320;
    UI.pager?.setPageWithoutAnimation(i);
    Animated.timing(UI.pos, { toValue: i, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  } else {
    UI.pager?.setPageWithoutAnimation(i);
    UI.pos.setValue(i);
  }
  uiEmit();
}

export function openDay(part: 'sotd' | 'wotd' | 'today') {
  UI.day = part;
  UI.dayKey++;
  goPage(P.day, true, true);
}

// both bars back as they were: the top bar showing straight away, the bottom bar back to full size (smoothly, with animate)
export function untuck(animate = false) {
  UI.tucked = false;
  UI.hide.setValue(0);
  if (animate) Animated.timing(UI.mini, { toValue: 0, duration: 200, useNativeDriver: false }).start();
  else UI.mini.setValue(0);
}

function push(pathname: string, params?: Record<string, string>) {
  closePops();
  UI.depth++;
  untuck(true);
  uiEmit();
  router.push({ pathname, params } as never);
}
export function popped() {
  UI.depth = Math.max(0, UI.depth - 1);
  uiEmit();
}

export function songParams(s: SongRef) {
  return {
    title: s.title,
    artist: s.artist,
    type: s.type || 'Song',
    art: s.art || '',
    tid: s.tid != null ? String(s.tid) : '',
    album: s.album || '',
  };
}
export function songFromParams(p: Record<string, string | string[] | undefined>): SongRef | null {
  const g = (k: string) => {
    const x = p[k];
    return Array.isArray(x) ? x[0] || '' : x || '';
  };
  if (!g('title')) return null;
  return {
    title: g('title'),
    artist: g('artist'),
    type: 'Song',
    art: g('art'),
    tid: g('tid') || null,
    album: g('album'),
  };
}

// scroll through someone's mosaic: Listen, with their tiled reviews one after another
export function scrollMosaic(name: string) {
  UI.listenTo = name;
  goPage(P.listen);
}

export const nav = {
  song: (s: SongRef, extra?: Record<string, string>) => push('/song', { ...songParams(s), ...(extra || {}) }),
  user: (name: string, me?: string | null) => (name === me ? goPage(P.profile) : push('/user', { name })),
  search: (q: string) => push('/search', { q }),
  // the Feel it page: a song to feel, or one of your reviews to edit
  log: (p: { id?: number | string; song?: SongRef; from?: string }) =>
    push('/log', { ...(p.id != null ? { id: String(p.id) } : {}), ...(p.song ? songParams(p.song) : {}), ...(p.from ? { from: p.from } : {}) }),
  logSearch: () => push('/log-search'),
  messages: (withUser?: string | null) => push('/messages', withUser ? { with: withUser } : undefined),
  settings: () => push('/settings'),
  editProfile: () => push('/edit-profile'),
  later: () => push('/later'),
  likes: () => push('/likes'),
  mosaics: () => push('/mosaics'),
  mosPreview: () => push('/mosaic-preview'),
  life: (name: string) => push('/life', { name }),
  goodToKnow: () => push('/good-to-know'),
  back: () => {
    if (router.canGoBack()) router.back();
  },
};
