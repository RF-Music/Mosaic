import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, LayoutAnimation } from 'react-native';

// How the app moves, for anything that needs it: whether to hold still (reduced motion), the light ticks under your finger, and the
// next change of layout as one smooth movement.

// reduced motion, kept up to date
export const Motion = { calm: false };
AccessibilityInfo.isReduceMotionEnabled().then(
  (v) => (Motion.calm = v),
  () => {},
);
AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => (Motion.calm = v));

// a light tick: something's been picked or turned
export function tick() {
  Haptics.selectionAsync().catch(() => {});
}
// a soft knock: something's been turned on (a like, a tile)
export function knock() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

// for a page that slides in: false until it has, so what's further down it can wait and the page opens straight away
export function useSettled(ms = 360) {
  const [on, set] = useState(false);
  useEffect(() => {
    const tm = setTimeout(() => set(true), ms);
    return () => clearTimeout(tm);
  }, [ms]);
  return on;
}

// call it just before a change to what's laid out (comments opening, a box growing), and everything the change moves glides to its new
// place, what's new fading in as what's gone fades out (fade off: what's new brings an animation of its own)
export function ease(ms = 260, fade = true) {
  if (Motion.calm) return;
  const update = { type: 'spring' as const, springDamping: 0.86 };
  LayoutAnimation.configureNext(
    fade
      ? {
          duration: ms,
          create: { type: 'easeInEaseOut', property: 'opacity', duration: Math.round(ms * 0.8), delay: Math.round(ms * 0.2) },
          update,
          delete: { type: 'easeInEaseOut', property: 'opacity', duration: Math.round(ms * 0.45) },
        }
      : { duration: ms, update },
  );
}
