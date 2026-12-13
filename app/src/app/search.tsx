import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';

import { type Kind } from '@/components/compass';
import { Page } from '@/components/page';
import { SearchBody } from '@/components/search-body';
import { F, useTheme } from '@/lib/theme';

// Results for a search from the bottom bar: the wheel picks what kind (songs first), and the results follow it
export default function SearchScreen() {
  const { t } = useTheme();
  const { q } = useLocalSearchParams<{ q: string }>();
  const [kind, setKind] = useState<Kind>('songs');
  return (
    <Page>
      <Text style={{ fontFamily: F.bold, fontSize: 22, color: t.ink, marginBottom: 14 }}>Results for “{String(q || '')}”</Text>
      <SearchBody q={String(q || '')} kind={kind} setKind={setKind} />
    </Page>
  );
}
