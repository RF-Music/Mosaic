import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, PanResponder, Pressable, StyleSheet, Switch, Text, TextInput, View, type LayoutChangeEvent } from 'react-native';

import { Btn, H } from '@/components/bits';
import { Page } from '@/components/page';
import * as api from '@/lib/api';
import { useInfo } from '@/lib/info';
import { prevFor, pvStop } from '@/lib/preview';
import { S, emit, inLater, loadLater, myReview, revOf, revSong, useStore, type SongRef } from '@/lib/store';
import { F, POP, useTheme } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { P, goPage, lockPager, songFromParams } from '@/lib/ui';
import { artAt, chained, clipWords, hueGrad, okArt, rnum, starPct, STAR_PATH, wordsOf } from '@/lib/util';
import Svg, { ClipPath, Defs, Path, Rect } from 'react-native-svg';

// The Log page, as on the website: once a song or album is picked, the page behind it is a blur of its artwork. The rating (press on
// the stars and slide along them: it follows in tenths of a star; a plain tap gives a half or whole star), five words or fewer (or
// rename?: what you think it should have been called, in glowing green), the part of a song that plays in Listen, an album's tracks
// to rate, posting anonymously, and deleting a review you're editing.
export default function LogScreen() {
  const { t } = useTheme();
  useStore();
  const p = useLocalSearchParams<Record<string, string>>();
  const r = p.id ? revOf(p.id) || null : null;
  const s: SongRef | null = useMemo(() => (r ? revSong(r) : songFromParams(p)), [r, p]);
  const alb = s?.type === 'Album';
  const [rating, setRating] = useState(r ? r.rating : 0);
  const [text, setText] = useState(r ? r.text : '');
  const [rename, setRename] = useState(!!r?.rename);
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
  const [tip, setTip] = useState(false);
  const info = useInfo(alb ? s : null);
  const n = wordsOf(text);

  if (!s) return null;
  const art = okArt(s.art) ? s.art! : '';

  async function save() {
    if (!s || busy) return;
    setErr('');
    const dx = myReview(s, r?.id);
    if (dx) {
      setDupe(true);
      return;
    }
    if (!(rating > 0)) return setErr(alb ? 'Choose a star rating for the whole album.' : 'Choose a star rating.');
    const txt = text.trim();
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
    const wasL = S.laterOK && inLater(s);
    const res = await api
      .saveReview({ title: s.title, artist: s.artist, type: s.type, art: s.art, tid: s.tid, rating, text: txt, rename: rename && !!txt, anon, tracks: tracks && tracks.length ? tracks : null, clip: s.type === 'Song' ? clip : null }, r)
      .catch(() => ({ error: "Couldn't save. Check your connection and try again." }));
    setBusy(false);
    if (res.error) return setErr(res.error);
    if (wasL) api.toggleLater(s);
    else if (S.laterOK && !r) loadLater().then(emit);
    if (!r) toast(wasL ? 'Logged, and taken off your listen later.' : 'Logged.');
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
      {art ? (
        <>
          <Image source={{ uri: artAt(art, 100) }} style={[StyleSheet.absoluteFill, { transform: [{ scale: 1.3 }] }]} blurRadius={50} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, opacity: t.dark ? 0.62 : 0.55 }]} />
        </>
      ) : null}
      <Page style={{ backgroundColor: 'transparent' }}>
        <H>{r ? 'Edit review' : 'Log'}</H>
        <View style={st.sel}>
          <View style={st.cover}>
            <LinearGradient colors={hueGrad(s.title + s.artist)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            {art ? <Image source={{ uri: artAt(art, 600) }} style={StyleSheet.absoluteFill} /> : null}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[st.title, { color: t.ink }]} numberOfLines={3}>
              {s.title}
            </Text>
            <Text style={[st.artist, { color: t.soft }]} numberOfLines={2}>
              {s.artist}
              {alb ? ' · Album' : ''}
            </Text>
          </View>
        </View>

        <Text style={[st.label, { color: t.ink }]}>Rating</Text>
        <View style={st.rateRow}>
          <Stars value={rating} onChange={setRating} />
          <View style={st.step}>
            <Pressable onPress={() => setRating((x) => rnum(x + 0.1))} hitSlop={6} accessibilityLabel="Raise rating by 0.1">
              <SymbolView name="chevron.up" size={11} weight="semibold" tintColor={t.ink} />
            </Pressable>
            <Pressable onPress={() => setRating((x) => rnum(x - 0.1))} hitSlop={6} accessibilityLabel="Lower rating by 0.1">
              <SymbolView name="chevron.down" size={11} weight="semibold" tintColor={t.ink} />
            </Pressable>
          </View>
          <Text style={[st.rval, { color: t.ink }]}>{rating.toFixed(1)}</Text>
        </View>

        <View style={st.txh}>
          <Text style={[st.label, { color: t.ink, marginTop: 0 }]}>{rename ? 'Your rename' : 'Your thoughts'}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Pressable onPress={() => setRename((x) => !x)} style={[st.rnb, rename && st.rnbOn]} accessibilityRole="button" accessibilityState={{ selected: rename }}>
              <Text style={[st.rnbT, { color: rename ? '#7ee8a8' : t.ink }]}>{rename ? 'rename' : 'rename?'}</Text>
            </Pressable>
            <Pressable onPress={() => setTip((x) => !x)} hitSlop={8} style={st.q} accessibilityLabel="What does the green glow mean?">
              <Text style={st.qt}>?</Text>
            </Pressable>
          </View>
        </View>
        {tip ? <Text style={[st.tip]}>Green glow indicates a rename idea. Tap rename to start one.</Text> : null}
        <TextInput
          value={text}
          onChangeText={(v) => setText(clipWords(v, 5))}
          placeholder={rename ? `What should this ${alb ? 'album' : 'song'} have been called?` : 'Five words or fewer'}
          placeholderTextColor={t.faint}
          maxLength={120}
          multiline
          keyboardAppearance={t.dark ? 'dark' : 'light'}
          style={[st.tx, { color: rename ? '#7ee8a8' : t.ink, borderColor: t.dark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.15)', backgroundColor: t.dark ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.5)' }]}
        />
        <Text style={[st.wc, { color: n > 5 ? t.bad : t.soft }]}>
          {n} / 5 words{n > 5 && chained(text) ? ' · joined-up words count separately' : ''}
        </Text>

        {s.type === 'Song' ? <ClipPicker s={s} clip={clip} setClip={setClip} /> : null}

        {alb && info?.tracks?.length ? (
          <View style={{ marginTop: 20 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[st.label, { color: t.ink, marginTop: 0 }]}>Rate the tracks</Text>
              <Text style={{ fontFamily: F.regular, fontSize: 12.5, color: t.soft }}>
                {Object.values(rt).filter((v) => v > 0).length} of {info.tracks.length} rated
              </Text>
            </View>
            <Text style={{ fontFamily: F.regular, fontSize: 12.5, lineHeight: 17, color: t.soft, marginTop: 4 }}>
              Optional. Rate as many songs as you like, in any order. Your rating above is for the album as a whole.
            </Text>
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
          </View>
        ) : null}

        {err || dupe ? (
          <Text style={[st.err, { color: t.bad }]}>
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
              err
            )}
          </Text>
        ) : null}

        <View style={st.anonRow}>
          <Switch value={anon} onValueChange={setAnon} trackColor={{ true: POP }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: F.semibold, fontSize: 14, color: t.ink }}>Post anonymously</Text>
            <Text style={{ fontFamily: F.regular, fontSize: 12, color: t.soft }}>Your name stays off it: no one else can see it’s yours</Text>
          </View>
        </View>
        <View style={st.btns}>
          {r ? <Btn label="Delete review" kind="ghost" small onPress={del} style={{ marginRight: 'auto' }} /> : null}
          <Btn label="Cancel" kind="ghost" onPress={() => (router.canGoBack() ? router.back() : goPage(0))} />
          <Btn label={r ? 'Save changes' : 'Log'} onPress={save} busy={busy} />
        </View>
      </Page>
    </View>
  );
}

// press on a row of stars and slide along it: the rating follows in tenths of a star (a plain tap gives a half or whole star)
function Stars({ value, onChange, size = 34 }: { value: number; onChange: (v: number) => void; size?: number }) {
  const { t } = useTheme();
  const W = (size * 100) / 20; // five stars, each a fifth of the row
  const Hh = (W * 15.56) / 100;
  const box = useRef({ x: 0, w: W });
  const moved = useRef(false);
  const startX = useRef(0);
  const from = (x: number) => {
    // which star and how far into it, by area, in tenths
    const u = Math.max(0, Math.min(100, (x / box.current.w) * 100));
    const k = Math.floor(u / 20);
    const inStar = (u - 20 * k - 3.44) / 13.12;
    const f = Math.max(0, Math.min(1, inStar));
    return Math.max(0.1, Math.min(5, Math.round((k + f) * 10) / 10));
  };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          lockPager(true);
          moved.current = false;
          startX.current = e.nativeEvent.locationX;
        },
        onPanResponderMove: (e, g) => {
          if (Math.abs(g.dx) > 4) moved.current = true;
          if (moved.current) onChange(from(startX.current + g.dx));
        },
        onPanResponderRelease: () => {
          lockPager(false);
          if (!moved.current) {
            // a tap: the left half of a star gives a half star, the right half the whole star
            const u = (startX.current / box.current.w) * 5;
            const i = Math.min(5, Math.floor(u) + 1);
            onChange(u - (i - 1) < 0.5 ? i - 0.5 : i);
          }
        },
        onPanResponderTerminate: () => lockPager(false),
      }),
    [onChange],
  );
  const id = useRef('st' + Math.random().toString(36).slice(2)).current;
  return (
    <View onLayout={(e: LayoutChangeEvent) => (box.current = { x: e.nativeEvent.layout.x, w: e.nativeEvent.layout.width })} {...pan.panHandlers} style={{ width: W, height: Hh + 8, justifyContent: 'center' }} accessibilityRole="adjustable" accessibilityLabel={`Rating ${value.toFixed(1)} out of 5`}>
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
  );
}

/* ---------- "The part that plays": Apple's preview is 30 seconds, so you slide a 15-second window along it; that part loops while
   you choose, and Listen plays it. The bars are a pattern made from the song, not its real sound ---------- */
const CLIPW = 15;
function ClipPicker({ s, clip, setClip }: { s: SongRef; clip: number | null; setClip: (v: number | null) => void }) {
  const { t } = useTheme();
  const [url, setUrl] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [dur, setDur] = useState(30);
  const [st0, setSt] = useState(clip ?? 0);
  const [w, setW] = useState(0);
  const pl = useRef<AudioPlayer | null>(null);
  const stRef = useRef(st0);
  stRef.current = st0;
  const drag = useRef<{ off: number; x0: number } | null>(null);
  useEffect(() => {
    let live = true;
    prevFor(s).then((p) => live && setUrl(p.url || ''));
    return () => {
      live = false;
      try {
        pl.current?.remove();
      } catch {}
      pl.current = null;
    };
  }, [s]);
  // the chosen part loops round while it plays
  useEffect(() => {
    if (!playing) return;
    const iv = setInterval(() => {
      const a = pl.current;
      if (!a) return;
      if (a.duration > 1 && Math.abs(a.duration - dur) > 0.5) setDur(a.duration);
      if (a.currentTime >= stRef.current + CLIPW - 0.05 || a.currentTime < stRef.current - 0.4) a.seekTo(stRef.current).catch(() => {});
    }, 120);
    return () => clearInterval(iv);
  }, [playing, dur]);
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
    return Array.from({ length: 56 }, (_, i) => Math.round(28 + 72 * Math.abs(Math.sin(i * 0.42 + rnd() * 2.4)) * (0.5 + 0.5 * rnd())));
  }, [s]);
  if (url === null) return null;
  if (!url) return null;
  const L = Math.min(CLIPW, dur);
  const fit = (v: number) => Math.min(Math.max(0, v), Math.max(0, dur - L));
  const go = async (keep: boolean, at?: number) => {
    pvStop();
    const v = fit(at ?? st0);
    if (keep) setClip(Math.round(v * 10) / 10);
    try {
      await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'doNotMix' });
    } catch {}
    if (!pl.current) {
      pl.current = createAudioPlayer({ uri: url }, { updateInterval: 200 });
    }
    const a = pl.current;
    const start = () => {
      a.seekTo(v).then(
        () => a.play(),
        () => a.play(),
      );
      setPlaying(true);
    };
    if (a.isLoaded) start();
    else {
      let n = 0;
      const iv = setInterval(() => {
        if (a.isLoaded || ++n > 40) {
          clearInterval(iv);
          start();
        }
      }, 100);
    }
  };
  const stop = () => {
    try {
      pl.current?.pause();
    } catch {}
    setPlaying(false);
  };
  const fmt = (x: number) => {
    const v = Math.max(0, Math.round(x));
    return Math.floor(v / 60) + ':' + (v % 60 < 10 ? '0' : '') + (v % 60);
  };
  const pan = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      lockPager(true);
      const x = (e.nativeEvent.locationX / Math.max(1, w)) * dur;
      const off = x >= st0 && x <= st0 + L ? x - st0 : L / 2;
      drag.current = { off, x0: e.nativeEvent.locationX };
      setSt(fit(x - off));
    },
    onPanResponderMove: (_, g) => {
      if (!drag.current) return;
      const x = ((drag.current.x0 + g.dx) / Math.max(1, w)) * dur;
      setSt(fit(x - drag.current.off));
    },
    onPanResponderRelease: (_, g) => {
      lockPager(false);
      if (!drag.current) return;
      const x = ((drag.current.x0 + g.dx) / Math.max(1, w)) * dur;
      const v = fit(x - drag.current.off);
      drag.current = null;
      setSt(v);
      go(true, v);
    },
    onPanResponderTerminate: () => {
      lockPager(false);
      drag.current = null;
    },
  });
  return (
    <View style={{ marginTop: 20 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[st.label, { color: t.ink, marginTop: 0 }]}>The part that plays</Text>
        <Text style={{ fontFamily: F.regular, fontSize: 12.5, color: t.soft }}>
          {fmt(st0)} – {fmt(st0 + L)}
        </Text>
      </View>
      <View style={st.clipRow}>
        <Pressable onPress={() => (playing ? stop() : go(false))} style={[st.play, { backgroundColor: t.accent }]} accessibilityLabel={playing ? 'Pause' : 'Play'}>
          <SymbolView name={playing ? 'pause.fill' : 'play.fill'} size={14} tintColor={t.accentInk} />
        </Pressable>
        <View style={{ flex: 1, height: 44 }} onLayout={(e) => setW(e.nativeEvent.layout.width)} {...pan.panHandlers} accessibilityRole="adjustable" accessibilityLabel={`From ${fmt(st0)}`}>
          <View style={st.bars}>
            {bars.map((h, i) => {
              const c = ((i + 0.5) / bars.length) * dur;
              const on = c >= st0 && c <= st0 + L;
              return <View key={i} style={{ flex: 1, height: `${h}%`, marginHorizontal: 0.5, borderRadius: 1, backgroundColor: on ? t.pop : t.dark ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.2)' }} />;
            })}
          </View>
          {w ? <View pointerEvents="none" style={[st.win, { left: (st0 / dur) * w, width: (L / dur) * w, borderColor: t.pop }]} /> : null}
        </View>
      </View>
      <Text style={{ fontFamily: F.regular, fontSize: 12, color: t.soft, marginTop: 6 }}>Drag to pick the 15 seconds that play in Listen</Text>
    </View>
  );
}

const st = StyleSheet.create({
  sel: { flexDirection: 'row', gap: 14, alignItems: 'center', marginTop: 16 },
  cover: { width: 110, height: 110, borderRadius: 8, overflow: 'hidden' },
  title: { fontFamily: F.bold, fontSize: 19, lineHeight: 24 },
  artist: { fontFamily: F.medium, fontSize: 14, marginTop: 4 },
  label: { fontFamily: F.semibold, fontSize: 14, marginTop: 22 },
  rateRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
  step: { gap: 6 },
  rval: { fontFamily: F.bold, fontSize: 20 },
  txh: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 22 },
  rnb: { borderWidth: 1, borderColor: 'rgba(98,255,158,0.45)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  rnbOn: { backgroundColor: 'rgba(98,255,158,0.12)', borderColor: 'rgba(98,255,158,0.8)' },
  rnbT: { fontFamily: F.semibold, fontSize: 12 },
  q: { width: 18, height: 18, borderRadius: 9, borderWidth: 0.75, borderColor: 'rgba(98,255,158,0.55)', alignItems: 'center', justifyContent: 'center' },
  qt: { fontFamily: F.medium, fontSize: 10.5, color: '#7dffb0' },
  tip: { fontFamily: F.medium, fontSize: 12, color: '#16894a', marginTop: 6 },
  tx: { minHeight: 70, borderRadius: 14, borderWidth: 1, padding: 12, marginTop: 8, fontFamily: F.regular, fontSize: 16, textAlignVertical: 'top' },
  wc: { fontFamily: F.regular, fontSize: 12.5, marginTop: 6 },
  clipRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
  play: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  bars: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  win: { position: 'absolute', top: 0, bottom: 0, borderWidth: 1.5, borderRadius: 6 },
  trk: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  err: { fontFamily: F.medium, fontSize: 13.5, lineHeight: 19, marginTop: 16 },
  anonRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 22 },
  btns: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end', marginTop: 20, alignItems: 'center' },
});
