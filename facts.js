// Live information for Jarvis: news, web pages, exchange rates and crypto prices. Free, no keys.
// Used by the PC (src/tools/web.js) and by the phone app (phone-app/facts.js is a copy).
// On the PC pages are fetched directly; a phone browser may only read services that allow it.
(() => {
  const IN_BROWSER = typeof document !== "undefined";
  let base = {}; // tests point these at stand-ins
  const HOSTS = {
    google: "https://news.google.com", bing: "https://www.bing.com", ddg: "https://html.duckduckgo.com", gdelt: "https://api.gdeltproject.org",
    rss2json: "https://api.rss2json.com", rates: "https://open.er-api.com", coins: "https://api.coingecko.com",
    wiki: "https://{lang}.wikipedia.org",
  };
  const at = (id, lang = "en") => (base[id] ?? HOSTS[id]).replace("{lang}", lang);
  const cyrillic = (t) => /[а-яё]/i.test(t);

  async function get(url, as = "text", ms = 7000) {
    const r = await fetch(url, { signal: AbortSignal.timeout(ms), ...(!IN_BROWSER && { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) JarvisAssistant", "Accept-Language": "en,ru;q=0.8" } }) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return as === "json" ? r.json() : r.text();
  }
  const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", laquo: "«", raquo: "»" };
  const decode = (t) => t.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, d, h, n) => { const c = d ? Number(d) : h ? parseInt(h, 16) : 0; return c ? (c < 0x110000 ? String.fromCodePoint(c) : "") : ENT[n?.toLowerCase()] ?? all; });
  const tidy = (t, max = 300) => decode(decode(String(t ?? "").replace(/<!\[CDATA\[|\]\]>/g, "")).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim().slice(0, max);

  // ---------------- News feeds ----------------
  // Bing wraps links in its own address; the real one is inside.
  const realLink = (u) => { try { const x = new URL(u); return x.hostname.endsWith("bing.com") && x.searchParams.get("url") ? x.searchParams.get("url") : u; } catch { return ""; } };
  function readRss(xml) {
    return (xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? []).map((it) => {
      const tag = (n) => it.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, "i"))?.[1] ?? "";
      return { title: tidy(tag("title"), 200), url: realLink(tidy(tag("link"), 2000)), text: tidy(tag("description")), source: tidy(tag("News:Source") || tag("source"), 60), when: tidy(tag("pubDate"), 60) };
    });
  }
  const googleFeed = (q, ru) => {
    const where = ru ? "hl=ru&gl=RU&ceid=RU:ru" : "hl=en-GB&gl=GB&ceid=GB:en";
    return `${at("google")}/rss${q ? `/search?q=${encodeURIComponent(q)}&` : "?"}${where}`;
  };
  // Google's headlines end in " - Source" and its description only repeats the headline.
  const fromGoogle = (list) => list.map((x) => { const m = x.title.match(/^(.*) - ([^-]{2,50})$/); return { ...x, title: m?.[1] ?? x.title, source: x.source || m?.[2] || "", text: "" }; });
  const gdeltTime = (s) => String(s ?? "").replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, "$1-$2-$3T$4:$5:$6Z");
  const NEWS = {
    google: async (q, ru) => fromGoogle(readRss(await get(googleFeed(q, ru)))),
    bing: async (q, ru) => readRss(await get(`${at("bing")}/news/search?q=${encodeURIComponent(q || (ru ? "главные новости" : "top stories"))}&format=rss&setlang=${ru ? "ru" : "en"}`)),
    viaJson: async (q, ru) => {
      const j = await get(`${at("rss2json")}/v1/api.json?rss_url=${encodeURIComponent(googleFeed(q, ru))}`, "json");
      if (j.status !== "ok") throw new Error("feed");
      return fromGoogle((j.items ?? []).map((x) => ({ title: tidy(x.title, 200), url: String(x.link ?? ""), text: "", source: "", when: x.pubDate ? `${x.pubDate} UTC` : "" })));
    },
    gdelt: async (q, ru) => {
      // GDELT refuses very short words and needs something to look for.
      const words = q.replace(/[^\p{L}\d\s]/gu, " ").split(/\s+/).filter((w) => w.length > 2).slice(0, 5).join(" ");
      const query = words ? `${words} sourcelang:${ru ? "russian" : "english"}` : ru ? "(domain:rbc.ru OR domain:interfax.ru OR domain:kommersant.ru OR domain:meduza.io)" : "(domain:bbc.co.uk OR domain:reuters.com OR domain:apnews.com OR domain:theguardian.com)";
      const j = await get(`${at("gdelt")}/api/v2/doc/doc?query=${encodeURIComponent(query)}&mode=artlist&maxrecords=12&format=json&sort=datedesc&timespan=${words ? "7d" : "1d"}`, "json", 9000);
      return (j.articles ?? []).map((x) => ({ title: tidy(x.title, 200), url: String(x.url ?? ""), text: "", source: x.domain ?? "", when: gdeltTime(x.seendate) }));
    },
  };

  // ---------------- Web pages and encyclopedia ----------------
  const WEB = {
    bing: async (q, ru) => readRss(await get(`${at("bing")}/search?q=${encodeURIComponent(q)}&format=rss&setlang=${ru ? "ru" : "en"}`)),
    ddg: async (q) => {
      const html = await get(`${at("ddg")}/html/?q=${encodeURIComponent(q)}`);
      return html.split(/class="[^"]*\bresult__body\b/).slice(1, 9).map((b) => {
        const a = b.match(/class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
        const link = a ? decode(a[1]) : "";
        const real = link.match(/[?&]uddg=([^&]+)/)?.[1];
        return { title: tidy(a?.[2], 200), url: real ? decodeURIComponent(real) : link, text: tidy(b.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/)?.[1]), source: "", when: "" };
      });
    },
    wiki: async (q, ru) => {
      const p = new URLSearchParams({ action: "query", format: "json", formatversion: "2", origin: "*", generator: "search", gsrsearch: q, gsrlimit: "3", prop: "extracts", exintro: "1", explaintext: "1", exchars: "700", exlimit: "max" });
      const lang = ru ? "ru" : "en";
      const pages = (await get(`${at("wiki", lang)}/w/api.php?${p}`, "json")).query?.pages ?? [];
      return pages.sort((a, b) => (a.index ?? 9) - (b.index ?? 9)).map((x) => ({ title: x.title, url: `https://${lang}.wikipedia.org/?curid=${Number(x.pageid)}`, text: tidy(x.extract, 700), source: "Wikipedia", when: "" }));
    },
  };

  // ---------------- Money ----------------
  const MONEY = { USD: /\b(usd|us dollars?|dollars?|bucks)\b|доллар/i, EUR: /\b(eur|euros?)\b|евро/i, GBP: /\b(gbp|pounds?|sterling)\b|фунт/i, RUB: /\b(rub|rubles?|roubles?)\b|рубл/i, UAH: /\b(uah|hryvnias?)\b|гривн/i, KZT: /\b(kzt|tenge)\b|тенге/i, BYN: /\bbyn\b/i, CNY: /\b(cny|yuan)\b|юан/i, JPY: /\b(jpy|yen)\b|иен/i, TRY: /\b(turkish )?lira\b|лир/i, PLN: /\b(pln|zloty)\b|злот/i, INR: /\b(inr|rupees?)\b/i };
  const COINS = { bitcoin: /\b(bitcoin|btc)\b|битко[ий]н/i, ethereum: /\b(ethereum|eth)\b|эфир/i, solana: /\bsolana\b/i, dogecoin: /\bdoge(coin)?\b/i, "the-open-network": /\btoncoin\b/i };
  const num = (n) => Number(n).toLocaleString("en-GB", { maximumFractionDigits: n >= 100 ? 0 : n >= 1 ? 2 : 6 });
  async function money(q) {
    const facts = [];
    const coins = Object.keys(COINS).filter((c) => COINS[c].test(q));
    const cur = Object.keys(MONEY).filter((c) => MONEY[c].test(q));
    const asked = /\b(price|worth|rate|exchange|convert|how much|cost|in|to)\b|курс|сколько|цена|\d/i.test(q);
    if (coins.length) {
      const j = await get(`${at("coins")}/api/v3/simple/price?ids=${coins.join(",")}&vs_currencies=usd,eur,rub&include_24hr_change=true`, "json").catch(() => ({}));
      for (const c of coins) if (j[c]?.usd) facts.push(`${c}: ${num(j[c].usd)} US dollars, ${num(j[c].eur)} euros, ${num(j[c].rub)} rubles${Number.isFinite(j[c].usd_24h_change) ? ` (${j[c].usd_24h_change.toFixed(1)}% in 24 hours)` : ""}`);
    } else if (cur.length && asked) {
      const j = await get(`${at("rates")}/v6/latest/USD`, "json").catch(() => null);
      const r = j?.rates;
      if (r) {
        const to = cur.length > 1 ? cur : [...cur, ...["USD", "EUR", "RUB", "GBP"].filter((c) => c !== cur[0])];
        const amount = Number(q.replace(/(\d)[ ,](?=\d{3}\b)/g, "$1").match(/\d+(?:[.,]\d+)?/)?.[0]?.replace(",", ".") ?? 1);
        for (const a of to.slice(0, cur.length > 1 ? 3 : 1)) for (const b of to) if (a !== b && r[a] && r[b]) facts.push(`${num(amount)} ${a} = ${num((amount * r[b]) / r[a])} ${b}`);
        if (facts.length) facts.push(`(exchange rates updated ${String(j.time_last_update_utc ?? "today").slice(0, 16)})`);
      }
    }
    return facts;
  }

  // ---------------- Putting it together ----------------
  // Takes the first source that answers, plus whatever else arrives within a moment of it.
  function gather(jobs, grace = 900) {
    return new Promise((done) => {
      const got = [];
      let left = jobs.length, timer = null;
      if (!left) return done(got);
      jobs.forEach((job, i) => job.then((list) => { const ok = (list ?? []).filter((x) => x.title && /^https?:\/\//.test(x.url)); if (ok.length) { got[i] = ok; timer ??= setTimeout(() => done(got.filter(Boolean)), grace); } }, () => {})
        .finally(() => { if (!--left) { clearTimeout(timer); done(got.filter(Boolean)); } }));
    });
  }
  function merge(lists, max) {
    const out = [], seen = new Set();
    for (let i = 0; i < 12 && out.length < max; i++) for (const l of lists) {
      const x = l[i], key = x?.title.toLowerCase().replace(/[^\p{L}\d]/gu, "").slice(0, 45);
      if (!x || seen.has(key) || out.length >= max) continue;
      seen.add(key); out.push(x);
    }
    return out;
  }
  const IS_NEWS = /\b(news|headlines?|latest|breaking|happened|happening|today|yesterday|this week|won|winner|score|match|results?|released?|election|announced?)\b|новост|сегодня|вчера|случилось|последн|выиграл|матч/i;
  // "what's the latest news about Tesla" -> "Tesla"; "what's in the news today" -> "" (top stories)
  const topicOf = (q) => q.replace(/^(hey |ok )?jarvis[,.!]?\s*/i, "")
    .replace(/[?!.]+$/, "")
    .replace(/^(please |can you |could you )?(tell me|give me|show me|read me|get me|check|find|search( for)?|look up|google)\s+/i, "")
    .replace(/^(what('?s| is| are| was)|any|is there( any)?|расскажи( мне)?|какие|что( там)?( нового)?( в)?|покажи)\s+/i, "")
    .replace(/\b(the |some |all the |any )?(latest|breaking|top|current|recent|main|other|more|world)?\s*(news|headlines|stories)\b( (about|on|from|in|of|regarding))?|(последние |главные |свежие )?новости( (о|об|про|в|по))?/gi, " ")
    .replace(/\b(today|right now|now|for today|this (morning|evening)|please|happening|going on|in the world|the)\b|(?:^|\s)(сегодня|сейчас|мире)(?=\s|$)/gi, " ")
    .replace(/\s+/g, " ").trim().replace(/^(about|on|in|from|is|are)\s+|\s+(in|on|about)$/i, "").replace(/^(in|on|about|me|and)$/i, "");

  // Everything that can be found about a question. kind: "news", "web" or nothing (decide from the words).
  async function find(question, kind) {
    const ru = cyrillic(question);
    const news = kind ? kind === "news" : IS_NEWS.test(question);
    const topic = news ? topicOf(question) : question.replace(/^(hey |ok )?jarvis[,.!]?\s*/i, "").replace(/[?!.]+$/, "");
    const newsJobs = () => (IN_BROWSER ? [NEWS.viaJson(topic, ru), NEWS.gdelt(topic, ru)] : [NEWS.google(topic, ru), NEWS.bing(topic, ru)]);
    const webJobs = () => (IN_BROWSER ? [WEB.wiki(topic, ru), NEWS.viaJson(topic, ru)] : [WEB.bing(topic, ru), WEB.ddg(topic, ru), WEB.wiki(topic, ru)]);
    const [facts, first] = await Promise.all([money(question), gather(news ? newsJobs() : webJobs())]);
    let lists = first;
    // A plain "100 dollars in rubles" or "bitcoin price" is answered by the numbers alone.
    if (facts.length && !/\b(why|news|forecast|predict\w*|will|should|history)\b|почему|новост|прогноз/i.test(question)) lists = [];
    // Nothing at all: try the other kind before giving up.
    if (!lists.length && !facts.length) lists = await gather(news ? (topic ? webJobs() : [NEWS.gdelt("", ru)]) : [NEWS.gdelt(topic, ru)]);
    return { facts, items: merge(lists, news ? 9 : 7), news };
  }
  const when = (s) => { const d = new Date(s); return Number.isNaN(+d) ? "" : d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };
  // The findings as text for the brain.
  const asText = ({ facts, items }) => [...facts, ...items.map((x, i) => `${i + 1}. ${x.title}${x.source ? ` (${x.source}` : ""}${x.when && when(x.when) ? `${x.source ? ", " : " ("}${when(x.when)}` : ""}${x.source || (x.when && when(x.when)) ? ")" : ""}${x.text && x.text !== x.title ? `: ${x.text}` : ""}`)].join("\n");

  // "I don't have access to real-time news" and the like: never the final answer.
  const REFUSED = /\b(i('m| am)? ?(can(no|')t|cannot|unable to|not able to|don't|do not|have no|lack)|i('m| am) (unable|not able)|as an ai)\b[^.]{0,90}\b(real[- ]?time|live|internet|online|web|brows\w*|current|latest|up[- ]to[- ]date|news|headlines|recent)\b|my (knowledge|training|information)[^.]{0,40}(cut ?off|ends|only goes|up to)|(нет|не имею) доступа к (интернету|новостям|актуальн)/i;

  const LIVE = /\b(news|headlines?|latest|breaking|current(ly)?|right now|scores?|match(es)?|who won|winner|winning|prices?|worth|exchange rate|stocks?|shares?|bitcoin|btc|ethereum|open now|release date|released?|coming out|elections?|president|prime minister|ceo|happen(ed|ing)|this (week|month|year|season)|yesterday|recent(ly)?|look up|search|google)\b|\b20(2[5-9]|3\d)\b|\b(usd|eur|gbp|rub)\b|\d ?[$€£₽]|[$€£₽] ?\d|\d\s*(dollars?|euros?|pounds?|rubles?|roubles?|yuan|yen|tenge)\b.*\b(in|to|into)\b|\b(dollar|euro|pound|ruble|rouble) (rate|to)\b|доллар|евро|новост|курс|счёт|кто выиграл|цена|сейчас|последн|найди|погугли|случилось/i;

  // Jarvis's remarks. He keeps the ones he made, so he can come back to a good one and never repeats himself.
  // A remembered remark is { about: what was asked, line: what he said }.
  const remembered = (list) => {
    const l = (list ?? []).slice(-8);
    return l.length ? `\nRemarks you made earlier, which you remember (newest last):\n${l.map((x) => `- when asked "${String(x.about).slice(0, 80)}": "${String(x.line).slice(0, 200)}"`).join("\n")}\nIf one of them truly connects to what is asked now, you may come back to it as a running joke. Never repeat one word for word.` : "";
  };
  const wit = {
    remembered,
    PLAIN: "No joke or witty remark in this reply unless the user asks for one.",
    line: (list) => `In this reply, answer properly first. Then write || and after it one short, dry remark about exactly what was asked: understated, slightly sarcastic British butler wit, gently teasing the user, built on a real detail of the question or the answer. For example, asked about the weather in Dubai: "|| Planning a desert getaway, sir? I shall alert the sunscreen industry." Never a stock joke, a pun about computers or anything unrelated, and never explain it. Leave out the || and the remark if the subject is sad or serious.${remembered(list)}`,
    joke: (list, recent) => `The user asks for a joke. Tell one short, original joke of one to three sentences in your dry butler style, about something from the user's own day${recent ? ` (they recently asked about: ${recent})` : ""} or the time of day. No stock jokes, no puns about computers, no introduction.${remembered(list)}`,
    // "answer || remark" -> both parts. Small brains sometimes forget the ||.
    split(text) {
      const [a, ...b] = String(text ?? "").split("||");
      const answer = a.trim(), aside = b.join(" ").replace(/\|/g, "").trim().replace(/^["“](.*)["”]$/s, "$1");
      return answer ? { answer, aside } : { answer: aside, aside: "" };
    },
    add: (list, about, line) => [...(list ?? []), { about: String(about).slice(0, 120), line: String(line).slice(0, 300) }].slice(-40),
  };

  // The small windows, one for each thing in the answer. The brain adds them at the end as [[Name = key fact]]; they're never read aloud.
  const panels = {
    ASK: "The screen opens a small window for each thing you talk about. When your answer names two or more specific things (people, places, products, events, news stories, subjects, tasks, results), add up to four of them at the very end, after everything else, in the order you mention them, exactly like this: [[Olympus Mons = Tallest volcano, 22 km high]] [[Phobos = The larger moon]]. Write the name as it stands in your answer, then = and its key fact in two to eight words, in the language of the answer. The windows are not read aloud, so the answer must be complete without them and must never mention them. Leave them out for greetings, small talk, one simple fact, or when you ask something.",
    split(text) {
      const list = [];
      const rest = String(text ?? "").replace(/\[\[([^\[\]]*)(?:\]\]?|$)/g, (_, x) => {
        const [a, ...b] = x.split(/\s*[=|]\s*/), trim = (t) => t.replace(/[*_`"“”]/g, "").replace(/\s+/g, " ").trim(), title = trim(a), fact = trim(b.join(" ")).replace(/\.$/, "").slice(0, 90);
        if (/[\p{L}\d]/u.test(title) && title.length <= 48 && !list.some((p) => p.title.toLowerCase() === title.toLowerCase())) list.push({ title, fact });
        return " ";
      }).replace(/[ \t]{2,}/g, " ").trim();
      // Only windows and no answer: say them instead.
      return { text: rest || list.map((p) => (p.fact ? `${p.title}: ${p.fact}.` : `${p.title}.`)).join(" "), list: list.slice(0, 4) };
    },
  };

  // Is this about a child's own marks or homework (and not "help me with my homework on volcanoes")?
  function isSchool(text, child = "") {
    const t = String(text).toLowerCase(), c = child.trim().toLowerCase();
    const kid = /\b(his|her|their|son|daughter|child|kid|boy|girl|school|he|she)\b|(^|\s)(сын|дочь|дочк|дочер|реб[её]н|у него|у не[её]|его|е[её]|школ)/.test(t) || (c.length > 1 && t.includes(c));
    if (/дневник|что (им |ему |ей )?задали|(^|\s)(дз|домашк\S*)(\s|[?.!,]|$)|домашн\S+ (задани|работ)/.test(t)) return !/помоги|реши|объясни/.test(t);
    if (/\b(home ?work|hw|assignments?)\b/.test(t)) return !/\b(help me|help with|solve|explain|write|joke)\b/.test(t) && (kid || /\b(what|any|is there|tell me|show|check|read|due|tomorrow)\b/.test(t));
    return (/\b(marks?|grades?|report card|gradebook|school diary)\b/.test(t) || /оценк/.test(t)) && (kid || /^(show|read|check|what are|tell me)\b.{0,12}\b(marks|grades)\b.{0,12}$|^(какие |покажи |прочитай )?оценки/.test(t));
  }

  // Sums, without needing a brain: "15% of 80", "what's 12 x 7".
  function sum(text) {
    let t = String(text).toLowerCase().replace(/^(what('?s| is)|how much is|calculate|сколько будет)\s+/, "").replace(/[?=]/g, "").trim();
    if (/^\d+[-/]\d+([-/]\d+)?$/.test(t) && (t.includes("-") || t.split("/").every((n) => n <= 31)) && !/calculate|how much|=/i.test(text)) return null; // 9/11, 24/7, a date or a season
    t = t.replace(/(\d),(\d{3})\b/g, "$1$2").replace(/(\d+(?:\.\d+)?)\s*(?:%|percent) of\s*/g, "$1/100*").replace(/(\d)\s*x\s*(?=\d)/g, "$1*").replace(/\b(times|multiplied by)\b|×/g, "*").replace(/\bdivided by\b|÷/g, "/").replace(/\bplus\b/g, "+").replace(/\bminus\b/g, "-").replace(/\s+/g, "");
    if (!/^[\d.+\-*/()]{3,60}$/.test(t) || !/\d[+\-*/]+[\d(-]/.test(t) || /\*\*|\/\//.test(t)) return null;
    let i = 0; // a tiny calculator: + and -, then * and /, then brackets
    const num = () => { if (t[i] === "-") { i++; return -num(); } if (t[i] === "(") { i++; const v = add(); if (t[i++] !== ")") throw 0; return v; } const m = t.slice(i).match(/^\d*\.?\d+/); if (!m) throw 0; i += m[0].length; return Number(m[0]); };
    const mul = () => { let v = num(); while (t[i] === "*" || t[i] === "/") v = t[i++] === "*" ? v * num() : v / num(); return v; };
    const add = () => { let v = mul(); while (t[i] === "+" || t[i] === "-") v = t[i++] === "+" ? v + mul() : v - mul(); return v; };
    try { const v = add(); return i === t.length && Number.isFinite(v) ? Number(v.toFixed(8)).toLocaleString("en-US", { maximumFractionDigits: 8 }) : null; } catch { return null; }
  }

  // Takes his name out of what was said: "hi jarvis" -> "hi", "hey Jarvis, what's the time?" -> "what's the time?".
  const NAME = "(?:jarvis|jervis|javis|jarves|jarvish|джарвис)", HELLO = "(?:hey|hi|hello|hiya|yo|ok|okay|good (?:morning|afternoon|evening|night)|bye|goodbye|thanks|thank you|эй|привет|здравствуй(?:те)?|доброе утро|добрый (?:день|вечер)|спасибо)";
  const FRONT = new RegExp(`^(?:(${HELLO})(?: there)?[\\s,!.]+)?${NAME}(?=$|[\\s,.!?:;])[\\s,.!?:;]*`, "i"), BACK = new RegExp(`[\\s,]+${NAME}[\\s.!?]*$`, "i");
  function unwake(text) {
    let t = String(text ?? "").trim();
    const m = t.match(FRONT);
    // Only his name and a greeting: the greeting is the message. "hey"/"ok Jarvis" alone just calls him.
    if (m) t = t.slice(m[0].length) || (m[1] && !/^(hey|ok|okay|эй|yo)$/i.test(m[1]) ? m[1] : "");
    else if (BACK.test(t) && !/(^|\s)(is|are|was|about|the|a|called|named|like|who|what|does|did|to|with|for|of|and|movie|film|кто|такой|про|как)$/i.test(t.replace(BACK, ""))) t = t.replace(BACK, "");
    return t.replace(/[.!?]+$/, "").trim();
  }
  globalThis.JarvisFacts = { unwake, find, money, sum, wit, panels, isSchool, asText, REFUSED, LIVE, topicOf, tidy, setBase: (b) => { base = b ?? {}; } };
})();
