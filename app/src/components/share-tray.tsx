import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as Sharing from 'expo-sharing';
import { SymbolView } from 'expo-symbols';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Modal, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { Avatar, Btn, StarBar } from '@/components/bits';
import { Logo } from '@/components/logo';
import { PopIn, Press } from '@/components/press';
import * as api from '@/lib/api';
import { knock } from '@/lib/motion';
import { S, acct, me, type Review } from '@/lib/store';
import { SITE } from '@/lib/supabase';
import { F, useTheme } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { artAt, hueGrad, okArt, rnum } from '@/lib/util';

// the words a shared review travels with
export function sendText(r: Review) {
  const t = String(r.text || '').trim();
  return (t ? '“' + t + '” — ' + r.title : '“' + r.title + '”') + ' by ' + r.artist + ', rated ' + rnum(r.rating).toFixed(1) + '/5 on Mosaic';
}

// who you can send a review to: people you follow and people who follow you, both ways first
function friends() {
  const a = me();
  if (!a) return [];
  const fol = a.following.filter((n) => acct(n)),
    fb = S.accts.filter((x) => x.name !== S.user && x.following.includes(S.user!)).map((x) => x.name),
    all: string[] = [];
  fol.concat(fb).forEach((n) => {
    if (n !== S.user && !all.includes(n)) all.push(n);
  });
  return all.sort((x, y) => +(fol.includes(y) && fb.includes(y)) - +(fol.includes(x) && fb.includes(x)));
}

// The share tray, as on a review's share button: copy the link (your phone's share sheet), a picture for your Instagram story or
// TikTok, and the people you can send it to in Messages
export function ShareTray({ r, dark = true }: { r: Review; dark?: boolean }) {
  const ink = dark ? '#fff' : '#000';
  const line = dark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.15)';
  const [story, setStory] = useState<null | 'ig' | 'tt'>(null);
  const [, bump] = useState(0);
  const fr = useMemo(friends, []);
  return (
    <View style={s.tray}>
      <View style={s.row}>
        <Press onPress={() => Share.share({ message: sendText(r) + ' ' + SITE }).catch(() => {})} style={[s.round, { borderColor: line }]} accessibilityLabel="Copy link">
          <SymbolView name="link" size={16} weight="regular" tintColor={ink} />
        </Press>
        <Press onPress={() => setStory('ig')} give={0.94} style={[s.pill, { borderColor: line }]} accessibilityLabel="Share to your Instagram story">
          <Text style={[s.pillT, { color: ink }]}>Instagram</Text>
        </Press>
        <Press onPress={() => setStory('tt')} give={0.94} style={[s.pill, { borderColor: line }]} accessibilityLabel="Share to TikTok">
          <Text style={[s.pillT, { color: ink }]}>TikTok</Text>
        </Press>
      </View>
      {S.msgOK ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[s.row, { marginTop: 10 }]}>
          {!fr.length ? (
            <Text style={[s.none, { color: dark ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.6)' }]}>Follow people to send them reviews</Text>
          ) : (
            fr.slice(0, 8).map((n) => {
              const sent = !!S.sent[r.id + ':' + n];
              return (
                <Press
                  key={n}
                  onPress={() => {
                    if (sent) return;
                    knock();
                    S.sent[r.id + ':' + n] = true;
                    bump((x) => x + 1);
                    api.dmSend(n, '', r.id, true).then((ok) => {
                      if (!ok) {
                        delete S.sent[r.id + ':' + n];
                        bump((x) => x + 1);
                        toast("Couldn't send it. Try again.");
                      }
                    });
                  }}
                  style={s.friend}
                  accessibilityLabel={'Send to ' + n}>
                  <Avatar a={acct(n)} size={34} style={sent ? { opacity: 0.55 } : undefined} />
                  {sent ? (
                    <View style={s.ok}>
                      <SymbolView name="checkmark" size={10} weight="bold" tintColor="#2a0a1c" />
                    </View>
                  ) : null}
                  <Text numberOfLines={1} style={[s.fn, { color: ink }]}>
                    {n}
                  </Text>
                </Press>
              );
            })
          )}
        </ScrollView>
      ) : null}
      {story ? <StorySheet r={r} to={story} onClose={() => setStory(null)} /> : null}
    </View>
  );
}

/* ---------- story pictures: a 1080×1920 image of a review (artwork, stars, the words, who wrote it, the link) for Instagram
   stories and TikTok. Made from a picture of a card drawn here, then the phone's share sheet takes it from there ---------- */
function StorySheet({ r, to, onClose }: { r: Review; to: 'ig' | 'tt'; onClose: () => void }) {
  const { t } = useTheme();
  const shot = useRef<ComponentRef<typeof View>>(null);
  const [busy, setBusy] = useState(false);
  const ig = to === 'ig';
  const app = ig ? 'Instagram' : 'TikTok';
  async function go() {
    if (!shot.current || busy) return;
    setBusy(true);
    try {
      const uri = await captureRef(shot.current, { format: 'png', width: 1080, height: 1920, result: 'tmpfile' });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Share to ' + app });
      else await Share.share({ url: uri });
      onClose();
    } catch {
      toast("Sharing didn't open. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.back}>
        <PopIn style={[s.sheet, { backgroundColor: t.surface }]}>
          <Text style={[s.sh, { color: t.ink }]}>{ig ? 'Share to your Instagram story' : 'Share to TikTok'}</Text>
          <View style={s.prevWrap}>
            <View style={{ transform: [{ scale: 0.62 }] }}>
              <View ref={shot} collapsable={false}>
                <StoryCard r={r} />
              </View>
            </View>
          </View>
          <Text style={[s.hint, { color: t.soft }]}>
            {ig ? 'Pick Instagram, then Stories. You can add a Link sticker to point back to Mosaic.' : 'Pick TikTok, then post it as a photo.'}
          </Text>
          <View style={s.btns}>
            <Btn label="Close" kind="ghost" onPress={onClose} />
            <Btn label={'Share to ' + app} onPress={go} busy={busy} />
          </View>
        </PopIn>
      </View>
    </Modal>
  );
}

const SW = 360,
  SH = 640;
function StoryCard({ r }: { r: Review }) {
  const art = okArt(r.art) ? artAt(r.art, 600) : '';
  const g = hueGrad(r.title + r.artist);
  const a = acct(r.user);
  // a faint mosaic of tiles across the background, the same pattern every time for the same review
  const tiles = useMemo(() => {
    let h = 0;
    const k = r.id + '|' + r.title;
    for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) | 0;
    let x = h || 1;
    const rnd = () => {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      return ((x >>> 0) % 1000) / 1000;
    };
    const out: { l: number; t: number; c: string }[] = [];
    for (let ty = 0; ty < 22; ty++)
      for (let tx = 0; tx < 12; tx++) {
        const v = rnd();
        out.push({ l: tx * 30, t: ty * 30, c: v < 0.5 ? `rgba(255,255,255,${(v * 0.08).toFixed(3)})` : `rgba(0,0,0,${((v - 0.5) * 0.16).toFixed(3)})` });
      }
    return out;
  }, [r.id, r.title]);
  return (
    <View style={{ width: SW, height: SH, overflow: 'hidden', backgroundColor: '#141218' }}>
      {art ? (
        <Image source={{ uri: artAt(r.art, 100) }} style={[StyleSheet.absoluteFill, { transform: [{ scale: 1.25 }] }]} contentFit="cover" blurRadius={40} />
      ) : (
        <LinearGradient colors={g} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      )}
      <LinearGradient colors={['rgba(12,10,16,0.5)', 'rgba(12,10,16,0.4)', 'rgba(12,10,16,0.78)']} style={StyleSheet.absoluteFill} />
      {tiles.map((x, i) => (
        <View key={i} style={{ position: 'absolute', left: x.l, top: x.t, width: 29, height: 29, backgroundColor: x.c }} />
      ))}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 70, paddingBottom: 80, paddingHorizontal: 24 }}>
        <Logo height={18} />
        <View style={s.lift}>
          {art ? (
            <Image source={{ uri: art }} style={{ width: 200, height: 200, borderRadius: 9 }} />
          ) : (
            <LinearGradient colors={g} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 200, height: 200, borderRadius: 9, justifyContent: 'flex-end', padding: 14 }}>
              <Text style={{ fontFamily: F.semibold, fontSize: 18, color: '#fff' }} numberOfLines={3}>
                {r.title}
              </Text>
            </LinearGradient>
          )}
        </View>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: F.bold, fontSize: 20, color: '#fff', marginTop: 20, textAlign: 'center' }}>
          {r.title}
        </Text>
        <Text numberOfLines={1} style={{ fontFamily: F.medium, fontSize: 12.5, color: 'rgba(255,255,255,0.72)', marginTop: 4 }}>
          {r.artist}
          {r.type === 'Album' ? ' · Album' : ''}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 16 }}>
          <StarBar value={r.rating} width={120} color="#fff" empty="rgba(255,255,255,0.26)" />
          <Text style={{ fontFamily: F.bold, fontSize: 17, color: '#fff' }}>{rnum(r.rating).toFixed(1)}</Text>
        </View>
        {r.text ? (
          <Text
            numberOfLines={3}
            adjustsFontSizeToFit
            minimumFontScale={0.45}
            style={{ fontFamily: F.bold, fontSize: 28, lineHeight: 32, color: '#fff', textAlign: 'center', marginTop: 18 }}>
            “{r.text.trim()}”
          </Text>
        ) : null}
        {!r.anon ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 18 }}>
            <Avatar a={a} size={21} style={{ borderWidth: 0.7, borderColor: 'rgba(255,255,255,0.35)' }} />
            <Text style={{ fontFamily: F.semibold, fontSize: 13, color: '#fff' }}>@{r.user}</Text>
          </View>
        ) : null}
        <Text style={{ fontFamily: F.medium, fontSize: 10, color: 'rgba(255,255,255,0.62)', marginTop: 6 }}>{SITE.replace(/^https?:\/\//, '')}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  tray: { marginTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  round: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pill: { height: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1, justifyContent: 'center' },
  pillT: { fontFamily: F.semibold, fontSize: 12.5 },
  none: { fontFamily: F.regular, fontSize: 12.5 },
  friend: { width: 52, alignItems: 'center' },
  fn: { fontFamily: F.medium, fontSize: 10, marginTop: 3, maxWidth: 52 },
  ok: { position: 'absolute', top: 0, right: 6, width: 15, height: 15, borderRadius: 8, backgroundColor: '#ff63ad', alignItems: 'center', justifyContent: 'center' },
  back: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 18 },
  sheet: { borderRadius: 22, padding: 18, alignItems: 'center' },
  sh: { fontFamily: F.bold, fontSize: 17, alignSelf: 'flex-start' },
  prevWrap: { width: SW * 0.62, height: SH * 0.62, alignItems: 'center', justifyContent: 'center', marginTop: 12, borderRadius: 12, overflow: 'hidden' },
  hint: { fontFamily: F.regular, fontSize: 12.5, lineHeight: 17, marginTop: 12, textAlign: 'center' },
  btns: { flexDirection: 'row', gap: 10, marginTop: 14 },
  lift: { marginTop: 26, borderRadius: 9, shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 26, shadowOffset: { width: 0, height: 10 } },
});

export function Spinner() {
  return <ActivityIndicator />;
}
