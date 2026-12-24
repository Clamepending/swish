// The card assistants show in the chat for a group link: who can make each time, a copy button and "Confirm". It's an MCP App
// (https://modelcontextprotocol.io/docs/extensions/apps): one fixed page the chat app loads with resources/read, shows in a sandboxed
// frame, and passes tool results to. The page asks for no network access: it calls the same tools as the assistant, through the chat app.
//
// Names, notes, titles and places come from other people, so they are only ever set as text, and never sent on to the assistant.
// The private organizer link is never shown, so a screenshot of the card can't give it away.

export const CARD_URI = "ui://swish/group-link.html";
export const CARD_MIME = "text/html;profile=mcp-app";
// When the server answered, in a tool result's _meta: a card loaded again later knows its answers are old.
export const CARD_TIME = "swish/at";
const NAME = "Swish group link";

export const cardListing = { uri: CARD_URI, name: NAME, description: "Who can make each time, with buttons to copy the message and confirm a time.", mimeType: CARD_MIME };

export const cardContents = () => ({
  contents: [{
    uri: CARD_URI, mimeType: CARD_MIME, text: PAGE,
    _meta: { ui: { csp: { connectDomains: [], resourceDomains: [] }, permissions: { clipboardWrite: {} }, prefersBorder: true } },
  }],
});

// The chat app's own colors and font, with ours where it sends none.
const STYLE = `
:root { color-scheme: light dark; --text: var(--color-text-primary, light-dark(#141413, #faf9f5)); --muted: var(--color-text-secondary, light-dark(#5c5b56, #b5b3aa));
  --line: var(--color-border-tertiary, light-dark(#dddbd2, #45443f)); --soft: var(--color-background-secondary, light-dark(#f5f4ed, #262624));
  --solid: var(--color-background-inverse, light-dark(#141413, #faf9f5)); --on-solid: var(--color-text-inverse, light-dark(#fff, #141413)); --round: var(--border-radius-md, 8px); }
* { box-sizing: border-box; }
html, body { margin: 0; background: transparent; }
main { padding: 16px; color: var(--text); font: 400 14px/1.45 var(--font-sans, system-ui, sans-serif); overflow-wrap: anywhere; }
h1 { margin: 0; font-size: 16px; font-weight: 600; line-height: 1.3; }
p { margin: 4px 0 0; }
.muted, .who { color: var(--muted); }
.final { font-size: 16px; font-weight: 600; margin-top: 12px; }
.times { display: grid; gap: 8px; margin-top: 12px; }
button { font: inherit; color: inherit; cursor: pointer; min-height: 44px; border: 1px solid var(--line); border-radius: var(--round); background: transparent; }
button:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }
button:disabled { cursor: default; opacity: .6; }
.time { display: grid; grid-template-columns: 1fr auto; align-content: center; gap: 0 12px; width: 100%; padding: 10px 12px; text-align: left; }
.time .count { font-weight: 600; text-align: right; }
.time .who { grid-column: 1 / -1; }
.time.best { background: var(--soft); }
.time[aria-pressed="true"] { border-color: var(--text); box-shadow: inset 0 0 0 1px var(--text); }
.times + p { margin-top: 12px; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
.actions button { flex: 1 1 140px; padding: 8px 14px; font-weight: 600; }
.main { background: var(--solid); color: var(--on-solid); border-color: transparent; }
textarea { width: 100%; margin-top: 12px; padding: 8px; font: inherit; color: inherit; background: var(--soft); border: 1px solid var(--line); border-radius: var(--round); }
`;

// Plain JavaScript for the browser. No backticks or "$" + "{" in here.
const SCRIPT = String.raw`
(function () {
  var root = document.getElementById("card"), page = document.documentElement, host = window.parent;
  var OLD = 60000, WAIT = 60000;
  var nextId = 1, waiting = {}, channel = null, input = {}, link = null;
  // plan: the last answer from Swish. at: when Swish gave it. chosen: the time tapped. busy: "check" or "confirm". manual: text to copy by hand.
  var plan = null, at = 0, chosen = null, busy = null, note = "", manual = null, failed = false;

  // ---------- talking to the chat app ----------
  function post(m) { m.jsonrpc = "2.0"; host.postMessage(m, "*"); }
  function ask(method, params) {
    return new Promise(function (done, no) {
      var id = nextId++, timer = setTimeout(function () { delete waiting[id]; no(new Error("no answer")); }, WAIT);
      waiting[id] = function (m) { clearTimeout(timer); delete waiting[id]; if (m.error) no(new Error("refused")); else done(m.result || {}); };
      post({ id: id, method: method, params: params });
    });
  }
  function look(context) {
    if (!context) return;
    if (context.theme === "light" || context.theme === "dark") page.style.colorScheme = context.theme;
    var vars = (context.styles && context.styles.variables) || {};
    Object.keys(vars).forEach(function (k) { if (/^--[\w-]+$/.test(k) && vars[k]) page.style.setProperty(k, vars[k]); });
  }
  window.addEventListener("message", function (e) {
    var m = e.data;
    if (e.source !== host || !m || m.jsonrpc !== "2.0") return;
    if (!m.method) { if (waiting[m.id]) waiting[m.id](m); return; }
    var p = m.params || {};
    if (m.id !== undefined) {
      if (m.method === "ping" || m.method === "ui/resource-teardown") post({ id: m.id, result: {} });
      else post({ id: m.id, error: { code: -32601, message: "Method not found" } });
    } else if (m.method === "ui/notifications/tool-input") { input = p.arguments || {}; }
    else if (m.method === "ui/notifications/tool-result") first(p);
    else if (m.method === "ui/notifications/tool-cancelled") { failed = true; draw(); }
    else if (m.method === "ui/notifications/host-context-changed") look(p);
  });

  // ---------- the plan ----------
  function read(result) {
    if (result.structuredContent) return result.structuredContent;
    try { return JSON.parse(result.content.filter(function (c) { return c.type === "text"; })[0].text); } catch (e) { return {}; }
  }
  function time(result) { return (result._meta && Number(result._meta["swish/at"])) || 0; }
  function take(d, when) {
    plan = { what: d.what, where: d.where || (plan && plan.where) || null, status: d.status || "open", times: d.times, answers: d.answers || [], waiting: d.waiting_for || [],
      share: d.share_text || (plan && plan.share) || null, news: d.announce_text || null, final: d.final_time || null, going: d.going || [] };
    at = when;
    if (plan.status !== "open") chosen = null;
  }
  // Every card for the same link hears about it. The channel is named after the private link, so no other page can listen.
  function tell() { try { if (channel) channel.postMessage({ plan: plan, at: at }); } catch (e) {} }
  function first(result) {
    var d = read(result);
    if (result.isError || !Array.isArray(d.times)) { failed = true; draw(); return; }
    link = d.organizer_link || input.organizer_link || null;
    take(d, time(result));
    if (!plan.where && typeof input.where === "string") plan.where = input.where;
    try {
      channel = link ? new BroadcastChannel("swish:" + link) : null;
      if (channel) channel.onmessage = function (e) { if (e.data && e.data.at > at) { plan = e.data.plan; at = e.data.at; if (plan.status !== "open") chosen = null; note = ""; draw(); } };
    } catch (e) { channel = null; }
    draw();
    // Opened again later: the answers in the conversation are old.
    if (link && Date.now() - at > OLD) check(""); else tell();
  }
  function use(name, args, kind) {
    busy = kind; note = ""; manual = null; draw();
    return ask("tools/call", { name: name, arguments: args }).then(function (result) {
      var d = read(result);
      busy = null;
      if (result.isError || !Array.isArray(d.times)) return d.code || "failed";
      take(d, time(result) || Date.now());
      tell();
      return null;
    }, function () { busy = null; return "silent"; });
  }
  function check(after) {
    return use("check_group_link", { organizer_link: link }, "check").then(function (problem) {
      note = problem ? "Couldn't get the latest answers. Try again, or ask in the chat." : after;
      draw();
    });
  }
  function confirm() {
    use("confirm_group_link", { organizer_link: link, slot: chosen }, "confirm").then(function (problem) {
      if (problem === "plan_not_open") return check("This was already settled. Here's the latest.");
      if (problem === "slot_in_past") note = "That time has already passed.";
      else if (problem === "silent") note = "No answer from Swish. Check again to see whether it went through.";
      else if (problem) note = "That didn't work. Try again, or ask in the chat.";
      else ask("ui/update-model-context", { content: [{ type: "text", text: "On the Swish card, the organizer confirmed " + plan.final + ". It's settled, so don't confirm it again. The card has a message for them to paste into the group chat." }] }).catch(function () {});
      if (problem === "silent") chosen = null;
      draw();
    });
  }
  function copy(text) {
    manual = null;
    var ok = function () { note = "Copied. Paste it into the group chat."; draw(); };
    var byHand = function () {
      var box = document.createElement("textarea"), worked = false;
      box.value = text; document.body.append(box); box.select();
      try { worked = document.execCommand("copy"); } catch (e) {}
      box.remove();
      if (worked) return ok();
      note = "Copy this and paste it into the group chat:"; manual = text; draw();
    };
    try { navigator.clipboard.writeText(text).then(ok, byHand); } catch (e) { byHand(); }
  }

  // ---------- drawing ----------
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
  function button(label, main, act) { var b = el("button", main ? "main" : "", label); b.setAttribute("type", "button"); b.disabled = !!busy; b.addEventListener("click", act); return b; }
  function row(t) {
    var names = t.can_make_it || [], b = el("button", "time" + (t.best ? " best" : ""));
    b.setAttribute("type", "button");
    b.setAttribute("aria-pressed", String(chosen === t.slot));
    b.disabled = !!busy || !link;
    b.append(el("span", "", t.local));
    if (plan.answers.length) b.append(el("span", "count", String(names.length)), el("span", "who", names.length ? names.join(", ") : "Nobody yet"));
    b.addEventListener("click", function () { chosen = chosen === t.slot ? null : t.slot; note = ""; draw(); });
    return b;
  }
  function draw() {
    var out = [];
    if (failed && !plan) { root.replaceChildren(el("p", "muted", "That didn't work. The chat says why.")); return; }
    if (!plan) return;
    out.push(el("h1", "", plan.what));
    if (plan.where) out.push(el("p", "muted", plan.where));
    var n = plan.answers.length, actions = el("div", "actions");
    if (plan.status === "confirmed") {
      out.push(el("p", "final", "It's on: " + plan.final), el("p", "", "Going: " + plan.going.join(", ")));
      if (plan.news) actions.append(button("Copy the news", true, function () { copy(plan.news); }));
    } else if (plan.status !== "open") {
      out.push(el("p", "final", "This was cancelled."));
    } else {
      var state = n ? n + (n === 1 ? " person" : " people") + " answered." : "Nobody has answered yet. Paste the message into your group chat.";
      if (plan.waiting.length) state += " Waiting for " + plan.waiting.join(", ") + ".";
      out.push(el("p", "muted", state));
      var list = el("div", "times");
      plan.times.forEach(function (t) { list.append(row(t)); });
      out.push(list);
      var none = plan.answers.filter(function (a) { return a.response !== "available"; }).map(function (a) { return a.name; });
      if (none.length) out.push(el("p", "muted", "Can't make any of these: " + none.join(", ")));
      plan.answers.filter(function (a) { return a.note; }).slice(0, 3).forEach(function (a) { out.push(el("p", "muted", a.name + ": \u201c" + a.note + "\u201d")); });
      var pick = plan.times.filter(function (t) { return t.slot === chosen; })[0];
      var send = plan.share && button("Copy message", !n && !pick, function () { copy(plan.share); });
      if (pick) actions.append(button(busy === "confirm" ? "Confirming\u2026" : "Confirm " + pick.local.split(/\s*\u2013/)[0], true, confirm));
      else if (link && n) actions.append(button(busy === "check" ? "Checking\u2026" : "Check again", false, function () { check(""); }));
      if (send) actions.append(send);
      if (!pick && link && !n) actions.append(button(busy === "check" ? "Checking\u2026" : "Check answers", false, function () { check(""); }));
      if (n && link && !pick && !note) note = "Tap a time to choose it.";
    }
    var said = el("p", "muted", note);
    said.setAttribute("role", "status");
    out.push(said);
    if (manual) { var box = el("textarea"); box.value = manual; box.setAttribute("rows", "4"); box.setAttribute("aria-label", "Message to copy"); box.addEventListener("focus", function () { box.select(); }); out.push(box); }
    out.push(actions);
    root.replaceChildren.apply(root, out);
  }

  // ---------- start ----------
  function size() { post({ method: "ui/notifications/size-changed", params: { width: window.innerWidth, height: Math.ceil(root.getBoundingClientRect().height) } }); }
  ask("ui/initialize", { protocolVersion: "2026-01-26", appInfo: { name: "swish", version: "1.0.0" }, appCapabilities: { availableDisplayModes: ["inline"] } }).then(function (r) {
    look(r.hostContext);
    post({ method: "ui/notifications/initialized" });
    new ResizeObserver(size).observe(root);
  }, function () {});
})();
`;

const PAGE = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><title>${NAME}</title><style>${STYLE}</style></head>
<body><main id="card"><p class="muted">Getting the times\u2026</p></main><script>${SCRIPT}</script></body>
</html>`;
