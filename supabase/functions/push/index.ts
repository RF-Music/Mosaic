// Mosaic's phone notifications. A database trigger queues a job (push_jobs) and pings this function with its id; this takes the
// job (each job only once), encrypts it for each of that person's phones and browsers, and sends it to their push services
// (Apple's, Google's, Mozilla's). Phones that have gone (404/410) are forgotten. The VAPID keys are made here the first time
// ({"setup":true}) and kept in Vault, so the private key never leaves Supabase.
// iPhones with the Mosaic app (kind 'expo') get theirs through Expo's push service instead, with the unread count for the app's icon.
import { sendPush, b64u } from "./webpush.js";

const SB = Deno.env.get("SUPABASE_URL")!, KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
async function rpc(fn: string, args: unknown) {
  const r = await fetch(`${SB}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

async function setup() {
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
  const pub = b64u.enc(new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey)));
  const made = await rpc("push_set_vapid", { p_pub: pub, p_priv: jwk.d });
  return { made };
}

// the app's phones: one request to Expo for all of them; a phone the app's been deleted from (DeviceNotRegistered) is forgotten
type Data = { title: string; body: string; url: string; tag: string; n: number };
async function sendExpo(tokens: string[], data: Data) {
  const sent: string[] = [], gone: string[] = [];
  if (!tokens.length) return { sent, gone };
  const msgs = tokens.map((to) => ({
    to,
    title: data.title,
    body: data.body,
    data: { url: data.url, tag: data.tag },
    sound: "default",
    ...(typeof data.n === "number" ? { badge: data.n } : {}),
  }));
  const r = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(msgs),
  });
  let j: { data?: { status?: string; message?: string; details?: { error?: string } }[] } | null = null;
  try { j = await r.json(); } catch (_) { /* not JSON */ }
  const out = j && Array.isArray(j.data) ? j.data : [];
  if (!out.length) sent.push("expo " + r.status);
  out.forEach((x, i) => {
    if (x && x.status === "ok") sent.push("expo ok");
    else {
      sent.push("expo " + String((x && ((x.details && x.details.error) || x.message)) || r.status).slice(0, 120));
      if (x && x.details && x.details.error === "DeviceNotRegistered" && tokens[i]) gone.push(tokens[i]);
    }
  });
  return { sent, gone };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Mosaic push", { status: 200 });
  let msg: { job?: number; setup?: boolean } = {};
  try { msg = await req.json(); } catch (_) { /* empty */ }
  try {
    if (msg.setup) return Response.json(await setup());
    const job = Number(msg.job) || 0;
    if (!job) return Response.json({ error: "no job" }, { status: 400 });
    const j = await rpc("push_take", { p_job: job });
    if (!j) return Response.json({ skipped: "taken or missing" });
    const data = { title: j.title, body: j.body, url: j.url, tag: j.tag, n: j.n };
    // the app's iPhones first (they don't need the VAPID keys)
    let ex: { sent: string[]; gone: string[] } = { sent: [], gone: [] };
    try { ex = await sendExpo(Array.isArray(j.expo) ? j.expo.filter((x: unknown) => typeof x === "string") : [], data); }
    catch (e) { ex.sent.push("expo error " + String(e).slice(0, 160)); }
    if (ex.gone.length) await rpc("push_gone", { p_endpoints: ex.gone }).catch(() => {});
    if (!j.vapid || !j.vapid.pub || !j.vapid.priv) return Response.json({ error: "no VAPID keys yet", expo: ex.sent }, { status: 500 });
    const gone: string[] = [], sent: (number | string)[] = [];
    await Promise.all((j.subs || []).map(async (s: { endpoint: string; p256dh: string; auth: string }) => {
      try {
        const r = await sendPush(s, data, j.vapid, { urgency: "high" });
        sent.push(r.status + (r.text ? " " + r.text : ""));
        if (r.status === 404 || r.status === 410) gone.push(s.endpoint);
      } catch (e) { sent.push("error " + String(e).slice(0, 160)); }
    }));
    if (gone.length) await rpc("push_gone", { p_endpoints: gone }).catch(() => {});
    return Response.json({ sent: sent.concat(ex.sent), gone: gone.length + ex.gone.length });
  } catch (e) {
    return Response.json({ error: String(e).slice(0, 300) }, { status: 500 });
  }
});
