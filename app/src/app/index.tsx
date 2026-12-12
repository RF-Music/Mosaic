import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ReviewCard } from '@/components/review-card';
import { TopBar } from '@/components/top-bar';
import { C, F } from '@/constants/theme';
import { loadFeed, type Review } from '@/lib/feed';

// Home: the newest logs from everyone, live from the same database as the website. Pull down to refresh.
export default function Home() {
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<Review[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      setItems(await loadFeed());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  return (
    <View style={s.page}>
      <TopBar />
      {items === null && !error ? (
        <View style={s.middle}>
          <ActivityIndicator color={C.ink} />
        </View>
      ) : (
        <FlatList
          data={items ?? []}
          keyExtractor={(r) => r.id}
          renderItem={({ item }) => <ReviewCard review={item} />}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[s.list, { paddingBottom: insets.bottom + 96 }]}
          ItemSeparatorComponent={Gap}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.ink} />}
          ListEmptyComponent={
            error ? (
              <View style={s.note}>
                <Text style={s.noteText}>Couldn't load the feed. {error}</Text>
                <Pressable onPress={load} style={s.retry} accessibilityRole="button">
                  <Text style={s.retryText}>Try again</Text>
                </Pressable>
              </View>
            ) : (
              <View style={s.note}>
                <Text style={s.noteText}>No logs yet.</Text>
              </View>
            )
          }
        />
      )}
    </View>
  );
}

function Gap() {
  return <View style={{ height: 14 }} />;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.bg },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: 14, paddingTop: 6 },
  note: { alignItems: 'center', paddingTop: 80, paddingHorizontal: 30, gap: 14 },
  noteText: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: C.soft, textAlign: 'center' },
  retry: {
    paddingHorizontal: 16,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.line,
    justifyContent: 'center',
  },
  retryText: { fontFamily: F.semibold, fontSize: 13, color: C.ink },
});
