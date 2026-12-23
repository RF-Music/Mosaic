import { SITE } from './supabase';

// The dictionary, as on the website: tap a word in a review, in any language, and a box says what it means in your own (READ: the
// language your phone is set to). Meanings come from Mosaic's own server first (an AI model writes them in plain everyday words; the
// review goes along with the word, so one that's spelled the same in two languages is read in the right one), then, for English, the
// Free Dictionary API (Wiktionary) and WordNet's short everyday ones (via Datamuse), and for names the dictionary doesn't have,
// Wikipedia's one-line description. A meaning that uses the word itself, a form of it or a word like it is always left out.

export const DWORD = /[\p{L}\p{M}][\p{L}\p{M}'’\u200c\u200d-]*/gu;

export const READ = (() => {
  try {
    return (/^[a-z]{2,3}/.exec(Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase()) || ['en'])[0];
  } catch {
    return 'en';
  }
})();

// languages written without spaces (Chinese, Japanese, Thai...)
export const NOSP = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

// a text split into words and what's between them. Where there are no spaces, words are found with the phone's own word finder if it
// has one; otherwise the whole run is one tap, and its meaning is what all of it says
export function wordBits(text: string): { w: boolean; t: string }[] {
  const out: { w: boolean; t: string }[] = [];
  const re = new RegExp(DWORD.source, 'gu');
  let last = 0,
    m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ w: false, t: text.slice(last, m.index) });
    last = m.index + m[0].length;
    const Seg = NOSP.test(m[0]) ? (Intl as any).Segmenter : null;
    if (Seg) {
      try {
        for (const x of new Seg(undefined, { granularity: 'word' }).segment(m[0])) out.push({ w: x.isWordLike !== false, t: x.segment });
        continue;
      } catch {}
    }
    out.push({ w: true, t: m[0] });
  }
  if (last < text.length) out.push({ w: false, t: text.slice(last) });
  return out;
}

// a language's name, in the reader's language
export function langName(code: string, name = '') {
  if (code)
    try {
      const n = new Intl.DisplayNames([READ], { type: 'language' }).of(code);
      if (n && n !== code) return n.charAt(0).toUpperCase() + n.slice(1);
    } catch {}
  return name;
}

// the feeling a word carries: the two colours that drift behind its meaning, and how many seconds they take
export const MOODS: Record<string, [string, string, number]> = {
  joy: ['#ffb43a', '#ff6f61', 6],
  love: ['#ff4f7b', '#ff9a8b', 9],
  calm: ['#2fc6b0', '#5a9dff', 15],
  longing: ['#8b6cff', '#e58ac8', 13],
  sadness: ['#4b7bff', '#6fb7d6', 15],
  anger: ['#ff4433', '#ff9130', 5],
  fear: ['#7a3fe0', '#2b8f6a', 7],
  wonder: ['#c05cff', '#3fd0f5', 9],
  energy: ['#ff4fa3', '#ffb43a', 5],
  neutral: ['#ff63ad', '#8b6cff', 10],
};

export type Sense = { p: string; t: string; ex?: string };
// what the server says about a word: its meanings, its language (code, and its name in English), how it sounds, the closest word in
// the reader's language, the whole review in it, and the feeling it carries
export type Ai = { senses: Sense[]; code: string; lang: string; say: string; tr: string; line: string; mood: string };
export type Look = {
  word: string;
  code?: string;
  lang?: string;
  say?: string;
  tr?: string;
  line?: string;
  mood?: string;
  senses?: Sense[];
  ai?: boolean;
  wiki?: { d: string; u: string } | null;
  none?: boolean;
  err?: boolean;
};

const J: Record<string, Promise<any[] | null>> = {};
const DM: Record<string, Promise<string[] | null>> = {};
const AI: Record<string, Promise<Ai | null>> = {};
const WK: Record<string, Promise<{ d: string; u: string } | null>> = {};
const C: Record<string, Promise<Look>> = {};
const SH: Record<string, string> = {};

export function dictClean(d0: string) {
  const d = String(d0 || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[,;:]?\s*\b(?:whether|or|and|but|such as|especially|including|for example|as)\s*$/i, '');
  return d && !/[.!?)”"…。！？।]$/.test(d) && !NOSP.test(d.slice(-1)) ? d + '.' : d;
}
function dictTries(word: string) {
  const tries = [word];
  let m: RegExpExecArray | null;
  if ((m = /^(.{3,}?)(?:'s|’s|es|s|ed|d|ing|ly)$/.exec(word))) tries.push(m[1]);
  if (/ies$/.test(word)) tries.push(word.slice(0, -3) + 'y');
  return tries;
}
function wikiShort(t0: string) {
  let t = String(t0 || '')
    .trim()
    .replace(/^[-'’]+|[-'’]+$/g, '');
  if (t.length < 2) return Promise.resolve(null);
  t = t.charAt(0).toUpperCase() + t.slice(1);
  return (
    WK[t] ||
    (WK[t] = fetch('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(t))
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (j: any) => {
          if (!j || j.type === 'disambiguation') return null;
          let d = String(j.description || '').trim() || String(j.extract || '').split(/\.\s/)[0];
          if (!d) return null;
          d = d.charAt(0).toUpperCase() + d.slice(1);
          return { d: /[.!?]$/.test(d) ? d : d + '.', u: (j.content_urls && j.content_urls.mobile && j.content_urls.mobile.page) || '' };
        },
        () => null,
      ))
  );
}

const DNERD =
  /\b(?:physics|chemistry|chemical|biology|biological|anatomy|anatomical|medicine|medicinal|medical|pathology|mathematics|mathematical|geometry|algebra|statistics|statistical|computing|computers?|electrical|electronic|electromagnetic|particles?|radiation|thermodynamic|quantum|molecules?|molecular|atoms?|atomic|organisms?|tissues?|genes?|genetic|proteins?|enzymes?|bacteria|vaporize|vapou?r|amplitude|velocity|momentum|kinetic|motive power|voltage|circuit|equation|theorem|integer|matrix|vector|nautical|prosody|linguistics|phonetics|phonology|zoology|botany|geology|astronomy|bowels|viscera|secreted|laxative|hypnosis|drug|disease|symptom|surgery|surgical|taxonomy|genus|species|purgative)\b/i;
const DFORM =
  /^(?:(?:present|past) participle|simple past|past tense|plural|third[- ]person|alternative (?:form|spelling)|comparative|superlative|misspelling|obsolete (?:form|spelling)|archaic (?:form|spelling)|inflection)\b[^.]*\bof\b/i;
const DPOS: Record<string, string> = { n: 'noun', v: 'verb', adj: 'adjective', adv: 'adverb', u: '' };

function dPlain(t0: string, strict: boolean) {
  let s = String(t0 || '')
    .replace(/\s+/g, ' ')
    .trim();
  const m = /^\(([^)]*)\)\s*/.exec(s),
    lab = m ? m[1] : '';
  s = s.replace(/^\([^)]*\)\s*/, '');
  if (DFORM.test(s) || /^(?:obsolete|archaic|dated|rare|historical)\b/i.test(lab) || (strict && lab && !/music/i.test(lab) && DNERD.test(lab))) return '';
  s = s
    .split(';')[0]
    .replace(/\s+-\s+[A-Z][^;]*$/, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+([,.])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s || (strict && DNERD.test(s))) return '';
  if (s.length > 110) {
    s = s.slice(0, 110);
    s = s.slice(0, s.lastIndexOf(' ')).replace(/[,:]$/, '') + '…';
  }
  return dictClean(s.charAt(0).toUpperCase() + s.slice(1));
}
type Cand = { p: string; t: string; ex?: string; w: number; i: number };
function dCands(j: any[] | null, dm: string[] | null) {
  const c: Cand[] = [],
    n: Record<string, number> = {};
  (dm || []).forEach((x) => {
    const k = String(x).split('\t'),
      p = DPOS[k[0]] != null ? DPOS[k[0]] : k[0];
    n['w' + p] = n['w' + p] || 0;
    c.push({ p, t: k.slice(1).join(' '), w: 1, i: n['w' + p]++ });
  });
  (j || []).slice(0, 2).forEach((e: any) => {
    (e.meanings || []).forEach((m: any) => {
      (m.definitions || []).slice(0, 5).forEach((d: any, i: number) => {
        c.push({ p: String(m.partOfSpeech || ''), t: d.definition, ex: d.example, w: 0, i });
      });
    });
  });
  return c;
}

/* is b a form or close relative of a, so it can't be used to explain a? The same word with other endings (swoop, swooping;
   syncopate, syncopation), or one that looks like it: the same consonants in the same order (swoop, sweep) or one letter off */
function wBase(w0: string) {
  let w = String(w0 || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z]/g, '');
  const m = /^(.{3,}?)(?:ingly|edly|ings|ing|ies|ied|ers|er|ed|es|ly|s|y)$/.exec(w);
  if (m) w = m[1];
  return w.replace(/(.)\1$/, '$1').replace(/e$/, '');
}
function wSkel(w: string) {
  return (
    w.charAt(0) +
    w
      .slice(1)
      .replace(/[aeiouy]/g, '')
      .replace(/(.)\1+/g, '$1')
  );
}
function wLev1(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0,
    j = 0,
    d = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++d > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return d + (a.length - i) + (b.length - j) <= 1;
}
export function wKin(a0: string, b0: string) {
  const a = wBase(a0),
    b = wBase(b0);
  if (!a || !b) return false;
  if (a === b) return true;
  const n = Math.min(a.length, b.length);
  if (n >= 4 && (b.indexOf(a.slice(0, Math.max(4, a.length - 1))) === 0 || a.indexOf(b.slice(0, Math.max(4, b.length - 1))) === 0)) return true;
  const sa = wSkel(a);
  if (sa.length >= 3 && sa === wSkel(b)) return true;
  return n >= 5 && wLev1(a, b);
}
// does a meaning lean on the word it explains (or one like it)?
export function wCirc(w: string, t: string) {
  const ps = String(w || '').split(/\s+/);
  return String(t || '')
    .split(/[^\p{L}'’]+/u)
    .some((x) => x.length > 2 && ps.some((p) => wKin(p, x)));
}
function dRank(c: Cand[], strict: boolean, w: string) {
  const ok: (Sense & { o: number; circ: boolean; s: number })[] = [],
    dup: Record<string, 1> = {},
    st = String(w || '').toLowerCase(),
    stem = st.length > 4 ? st.slice(0, Math.max(4, st.length - 2)) : '';
  c.forEach((x, o) => {
    const t = dPlain(x.t, strict),
      key = x.p + '|' + t.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
    if (!t || dup[key]) return;
    dup[key] = 1;
    ok.push({
      p: x.p,
      t,
      ex: x.ex,
      o,
      circ: (!!stem && t.toLowerCase().indexOf(stem) > -1) || wCirc(w, t),
      s:
        100 -
        x.i * 7 +
        (x.w ? 6 : 0) -
        Math.max(0, t.length - 60) / 3 +
        (/\b(?:music|musical|song|sound|rhythm|melod\w*|tune|beat)\b/i.test(t) ? 6 : 0) +
        (x.p === 'adjective' ? 2 : 0),
    });
  });
  ok.sort((a, b) => b.s - a.s || a.o - b.o);
  return ok.filter((x) => !x.circ);
}
// the plainest k meanings, one per part of speech (technical ones only if there's nothing else)
export function dPick(c: Cand[], k: number, w: string): Sense[] {
  let r = dRank(c, true, w);
  if (!r.length) r = dRank(c, false, w);
  const out: Sense[] = [],
    seen: Record<string, 1> = {};
  r.forEach((x) => {
    if (out.length < k && !seen[x.p]) {
      seen[x.p] = 1;
      out.push({ p: x.p, t: x.t, ex: x.ex });
    }
  });
  return out;
}

// meanings the way Google gives them, for a word in any language: Mosaic's server has an AI model write them in the reader's own from
// what the dictionaries say. c: the review it's in
export function aiDefine(w: string, c = ''): Promise<Ai | null> {
  c = c.replace(/\s+/g, ' ').trim().slice(0, 160);
  const k = w + '|' + c.toLowerCase();
  const had = AI[k] as Promise<Ai | null> | undefined;
  if (had) return had;
  const to = new Promise<null>((r) => setTimeout(() => r(null), 10000));
  return (AI[k] = Promise.race([
    fetch(SITE + '/api/define?w=' + encodeURIComponent(w) + (c ? '&c=' + encodeURIComponent(c) : '') + '&to=' + READ + '&v=3')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (j: any): Ai | null => {
          const senses: Sense[] = (j && Array.isArray(j.senses) ? j.senses : [])
            .filter((x: any) => x && x.def && !wCirc(w, x.def))
            .map((x: any) => {
              const d = String(x.def).trim();
              return { p: String(x.pos || ''), t: dictClean(d.charAt(0).toUpperCase() + d.slice(1)), ex: String(x.ex || '').trim() };
            });
          const g = (q: string) => String(j[q] || '');
          return senses.length ? { senses, code: g('code'), lang: g('lang'), say: g('say'), tr: g('tr'), line: g('line'), mood: g('mood') } : null;
        },
        () => null,
      ),
    to,
  ]).then((s) => {
    if (!s) delete AI[k];
    return s;
  }));
}
function dmFetch(w: string): Promise<string[] | null> {
  return (
    DM[w] ||
    (DM[w] = fetch('https://api.datamuse.com/words?sp=' + encodeURIComponent(w) + '&md=d&max=1')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (a: any) => {
          const x = Array.isArray(a) && a[0];
          return x && String(x.word || '').toLowerCase() === w && Array.isArray(x.defs) && x.defs.length ? x.defs : null;
        },
        () => {
          delete DM[w];
          return null;
        },
      ))
  );
}
export function dictFetch(w: string): Promise<any[] | null> {
  return (
    J[w] ||
    (J[w] = fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(w))
      .then((r) => {
        if (r.status === 404) return null;
        if (!r.ok) throw 0;
        return r.json();
      })
      .then(
        (j: any) => (Array.isArray(j) && j.length ? j : null),
        (e) => {
          delete J[w];
          throw e;
        },
      ))
  );
}

// asks everywhere at once, and answers the moment there's a meaning written for the word (giving the dictionary a blink to add how it
// sounds). The slower dictionaries are only waited for when there isn't one. en: whether the English ones can know it. bad: the
// dictionary couldn't be reached
async function askAll(word: string, c = '', en = true): Promise<{ j: any[] | null; dm: string[] | null; ai: Ai | null; bad: boolean }> {
  const tries = en ? dictTries(word) : [];
  const go = (i: number): Promise<any[] | null> => (i >= tries.length ? Promise.resolve(null) : dictFetch(tries[i]).then((j) => j || go(i + 1)));
  let bad = false,
    here: any[] | null = null;
  const dq = go(0)
    .catch(() => {
      bad = true;
      return null;
    })
    .then((j) => (here = j));
  const dm = en ? dmFetch(word) : null;
  const ai = await aiDefine(word, c);
  if (ai) return { j: await Promise.race([dq, new Promise<any[] | null>((r) => setTimeout(() => r(here), 120))]), dm: null, ai, bad };
  return { j: await dq, dm: await dm, ai, bad };
}

export function cleanWord(t: string) {
  return t.toLowerCase().replace(/^[-'’]+|[-'’]+$/g, '');
}

// everything about a word: up to three meanings, its language, how it sounds, its feeling, and (for a word that isn't in the reader's
// language) the closest word in theirs and what the whole review says. c: the review it's in
export function dictLook(word: string, orig?: string, c = ''): Promise<Look> {
  const key = word + '|' + c.toLowerCase();
  const had = C[key] as Promise<Look> | undefined;
  if (had) return had;
  // the English dictionaries only know words in plain letters
  const p = askAll(word, c, /^[a-z'’-]+$/.test(word))
    .then(async (r): Promise<Look> => {
      const ai = r.ai,
        j = ai && ai.code && ai.code !== 'en' ? null : r.j,
        e = (j && j[0]) || {},
        ph = e.phonetic || ((e.phonetics || []).find((x: any) => x.text) || {}).text || '';
      if (ai) return { word, ...ai, lang: langName(ai.code, ai.lang), say: ai.say || (ai.code === 'en' ? ph : ''), ai: true };
      const ps = dPick(dCands(j, r.dm), 3, word);
      if (ps.length) return { word, code: 'en', lang: langName('en', 'English'), say: ph, senses: ps };
      if (r.bad) throw 0;
      const dw = !!(j || r.dm);
      const wk = await wikiShort(orig || word);
      return { word, wiki: wk && !(dw && wCirc(word, wk.d)) ? wk : null, none: !wk };
    })
    .catch((): Look => {
      delete C[key];
      return { word, err: true };
    });
  C[key] = p;
  return p;
}

// the short meaning of a word inside a definition: its plainest one
export function dictShort(word: string, orig: string): Promise<string> {
  if (SH[word] != null) return Promise.resolve(SH[word]);
  return askAll(word)
    .then((r) => {
      const p = (r.ai?.senses || [])[0] || dPick(dCands(r.j, r.dm), 1, word)[0];
      return p ? p.t : wikiShort(orig).then((w) => (w ? w.d : ''));
    })
    .then(
      (t) => {
        SH[word] = t || '';
        return t || '';
      },
      () => '',
    );
}

// the word it's built on (nomadic → nomad, happiness → happy, movement → move): only ones the dictionary has count
export function dictRoots(word: string, j: any[]) {
  const out: string[] = [],
    seen: Record<string, 1> = {};
  seen[word] = 1;
  const add = (w: string, def: boolean) => {
    w = String(w || '');
    if (seen[w] || w.length < 4 || w.length > (def ? word.length : word.length - 1)) return;
    let p = 0;
    while (p < w.length && w[p] === word[p]) p++;
    if (def ? p >= 4 && p >= w.length * 0.6 : p >= w.length - 1) {
      seen[w] = 1;
      out.push(w);
    }
  };
  j.slice(0, 2).forEach((e: any) => {
    (e.meanings || []).forEach((m: any) => {
      (m.definitions || []).slice(0, 2).forEach((d: any) => {
        String(d.definition || '')
          .toLowerCase()
          .split(/[^a-z]+/)
          .forEach((t) => {
            if (!t) return;
            if (/ies$/.test(t)) add(t.slice(0, -3) + 'y', true);
            else if (/[^s]s$/.test(t)) add(t.slice(0, -1), true);
            add(t, true);
          });
      });
    });
  });
  [
    'ically:', 'ical:', 'ically:ic', 'iness:y', 'ness:', 'ment:', 'ity:', 'ity:e', 'istic:', 'ism:', 'ist:', 'ic:', 'ally:al', 'al:', 'iful:y', 'ful:', 'less:', 'ous:', 'ive:', 'ive:e', 'able:', 'able:e', 'ible:', 'ise:', 'ize:', 'isation:', 'ization:', 'ation:', 'ation:e', 'ation:ate', 'er:', 'ily:y', 'ly:', 'ish:', 'y:', 'y:e',
  ].forEach((x) => {
    const a = x.split(':');
    if (word.length > a[0].length + 3 && word.slice(-a[0].length) === a[0]) add(word.slice(0, -a[0].length) + a[1], false);
  });
  return out.slice(0, 3);
}
// ...and what the word it's built on means (not needed when the meaning was written for this word)
export async function dictRoot(word: string): Promise<{ w: string; s: Sense } | null> {
  let j: any[] | null = null;
  for (const t of dictTries(word)) {
    try {
      j = await dictFetch(t);
    } catch {
      j = null;
    }
    if (j) break;
  }
  if (!j || !j.length) return null;
  const rs = dictRoots(String(j[0].word || word).toLowerCase(), j);
  for (const r of rs) {
    try {
      const rj = await dictFetch(r);
      if (!rj) continue;
      const x = dPick(dCands(rj, null), 1, r)[0];
      if (x) return { w: String(rj[0].word || r), s: x };
    } catch {}
  }
  return null;
}

/* ---------- Word of the Day's meaning, fuller than the pop-up's ----------
   The AI model's senses, each with its example; otherwise up to three senses for the word's main part of speech and two for the
   others (at most three parts of speech), examples where there are any, and similar words. Names the dictionary doesn't have get
   the first two sentences of their Wikipedia summary. The word it's built on comes separately (dictRoot). */
export type Full = {
  word: string;
  ph?: string;
  ai?: boolean;
  groups?: { p: string; l: Sense[]; sy: string[] }[];
  wiki?: { d: string; u: string } | null;
  none?: boolean;
  err?: boolean;
  src: string;
};
const FULL: Record<string, Promise<Full>> = {};
function wikiLong(t0: string): Promise<{ d: string; u: string } | null> {
  let t = String(t0 || '').trim();
  if (t.length < 2) return Promise.resolve(null);
  t = t.charAt(0).toUpperCase() + t.slice(1);
  return fetch('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(t))
    .then((r) => (r.ok ? r.json() : null))
    .then(
      (j: any) => {
        if (!j || j.type === 'disambiguation') return null;
        let d =
          String(j.extract || '')
            .trim()
            .split(/(?<=[.!?])\s+/)
            .slice(0, 2)
            .join(' ') || String(j.description || '');
        if (!d) return null;
        if (d.length > 340) d = d.slice(0, 340).replace(/\s+\S*$/, '') + '…';
        return { d, u: (j.content_urls && j.content_urls.mobile && j.content_urls.mobile.page) || '' };
      },
      () => null,
    );
}
export function dictFull(word: string, orig?: string): Promise<Full> {
  const had = FULL[word] as Promise<Full> | undefined;
  if (had) return had;
  const p = askAll(word)
    .then(async (r): Promise<Full> => {
      const j = r.j,
        dm = r.dm,
        e = (j && j[0]) || {},
        ph = e.phonetic || ((e.phonetics || []).find((x: any) => x.text) || {}).text || '',
        src = 'https://en.wiktionary.org/wiki/' + encodeURIComponent(e.word || word);
      if (r.ai) return { word, ph, ai: true, groups: r.ai.senses.map((x) => ({ p: x.p, l: [x], sy: [] })), src };
      if (j || dm) {
        let rk = dRank(dCands(j, dm), true, word);
        if (!rk.length) rk = dRank(dCands(j, dm), false, word);
        const g: { p: string; l: Sense[]; sy: string[] }[] = [],
          by: Record<string, Sense[]> = {},
          sy: Record<string, Record<string, 1>> = {},
          me = String(e.word || word).toLowerCase();
        rk.forEach((x) => {
          if (!by[x.p]) {
            if (g.length >= 3) return;
            by[x.p] = [];
            g.push({ p: x.p, l: by[x.p], sy: [] });
          }
          if (by[x.p].length < (g[0].p === x.p ? 3 : 2)) by[x.p].push({ p: x.p, t: x.t, ex: x.ex && x.ex.length < 180 ? x.ex : undefined });
        });
        (j || []).forEach((x: any) => {
          (x.meanings || []).forEach((m: any) => {
            const k = String(m.partOfSpeech || '');
            sy[k] = sy[k] || {};
            (m.synonyms || [])
              .concat(...(m.definitions || []).slice(0, 3).map((d: any) => d.synonyms || []))
              .forEach((w: string) => {
                if (w && w.toLowerCase() !== me && !wKin(me, w)) sy[k][w] = 1;
              });
          });
        });
        g.forEach((x) => (x.sy = Object.keys(sy[x.p] || {}).slice(0, 6)));
        if (g.length) return { word, ph, groups: g, src };
      }
      if (r.bad) throw 0;
      const w = await wikiLong(orig || word);
      return w ? { word, wiki: w, src: w.u || 'https://en.wiktionary.org/wiki/' + encodeURIComponent(word) } : { word, none: true, src: 'https://en.wiktionary.org/wiki/' + encodeURIComponent(word) };
    })
    .catch((): Full => {
      delete FULL[word];
      return { word, err: true, src: '' };
    });
  FULL[word] = p;
  return p;
}
