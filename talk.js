// Jarvis's speaking engine, shared by the PC and phone screens.
// Long answers are cut into sentences: the first one is fetched and spoken at once while the next
// ones load, so the voice starts together with the text. If anything goes wrong part way, the rest
// is spoken by the free built-in voice, so an answer is never left unread.
(() => {
  const SHORT = /(?:^|\s)(?:mr|mrs|ms|dr|st|vs|no|prof|sr|jr|e\.g|i\.e|т\.е|т\.к|[a-zа-яё])\.$/i;
  const tidy = (t) => String(t ?? "").replace(/https?:\/\/\S+/g, "").replace(/[*_#`>|]/g, " ").replace(/\p{Extended_Pictographic}|\uFE0F/gu, "").replace(/\s+/g, " ").trim();
  function sentences(text) {
    const t = tidy(text), out = [];
    let from = 0;
    for (let i = 0; i < t.length - 1; i++) {
      if (!/[.!?…]/.test(t[i]) || t[i + 1] !== " " || /[a-zа-яё]/.test(t[i + 2] ?? "") || SHORT.test(t.slice(from, i + 1))) continue;
      out.push(t.slice(from, i + 1).trim());
      from = i + 2;
    }
    if (t.slice(from).trim()) out.push(t.slice(from).trim());
    return out;
  }
  // A quick short first part, then bigger ones, so there are no gaps between them.
  function parts(text, first = 60, rest = 170) {
    const out = [];
    for (let s of sentences(text)) {
      while (s.length > 320) { // a very long sentence: cut at a comma or space
        const cut = Math.max(s.lastIndexOf(", ", 280), 0) || Math.max(s.lastIndexOf(" ", 280), 0) || 280;
        out.push(s.slice(0, cut + 1).trim());
        s = s.slice(cut + 1).trim();
      }
      const want = out.length <= 1 ? first : rest;
      if (out.length && out.at(-1).length < want && out.at(-1).length + s.length < 320) out[out.length - 1] += " " + s;
      else out.push(s);
    }
    return out.filter((x) => /[\p{L}\d]/u.test(x));
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let turn = 0; // goes up with every new answer or stop, so an old answer can't carry on talking
  const keep = new Set(); // browsers sometimes drop a sentence nobody holds on to, and never say it finished
  let cutAt = -Infinity; // when speech was last cancelled
  const synth = () => ("speechSynthesis" in window ? window.speechSynthesis : null);

  function one(text, { voice, lang, rate, pitch }) {
    return new Promise((done) => {
      const s = synth(), u = new SpeechSynthesisUtterance(text);
      if (voice) { u.voice = voice; u.lang = voice.lang; } else if (lang) u.lang = lang;
      u.rate = rate ?? 1; u.pitch = pitch ?? 0.95;
      keep.add(u);
      let begun = false;
      const end = (how) => { clearTimeout(never); clearTimeout(late); keep.delete(u); done(how); };
      const never = setTimeout(() => !begun && !s.speaking && end("silent"), 2500); // it never started
      const late = setTimeout(() => end(begun ? "ok" : "silent"), 6000 + text.length * 130); // it never said it finished
      u.onstart = () => (begun = true);
      u.onend = () => end("ok");
      u.onerror = (e) => end(e.error === "not-allowed" ? "blocked" : e.error === "interrupted" || e.error === "canceled" ? "stopped" : "silent");
      s.speak(u);
      s.resume();
    });
  }
  // The built-in voice, one sentence at a time. Returns "ok", "blocked" (needs a tap first), "silent" or "stopped".
  async function builtIn(list, opts, mine, saying) {
    const s = synth();
    if (!s) return "silent";
    if (s.speaking || s.pending) { s.cancel(); cutAt = performance.now(); }
    // Speaking right after a cancel is dropped by some phones, also when a new question did the cancelling.
    const gap = 80 - (performance.now() - cutAt);
    if (gap > 0) await wait(gap);
    for (let i = 0; i < list.length; i++) {
      if (turn !== mine) return "stopped";
      saying(list[i]);
      let how = await one(list[i], opts);
      if (turn !== mine) return "stopped";
      if (how === "silent" || how === "stopped") { s.cancel(); cutAt = performance.now(); await wait(150); if (turn !== mine) return "stopped"; how = await one(list[i], how === "silent" ? { ...opts, voice: null } : opts); if (how === "ok") opts = { ...opts, voice: null }; } // that voice may not be downloaded on this phone
      if (turn !== mine) return "stopped";
      if (how === "blocked") return "blocked";
      if (how === "silent" && i === 0) return "silent";
    }
    return "ok";
  }

  // text: what to say.  load(part): fetches the sound of one part (leave out for the built-in voice only).
  // play(sound): plays it, resolves when finished.  ready(): called once, the moment sound is about to start.
  // saying(part, seconds): called as each part starts, so the screen can follow along (seconds only when known).
  async function say(text, { load, play, saying = () => {}, ready = () => {}, failed = () => {}, builtin = () => ({}), hold = 2500 } = {}) {
    const mine = ++turn;
    let shown = false;
    const show = () => { if (!shown && turn === mine) { shown = true; ready(); } };
    const list = load ? parts(text) : parts(text, 1, 1);
    if (!list.length) { show(); return "ok"; }
    let i = 0;
    if (load) {
      // The text never waits longer than this for the voice.
      const patience = setTimeout(show, hold);
      const get = (n) => load(list[n]).catch((e) => { if (e?.final || turn !== mine) throw e; return wait(500).then(() => load(list[n])); });
      const loading = [];
      const start = (n) => { if (n < list.length && !loading[n]) { loading[n] = get(n); loading[n].catch(() => {}); } return loading[n]; };
      try {
        for (; i < list.length; i++) {
          const sound = await start(i);
          if (turn !== mine) return "stopped";
          start(i + 1); // the next part loads while this one is spoken
          show();
          saying(list[i], sound?.duration);
          await play(sound);
          if (turn !== mine) return "stopped";
        }
        return "ok";
      } catch (e) {
        if (turn !== mine) return "stopped";
        failed(e);
      } finally { clearTimeout(patience); }
    }
    show();
    return builtIn(list.slice(i).flatMap((x) => sentences(x)), await builtin(), mine, saying);
  }
  function stop() { turn++; cutAt = performance.now(); try { synth()?.cancel(); } catch {} }
  globalThis.JarvisTalk = { say, stop, parts, sentences, tidy };
})();
