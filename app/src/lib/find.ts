import { useEffect, useState } from 'react';

import { askPlaces, placeOf, placeWords } from './places';
import type { Review } from './store';
import { fold } from './util';

/* ---------- searching one person's reviews (on profiles): by what they felt, the song, who it's by, or where they're from ----------
   Every word you type has to match, from the start of a word (so "uk" finds the UK, not Bukem); only when nothing does can it be from
   anywhere in one. Capitals, accents and punctuation don't matter ("bjork" finds Björk). */
export function tidy(t: string) {
  return fold(t)
    .replace(/\$/g, 's')
    .replace(/&/g, ' and ')
    .replace(/['’‘`.]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
}
const words = (r: Review) => ' ' + tidy([r.text, r.title, r.artist, placeWords(placeOf(r.artist))].join(' , '));
// (languages written without spaces match anywhere)
const NOSPACE = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7ff]/;
export function findReviews(l: Review[], q: string) {
  const ws = tidy(q).split(' ').filter(Boolean);
  if (!ws.length) return l;
  const hs = l.map(words);
  const by = (any: boolean) => l.filter((_, i) => ws.every((w) => hs[i].includes((any || NOSPACE.test(w) ? '' : ' ') + w)));
  const m = by(false);
  return m.length ? m : by(true);
}

// where someone's artists are from, so their reviews can be found by it: any not known yet are asked about once the page has settled (or
// straight away, once you're searching). n: a number that changes as the answers come in; busy: some are still on their way
export function usePlaces(l: Review[], now: boolean) {
  const [n, set] = useState(0);
  const [busy, setBusy] = useState(false);
  const who = [...new Set(l.map((r) => r.artist))].filter((a) => placeOf(a) === null);
  const key = who.join('|');
  useEffect(() => {
    if (!key) return setBusy(false);
    let live = true;
    const tm = setTimeout(
      () => {
        setBusy(true);
        askPlaces(key.split('|'), () => live && set((x) => x + 1)).then(() => {
          if (!live) return;
          setBusy(false);
          set((x) => x + 1);
        });
      },
      now ? 0 : 1500,
    );
    return () => {
      live = false;
      clearTimeout(tm);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, l.length]);
  return { n, busy };
}
