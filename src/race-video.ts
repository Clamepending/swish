// /race/video: type names and get an upright video of their marble race, with sound, to post on TikTok, Shorts or Reels.
// The browser draws the race and records it (MediaRecorder), so neither the names nor the video reach us. Our address is small in the picture:
// /race/clip, which comes back here with ref=clip. Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { countJs } from "./days-off";
import { styles } from "./fair";
import { feedbackHtml } from "./feedback";
import { footer, head, ldJson, planHeaders } from "./guides";
import { escapeHtml } from "./pages";
import { RACE_JS } from "./race-js";
import { RACE_VIDEO_JS, VIDEO_MAX, VIDEO_SETS, VIDEO_TITLE_MAX } from "./race-video-js";
import { RACE_VIEW_JS } from "./race-view-js";

export const raceVideoHeaders = { ...planHeaders, "content-security-policy": `${planHeaders["content-security-policy"]}; media-src blob:` };

const FAQ: [string, string][] = [
  ["Can I post it on my channel?", "Yes, anywhere, also on a channel that earns money. The video is yours."],
  ["Is there a watermark?", "One small line with our address, at the top and at the end. It can't be taken out. That's how people find us."],
  ["Can I decide who wins?", "No. Before it records, it runs a few races and keeps the closest one, so there's something to watch. Which name wins plays no part in that. For another result, make another one."],
  ["How long is the video?", "About 20 seconds if the first one wins, about 30 if you wait for the last one. It's recorded as you watch, so making it takes as long."],
  ["What kind of file is it?", "1080 by 1920 with sound, the size for TikTok, Shorts and Reels. MP4 if your browser can make one, otherwise WebM, which YouTube takes too."],
  ["How many names?", `Up to ${VIDEO_MAX}. With more than 12, only the ones that matter have their name next to them.`],
  ["Can I put flags, emoji or letters on the marbles?", "Yes. Start a line with one, like \u{1F355} Pizza, and it goes on the marble. For letters, write AL=Alabama. Windows doesn't have flags, so there you see the letters of the country."],
  ["Do you get the names or the video?", "No. Your browser makes the video, and it stays on your device until you post it."],
];

const more = `
.f-box textarea, .f-box select { display: block; width: 100%; box-sizing: border-box; font: inherit; font-size: 16px; padding: 11px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); min-height: 46px; }
.f-box textarea { min-height: 142px; resize: vertical; }
.sets { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0 14px; } .sets button { font: inherit; font-size: 15px; padding: 8px 12px; min-height: 40px; border: 1px solid var(--line); border-radius: 999px; background: var(--bg); color: var(--text); cursor: pointer; }
#v-canvas, #v-video { display: block; width: auto; height: min(74vh, 640px); max-width: 100%; aspect-ratio: 9 / 16; border-radius: 14px; margin: 18px auto 0; background: #121214; scroll-margin-top: 8px; }
#v-canvas[hidden], #v-video[hidden] { display: none; }
.f-say { min-height: 1.4em; margin: 10px 0 0; } a.f-btn { text-decoration: none; text-align: center; }
`;

export function raceVideoPage(origin: string): string {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  return `${head(origin, "/race/video", "Marble race video maker with your names: free, online \u00b7 Swish", "Type names and get a marble race video with sound, ready for TikTok, Shorts or Reels. Free, in your browser, no account and nothing to install.", `${ldJson(faq)}\n<style>${styles}${more}</style>`, "og-race")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Marble race video maker</h1>
  <p class="lede">Type names and get a video of their race, ready for TikTok, Shorts or Reels. Free, no account.</p>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <div class="f-box" id="v-form">
    <label for="v-names">Names, one on each line</label><textarea id="v-names" autocomplete="off" spellcheck="false">${VIDEO_SETS.names[3].split(",").join("\n")}</textarea>
    <div class="sets" role="group" aria-label="Ready-made names">${Object.entries(VIDEO_SETS).map(([k, s]) => `<button type="button" data-set="${k}">${escapeHtml(s[0])}</button>`).join("")}</div>
    <label for="v-title">Headline</label><input id="v-title" autocomplete="off" maxlength="${VIDEO_TITLE_MAX}" value="${VIDEO_SETS.names[1]}">
    <label for="v-pick">How it ends</label><select id="v-pick"><option value="first">The first one wins</option><option value="last">The last one loses</option></select>
    <button class="f-btn primary big" id="v-make">Make the video</button>
  </div>
  <p class="f-say" id="v-say" role="status"></p>
  <canvas id="v-canvas" width="1080" height="1920" role="img" aria-label="What the video looks like"></canvas>
  <video id="v-video" controls playsinline hidden></video>
  <div class="f-row" id="v-done" hidden style="margin-top:14px"><a class="f-btn primary" id="v-save">Save the video</a><button class="f-btn" id="v-share" hidden>Share it</button><button class="f-btn" id="v-again">Make another one</button></div>
  <h2>Questions</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  <p style="margin-top:22px">Streaming? <a href="/race/twitch?ref=video">Let your Twitch chat race</a>. Just for your friends? <a href="/race?ref=video">Race with a link</a>. No names? <a href="/race/today?ref=video">Pick a marble in today's race</a>.</p>
  ${feedbackHtml("plan", "race-video", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
${countJs("racevideo")}
${RACE_JS}
${RACE_VIEW_JS}
${RACE_VIDEO_JS}
const $ = (id) => document.getElementById(id), canvas = $("v-canvas"), c = canvas.getContext("2d"), SETS = ${JSON.stringify(VIDEO_SETS)}, ADDRESS = "Make yours: ${escapeHtml(new URL(origin).host)}/race/clip";
let busy = false, url = "", file = null;
const say = (t) => { if ($("v-say").textContent !== t) $("v-say").textContent = t; };
let sprites = {};
const form = () => { const all = raceNames($("v-names").value, ${VIDEO_MAX}).map(videoFace), names = all.map((f) => f.label), first = $("v-pick").value === "first"; return { names, first, title: $("v-title").value.replace(/\\s+/g, " ").trim() || "Who wins?", colours: names.map((n, i) => raceColour(i)), faces: all.map((f, i) => { const k = f.face + i; return f.face ? sprites[k] = sprites[k] || videoSprite(f, raceColour(i)) : null; }) }; };
const camera = (race, d, was) => raceCamera(race, d.first, 450, was);
function preview() { if (busy) return; const d = form(); if (d.names.length < 2) return; const r = raceStart(d.names.length, 1); r.first = d.first; videoDraw(c, r, d, videoTop(r, d.first), 0, -1, ADDRESS); }
function show(done) { canvas.hidden = done; $("v-video").hidden = $("v-done").hidden = !done; $("v-form").inert = busy; }
// A short knock, higher when it's harder.
function knock(ac, out, h) { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime; o.type = "triangle"; o.frequency.value = 700 + 1500 * h; g.gain.setValueAtTime(0.09 + 0.4 * h, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.07); o.connect(g).connect(out); o.start(t); o.stop(t + 0.08); }
function tone(ac, out, hz, at, long, loud) { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.frequency.value = hz; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(loud, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0008, t + long); o.connect(g).connect(out); o.start(t); o.stop(t + long + 0.05); }
async function make() {
  const d = form(); if (busy) return;
  if (d.names.length < 2) { say("Type at least two names."); $("v-names").focus(); return; }
  const type = window.MediaRecorder && canvas.captureStream && window.AudioContext ? videoType((t) => MediaRecorder.isTypeSupported(t)) : "";
  if (!type) { say("This browser can't record a video. An up-to-date Chrome, Edge, Firefox or Safari can."); count("stopped"); return; }
  try { localStorage.setItem("swish_racevideo", JSON.stringify([$("v-names").value, $("v-title").value, $("v-pick").value])); } catch (e) {}
  // Sound has to be allowed by the tap itself, so this comes before anything that waits.
  const ac = new AudioContext(); ac.resume(); const out = ac.createMediaStreamDestination();
  // Without anything playing, the sound track sends no data at all and the recorder waits for it.
  const hush = ac.createConstantSource(), low = ac.createGain(); low.gain.value = 0; hush.connect(low).connect(out); hush.start();
  busy = true; show(false); say("Looking for a close race"); canvas.scrollIntoView({ behavior: "smooth", block: "start" });
  const until = performance.now() + 1500, best = await videoPick(d.names.length, d.first, () => crypto.getRandomValues(new Int32Array(1))[0], () => new Promise((r) => setTimeout(r)), 40, () => performance.now() > until);
  const race = raceStart(d.names.length, best.seed), all = VIDEO_IN + best.time + VIDEO_OUT; race.first = d.first; let top = videoTop(race, d.first), over = -1, began = 0, last = 0, beeps = 0, stop = false;
  videoDraw(c, race, d, top, 0, -1, ADDRESS); videoHits(race);
  const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...out.stream.getAudioTracks()]), parts = [], rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8000000, audioBitsPerSecond: 128000 });
  const end = (text) => { document.removeEventListener("visibilitychange", hidden); stream.getTracks().forEach((t) => t.stop()); ac.close(); busy = false; if (text) { show(false); say(text); preview(); count("stopped"); } };
  const hidden = () => { if (document.hidden && !stop) { stop = true; try { rec.stop(); } catch (e) {} } };
  document.addEventListener("visibilitychange", hidden);
  rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  rec.onerror = () => { if (!stop) { stop = true; end("The recording stopped. Try again."); } };
  rec.onstop = () => {
    if (!busy) return; if (stop) return end("The recording stopped because the page wasn't in front. Try again and keep it open.");
    end(""); const kind = type.split(";")[0], name = "marble-race." + (kind === "video/mp4" ? "mp4" : "webm"); file = new File(parts, name, { type: kind });
    if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(file); $("v-video").src = url; $("v-save").href = url; $("v-save").download = name;
    let can = false; try { can = !!navigator.canShare && navigator.canShare({ files: [file] }); } catch (e) {} $("v-share").hidden = !can;
    show(true); $("v-video").scrollIntoView({ block: "start" }); say("Done. " + d.names[raceStanding(race)[d.first ? 0 : race.n - 1]] + (d.first ? " wins." : " is last.") + " " + (file.size / 1048576).toFixed(1) + " MB."); count("made");
  };
  const frame = () => {
    if (stop || !busy) return;
    const t = (performance.now() - began) / 1000; let h = 0;
    while (over < 0 && race.time < t - VIDEO_IN) { race.step(); top = camera(race, d, top); h = Math.max(h, videoHits(race)); if (videoDone(race, d.first)) { over = t; [523, 659, 784, 1047].forEach((hz, i) => tone(ac, out, hz, 0.35 + i * 0.09, 0.7, 0.16)); } }
    if (h && t - last > 0.035) { knock(ac, out, h); last = t; }
    if (beeps < 4 && t >= beeps * VIDEO_IN / 3) { tone(ac, out, beeps === 3 ? 1047 : 523, 0, 0.16, 0.18); beeps++; }
    videoDraw(c, race, d, top, t, over < 0 ? -1 : t - over, ADDRESS); say("Recording. Keep this page open: " + Math.max(0, Math.ceil(all - t)) + " s left.");
    if (over >= 0 && t - over > VIDEO_OUT) { rec.stop(); return; }
    requestAnimationFrame(frame);
  };
  // Not in rec.onstart: a browser may only send that after the first picture, and the pictures would be waiting for it.
  rec.start(1000); began = performance.now(); frame();
}
$("v-make").onclick = () => make().catch(() => { busy = false; show(false); say("That didn't work. Try again."); count("stopped"); });
$("v-again").onclick = () => { count("again"); $("v-video").pause(); make().catch(() => { busy = false; show(false); say("That didn't work. Try again."); }); };
$("v-save").onclick = () => count("saved");
$("v-share").onclick = async () => { try { await navigator.share({ files: [file] }); count("shared"); } catch (e) {} };
const fill = (k) => { const s = SETS[k]; $("v-names").value = s[3].split(",").join("\\n"); $("v-title").value = s[$("v-pick").value === "first" ? 1 : 2]; preview(); };
document.querySelectorAll("[data-set]").forEach((b) => { b.onclick = () => fill(b.dataset.set); });
$("v-pick").addEventListener("input", () => { $("v-title").value = videoTitle(SETS, $("v-title").value, $("v-pick").value === "first"); });
["v-names", "v-title", "v-pick"].forEach((id) => $(id).addEventListener("input", preview));
try { const was = JSON.parse(localStorage.getItem("swish_racevideo") || "null"); if (was) { $("v-names").value = was[0]; $("v-title").value = was[1]; $("v-pick").value = was[2]; } } catch (e) {}
// A link can open with a set filled in: /race/video?set=countries
const want = new URLSearchParams(location.search).get("set"); if (want && Object.prototype.hasOwnProperty.call(SETS, want)) fill(want); else preview();
count("home");
})();
</script>
</main></body></html>`;
}
