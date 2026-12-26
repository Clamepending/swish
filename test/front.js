// The test servers' entry module (see run.mjs). Like `wrangler dev`, it shows the worker its public address, and turns that
// back into the local one in response headers, so that a test following a redirect never leaves for the real site.
import worker from "./index.js";
const PUBLIC = "swish.vibe-research.net";

export default {
  ...worker,
  async fetch(request, env, ctx) {
    const url = new URL(request.url), local = url.host;
    url.protocol = "http:"; url.hostname = PUBLIC; url.port = "";
    const headers = new Headers(request.headers);
    for (const [k, v] of request.headers) if (v.includes(local)) headers.set(k, v.replaceAll(local, PUBLIC));
    const res = await worker.fetch(new Request(url, new Request(request, { headers })), env, ctx);
    const out = new Response(res.body, res);
    for (const [k, v] of res.headers) if (k !== "set-cookie" && v.includes(PUBLIC)) out.headers.set(k, v.replaceAll(PUBLIC, local));
    return out;
  },
};
