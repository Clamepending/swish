// Page script for /sealed: encrypts and decrypts answers in the browser (AES-GCM, 128-bit key). The key is only ever in the link, after the
// #, which browsers don't send. keyCheck is what our server sees instead: it proves someone has the key and can't be turned back into it.
// Page script rules: no backticks, no dollar-brace.
export const SEAL_JS = `const b64 = (bytes) => { let s = ""; bytes.forEach((b) => { s += String.fromCharCode(b); }); return btoa(s).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, ""); };
const unb64 = (t) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const newKey = () => b64(crypto.getRandomValues(new Uint8Array(16)));
const keyCheck = async (key) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("swish-sealed:" + key)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const aes = (key) => crypto.subtle.importKey("raw", unb64(key), "AES-GCM", false, ["encrypt", "decrypt"]);
async function seal(key, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), hidden = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aes(key), new TextEncoder().encode(text)));
  const all = new Uint8Array(12 + hidden.length);
  all.set(iv);
  all.set(hidden, 12);
  return b64(all);
}
async function unseal(key, box) {
  const all = unb64(box);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, await aes(key), all.slice(12)));
}`;
