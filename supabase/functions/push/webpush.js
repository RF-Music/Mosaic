// Web Push for Mosaic, with nothing but WebCrypto: the message encrypted for one phone (RFC 8291, aes128gcm) and signed off with
// Mosaic's VAPID key (RFC 8292) so the push service knows who's sending it. Shared by the Supabase function and its test.
const te = new TextEncoder();
export const b64u = {
  enc(b) { b = new Uint8Array(b); let s = ""; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); },
  dec(s) { s = String(s).replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; const t = atob(s), o = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) o[i] = t.charCodeAt(i); return o; },
};
const cat = (...a) => { const n = a.reduce((x, y) => x + y.length, 0), o = new Uint8Array(n); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function hkdf(salt, ikm, info, bytes) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, bytes * 8));
}
// t: for the RFC's test vector only (a fixed server key and salt)
export async function encrypt(plain, p256dh, auth, t) {
  const ua = b64u.dec(p256dh), secret = b64u.dec(auth);
  let asPriv, asPub;
  if (t) {
    asPub = b64u.dec(t.pub);
    asPriv = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", d: t.priv, x: b64u.enc(asPub.slice(1, 33)), y: b64u.enc(asPub.slice(33, 65)), ext: true }, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  } else {
    const kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    asPriv = kp.privateKey; asPub = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  }
  const uaKey = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, asPriv, 256));
  const ikm = await hkdf(secret, ecdh, cat(te.encode("WebPush: info\0"), ua, asPub), 32);
  const salt = t ? b64u.dec(t.salt) : crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(typeof plain === "string" ? te.encode(plain) : plain, new Uint8Array([2]))));
  const rs = t && t.rs ? t.rs : 4096, head = new Uint8Array(21);
  head.set(salt, 0); new DataView(head.buffer).setUint32(16, rs); head[20] = 65;
  return cat(head, asPub, ct);
}
const keyCache = new Map();
export async function vapidAuth(endpoint, pub, priv, subject) {
  let k = keyCache.get(priv);
  if (!k) {
    const p = b64u.dec(pub);
    k = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", d: priv, x: b64u.enc(p.slice(1, 33)), y: b64u.enc(p.slice(33, 65)), ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    keyCache.set(priv, k);
  }
  const head = b64u.enc(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u.enc(te.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
  const sig = b64u.enc(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, te.encode(head + "." + body)));
  return "vapid t=" + head + "." + body + "." + sig + ", k=" + pub;
}
// one message to one phone: resolves to the push service's status (201 sent; 404 or 410 means that phone has unsubscribed)
export async function sendPush(sub, data, vapid, opts = {}) {
  const body = await encrypt(JSON.stringify(data), sub.p256dh, sub.auth);
  const r = await fetch(sub.endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream", "Content-Encoding": "aes128gcm", TTL: String(opts.ttl || 86400), Urgency: opts.urgency || "normal", Authorization: await vapidAuth(sub.endpoint, vapid.pub, vapid.priv, vapid.sub) },
    body,
  });
  let text = "";
  if (r.status >= 400) { try { text = (await r.text()).slice(0, 200); } catch (_) {} }
  return { status: r.status, text };
}
