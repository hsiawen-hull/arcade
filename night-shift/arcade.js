/* HARBORVIEW: NIGHT SHIFT. A turn-based arcade defence game.
 *
 * Reads story.json (same folder) and runs it: each turn the attacker moves, you pick an action on a raised button,
 * the game shows what happened and why. Mechanics follow DESIGN.md: TRUST, THREAT (per stage, breach at 100 costs TRUST; SHIELDS removed 2026-12-04),
 * the boss's INTEGRITY, and the boss adapting to a repeated move.
 * All story text is inserted as text (textContent), never as HTML. Nothing leaves the browser; sound is generated
 * locally with Web Audio and is off until you turn it on.
 */
"use strict";
(() => {
  const $ = (s, r) => (r || document).querySelector(s);
  const body = document.body;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) body.classList.add("reduced");
  const store = {
    get(k, d) { try { const v = localStorage.getItem("nightshift:" + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("nightshift:" + k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
  };
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

  // ------------------------------------------------------------------ sound (generated, off by default)
  let soundOn = store.get("sound", false), actx = null, currentTrack = "title";
  const MUSIC = () => window.NightShiftMusic;
  function music(track) { try { if (MUSIC()) MUSIC().play(track); } catch (e) { /* no music: carry on */ } }
  // Sound remembered as ON from an earlier visit: browsers only allow audio after a user gesture, so start the
  // music on the first key press / tap (capture phase, so it runs before an S toggle on the same key).
  function wakeSound() {
    document.removeEventListener("keydown", wakeSound, true); document.removeEventListener("pointerdown", wakeSound, true);
    if (!soundOn) return;
    try { if (MUSIC()) MUSIC().enable(true); } catch (e) { /* ignore */ }
    music(currentTrack);
  }
  document.addEventListener("keydown", wakeSound, true); document.addEventListener("pointerdown", wakeSound, true);
  function beep(kind) {
    if (!soundOn) return;
    if (MUSIC()) { try { MUSIC().sfx(kind); return; } catch (e) { /* fall back to the beeps */ } }
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const notes = { move: [[660, .04]], pick: [[440, .05], [660, .05]], good: [[523, .07], [659, .07], [784, .12]],
        ok: [[523, .08], [523, .08]], bad: [[220, .12], [165, .2]], breach: [[110, .25], [90, .3]], boss: [[98, .15], [104, .15], [98, .3]],
        win: [[523, .1], [659, .1], [784, .1], [1047, .3]] }[kind] || [[440, .05]];
      let t = actx.currentTime;
      for (const [f, d] of notes) {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = "square"; o.frequency.value = f; g.gain.setValueAtTime(.06, t); g.gain.exponentialRampToValueAtTime(.0001, t + d);
        o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + d); t += d;
      }
    } catch (e) { /* no audio: carry on */ }
  }

  // phones get short HUD audio labels (♪ ON / 🗣 ON) so both buttons fit
  const PHONE = window.matchMedia ? window.matchMedia("(max-width:650px)") : { matches: false };
  const NARRATION = window.NightShiftNarration;
  const ANNOUNCER = window.NightShiftAnnouncer;
  let voiceOn = store.get("readaloud", false) === true;
  let announcerOn = store.get("announcer", true) !== false;
  const callout = id => { try { if (ANNOUNCER) ANNOUNCER.say(id); } catch (_) {} };
  const narrate = text => { try { if (NARRATION) NARRATION.speak(text); } catch (_) {} };
  const cancelVoice = () => { try { if (NARRATION) NARRATION.cancel(); } catch (_) {} };
  function voiceUI() {
    for (const b of document.querySelectorAll(".hud-voice, .voice-toggle")) {
      b.title = "Toggle announcer (V)"; b.setAttribute("aria-pressed", String(announcerOn));
      b.classList.toggle("on", announcerOn);
      const label = b.querySelector(".label");
      (label || b).textContent = (PHONE.matches && b.classList.contains("hud-voice") ? "🗣 " : "ANNOUNCER ") + (announcerOn ? "ON" : "OFF");
    }
    const read = document.querySelector(".read-toggle .label"); if (read) read.textContent = "READ ALOUD: " + (voiceOn ? (NARRATION && NARRATION.available() ? "ON" : "NO VOICE") : "OFF");
    const r = $(".voice-replay"); if (r) r.hidden = !(voiceOn && NARRATION && NARRATION.available());
    document.querySelector(".ending-voice-controls").hidden = !voiceOn;
  }
  function toggleVoice() {
    announcerOn = !announcerOn; store.set("announcer", announcerOn);
    if (ANNOUNCER) { ANNOUNCER.enable(soundOn && announcerOn); if (soundOn && announcerOn) ANNOUNCER.preload(); }
    voiceUI();
  }
  function toggleRead() {
    voiceOn = !voiceOn; store.set("readaloud", voiceOn);
    if (NARRATION) { NARRATION.activate(); NARRATION.enable(voiceOn); }
    voiceUI();
  }
  if (ANNOUNCER) ANNOUNCER.enable(soundOn && announcerOn);
  let titlePrompted = false;
  const unlockVoice = () => {
    if (NARRATION) NARRATION.activate();
    if (ANNOUNCER && soundOn && announcerOn) {
      const prompt = !titlePrompted && !$("#title-screen").hidden;
      if (prompt) titlePrompted = true;
      ANNOUNCER.preload().then(() => { if (prompt && !$("#title-screen").hidden) callout("press_start"); });
    }
  };
  document.addEventListener("pointerdown", unlockVoice, true);
  document.addEventListener("keydown", unlockVoice, true);
  if (NARRATION) {
    NARRATION.enable(voiceOn);
    window.addEventListener("nightshiftvoices", voiceUI);
    document.addEventListener("visibilitychange", () => { if (document.hidden) cancelVoice(); });
  }
  document.querySelectorAll(".hud-voice").forEach(b => b.addEventListener("click", toggleVoice));
  $(".voice-replay").addEventListener("click", () => { if (NARRATION) NARRATION.replay(); });
  voiceUI();
  try { PHONE.addEventListener("change", () => { voiceUI(); hudSound(); }); } catch (_) {}

  // ------------------------------------------------------------------ effects
  function flash(cls, ms) { if (reduced) return; body.classList.add(cls); setTimeout(() => body.classList.remove(cls), ms || 450); }
  function attackFx(on) {
    const vp = $(".viewport"), pk = $(".packets");
    vp.classList.toggle("attacking", on); pk.replaceChildren();
    if (on && !reduced) for (let i = 0; i < 4; i++) { const p = el("span", "packet"); p.dataset.n = i; pk.append(p); }
  }

  // ------------------------------------------------------------------ typewriter
  let typing = null;
  function typeInto(node, text, done) {
    if (typing) { clearInterval(typing.id); typing = null; }
    if (reduced || !text) { node.textContent = text || ""; if (done) done(); return; }
    let i = 0; node.textContent = "";
    typing = { finish() { clearInterval(this.id); typing = null; node.textContent = text; if (done) done(); } };
    typing.id = setInterval(() => { i += 2; node.textContent = text.slice(0, i); if (i >= text.length) typing.finish(); }, 18);
  }

  // ------------------------------------------------------------------ buttons (raised, lit) + keyboard
  let buttons = [], lit = 0;
  function setButtons(container, specs) {
    container.replaceChildren();
    buttons = specs.map((s, i) => {
      const b = el("button", "btn-raised" + (s.small ? " small" : "") + (s.cls ? " " + s.cls : ""));
      b.type = "button"; b.dataset.key = s.key || String(i + 1);
      b.append(el("span", "key", s.keyLabel || s.key || String(i + 1)), el("span", "label", s.label));
      b.addEventListener("click", () => press(i));
      b.addEventListener("mouseenter", () => light(i));
      container.append(b);
      b._act = s.act;
      return b;
    });
    light(0); voiceUI();
  }
  function light(i) { if (!buttons.length) return; lit = clamp(i, 0, buttons.length - 1); buttons.forEach((b, n) => b.classList.toggle("lit", n === lit)); }
  function press(i) {
    const b = buttons[i]; if (!b || b.disabled) return;
    if (typing) { typing.finish(); return; }
    cancelVoice();
    b.classList.add("pressed"); beep("pick");
    setTimeout(() => { b.classList.remove("pressed"); if (b._act) b._act(); }, reduced ? 0 : 120);
  }
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") { escape(); e.preventDefault(); return; }
    if (e.key === "v" || e.key === "V") { toggleVoice(); e.preventDefault(); return; }
    if (e.key === "r" || e.key === "R") { if (NARRATION) NARRATION.replay(); e.preventDefault(); return; }
    if ((e.key === "Enter" || e.key === " ") && document.activeElement && document.activeElement.matches(".hud-menu, .hud-sound, .hud-voice, .voice-replay, .ending-replay, .ending-stats")) return;
    if (typing && (e.key === "Enter" || e.key === " ")) { typing.finish(); e.preventDefault(); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowRight") { light(lit + 1); beep("move"); e.preventDefault(); }
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") { light(lit - 1); beep("move"); e.preventDefault(); }
    else if (e.key === "Enter" || e.key === " ") { press(lit); e.preventDefault(); }
    else if (/^[1-4]$/.test(e.key)) { const i = buttons.findIndex(b => b.dataset.key === e.key); if (i >= 0) { light(i); press(i); } }
    else if (e.key === "s" || e.key === "S") toggleSound();
  });
  function toggleSound() {
    cancelVoice();
    soundOn = !soundOn; store.set("sound", soundOn);
    if (ANNOUNCER) { ANNOUNCER.enable(soundOn && announcerOn); if (soundOn && announcerOn) ANNOUNCER.preload(); }
    try { if (MUSIC()) MUSIC().enable(soundOn); } catch (e) { /* ignore */ }
    if (soundOn) music(currentTrack); beep("pick");
    const b = buttons.find(x => x.dataset.key === "S"); if (b) b.querySelector(".label").textContent = "SOUND: " + (soundOn ? "ON" : "OFF");
    hudSound();
  }
  // in-game music button in the HUD (operator 2026-12-04), kept in step with the S key and the title toggle
  function hudSound() { const h = $(".hud-sound"); if (!h) return; h.textContent = (PHONE.matches ? "♪ " : "♪ MUSIC ") + (soundOn ? "ON" : "OFF"); h.setAttribute("aria-pressed", String(soundOn)); h.classList.toggle("on", soundOn); }
  { const h = $(".hud-sound"); if (h) { h.addEventListener("click", (e) => { e.stopPropagation(); toggleSound(); h.blur(); }); hudSound(); } }

  // ------------------------------------------------------------------ way back to the menus (operator 2026-12-04)
  // In play: ☰ MENU / Esc asks before quitting to the title (progress in the stage is lost). On the title: Esc or
  // ARCADE MENU goes back to the arcade's game launcher (Night Shift is served at /arcade/night-shift/).
  const ARCADE_MENU = "../";
  let quitSaved = null;
  function askQuit() {
    if ($("#hud").hidden || !$("#vs-screen").hidden || !$("#quit-screen").hidden) return;
    cancelVoice(); if (typing) typing.finish();
    quitSaved = { buttons, lit };
    $("#quit-screen").hidden = false;
    setButtons($("#quit-actions"), [
      { key: "1", keyLabel: "ENTER", label: "KEEP PLAYING", act: resumeQuit },
      { key: "2", label: "QUIT TO TITLE", act: () => { $("#quit-screen").hidden = true; quitSaved = null; attackFx(false); showOutcome(null); title(); } },
    ]);
  }
  function resumeQuit() {
    $("#quit-screen").hidden = true;
    if (quitSaved) { buttons = quitSaved.buttons; light(quitSaved.lit); quitSaved = null; }
  }
  function escape() {
    if (!$("#quit-screen").hidden) return resumeQuit();
    if (!$("#title-screen").hidden) { location.href = ARCADE_MENU; return; }
    askQuit();
  }
  { const m = $(".hud-menu"); if (m) {
    m.addEventListener("click", (e) => { e.stopPropagation(); m.blur(); askQuit(); });
    const label = () => { m.textContent = PHONE.matches ? "☰" : "☰ MENU"; m.setAttribute("aria-label", "Menu"); };
    label(); try { PHONE.addEventListener("change", label); } catch (_) { /* old browsers */ }
  } }

  // ------------------------------------------------------------------ screens
  function only(...ids) {
    for (const id of ["title-screen", "vs-screen", "hud", "stage", "ending-screen"]) $("#" + id).hidden = !ids.includes(id);
  }
  function setTrack(name) { currentTrack = name; if (soundOn) music(name); }
  // Feedback words come from the announcer's manifest so the screen says what the voice says; built-in words if the
  // manifest isn't available. `reuse` keeps the same pick when the group matches (pop text and card title agree).
  const FEEDBACK_DEFAULT = { good_call: "GOOD CALL!", blocked: "BLOCKED!", ouch: "OUCH!", breach: "BREACH!", predictable: "PREDICTABLE." };
  function feedback(group, reuse) {
    if (reuse && reuse.group === group) return reuse;
    let c = null; try { c = ANNOUNCER && ANNOUNCER.choose(group); } catch (_) { c = null; }
    return c && c.text ? { group, id: c.id, text: c.text } : { group, id: group, text: FEEDBACK_DEFAULT[group] || "" };
  }
  // ---------------------------------------------------------------- animation hooks (styled and animated in arcade.css)
  const ANIMS = ["anim-attack", "anim-counter", "anim-block", "anim-hit", "anim-breach", "anim-ko"];
  function animate(cls, pop, ms) {
    const vp = $(".viewport"), pt = $(".pop-text");
    vp.classList.remove(...ANIMS); void vp.offsetWidth;   // restart the animation if it's the same one again
    vp.classList.add(cls);
    if (pop) { pt.textContent = pop; pt.classList.remove("pop"); void pt.offsetWidth; pt.classList.add("pop"); }
    setTimeout(() => { vp.classList.remove(cls); pt.classList.remove("pop"); }, ms || 1100);
  }
  function meterFx(before) {
    for (const [name, now] of [["trust", S.trust], ["threat", S.threat]]) {
      const m = $(`.meter[data-meter=${name}]`); if (!m || before[name] === now) continue;
      const worse = name === "threat" ? now > before[name] : now < before[name];
      m.classList.remove("hit", "gain"); void m.offsetWidth; m.classList.add(worse ? "hit" : "gain");
      setTimeout(() => m.classList.remove("hit", "gain"), 700);
    }
  }
  const snap = () => ({ trust: S.trust, threat: S.threat });
  function vs(attacker, name, stageTitle, then) {
    const scr = $("#vs-screen");
    scr.querySelector(".right .vs-portrait").src = `art/portrait-${attacker}.svg`;
    scr.querySelector(".right .vs-portrait").alt = name;
    scr.querySelector(".right .vs-name").textContent = name;
    scr.querySelector(".vs-stage").textContent = stageTitle;
    only("vs-screen"); narrate(stageTitle + ". Versus " + name); scr.classList.remove("go"); void scr.offsetWidth; scr.classList.add("go");
    beep(attacker === "boss" ? "boss" : "pick");
    const timers = [];
    // stage, attacker, FIGHT back to back (no cutting each other off); the screen waits for the chain to finish
    const stageId = attacker === "boss" ? "final_stage" : ["stage_one", "stage_two", "stage_three", "stage_four"][S.stage];
    let spoken = 0;
    try { if (ANNOUNCER) spoken = ANNOUNCER.chain(reduced ? [stageId] : [stageId, attacker === "boss" ? "sovereign" : attacker, "fight"], .08); } catch (_) {}
    let done = false;
    const go = () => { if (done) return; done = true; timers.forEach(clearTimeout); if (ANNOUNCER) ANNOUNCER.cancel(); document.removeEventListener("keydown", skip, true); scr.removeEventListener("click", go); cancelVoice(); then(); };
    const skip = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); go(); } };
    document.addEventListener("keydown", skip, true); scr.addEventListener("click", go);
    setTimeout(go, reduced ? Math.max(600, spoken * 1000 + 150) : Math.max(2200, spoken * 1000 + 250));
  }
  function hud() {
    const set = (name, v) => {
      const m = $(`.meter[data-meter=${name}]`); if (!m) return;
      m.querySelector(".meter-fill").style.width = clamp(v, 0, 100) + "%";
      m.querySelector(".meter-value").textContent = String(Math.round(clamp(v, 0, 100)));
      m.classList.toggle("low", name === "threat" ? v >= 70 : v <= 30);
    };
    set("trust", S.trust); set("threat", S.threat);
    const bb = $(".boss-bar"); bb.hidden = !S.inBoss;
    if (S.inBoss) {
      bb.querySelector(".boss-name").textContent = STORY.boss.name;
      bb.querySelector(".meter-fill").style.width = clamp(S.boss, 0, 100) + "%";
      bb.querySelector(".boss-phase").textContent = phase().name || "";
    }
  }

  let STORY = null, S = null;
  function fresh() { return { trust: STORY.start.trust, threat: 0, boss: 100, stage: 0, phase: 0, turn: null,
    inBoss: false, lastTag: null, best: 0, ok: 0, bad: 0, breaches: 0, checkpoint: null }; }
  const stage = () => STORY.stages[S.stage];
  const phase = () => STORY.boss.phases[S.phase];
  const block = () => S.inBoss ? phase() : stage();

  function title() {
    callout("press_start");
    if (NARRATION) NARRATION.clear();
    body.classList.remove("glitch"); setTrack("title");
    only("title-screen");
    setButtons($("#title-actions"), [
      { key: "1", keyLabel: "ENTER", label: "PRESS START", act: start },
      { key: "2", label: "HOW TO PLAY", act: howto },
      { key: "S", label: "SOUND: " + (soundOn ? "ON" : "OFF"), small: true, act: toggleSound },
      { key: "V", label: "VOICE OFF", small: true, cls: "voice-toggle", act: toggleVoice },
      { key: "4", label: "READ ALOUD: OFF", small: true, cls: "read-toggle", act: toggleRead },
      { key: "3", label: "ARCADE MENU", small: true, act: () => { location.href = ARCADE_MENU; } },
    ]);
  }
  function howto() {
    only("stage"); attackFx(false); $(".viewport").dataset.attacker = "phisher";
    showOutcome(null);
    say("HOW TO PLAY", (STORY.howto || []).join(" "));
    setButtons($("#actions"), [{ key: "1", keyLabel: "ENTER", label: "BACK TO TITLE", act: title }]);
  }
  function start() { S = fresh(); beginStage(); }

  // a sequence of narration lines, one per Enter, then `then`
  function lines(speaker, list, then, label) {
    let i = 0;
    const next = () => {
      if (i >= list.length) { then(); return; }
      say(speaker, list[i++]);
      setButtons($("#actions"), [{ key: "1", keyLabel: "ENTER", label: i >= list.length ? (label || "READY") : "NEXT", act: next }]);
    };
    showOutcome(null); next();
  }
  function say(speaker, text, seen) {
    $(".dialogue .speaker").textContent = speaker;
    const s = $(".dialogue .seen"); s.hidden = !seen; s.textContent = seen || "";
    typeInto($(".dialogue .line"), text);
    narrate([text, seen].filter(Boolean).join(". "));
  }
  function setScene(attacker, label) {
    only("hud", "stage");
    $(".viewport").dataset.attacker = attacker;
    $(".sprite.attacker").src = `art/${attacker}.svg`;
    $(".sprite.attacker").alt = attacker === "boss" ? STORY.boss.name : "The attacker";
    $(".stage-label").textContent = label;
    hud();
  }

  function beginStage() {
    S.inBoss = false; S.threat = 0; S.lastTag = null;
    const st = stage();
    S.checkpoint = { trust: S.trust, best: S.best, ok: S.ok, bad: S.bad, breaches: S.breaches, stage: S.stage };
    const names = { phisher: "THE PHISHER", guesser: "THE GUESSER", thief: "THE THIEF", intruder: "THE INTRUDER" };
    setTrack(names[st.attacker] ? "stage:" + st.attacker : "stage");
    vs(st.attacker, names[st.attacker] || "THE ATTACKER", `${st.name} · ${st.title}`, () => {
      setScene(st.attacker, `${st.name} · ${st.title}`);
      attackFx(false);
      lines("SYSTEM", st.intro || [], () => playTurn(st.turns[0].id), "FIGHT");
    });
  }
  function beginBoss() {
    S.inBoss = true; S.phase = 0; S.boss = 100; S.threat = 0; S.lastTag = null;
    S.checkpoint = { trust: S.trust, best: S.best, ok: S.ok, bad: S.bad, breaches: S.breaches, boss: true };
    setTrack("boss");
    vs("boss", STORY.boss.name, "FINAL STAGE", () => {
      setScene("boss", "FINAL STAGE · " + STORY.boss.name);
      body.classList.add("glitch"); beep("boss");
      lines(STORY.boss.name, STORY.boss.intro || [], beginPhase, "FIGHT");
    });
  }
  function beginPhase() {
    const ph = phase(); hud();
    callout(["phase_scan", "phase_breach", "phase_hold"][S.phase]);
    lines("SYSTEM", ph.intro || [ph.name], () => playTurn(ph.turns[0].id), "FIGHT");
  }

  function turnById(id) { return block().turns.find(t => t.id === id); }
  function playTurn(id) {
    const t = turnById(id); S.turn = t;
    // the attacker moves first
    S.threat = clamp(S.threat + (t.push || 0), 0, 100);
    const before = snap(); attackFx(true); hud(); meterFx(before);
    animate("anim-attack", null, 900);
    if (S.inBoss) { flash("glitch", 600); }
    showOutcome(null);
    const speaker = S.inBoss ? STORY.boss.name : "INCOMING";
    say(speaker, t.event, t.seen);
    offerChoices(t);
  }
  function shuffled(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function offerChoices(t) {
    // the best answer must not sit in the same slot every time: new order every turn
    setButtons($("#actions"), shuffled(t.choices).map((c, i) => ({ key: String(i + 1), label: c.label, act: () => choose(t, c) })));
  }
  function breach(then) {
    const before = snap();
    const rules = STORY.rules || {};
    S.trust = clamp(S.trust - (rules.breach_trust ?? 15), 0, 100); S.threat = rules.breach_threat ?? 60; S.breaches += 1; hud(); meterFx(before);
    const br = feedback("breach"); callout(br.id); animate("anim-breach", br.text, 1300);
    beep("breach"); flash("shake", 500); flash("flash-bad", 500);
    showOutcome({ cls: "bad", title: br.text, text: "The attack got through, and people noticed. You lose TRUST.", why: "When the threat bar fills up, the attacker breaks in. Bring it down with good calls.",
      cont: then });
  }
  function choose(t, c) {
    cancelVoice();
    const e = Object.assign({ threat: 0, trust: 0, boss: 0 }, c.effect || {});
    let taunt = "";
    if (S.inBoss && c.tag && c.tag === S.lastTag) {
      for (const k of Object.keys(e)) e[k] = e[k] < 0 ? Math.ceil(e[k] / 2) : Math.floor(e[k] / 2);
      taunt = "Predictable.";
    }
    S.lastTag = c.tag || null;
    const before = snap();
    S.threat = clamp(S.threat + e.threat, 0, 100);
    S.trust = clamp(S.trust + e.trust, 0, 100);
    if (S.inBoss) S.boss = clamp(S.boss + e.boss, 0, 100);
    S[c.quality === "best" ? "best" : c.quality === "ok" ? "ok" : "bad"] += 1;
    attackFx(false); hud(); meterFx(before);
    const q = c.quality === "best" ? "good" : c.quality === "ok" ? "ok" : "bad";
    // the on-screen words are the announcer's words (operator 2026-12-04): pick the variant once, show it, say it
    const fb = feedback(taunt ? "predictable" : q === "good" ? "good_call" : q === "ok" ? "blocked" : "ouch");
    const verdict = taunt ? fb : q === "good" ? feedback("good_call", fb) : q === "ok" ? feedback("blocked", fb) : feedback("ouch", fb);
    animate(q === "good" ? "anim-counter" : q === "ok" ? "anim-block" : "anim-hit", fb.text);
    callout(fb.id);
    beep(q); flash(q === "bad" ? "flash-bad" : "flash-good"); if (q === "bad") flash("shake", 400);
    const next = () => {
      if (S.threat >= 100) return breach(() => afterChecks(t, c));
      afterChecks(t, c);
    };
    showOutcome({ cls: q, title: verdict.text,
      text: (taunt ? STORY.boss.name + ": " + fb.text + " " : "") + (c.result || ""), why: c.why ? "WHY: " + c.why : "", cont: next });
  }
  function afterChecks(t, c) {
    if (S.trust <= 0) return lose("trust");
    if (S.inBoss && S.boss <= 0) return bossDown();
    advance(t, c);
  }
  function advance(t, c) {
    const list = block().turns;
    let nextId = c.next;
    if (!nextId) { const i = list.indexOf(t); nextId = i >= 0 && i + 1 < list.length ? list[i + 1].id : null; }
    if (nextId) return playTurn(nextId);
    // block finished
    if (S.inBoss) {
      if (S.phase + 1 < STORY.boss.phases.length) {
        S.phase += 1;
        const taunts = STORY.boss.taunts || [];
        return lines(STORY.boss.name, taunts.length ? [taunts[S.phase % taunts.length]] : [], beginPhase, "NEXT PHASE");
      }
      // every phase played but integrity left: it slips away, and the shift is lost
      return lines(STORY.boss.name, ["You slowed me down. You did not stop me."], () => ending("escaped"), "...");
    }
    const st = stage();
    lines("SYSTEM", (st.outro || []).concat(st.lesson ? ["LESSON: " + st.lesson] : []), () => {
      if (S.stage + 1 < STORY.stages.length) { S.stage += 1; beginStage(); } else beginBoss();
    }, "NEXT STAGE");
  }
  function bossDown() {
    callout("system_down");
    body.classList.remove("glitch"); attackFx(false); beep("win");
    animate("anim-ko", "SYSTEM DOWN", 2000);
    lines(STORY.boss.name, STORY.boss.defeat || [], () => ending("win"), "DAWN");
  }
  function lose(why) {
    attackFx(false); body.classList.remove("glitch");
    ending("lose_trust");
  }

  function showOutcome(o) {
    const box = $(".outcome");
    box.hidden = !o; box.className = "outcome" + (o ? " " + o.cls : "");
    if (!o) return;
    $(".actions#actions").replaceChildren();
    box.querySelector(".outcome-title").textContent = o.title;
    box.querySelector(".outcome-text").textContent = o.text;
    box.querySelector(".why").textContent = o.why || "";
    narrate([o.title, o.text, o.why].filter(Boolean).join(". "));
    setButtons($("#outcome-actions"), [{ key: "1", keyLabel: "ENTER", label: "CONTINUE", cls: "continue", act: () => { cancelVoice(); box.hidden = true; o.cont(); } }]);
  }

  function ending(kind) {
    callout({win:"shift_survived", lose_trust:"relieved", escaped:"escaped"}[kind]);
    only("ending-screen"); setTrack(kind === "win" ? "win" : "lose");
    const scr = $("#ending-screen");
    scr.className = "overlay " + (kind === "win" ? "win" : "lose");
    scr.querySelector(".ending-title").textContent = kind === "win" ? "SHIFT SURVIVED" : kind === "lose_trust" ? "RELIEVED OF DUTY"
      : kind === "escaped" ? "IT GOT AWAY" : "THE NETWORK FALLS";
    const txt = scr.querySelector(".ending-text"); txt.replaceChildren();
    const endLines = kind === "escaped"
      ? ["NULL SOVEREIGN is still inside when the sun comes up.", "It learned from every move you repeated. Mix up your defences, and finish it before it finishes the night."]
      : (STORY.endings || {})[kind] || [];
    for (const l of endLines) txt.append(el("p", "", l));
    if (kind === "win") {
      txt.append(el("p", "dim", "WHAT YOU LEARNED:"));
      for (const st of STORY.stages) if (st.lesson) txt.append(el("p", "lesson", "· " + st.lesson));
    }
    const dl = scr.querySelector(".stats"); dl.replaceChildren();
    for (const [k, v] of [["BEST CALLS", S.best], ["OKAY CALLS", S.ok], ["MISTAKES", S.bad], ["BREACHES", S.breaches], ["TRUST LEFT", S.trust]])
      dl.append(el("dt", "", k), el("dd", "", String(v)));
    const endingSpeech = [scr.querySelector(".ending-title").textContent, ...Array.from(txt.children, p => p.textContent)].join(". ");
    narrate(endingSpeech);
    const specs = [];
    if (kind !== "win" && S.checkpoint) specs.push({ key: "1", keyLabel: "ENTER", label: S.checkpoint.boss ? "RETRY THE BOSS" : "RETRY THIS STAGE", act: retry });
    specs.push({ key: String(specs.length + 1), keyLabel: specs.length ? String(specs.length + 1) : "ENTER", label: kind === "win" ? "PLAY AGAIN" : "START OVER", act: start });
    specs.push({ key: String(specs.length + 1), label: "TITLE SCREEN", act: title });
    scr.querySelector(".ending-replay").onclick = () => narrate(endingSpeech);
    scr.querySelector(".ending-stats").onclick = () => narrate(Array.from(dl.children).map(x => x.textContent).join(". "));
    setButtons($("#ending-actions"), specs);
    store.set("best", Math.max(store.get("best", 0), kind === "win" ? S.best : 0));
  }
  function retry() {
    cancelVoice();
    const c = S.checkpoint;
    Object.assign(S, { trust: Math.max(c.trust, 50), best: c.best, ok: c.ok, bad: c.bad, breaches: c.breaches });
    if (c.boss) beginBoss(); else { S.stage = c.stage; beginStage(); }
  }

  fetch("story.json", { credentials: "omit" }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(s => { STORY = s; title(); })
    .catch(e => { only("title-screen"); $(".tagline").textContent = "Couldn't load the story (" + e.message + "). Open this page from a web server."; });
})();
