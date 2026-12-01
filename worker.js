// Mosaic's server: the site itself is static (index.html, served as an asset), plus one endpoint.
//
// /api/define?w=word — the meaning of a word the way Google's dictionary box gives it: short, plain, everyday English. The free
// dictionaries (Wiktionary, and WordNet via Datamuse) are thorough but often lead with a technical or "relating to <name>" sense,
// so they're only used as notes: an AI model (Cloudflare Workers AI) writes the meaning from them. Each word is worked out once
// and then cached. If there are no dictionary notes (names, typos) it returns no senses, and the page falls back to its own lookups.

const MODELS = ["@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/meta/llama-4-scout-17b-16e-instruct", "@cf/meta/llama-3.1-8b-instruct-fast"];

const SYSTEM = `You write the meanings shown when someone taps a word on Mosaic, a music review site. Write them the way Google's dictionary box does: plain, modern, everyday English that anyone can follow, giving the meaning people actually use today.
Rules:
- Never define a word by where it came from or who it's named after (not "relating to Don Quixote"); give what it means.
- Skip technical, scientific, medical, archaic and rare senses unless the word has no everyday meaning.
- The dictionary notes are only a guide to which meanings exist. Write your own wording.
- 1 to 3 senses, the most common first. Usually one per part of speech; two only if a word has two very different everyday meanings.
- "def": one phrase of about 5 to 18 words, starting lowercase, no full stop, never using the word itself or its close forms.
- "ex": a short, natural example phrase or sentence that uses the word.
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
  const key = new Request("https://mosaic-define.internal/v1/" + encodeURIComponent(w));
  const hit = await cache.match(key);
  if (hit) return hit;
  const notes = await dictNotes(w);
  let out = { senses: [] }, ok = true;
  if (notes.length && env.AI) {
    try { out = { senses: await ask(env, w, notes) }; } catch (e) { ok = false; }
  }
  const res = json(out, 200, out.senses.length ? 2592000 : 600);
  if (ok) ctx.waitUntil(cache.put(key, res.clone()));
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
        const r = await fetch("https://api.dictionaryapi.dev/api/v2/entries/en/" + encodeURIComponent(t));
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
      const r = await fetch("https://api.datamuse.com/words?sp=" + encodeURIComponent(w) + "&md=d&max=1");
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

async function ask(env, w, notes) {
  const messages = [
    { role: "system", content: SYSTEM },
    { role: "user", content: "Word: " + w + "\n\nDictionary notes:\n" + notes.map((n) => "- " + n).join("\n") + "\n\nReply with JSON only." },
  ];
  let last;
  for (const model of MODELS) {
    try {
      const r = await env.AI.run(model, { messages, max_tokens: 320, temperature: 0.2 });
      const senses = parse(r && r.response !== undefined ? r.response : r);
      if (senses.length) return senses;
    } catch (e) { last = e; }
  }
  if (last) throw last;
  return [];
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
