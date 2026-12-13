import { router } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { Animated } from 'react-native';

import type { SongRef } from './store';

// The app's frame, as in the home-screen app: four pages side by side (Home, Listen, the day's Song and Word of the Day, and your
// profile) that you swipe between or tap in the bottom bar; other pages (a song, someone's profile, settings...) slide in over them.
// This keeps track of which page is showing, the bar's bubble, the menus, and how to open each page.

export const PAGES = ['home', 'listen', 'day', 'profile'] as const;

type Pager = { setPage: (i: number) => void; setPageWithoutAnimation: (i: number) => void; setScrollEnabled: (on: boolean) => void };

export const UI = {
  page: 0,
  // the page the bottom bar's bubble sits under, following your finger while you swipe
  pos: new Animated.Value(0),
  pager: null as Pager | null,
  // over the four pages: how many pages deep you've gone (0: on the four), and whether that page is one of your profile's own
  // (settings, Listen later...), so the bar lights up Profile
  depth: 0,
  profileDeep: false,
  // the bottom bar steps aside (a chat with someone)
  noBar: false,
  // straight back to the sign-in page (after deleting your account)
  signOutNow: null as null | (() => void),
  menu: false,
  bell: false,
  search: false,
  // which part of the day page shows: the choice, Song of the Day or Word of the Day
  day: 'today' as 'today' | 'sotd' | 'wotd',
  dayKey: 0,
  // the top bar tucks away as you scroll down a page (0 showing, 1 hidden)
  hide: new Animated.Value(0),
  // something on a page is being dragged sideways (a slider, a graph): the swipe between pages holds off
  locks: 0,
  // asks a page to scroll back to its top (Home, when you tap Home while on it; Profile likewise)
  topKey: 0,
  profTop: 0,
  // what Listen plays next time it opens: Home's list (with its filters), or your mosaic's tiled reviews
  listenSrc: 'home' as 'home' | 'mosaic',
};

let v = 0;
const subs = new Set<() => void>();
export function uiEmit() {
  v++;
  subs.forEach((f) => f());
}
export function useUI() {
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

// show one of the four pages: from a page over them, go back down to the four first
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
    if (i === 0) UI.topKey++;
    if (i === 3) UI.profTop++;
    if (i === 2 && UI.day !== 'today' && !keepDay) {
      UI.day = 'today';
      UI.dayKey++;
    }
    uiEmit();
    return;
  }
  UI.page = i;
  if (animate) UI.pager?.setPage(i);
  else {
    UI.pager?.setPageWithoutAnimation(i);
    UI.pos.setValue(i);
  }
  uiEmit();
}

export function openDay(part: 'sotd' | 'wotd' | 'today') {
  UI.day = part;
  UI.dayKey++;
  goPage(2, true, true);
}

function push(pathname: string, params?: Record<string, string>) {
  closePops();
  UI.depth++;
  UI.hide.setValue(0);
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
    type: g('type') === 'Album' ? 'Album' : 'Song',
    art: g('art'),
    tid: g('tid') || null,
    album: g('album'),
  };
}

export const nav = {
  song: (s: SongRef, extra?: Record<string, string>) => push('/song', { ...songParams(s), ...(extra || {}) }),
  user: (name: string, me?: string | null) => (name === me ? goPage(3) : push('/user', { name })),
  search: (q: string) => push('/search', { q }),
  // the Log page: a song or album to log, or one of your reviews to edit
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
