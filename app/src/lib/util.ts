// Small helpers shared across the app, mostly copied from the website so both behave the same way.

export function rnum(v: unknown) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(5, Math.max(0, Math.round(n * 10) / 10)) : 0;
}

// a review's own rating: stars only go up in halves (anything saved in between, before they did, reads as the nearest half)
export function rhalf(v: unknown) {
  const n = rnum(v);
  return n ? Math.max(0.5, Math.round(n * 2) / 2) : 0;
}
// a review's stars are only ever shown as stars, never with a number (you can see a half); only a song's average has its figure beside it,
// to two decimal places. Typed out, for where there's only plain text to put them in: ★★★★½
export function starTxt(v: unknown) {
  const n = rhalf(v);
  return '★★★★★'.slice(0, Math.floor(n)) + (n % 1 ? '½' : '');
}

export function okArt(u: unknown): u is string {
  return typeof u === 'string' && /^https:\/\/[\w.-]+\.mzstatic\.com\//.test(u);
}
// Apple artwork links carry their size in the address (100x100bb); ask for the size needed
export function artAt(u: string, px: number) {
  return String(u || '').replace(/\/\d+x\d+bb\./, `/${px}x${px}bb.`);
}
export const upArt = (u: string) => artAt(u, 300);
export const bigArt = (u: string) => artAt(u, 600);

export function okId(v: unknown) {
  return /^\d{1,15}$/.test(String(v)) ? String(v) : '';
}

export function okPic(u: unknown): u is string {
  return typeof u === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(u);
}

export function hue(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
  return h;
}
// the two-colour gradient a cover without artwork gets
export function hueGrad(s: string, l1 = 48, l2 = 36): [string, string] {
  const h = hue(s);
  return [`hsl(${h},70%,${l1}%)`, `hsl(${(h + 60) % 360},75%,${l2}%)`];
}

// accents off, lower case: "Björk" matches "bjork"
export function fold(t: unknown) {
  return String(t ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

export function pl(n: number, w: string, many?: string) {
  return `${n === Infinity ? '∞' : n} ${n === 1 ? w : many || w + 's'}`;
}
export function numS(n: number) {
  return n === Infinity ? '∞' : String(n);
}

export function reEsc(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* ---------- UK days: the site's days (Song of the Day, Word of the Day, mosaics) all turn over at midnight UK time ---------- */
const UKF: Record<string, Intl.DateTimeFormat> = {};
function ukDate(t?: string | number | Date) {
  return t ? new Date(typeof t === 'string' ? t.replace(/(\.\d{3})\d+/, '$1') : t) : new Date();
}
function ukParts(t: string | number | Date | undefined, o: Intl.DateTimeFormatOptions) {
  const p: Record<string, string> = {};
  const k = JSON.stringify(o);
  try {
    (UKF[k] || (UKF[k] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', ...o })))
      .formatToParts(ukDate(t))
      .forEach((x) => {
        p[x.type] = x.value;
      });
  } catch {}
  return p;
}
export function ukDay(t?: string | number | Date) {
  const p = ukParts(t, { year: 'numeric', month: '2-digit', day: '2-digit' });
  if (p.year && p.month && p.day) return `${p.year}-${p.month}-${p.day}`;
  try {
    return ukDate(t).toISOString().slice(0, 10);
  } catch {
    return '';
  }
}
// how many days ago a day was: 3d (or today)
export function daysAgo(day: string) {
  const n = Math.round((Date.parse(ukDay() + 'T12:00:00Z') - Date.parse(String(day).slice(0, 10) + 'T12:00:00Z')) / 864e5);
  return n > 0 ? n + 'd' : 'today';
}
export function ukLeft() {
  const p = ukParts(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  if (!p.hour) return 0;
  return Math.max(0, 86400 - ((+p.hour % 24) * 3600 + +p.minute * 60 + +p.second));
}
export function leftText() {
  const s = ukLeft(),
    h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : m ? pl(m, 'minute') : 'under a minute';
}
export function dayAdd(day: string, n: number) {
  const p = day.split('-');
  return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)).toISOString().slice(0, 10);
}
// dates read 30/11/2026
export function dayNum(day: string) {
  const p = String(day).split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : String(day);
}
export function dayName(day: string, today: string) {
  return day === today ? 'Today' : day === dayAdd(today, 1) ? 'Tomorrow' : day === dayAdd(today, -1) ? 'Yesterday' : dayNum(day);
}
export function nth(n: number) {
  const x = ['th', 'st', 'nd', 'rd'],
    v = n % 100;
  return n + (x[(v - 20) % 10] || x[v] || x[0]);
}
export function monthKey() {
  return ukDay().slice(0, 7);
}
export function monthName() {
  return new Date(ukDay() + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
}
export function weekdayName(day: string) {
  return new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
}

/* ---------- stars: every 0.1 (an average can land on any) fills an equal share of the star's area, as on the site ---------- */
const SW = [0, 0.257, 0.325, 0.393, 0.451, 0.5, 0.549, 0.607, 0.675, 0.743];
// how far along a row of five stars (0-100) the fill ends for rating v
export function starPct(v: number) {
  v = rnum(v);
  const k = Math.floor(v + 1e-6),
    f = Math.round((v - k) * 10);
  return k >= 5 ? 100 : f ? Math.round((20 * k + 3.44 + 13.12 * SW[f]) * 100) / 100 : 20 * k;
}
// the five stars of the site's rating bar, in a 100 x 15.56 box
export const STAR_PATH =
  'M10.00 1.68L11.70 6.23L16.56 6.45L12.76 9.47L14.06 14.16L10.00 11.48L5.94 14.16L7.24 9.47L3.44 6.45L8.30 6.23ZM30.00 1.68L31.70 6.23L36.56 6.45L32.76 9.47L34.06 14.16L30.00 11.48L25.94 14.16L27.24 9.47L23.44 6.45L28.30 6.23ZM50.00 1.68L51.70 6.23L56.56 6.45L52.76 9.47L54.06 14.16L50.00 11.48L45.94 14.16L47.24 9.47L43.44 6.45L48.30 6.23ZM70.00 1.68L71.70 6.23L76.56 6.45L72.76 9.47L74.06 14.16L70.00 11.48L65.94 14.16L67.24 9.47L63.44 6.45L68.30 6.23ZM90.00 1.68L91.70 6.23L96.56 6.45L92.76 9.47L94.06 14.16L90.00 11.48L85.94 14.16L87.24 9.47L83.44 6.45L88.30 6.23Z';

/* ---------- five words. Words joined into a chain (best-album-of-the-decade, best_album_ever, BestAlbumEver) count one by one.
   A simple pair like double-edged, lo-fi or AC/DC is still one word, and so are set phrases like once-in-a-lifetime ---------- */
const CMPD =
  " once-in-a-lifetime once-in-a-generation state-of-the-art larger-than-life out-of-this-world over-the-top run-of-the-mill one-of-a-kind edge-of-your-seat edge-of-the-seat middle-of-the-road tongue-in-cheek down-to-earth happy-go-lucky up-to-date behind-the-scenes head-over-heels hit-or-miss make-or-break by-the-numbers paint-by-numbers coming-of-age end-of-the-world end-of-an-era stream-of-consciousness out-of-the-box top-of-the-line matter-of-fact on-the-nose rough-around-the-edges rock-and-roll rock-n-roll rock-'n'-roll drum-and-bass drum-n-bass rhythm-and-blues call-and-response in-your-face spur-of-the-moment up-and-coming all-or-nothing love-it-or-hate-it next-to-nothing heart-on-sleeve heart-on-your-sleeve word-for-word day-to-day face-to-face back-to-back side-by-side step-by-step one-on-one off-the-wall off-the-charts over-the-moon under-the-radar take-it-or-leave-it out-of-body out-of-control out-of-tune out-of-place middle-of-the-night not-so-subtle ride-or-die all-time-great all-killer-no-filler good-for-nothing jack-of-all-trades ";
const WEDGE =
  /^["'“”‘’«»()[\]{}<>.,;:!?¡¿…*~#^|\\/&+=\-‐‑‒−]+|["'“”‘’«»()[\]{}<>.,;:!?¡¿…*~#^|\\/&+=\-‐‑‒−]+$/g;
function chainWords(t0: string) {
  const t = String(t0).replace(/[’‘]/g, "'").replace(WEDGE, '');
  if (!t) return 0;
  const ps: string[] = [];
  t.split(/[-‐‑‒−/]+/).forEach((x) => {
    if (!x) return;
    const d = x.split('.').filter(Boolean);
    let cur = d[0] || '';
    for (let i = 1; i < d.length; i++) {
      if (d[i - 1].length > 1 && d[i].length > 1 && !(/^\d+$/.test(d[i - 1]) && /^\d+$/.test(d[i]))) {
        if (cur) ps.push(cur);
        cur = d[i];
      } else cur += '.' + d[i];
    }
    if (cur) ps.push(cur);
  });
  let n = 0;
  ps.forEach((x) => {
    const k = (x.match(/[a-z][A-Z]/g) || []).length + 1;
    n += k > 2 ? k : 1;
  });
  if (ps.length === 2 && n === 2) return 1;
  if (ps.length > 2 && CMPD.indexOf(' ' + t.toLowerCase().replace(/[‐‑‒−]/g, '-') + ' ') > -1) return 1;
  return n;
}
function tokWords(k: string) {
  let n = 0;
  String(k)
    .split(/[–—―_]+/)
    .forEach((t) => {
      n += chainWords(t);
    });
  return Math.max(1, n);
}
export function wordsOf(t: string) {
  let n = 0;
  (String(t).match(/\S+/g) || []).forEach((x) => {
    n += tokWords(x);
  });
  return n;
}
export function chained(t: string) {
  return (String(t).match(/\S+/g) || []).some((x) => tokWords(x) > 1);
}
export function clipWords(t: string, n: number) {
  const re = /\S+/g;
  let k: RegExpExecArray | null,
    c = 0;
  while ((k = re.exec(t))) {
    if (c >= n) return t.slice(0, k.index).replace(/\s+$/, '');
    c += tokWords(k[0]);
  }
  return t;
}

export function shuffle<T>(a: T[]) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function sleep(ms: number) {
  return new Promise<void>((ok) => setTimeout(ok, ms));
}
