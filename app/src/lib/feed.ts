import { supabase } from './supabase';

export type Review = {
  id: string;
  title: string;
  artist: string;
  art: string;
  rating: number | null;
  body: string;
  anon: boolean;
  createdAt: string;
  author: { name: string; pic: string | null } | null;
  likes: number;
  comments: number;
};

// Artwork links from Apple come at a set size in the address (100x100bb); ask for the size we need
export function artAt(url: string, size: number) {
  return url.replace(/\/\d+x\d+bb\./, `/${size}x${size}bb.`);
}

// Profile pictures are stored as small JPEGs inside the profile (the site only shows ones in this form)
export function okPic(u: unknown): u is string {
  return typeof u === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(u);
}

function num(v: unknown): number | null {
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : null;
}

// a side request that fails (or isn't allowed) just leaves that part empty
export async function rowsOf(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<any[]> {
  try {
    const r = await q;
    return !r.error && Array.isArray(r.data) ? r.data : [];
  } catch {
    return [];
  }
}

function countBy(rows: any[], key: string) {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = String(r[key]);
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

// The home feed: newest logs from everyone, with who wrote them and their like and comment counts
export async function loadFeed(limit = 40): Promise<Review[]> {
  const { data, error } = await supabase
    .from('reviews')
    .select('id,user_id,title,artist,art,rating,body,anon,created_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  const rows: any[] = data ?? [];
  const ids = rows.map((r) => r.id);
  const users = [...new Set(rows.filter((r) => !r.anon && r.user_id).map((r) => r.user_id))];

  const [profiles, likes, comments] = await Promise.all([
    users.length ? rowsOf(supabase.from('profiles').select('id,username,pic').in('id', users)) : [],
    ids.length ? rowsOf(supabase.from('review_likes').select('review_id').in('review_id', ids)) : [],
    ids.length ? rowsOf(supabase.from('review_comments').select('review_id').in('review_id', ids)) : [],
  ]);

  const who = new Map(profiles.map((p) => [String(p.id), p]));
  const likeN = countBy(likes, 'review_id');
  const commentN = countBy(comments, 'review_id');

  return rows.map((r) => {
    const p = r.anon ? null : who.get(String(r.user_id));
    return {
      id: String(r.id),
      title: r.title ?? '',
      artist: r.artist ?? '',
      art: r.art ?? '',
      rating: num(r.rating),
      body: r.body ?? '',
      anon: !!r.anon,
      createdAt: r.created_at,
      author: p ? { name: p.username ?? '', pic: okPic(p.pic) ? p.pic : null } : null,
      likes: likeN.get(String(r.id)) ?? 0,
      comments: commentN.get(String(r.id)) ?? 0,
    };
  });
}
