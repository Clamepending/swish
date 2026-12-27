// Reads Twitch chat for /race/live, as a page script (no backticks). The browser talks to Twitch itself, without a login, which can only read.
// Tested on its own (test/race-live.test.mjs).
export const CHAT_MAX = 200;
export const RACE_CHAT_JS = `// One line of chat: { type: "say", id, name, text, boss } for a message, "gone" for somebody timed out or banned (no id: everybody), "ping", "again" when Twitch wants a new connection, "in" once we're in the channel.
function chatLine(line) {
  const m = /^(?:@(\\S+) )?(?::(\\S+) )?(\\S+) ?(.*)$/.exec(line); if (!m) return null;
  const tags = {}; (m[1] || "").split(";").forEach((t) => { const k = t.indexOf("="); if (k > 0) tags[t.slice(0, k)] = t.slice(k + 1).replace(/\\\\s/g, " ").replace(/\\\\:/g, ";").replace(/\\\\\\\\/g, "\\\\"); });
  const at = m[4].indexOf(" :"), text = at < 0 ? "" : m[4].slice(at + 2), nick = (m[2] || "").split("!")[0];
  if (m[3] === "PING") return { type: "ping", text: m[4] };
  if (m[3] === "RECONNECT") return { type: "again" };
  if (m[3] === "366") return { type: "in" };
  if (m[3] === "CLEARCHAT") return { type: "gone", id: tags["target-user-id"] || "" };
  if (m[3] !== "PRIVMSG" || !nick) return null;
  return { type: "say", id: tags["user-id"] || nick, name: (tags["display-name"] || nick).trim().slice(0, 25) || nick, text: text.trim(), boss: tags.mod === "1" || /(^|,)broadcaster\\//.test(tags.badges || "") };
}
// "https://www.twitch.tv/Name?x", "@Name" or "Name" all become "name". Anything else is "".
function chatChannel(text) { const m = /^(?:(?:https?:\\/\\/)?(?:www\\.|m\\.)?twitch\\.tv\\/|@|#)?([a-z0-9_]{3,25})(?:[\\/?#].*)?$/i.exec(String(text).trim()); return m ? m[1].toLowerCase() : ""; }
// The word viewers type: one word, "!race" unless they want another.
function chatWord(text) { const w = String(text).trim().split(/\\s+/)[0].toLowerCase().slice(0, 20); return /^[!a-z0-9_-]+$/.test(w) ? w : "!race"; }
// Everyone who's in the next race. add() says whether somebody is new.
function chatList(max) {
  const people = [];
  return { people, add(id, name) { if (people.length >= max || people.some((p) => p.id === id)) return false; people.push({ id, name }); return true; }, remove(id) { if (!id) { people.length = 0; return; } const i = people.findIndex((p) => p.id === id); if (i >= 0) people.splice(i, 1); }, clear() { people.length = 0; } };
}
// Stays connected: tells(line) gets every line above, state("in" or "out") how it's going. A new try after 1, 2, 4 ... 30 seconds.
function chatConnect(channel, tells, state) {
  let wait = 1000, ws = null, quiet = 0;
  const open = () => {
    let over = false; const again = () => { if (over) return; over = true; clearInterval(quiet); state("out"); try { ws.close(); } catch (e) {} setTimeout(open, wait); wait = Math.min(30000, wait * 2); };
    try { ws = new WebSocket("wss://irc-ws.chat.twitch.tv:443"); } catch (e) { return again(); }
    let heard = Date.now(), asked = false;
    ws.onopen = () => { ws.send("CAP REQ :twitch.tv/tags twitch.tv/commands"); ws.send("NICK justinfan" + (10000 + Math.floor(Math.random() * 80000))); ws.send("JOIN #" + channel); };
    ws.onmessage = (e) => { heard = Date.now(); asked = false; for (const raw of String(e.data).split("\\r\\n")) { const l = raw && chatLine(raw); if (!l) continue; if (l.type === "ping") ws.send("PONG " + l.text); else if (l.type === "again") again(); else if (l.type === "in") { wait = 1000; state("in"); } else tells(l); } };
    ws.onclose = again; ws.onerror = again;
    // Twitch asks every 5 minutes or so. If nothing comes for that long, the line is dead even if the browser hasn't noticed.
    quiet = setInterval(() => { if (Date.now() - heard > 330000) again(); else if (Date.now() - heard > 300000 && !asked && ws.readyState === 1) { asked = true; ws.send("PING :swish"); } }, 10000);
  };
  open();
}`;
