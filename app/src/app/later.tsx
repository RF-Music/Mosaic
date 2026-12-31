import { View, useWindowDimensions } from 'react-native';

import { H } from '@/components/bits';
import { LaterGrid } from '@/components/later-grid';
import { Page } from '@/components/page';

// Listen later, from your menu (it's one of your profile's pages too)
export default function LaterScreen() {
  const { width } = useWindowDimensions();
  return (
    <Page back="Back to my profile">
      <H style={{ marginBottom: 6 }}>Listen later</H>
      <View>
        <LaterGrid size={width - 28} />
      </View>
    </Page>
  );
}
