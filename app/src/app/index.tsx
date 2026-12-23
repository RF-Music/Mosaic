import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import PagerView from 'react-native-pager-view';

import { DayPage } from '@/components/pages/day';
import { HomePage } from '@/components/pages/home';
import { ListenPage } from '@/components/pages/listen';
import { ProfilePage } from '@/components/pages/profile';
import { SearchPage } from '@/components/pages/search';
import { showTopBar } from '@/lib/scroll';
import { S, useSel } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import { P, PageCtx, UI, closePops, uiEmit, useUISel } from '@/lib/ui';

// The app's five pages side by side: Home, Listen, Search, the day (Song and Word of the Day) and your profile. Swipe left or
// right to move between them, the page following your finger, or tap one in the bottom bar. (Each page looks after itself: this only
// follows which one is showing, so changing page redraws no more than it has to)
export default function Main() {
  const { t } = useTheme();
  const user = useSel(() => !!S.user);
  const at = useUISel(() => (UI.depth === 0 ? UI.page : -1));
  const ref = useRef<PagerView>(null);

  useEffect(() => {
    UI.pager = {
      setPage: (i) => ref.current?.setPage(i),
      setPageWithoutAnimation: (i) => ref.current?.setPageWithoutAnimation(i),
      setScrollEnabled: (on) => ref.current?.setScrollEnabled(on),
    };
    return () => {
      UI.pager = null;
    };
  }, []);

  if (!user) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  return (
    <PagerView
      ref={ref}
      style={{ flex: 1, backgroundColor: t.bg }}
      initialPage={UI.page}
      overdrag={false}
      keyboardDismissMode="on-drag"
      onPageScroll={(e) => {
        if (Date.now() < UI.jumpUntil) return;
        UI.pos.setValue(e.nativeEvent.position + e.nativeEvent.offset);
      }}
      onPageSelected={(e) => {
        const p = e.nativeEvent.position;
        if (Date.now() >= UI.jumpUntil) UI.pos.setValue(p);
        if (UI.page !== p) {
          UI.page = p;
          closePops();
          showTopBar();
          uiEmit();
        }
      }}>
      <View key="home" style={{ flex: 1 }}>
        <PageCtx.Provider value={P.home}>
          <HomePage />
        </PageCtx.Provider>
      </View>
      <View key="listen" style={{ flex: 1 }}>
        <PageCtx.Provider value={P.listen}>
          <ListenPage active={at === P.listen} />
        </PageCtx.Provider>
      </View>
      <View key="search" style={{ flex: 1 }}>
        <PageCtx.Provider value={P.search}>
          <SearchPage on={at === P.search} />
        </PageCtx.Provider>
      </View>
      <View key="day" style={{ flex: 1 }}>
        <PageCtx.Provider value={P.day}>
          <DayPage />
        </PageCtx.Provider>
      </View>
      <View key="profile" style={{ flex: 1 }}>
        <PageCtx.Provider value={P.profile}>
          <ProfilePage />
        </PageCtx.Provider>
      </View>
    </PagerView>
  );
}
