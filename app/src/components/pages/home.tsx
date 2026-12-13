import { useEffect, useRef } from 'react';
import { FlatList, View } from 'react-native';

import { Empty } from '@/components/bits';
import { useChrome } from '@/components/page';
import { ReviewCard } from '@/components/review-card';
import { HomeTools } from '@/components/home-tools';
import { useHideOnScroll } from '@/lib/scroll';
import { S, feed, useStore } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import { UI, useUI } from '@/lib/ui';

// Home (Recommended on the website): everyone's logs, with the filters along the top. Pull down to refresh.
export function HomePage() {
  const { t } = useTheme();
  const v = useStore();
  useUI();
  const c = useChrome();
  const list = useRef<FlatList>(null);
  const onScroll = useHideOnScroll();
  const items = feed();

  // tapping Home while on it takes it back to the top
  useEffect(() => {
    if (UI.topKey) list.current?.scrollToOffset({ offset: 0, animated: true });
  }, [UI.topKey]);

  return (
    <FlatList
      ref={list}
      style={{ flex: 1, backgroundColor: t.bg }}
      data={items}
      extraData={v}
      keyExtractor={(r) => String(r.id) + (r.via || '')}
      renderItem={({ item }) => <ReviewCard r={item} v={v} />}
      ListHeaderComponent={<HomeTools />}
      ItemSeparatorComponent={Gap}
      contentContainerStyle={{ paddingTop: c.top, paddingBottom: c.bottom, paddingHorizontal: 12 }}
      onScroll={onScroll}
      scrollEventThrottle={32}
      initialNumToRender={6}
      windowSize={7}
      ListEmptyComponent={
        <Empty>
          {S.q
            ? 'No reviews match that search.'
            : S.scope === 'fol'
              ? 'Reviews from people you follow will show up here.'
              : S.scope === 'unl'
                ? 'You’ve logged everything in here. Nice.'
                : 'No reviews yet. Add the first one.'}
        </Empty>
      }
    />
  );
}

function Gap() {
  return <View style={{ height: 14 }} />;
}
