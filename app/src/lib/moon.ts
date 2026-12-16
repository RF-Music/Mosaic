import { ukDay } from './util';

// The moon, for the mosaics' reveal: everyone's mosaics are hidden until the month's full moon, then public to everyone. The times
// of new and full moons follow Meeus (Astronomical Algorithms, chapter 49), right to a minute or two; the website and the database
// (mosaic_reveal_day) work them out the same way, so all three agree on the day.

const D = Math.PI / 180;
const SYN = 29.530588861;

// when new moon k (a whole number, counted from January 2000) falls, or the full moon after it (k + 0.5), in ms
export function phaseMs(k: number) {
  const T = k / 1236.85,
    T2 = T * T,
    T3 = T2 * T,
    T4 = T3 * T,
    s = Math.sin;
  let j = 2451550.09766 + SYN * k + 0.00015437 * T2 - 0.00000015 * T3 + 0.00000000073 * T4;
  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  const M = (2.5534 + 29.1053567 * k - 0.0000014 * T2 - 0.00000011 * T3) * D;
  const P = (201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4) * D;
  const F = (160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4) * D;
  const O = (124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3) * D;
  const full = k % 1 !== 0;
  j +=
    (full ? -0.40614 : -0.4072) * s(P) +
    (full ? 0.17302 : 0.17241) * E * s(M) +
    (full ? 0.01614 : 0.01608) * s(2 * P) +
    (full ? 0.01043 : 0.01039) * s(2 * F) +
    (full ? 0.00734 : 0.00739) * E * s(P - M) -
    (full ? 0.00515 : 0.00514) * E * s(P + M) +
    (full ? 0.00209 : 0.00208) * E * E * s(2 * M) -
    0.00111 * s(P - 2 * F) -
    0.00057 * s(P + 2 * F) +
    0.00056 * E * s(2 * P + M) -
    0.00042 * s(3 * P) +
    0.00042 * E * s(M + 2 * F) +
    0.00038 * E * s(M - 2 * F) -
    0.00024 * E * s(2 * P - M) -
    0.00017 * s(O) -
    0.00007 * s(P + 2 * M) +
    0.00004 * s(2 * P - 2 * F) +
    0.00004 * s(3 * M) +
    0.00003 * s(P + M - 2 * F) +
    0.00003 * s(2 * P + 2 * F) -
    0.00003 * s(P + M + 2 * F) +
    0.00003 * s(P - M + 2 * F) -
    0.00002 * s(P - M - 2 * F) -
    0.00002 * s(3 * P + M) +
    0.00002 * s(4 * P);
  // the planets' small pulls
  const A = [
    299.77 + 0.107408 * k - 0.009173 * T2, 251.88 + 0.016321 * k, 251.83 + 26.651886 * k, 349.42 + 36.412478 * k, 84.66 + 18.206239 * k,
    141.74 + 53.303771 * k, 207.14 + 2.453732 * k, 154.84 + 7.30686 * k, 34.52 + 27.261239 * k, 207.19 + 0.121824 * k,
    291.34 + 1.844379 * k, 161.72 + 24.198154 * k, 239.56 + 25.513099 * k, 331.55 + 3.592518 * k,
  ];
  const W = [325, 165, 164, 126, 110, 62, 60, 56, 47, 42, 40, 37, 35, 23];
  for (let i = 0; i < 14; i++) j += W[i] * 1e-6 * s(A[i] * D);
  // from the astronomers' clock to ours (about 69 seconds apart these days), then to ms
  return Math.round((j - 2440587.5) * 86400000 - 69000);
}

// how far round the moon is: 0 at new, 0.5 at the very moment it's full, back to 1 at the next new
export function moonAge(t = Date.now()) {
  let k = Math.floor((t / 86400000 + 2440587.5 - 2451550.09766) / SYN);
  while (phaseMs(k) > t) k--;
  while (phaseMs(k + 1) <= t) k++;
  const n0 = phaseMs(k),
    f = phaseMs(k + 0.5),
    n1 = phaseMs(k + 1);
  return t < f ? (0.5 * (t - n0)) / (f - n0) : 0.5 + (0.5 * (t - f)) / (n1 - f);
}

// the phase's name: new, full and the quarters for a day either side, the crescents and gibbouses between
export function moonName(p: number) {
  const d = 1 / SYN;
  if (p < d || p > 1 - d) return 'New moon';
  if (Math.abs(p - 0.25) < d) return 'First quarter';
  if (Math.abs(p - 0.5) < d) return 'Full moon';
  if (Math.abs(p - 0.75) < d) return 'Last quarter';
  return p < 0.25 ? 'Waxing crescent' : p < 0.5 ? 'Waxing gibbous' : p < 0.75 ? 'Waning gibbous' : 'Waning crescent';
}

// the day of the month (1-31) a month's first full moon falls on in the UK; 0 if none does (a February, now and then)
const FMD: Record<string, number> = {};
export function fullMoonDay(y: number, m: number) {
  const key = y + '-' + m;
  if (FMD[key] != null) return FMD[key];
  const k0 = Math.floor((y + (m - 1) / 12 - 2000) * 12.3685);
  let best = 0;
  for (let k = k0 - 2; k <= k0 + 2; k++) {
    const d = ukDay(new Date(phaseMs(k + 0.5)));
    const day = +d.slice(8, 10);
    if (+d.slice(0, 4) === y && +d.slice(5, 7) === m && (!best || day < best)) best = day;
  }
  return (FMD[key] = best);
}

// the lit part of a moon of radius r centred on (c, c), as an SVG path: lit on the right while it waxes, the left while it wanes (as
// the UK sees it). The lit edge is half the circle; the shadow's edge, half an ellipse, bulges into the lit half while it's a
// crescent and out of it once it's gibbous
export function moonPath(p: number, r: number, c: number) {
  const x = Math.cos(2 * Math.PI * p);
  const rx = Math.abs(x) * r;
  const wax = p < 0.5;
  const outer = wax ? 1 : 0;
  const inner = wax ? (x < 0 ? 1 : 0) : x < 0 ? 0 : 1;
  return `M${c} ${c - r}A${r} ${r} 0 0 ${outer} ${c} ${c + r}A${rx.toFixed(2)} ${r} 0 0 ${inner} ${c} ${c - r}Z`;
}
