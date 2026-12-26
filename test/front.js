// The test servers' entry module (see run.mjs). Like `wrangler dev`, it shows the worker its public address, and turns that
// back into the local one in response headers, so that a test following a redirect never leaves for the real site.
import worker from "./index.js";
const PUBLIC = "swish.vibe-research.net";
// A request that names no address gets its own. Otherwise every such request in every test file would count as one visitor,
// and whichever came after the 60th link view in a minute would be refused.
let requests = 0;
const ownAddress = () => { const n = ++requests; return `100.${64 + ((n >> 16) & 63)}.${(n >> 8) & 255}.${n & 255}`; };

export default {
  ...worker,
  async fetch(request, env, ctx) {
    const url = new URL(request.url), local = url.host;
    url.protocol = "http:"; url.hostname = PUBLIC; url.port = "";
    const headers = new Headers(request.headers);
    for (const [k, v] of request.headers) if (v.includes(local)) headers.set(k, v.replaceAll(local, PUBLIC));
    if (["127.0.0.1", "::1", null].includes(headers.get("cf-connecting-ip"))) headers.set("cf-connecting-ip", ownAddress());
    const res = await worker.fetch(new Request(url, new Request(request, { headers })), env, ctx);
    const out = new Response(res.body, res);
    for (const [k, v] of res.headers) if (k !== "set-cookie" && v.includes(PUBLIC)) out.headers.set(k, v.replaceAll(PUBLIC, local));
    return out;
  },
};
