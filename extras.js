// Shared by the PC screen and the phone app (phone-app/extras.js is a copy of public/extras.js):
//  1. the little window's picture, map and forecast for the thing you asked about
//  2. Jarvis's own remarks: one in every three or four replies
(() => {
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(Boolean)); return n; };
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const cyrillic = (t) => /[а-яё]/i.test(t);
  const plain = (t) => t.trim().replace(/^(hey |ok |okay )?(jarvis|jervis|javis|джарвис)[,.!]?\s*/i, "").replace(/[\s.!?]+$/, "").trim();

  // ---------------- What is the question about? ----------------
  const ASKS = [
    [/^(?:show me |open |give me )?(?:a |the )?maps? of (.+)$/i, true],
    [/^(?:and )?where(?:'s| is| are| was)\s+(.+?)(?: located)?$/i, true],
    [/^(?:где находится|где находятся|где|покажи на карте)\s+(.+)$/i, true],
    [/^(?:show me |find |give me )(?:some |a |the )?(?:pictures?|photos?|images?|pics?) of (.+)$/i],
    [/^(?:can you |could you |please )?tell me (?:something |everything |a bit |more )?about (.+)$/i],
    [/^(?:who|what)(?:'s| is| are| was| were)\s+(.+)$/i],
    [/^how (?:tall|old|big|high|long|heavy|deep|large|fast|far(?: away)?) (?:is|are|was|were)\s+(.+)$/i],
    [/^show me (.+)$/i],
    [/^(?:кто|что) так(?:ой|ая|ое|ие)\s+(.+)$/i],
    [/^расскажи(?: мне)? (?:о|об|про)\s+(.+)$/i],
    [/^покажи(?: мне)?(?: фото| картинк[уи])?\s+(.+)$/i],
  ];
  // Questions about the user, the moment or a sum have no picture to show.
  const NOT_A_THING = /\b(my|mine|your|yours|you|me|i|i'm|this|that|these|those|it|we|our|here|there|he|she|they|him|her|his|their|today|tonight|tomorrow|yesterday|now|wrong|happening|going|difference|best|better|way|time|date|weather|forecast|news|headlines|score|price|cost|joke|jokes|unread|messages?|emails?|battery|screen|plus|minus|times|divided|percent|else|nearest|closest)\b|(?:^|\s)(мой|моя|мои|моё|ты|я|это|этот|сегодня|завтра|погод|новост|время)/i;
  function subjectOf(text) {
    const t = plain(String(text ?? ""));
    for (const [re, map] of ASKS) {
      const m = t.match(re);
      if (!m) continue;
      const subject = m[1].replace(/^(a|an|the)\s+/i, "").trim();
      if (subject.length < 2 || subject.split(/\s+/).length > 6 || NOT_A_THING.test(subject) || /^(new|up|next|on|for dinner|love|life)$/i.test(subject) || !/\p{L}{2}/u.test(subject)) return null;
      return { subject, map: Boolean(map) };
    }
    return null;
  }

  // ---------------- Look it up (Wikipedia: free, no key) ----------------
  const stems = (t) => t.toLowerCase().replace(/ё/g, "е").match(/[\p{L}\d]{3,}/gu)?.filter((w) => !/^(the|and|for|from|with)$/.test(w)).map((w) => w.slice(0, w.length > 5 ? 5 : 4)) ?? [];
  // Wikipedia always finds something, so only keep a page whose title really is what was asked.
  function fits(subject, title) {
    const want = stems(subject), got = stems(title.replace(/\(.*\)/, ""));
    const initials = title.match(/\b[\p{Lu}]/gu)?.join("") ?? "";
    if (title.toLowerCase().startsWith(subject.toLowerCase()) || (subject.length > 1 && initials.startsWith(subject.toUpperCase()))) return true;
    return want.length > 0 && want.filter((w) => got.some((g) => g.startsWith(w) || w.startsWith(g))).length / want.length > 0.5;
  }
  // hint: what is known about it ("Programming language from 1995"), so that Java isn't shown as an island.
  async function lookUp(subject, hint = "") {
    const lang = cyrillic(subject) ? "ru" : "en";
    const q = new URLSearchParams({
      action: "query", format: "json", formatversion: "2", origin: "*", generator: "search", gsrsearch: subject, gsrlimit: "4", redirects: "1",
      prop: "extracts|pageimages|description|coordinates|pageprops", exintro: "1", explaintext: "1", exsentences: "2", exlimit: "max",
      piprop: "thumbnail", pithumbsize: "640", pilimit: "max", coprop: "type|dim", colimit: "max", ppprop: "disambiguation",
    });
    const r = await fetch(`https://${lang}.wikipedia.org/w/api.php?${q}`, { signal: AbortSignal.timeout(7000) });
    if (!r.ok) return null;
    const pages = ((await r.json()).query?.pages ?? []).sort((a, b) => (a.index ?? 9) - (b.index ?? 9));
    const good = pages.filter((x) => x.pageprops?.disambiguation === undefined && fits(subject, x.title)), known = [...new Set(stems(hint))];
    const score = (x) => { const about = stems(`${x.title} ${x.description ?? ""} ${x.extract ?? ""}`); return known.filter((w) => about.some((g) => g.startsWith(w) || w.startsWith(g))).length + (x.title.replace(/\s*\(.*\)/, "").toLowerCase() === subject.toLowerCase() ? 1 : 0); };
    const p = hint ? good.reduce((best, x) => (!best || score(x) > score(best) ? x : best), null) : good[0];
    if (!p) return null;
    const c = p.coordinates?.[0];
    const image = p.thumbnail?.source;
    return {
      title: p.title,
      description: p.description ?? "",
      text: p.extract ?? "",
      image: /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(image ?? "") ? image : null,
      url: `https://${lang}.wikipedia.org/?curid=${Number(p.pageid)}`,
      at: c && Number.isFinite(c.lat) && Number.isFinite(c.lon) ? { lat: c.lat, lon: c.lon, dim: Number(c.dim) || 20000 } : null,
    };
  }
  function mapFrame({ lat, lon, dim }) {
    const half = Math.min(20, Math.max(0.006, dim / 111000));
    const box = [lon - half * 1.5, lat - half, lon + half * 1.5, lat + half].map((n) => n.toFixed(4)).join(",");
    return el("iframe", { className: "x-map", title: "Map", loading: "lazy", src: `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(box)}&layer=mapnik&marker=${lat.toFixed(5)}%2C${lon.toFixed(5)}` });
  }

  // Starts looking at once and returns a box that fills itself in; null when there's nothing to picture.
  function lookBox(text) {
    const about = subjectOf(text);
    if (!about) return null;
    const box = el("div", { className: "x-look", hidden: true });
    box.ready = lookUp(about.subject).then((d) => {
      if (!d || (!d.image && !d.at && !d.text)) return null;
      const more = el("div", { className: "x-links" }, el("a", { href: d.url, target: "_blank", rel: "noopener noreferrer", textContent: "Wikipedia ↗" }));
      const map = d.at && el("button", { type: "button", textContent: "Map", onclick: () => (map.remove(), more.before(mapFrame(d.at))) });
      if (map && !about.map) more.prepend(map);
      const img = d.image && el("img", { src: d.image, alt: d.title, onerror: () => img.remove() });
      box.append(...[img, el("div", { className: "x-name", textContent: d.title }), d.description && el("div", { className: "x-desc", textContent: d.description }), about.map && d.at && mapFrame(d.at), more].filter(Boolean));
      box.hidden = false;
      return d;
    }).catch(() => null); // no internet or no page: the answer still shows
    return box;
  }

  // ---------------- Three-day forecast strip ----------------
  const glyph = (c) => (c <= 1 ? "☀" : c === 2 ? "⛅" : c === 3 ? "☁" : c < 50 ? "≋" : (c >= 71 && c <= 77) || c === 85 || c === 86 ? "❄" : c >= 95 ? "⚡" : "☂");
  function forecast(days) {
    const list = (days ?? []).filter((d) => Number.isFinite(d.max) && Number.isFinite(d.min));
    if (!list.length) return null;
    return el("div", { className: "x-days" }, ...list.map((d, i) => el("div", {},
      el("small", { textContent: i === 0 ? "Today" : i === 1 ? "Tomorrow" : new Date(`${d.date}T12:00`).toLocaleDateString("en-GB", { weekday: "short" }) }),
      el("i", { textContent: glyph(d.code) + "\uFE0E" }),
      el("b", { textContent: `${Math.round(d.max)}° / ${Math.round(d.min)}°` }),
      Number.isFinite(d.rain) && el("small", { textContent: `${d.rain}% wet` }))));
  }

  // ---------------- Where a looked-up answer came from ----------------
  function sources(list) {
    const ok = (list ?? []).filter((s) => /^https?:\/\//.test(s.url)).slice(0, 4);
    if (!ok.length) return null;
    return el("div", { className: "x-sources" }, el("small", { textContent: "Sources" }), ...ok.map((s) => el("a", { href: s.url, target: "_blank", rel: "noopener noreferrer", textContent: `${s.title || new URL(s.url).hostname}${s.source ? ` · ${s.source}` : ""}` })));
  }

  // ---------------- Remarks: one in every three or four replies ----------------
  const SERIOUS = /\b(died|dead|death|dying|die|dies|killed|kill|funeral|suicid\w*|hospital|cancer|sick|ill|pain|hurts?|injur\w*|emergency|ambulance|depress\w*|sad|crying|lonely|scared|afraid|anxious|divorce|broke up|abuse\w*|attack\w*|war|police|accident|victims?|grief|miss (him|her|them))\b|умер|смерт|погиб|похорон|суицид|боль|груст|скорую|войн|авари|страшно/i;
  const JOKE_ASKED = /\b(jokes?|make me laugh|something funny|cheer me up)\b|шутк|анекдот/i;
  const QUIPS = {
    weather: (r) => {
      const n = Number(r.match(/-?\d+(?=°)/)?.[0]);
      if (/thunder/.test(r)) return ["I'd stay in, sir. I'm made of electricity and even I find it excessive.", "Do avoid standing under trees, sir. Or holding golf clubs. Or being tall."];
      if (/snow/.test(r)) return ["Do wear a hat, sir. I can restart a computer, not a pair of ears.", "I recommend boots, sir. Dignity rarely survives ice."];
      if (/rain|drizzle|shower/.test(r)) return ["An umbrella, sir. It's the one gadget you own that never needs an update.", "Lovely weather, sir, if one happens to be a duck."];
      if (n <= 3) return ["A coat would be wise, sir. Looking good is no defence against frostbite.", "I'd offer to warm the suit up, sir, but we appear not to have one yet."];
      if (n >= 27) return ["Planning a desert getaway, sir? I'd pack sunscreen, and rather lower expectations of the camel.", "I'd suggest shade, sir. My processors have cooling. You have a T-shirt."];
      return ["Perfectly pleasant, sir. I'd join you, but I'm rather attached to the wall socket.", "Going outside, sir? How adventurous. I'll alert the furniture that you'll be away."];
    },
    time: () => {
      const h = new Date().getHours();
      if (h < 5) return ["I hear some people sleep at this hour, sir. A fascinating custom.", "May I suggest bed, sir? I'll keep the electricity company."];
      if (h < 11) return ["Up already, sir? I'll mark the occasion in the records.", "Plenty of day left to put things off in, sir."];
      if (h >= 22) return ["Shall I pretend I didn't notice how late it is, sir?", "Tomorrow-you has asked me to mention the time, sir. They sounded tired."];
      return ["Time flies, sir. I merely count it.", "I could tell you to the millisecond, sir, but I've been told it's showing off."];
    },
    // Only where the line fits what was opened; otherwise he keeps quiet.
    apps: (r, q) => /roblox|steam|minecraft|fortnite|game/i.test(q) ? ["Purely for research, I'm sure, sir.", "I shall tell anyone who asks that you're working, sir."] : [],
    sites: (r, q) => /ozon|wildberries|amazon|avito|aliexpress|market/i.test(q) ? ["I shall keep an eye on your wallet, sir.", "Just browsing, I presume, sir. Your bank and I have heard that before."]
      : /youtube|tiktok|netflix|twitch|instagram|kinopoisk/i.test(q) ? ["Just five minutes, I presume, sir. As always.", "I'll pretend this is research, sir."] : [],
    timer: (r, q) => /pasta|egg|pizza|oven|tea|cook/i.test(q) ? ["Excellent, sir. I recommend also turning on the stove."] : [],
  };
  const FAILED = /\b(can't|cannot|couldn't|could not|didn't|isn't|don't have|not set up|wrong|error|failed|limit|no timer)\b/i;
  const load = () => { try { return JSON.parse(localStorage.getItem("jarvis.wit")) ?? {}; } catch { return {}; } };
  const store = (v) => { try { localStorage.setItem("jarvis.wit", JSON.stringify(v)); } catch {} };
  let last = "";
  const wit = {
    // Before a reply: null (just answer) or "topic" (add a remark about what was asked). Never an unrelated joke.
    plan(text) {
      const w = load();
      w.left = (Number.isFinite(w.left) ? w.left : 3) - 1;
      store(w);
      return w.left > 0 || SERIOUS.test(text) || JOKE_ASKED.test(text) || /\b(news|headlines)\b|новост/i.test(text) ? null : "topic";
    },
    // Once a remark was made, the next one comes three or four replies later.
    used() { store({ ...load(), left: 3 + Math.floor(Math.random() * 2) }); },
    quip(topic, text, reply, name = "sir") {
      if (cyrillic(text + reply) || FAILED.test(reply)) return "";
      const list = QUIPS[topic]?.(reply, text) ?? [];
      if (!list.length) return "";
      const line = pick(list.length > 1 ? list.filter((x) => x !== last) : list);
      last = line;
      return line.replace(/\bsir\b/g, name || "sir");
    },
    ok: (text) => !SERIOUS.test(text) && !FAILED.test(text),
  };

  const css = `
.x-look { margin: 0 0 12px; }
.x-look img { display: block; width: 100%; max-height: 210px; object-fit: cover; object-position: 50% 22%; border-radius: 14px; border: 1px solid rgba(63,208,232,.25); background: #0a1a26; }
.x-name { margin-top: 8px; font-size: 19px; font-weight: 600; line-height: 1.25; color: #eafcff; }
.x-desc { font-size: 13.5px; color: var(--dim); }
.x-desc::first-letter { text-transform: uppercase; }
.x-map { display: block; width: 100%; height: 190px; margin-top: 10px; border: 1px solid rgba(63,208,232,.25); border-radius: 14px; background: #0a1a26; }
.x-links { display: flex; gap: 14px; align-items: center; margin-top: 6px; font-size: 13px; }
.x-links a, .x-links button { padding: 4px 0; border: 0; background: none; color: var(--cyan); font: inherit; text-decoration: none; cursor: pointer; }
.x-days { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 4px 0 12px; }
.x-icon { width: 1.35em; height: 1.35em; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; display: block; }
.x-days > div { display: grid; justify-items: center; gap: 2px; padding: 8px 4px; border: 1px solid rgba(63,208,232,.18); border-radius: 14px; }
.x-days small { font-size: 11.5px; color: var(--dim); }
.x-days i { font-style: normal; font-size: 24px; line-height: 1.2; color: var(--cyan); }
.x-days b { font-weight: 500; font-size: 13.5px; white-space: nowrap; }
.x-sources { display: grid; gap: 4px; margin-top: 12px; font-size: 13px; }
.x-sources small { color: var(--dim); }
.x-sources a { color: var(--cyan); text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.x-aside { margin: 0 0 12px; padding: 2px 0 2px 12px; border-left: 2px solid var(--cyan); font-style: italic; font-size: 14.5px; line-height: 1.45; color: var(--text); }
.x-wait { height: 2px; margin: 10px 0 4px; overflow: hidden; background: rgba(63,208,232,.15); }
.x-wait::before { content: ""; display: block; width: 35%; height: 100%; background: var(--cyan); animation: x-slide 1.1s ease-in-out infinite alternate; }
@keyframes x-slide { from { transform: translateX(0); } to { transform: translateX(186%); } }
@media (prefers-reduced-motion: reduce) { .x-wait::before { animation: none; width: 100%; } }`;
  document.head.append(el("style", { textContent: css }));
  // ---------------- Icons: thin lines, drawn here so they look the same on every device ----------------
  const ICONS = {
    jarvis: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8.5"/>',
    apps: '<rect x="4" y="4" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"/>',
    sites: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5s1.2-6.1 3.8-8.5z"/>',
    calls: '<path d="M8.4 4.2 6 4.6A2 2 0 0 0 4.4 6.8c.9 6.7 6.1 11.9 12.8 12.8a2 2 0 0 0 2.2-1.6l.4-2.4-4.3-2-1.9 1.9a12 12 0 0 1-5.1-5.1l1.9-1.9z"/>',
    settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    school: '<path d="M12 5 2.8 9.5 12 14l9.2-4.5z"/><path d="M6.5 11.5v4.3c1.6 1.4 3.4 2.1 5.5 2.1s3.900-.7 5.500-2.100v-4.300M21.200 9.500v5"/>',
    phone: '<rect x="7" y="3" width="10" height="18" rx="2.500"/><path d="M11 18h2"/>',
    plug: '<path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1"/>',
    voice: '<path d="M5 10v4M9 7v10M13 4.500v15M17 8v8M21 10.500v3"/>',
    send: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    close: '<path d="M7 7l10 10M17 7 7 17"/>',
  };
  function icon(name) {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "x-icon"); s.setAttribute("aria-hidden", "true");
    s.innerHTML = ICONS[name] ?? "";
    return s;
  }
  for (const e of document.querySelectorAll("[data-icon]")) e.replaceChildren(icon(e.dataset.icon));
  window.JarvisExtras = { icon, lookUp, lookBox, forecast, sources, wit, subjectOf, fits };
})();
