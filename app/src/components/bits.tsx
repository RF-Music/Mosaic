import { Image } from 'expo-image';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { memo, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Svg, { ClipPath, Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { PLATIDX } from '@/lib/plat';
import type { Acct } from '@/lib/store';
import { F, useTheme } from '@/lib/theme';
import { onTip, showTip, tipJustShut, type Tip } from '@/lib/tip';
import { onToast } from '@/lib/toast';
import { nav } from '@/lib/ui';
import { okPic, STAR_PATH, starPct } from '@/lib/util';

import { Press } from './press';

/* ---------- someone's picture, or the plain grey figure ---------- */
// A ring given through style (a border) takes its room from inside the circle, so the picture fills whatever is left inside it,
// dead centre. (A picture the full size sat one ring's width right and down, cut off on that side: the bottom bar's Profile.)
export function Avatar({ a, size = 30, style }: { a?: Acct | null; size?: number; style?: StyleProp<ViewStyle> }) {
  const pic = a && okPic(a.pic) ? a.pic : null;
  return (
    <View style={[{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }, style]}>
      {pic ? (
        <Image source={{ uri: pic }} style={{ width: '100%', height: '100%', borderRadius: size / 2 }} />
      ) : (
        <Svg width="100%" height="100%" viewBox="0 0 40 40">
          <Path d="M20 0a20 20 0 1 0 0 40a20 20 0 1 0 0-40z" fill="#cfc9c3" />
          <Path d="M20 9a7 7 0 1 0 0 14a7 7 0 1 0 0-14z" fill="#8f8993" />
          <Path d="M6.5 34.5c1.8-7.2 7.6-10.5 13.5-10.5s11.7 3.3 13.5 10.5A20 20 0 0 1 20 40a20 20 0 0 1-13.5-5.5z" fill="#8f8993" />
        </Svg>
      )}
    </View>
  );
}

/* ---------- an anonymous review's picture: someone in the dark, with the light behind them. It's the same for
   everyone (its writer too), so it never gives away whose it is. Tapped, "Anonymous review" fades in just under it (see TipHost) ---------- */
let ANID = 0;
export function AnonAvatar({ size = 30, style }: { size?: number; style?: StyleProp<ViewStyle> }) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [id] = useState(() => ++ANID);
  return (
    <Pressable
      ref={ref}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Anonymous review"
      onPress={() => {
        if (tipJustShut(id)) return;
        ref.current?.measureInWindow((x, y, w, h) => showTip({ id, x, y, w, h, text: 'Anonymous review' }));
      }}
      style={[
        { width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: '#1b1440', alignItems: 'center', justifyContent: 'center' },
        style,
      ]}>
      <InShadow size={size} />
    </Pressable>
  );
}

// the drawing itself, 40 x 40 (the website's is the very same one)
const InShadow = memo(function InShadow({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Defs>
        <RadialGradient id="behind" cx="20" cy="16" r="31.2" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#ffb3d6" />
          <Stop offset="0.22" stopColor="#e66fc0" />
          <Stop offset="0.5" stopColor="#8a55e6" />
          <Stop offset="0.78" stopColor="#2f2166" />
          <Stop offset="1" stopColor="#1b1440" />
        </RadialGradient>
      </Defs>
      <Rect width="40" height="40" fill="url(#behind)" />
      <Path
        d="M20 9.2c-4.1 0-7 3.1-7 7.5 0 3 1.3 5.7 3.3 7.3v1.7c0 1.2-.7 2.2-1.8 2.6-4.9 1.8-8.7 4.4-10.2 8.4V40h31.4v-3.3c-1.5-4-5.3-6.6-10.2-8.4-1.1-.4-1.8-1.4-1.8-2.6V24c2-1.6 3.3-4.3 3.3-7.3 0-4.4-2.9-7.5-7-7.5z"
        fill="#0c0a11"
      />
    </Svg>
  );
});

/* ---------- the site's row of five stars: a review's in halves, a song's average to the tenth (every 0.1 adds an equal share of a
   star's area). label: what VoiceOver says for them, where nothing round them does ---------- */
let SBID = 0;
export function StarBar({ value, width = 100, color, empty, label }: { value: number; width?: number; color?: string; empty?: string; label?: string }) {
  const { t } = useTheme();
  const [id] = useState(() => 'sb' + ++SBID);
  const h = (width * 15.56) / 100;
  return (
    <Svg width={width} height={h} viewBox="0 0 100 15.56" accessible={!!label} accessibilityLabel={label}>
      <Defs>
        <ClipPath id={id}>
          <Rect x="0" y="0" width={starPct(value)} height="15.56" />
        </ClipPath>
      </Defs>
      <Path d={STAR_PATH} fill={empty || (t.dark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.18)')} />
      <Path d={STAR_PATH} fill={color || t.ink} clipPath={`url(#${id})`} />
    </Svg>
  );
}

/* ---------- a streaming app's own logo ---------- */
export function PlatLogo({ id, size = 22, color }: { id: string; size?: number; color?: string }) {
  const { t } = useTheme();
  const p = PLATIDX[id];
  if (!p) return null;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={p.d} fill={color || (p.ink ? t.ink : p.dark && t.dark ? '#ffffff' : p.color)} />
    </Svg>
  );
}

/* ---------- buttons: skinny, not chunky ---------- */
export function Btn({
  label,
  onPress,
  kind = 'ink',
  small,
  disabled,
  busy,
  style,
  icon,
}: {
  label: string;
  onPress?: () => void;
  kind?: 'ink' | 'ghost' | 'danger' | 'pop';
  small?: boolean;
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: SymbolViewProps['name'];
}) {
  const { t } = useTheme();
  const bg = kind === 'ink' ? t.accent : kind === 'danger' ? t.bad : kind === 'pop' ? t.pop : 'transparent';
  const fg = kind === 'ink' ? t.accentInk : kind === 'danger' ? '#fff' : kind === 'pop' ? t.popInk : t.ink;
  return (
    <Press
      onPress={onPress}
      disabled={disabled || busy}
      give={0.95}
      box={style}
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={[
        {
          height: small ? 32 : 40,
          paddingHorizontal: small ? 14 : 18,
          borderRadius: 999,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 6,
          backgroundColor: bg,
          borderWidth: kind === 'ghost' ? StyleSheet.hairlineWidth * 2 : 0,
          borderColor: t.dark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.2)',
          opacity: disabled ? 0.45 : 1,
        },
      ]}>
      {busy ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <>
          {icon ? <SymbolView name={icon} size={small ? 13 : 15} weight="medium" tintColor={fg} /> : null}
          <Text style={{ fontFamily: F.semibold, fontSize: small ? 12.5 : 14, color: fg }}>{label}</Text>
        </>
      )}
    </Press>
  );
}

// a plain text button, like the site's links
export function LinkBtn({ label, onPress, style, color }: { label: string; onPress?: () => void; style?: StyleProp<TextStyle>; color?: string }) {
  const { t } = useTheme();
  return (
    <Text onPress={onPress} suppressHighlighting accessibilityRole="button" style={[{ fontFamily: F.semibold, fontSize: 14, color: color || t.ink, textDecorationLine: 'underline', textDecorationColor: t.faint }, style]}>
      {label}
    </Text>
  );
}

/* ---------- the "← Back" link at the top of pages that slide in over the four ---------- */
export function BackLink({ label = 'Back', onPress }: { label?: string; onPress?: () => void }) {
  const { t } = useTheme();
  return (
    <Pressable onPress={onPress || nav.back} hitSlop={10} accessibilityRole="button" accessibilityLabel={label} style={{ alignSelf: 'flex-start', marginBottom: 14 }}>
      <Text style={{ fontFamily: F.semibold, fontSize: 14, color: t.ink }}>← {label}</Text>
    </Pressable>
  );
}

/* ---------- a page's heading ---------- */
export function H({ children, size = 24, style }: { children: ReactNode; size?: number; style?: StyleProp<TextStyle> }) {
  const { t } = useTheme();
  return <Text style={[{ fontFamily: F.bold, fontSize: size, color: t.ink, letterSpacing: -0.3 }, style]}>{children}</Text>;
}
export function Meta({ children, style, lines }: { children: ReactNode; style?: StyleProp<TextStyle>; lines?: number }) {
  const { t } = useTheme();
  return (
    <Text numberOfLines={lines} style={[{ fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: t.soft }, style]}>
      {children}
    </Text>
  );
}

// a card on the page's surface
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { t } = useTheme();
  return (
    <View style={[{ backgroundColor: t.surface, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: t.line, padding: 16 }, style]}>
      {children}
    </View>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  const { t } = useTheme();
  return (
    <View style={{ paddingVertical: 40, paddingHorizontal: 24, alignItems: 'center' }}>
      <Text style={{ fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: t.soft, textAlign: 'center' }}>{children}</Text>
    </View>
  );
}

/* ---------- the note at the bottom of the screen ---------- */
export function ToastHost({ bottom }: { bottom: number }) {
  const { t } = useTheme();
  const [msg, setMsg] = useState<{ id: number; text: string } | null>(null);
  const [o] = useState(() => new Animated.Value(0));
  useEffect(
    () =>
      onToast((x) => {
        if (x) {
          setMsg(x);
          Animated.timing(o, { toValue: 1, duration: 180, useNativeDriver: true }).start();
        } else Animated.timing(o, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => setMsg(null));
      }),
    [o],
  );
  if (!msg) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: 20,
        right: 20,
        bottom,
        alignItems: 'center',
        opacity: o,
        transform: [{ translateY: o.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }],
        zIndex: 900,
      }}>
      <View style={{ backgroundColor: t.accent, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 10, maxWidth: 420 }}>
        <Text style={{ fontFamily: F.medium, fontSize: 13.5, lineHeight: 19, color: t.accentInk, textAlign: 'center' }}>{msg.text}</Text>
      </View>
    </Animated.View>
  );
}

/* ---------- the little label under something tapped (an anonymous review's picture) ---------- */
// It fades in slowly, centred just under what was tapped and kept on screen, and fades out quickly the moment a new touch starts
// anywhere (a scroll beginning, another button). Its width is only known once it's laid out, so it shows from then.
export function TipHost() {
  const { width } = useWindowDimensions();
  const [tip, setTip] = useState<Tip | null>(null);
  const [lw, setLw] = useState(0);
  const [o] = useState(() => new Animated.Value(0));
  useEffect(
    () =>
      onTip((x) => {
        o.stopAnimation();
        if (x) {
          o.setValue(0);
          setTip(x);
          Animated.timing(o, { toValue: 1, duration: 750, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start();
        } else
          Animated.timing(o, { toValue: 0, duration: 120, useNativeDriver: true }).start(({ finished }) => {
            if (finished) setTip(null);
          });
      }),
    [o],
  );
  if (!tip) return null;
  const left = Math.max(10, Math.min(width - 10 - lw, tip.x + tip.w / 2 - lw / 2));
  return (
    <Animated.View
      pointerEvents="none"
      onLayout={(e) => setLw(e.nativeEvent.layout.width)}
      style={{ position: 'absolute', top: tip.y + tip.h + 6, left, opacity: o, zIndex: 950 }}>
      <View style={[tipSt.box, { opacity: lw ? 1 : 0 }]}>
        <Text allowFontScaling={false} style={tipSt.text}>
          {tip.text}
        </Text>
      </View>
    </Animated.View>
  );
}
// a slim dark pill, the colour of that picture's circle, the same in light and dark
const tipSt = StyleSheet.create({
  box: {
    backgroundColor: 'rgba(52,51,60,0.96)',
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  text: { fontFamily: F.semibold, fontSize: 12, color: '#fff' },
});

/* ---------- a thin SF Symbol in the page's ink ---------- */
export function Ico({ name, size = 18, color, weight = 'light' }: { name: SymbolViewProps['name']; size?: number; color?: string; weight?: SymbolViewProps['weight'] }) {
  const { t } = useTheme();
  return <SymbolView name={name} size={size} weight={weight} tintColor={color || t.ink} />;
}

// a count beside an icon; an infinite one is written ∞
export function Count({ n, color, style }: { n: number; color?: string; style?: StyleProp<TextStyle> }) {
  const { t } = useTheme();
  if (!n) return null;
  return <Text style={[{ fontFamily: F.medium, fontSize: n === Infinity ? 15 : 12.5, color: color || t.ink }, style]}>{n === Infinity ? '∞' : n}</Text>;
}
