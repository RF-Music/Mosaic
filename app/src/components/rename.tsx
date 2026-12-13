import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type TextStyle } from 'react-native';

import { WordText } from '@/components/word-box';
import { F } from '@/lib/theme';

export const RN_GREEN = '#7ee8a8';
const RNTXT = 'Green glow indicates a rename idea.';

// A rename review: the words in green, and a small green ? that orbits them once a minute; tap it and it stops to say what the
// green means. Any other review's words show as they are; either way each word can be tapped for its meaning.
export function ReviewWords({ text, rename, style, lines }: { text: string; rename: boolean; style?: StyleProp<TextStyle>; lines?: number }) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [tip, setTip] = useState(false);
  const [a] = useState(() => new Animated.Value(Math.random()));
  useEffect(() => {
    if (!rename) return;
    let stop = false;
    const run = () => {
      if (stop) return;
      Animated.timing(a, { toValue: 1, duration: 60000 * (1 - ((a as any)._value || 0)), easing: Easing.linear, useNativeDriver: true }).start(({ finished }) => {
        if (finished && !stop) {
          a.setValue(0);
          run();
        }
      });
    };
    if (!tip) run();
    else a.stopAnimation();
    return () => {
      stop = true;
      a.stopAnimation();
    };
  }, [rename, tip, a]);

  const words = (
    <WordText
      text={text}
      lines={lines}
      style={[style, rename && { color: RN_GREEN, textShadowColor: 'rgba(98,255,158,0.35)', textShadowRadius: 10 }]}
    />
  );
  if (!rename) return words;
  // the orbit: an ellipse round the words, sampled so it can run on the native side
  const N = 24,
    rx = box.w / 2 + 6,
    ry = box.h / 2 + 6,
    ins = Array.from({ length: N + 1 }, (_, i) => i / N),
    xs = ins.map((p) => box.w / 2 + rx * Math.cos(p * 2 * Math.PI) - 8),
    ys = ins.map((p) => box.h / 2 + ry * Math.sin(p * 2 * Math.PI) - 8);
  return (
    <View onLayout={(e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {words}
      {box.w ? (
        <Animated.View
          style={[
            s.orb,
            {
              transform: [
                { translateX: a.interpolate({ inputRange: ins, outputRange: xs }) },
                { translateY: a.interpolate({ inputRange: ins, outputRange: ys }) },
              ],
            },
          ]}>
          <Pressable onPress={() => setTip((x) => !x)} hitSlop={10} accessibilityLabel="What does the green glow mean?" style={[s.q, tip && { opacity: 1 }]}>
            <Text style={s.qt}>?</Text>
          </Pressable>
        </Animated.View>
      ) : null}
      {tip ? (
        <Pressable onPress={() => setTip(false)} style={s.tip}>
          <Text style={s.tipT}>{RNTXT}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  orb: { position: 'absolute', left: 0, top: 0, zIndex: 4 },
  q: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 0.75,
    borderColor: 'rgba(98,255,158,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.8,
    shadowColor: 'rgb(98,255,158)',
    shadowOpacity: 0.35,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 0 },
  },
  qt: { fontFamily: F.medium, fontSize: 10, color: '#7dffb0', lineHeight: 12 },
  tip: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '100%',
    marginTop: 6,
    zIndex: 10,
    backgroundColor: 'rgba(10,40,24,0.95)',
    borderColor: 'rgba(98,255,158,0.5)',
    borderWidth: 0.75,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  tipT: { fontFamily: F.medium, fontSize: 12, lineHeight: 16, color: '#bff5d4' },
});
