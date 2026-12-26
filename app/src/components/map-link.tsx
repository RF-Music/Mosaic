import * as Location from 'expo-location';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Linking, Platform, Pressable } from 'react-native';

import { countryName, placeWords } from '@/lib/places';
import { fold } from '@/lib/util';

// A little globe beside a place (where an artist is from): tap it and the place opens on a map, in Apple Maps on an iPhone and
// Google Maps anywhere else.

// Apple Maps is given the exact spot. Handed only a name, it takes it as something typed in its search box and looks for the nearest thing
// that's a bit like it (Sturge Town in Jamaica came up as Sturge Street in London). So the phone works out where the place is first, and
// it's only used if it's in the right country
async function spotOf(place: string) {
  const words = ' ' + fold(placeWords(place)).replace(/[^a-z]+/g, ' ') + ' ';
  for (const at of (await Location.geocodeAsync(place)).slice(0, 2)) {
    const [there] = await Location.reverseGeocodeAsync(at);
    const land = there?.isoCountryCode ? fold(countryName(there.isoCountryCode)).replace(/[^a-z]+/g, ' ') : '';
    if (land && words.includes(' ' + land + ' ')) return at.latitude.toFixed(5) + ',' + at.longitude.toFixed(5);
  }
  return '';
}

export async function mapUrl(place: string) {
  const q = encodeURIComponent(place);
  if (Platform.OS !== 'ios') return 'https://www.google.com/maps/search/?api=1&query=' + q;
  const spot = await Promise.race([spotOf(place).catch(() => ''), new Promise<string>((ok) => setTimeout(() => ok(''), 3000))]);
  // (no spot: its whole address, which Maps looks up as it is rather than searching near you)
  return spot ? `https://maps.apple.com/?ll=${spot}&q=${q}&z=${place.includes(',') ? 11 : 5}` : 'https://maps.apple.com/?address=' + q;
}

export function MapLink({ place, size = 13, color = 'rgba(255,255,255,0.85)' }: { place: string; size?: number; color?: string }) {
  // it dims while the spot's looked up
  const [busy, setBusy] = useState(false);
  const open = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await Linking.openURL(await mapUrl(place));
    } catch {}
    setBusy(false);
  };
  return (
    <Pressable
      onPress={open}
      hitSlop={10}
      accessibilityRole="link"
      accessibilityLabel={`Show ${place} on a map`}
      style={({ pressed }) => ({ opacity: pressed || busy ? 0.45 : 1 })}>
      <SymbolView name="globe" size={size} weight="light" tintColor={color} />
    </Pressable>
  );
}
