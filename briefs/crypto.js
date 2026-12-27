// Shared by the app (browser) and tools/publish.mjs (Node). Everything on the data branch is gzip + AES-256-GCM.
const te = new TextEncoder(), td = new TextDecoder();
export const b64 = u => { let s = ''; for (const b of u) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const unb64 = s => Uint8Array.from(atob(s.trim().replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const normCode = c => c.toUpperCase().replace(/[^A-Z0-9]/g, '');

export async function keyFrom(code) {
  const h = await crypto.subtle.digest('SHA-256', te.encode('briefs:v1:' + normCode(code)));
  return crypto.subtle.importKey('raw', h, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
const pipe = async (u, t) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(t)).arrayBuffer());

export async function seal(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const z = await pipe(te.encode(JSON.stringify(obj)), new CompressionStream('gzip'));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, z));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return b64(out);
}
export async function open(key, text) {
  const u = unb64(text);
  const z = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, key, u.slice(12));
  return JSON.parse(td.decode(await pipe(new Uint8Array(z), new DecompressionStream('gzip'))));
}
