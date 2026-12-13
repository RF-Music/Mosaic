import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { kvGet, kvSet } from './kv';

// Mosaic's three looks, as on the website: Light, Dark and Evening (stored as "nice", like the site). Circadian mode switches
// between them through the day: light from 8am, evening from 5pm, dark from 11pm; or, following the sun where you are, light from
// sunrise, evening from sunset and dark two hours after it. All of it is kept on this phone.

export type ThemeName = 'light' | 'dark' | 'nice';

export type Theme = {
  name: ThemeName;
  dark: boolean;
  bg: string;
  surface: string;
  sunk: string;
  ink: string;
  soft: string;
  faint: string;
  line: string;
  accent: string;
  accentInk: string;
  pop: string;
  popInk: string;
  bad: string;
  // the glass of the top and bottom bars
  glbar: string;
  glbd: string;
  glf: string;
  glhi: string;
};

const BASE = { pop: '#ff63ad', popInk: '#2a0a1c', violet: '#8b6cff' };

export const THEMES: Record<ThemeName, Theme> = {
  light: {
    name: 'light',
    dark: false,
    bg: '#f7f7f3',
    surface: '#fdfdfb',
    sunk: '#ebebe5',
    ink: '#000000',
    soft: 'rgba(0,0,0,0.66)',
    faint: 'rgba(0,0,0,0.42)',
    line: '#dddcd4',
    accent: '#34323a',
    accentInk: '#ffffff',
    pop: '#ff4f9f',
    popInk: BASE.popInk,
    bad: '#c9524d',
    glbar: 'rgba(255,255,253,0.66)',
    glbd: 'rgba(30,30,24,0.1)',
    glf: 'rgba(255,255,255,0.55)',
    glhi: 'rgba(255,255,255,0.95)',
  },
  dark: {
    name: 'dark',
    dark: true,
    bg: '#0c0b0f',
    surface: '#16151a',
    sunk: '#070609',
    ink: '#ffffff',
    soft: 'rgba(255,255,255,0.72)',
    faint: 'rgba(255,255,255,0.45)',
    line: '#28262e',
    accent: '#ebe6e0',
    accentInk: '#1b1a1f',
    pop: BASE.pop,
    popInk: BASE.popInk,
    bad: '#e8837d',
    glbar: 'rgba(16,15,20,0.56)',
    glbd: 'rgba(255,255,255,0.12)',
    glf: 'rgba(255,255,255,0.05)',
    glhi: 'rgba(255,255,255,0.15)',
  },
  nice: {
    name: 'nice',
    dark: true,
    bg: '#00031a',
    surface: '#060d30',
    sunk: '#00020f',
    ink: '#e4e4e7',
    soft: 'rgba(228,228,231,0.74)',
    faint: 'rgba(228,228,231,0.46)',
    line: '#111a46',
    accent: '#e4e4e7',
    accentInk: '#00031a',
    pop: BASE.pop,
    popInk: BASE.popInk,
    bad: '#e8837d',
    glbar: 'rgba(4,10,42,0.55)',
    glbd: 'rgba(190,205,255,0.15)',
    glf: 'rgba(160,180,255,0.06)',
    glhi: 'rgba(215,225,255,0.17)',
  },
};

// Listen is always dark, whatever the look
export const LISTEN_THEME: Theme = { ...THEMES.dark, bg: '#050507', surface: '#25242a', line: '#37353d' };

/* ---------- circadian mode ---------- */
export type Circ = { on?: boolean; sun?: boolean; lat?: number; lon?: number; at?: number };

// sunrise and sunset (local hours) at a place on a day: the Almanac for Computers' method, good to a minute or two; null where the
// sun doesn't rise or set that day
function sun(lat: number, lon: number, d: Date) {
  const R = Math.PI / 180,
    N = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5),
    lh = lon / 15;
  function t(rise: boolean) {
    const tt = N + ((rise ? 6 : 18) - lh) / 24,
      M = 0.9856 * tt - 3.289;
    let L = M + 1.916 * Math.sin(M * R) + 0.02 * Math.sin(2 * M * R) + 282.634;
    L = ((L % 360) + 360) % 360;
    let RA = Math.atan(0.91764 * Math.tan(L * R)) / R;
    RA = ((RA % 360) + 360) % 360;
    RA = (RA + Math.floor(L / 90) * 90 - Math.floor(RA / 90) * 90) / 15;
    const sd = 0.39782 * Math.sin(L * R),
      cd = Math.cos(Math.asin(sd)),
      ch = (Math.cos(90.833 * R) - sd * Math.sin(lat * R)) / (cd * Math.cos(lat * R));
    if (ch > 1 || ch < -1) return null;
    const H = (rise ? 360 - Math.acos(ch) / R : Math.acos(ch) / R) / 15,
      T = H + RA - 0.06571 * tt - 6.622,
      UT = (((T - lh) % 24) + 24) % 24;
    const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) + UT * 36e5);
    return x.getHours() + x.getMinutes() / 60;
  }
  const r = t(true),
    s = t(false);
  return r == null || s == null ? null : { rise: r, set: s };
}

// the day's three parts: when light starts, when evening starts, when dark starts (hours)
export function circTimes(c: Circ, now: Date) {
  let rise = 8,
    set = 17,
    dk = 23;
  if (c && c.sun && Number.isFinite(c.lat) && Number.isFinite(c.lon)) {
    const st = sun(+c.lat!, +c.lon!, now);
    if (st) {
      rise = st.rise;
      set = Math.min(st.set, 22);
      dk = Math.min(st.set + 2, 24);
    }
  }
  return { light: rise, evening: set, dark: dk };
}

function circTheme(c: Circ, now: Date): ThemeName {
  const h = now.getHours() + now.getMinutes() / 60,
    t = circTimes(c, now);
  return h >= t.light && h < t.evening ? 'light' : h >= t.evening && h < t.dark ? 'nice' : 'dark';
}

export function hm(h: number) {
  let H = Math.floor(h),
    M = Math.round((h - H) * 60);
  if (M === 60) {
    H++;
    M = 0;
  }
  return String(H % 24).padStart(2, '0') + ':' + String(M).padStart(2, '0');
}

/* ---------- the provider ---------- */
type Ctx = {
  t: Theme;
  chosen: ThemeName;
  circ: Circ;
  setTheme: (n: ThemeName) => void;
  setCirc: (c: Circ) => void;
};
const ThemeCtx = createContext<Ctx>({ t: THEMES.dark, chosen: 'dark', circ: {}, setTheme: () => {}, setCirc: () => {} });

function current(chosen: ThemeName, circ: Circ): ThemeName {
  return circ.on ? circTheme(circ, new Date()) : chosen;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [chosen, setChosen] = useState<ThemeName>(() => {
    const v = kvGet<string>('ln_theme', 'dark');
    return v === 'light' || v === 'nice' || v === 'dark' ? v : 'dark';
  });
  const [circ, setCircS] = useState<Circ>(() => {
    const c = kvGet<Circ | null>('ln_circ', null);
    return c && typeof c === 'object' ? c : {};
  });
  const [name, setName] = useState<ThemeName>(() => current(chosen, circ));

  // circadian mode: look again every minute and whenever the app comes back
  useEffect(() => {
    const look = () => setName(current(chosen, circ));
    look();
    const iv = setInterval(look, 60000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') look();
    });
    return () => {
      clearInterval(iv);
      sub.remove();
    };
  }, [chosen, circ]);

  const value = useMemo<Ctx>(
    () => ({
      t: THEMES[name],
      chosen,
      circ,
      setTheme: (n) => {
        // picking a look turns circadian mode off, as on the site
        const c = { ...circ, on: false };
        kvSet('ln_circ', c);
        setCircS(c);
        kvSet('ln_theme', n);
        setChosen(n);
      },
      setCirc: (c) => {
        kvSet('ln_circ', c);
        setCircS(c);
      },
    }),
    [name, chosen, circ],
  );
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export function useTheme() {
  return useContext(ThemeCtx);
}

export const F = {
  regular: 'Montserrat_400Regular',
  medium: 'Montserrat_500Medium',
  semibold: 'Montserrat_600SemiBold',
  bold: 'Montserrat_700Bold',
} as const;

export const POP = BASE.pop;
export const VIOLET = BASE.violet;
