import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, View, type ListRenderItem } from 'react-native';

import { Empty } from '@/components/bits';
import { useChrome } from '@/components/page';
import { ReviewCard } from '@/components/review-card';
import { HomeTools } from '@/components/home-tools';
import { Motion } from '@/lib/motion';
import { useHideOnScroll } from '@/lib/scroll';
import { S, feed, feedSig, useSel, type Review } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import { UI, useUISel } from '@/lib/ui';

// Home (Recommended on the website): everyone's logs, with the filters along the top. The list is only made
// again when what's in it changes (feedSig); each card looks after itself.
export const HomePage = memo(function HomePage() {
  const { t } = useTheme();
  const c = useChrome();
  const list = useRef<FlatList<Review>>(null);
  const onScroll = useHideOnScroll();
  const sig = useSel(feedSig);
  const top = useUISel(() => UI.topKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const items = useMemo(() => feed(), [sig]);

  // tapping Home while on it takes it back to the top
  useEffect(() => {
    if (top) list.current?.scrollToOffset({ offset: 0, animated: true });
  }, [top]);

  // a change of filter or order: the new list comes up from its top, softly
  const how = useSel(() => [S.scope, S.type, S.sort, S.q].join('|'));
  const was = useRef(how);
  const [show] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (was.current === how) return;
    was.current = how;
    list.current?.scrollToOffset({ offset: 0, animated: false });
    if (Motion.calm) return;
    show.setValue(0.15);
    Animated.timing(show, { toValue: 1, duration: 240, useNativeDriver: true }).start();
  }, [how, show]);

  return (
    <Animated.View style={{ flex: 1, backgroundColor: t.bg, opacity: show }}>
      <FlatList
        ref={list}
        style={{ flex: 1 }}
        data={items}
        keyExtractor={revKey}
        renderItem={card}
        ListHeaderComponent={HomeTools}
        ItemSeparatorComponent={Gap}
        contentContainerStyle={{ paddingTop: c.top, paddingBottom: c.bottom, paddingHorizontal: 12 }}
        onScroll={onScroll}
        scrollEventThrottle={32}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        initialNumToRender={4}
        windowSize={7}
        ListEmptyComponent={
          <Empty>
            {S.q
              ? 'No reviews match that search.'
              : S.scope === 'fol'
                ? 'Reviews from people you follow will show up here.'
                : S.scope === 'unl'
                  ? 'You’ve felt everything in here. Nice.'
                  : 'No reviews yet. Add the first one.'}
          </Empty>
        }
      />
    </Animated.View>
  );
});

// (the list's pieces are the same ones every time, so a new list leaves the cards already on it alone)
const revKey = (r: Review) => String(r.id) + (r.via || '');
const card: ListRenderItem<Review> = ({ item }) => <ReviewCard r={item} />;
function Gap() {
  return <View style={{ height: 14 }} />;
}
