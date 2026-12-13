import { Text, View } from 'react-native';

import { useChrome } from '@/components/page';
import { F, useTheme } from '@/lib/theme';

// the day page (Song of the Day and Word of the Day) is filled in with the day code
export function DayPage() {
  const { t } = useTheme();
  const c = useChrome();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: c.top, paddingBottom: c.bottom }}>
      <Text style={{ fontFamily: F.semibold, fontSize: 18, color: t.ink }}>Song and Word of the Day</Text>
    </View>
  );
}
