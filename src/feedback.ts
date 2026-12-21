// One-tap "why not?" feedback for the pages where people decide whether to use Swish: /try, guest links (/g/),
// the MCP sign-in consent page and /plan/ pages. One tap records the reason (POST /api/feedback); then the visitor
// can add a line and an email if they'd like a reply (POST /api/feedback/<id> with the secret from the first call).
// The snippet is self-contained: its own styles, plain DOM, textContent only. Its script follows the page-script
// rules (no backticks, no dollar-brace) and needs script-src 'unsafe-inline' and connect-src 'self'.

export const FEEDBACK_PAGES = ["try", "guest", "consent", "plan"] as const;
export const FEEDBACK_REASONS = ["just-looking", "unclear", "no-account", "not-for-me", "broken", "other"] as const;

const LABELS: Record<(typeof FEEDBACK_REASONS)[number], string> = {
  "just-looking": "Just looking",
  unclear: "Not sure what it does",
  "no-account": "Don't want an account",
  "not-for-me": "Not something I need",
  broken: "Something didn't work",
  other: "Other",
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function feedbackHtml(page: (typeof FEEDBACK_PAGES)[number], context: string | null, prompt = "Not for you? Tell us why"): string {
  const cfg = JSON.stringify({ page, context: context ? context.slice(0, 80) : null }).replace(/</g, "\\u003c");
  const buttons = FEEDBACK_REASONS.map((r) => `<button type="button" data-reason="${r}">${esc(LABELS[r])}</button>`).join("");
  return `<aside class="fb" id="fb" aria-label="Feedback">
<style>
.fb { margin: 28px 0 8px; padding-top: 16px; border-top: 1px solid rgba(127,127,127,.25); font-size: 14px; }
.fb p { margin: 0 0 8px; color: inherit; opacity: .8; }
.fb .fb-r { display: flex; flex-wrap: wrap; gap: 6px; }
.fb button { font: inherit; font-size: 14px; font-weight: 400; cursor: pointer; padding: 8px 12px; min-height: 40px; border-radius: 999px; border: 1px solid rgba(127,127,127,.4); background: transparent; color: inherit; width: auto; margin: 0; display: inline-block; }
.fb button[aria-pressed="true"] { border-color: currentColor; font-weight: 600; }
.fb textarea, .fb input { font: inherit; font-size: 16px; width: 100%; max-width: 420px; box-sizing: border-box; padding: 8px; margin-top: 6px; border-radius: 8px; border: 1px solid rgba(127,127,127,.4); background: transparent; color: inherit; display: block; }
.fb .fb-send { margin-top: 8px; }
</style>
<p id="fb-q">${esc(prompt)} (one tap, anonymous):</p>
<div class="fb-r" id="fb-r">${buttons}</div>
<div id="fb-more" hidden>
  <p style="margin-top:10px">Thanks, that helps. Anything else? (optional)</p>
  <textarea id="fb-note" rows="2" maxlength="1000" placeholder="What would have made you use it?"></textarea>
  <input id="fb-email" type="email" maxlength="254" autocomplete="email" placeholder="Your email, if you'd like a reply from the founder">
  <button type="button" class="fb-send" id="fb-send">Send</button>
</div>
<p id="fb-done" hidden style="margin-top:10px">Got it, thank you. Only the Swish team sees this.</p>
</aside>
<script>
(function () {
  var C = ${cfg};
  var sent = null;
  function post(path, body) {
    return fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error || "failed"); return d; }); });
  }
  var buttons = document.querySelectorAll("#fb-r button");
  Array.prototype.forEach.call(buttons, function (b) {
    b.onclick = function () {
      if (sent) return;
      Array.prototype.forEach.call(buttons, function (x) { x.disabled = true; x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      post("/api/feedback", { page: C.page, context: C.context, reason: b.getAttribute("data-reason") }).then(function (d) {
        sent = d;
        document.getElementById("fb-more").hidden = false;
      }).catch(function () {
        Array.prototype.forEach.call(buttons, function (x) { x.disabled = false; x.removeAttribute("aria-pressed"); });
      });
    };
  });
  document.getElementById("fb-send").onclick = function () {
    var note = document.getElementById("fb-note").value.trim();
    var email = document.getElementById("fb-email").value.trim();
    if (!sent || (!note && !email)) { document.getElementById("fb-more").hidden = true; document.getElementById("fb-done").hidden = false; return; }
    document.getElementById("fb-send").disabled = true;
    post("/api/feedback/" + sent.id, { secret: sent.secret, note: note || null, email: email || null }).then(function () {
      document.getElementById("fb-more").hidden = true;
      document.getElementById("fb-done").hidden = false;
    }).catch(function (e) {
      document.getElementById("fb-send").disabled = false;
      document.getElementById("fb-done").hidden = false;
      document.getElementById("fb-done").textContent = e.message;
    });
  };
})();
</script>`;
}
