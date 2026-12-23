import { Animated } from 'react-native';

/* Lots of tiles turning at once, smoothly. Tiles that move together share one value, and each value is only being worked on while its
   tiles are moving: the turns are handed to the phone's animation thread a few at a time, each a moment before it's due with the rest of
   its wait built in, so whatever else the app is doing can't hold one up. */

export type Turn = { v: Animated.Value; at: number; ms: number };
export type Later = (f: () => void, ms: number) => void;

// sets turns going. t0: when it all began (each turn's at is from there); later: the caller's timer, so it can call them all off
export function play(turns: Turn[], ease: (p: number) => number, t0: number, later: Later) {
  const l = turns.slice().sort((a, b) => a.at - b.at);
  while (l.length) {
    const first = l[0].at,
      next = l.findIndex((x) => x.at > first + 90);
    const batch = l.splice(0, next < 0 ? l.length : next);
    const go = () =>
      batch.forEach((x) => {
        const wait = Math.max(0, x.at - (Date.now() - t0)),
          all = wait + x.ms;
        Animated.timing(x.v, {
          toValue: 1,
          duration: all,
          easing: (q) => {
            const p = (q * all - wait) / x.ms;
            return p <= 0 ? 0 : p >= 1 ? 1 : ease(p);
          },
          useNativeDriver: true,
        }).start();
      });
    const ahead = first - 70 - (Date.now() - t0);
    if (ahead <= 16) go();
    else later(go, ahead);
  }
}

// hands values that haven't set off yet to the animation thread ahead of time, along with everything that moves with them, while nothing
// is moving: the start is the only thing left to do when they're due
export function prime(l: Animated.Value[]) {
  l.forEach((v) => Animated.timing(v, { toValue: 0, duration: 1, useNativeDriver: true }).start());
}

/* ---------- how a tile turns over: leans back a hair, swings round, a hair past, and settles ---------- */
const over = (p: number) => {
  const c = 0.8;
  return p < 0.5 ? (Math.pow(2 * p, 2) * ((c + 1) * 2 * p - c)) / 2 : (Math.pow(2 * p - 2, 2) * ((c + 1) * (2 * p - 2) + c) + 2) / 2;
};
// it's done in two halves, one for each side: the side on show turns until it's edge-on, and the other carries on from there. So only
// one of them is ever being drawn or moved
export const turnAway = (p: number) => over(p / 2) * 2;
export const turnIn = (p: number) => over(0.5 + p / 2) * 2 - 1;
