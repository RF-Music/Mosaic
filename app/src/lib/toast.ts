// A short note at the bottom of the screen ("Tiled into your December mosaic"), as on the website
type T = { id: number; text: string };
let cur: T | null = null,
  seq = 0;
const subs = new Set<(t: T | null) => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

export function toast(text: string, ms = 2600) {
  cur = { id: ++seq, text };
  subs.forEach((f) => f(cur));
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    cur = null;
    subs.forEach((f) => f(null));
  }, ms);
}

export function onToast(f: (t: T | null) => void) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}
