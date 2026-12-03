// Mosaic's server: the site itself is static (index.html, served as an asset), plus one endpoint.
//
// /api/define?w=word — the meaning of a word the way Google's dictionary box gives it: short, plain, everyday English. The free
// dictionaries (Wiktionary, and WordNet via Datamuse) are thorough but often lead with a technical or "relating to <name>" sense,
// so they're only used as notes: an AI model (Cloudflare Workers AI) writes the meaning from them. Each word is worked out once
// and then cached. If there are no dictionary notes (names, typos) it returns no senses, and the page falls back to its own lookups.

// tried in order until one answers (models come and go on Workers AI)
const MODELS = ["@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/meta/llama-4-scout-17b-16e-instruct", "@cf/mistralai/mistral-small-3.1-24b-instruct",
  "@cf/google/gemma-3-12b-it", "@cf/meta/llama-3.1-8b-instruct-fast", "@cf/meta/llama-3.1-8b-instruct"];
// some free APIs turn away requests that don't say who they're from
const HEAD = { "user-agent": "Mosaic music reviews (mosaicmusic.freddiepeyy.workers.dev)", accept: "application/json" };
async function get(url) { return fetch(url, { headers: HEAD, signal: AbortSignal.timeout(3000) }); }

const SYSTEM = `You write the meanings shown when someone taps a word on Mosaic, a music review site. Write them the way Google's dictionary box does: plain, modern, everyday English that anyone can follow, giving the meaning people actually use today.
Rules:
- Never define a word by where it came from or who it's named after (not "relating to Don Quixote"); give what it means.
- Skip technical, scientific, medical, archaic and rare senses unless the word has no everyday meaning.
- The dictionary notes are only a guide to which meanings exist. Write your own wording.
- 1 to 3 senses, the most common first. Usually one per part of speech; two only if a word has two very different everyday meanings.
- "def": one phrase of about 5 to 18 words, starting lowercase, no full stop. It must never contain the word itself, any form of it (for swoop: swoops, swooped, swooping), or any word that looks or sounds like it (for swoop: sweep, swipe, swap). Explain it in other words.
- "ex": a short, natural example phrase or sentence that uses the word.
- If the dictionary notes are missing, rely on what you know. If it isn't an English word you know (a name, a typo, made up), reply {"senses":[]}.
Reply with JSON only, like:
{"senses":[{"pos":"adjective","def":"impractically idealistic, romantic, or pursuing noble goals without regard for reality or feasibility","ex":"a quixotic attempt to change the music industry overnight"}]}`;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/define") return define(url, env, ctx);
    return env.ASSETS.fetch(request);
  },
};

function json(o, status, maxAge) {
  return new Response(JSON.stringify(o), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=" + (maxAge || 0) },
  });
}

async function define(url, env, ctx) {
  const w = (url.searchParams.get("w") || "").toLowerCase().replace(/\s+/g, " ").trim();
  if (!/^\p{L}[\p{L}\p{M}'’ -]{0,39}$/u.test(w)) return json({ senses: [] }, 400, 0);
  const cache = caches.default;
  const key = new Request("https://mosaic-define.internal/v2/" + encodeURIComponent(w));
  const hit = await cache.match(key).catch(() => null);
  if (hit) return hit;
  const notes = await dictNotes(w).catch(() => []);
  const out = { senses: [], notes: notes.length };
  if (!env.AI) out.why = "no AI binding";
  else {
    try { out.senses = await ask(env, w, notes); if (!out.senses.length) out.why = "no senses"; }
    catch (e) { out.why = "AI: " + String((e && e.message) || e).slice(0, 300); }
  }
  // only answers are kept (a failure is tried again next time)
  const res = json(out, 200, out.senses.length ? 2592000 : 0);
  if (out.senses.length) ctx.waitUntil(cache.put(key, res.clone()).catch(() => {}));
  return res;
}

// what the free dictionaries say: Wiktionary's senses (trying the word without a common ending if it has none) and WordNet's
async function dictNotes(w) {
  const tries = [w];
  let m = /^(.{3,}?)(?:'s|’s|es|s|ed|d|ing|ly)$/.exec(w);
  if (m) tries.push(m[1]);
  if (/ies$/.test(w)) tries.push(w.slice(0, -3) + "y");
  const wk = async () => {
    for (const t of tries) {
      try {
        const r = await get("https://api.dictionaryapi.dev/api/v2/entries/en/" + encodeURIComponent(t));
        if (!r.ok) continue;
        const j = await r.json();
        if (!Array.isArray(j) || !j.length) continue;
        const out = [];
        j.slice(0, 2).forEach((e) => (e.meanings || []).forEach((mn) => (mn.definitions || []).slice(0, 3).forEach((d) => {
          if (d && d.definition) out.push((t !== w ? "(" + t + ") " : "") + (mn.partOfSpeech || "") + ": " + String(d.definition).slice(0, 220));
        })));
        if (out.length) return out;
      } catch (e) {}
    }
    return [];
  };
  const dm = async () => {
    try {
      const r = await get("https://api.datamuse.com/words?sp=" + encodeURIComponent(w) + "&md=d&max=1");
      if (!r.ok) return [];
      const a = await r.json(), x = Array.isArray(a) && a[0];
      if (!x || String(x.word || "").toLowerCase() !== w || !Array.isArray(x.defs)) return [];
      const P = { n: "noun", v: "verb", adj: "adjective", adv: "adverb" };
      return x.defs.slice(0, 6).map((d) => { const k = String(d).split("\t"); return (P[k[0]] || k[0]) + ": " + k.slice(1).join(" ").slice(0, 220); });
    } catch (e) { return []; }
  };
  const [a, b] = await Promise.all([wk(), dm()]);
  return a.concat(b).slice(0, 14);
}

// is b a form or close relative of a, so it can't be used to explain a? The same word with other endings (swoop, swooping;
// syncopate, syncopation), or a word that looks like it: the same consonants in the same order (swoop, sweep) or one letter off
function base(w) {
  w = String(w || "").toLowerCase().normalize("NFD").replace(/[^a-z]/g, "");
  const m = /^(.{3,}?)(?:ingly|edly|ings|ing|ies|ied|ers|er|ed|es|ly|s|y)$/.exec(w);
  if (m) w = m[1];
  return w.replace(/(.)\1$/, "$1").replace(/e$/, "");
}
const skel = (w) => w.charAt(0) + w.slice(1).replace(/[aeiouy]/g, "").replace(/(.)\1+/g, "$1");
function lev1(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++d > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return d + (a.length - i) + (b.length - j) <= 1;
}
export function kin(a, b) {
  a = base(a); b = base(b);
  if (!a || !b) return false;
  if (a === b) return true;
  const n = Math.min(a.length, b.length);
  if (n >= 4 && (b.startsWith(a.slice(0, Math.max(4, a.length - 1))) || a.startsWith(b.slice(0, Math.max(4, b.length - 1))))) return true;
  const sa = skel(a);
  if (sa.length >= 3 && sa === skel(b)) return true;
  return n >= 5 && lev1(a, b);
}
// the words in a meaning that are too close to the word it explains
export const closeWords = (w, t) => [...new Set(String(t || "").split(/[^\p{L}'’]+/u).filter((x) => x.length > 2 && w.split(" ").some((p) => kin(p, x))).map((x) => x.toLowerCase()))];

async function ask(env, w, notes) {
  const sys = { role: "system", content: SYSTEM };
  const user = { role: "user", content: "Word: " + w + "\n\nDictionary notes:\n" + (notes.length ? notes.map((n) => "- " + n).join("\n") : "(none found)") + "\n\nReply with JSON only." };
  const errs = [];
  let answered = false, calls = 0, keep = [];
  for (const model of MODELS) {
    if (calls >= 4) break;
    try {
      let messages = [sys, user];
      // a meaning that leans on the word (or one like it) is sent back once, saying which words to avoid
      for (let round = 0; round < 2 && calls < 4; round++) {
        const r = await env.AI.run(model, { messages, max_tokens: 320, temperature: 0.2 });
        answered = true;
        calls++;
        const raw = r && r.response !== undefined ? r.response : r, text = typeof raw === "string" ? raw : JSON.stringify(raw);
        const senses = parse(raw);
        if (!senses.length) {
          if (/"senses"\s*:\s*\[\s*\]/.test(text)) return keep;
          break;
        }
        const bad = [...new Set(senses.flatMap((x) => closeWords(w, x.def)))];
        const good = senses.filter((x) => !closeWords(w, x.def).length);
        if (!bad.length) return good;
        if (good.length > keep.length) keep = good;
        messages = [sys, user, { role: "assistant", content: text }, { role: "user", content: "Those meanings used " + bad.map((x) => '"' + x + '"').join(", ") + ", which " + (bad.length > 1 ? "are" : "is") + " too close to \"" + w + "\". Rewrite every meaning without the word, any form of it, or any word that looks or sounds like it. Reply with JSON only." }];
      }
      if (keep.length) return keep;
    } catch (e) { errs.push(model.split("/").pop() + ": " + String((e && e.message) || e).slice(0, 120)); }
  }
  if (!answered && errs.length) throw new Error(errs.join(" | "));
  return keep;
}

function parse(r) {
  let j = r;
  if (typeof r === "string") {
    const m = r.match(/\{[\s\S]*\}/);
    try { j = m ? JSON.parse(m[0]) : null; } catch (e) { j = null; }
  }
  const s = j && Array.isArray(j.senses) ? j.senses : [];
  return s.filter((x) => x && typeof x.def === "string" && x.def.trim()).slice(0, 3).map((x) => ({
    pos: String(x.pos || "").toLowerCase().replace(/[^a-z ]/g, "").trim().slice(0, 24),
    def: x.def.replace(/\s+/g, " ").trim().replace(/[.;:,\s]+$/, "").slice(0, 200),
    ex: typeof x.ex === "string" ? x.ex.replace(/\s+/g, " ").trim().slice(0, 200) : "",
  }));
}
