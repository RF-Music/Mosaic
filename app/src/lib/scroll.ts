import { useCallback, useRef } from 'react';
import { Animated, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import { UI } from './ui';

// the top bar tucks itself away, up out of sight, as you scroll down a page and glides back the moment you scroll up; it also
// comes back near the top of the page
let hidden = false;
function set(h: boolean) {
  if (hidden === h) return;
  hidden = h;
  Animated.timing(UI.hide, { toValue: h ? 1 : 0, duration: 230, useNativeDriver: true }).start();
}
export function showTopBar() {
  hidden = false;
  UI.hide.setValue(0);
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
