import { useEffect, useState } from 'react';

import { songDetails } from './info';
import { kvGet, kvSet } from './kv';
import { artistNames, askPlaces, countryName, inFull, mbGet, placeOf } from './places';
import { plain } from './preview';
import { season } from './season';
import { infoKey, type SongRef } from './store';
import { fold } from './util';

/* ---------- where and when a song first came out, for the Song of the Day ----------
   MusicBrainz knows the countries and days it was released in, and Apple usually has the day; the earliest is the one that counts, so a
   remaster or a greatest hits doesn't. Without a country, it says where the artist's from instead. Remembered for the last dozen
   songs. */

// d: when, as much of the date as is known. c: the country ('XW' is everywhere) and n: its name. f: where the artist's from
export type Release = { d: string; c: string; n: string; f: string; t?: number };

const OLD: Record<string, string> = { XE: 'Europe', SU: 'Soviet Union', YU: 'Yugoslavia', XC: 'Czechoslovakia', XG: 'East Germany', CS: 'Serbia and Montenegro' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// a song's name without the parts that only say which copy it is: (feat. …), (2018 Remaster), (Single Version). A remix, a dub or a live
// take keeps its name, since that's a song of its own
export function bareTitle(v: unknown) {
  const t = String(v ?? '');
  const b = t
    .replace(/\s*[([](?:(?:feat|ft|featuring|with)\b|bonus|single version|album version|original (?:mix|version)|mono|stereo|explicit|deluxe|[^()[\]]*\bremaster(?:ed)?\b)[^()[\]]*[)\]]/gi, '')
    .replace(/\s+[-–—]\s+(?:(?:[^-–—]*\s)?remaster(?:ed)?\b.*|single version|album version|mono|stereo)$/i, '')
    .trim();
  return b || t;
}
const isLive = (s: SongRef) => /\blive\b/i.test(s.title + ' ' + (s.album || ''));

async function ask(s: SongRef): Promise<Pick<Release, 'd' | 'c' | 'n'> | null> {
  const w = artistNames(s.artist);
  if (!w.length) return null;
  const q = 'recording:"' + bareTitle(s.title).replace(/["\\]/g, '') + '" AND artist:"' + w[w.length - 1] + '"';
  const go = (x: string) => mbGet('recording/?limit=100&query=' + encodeURIComponent(q + x), true);
  const j = await go(' AND status:official' + (isLive(s) ? '' : ' AND NOT secondarytype:live')).catch((e) => {
    if (e === 400) return go('');
    throw e;
  });
  return first(j, s);
}

// the first release in MusicBrainz's answer
export function first(j: any, s: SongRef): Pick<Release, 'd' | 'c' | 'n'> | null {
  const T = plain(bareTitle(s.title)),
    W = artistNames(s.artist).map(plain),
    live = isLive(s);
  const E: { d: string; c: string; n: string }[] = [];
  ((j && j.recordings) || []).forEach((r: any) => {
    const by = (r['artist-credit'] || []).some((c: any) => W.includes(plain(c.name)) || (c.artist && W.includes(plain(c.artist.name))));
    if (!by || plain(bareTitle(r.title)) !== T) return;
    (r.releases || []).forEach((v: any) => {
      if ((v.status && v.status !== 'Official') || (!live && ((v['release-group'] || {})['secondary-types'] || []).includes('Live'))) return;
      const ev: any[] = v['release-events'] && v['release-events'].length ? v['release-events'] : [{}];
      ev.forEach((e) => {
        const a = e.area || {},
          d = String(e.date || v.date || '');
        if (/^\d{4}(-\d\d){0,2}$/.test(d)) E.push({ d, c: (a['iso-3166-1-codes'] || [])[0] || v.country || '', n: a.name || '' });
      });
    });
  });
  if (!E.length) return null;
  // the earliest year, and within it the earliest of the dates that say most
  const y = E.map((e) => e.d.slice(0, 4)).sort()[0];
  const d = E.filter((e) => e.d.slice(0, 4) === y).sort((a, b) => b.d.length - a.d.length || (a.d < b.d ? -1 : 1))[0].d;
  const C = E.filter((e, i) => e.d === d && e.c && E.findIndex((x) => x.d === d && x.c === e.c) === i);
  if (!C.length) return { d, c: '', n: '' };
  // out in several places that day: everywhere, or their own country if it's one of them, or else the biggest
  if (C.length > 7 || C.some((e) => e.c === 'XW')) return { d, c: 'XW', n: '' };
  const home = fold((placeOf(s.artist) || '').split(', ').pop());
  const c = C.find((e) => home && fold(countryName(e.c)) === home) || C.find((e) => e.c === 'US') || C.find((e) => e.c === 'GB') || C[0];
  return { d, c: c.c, n: c.n };
}

export function mix(m: Pick<Release, 'd' | 'c' | 'n'> | null | undefined, i: { rel?: string; year?: string } | undefined, from: string): Release {
  const it = i ? (/-01-01$/.test(i.rel || '') ? i.rel!.slice(0, 4) : i.rel || i.year) || '' : '';
  // (Apple knows of a much earlier one: MusicBrainz hasn't got the first)
  const mb = m && it && +it.slice(0, 4) < +m.d.slice(0, 4) - 1 ? null : m;
  return mb ? { d: it.startsWith(mb.d) ? it : mb.d, c: mb.c, n: mb.n, f: from } : { d: it, c: '', n: '', f: from };
}

const going: Record<string, Promise<Release> | undefined> = {};
const kept = () => kvGet<Record<string, Release>>('ln_rel', {}) || {};
export function releaseOf(s: SongRef): Release | null {
  return kept()[infoKey(s)] || null;
}
export function loadRelease(s: SongRef): Promise<Release> {
  const k = infoKey(s),
    had = releaseOf(s),
    now = going[k];
  if (had) return Promise.resolve(had);
  if (now) return now;
  const p = (async () => {
    const [m, i] = await Promise.all([
      askPlaces([s.artist], undefined, true)
        .then(() => ask(s))
        .catch(() => undefined),
      songDetails(s).catch(() => undefined),
    ]);
    const o = mix(m, i, placeOf(s.artist) || '');
    // (kept once MusicBrainz has answered; if it couldn't be reached, it's asked again in a while)
    if (m === undefined) {
      setTimeout(() => delete going[k], 60000);
      return o;
    }
    const all = kept();
    Object.keys(all)
      .sort((a, b) => (all[b].t || 0) - (all[a].t || 0))
      .slice(11)
      .forEach((q) => delete all[q]);
    all[k] = { ...o, t: Date.now() };
    kvSet('ln_rel', all);
    return o;
  })();
  going[k] = p;
  return p;
}

// "Released in the UK on 11 July 1969"
export function releaseText(o: Release | null) {
  if (!o) return '';
  const p = /^(\d{4})(?:-(\d\d))?(?:-(\d\d))?$/.exec(o.d || '');
  const d = !p ? '' : p[3] ? ` on ${+p[3]} ${MONTHS[+p[2] - 1]} ${p[1]}` : p[2] ? ` in ${season(o.d).toLowerCase()}` : ` in ${p[1]}`;
  if (o.c === 'XW') return 'Released worldwide' + d;
  const c = o.c ? OLD[o.c] || (/^X/.test(o.c) ? '' : countryName(o.c)) || o.n : '';
  const the = /^(UK|USA|UAE|Netherlands|Philippines|Bahamas|Maldives|Gambia|Soviet Union|Czech Republic|Dominican Republic|.* Islands)$/.test(c) ? 'the ' : '';
  if (c) return 'Released in ' + the + c + d;
  return o.f ? 'From ' + inFull(o.f) + (d ? ', released' + d : '') : d ? 'Released' + d : '';
}

// the line about a song, as soon as it's known
export function useReleaseText(s: SongRef | null | undefined) {
  const k = s ? infoKey(s) : '';
  const [got, setGot] = useState<{ k: string; t: string }>(() => ({ k, t: s ? releaseText(releaseOf(s)) : '' }));
  useEffect(() => {
    if (!s) return;
    let live = true;
    loadRelease(s).then(
      (o) => live && setGot({ k, t: releaseText(o) }),
      () => {},
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k]);
  return got.k === k ? got.t : '';
}
