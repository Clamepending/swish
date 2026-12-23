// /demo: a sample group plan anyone can tap through, as a friend and then as the organizer, ending at "make your own"
// with one field. It all happens in the visitor's browser: the friends are made up, the visitor is shown as "You", and
// no answer is sent anywhere, so nobody ever sees anyone else's. Progress is kept in localStorage for the day and starts
// afresh the next. The server only counts steps (POST /api/demo), once per browser per day.
// Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { groupLinkWidget, head, widgetStyles } from "./guides";
import { feedbackHtml } from "./feedback";

export const DEMO_STEPS = ["opened", "answered", "confirmed", "made_link"] as const;

const WHAT = "Board games";
const HOST = "Maya";
// Which of the three evenings each sample friend can make. Friday and Saturday tie, so the visitor's answer decides it.
const FRIENDS = { Priya: [0, 1], Jo: [0], Sam: [1, 2] };

const styles = `
main { max-width: 560px; }
.pill { display: inline-block; font-size: 13px; padding: 4px 10px; border-radius: 999px; background: var(--soft); color: var(--muted); margin: 0 0 18px; }
.steps { font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); margin: 26px 0 10px; }
.slot { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: center; min-height: 48px; padding: 12px 14px; margin: 0 0 8px; border-radius: 10px; background: var(--soft); }
label.slot { cursor: pointer; }
.slot input { width: 20px; height: 20px; margin: 0; }
.slot .when { flex: 1; font-size: 16px; }
.slot .who { font-size: 14px; color: var(--muted); }
.slot.best { outline: 2px solid var(--text); }
.slot button { flex-basis: 100%; }
.dbtn { font: inherit; min-height: 44px; padding: 10px 16px; border-radius: 8px; border: 0; background: var(--bg); color: var(--text); cursor: pointer; text-align: center; }
.dbtn.primary { background: var(--text); color: var(--bg); }
.drow { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: center; margin: 14px 0 0; }
.link { font: inherit; background: none; border: 0; padding: 10px 0; color: var(--muted); text-decoration: underline; cursor: pointer; }
#say { min-height: 1.5em; margin: 12px 0 0; }
[hidden] { display: none !important; }
`;

export function demoPage(origin: string): string {
  const cfg = JSON.stringify({ host: HOST, friends: FRIENDS }).replace(/</g, "\\u003c");
  return `${head(origin, "/demo", "Try it: tap the times you can make · Swish", "A 20-second example of finding a time with friends. Tap the times you can make, see who else can, confirm one, then make your own link. Nothing you tap is saved or sent.", `<style>${widgetStyles}${styles}</style>`, "og-plan")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <p class="pill">Demo. Your taps stay on this device.</p>
  <h1>${WHAT}</h1>
  <p class="lede" id="lede">${HOST} put this link in the group chat. Tap every time you can make.</p>
  <noscript><p>The demo needs JavaScript. <a href="/plan/group-dinner">See how it works</a> instead.</p></noscript>
  <p class="steps" id="step"></p>
  <div id="stage"></div>
  <p id="say" role="status"></p>
  <div id="own" hidden>
    ${groupLinkWidget({ what: WHAT, ref: "demo", days: "weekend", hour: 19, minutes: 120, oneField: true, heading: "Now make yours", intro: "Just your first name. You get a real link for your group chat, free." })}
  </div>
  <div class="drow"><button class="link" id="skip">Skip to making my own</button><button class="link" id="again" hidden>Start the demo over</button></div>
  <p class="muted" style="font-size:13px">${HOST} and friends are made up. We count how many people try the demo, not who or what they tap.</p>
  ${feedbackHtml("plan", "demo", "Not for you? Tell us why")}
  <footer><a href="/">What is Swish?</a><a href="/privacy">Privacy</a></footer>
<script>
(() => {
const D = ${cfg};
const $ = (id) => document.getElementById(id);
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const k in (attrs || {})) { if (k.startsWith("on")) n[k] = attrs[k]; else n.setAttribute(k, attrs[k]); }
  for (const c of kids) n.append(c);
  return n;
}
// The next Friday, Saturday and Sunday at 7 PM where the visitor is, so the demo is never out of date.
const first = new Date();
first.setHours(19, 0, 0, 0);
first.setDate(first.getDate() + ((5 - first.getDay() + 7) % 7 || 7));
const times = [0, 1, 2].map((i) => { const t = new Date(first); t.setDate(t.getDate() + i); return t.toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); });
const now = new Date();
const today = now.getFullYear() + "-" + (now.getMonth() + 1) + "-" + now.getDate();
const fresh = () => ({ day: today, stage: "answer", picks: [], chosen: null, counted: [] });
let s = fresh();
try { const old = JSON.parse(localStorage.getItem("swish_demo")); if (old && old.day === today) s = Object.assign(s, old); } catch (e) {}
const save = () => { try { localStorage.setItem("swish_demo", JSON.stringify(s)); } catch (e) {} };
// Tells the server that some browser reached this step today: a count, nothing else.
function count(step) {
  if (s.counted.includes(step)) return;
  s.counted.push(step);
  save();
  fetch("/api/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ step }), keepalive: true }).catch(() => {});
}
const who = (i) => Object.keys(D.friends).filter((n) => D.friends[n].includes(i)).concat(s.picks.includes(i) ? ["You"] : []);
const top = () => Math.max(...times.map((t, i) => who(i).length));
const names = (i) => (who(i).length ? who(i).length + ": " + who(i).join(", ") : "no one yet");
function draw() {
  const box = $("stage");
  box.replaceChildren();
  $("again").hidden = s.stage === "answer" && !s.picks.length;
  $("own").hidden = s.stage !== "on" && !s.skipped;
  $("skip").hidden = !$("own").hidden;
  if (s.stage === "answer") {
    $("lede").textContent = D.host + " put this link in the group chat. Tap every time you can make.";
    $("step").textContent = "1 of 3 · You're a friend";
    times.forEach((t, i) => {
      const cb = el("input", { type: "checkbox", value: String(i) });
      cb.checked = s.picks.includes(i);
      const people = el("span", { class: "who" }, names(i));
      const row = el("label", { class: "slot" }, cb, el("span", { class: "when" }, t), people);
      cb.onchange = () => {
        s.picks = cb.checked ? s.picks.concat(i).sort() : s.picks.filter((x) => x !== i);
        save();
        $("say").textContent = "";
        $("again").hidden = !s.picks.length;
        people.textContent = names(i);
        mark();
      };
      box.append(row);
    });
    mark();
    box.append(el("div", { class: "drow" }, el("button", { class: "dbtn primary", id: "send", onclick: send }, "Send my times")));
  } else if (s.stage === "sent") {
    $("lede").textContent = "Your times are in. This is what " + D.host + " sees. Be " + D.host + " for a moment: confirm the time that works best.";
    $("step").textContent = "2 of 3 · Now you're the organizer";
    times.forEach((t, i) => box.append(el("div", { class: "slot" }, el("span", { class: "when" }, t), el("span", { class: "who" }, names(i)),
      el("button", { class: "dbtn" + (who(i).length === top() ? " primary" : ""), onclick: () => confirmIt(i) }, "Confirm this time"))));
    mark();
  } else {
    $("lede").textContent = "It's on. Everyone sees this on the same link, and can add it to their calendar.";
    $("step").textContent = "3 of 3 · It's on";
    box.append(el("div", { class: "slot best" }, el("strong", { class: "when" }, times[s.chosen]), el("span", { class: "who" }, "Going: " + [D.host].concat(who(s.chosen)).join(", "))));
  }
}
const mark = () => [...$("stage").querySelectorAll(".slot")].forEach((n, i) => n.classList.toggle("best", who(i).length === top()));
function send() {
  if (!s.picks.length) { $("say").textContent = "Tap at least one time first."; return; }
  s.stage = "sent"; $("say").textContent = ""; count("answered"); save(); draw(); up();
}
function confirmIt(i) { s.stage = "on"; s.chosen = i; count("confirmed"); save(); draw(); up(); }
const up = () => $("lede").scrollIntoView({ block: "center" });
$("skip").onclick = () => { s.skipped = true; save(); draw(); $("own").scrollIntoView({ block: "start" }); $("w-name").focus({ preventScroll: true }); };
$("again").onclick = () => { const c = s.counted; s = fresh(); s.counted = c; save(); draw(); up(); };
document.addEventListener("swish:link-made", () => count("made_link"));
draw();
count("opened");
})();
</script>
</main></body></html>`;
}
