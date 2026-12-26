// The little label that fades in under something tapped, drawn over everything else (an anonymous review's picture says
// "Anonymous review"). Any new touch anywhere fades it out again, so a scroll starting or another button closes it: the app's root,
// and any sheet a label can open in, call hideTip as each touch starts.
export type Tip = { id: number; x: number; y: number; w: number; h: number; text: string };

let cur: Tip | null = null,
  shut: { id: number; at: number } | null = null;
const subs = new Set<(t: Tip | null) => void>();

export function showTip(t: Tip) {
  cur = t;
  subs.forEach((f) => f(t));
}

export function hideTip() {
  if (!cur) return;
  shut = { id: cur.id, at: Date.now() };
  cur = null;
  subs.forEach((f) => f(null));
}

// a second tap on the same thing while its label shows only closes it: the touch starting already did, just now
export function tipJustShut(id: number) {
  return !!shut && shut.id === id && Date.now() - shut.at < 1000;
}

export function onTip(f: (t: Tip | null) => void) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}
