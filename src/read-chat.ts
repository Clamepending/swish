// Reads a pasted group chat ("tues after 6 works", "not thursday", "I'm out till the 9th") and works out who can do which day. It
// runs in the browser, inside the page (src/everyone-free.ts), so the chat never reaches us. Plain rules: what they can't tell is
// returned as unsure, never guessed. No imports: tests run it as it is.
//
// readChat(text, now) -> { people, named, options: [{ start, can, cant, maybe }], unsure: [{ name, text }] }, best option first.
// A name is "" when the chat has none; then each line counts as a person and "says" is used instead.
export const READ_CHAT_JS = String.raw`function readChat(text, now) {
  const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"], MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], M = "(" + MONTHS.join("|") + ")[a-z]*\\.?";
  const at = (n, h) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, Math.floor(h || 0), Math.round(((h || 0) % 1) * 60));
  const today = now.getDay(), sunday = (7 - today) % 7; // days from now to the end of this week
  const DAY = "(?:sun(?:days?)?|mon(?:days?)?|tue(?:s|sdays?)?|wed(?:s|nesdays?)?|thu(?:r|rs|rsdays?)?|fri(?:days?)?|sat(?:urdays?)?)";
  const HOUR = "(noon|midday|midnight|work|lunch|\\d{1,2}(?:[:.]\\d{2})?\\s*(?:[ap]\\.?m\\b\\.?)?)(?:\\s*-?ish\\b)?";
  const DAYISH = new RegExp("\\b(?:today|tonight|tomorrow|weekend|" + DAY + ")\\b", "i");

  // ---------- who said what ----------
  const STAMP = /^[\u200e\u200f]?\[?\d{1,4}[\/.-]\d{1,2}[\/.-]\d{1,4},?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\s*(?:[ap]\.?m\.?)?\]?\s*(?:-\s*)?/i;
  const HEAD = /^(.{1,30}?)\s*(?:[\u2014\u2013\u2022|-]\s*)?(?:\[|\()?(?:(?:today|yesterday)(?:\s+at)?\s+|\d{1,2}\/\d{1,2}\/\d{2,4},?\s+)?\d{1,2}:\d{2}\s*(?:[ap]m)?(?:\]|\))?$/i;
  const NOTNAME = /\b(?:at|about|after|before|by|from|till?|until|or|and|maybe|around|say|free|can|works?|when|where|ps|edit|note|also|update|time|date|place|plan|options?|https?)\b|\d/i;
  const isName = (n) => /^[~@]?\p{L}/u.test(n) && !NOTNAME.test(n) && !DAYISH.test(n) && n.split(/\s+/).length <= 3;
  const said = [];
  let who = null;
  for (const raw of text.slice(0, 100000).split(/\r?\n/)) {
    const stamped = STAMP.test(raw.trim()), line = raw.trim().replace(STAMP, "").replace(/[\u200e\u200f]/g, "").slice(0, 600).trim();
    if (!line || /^<.*omitted>$|end-to-end encrypted|^(?:image|video|sticker|gif|audio) omitted$/i.test(line)) continue;
    const m = line.match(/^([^:]{1,30}):(\s*)(.+)$/), h = line.match(HEAD);
    if (m && (stamped || (isName(m[1].trim()) && (m[2] || !/^\d/.test(m[3]))))) { who = m[1].trim().replace(/^[~@]\s*/, ""); said.push({ name: who, text: m[3] }); }
    else if (h && isName(h[1].trim())) who = h[1].trim();
    else if (!stamped) said.push({ name: who, text: line });
  }
  const named = said.some((s) => s.name);
  let mine = 0;
  const people = new Map(), unsure = [];
  const person = (s) => {
    const id = s.name ? s.name.toLowerCase() : "line " + mine++;
    if (!people.has(id)) people.set(id, { name: s.name || "", says: s.text.slice(0, 80), days: new Map(), any: [] });
    return people.get(id);
  };

  // ---------- days and times ----------
  const weekday = (w, next) => { const n = (DAYS.indexOf(w.toLowerCase().slice(0, 3)) - today + 7) % 7; return next ? sunday + 1 + (DAYS.indexOf(w.toLowerCase().slice(0, 3)) + 6) % 7 : n || 7; };
  const date = (d, month) => {
    for (let i = 0; i < 13; i++) {
      const x = new Date(now.getFullYear(), month === null ? now.getMonth() + i : MONTHS.indexOf(month.toLowerCase().slice(0, 3)) + i * 12, d);
      const n = Math.round((Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
      if (x.getDate() === d && n >= 0) return n < 200 ? n : null;
    }
    return null;
  };
  const span = (a, b) => { const out = []; for (let i = a; i <= b && out.length < 60; i++) out.push(i); return out; };
  // The days a piece of text is about, and the text without them. wide: "any day", "next week": fits days others name, isn't a proposal.
  function days(t) {
    const out = [], next = /\bnext week\b/i.test(t);
    let wide = null;
    const take = (re, f) => { t = t.replace(re, (...a) => { const r = f(...a); if (r === null) return " "; out.push(...r); return " \u0002 "; }); };
    const one = (n) => (n === null ? null : [n]), num = (d) => Number(d);
    const range = (a, b) => (a === null || b === null ? null : span(a, b < a ? b + 7 : b));
    take(new RegExp("\\b(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:-|to|until|till)\\s*(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)(?:\\s+(?:of\\s+)?" + M + ")?", "gi"), (_, a, b, m) => { const x = date(num(a), m || null), y = date(num(b), m || null); return x === null || y === null || y < x ? null : span(x, y); });
    take(new RegExp("\\b" + M + "\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?![:.]\\d)", "gi"), (_, m, d) => one(date(num(d), m)));
    take(new RegExp("\\b(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?!may\\s+[a-z])" + M + "(?![a-z])", "gi"), (_, d, m) => one(date(num(d), m)));
    take(/\b(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b/gi, (_, d) => one(date(num(d), null)));
    take(new RegExp("\\b(" + DAY + ")\\s*(?:-|\u2013|to|thru|through)\\s*(" + DAY + ")\\b", "gi"), (_, a, b) => range(next ? weekday(a, next) : weekday(a) % 7, weekday(b, next)));
    // "Thursday the 7th" says the same day twice.
    const dated = out.length > 0;
    t = t.replace(new RegExp("\\b(?:next\\s+|this\\s+)?(" + DAY + ")\\b", "gi"), (_, d) => { const n = weekday(d, next); if (!(dated && out.some((o) => (o - n) % 7 === 0))) out.push(n); return " \u0002 "; });
    take(/\b(?:today|tonight)\b/gi, () => [0]);
    take(/\b(?:tomorrow|tmrw|tmr|tomoz)\b/gi, () => [1]);
    take(/\b(?:this |the |next )?weekend\b/gi, (w) => { const s = (6 - today + 7) % 7, n = /next/i.test(w) && s < 6 ? s + 7 : s; return today === 0 && !/next/i.test(w) ? [0] : [n, n + 1]; });
    if (!out.length) {
      if (/\bnext week\b/i.test(t)) wide = span(sunday + 1, sunday + 7);
      else if (/\b(?:this|all) week\b/i.test(t)) wide = span(0, sunday);
      else if (/\b(?:any ?day|every ?day|any ?time|whenever|any (?:of|evening|night|time)|all of (?:them|those)|both|either|i'?m (?:easy|flexible)|flexible)\b/i.test(t)) wide = span(0, 60);
      else if (/\bweek ?(?:days?|nights?)\b|\bduring the week\b/i.test(t)) wide = span(0, 60).filter((n) => ![0, 6].includes((today + n) % 7));
      if (wide) t = t.replace(/\b(?:(?:next|this|all) week|any ?(?:day|time)|every ?day|whenever)\b/gi, " \u0002 ");
    }
    return { days: [...new Set(out)], wide, rest: t.replace(/\b(?:next|this) week\b/gi, " ") };
  }
  function hour(s, t) {
    const w = s.toLowerCase().trim();
    if (w === "noon" || w === "midday" || w === "lunch") return 12;
    if (w === "midnight") return 24;
    if (w === "work") return 18;
    const m = w.match(/^(\d{1,2})(?:[:.](\d{2}))?\s*([ap])?/), h = Number(m[1]), min = Number(m[2] || 0) / 60;
    if (h > 24 || min >= 1) return null;
    if (m[3]) return (h % 12) + (m[3] === "p" ? 12 : 0) + min;
    return (h > 0 && h < 12 && !(h > 6 && /\bmornings?\b|\ba\.?m\b|\bbreakfast\b/i.test(t)) ? h + 12 : h) + min;
  }
  // When on those days: { from, to, at }. no: the words say "can't", which turns "till 7" and "after 5" around.
  function times(t, no) {
    const w = {};
    let m, turned = false, found = false;
    const get = (re) => { m = t.match(new RegExp(re, "i")); return m; }, set = (k, v) => { if (v !== null) { w[k] = v; found = true; } };
    if (get("\\b(?:between|from)?\\s*" + HOUR + "\\s*(?:-|\u2013|to|and|till|until)\\s*" + HOUR) && !/\blunch|work/i.test(m[0])) { const b = hour(m[2], t); let a = hour(m[1], t); if (a !== null && b !== null && a > b && a >= 12) a -= 12; if (!no) { set("from", a); set("to", b); } else return { unclear: true }; }
    else {
      if (get("\\b(?:after|from|past|later than|anytime from|starting(?: at)?|not before)\\s+(?:about\\s+|around\\s+)?" + HOUR)) { if (no && !/not before/i.test(m[0])) { set("to", hour(m[1], t)); turned = true; } else { set("from", hour(m[1], t)); if (/not before/i.test(m[0])) turned = true; } }
      if (get("\\b(?:before|until?|till?|by)\\s+(?:about\\s+|around\\s+)?" + HOUR) && !/not before/i.test(t)) { if (no) { set("from", hour(m[1], t)); turned = true; } else set("to", hour(m[1], t)); }
      if (!found && get("(?:\\b(?:at|around|about|say|for)\\s+|\u0002\\s*(?:at\\s+)?|^\\s*|@\\s*)" + HOUR + "(?!\\s*(?:people|of us|min|h(?:ou)?rs?|days|weeks|\\/|\\d))") && !/lunch|work/i.test(m[1])) set("at", hour(m[1], t));
      if (!found && get("\\b(\\d{1,2}(?:[:.]\\d{2})?\\s*[ap]\\.?m)\\b")) set("at", hour(m[1], t));
    }
    if (!found) {
      if (/\bmornings?\b|\bbreakfast\b|\bbrunch\b/i.test(t)) { set("from", /brunch/i.test(t) ? 11 : 9); set("to", 13); }
      else if (/\bafternoons?\b/i.test(t)) { set("from", 13); set("to", 18); }
      else if (/\blunch(?:time)?\b/i.test(t)) { set("from", 12); set("to", 15); }
      else if (/\b(?:evenings?|nights?|tonight|dinner|weeknights?)\b/i.test(t)) set("from", 18);
      if (found && no) return { unclear: true }; // "not in the morning" leaves the rest of the day open
    }
    return Object.assign(w, { turned, found });
  }

  // ---------- yes, no or maybe ----------
  const MAYBE = /\b(?:maybe|might|not (?:100% |totally |really )?(?:sure|certain)|unsure|dunno|probably|prob|possibly|perhaps|think|should be|depends?|depending|if|unless|hopefully|tbc|check|tentative(?:ly)?|could be|ish\?)\b/i;
  const NO = /\b(?:can ?not|can[\u2019']?t|couldn[\u2019']?t|won[\u2019']?t|not|no|nope|never|busy|away|out|unavailable|bad|booked|travell?ing|working|clash(?:es)?|conflicts?|impossible|doesn[\u2019']?t|don[\u2019']?t|isn[\u2019']?t|sucks|taken|plans|i work|i have|i[\u2019']?ve got|got (?:a|my|the)|have (?:a|my|the)|skip|terrible|awful|rubbish|dead)\b|\u274c|\ud83d\udc4e/i;
  const YES = /\b(?:works?|good|great|fine|ok(?:ay)?|k|free|can|could|yes|ye[ps]|yeah|yup|ya|sure|perfect|available|around|open|happy|prefer|best|better|easy|love|in|down|suits?|ideal|only|let[\u2019']?s|how about|what about|cool|same|doable|flexible|me too)\b|\+1|\u2705|\ud83d\udc4d|\ud83d\ude4c/i;
  const tidy = (t) => t.replace(/\u2019/g, "'")
    .replace(/\b(?:not bad|no (?:problem|worries|issue|preference|plans)|not a problem|can'?t complain|don'?t mind|do not mind|why not)\b/gi, " fine ").replace(/\b(?:can'?t wait|no rush|if not|not (?:just|only)|got it|or not|no way to)\b/gi, " ")
    .replace(/\b(?:eat|go|hang|going|eating|hanging|dinner|night|find|work(?:ed)?|sort(?:ed)?|figure) out\b/gi, " ").replace(/\b(?:i'?m|am) (?:in|free) (?:all|any)/gi, " free any")
    .replace(/,?\s*\b(?:except(?: for)?|apart from|other than|besides)\b/gi, ", \u0001 ").replace(/\b(any ?(?:day|time|thing)|every ?day|whenever|all week|anything)\b([^,.;!?]{0,20}?),?\s+but\b/gi, "$1$2, \u0001 ");

  // "tuesday yes wednesday no" is two answers.
  const apart = new RegExp("(\\b" + DAY + "\\s+(?:is\\s+)?(?:yes|no|yep|nope|ok|good|bad|works|fine))\\s+(?=" + DAY + "\\b)", "gi");
  let lately = []; // the days last talked about, for "works for me"
  for (const s of said) {
    const p = person(s), parts = tidy(s.text).replace(apart, "$1, ").split(/([,;!?]+|\.(?!\d)|\bbut\b|\bthough\b|\bhowever\b|\n)/i), pieces = [];
    for (let i = 0; i < parts.length; i += 2) if (parts[i].trim()) pieces.push({ t: parts[i], asks: /\?/.test(parts[i + 1] || "") });
    // First each piece alone. A piece that only names days takes its yes or no from the pieces beside it.
    const read = pieces.map(({ t, asks }) => {
      const d = days(t), other = t.includes("\u0001"), maybe = MAYBE.test(d.rest), no = !maybe && NO.test(d.rest), w = times(d.rest, no);
      const words = (d.rest.replace(new RegExp(HOUR, "gi"), " ").match(/\p{L}{2,}/gu) || []).filter((x) => !/^(?:or|and|on|at|the|for|me|in|after|before|from|until|till|am|pm|ish|evenings?|mornings?|nights?|afternoons?|lunch|dinner|then|also|both|next|this|week|between|to|by|around|about|say)$/i.test(x)).length;
      const say = other ? "other" : maybe ? "maybe" : no && !w.turned ? "no" : YES.test(d.rest) || w.turned || (asks && d.days.length && words < 4) ? "yes" : null;
      return { t, d, w, say, bare: say === null && words === 0, words, asks, cantUntil: no && /\b(?:until?|till?|til)\s*(?:about\s+)?\u0002/i.test(d.rest) };
    });
    let last = null;
    read.forEach((r, i) => {
      if (r.say === "other") r.say = last === "no" ? "yes" : "no";
      else if (r.bare) {
        const next = (read.slice(i + 1).find((x) => !x.bare) || {}).say || null, prev = r.w.found ? null : last;
        r.say = prev && next && prev !== next && next !== "other" && !/^\s*(?:or|and)\b/i.test(r.t) ? "maybe" : prev || (next === "other" ? null : next) || "yes";
      }
      if (r.say && (r.d.days.length || r.d.wide || !r.words)) last = r.say; else if (r.say) last = last || r.say;
    });
    const spoke = [];
    read.forEach((r, i) => {
      let on = r.d.days, wide = r.d.wide;
      const mark = (n, v) => p.days.set(n, v), w = { from: r.w.from, to: r.w.to, at: r.w.at };
      if (r.cantUntil && on.length) { span(0, on[on.length - 1] - 1).forEach((n) => mark(n, { say: "no" })); return; }
      if (!on.length && (/\b(?:who|when|what|which|anyone|anybody)\b/i.test(r.t) || (!r.w.found && /\b(?:everyone|everybody|we|us|shall)\b/i.test(r.t)))) return; // asking, not answering
      if (!on.length && !wide) {
        // "after 6 is best" goes with the days just named, "works for me" with the one day everyone is talking about.
        if (!r.say || (r.words > 5 && !r.w.found)) return;
        const own = spoke.filter((n) => { const v = p.days.get(n); return v && v.say === "yes" && v.from === undefined && v.at === undefined && v.to === undefined; });
        if (r.w.found && own.length && r.say === "yes") { own.forEach((n) => mark(n, Object.assign({ say: "yes" }, w))); return; }
        if (spoke.length || read.slice(i + 1).some((x) => x.d.days.length || x.d.wide)) return;
        if (lately.length !== 1) { if (lately.length && (r.w.found || r.words < 4)) unsure.push({ name: p.name, text: s.text.slice(0, 120) }); return; }
        on = lately;
      }
      if (!r.say || r.w.unclear) { unsure.push({ name: p.name, text: s.text.slice(0, 120) }); return; }
      if (wide) p.any.push(Object.assign({ say: r.say, on: wide }, w));
      else on.forEach((n) => { mark(n, r.say === "no" ? { say: "no" } : Object.assign({ say: r.say }, w)); spoke.push(n); });
    });
    const named = [...new Set(read.filter((r) => r.say === "yes" || r.asks).flatMap((r) => r.d.days))];
    if (named.length) lately = named;
  }

  // ---------- the days still alive ----------
  const all = [...people.values()], of = (p, n) => p.days.get(n) || p.any.filter((a) => a.on.includes(n)).pop() || null;
  let alive = [...new Set(all.flatMap((p) => [...p.days].filter(([, v]) => v.say === "yes").map(([n]) => n)))];
  if (!alive.length) { const open = all.flatMap((p) => p.any.filter((a) => a.say === "yes").flatMap((a) => a.on)); alive = [...new Set(open)].filter((n) => n > 0 && n < 15).sort((a, b) => a - b).slice(0, 5); }
  const talked = all.flatMap((p) => [...p.days.values(), ...p.any]).flatMap((v) => (v.at !== undefined ? [v.at] : []));
  const usual = talked.length ? talked.sort((a, b) => talked.filter((x) => x === b).length - talked.filter((x) => x === a).length)[0] : 19;
  const fits = (v, h) => (v.from === undefined || h >= v.from) && (v.to === undefined || h + 1 <= v.to) && (v.at === undefined || (h >= v.at && h <= v.at + 1));
  const options = alive.map((n) => {
    const v = all.map((p) => [p, of(p, n)]).filter(([, x]) => x), yes = v.filter(([, x]) => x.say === "yes");
    const hours = [...new Set([usual, ...yes.map(([, x]) => x.at), ...yes.map(([, x]) => x.from), ...yes.map(([, x]) => (x.to === undefined ? undefined : x.to - 1)), 19])].filter((h) => h !== undefined && h >= 6 && h < 24 && at(n, h) > now);
    if (!hours.length) return null;
    const count = (h) => yes.filter(([, x]) => fits(x, h)).length, h = hours.reduce((a, b) => (count(b) > count(a) ? b : a));
    const names = (list) => list.map(([p]) => ({ name: p.name, says: p.says }));
    return { n, start: at(n, h), can: names(yes.filter(([, x]) => fits(x, h))), cant: names(v.filter(([, x]) => x.say === "no" || (x.say === "yes" && !fits(x, h)))), maybe: names(v.filter(([, x]) => x.say === "maybe")) };
  }).filter((o) => o && o.can.length);
  const score = (o) => o.can.length + o.maybe.length / 2 - o.cant.length;
  options.sort((a, b) => score(b) - score(a) || a.cant.length - b.cant.length || a.n - b.n);
  return { people: all.filter((p) => p.name || p.days.size || p.any.length).length, named, options, unsure: unsure.filter((u, i) => unsure.findIndex((x) => x.text === u.text && x.name === u.name) === i) };
}`;
