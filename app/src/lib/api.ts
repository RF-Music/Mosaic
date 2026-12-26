import type { RealtimeChannel } from '@supabase/supabase-js';
import { AppState } from 'react-native';

import { kvGet, kvSet } from './kv';
import { ease } from './motion';
import { validPlats } from './plat';
import {
  DMC,
  S,
  acct,
  dmGone,
  dmMerge,
  dmMk,
  dmRow,
  emit,
  isFol,
  laterItem,
  lkey,
  loadLater,
  loadMosaic,
  loadRemote,
  loadSotd,
  loadWotd,
  me,
  mosItem,
  mosKey,
  mosOf,
  MOSN,
  resetStore,
  revRow,
  sdItem,
  sdSame,
  type Msg,
  type Review,
  type SongRef,
  type Tile,
} from './store';
import { supabase } from './supabase';
import { toast } from './toast';
import { monthKey, monthName, okPic, ukDay } from './util';

// Everything that changes something, the same calls the website makes. Likes, follows, tiles and Feel later show straight away
// and are saved behind (in click order); if a save fails it's put back, with a note.

const WQ: Record<string, Promise<unknown>> = {};
function inOrder<T>(k: string, fn: () => PromiseLike<T>): Promise<T> {
  const q = (WQ[k] || Promise.resolve()).then(fn, fn) as Promise<T>;
  WQ[k] = q.then(null, () => {});
  return q;
}

/* ---------- signing in and out ---------- */
export async function start() {
  const x = await supabase.auth.getSession();
  const ss = x.data && x.data.session;
  if (!ss) return false;
  S.uid = ss.user.id;
  S.email = ss.user.email || '';
  await loadRemote();
  if (!S.user) {
    await supabase.auth.signOut();
    return false;
  }
  liveStart();
  return true;
}

export async function signUp(dn: string, em: string, pw: string, pl: string[]) {
  if (/^anonymous$/i.test(String(dn).trim())) return { error: 'That username is taken. Try another.', field: 'dn' };
  const t = await supabase.rpc('username_available', { n: dn });
  if (t.data === false) return { error: 'That username is taken. Try another.', field: 'dn' };
  const r = await supabase.auth.signUp({ email: em, password: pw, options: { data: { username: dn, platforms: validPlats(pl) } } });
  if (r.error) {
    const m = r.error.message || '';
    if (/already registered/i.test(m)) return { error: 'That email already has an account. Sign in instead.' };
    if (/database error/i.test(m)) return { error: 'That username is taken. Try another.', field: 'dn' };
    return { error: m };
  }
  if (!r.data.session) return { error: 'Check your email to confirm your account, then sign in.' };
  S.uid = r.data.user!.id;
  S.email = em;
  await loadRemote();
  if (S.user) {
    introFresh();
    liveStart();
  }
  return S.user ? {} : { error: 'Your account was created, but loading it failed. Try again.' };
}

export async function signIn(idf: string, pw: string) {
  let email = idf;
  if (idf.indexOf('@') < 0) {
    const x = await supabase.rpc('email_for_username', { u: idf });
    if (!x.data) return { error: 'Username, email or password is incorrect.' };
    email = x.data as string;
  }
  const r = await supabase.auth.signInWithPassword({ email, password: pw });
  if (r.error)
    return {
      error: /not confirmed/i.test(r.error.message || '')
        ? 'Confirm your email first, then sign in.'
        : 'Username, email or password is incorrect.',
    };
  S.uid = r.data.user.id;
  S.email = r.data.user.email || '';
  await loadRemote();
  if (S.user) {
    introFresh();
    liveStart();
  }
  return S.user ? {} : { error: "Couldn't load your account. Try again." };
}

// signing in starts afresh: the next visit to Song of the Day and Word of the Day plays their intros
function introFresh() {
  kvSet('ln_sdintro', 0);
  kvSet('ln_wdintro', 0);
}

let onSignedOut: (() => Promise<void> | void) | null = null;
export function setSignOutHook(f: typeof onSignedOut) {
  onSignedOut = f;
}

export async function signOut() {
  try {
    await pushForgetHook?.();
  } catch {}
  await supabase.auth.signOut();
  liveStop();
  resetStore();
}
// set by the notifications code: forget this phone for push before signing out
export let pushForgetHook: null | (() => Promise<void>) = null;
export function setPushForget(f: () => Promise<void>) {
  pushForgetHook = f;
}

export async function deleteAccount() {
  const r = await supabase.rpc('delete_my_account');
  if (r.error) return { error: 'Couldn’t delete your account just now. Try again in a bit.' };
  try {
    await signOut();
  } catch {}
  return {};
}

/* ---------- refreshing ---------- */
// a full refresh; if you changed something while it was loading, load once more so your change is included
export async function refresh() {
  const m = S.mut;
  await loadRemote();
  if (S.mut !== m) await loadRemote();
}
// coming back to the app after a minute or more refreshes everything quietly
let BGR = false;
export function bgRefresh(force = false) {
  if (!S.user || BGR || (!force && Date.now() - (S.loadedAt || 0) < 60000)) return;
  BGR = true;
  refresh()
    .catch(() => {})
    .finally(() => {
      BGR = false;
    });
}
AppState.addEventListener('change', (s) => {
  if (s === 'active') {
    bgRefresh();
    dmSoon();
  }
});

/* ---------- your profile ---------- */
export async function setPic(url: string | null) {
  const r = await supabase
    .from('profiles')
    .update({ pic: url || null })
    .eq('id', S.uid!);
  if (r.error) {
    toast("Couldn't update your picture. Try again.");
    return;
  }
  S.mut++;
  const a = me();
  if (a) {
    if (url && okPic(url)) a.pic = url;
    else delete a.pic;
  }
  emit();
}

export async function setName(n: string) {
  if (!S.uid) return { error: 'x' };
  if (/^anonymous$/i.test(String(n).trim())) return { error: 'That username is taken. Try another.' };
  const old = S.user;
  const r = await supabase.from('profiles').update({ username: n }).eq('id', S.uid);
  if (r.error) return { error: r.error.code === '23505' ? 'That username is taken. Try another.' : "Couldn't save: " + r.error.message };
  ['ln_recent', 'ln_mrecent'].forEach((k) => {
    const o = kvGet<Record<string, string[]>>(k, {});
    if (o && o['u:' + old]) {
      o['u:' + n] = o['u:' + old];
      delete o['u:' + old];
      kvSet(k, o);
    }
  });
  await loadRemote();
  return {};
}

export async function setPlats(list: string[]) {
  if (!S.uid) return { error: 'x' };
  const v = validPlats(list),
    r = await supabase.from('profiles').update({ platforms: v }).eq('id', S.uid);
  if (r.error) return { error: r.error.message };
  S.plats = v;
  const a = me();
  if (a) a.plats = v;
  emit();
  return {};
}

/* ---------- logging ---------- */
export type ReviewDraft = {
  title: string;
  artist: string;
  art?: string;
  tid?: string | number | null;
  rating: number;
  text: string;
  rename: boolean;
  anon: boolean;
  clip?: number | null;
};

export async function saveReview(o: ReviewDraft, r?: Review | null): Promise<{ error?: string; review?: Review }> {
  const row = {
    title: o.title,
    artist: o.artist,
    type: 'Song',
    art: o.art || null,
    tid: o.tid || null,
    rating: o.rating,
    body: o.text,
    rename: !!o.rename,
    anon: !!o.anon,
    clip: o.clip != null ? o.clip : null,
  };
  const save = (rw: typeof row) =>
    (r ? supabase.from('reviews').update(rw).eq('id', r.id) : supabase.from('reviews').insert(rw)).select('*').single();
  let res = await save(row),
    whole = 0;
  if (res.error && /integer/i.test(res.error.message || '')) {
    whole = Math.max(1, Math.round(o.rating));
    res = await save({ ...row, rating: whole });
  }
  if (res.error)
    return {
      error:
        res.error.code === '23505' || /already reviewed/i.test(res.error.message || '')
          ? "You've already reviewed this song. Edit your existing review instead."
          : "Couldn't save: " + res.error.message,
    };
  S.mut++;
  const td = ukDay(),
    wasIn = !!r && S.sotdOK && (S.sotd.entries[td] || []).some((e) => String(e.rid) === String(r.id));
  let nv: Review | undefined;
  if (res.data) {
    nv = revRow(res.data, S.user!);
    if (r) Object.assign(r, nv);
    else S.reviews.unshift(nv);
    if (S.sotdOK && (wasIn || sdSame(nv, S.sotd.days[td]))) S.sotdOK = await loadSotd();
  } else await loadRemote();
  emit();
  if (whole) toast('Saved as ' + whole + '/5. The database only accepts whole ratings until its update is run.');
  return { review: r || nv };
}

export async function delReview(id: number) {
  const r = await supabase.from('reviews').delete().eq('id', id);
  if (r.error) throw r.error;
  S.mut++;
  S.reviews = S.reviews.filter((x) => String(x.id) !== String(id));
  delete S.likes[id];
  delete S.likeAt[id];
  delete S.reposts[id];
  delete S.comments[id];
  const en = S.sotd && S.sotd.entries;
  if (en)
    Object.keys(en).forEach((d) => {
      en[d] = en[d].filter((x) => String(x.rid) !== String(id));
    });
  emit();
}

/* ---------- likes ---------- */
function mutSoc(kind: 'likes' | 'reposts', rid: number | string) {
  S.mut++;
  const a = (S[kind][rid] = S[kind][rid] || []),
    i = a.indexOf(S.user!),
    at = kind === 'likes' ? (S.likeAt[rid] = S.likeAt[rid] || {}) : null;
  if (i > -1) {
    a.splice(i, 1);
    if (at) delete at[S.user!];
    return false;
  }
  a.push(S.user!);
  if (at) at[S.user!] = ukDay();
  return true;
}
export function toggleLike(rid: number | string, only?: 'on') {
  if (!S.user || !S.social) return;
  const on = (S.likes[rid] || []).includes(S.user);
  if (only === 'on' && on) return;
  const add = mutSoc('likes', rid);
  emit();
  inOrder('review_likes:' + rid, () =>
    add
      ? supabase.from('review_likes').insert({ review_id: rid })
      : supabase.from('review_likes').delete().eq('review_id', rid).eq('user_id', S.uid!),
  )
    .then((r: any) => {
      if (r && r.error && r.error.code !== '23505') throw r.error;
    })
    .catch(() => {
      if ((S.likes[rid] || []).includes(S.user!) === add) mutSoc('likes', rid);
      emit();
      toast("Couldn't save that. Try again.");
    });
}

/* ---------- comments ---------- */
// under: the comment it's a reply to
export async function addComment(rid: number | string, text: string, under?: number | null) {
  const r = await supabase
    .from('review_comments')
    .insert({ review_id: rid, body: text, ...(under ? { parent_id: under } : {}) })
    .select('*')
    .single();
  if (r.error || !r.data) {
    toast("Couldn't post your comment. Try again.");
    return { error: (r.error && r.error.message) || 'x' };
  }
  S.mut++;
  (S.comments[rid] = S.comments[rid] || []).push({
    id: (r.data as any).id,
    user: S.user!,
    text,
    date: ukDay((r.data as any).created_at),
    pid: (r.data as any).parent_id ?? null,
  });
  ease();
  emit();
  return { id: (r.data as any).id as number };
}
export async function delComment(cid: number, rid: number | string) {
  const r = await supabase.from('review_comments').delete().eq('id', cid);
  if (r.error) {
    toast("Couldn't delete that comment. Try again.");
    return;
  }
  S.mut++;
  const l = S.comments[rid];
  // (its replies go with it)
  if (l) S.comments[rid] = l.filter((c) => String(c.id) !== String(cid) && String(c.pid) !== String(cid));
  ease();
  emit();
}

/* ---------- following ---------- */
export function toggleFol(n: string) {
  const t = acct(n),
    a = me();
  if (!t || !a || !S.uid) return;
  const was = isFol(n);
  S.mut++;
  a.following = was ? a.following.filter((x) => x !== n) : a.following.concat([n]);
  emit();
  inOrder('fol:' + t.id, () =>
    was
      ? supabase.from('follows').delete().eq('follower', S.uid!).eq('following', t.id)
      : supabase.from('follows').insert({ following: t.id }),
  )
    .then((r: any) => {
      if (r && r.error && r.error.code !== '23505') throw r.error;
    })
    .catch(() => {
      const b = me();
      if (b && isFol(n) !== was) b.following = was ? b.following.concat([n]) : b.following.filter((x) => x !== n);
      emit();
      toast("Couldn't update who you follow. Try again.");
    });
}

/* ---------- Feel later (its table is still called listen_later) ---------- */
export function toggleLater(t: SongRef) {
  const add = !S.later.some((x) => lkey(x) === lkey(t)),
    prev = S.later.slice(),
    it = laterItem(t),
    k = lkey(it);
  S.later = add ? [it].concat(S.later) : S.later.filter((x) => lkey(x) !== k);
  emit();
  (async () => {
    let r: any;
    if (add) r = await supabase.from('listen_later').insert({ title: it.title, artist: it.artist, type: it.type, art: it.art || null, tid: it.tid });
    else {
      const cur = prev.find((x) => lkey(x) === k) || it;
      r = await supabase
        .from('listen_later')
        .delete()
        .eq('user_id', S.uid!)
        .eq('type', cur.type)
        .eq('title', cur.title)
        .eq('artist', cur.artist);
    }
    if (r.error && r.error.code !== '23505') throw r.error;
    await loadLater();
    emit();
  })().catch(() => {
    S.later = prev;
    emit();
    toast("Couldn't update your feel later list. Try again.");
  });
}

/* ---------- tiles: with rid, that review (taking the place of the song, or of another review of it, if either is already in);
   without, the song itself ---------- */
async function tileApi(it: Tile) {
  if (!S.uid) return { error: 'x' };
  const r = await supabase.from('month_tiles').insert({
    title: it.title,
    artist: it.artist,
    type: it.type,
    art: it.art || null,
    tid: it.tid,
    review_id: it.rid ? Number(it.rid) : null,
  });
  S.mosOK = await loadMosaic();
  if (r.error) return /mosaic full/.test(r.error.message || '') ? { error: 'full' } : r.error.code === '23505' ? {} : { error: "Couldn't tile it. Try again." };
  return {};
}
async function untileApi(it: { type?: string; title: string; artist: string }) {
  if (!S.uid) return { error: 'x' };
  const key = mosKey(it);
  const q = await supabase.from('month_tiles').select('id,title,artist,type').eq('user_id', S.uid).eq('month', monthKey());
  const ids = ((q.data as any[]) || []).filter((x) => mosKey(x) === key).map((x) => x.id);
  const r: any = ids.length ? await supabase.from('month_tiles').delete().in('id', ids) : {};
  S.mosOK = await loadMosaic();
  return r.error ? { error: "Couldn't take it out. Try again." } : {};
}
export function tileToggle(s: SongRef, rid?: number | string | null) {
  if (!S.user || !S.mosOK || !s) return;
  const mn = monthName(),
    k = 'u:' + S.user,
    mine = mosOf(S.user),
    key = mosKey(s),
    full = 'Your ' + mn + ' mosaic is full (16 tiles). Untile one to make room.';
  const r = rid != null ? String(rid) : null;
  const cur = mine.find((x) => mosKey(x) === key),
    off = !!cur && (!r || cur.rid === r),
    swap = !!cur && !off,
    it = mosItem(s as Tile, r);
  if (!cur && mine.length >= MOSN) {
    toast(full);
    return;
  }
  const tn = S.tileN,
    bump = (x: string | null | undefined, d: number) => {
      if (x) tn[x] = Math.max(0, (tn[x] || 0) + d);
    };
  if (off) bump(cur!.rid, -1);
  else {
    if (swap) bump(cur!.rid, -1);
    bump(r, 1);
  }
  S.mos[k] = off ? mine.filter((x) => mosKey(x) !== key) : swap ? mine.map((x) => (mosKey(x) === key ? it : x)) : mine.concat([it]);
  emit();
  const p = off ? untileApi(s) : swap ? untileApi(s).then((x: any) => (x && x.error ? x : tileApi(it))) : tileApi(it);
  p.then((x: any) => {
    if (x && x.error) toast(x.error === 'full' ? full : x.error);
    else toast(off ? 'Taken out of your ' + mn + ' mosaic' : r ? 'Review tiled into your ' + mn + ' mosaic' : 'Tiled into your ' + mn + ' mosaic');
    emit();
  }).catch(() => {
    toast("Couldn't save that. Try again.");
    emit();
  });
}

/* ---------- notifications ---------- */
export async function markRead() {
  const a = me();
  if (a && a.notes) a.notes.forEach((n) => (n.read = true));
  emit();
  await supabase.from('notifications').update({ read: true }).eq('read', false);
}

/* ---------- Song of the Day and Word of the Day (picking them is for the admin, Fred) ---------- */
export async function setDaily(day: string, it: any) {
  const v = sdItem(it);
  const r = await supabase
    .from('daily_songs')
    .upsert({ day, title: v.title, artist: v.artist, album: v.album || null, art: v.art || null, tid: v.tid }, { onConflict: 'day' });
  if (r.error)
    return {
      error: /row-level|permission/i.test(r.error.message || '') ? 'Only admins can pick the Song of the Day.' : "Couldn't save: " + r.error.message,
    };
  S.sotdOK = await loadSotd();
  emit();
  return {};
}
export async function clearDaily(day: string) {
  const r = await supabase.from('daily_songs').delete().eq('day', day);
  S.sotdOK = await loadSotd();
  emit();
  return r.error ? { error: "Couldn't remove it: " + r.error.message } : {};
}
export async function setWord(day: string, w: string) {
  const r = await supabase.from('daily_words').upsert({ day, word: w }, { onConflict: 'day' });
  if (r.error)
    return {
      error: /row-level|permission/i.test(r.error.message || '') ? 'Only admins can pick the Word of the Day.' : "Couldn't save: " + r.error.message,
    };
  S.wotdOK = await loadWotd();
  emit();
  return {};
}
export async function clearWord(day: string) {
  const r = await supabase.from('daily_words').delete().eq('day', day);
  S.wotdOK = await loadWotd();
  emit();
  return r.error ? { error: "Couldn't remove it: " + r.error.message } : {};
}
export async function enterDaily() {
  const r = await supabase.rpc('enter_song_of_the_day');
  if (r.error || r.data !== true) return { error: "Couldn't enter your review. Try again." };
  S.sotdOK = await loadSotd();
  emit();
  return {};
}

/* ---------- messages: they show straight away, then are confirmed, or marked "couldn't send" with a retry ---------- */
let DMSEQ = 0;
export function dmSend(to: string, body: string, rid: number | string | null, quiet?: boolean) {
  body = String(body || '')
    .trim()
    .slice(0, 1000);
  const t = acct(to);
  if (!S.user || !to || to === S.user || !t || (!body && rid == null)) return Promise.resolve(false);
  const p = dmMk('p' + ++DMSEQ, S.user, to, body, rid, new Date().toISOString(), false);
  p.pend = true;
  S.dmPend.push(p);
  emit();
  const fail = () => {
    if (quiet) S.dmPend = S.dmPend.filter((x) => x !== p);
    else {
      p.pend = false;
      p.fail = true;
    }
    emit();
    return false;
  };
  const row: any = { recipient: t.id };
  if (body) row.body = body;
  if (rid != null) row.review_id = +rid;
  return Promise.resolve(supabase.from('messages').insert(row).select(DMC).single()).then((r) => {
    const m = !r.error && dmRow(r.data);
    if (!m) return fail();
    S.dmPend = S.dmPend.filter((x) => x !== p);
    dmMerge([m], true);
    emit();
    return true;
  }, fail);
}
export function dmRetry(p: Msg) {
  S.dmPend = S.dmPend.filter((x) => x !== p);
  return dmSend(p.to, p.body, p.rid);
}
export async function dmRead(u: string) {
  const t = acct(u);
  if (!t || !S.uid) return;
  let any = false;
  S.dm.forEach((x) => {
    if (x.from === u && x.to === S.user && !x.read) {
      x.read = true;
      any = true;
    }
  });
  if (!any) return;
  emit();
  await supabase.from('messages').update({ read: true }).eq('sender', t.id).eq('recipient', S.uid).eq('read', false);
}
export async function dmUnsend(m: Msg) {
  if (m.from !== S.user) return;
  dmGone(m.id);
  emit();
  const r = await supabase.from('messages').delete().eq('id', m.id).eq('sender', S.uid!);
  if (r.error) {
    dmMerge([m], true);
    emit();
    toast('Couldn’t unsend it. Try again.');
  }
}
// the backstop for live delivery: anything newer than what's here, and whether the person you're chatting with has seen yours
export async function dmPoll(withUser?: string | null) {
  if (!S.uid) return false;
  let last = 0;
  S.dm.forEach((x) => {
    if (x.t > last) last = x.t;
  });
  let q = supabase
    .from('messages')
    .select(DMC)
    .or('sender.eq.' + S.uid + ',recipient.eq.' + S.uid)
    .order('created_at', { ascending: true })
    .limit(200);
  if (last) q = q.gt('created_at', new Date(last - 6e4).toISOString());
  const r = await q;
  if (r.error) return false;
  const rows = (r.data as any[]) || [],
    ms = rows.map(dmRow).filter(Boolean) as Msg[];
  if (ms.length < rows.length) bgRefresh(true);
  let ch = dmMerge(ms);
  const w = withUser,
    ids = w ? S.dm.filter((x) => x.from === S.user && x.to === w && !x.read && typeof x.id === 'number').slice(-60).map((x) => x.id) : [];
  if (ids.length) {
    const r2 = await supabase.from('messages').select('id,read').in('id', ids as number[]);
    if (!r2.error) {
      const got: Record<string, any> = {};
      ((r2.data as any[]) || []).forEach((x) => {
        got[x.id] = x;
      });
      S.dm = S.dm.filter((x) => {
        if (!ids.includes(x.id)) return true;
        const g = got[String(x.id)];
        if (!g) {
          ch = true;
          return false;
        }
        if (g.read && !x.read) {
          x.read = true;
          ch = true;
        }
        return true;
      });
    }
  }
  if (ch) emit();
  return ch;
}

// live delivery: messages to you, plus your own (sent from another device, and when they're read)
let DMCH: RealtimeChannel | null = null;
function liveStart() {
  if (!S.uid || !S.msgOK || DMCH) return;
  try {
    DMCH = supabase
      .channel('dm-' + S.uid)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: 'recipient=eq.' + S.uid }, (p: any) =>
        dmGot(p && p.new),
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: 'sender=eq.' + S.uid }, (p: any) => {
        if (!p) return;
        if (p.eventType === 'DELETE') {
          if (p.old && p.old.id != null && dmGone(p.old.id)) emit();
        } else dmGot(p.new);
      })
      .subscribe((st) => {
        S.dmLive = st === 'SUBSCRIBED';
      });
  } catch {
    DMCH = null;
    S.dmLive = false;
  }
}
function liveStop() {
  if (DMCH) {
    try {
      supabase.removeChannel(DMCH);
    } catch {}
  }
  DMCH = null;
  S.dmLive = false;
}
function dmGot(x: any) {
  if (!x || !S.user) return;
  const m = dmRow(x);
  if (!m) {
    bgRefresh(true);
    return;
  }
  if (dmMerge([m])) {
    emit();
    dmIncoming?.();
  }
}
let dmIncoming: (() => void) | null = null;
export function onDmIncoming(f: () => void) {
  dmIncoming = f;
}

// the backstop poll: quick while you're on Messages, slow elsewhere, slower still when live delivery is working
let DMLAST = 0,
  DMBUSY = false;
export const DMWATCH = { on: false, with: null as string | null };
function dmTick() {
  if (!S.user || !S.msgOK || DMBUSY || AppState.currentState !== 'active') return;
  const on = DMWATCH.on,
    gap = on ? (S.dmLive ? 12000 : 4000) : S.dmLive ? 120000 : 40000;
  if (Date.now() - DMLAST < gap) return;
  DMBUSY = true;
  DMLAST = Date.now();
  dmPoll(DMWATCH.with).then(
    (ch) => {
      DMBUSY = false;
      if (ch) dmIncoming?.();
    },
    () => {
      DMBUSY = false;
    },
  );
}
setInterval(dmTick, 2000);
function dmSoon() {
  DMLAST = 0;
  dmTick();
}
