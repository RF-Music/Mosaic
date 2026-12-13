import { useEffect, useReducer } from 'react';

import { GAL, GCORE, GLIST, GPH, GWD } from './genres-data';
import { S } from './store';
import { supabase } from './supabase';
import { toast } from './toast';
import { fold } from './util';

// Genres people nominate for a song, as on the website: up to 10 per person per song, kept in song_genres. Only genres go in: every
// word has to be a music word, and it has to name a genre (a genre word or a known phrase). Near-misses ("jaaz") are offered back
// as the real word.

type Row = { g: string; u: string };
const GEN: Record<string, Row[]> = {};
const subs = new Set<() => void>();
function paint() {
  subs.forEach((f) => f());
}
export function useGenres(k: string | null) {
  const [, bump] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    subs.add(bump);
    return () => {
      subs.delete(bump);
    };
  }, []);
  useEffect(() => {
    if (k) genLoad(k);
  }, [k]);
  return k ? GEN[k] || null : null;
}

function genTok(g: string) {
  return g.match(/[a-z0-9&]+/g) || [];
}
function genOK(g: string) {
  const ts = genTok(g);
  if (!ts.length || !ts.every((t) => GWD.has(t))) return false;
  if (ts.some((t) => GCORE.has(t))) return true;
  const s = ' ' + ts.join(' ') + ' ';
  return GPH.some((p) => s.indexOf(' ' + p + ' ') > -1);
}
function lev(a: string, b: string) {
  let p: number[] = [];
  for (let j = 0; j <= b.length; j++) p[j] = j;
  for (let i = 1; i <= a.length; i++) {
    const q = [i];
    for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    p = q;
  }
  return p[b.length];
}
function genNear(t: string) {
  if (t.length < 4) return null;
  const lim = t.length > 6 ? 2 : 1;
  let best: string | null = null,
    bd = lim + 1;
  GWD.forEach((w) => {
    if (w.length < 3 || Math.abs(w.length - t.length) > lim) return;
    const d = lev(t, w);
    if (d < bd) {
      bd = d;
      best = w;
    }
  });
  return best;
}
export function genNorm(t: string) {
  return fold(t)
    .replace(/[^a-z0-9 &'+./-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')
    .slice(0, 24)
    .replace(/[^a-z0-9]+$/, '');
}
// {g} when it's a genre; {g, near} when a word or two was mistyped and this is probably what was meant; null otherwise
export function genFix(raw: string): { g: string; near?: boolean } | null {
  let g = genNorm(raw);
  if (g.length < 2) return null;
  g = GAL[g] || g;
  if (genOK(g)) return { g };
  let bad = false;
  let f = g.replace(/[a-z0-9&]+/g, (t) => {
    if (GWD.has(t)) return t;
    const c = genNear(t);
    if (!c) {
      bad = true;
      return t;
    }
    return c;
  });
  if (bad) return null;
  f = GAL[f] || f;
  return genOK(f) && f.length <= 24 ? { g: f, near: true } : null;
}
// suggestions as you type: once three letters are in, up to six genres that match (ones that start with what you typed first)
export function genSuggest(raw: string) {
  const q = genNorm(raw);
  if (q.length < 3) return [];
  const st: string[] = [],
    inn: string[] = [];
  GLIST.forEach((g) => {
    const f = fold(g);
    if (f.indexOf(q) === 0) st.push(g);
    else if (f.indexOf(q) > -1) inn.push(g);
  });
  const ms = st.concat(inn).slice(0, 6);
  return ms.length === 1 && fold(ms[0]) === q ? [] : ms;
}

export function genLoad(k: string, force?: boolean) {
  if (GEN[k] && !force) return Promise.resolve();
  return Promise.resolve(supabase.from('song_genres').select('genre,user_id').eq('song_key', k).limit(3000))
    .then((r) => {
      if (r.error) throw r.error;
      GEN[k] = ((r.data as any[]) || []).map((x) => ({ g: x.genre, u: x.user_id }));
      paint();
    })
    .catch(() => {
      GEN[k] = GEN[k] || [];
      paint();
    });
}

// the words people have given this song, biggest (most votes) first, with how many and whether one is yours
export function genWords(k: string) {
  const rows = GEN[k] || [];
  const c: Record<string, number> = {},
    mine: Record<string, 1> = {};
  rows.forEach((x) => {
    c[x.g] = (c[x.g] || 0) + 1;
    if (x.u === S.uid) mine[x.g] = 1;
  });
  const ws = Object.keys(c)
    .sort((a, b) => c[b] - c[a] || (a < b ? -1 : 1))
    .slice(0, 30);
  const top = c[ws[0]] || 1;
  return ws.map((w) => ({ w, n: c[w], mine: !!mine[w], t: top > 1 ? Math.pow((c[w] - 1) / (top - 1), 0.75) : 0.45 }));
}

// tap a word to add your vote, or take yours away
export function genToggle(k: string, g: string) {
  if (!S.user || !S.uid) return;
  const me = S.uid,
    rows = GEN[k] || (GEN[k] = []),
    has = rows.some((x) => x.u === me && x.g === g);
  if (!has && rows.filter((x) => x.u === me).length >= 10) {
    toast('You can nominate up to 10 genres for a song. Tap one of yours to take it away first.');
    return;
  }
  if (has) GEN[k] = rows.filter((x) => !(x.u === me && x.g === g));
  else rows.push({ g, u: me });
  paint();
  const p = has
    ? supabase.from('song_genres').delete().eq('song_key', k).eq('genre', g).eq('user_id', me)
    : supabase.from('song_genres').insert({ song_key: k, genre: g });
  const sync = () => genLoad(k, true);
  Promise.resolve(p).then(
    (r) => {
      if (r && r.error)
        toast(has ? "Couldn't take that away. Try again." : /genre/.test(r.error.message || '') ? 'That doesn’t look like a genre.' : "Couldn't nominate that. Try again.");
      sync();
    },
    () => {
      toast("Couldn't save that. Check your connection.");
      sync();
    },
  );
}

// the box to nominate a genre: a near-miss is offered back first; returns what should stay in the box
export function genSubmit(raw: string, k: string): string {
  if (genNorm(raw).length < 2) return raw;
  const x = genFix(raw);
  if (!x) {
    toast('That doesn’t look like a genre. Try something like house, jazz or drill.');
    return raw;
  }
  if (x.near) {
    toast('Did you mean “' + x.g + '”? Tap Done to nominate it.');
    return x.g;
  }
  if ((GEN[k] || []).some((r) => r.u === S.uid && r.g === x.g)) {
    toast('You’ve already nominated “' + x.g + '” for this one');
    return '';
  }
  genToggle(k, x.g);
  return '';
}

export { GLIST };
