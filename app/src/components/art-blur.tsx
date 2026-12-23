import { Image } from 'expo-image';
import { memo, type ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import type { Theme } from '@/lib/theme';
import { artAt } from '@/lib/util';

// how blurred the artwork behind a song is (on Apple's 100-pixel artwork): soft, but still plainly the artwork
const BLUR = 14;
// how strongly a glow takes back the artwork's own colours (1: all of them)
const VIVID = 0.9;

// a look's background colour, see-through
function see(hex: string, a: number) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return m ? `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})` : `rgba(0,0,0,${a})`;
}

// The artwork's own colours laid back over a glow once it's been darkened for the words on it: a colour blend, so the glow keeps the
// shade's brightness but takes the artwork's hue and richness. It comes out as vivid as the artwork itself without getting any
// lighter, so the words over it stay just as readable. The children are the artwork, drawn just as it is underneath
export function Vivid({ children, amount = VIVID }: { children: ReactNode; amount?: number }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { mixBlendMode: 'color' }]}>
      <View style={[StyleSheet.absoluteFill, { opacity: amount }]}>{children}</View>
    </View>
  );
}

// The page behind a song, in Listen, the Log page and a song's page: its artwork blurred and enlarged to the width of the screen
// (a square, so as tall as it is wide), sitting right behind the cover (cy: the cover's middle) so it reads as the cover spreading
// out. Above and below the square, its top and bottom edges carry straight on up and down to the edges of the screen, each column
// the colour it was at the edge. A flat shade over all of it keeps the words readable (dim: how dark, in the dark looks); in the
// light look it's a pale wash instead. Then the artwork's colours go back over the shade (Vivid), so the glow is rich and bright in
// colour while staying just as dark underneath the words.
// (It's half a dozen layers blended together, so the phone keeps the finished picture of it: sliding it, or scrolling over it, only
// moves that.)
export const ArtBlur = memo(function ArtBlur({ art, t, w, h, cy, dim = 0.46 }: { art: string; t: Theme; w?: number; h?: number; cy?: number; dim?: number }) {
  const win = useWindowDimensions();
  const W = w ?? win.width;
  const H = h ?? win.height;
  const top = Math.round((cy ?? H * 0.45) - W / 2);
  const uri = artAt(art, 100);
  const layers = (
    <>
      <Pull uri={uri} w={W} at={top} h={top} up />
      <Image source={{ uri }} style={{ position: 'absolute', left: 0, top, width: W, height: W }} contentFit="cover" blurRadius={BLUR} />
      <Pull uri={uri} w={W} at={top + W} h={H - top - W} />
    </>
  );
  return (
    <View pointerEvents="none" collapsable={false} shouldRasterizeIOS style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, overflow: 'hidden' }]}>
      {layers}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: see(t.bg, t.dark ? dim : 0.5) }]} />
      <Vivid>{layers}</Vivid>
    </View>
  );
});

// one edge of the blurred square pulled out across the space beyond it (up: the top edge, upwards): a one-point sliver along the
// edge, stretched to fill the space
function Pull({ uri, w, at, h, up }: { uri: string; w: number; at: number; h: number; up?: boolean }) {
  if (h < 0.5) return null;
  return (
    <View style={{ position: 'absolute', left: 0, width: w, top: up ? at - h : at, height: h, overflow: 'hidden' }}>
      <View style={[st.sliver, { width: w, transform: [{ scaleY: h }] }, up ? st.fromBottom : st.fromTop]}>
        <Image source={{ uri }} style={{ position: 'absolute', left: 0, width: w, height: w, top: up ? -1 : 2 - w }} contentFit="cover" blurRadius={BLUR} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  sliver: { position: 'absolute', left: 0, height: 1, overflow: 'hidden' },
  fromBottom: { bottom: 0, transformOrigin: 'bottom' },
  fromTop: { top: 0, transformOrigin: 'top' },
});
