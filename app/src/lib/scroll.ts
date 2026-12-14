import { useCallback, useRef } from 'react';
import { Animated, Easing, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import { UI, untuck } from './ui';

// as you scroll down a page the top bar tucks itself away, up out of sight, and the bottom bar shrinks to a smaller, quieter
// version of itself; both come back the moment you scroll up, and near the top of the page
function set(h: boolean) {
  if (UI.tucked === h) return;
  UI.tucked = h;
  Animated.timing(UI.hide, { toValue: h ? 1 : 0, duration: 230, useNativeDriver: true }).start();
  Animated.timing(UI.mini, { toValue: h ? 1 : 0, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
}
export function showTopBar() {
  untuck(true);
}

export function useHideOnScroll(extra?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void) {
  const last = useRef(0);
  return useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y,
        dy = y - last.current;
      last.current = y;
      if (y < 60) set(false);
      else if (dy > 6) set(true);
      else if (dy < -6) set(false);
      extra?.(e);
    },
    [extra],
  );
}
