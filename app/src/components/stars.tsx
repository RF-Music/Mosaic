import { SymbolView } from 'expo-symbols';
import { View } from 'react-native';

import { C } from '@/constants/theme';

// Five stars for a rating out of 5 (decimal ratings round to the nearest half star)
export function Stars({ value, size = 15 }: { value: number; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 1 }} accessibilityLabel={`${value} out of 5`}>
      {[0, 1, 2, 3, 4].map((i) => {
        const left = value - i;
        const name = left >= 0.75 ? 'star.fill' : left >= 0.25 ? 'star.leadinghalf.filled' : 'star';
        return <SymbolView key={i} name={name} size={size} tintColor={C.ink} weight="regular" />;
      })}
    </View>
  );
}
