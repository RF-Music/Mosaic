import { SymbolView } from 'expo-symbols';
import { Linking, Platform, Pressable } from 'react-native';

// A little globe beside a place (where an artist is from): tap it and the place opens on a map, in Apple Maps on an iPhone and
// Google Maps anywhere else.

export function mapUrl(place: string) {
  const q = encodeURIComponent(place);
  return Platform.OS === 'ios' ? 'https://maps.apple.com/?q=' + q : 'https://www.google.com/maps/search/?api=1&query=' + q;
}

export function MapLink({ place, size = 13, color = 'rgba(255,255,255,0.85)' }: { place: string; size?: number; color?: string }) {
  return (
    <Pressable
      onPress={() => Linking.openURL(mapUrl(place)).catch(() => {})}
      hitSlop={10}
      accessibilityRole="link"
      accessibilityLabel={`Show ${place} on a map`}
      style={({ pressed }) => ({ opacity: pressed ? 0.55 : 1 })}>
      <SymbolView name="globe" size={size} weight="light" tintColor={color} />
    </Pressable>
  );
}
