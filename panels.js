// The small windows that pop up, one for each thing Jarvis talks about, at the moment he says its name.
// Shared by the PC screen and the phone app (phone-app/panels.js is a copy of public/panels.js).
// On the PC they float in the free space around the core and can be dragged; on the phone they stand in a row under the answer.
(() => {
  const X = window.JarvisExtras;
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(Boolean)); return n; };
  const low = (t) => String(t).toLowerCase().replace(/ё/g, "е");
  const GAP = 12;
  // Room kept for one floating window. On a small screen the picture stands beside the words, so more of them fit.
  const small = () => innerHeight < 800 || innerWidth < 1300;
  const size = () => (small() ? [232, 82] : [212, 186]);
  let now = null; // the windows of the newest answer

  // Where in `text` is this thing named? -1 when it isn't. "Phobos and Deimos" also matches on its longest word.
  function spot(text, title) {
    const t = low(text), at = t.indexOf(low(title));
    if (at >= 0) return at;
    const words = (low(title).match(/[\p{L}\d]{4,}/gu) ?? []).sort((a, b) => b.length - a.length);
    return words.length ? t.indexOf(words[0].slice(0, Math.max(4, words[0].length - 2))) : -1;
  }

  // The brain forgot to name them: take the names in the answer itself. These only open when a picture is found.
  const COMMON = /^(I|I'm|I'd|I'll|Sir|Madam|Jarvis|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December|English|Russian|Wikipedia|Google)$/;
  function names(text) {
    const out = [];
    for (const m of String(text).matchAll(/(?<=[\p{Ll}\d,;:)] )(\p{Lu}[\p{L}\d'’-]+(?: (?:of |the )?\p{Lu}[\p{L}\d'’-]+){0,3})/gu)) {
      const title = m[1].replace(/['’]s$/, "");
      if (title.length > 2 && !COMMON.test(title) && !out.some((x) => low(x.title) === low(title))) out.push({ title, fact: "", guessed: true });
    }
    return out.length > 1 ? out.slice(0, 4) : [];
  }

  // ---------------- Free places on the PC screen ----------------
  function freePlace(taken, blocked, core) {
    const W = innerWidth, H = innerHeight, [WIDTH, HEIGHT] = size(), rows = [], left = [26, 26 + WIDTH + GAP], right = [W - 26 - WIDTH, W - 26 - 2 * WIDTH - GAP];
    for (let y = 92; y + HEIGHT <= H - 24; y += 8) rows.push(y);
    const clear = (x, y) => {
      if (x < 12 || x + WIDTH > W - 12) return false;
      const hit = (r, g) => x < r.right + g && x + WIDTH > r.left - g && y < r.bottom + g && y + HEIGHT > r.top - g;
      if (blocked.some((r) => hit(r, GAP)) || taken.some((r) => hit(r, GAP))) return false;
      const dx = Math.max(x - core.x, 0, core.x - x - WIDTH), dy = Math.max(y - core.y, 0, core.y - y - HEIGHT);
      return Math.hypot(dx, dy) >= core.r;
    };
    const find = (cols) => { for (const x of cols) for (const y of rows) if (clear(x, y)) return { x, y }; return null; };
    // One on the left, the next on the right, so the core stays in the middle of them.
    const onLeft = taken.filter((r) => r.left < W / 2).length, first = onLeft <= taken.length - onLeft ? left : right;
    return find(first) ?? find(first === left ? right : left);
  }

  // list: [{ title, fact }].  opts:
  //   float: true on the PC.  host: the element they are put in.  spill: where they go when the screen has no free place.
  //   blocked(): boxes to stay clear of.  core(): { x, y, r }.  about: what was asked (it already has its picture in the answer).
  //   secret(title): true when it may not be looked up on the internet.  open(title): tapping one.
  function show(list, opts) {
    clear();
    const { about = "" } = opts, same = (a, b) => a && b && (X.fits(a, b) || X.fits(b, a));
    const items = (list ?? []).filter((p) => !same(about, p.title)).slice(0, 4).map((p) => {
      const found = opts.secret?.(p.title) ? Promise.resolve(null) : X.lookUp(p.title, p.fact).catch(() => null);
      return { ...p, found, shown: false };
    });
    const mine = (now = { items, opts, timers: [], over: false });
    const pop = async (it) => {
      if (it.shown || mine.over) return;
      it.shown = true;
      if (it.guessed) { const d = await it.found; if (!d?.image || mine.over) return; it.fact = d.description; }
      draw(it, mine);
    };
    mine.pop = pop;
    return {
      // He starts saying `text`, which takes about `secs`: each window opens when he gets to its name.
      hear(text, secs) {
        if (mine.over) return;
        const took = (secs > 0 ? secs : text.length / 15) * 1000;
        for (const it of items) {
          const at = it.shown || it.due ? -1 : spot(text, it.title);
          if (at < 0) continue;
          it.due = true;
          mine.timers.push(setTimeout(() => pop(it), (took * at) / Math.max(1, text.length)));
        }
      },
      // He has finished, or isn't speaking: the ones that are left open one after the other.
      rest() { if (!mine.over) items.filter((x) => !x.shown).forEach((it, i) => mine.timers.push(setTimeout(() => pop(it), i * 350))); },
      count: items.length,
    };
  }

  function draw(it, mine) {
    const { opts } = mine;
    const close = el("button", { type: "button", className: "jp-x", ariaLabel: `Close ${it.title}` }, X.icon("close"));
    const fact = el("span", { textContent: it.fact }), text = el("div", { className: "jp-t" }, el("b", { textContent: it.title }), fact);
    const open = el("button", { type: "button", className: "jp-open", title: `Tell me more about ${it.title}` }, text);
    const box = (it.box = el("section", { className: "jp", ariaLabel: it.title }, open, close));
    close.onclick = () => { box.remove(); it.box = null; if (!opts.host.childElementCount) opts.host.hidden = true; };
    open.onclick = () => box.dataset.dragged ? delete box.dataset.dragged : opts.open(it.title);
    it.found.then((d) => {
      if (!d) return;
      if (!it.fact && d.description) fact.textContent = d.description;
      if (!d.image) return;
      const img = el("img", { src: d.image, alt: "", draggable: false, onload: () => box.classList.add("pic"), onerror: () => img.remove() });
      open.prepend(img);
    });
    opts.host.hidden = false;
    opts.host.append(box);
    if (!opts.float) box.classList.toggle("small", innerHeight < 740);
    if (!opts.float) return opts.host.scrollTo({ left: opts.host.scrollWidth, behavior: "smooth" });
    drag(box);
    place(mine);
  }

  // Puts every window that wasn't dragged in a free place; again when the answer window or the screen changes size.
  function place(mine = now) {
    if (!mine?.opts.float || mine.over) return;
    const { opts } = mine, [WIDTH, HEIGHT] = size(), blocked = opts.blocked().filter((r) => r.width && r.height), core = opts.core(), taken = [];
    for (const { box } of mine.items) if (box?.dataset.moved) taken.push(box.getBoundingClientRect());
    for (const { box } of mine.items) {
      if (!box || box.dataset.moved) continue;
      const at = freePlace(taken, blocked, core);
      box.classList.toggle("inline", !at);
      box.classList.toggle("small", !at || small());
      box.style.width = `${WIDTH}px`;
      const home = at ? opts.host : opts.spill();
      if (box.parentNode !== home) home.append(box);
      if (!at) { box.removeAttribute("style"); continue; }
      Object.assign(box.style, { left: `${at.x}px`, top: `${at.y}px` });
      taken.push({ left: at.x, top: at.y, right: at.x + WIDTH, bottom: at.y + HEIGHT });
    }
  }
  function drag(box) {
    box.onpointerdown = (e) => {
      if (e.button || e.target.closest(".jp-x") || box.classList.contains("inline")) return;
      delete box.dataset.dragged;
      const r = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      const move = (m) => {
        if (!box.dataset.dragged && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 6) return;
        box.dataset.dragged = box.dataset.moved = "1";
        Object.assign(box.style, { left: `${Math.max(8, Math.min(innerWidth - r.width - 8, m.clientX - dx))}px`, top: `${Math.max(50, Math.min(innerHeight - r.height - 8, m.clientY - dy))}px` });
      };
      const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); setTimeout(() => delete box.dataset.dragged); };
      addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
    };
  }

  function clear() {
    if (!now) return;
    now.over = true;
    now.timers.forEach(clearTimeout);
    for (const { box } of now.items) box?.remove();
    now.opts.host.hidden = true;
    now = null;
  }
  addEventListener("resize", () => { for (const { box } of now?.items ?? []) if (box) { delete box.dataset.moved; if (!now.opts.float) box.classList.toggle("small", innerHeight < 740); } place(); });

  const css = `
.jp { position: relative; min-width: 0; border: 1px solid color-mix(in srgb, var(--cyan) 42%, transparent); border-radius: 20px; background: linear-gradient(160deg, rgba(12, 30, 52, 0.97), rgba(5, 13, 24, 0.98)); box-shadow: 0 12px 36px rgba(0, 0, 0, 0.55), 0 0 22px color-mix(in srgb, var(--cyan) 16%, transparent); overflow: hidden; animation: jp-in 0.42s cubic-bezier(0.2, 0.9, 0.3, 1.25) both; }
@keyframes jp-in { from { opacity: 0; transform: translateY(14px) scale(0.86); } to { opacity: 1; transform: none; } }
.jp-open { display: block; width: 100%; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.jp img { display: none; width: 100%; height: 92px; object-fit: cover; object-position: 50% 25%; background: #0a1a26; }
.jp.pic img { display: block; }
.jp-t { padding: 11px 40px 13px 15px; }
.jp.pic .jp-t { padding-right: 15px; }
.jp-t b { display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; font-size: 15px; font-weight: 600; line-height: 1.25; color: #eafcff; }
.jp-t span { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin-top: 3px; font-size: 13px; line-height: 1.35; color: color-mix(in srgb, var(--cyan) 55%, #dff3f8); }
.jp-t span:empty { display: none; }
.jp-x { position: absolute; top: 6px; right: 6px; width: 30px; height: 30px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 50%; background: rgba(4, 12, 22, 0.66); color: #dff3f8; font-size: 12px; cursor: pointer; }
.jp-x:hover { color: var(--cyan); }
.jp-float .jp { position: fixed; z-index: 5; cursor: grab; touch-action: none; user-select: none; transition: left 0.3s ease, top 0.3s ease; }
.jp-float .jp:hover { border-color: var(--cyan); }
.jp-float .jp[data-dragged] { cursor: grabbing; transition: none; z-index: 7; }
.jp.inline { display: block; margin-top: 8px; box-shadow: none; }
.jp.small { min-height: 76px; }
.jp.small img { float: left; width: 58px; height: 58px; margin: 8px 0 8px 8px; border-radius: 14px; }
.jp.small.pic .jp-t { margin-left: 66px; padding: 10px 34px 10px 10px; }
@media (prefers-reduced-motion: reduce) { .jp { animation: none; transition: none; } }`;
  document.head.append(el("style", { textContent: css }));
  window.JarvisPanels = { show, clear, place, names };
})();
