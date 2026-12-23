import { forwardRef, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, View, type ScrollViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackLink } from '@/components/bits';
import { BAR_H } from '@/components/bottom-bar';
import { TOP_H } from '@/components/top-bar';
import { useHideOnScroll } from '@/lib/scroll';
import { useTheme } from '@/lib/theme';

// the space each page keeps clear for the top bar and the bottom bar
export function useChrome() {
  const insets = useSafeAreaInsets();
  return { top: insets.top + TOP_H + 8, bottom: Math.max(8, insets.bottom - 10) + BAR_H + 22 };
}

// A page that slides in over the four (a song, settings, Listen later...): the "← Back" link at the top, then the page
export const Page = forwardRef<ComponentRef<typeof ScrollView>, { children: ReactNode; back?: boolean | string; pad?: number } & ScrollViewProps>(function Page(
  { children, back = true, pad = 14, style, ...rest },
  ref,
) {
  const { t } = useTheme();
  const c = useChrome();
  const onScroll = useHideOnScroll();
  return (
    <ScrollView
      ref={ref}
      style={[{ flex: 1, backgroundColor: t.bg }, style]}
      contentContainerStyle={{ paddingTop: c.top, paddingBottom: c.bottom, paddingHorizontal: pad }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      onScroll={onScroll}
      scrollEventThrottle={32}
      automaticallyAdjustKeyboardInsets
      {...rest}>
      {back ? <BackLink label={typeof back === 'string' ? back : 'Back'} /> : null}
      <View>{children}</View>
    </ScrollView>
  );
});
