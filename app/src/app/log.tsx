import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Alert,
  Animated,
  AppState,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { ClipPath, Defs, Path, Rect } from 'react-native-svg';

import { ArtBlur } from '@/components/art-blur';
import { BackLink, Btn } from '@/components/bits';
import { useChrome } from '@/components/page';
import { Pop, Press, usePresence } from '@/components/press';
import * as api from '@/lib/api';
import { useInfo } from '@/lib/info';
import { knock, tick } from '@/lib/motion';
import { prevFor, pvStop } from '@/lib/preview';
import { S, emit, inLater, loadLater, myReview, revOf, revSong, useStore, type SongRef } from '@/lib/store';
import { F, useTheme, type Theme } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { P, goPage, songFromParams, useHoldStill, useStill } from '@/lib/ui';
import { artAt, chained, clipWords, hueGrad, okArt, rnum, starPct, STAR_PATH, wordsOf } from '@/lib/util';

// The Log page, laid out like Listen: behind it the artwork, blurred and as wide as the screen, spreading out from the cover; the
// stars (press on them and slide along: they follow in tenths of a star; a plain tap gives a half or whole star) and the name above
// a big cover, the part of a song that plays in Listen right under it, then how it makes you feel (as big as the name, as in Listen):
// up to five words, and it can't be left out. Then an album's tracks to rate, posting anonymously, and deleting a review you're
// editing. A tap on the cover plays the part you've picked. A tap on the words box brings up the writer, docked on top of the keyboard.
// The page never moves: it doesn't scroll (the cover takes whatever height the rest leaves, and only an album's tracks scroll, in
// their own space), and it can't be swiped away (_layout.tsx), so sliding along the stars or the part that plays is only ever that.

const CLIPW = 15;
const STAR_W = 190;
const ASK = 'How does this make you feel?';
// a review has to say something: a word in any language, a number or an emoji (a lone full stop doesn't count)
const SAYS = /[\p{L}\p{N}\u203c-\u2bff\u{1f000}-\u{1faff}]/u;
const STRIP_H = 34;

// a thin edge that shows on the blur in either look
const edgeOf = (t: Theme) => (t.dark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.18)');

export default function LogScreen() {
  const { t } = useTheme();
  useStore();
  const c = useChrome();
  const { width: W, height: SH } = useWindowDimensions();
  const p = useLocalSearchParams<Record<string, string>>();
  const r = p.id ? revOf(p.id) || null : null;
  const s: SongRef | null = useMemo(() => (r ? revSong(r) : songFromParams(p)), [r, p]);
  const alb = s?.type === 'Album';
  const song = s?.type === 'Song';
  const [rating, setRating] = useState(r ? r.rating : 0);
  const [text, setText] = useState(r ? r.text : '');
  const [anon, setAnon] = useState(!!r?.anon);
  const [clip, setClip] = useState<number | null>(r && r.type === 'Song' && r.clip != null ? r.clip : null);
  const [rt, setRt] = useState<Record<string, number>>(() => {
    const o: Record<string, number> = {};
    (r?.tracks || []).forEach((x) => (o[x.t.toLowerCase()] = x.r));
    return o;
  });
  const [err, setErr] = useState('');
  const [dupe, setDupe] = useState(false);
  const [busy, setBusy] = useState(false);
  // how tall the back link and everything above and below the cover are, once laid out; the cover gets the rest
  const [hs, setHs] = useState({ k: 0, a: 0, b: 0 });
  // writing your words (the writer is up, over the keyboard)
  const [writing, setWriting] = useState(false);
  // a finger sliding along a track's stars holds the tracks still
  const still = useStill();
  // the middle of the cover, so the blur behind it spreads out from it
  const [mid, setMid] = useState<number | null>(null);
  const info = useInfo(alb ? s : null);
  const cp = useClip(song ? s : null);
  // the play button on the cover, while there's something to play and it isn't playing
  const idle = usePresence(song && !!cp.url && !cp.playing);
  const n = wordsOf(text);
  // putting something right takes its message away
  const rate = (v: number | ((x: number) => number)) => {
    setRating(v);
    setErr('');
  };
  const write = (v: string) => {
    setText(v);
    if (SAYS.test(v)) setErr('');
  };

  if (!s) return null;
  const art = okArt(s.art) ? s.art! : '';
  // the cover: as big as the rest of the page leaves room for (an album's is kept small, so its tracks get the room). Until the rest has
  // been laid out, about what it will be
  const room = SH - c.top - c.bottom;
  const big = Math.min(W - 80, 340);
  const used = hs.a && hs.b ? hs.k + hs.a + hs.b : 372;
  const cw = Math.round(alb ? Math.max(64, Math.min(132, room * 0.19)) : Math.max(56, Math.min(big, room - used)));
  const L = Math.min(CLIPW, cp.dur);
  const from = Math.min(clip ?? 0, Math.max(0, cp.dur - L));
  const canPlay = song && !!cp.url;
  const edge = edgeOf(t);
  // what the words box asks while it's empty
  const hint = ASK;
  const tall = (k: 'k' | 'a' | 'b', h: number) => setHs((x) => (Math.abs(x[k] - h) < 1 ? x : { ...x, [k]: h }));
  // the rating a tenth up or down
  const nudge = (d: number) => {
    tick();
    rate((x) => rnum(x + d));
  };

  async function save() {
    if (!s || busy) return;
    setErr('');
    const dx = myReview(s, r?.id);
    if (dx) {
      setDupe(true);
      return;
    }
    const txt = text.trim();
    if (!SAYS.test(txt)) {
      setErr('Say how it makes you feel first.');
      setWriting(true);
      return;
    }
    if (!(rating > 0)) return setErr(alb ? 'Choose a star rating for the whole album.' : 'Choose a star rating.');
    if (wordsOf(txt) > 5)
      return setErr(
        chained(txt) ? 'Reviews are limited to 5 words, and joined-up words like best-album-ever count separately. Shorten it to save.' : 'Reviews are limited to 5 words. Shorten it to save.',
      );
    const tracks = alb
      ? (info?.tracks || [])
          .map((x) => ({ d: x.d, n: x.n, t: x.title, r: rnum(rt[x.title.toLowerCase()] || 0) }))
          .filter((x) => x.r > 0)
      : null;
    setBusy(true);
    pvStop();
    cp.stop();
    const wasL = S.laterOK && inLater(s);
    // (renaming isn't part of the app: a review written as a rename on the website keeps that when it's edited here)
    const res = await api
      .saveReview({ title: s.title, artist: s.artist, type: s.type, art: s.art, tid: s.tid, rating, text: txt, rename: !!r?.rename && !!txt, anon, tracks: tracks && tracks.length ? tracks : null, clip: s.type === 'Song' ? clip : null }, r)
      .catch(() => ({ error: "Couldn't save. Check your connection and try again." }));
    setBusy(false);
    if (res.error) return setErr(res.error);
    if (wasL) api.toggleLater(s);
    else if (S.laterOK && !r) loadLater().then(emit);
    if (!r) toast(wasL ? 'Felt, and taken off your listen later.' : 'Felt.');
    goPage(P.profile);
  }

  function del() {
    if (!r) return;
    Alert.alert('Delete this review?', '', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          api.delReview(r.id).then(
            () => {
              if (router.canGoBack()) router.back();
            },
            () => setErr("Couldn't delete it. Check your connection and try again."),
          ),
      },
    ]);
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {art ? <ArtBlur art={art} t={t} cy={mid ?? undefined} /> : null}
      <View style={{ flex: 1, paddingTop: c.top, paddingBottom: c.bottom, paddingHorizontal: 20 }}>
        <View onLayout={(e) => tall('k', e.nativeEvent.layout.height)}>
          <BackLink />
        </View>
        {/* on a tall screen the spare room goes above and below, a touch more below */}
        {alb ? null : <View style={{ flexGrow: 1 }} />}

        {/* above the cover: the stars, then the name */}
        <View style={st.above} onLayout={(e) => tall('a', e.nativeEvent.layout.height)}>
          <View style={st.rate}>
            <View style={st.side} />
            <Stars value={rating} onChange={rate} size={STAR_W / 5} />
            <View style={[st.side, st.sideR]}>
              <Text style={[st.rval, { color: t.ink }]}>{rating.toFixed(1)}</Text>
              {/* a tenth up or down: one thin two-part button, each half big enough to hit without aiming, with a tick you can feel */}
              <View style={[st.step, { borderColor: edge }]}>
                <Pressable
                  onPress={() => nudge(0.1)}
                  hitSlop={{ top: 10, left: 10, right: 12 }}
                  style={({ pressed }) => [st.stepB, pressed && { backgroundColor: t.dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.08)' }]}
                  accessibilityRole="button"
                  accessibilityLabel="Raise rating by 0.1">
                  <SymbolView name="chevron.up" size={14} weight="semibold" tintColor={t.ink} />
                </Pressable>
                <View style={[st.stepLine, { backgroundColor: edge }]} />
                <Pressable
                  onPress={() => nudge(-0.1)}
                  hitSlop={{ bottom: 10, left: 10, right: 12 }}
                  style={({ pressed }) => [st.stepB, pressed && { backgroundColor: t.dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.08)' }]}
                  accessibilityRole="button"
                  accessibilityLabel="Lower rating by 0.1">
                  <SymbolView name="chevron.down" size={14} weight="semibold" tintColor={t.ink} />
                </Pressable>
              </View>
            </View>
          </View>
          <Text style={[st.title, { color: t.ink }]} numberOfLines={2}>
            {s.title}
          </Text>
          <Text style={[st.artist, { color: t.soft }]} numberOfLines={1}>
            {s.artist}
            {alb ? ' · Album' : ''}
          </Text>
        </View>

        {/* the cover, in the middle (a touch above it): a tap plays the part that plays, round and round, and stops it */}
        <View style={{ width: cw, height: cw, alignSelf: 'center' }} onLayout={(e) => setMid(Math.round(e.nativeEvent.layout.y + e.nativeEvent.layout.height / 2))}>
          <Press
            disabled={!canPlay}
            onPress={() => {
              tick();
              if (cp.playing) cp.stop();
              else cp.play(from);
            }}
            give={0.965}
            accessibilityLabel={canPlay ? (cp.playing ? 'Stop' : 'Play the part that plays in Listen') : s.title}
            style={[st.cover, { width: cw, height: cw }]}>
            <LinearGradient colors={hueGrad(s.title + s.artist)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            {art ? <Image source={{ uri: artAt(art, 600) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={160} /> : null}
            {idle.here ? (
              <Animated.View
                style={[
                  st.playAt,
                  {
                    opacity: idle.a.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
                    transform: [{ scale: idle.a.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }],
                  },
                ]}
                pointerEvents="none">
                <View style={st.playDot}>
                  <SymbolView name="play.fill" size={18} tintColor="#fff" />
                </View>
              </Animated.View>
            ) : null}
          </Press>
        </View>

        {/* under it: the part that plays, your words, then post */}
        <View style={alb ? { flex: 1, minHeight: 0 } : null} onLayout={alb ? undefined : (e) => tall('b', e.nativeEvent.layout.height)}>
          {song ? (
            cp.url === '' ? (
              <Text style={[st.none, { color: t.soft }]}>No preview for this one</Text>
            ) : (
              <ClipStrip s={s} w={big} clip={clip} setClip={setClip} cp={cp} />
            )
          ) : null}

          {/* your words, as they'll show: a tap brings up the writer */}
          <Pressable
            onPress={() => setWriting(true)}
            accessibilityRole="button"
            accessibilityLabel={text ? `Your words: ${text}` : ASK}
            accessibilityHint="Opens the keyboard to write, up to five words"
            style={({ pressed }) => [st.tx, { borderColor: edge, backgroundColor: t.dark ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.55)', opacity: pressed ? 0.75 : 1 }]}>
            {text ? (
              <Text style={[st.txT, { color: t.ink }]}>{text}</Text>
            ) : (
              <Text style={[st.txT, { color: t.soft, fontSize: 19 }]} numberOfLines={1} adjustsFontSizeToFit>
                {hint}
              </Text>
            )}
          </Pressable>
          {writing ? (
            <Writer s={s} art={art} text={text} setText={write} hint={hint} onClose={() => setWriting(false)} />
          ) : null}
          <View style={st.under}>
            <Text style={[st.err, { color: t.bad }]} accessibilityLiveRegion="polite">
              {dupe ? (
                <>
                  You’ve already reviewed this {alb ? 'album' : 'song'}.{' '}
                  <Text
                    style={{ textDecorationLine: 'underline', fontFamily: F.semibold }}
                    onPress={() => {
                      const m = myReview(s, r?.id);
                      if (m) router.setParams({ id: String(m.id) } as never);
                      setDupe(false);
                    }}>
                    Edit that review
                  </Text>
                </>
              ) : (
                err || (n > 5 && chained(text) ? 'Joined-up words count separately' : '')
              )}
            </Text>
            <Text style={[st.wc, { color: n > 5 ? t.bad : t.soft }]}>{n} / 5 words</Text>
          </View>

          {/* an album's tracks: the only thing here that scrolls, in the space between your words and posting */}
          {alb && info?.tracks?.length ? (
            <View style={{ flex: 1, minHeight: 0, marginTop: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={[st.label, { color: t.ink }]}>Rate the tracks</Text>
                <Text style={{ fontFamily: F.regular, fontSize: 12.5, color: t.soft }}>
                  {Object.values(rt).filter((v) => v > 0).length} of {info.tracks.length} rated
                </Text>
              </View>
              <ScrollView style={{ flex: 1, marginTop: 6 }} scrollEnabled={!still} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 8 }}>
                {info.tracks.map((x, i) => {
                  const k = x.title.toLowerCase();
                  return (
                    <View key={i} style={st.trk}>
                      <Text style={{ fontFamily: F.medium, fontSize: 12, color: t.soft, width: 20, textAlign: 'right' }}>{x.n || ''}</Text>
                      <Text style={{ flex: 1, fontFamily: F.regular, fontSize: 14, color: t.ink }} numberOfLines={1}>
                        {x.title}
                      </Text>
                      <Stars value={rt[k] || 0} onChange={(v) => setRt((o) => ({ ...o, [k]: v }))} size={18} />
                      {rt[k] ? (
                        <Pressable onPress={() => setRt((o) => ({ ...o, [k]: 0 }))} hitSlop={6} accessibilityLabel={`Clear rating for ${x.title}`}>
                          <Text style={{ color: t.soft, fontSize: 15 }}>×</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </ScrollView>
            </View>
          ) : alb ? (
            <View style={{ flex: 1 }} />
          ) : null}

          <View style={st.acts}>
            <Press
              onPress={() => {
                const v = !anon;
                if (v) knock();
                else tick();
                setAnon(v);
                if (v) toast('Posting anonymously: your name stays off it, so no one else can see it’s yours.');
              }}
              hitSlop={6}
              accessibilityRole="switch"
              accessibilityState={{ checked: anon }}
              accessibilityLabel="Post anonymously"
              accessibilityHint="Your name stays off it: no one else can see it’s yours"
              give={0.94}
              style={[st.anon, { borderColor: anon ? t.pop : edge, backgroundColor: anon ? 'rgba(255,99,173,0.14)' : 'transparent' }]}>
              <Pop on={anon}>
                <SymbolView name={anon ? 'eye.slash.fill' : 'eye.slash'} size={13} weight="regular" tintColor={anon ? t.pop : t.ink} />
              </Pop>
              <Text style={[st.anonT, { color: anon ? t.pop : t.ink }]}>Anonymous</Text>
            </Press>
            <View style={{ flex: 1 }} />
            <Btn label="Cancel" kind="ghost" small onPress={() => (router.canGoBack() ? router.back() : goPage(0))} />
            <Btn label={r ? 'Save changes' : 'Feel it'} small onPress={save} busy={busy} />
          </View>
          {r ? (
            <Text onPress={del} suppressHighlighting accessibilityRole="button" style={[st.del, { color: t.bad }]}>
              Delete review
            </Text>
          ) : null}
        </View>
        {alb ? null : <View style={{ flexGrow: 1.3 }} />}
      </View>
    </View>
  );
}

/* ---------- the writer: a tap on the words box brings it up, docked right on top of the keyboard, while the page stays just where it
   was, softly blurred behind. Along the top, the song it's for and Done; your words big in the middle, as Listen shows them; the
   count under them. Return, Done or a tap on the page puts it away ---------- */
function Writer({
  s,
  art,
  text,
  setText,
  hint,
  onClose,
}: {
  s: SongRef;
  art: string;
  text: string;
  setText: (v: string) => void;
  hint: string;
  onClose: () => void;
}) {
  const { t } = useTheme();
  const inp = useRef<ComponentRef<typeof TextInput>>(null);
  const n = wordsOf(text);
  const edge = edgeOf(t);
  const done = () => {
    Keyboard.dismiss();
    onClose();
  };
  return (
    <Modal visible transparent animationType="fade" onShow={() => inp.current?.focus()} onRequestClose={done}>
      <Pressable style={StyleSheet.absoluteFill} onPress={done} accessibilityRole="button" accessibilityLabel="Done">
        <BlurView intensity={30} tint={t.dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: t.dark ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,0.22)' }]} />
      </Pressable>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={st.wWrap} pointerEvents="box-none">
        <View style={[st.wCard, { borderColor: edge, backgroundColor: t.dark ? 'rgba(24,23,29,0.94)' : 'rgba(255,255,255,0.96)' }]}>
          <View style={st.wHead}>
            {art ? <Image source={{ uri: artAt(art, 100) }} style={st.wArt} contentFit="cover" /> : null}
            <View style={{ flex: 1 }}>
              <Text style={[st.wTitle, { color: t.ink }]} numberOfLines={1}>
                {s.title}
              </Text>
              <Text style={[st.wArtist, { color: t.soft }]} numberOfLines={1}>
                {s.artist}
              </Text>
            </View>
            <Press onPress={done} hitSlop={8} give={0.93} style={[st.wDone, { borderColor: edge }]}>
              <Text style={[st.wDoneT, { color: t.ink }]}>Done</Text>
            </Press>
          </View>
          <TextInput
            ref={inp}
            value={text}
            onChangeText={(v) => setText(clipWords(v, 5))}
            placeholder={hint}
            placeholderTextColor={t.faint}
            maxLength={120}
            multiline
            submitBehavior="blurAndSubmit"
            returnKeyType="done"
            onSubmitEditing={done}
            keyboardAppearance={t.dark ? 'dark' : 'light'}
            selectionColor={t.pop}
            accessibilityLabel="Your thoughts"
            style={[st.wIn, { color: t.ink }, !text && { fontSize: 19 }]}
          />
          <View style={[st.wLine, { backgroundColor: edge }]} />
          <View style={[st.under, { marginTop: 10 }]}>
            <Text style={[st.wc, { color: n > 5 ? t.bad : t.soft }]}>{n} / 5 words</Text>
          </View>
          {n > 5 && chained(text) ? <Text style={[st.note, { color: t.bad }]}>Joined-up words count separately</Text> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// press on a row of stars and slide along it: the rating follows in tenths of a star (a plain tap gives a half or whole star)
function Stars({ value, onChange, size = 34 }: { value: number; onChange: (v: number) => void; size?: number }) {
  const { t } = useTheme();
  const W = size * 5; // five stars, each a fifth of the row
  const Hh = (W * 15.56) / 100;
  const box = useRef(W);
  const moved = useRef(false);
  const startX = useRef(0);
  const last = useRef(-1);
  // the latest onChange, so the slide keeps going through every re-render it causes
  const cb = useRef(onChange);
  cb.current = onChange;
  // the page holds still while a finger slides along the stars
  const hold = useHoldStill();
  const pan = useMemo(() => {
    const from = (x: number) => {
      // which star and how far into it, by area, in tenths
      const u = Math.max(0, Math.min(100, (x / box.current) * 100));
      const k = Math.floor(u / 20);
      const inStar = (u - 20 * k - 3.44) / 13.12;
      const f = Math.max(0, Math.min(1, inStar));
      return Math.max(0.1, Math.min(5, Math.round((k + f) * 10) / 10));
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        hold(true);
        moved.current = false;
        startX.current = e.nativeEvent.locationX;
        last.current = -1;
      },
      onPanResponderMove: (_, g) => {
        if (Math.abs(g.dx) > 4) moved.current = true;
        if (!moved.current) return;
        const v = from(startX.current + g.dx);
        if (v === last.current) return;
        // a tick you can feel at every half star
        if (Math.round(v * 2) !== Math.round(last.current * 2)) tick();
        last.current = v;
        cb.current(v);
      },
      onPanResponderRelease: () => {
        hold(false);
        if (!moved.current) {
          // a tap: the left half of a star gives a half star, the right half the whole star
          const u = (startX.current / box.current) * 5;
          const i = Math.min(5, Math.floor(u) + 1);
          tick();
          cb.current(u - (i - 1) < 0.5 ? i - 0.5 : i);
        }
      },
      onPanResponderTerminate: () => hold(false),
    });
  }, [hold]);
  const [id] = useState(() => 'st' + Math.random().toString(36).slice(2));
  return (
    <View onLayout={(e) => (box.current = e.nativeEvent.layout.width)} {...pan.panHandlers} style={{ width: W, height: Hh + 8, justifyContent: 'center' }} accessibilityRole="adjustable" accessibilityLabel={`Rating ${value.toFixed(1)} out of 5`}>
      <View pointerEvents="none">
        <Svg width={W} height={Hh} viewBox="0 0 100 15.56">
          <Defs>
            <ClipPath id={id}>
              <Rect x="0" y="0" width={starPct(value)} height="15.56" />
            </ClipPath>
          </Defs>
          <Path d={STAR_PATH} fill={t.dark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.16)'} />
          <Path d={STAR_PATH} fill={t.ink} clipPath={`url(#${id})`} />
        </Svg>
      </View>
    </View>
  );
}

/* ---------- the Log page's player for the part that plays: Apple's 30-second preview, looping round the chosen 15 seconds while
   it plays, with a playhead to follow. It stops when you leave the page or the app ---------- */
type Clip = { url: string | null; playing: boolean; dur: number; ph: Animated.Value; play: (from: number) => void; stop: () => void };

function useClip(s: SongRef | null): Clip {
  const k = s ? s.type + '|' + (s.tid || s.title + '|' + s.artist) : '';
  const sRef = useRef(s);
  sRef.current = s;
  // null: still looking it up; '': there's no preview
  const [url, setUrl] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [dur, setDur] = useState(30);
  const [ph] = useState(() => new Animated.Value(0));
  const pl = useRef<AudioPlayer | null>(null);
  const at = useRef(0);
  const tok = useRef(0);

  useEffect(() => {
    const s0 = sRef.current;
    if (!k || !s0) return;
    let live = true;
    prevFor(s0).then((x) => live && setUrl(x.url || ''));
    return () => {
      live = false;
      tok.current++;
      try {
        pl.current?.remove();
      } catch {}
      pl.current = null;
      setUrl(null);
      setPlaying(false);
    };
  }, [k]);

  const stop = useCallback(() => {
    tok.current++;
    try {
      pl.current?.pause();
    } catch {}
    setPlaying(false);
  }, []);

  const play = useCallback(
    async (from: number) => {
      if (!url) return;
      pvStop();
      const my = ++tok.current;
      at.current = from;
      ph.setValue(0);
      setPlaying(true);
      try {
        await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'doNotMix' });
      } catch {}
      if (tok.current !== my) return;
      if (!pl.current) pl.current = createAudioPlayer({ uri: url }, { updateInterval: 200 });
      const a = pl.current;
      const go = () => {
        if (tok.current !== my) return;
        const on = () => {
          if (tok.current === my) a.play();
        };
        a.seekTo(from).then(on, on);
      };
      if (a.isLoaded) go();
      else {
        let n = 0;
        const iv = setInterval(() => {
          if (tok.current !== my || a.isLoaded || ++n > 50) {
            clearInterval(iv);
            go();
          }
        }, 100);
      }
    },
    [url, ph],
  );

  // the chosen part loops round while it plays; the playhead follows along
  useEffect(() => {
    if (!playing) return;
    const iv = setInterval(() => {
      const a = pl.current;
      if (!a || !a.isLoaded) return;
      const d = a.duration > 1 ? a.duration : 30;
      setDur((x) => (Math.abs(x - d) > 0.5 ? d : x));
      const L = Math.min(CLIPW, d);
      const st0 = at.current;
      const tm = a.currentTime;
      if (tm >= st0 + L - 0.05 || tm < st0 - 0.4 || (!a.playing && tm >= d - 0.25)) {
        const my = tok.current;
        ph.setValue(0);
        a.seekTo(st0).then(
          () => {
            if (tok.current === my) a.play();
          },
          () => {},
        );
        return;
      }
      Animated.timing(ph, { toValue: Math.max(0, Math.min(1, (tm - st0) / L)), duration: 150, easing: Easing.linear, useNativeDriver: true }).start();
    }, 150);
    return () => clearInterval(iv);
  }, [playing, ph]);

  // off to another app: it stops
  useEffect(() => {
    const sub = AppState.addEventListener('change', (x) => {
      if (x !== 'active') stop();
    });
    return () => sub.remove();
  }, [stop]);

  return { url, playing, dur, ph, play, stop };
}

/* ---------- "The part that plays", right under the cover: the pink window is the 15 seconds Listen plays, out of Apple's 30. Drag
   it along (it moves with your finger from wherever you press, a tick for each second) or tap where you want it; let go and it
   plays from there. The bars are a pattern made from the song, not its real sound ---------- */
function ClipStrip({ s, w, clip, setClip, cp }: { s: SongRef; w: number; clip: number | null; setClip: (v: number) => void; cp: Clip }) {
  const { t } = useTheme();
  const ready = !!cp.url;
  const dur = cp.dur;
  const L = Math.min(CLIPW, dur);
  const max = Math.max(0, dur - L);
  const st0 = Math.min(clip ?? 0, max);
  const [drag, setDrag] = useState<number | null>(null);
  const at = drag ?? st0;
  const g = useRef({ w, dur, L, st: st0, x0: 0, from: 0, v: 0, moved: false, sec: 0 });
  Object.assign(g.current, { w, dur, L, st: st0 });
  const fns = useRef({ setClip, play: cp.play });
  fns.current = { setClip, play: cp.play };
  // the page holds still while a finger slides the window along: no scrolling up or down
  const hold = useHoldStill();

  const pan = useMemo(() => {
    const fit = (v: number) => Math.min(Math.max(0, v), Math.max(0, g.current.dur - g.current.L));
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        hold(true);
        const q = g.current;
        q.x0 = e.nativeEvent.locationX;
        q.from = q.st;
        q.v = q.st;
        q.moved = false;
        q.sec = Math.round(q.st);
      },
      onPanResponderMove: (_, gs) => {
        const q = g.current;
        if (!q.moved && Math.abs(gs.dx) < 4) return;
        q.moved = true;
        q.v = fit(q.from + (gs.dx / Math.max(1, q.w)) * q.dur);
        setDrag(q.v);
        const sec = Math.round(q.v);
        if (sec !== q.sec) {
          q.sec = sec;
          tick();
        }
      },
      onPanResponderRelease: () => {
        hold(false);
        const q = g.current;
        // a tap puts the middle of the window where you tapped
        const v = Math.round((q.moved ? q.v : fit((q.x0 / Math.max(1, q.w)) * q.dur - q.L / 2)) * 10) / 10;
        setDrag(null);
        fns.current.setClip(v);
        fns.current.play(v);
      },
      onPanResponderTerminate: () => {
        hold(false);
        setDrag(null);
      },
    });
  }, [hold]);

  const N = Math.max(24, Math.round(w / 5.5));
  const bars = useMemo(() => {
    let h = 0;
    const k = String(s.tid || s.title + s.artist);
    for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) | 0;
    let x = h || 7;
    const rnd = () => {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      return ((x >>> 0) % 1000) / 1000;
    };
    return Array.from({ length: N }, (_, i) => Math.round(26 + 74 * Math.abs(Math.sin(i * 0.42 + rnd() * 2.4)) * (0.5 + 0.5 * rnd())));
  }, [s.tid, s.title, s.artist, N]);

  const px = (v: number) => (v / Math.max(1, dur)) * w;
  const a0 = px(at),
    a1 = px(at + L);
  const faint = t.dark ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.22)';
  return (
    <View style={{ width: w, alignSelf: 'center', marginTop: 14, opacity: ready ? 1 : 0.45 }}>
      <View
        style={{ height: STRIP_H, justifyContent: 'center' }}
        {...(ready ? pan.panHandlers : {})}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="The part that plays in Listen"
        accessibilityValue={{ text: `${fmt(at)} to ${fmt(at + L)}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => setClip(Math.min(max, Math.max(0, st0 + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}>
        <View pointerEvents="none" style={st.bars}>
          {bars.map((h, i) => {
            const bx = 1 + (i * (w - 2)) / Math.max(1, N - 1);
            const on = ready && bx >= a0 && bx <= a1;
            return <View key={i} style={[st.bar, { height: `${h}%`, backgroundColor: on ? t.pop : faint }]} />;
          })}
        </View>
        {ready ? (
          <View pointerEvents="none" style={[st.win, { left: a0 - 4, width: a1 - a0 + 8, borderColor: t.pop }]}>
            {cp.playing && drag == null ? (
              <Animated.View style={[st.head, { backgroundColor: t.ink, transform: [{ translateX: cp.ph.interpolate({ inputRange: [0, 1], outputRange: [4, a1 - a0 + 4] }) }] }]} />
            ) : null}
          </View>
        ) : null}
      </View>
      <Text style={[st.when, { color: t.soft }]}>{clip == null && drag == null ? 'Slide to pick the 15 seconds that play in Listen' : `${fmt(at)} – ${fmt(at + L)} plays in Listen`}</Text>
    </View>
  );
}

function fmt(x: number) {
  const v = Math.max(0, Math.round(x));
  return Math.floor(v / 60) + ':' + (v % 60 < 10 ? '0' : '') + (v % 60);
}

const st = StyleSheet.create({
  above: { alignItems: 'center' },
  rate: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  side: { flex: 1 },
  sideR: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 10 },
  rval: { fontFamily: F.bold, fontSize: 21, fontVariant: ['tabular-nums'] },
  step: { width: 32, borderWidth: 1, borderRadius: 10, overflow: 'hidden' },
  stepB: { height: 22, alignItems: 'center', justifyContent: 'center' },
  stepLine: { height: StyleSheet.hairlineWidth },
  title: { fontFamily: F.semibold, fontSize: 22, lineHeight: 27, textAlign: 'center', marginTop: 10, paddingHorizontal: 4 },
  artist: { fontFamily: F.regular, fontSize: 15, lineHeight: 20, textAlign: 'center', marginTop: 2, marginBottom: 16, paddingHorizontal: 4 },
  cover: { borderRadius: 10, overflow: 'hidden' },
  playAt: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  playDot: {
    width: 52,
    height: 52,
    borderRadius: 26,
    paddingLeft: 3,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.38)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.4)',
  },
  none: { fontFamily: F.regular, fontSize: 12.5, textAlign: 'center', marginTop: 14 },
  bars: { position: 'absolute', left: 0, right: 0, top: 4, bottom: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bar: { width: 2, borderRadius: 1 },
  win: { position: 'absolute', top: 0, bottom: 0, borderWidth: 1.5, borderRadius: 9, backgroundColor: 'rgba(255,99,173,0.1)' },
  head: { position: 'absolute', left: 0, top: 6, bottom: 6, width: 1.5, borderRadius: 1 },
  when: { fontFamily: F.regular, fontSize: 12.5, marginTop: 6, textAlign: 'center', fontVariant: ['tabular-nums'] },
  tx: { minHeight: 51, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth * 2, paddingHorizontal: 14, paddingTop: 11, paddingBottom: 11, marginTop: 14, justifyContent: 'center' },
  txT: { fontFamily: F.regular, fontSize: 22, lineHeight: 27, textAlign: 'center' },
  // the writer, docked on the keyboard
  wWrap: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 10, paddingBottom: 8 },
  wCard: { borderRadius: 24, borderWidth: StyleSheet.hairlineWidth * 2, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12 },
  wHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wArt: { width: 34, height: 34, borderRadius: 7 },
  wTitle: { fontFamily: F.semibold, fontSize: 14 },
  wArtist: { fontFamily: F.regular, fontSize: 12, marginTop: 1 },
  wDone: { height: 28, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, justifyContent: 'center' },
  wDoneT: { fontFamily: F.semibold, fontSize: 12.5 },
  wIn: { minHeight: 62, paddingTop: 18, paddingBottom: 14, paddingHorizontal: 4, fontFamily: F.regular, fontSize: 22, lineHeight: 27, textAlign: 'center' },
  wLine: { height: StyleSheet.hairlineWidth },
  under: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'flex-start', gap: 12, marginTop: 8, minHeight: 25 },
  wc: { fontFamily: F.regular, fontSize: 12.5, lineHeight: 17 },
  note: { fontFamily: F.medium, fontSize: 12, marginTop: 6 },
  label: { fontFamily: F.semibold, fontSize: 14 },
  trk: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  err: { flex: 1, fontFamily: F.medium, fontSize: 13, lineHeight: 17 },
  acts: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  anon: { height: 32, paddingHorizontal: 12, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth * 2, flexDirection: 'row', alignItems: 'center', gap: 6 },
  anonT: { fontFamily: F.semibold, fontSize: 12.5 },
  del: { fontFamily: F.semibold, fontSize: 13, textAlign: 'center', marginTop: 14, textDecorationLine: 'underline' },
});
