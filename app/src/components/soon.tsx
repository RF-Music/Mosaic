import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { StyleSheet, Text, View } from 'react-native';

import { TopBar } from '@/components/top-bar';
import { C, F } from '@/constants/theme';

// Stand-in for a tab that hasn't been rebuilt for the app yet
export function Soon({ icon, title, line }: { icon: SymbolViewProps['name']; title: string; line: string }) {
  return (
    <View style={s.page}>
      <TopBar />
      <View style={s.middle}>
        <SymbolView name={icon} size={36} weight="ultraLight" tintColor={C.ink} />
        <Text style={s.title}>{title}</Text>
        <Text style={s.line}>{line}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.bg },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40, paddingBottom: 90 },
  title: { fontFamily: F.semibold, fontSize: 20, color: C.ink, marginTop: 14 },
  line: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: C.soft, textAlign: 'center', marginTop: 6 },
});
