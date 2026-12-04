/* Same-origin, gesture-unlocked arcade callouts. Fail silently when audio is unavailable. */
(() => {
  'use strict';
  let enabled = false, ctx, source, generation = 0, manifest, loading;
  const buffers = new Map();
  const bags = new Map(), lastPlayed = new Map();
  function pick(id) {
    const group = manifest && manifest.groups && manifest.groups[id];
    if (!Array.isArray(group)) return buffers.has(id) ? id : null;
    // text-only picks (sound off) may choose any variant in the manifest; audio picks only decoded ones
    const available = group.filter(variant => typeof variant === 'string' && (buffers.has(variant) || (!buffers.size && manifest[variant])));
    if (!available.length) return null;
    let bag = bags.get(id);
    if (!bag || !bag.length || bag.some(variant => !available.includes(variant))) {
      bag = available.slice();
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      if (bag.length > 1 && bag[bag.length - 1] === lastPlayed.get(id)) {
        [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
      }
      bags.set(id, bag);
    }
    const selected = bag.pop(); lastPlayed.set(id, selected); return selected;
  }
  const duck = on => { try { window.NightShiftMusic?.duck(on); } catch (_) {} };
  // Stop with a 25 ms fade, never a hard cut (operator 2026-12-04: "the voice in stage one is staticy" - the VS
  // callouts cut each other off mid-word with source.stop(), which clicks).
  let sourceGain = null;
  function cancel() {
    generation++;
    if (source) {
      const s = source, g = sourceGain; source = null; sourceGain = null;
      try { s.onended = null; const t = ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + .025); s.stop(t + .03); } catch (_) { try { s.stop(); } catch (__) {} }
    }
    duck(false);
  }
  const loadManifest = () => (manifestLoading = manifestLoading || fetch('voice/manifest.json').then(r => r.ok ? r.json() : null)
    .then(m => { if (m && typeof m === 'object') manifest = m; return manifest; }).catch(() => null));
  let manifestLoading = null;
  // Choose a variant of a callout group once, so the screen can show exactly the words the announcer says.
  // Works with sound off too (text only). Returns { id, text } or null when the manifest isn't loaded yet.
  function choose(group) {
    try { const id = pick(group); return id && manifest[id] ? { id, text: String(manifest[id].text || '') } : null; } catch (_) { return null; }
  }
  async function preload() {
    try {
      if (!enabled) return;
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') await ctx.resume();
      if (!loading) loading = (async () => {
        if (!(await loadManifest())) throw Error('manifest');
        await Promise.all(Object.entries(manifest).map(async ([id, entry]) => {
          try {
            if (!entry || typeof entry.file !== 'string' || !/^voice\/[a-z0-9_]+\.mp3$/.test(entry.file)) return;
            const r = await fetch(entry.file); if (!r.ok) return;
            buffers.set(id, await ctx.decodeAudioData(await r.arrayBuffer()));
          } catch (_) {}
        }));
      })().catch(() => { loading = null; });
      await loading;
    } catch (_) {}
  }
  // announcer level under the music (operator 2026-12-04: voice too loud, then still too loud: .35 -> .18): clips are mastered near full scale
  const VOICE_LEVEL = .18; let vg = null;
  function voiceGain() { if (!vg || vg.context !== ctx) { vg = ctx.createGain(); vg.gain.value = VOICE_LEVEL; vg.connect(ctx.destination); } return vg; }
  // Play a chain of clips back to back with a short gap (each entry: a group id, or an exact variant id from choose()).
  // Returns the chain's length in seconds (0 if nothing plays), so a screen can wait for it.
  function chain(ids, gap) {
    try {
      cancel(); if (!enabled || document.hidden || !ctx || ctx.state !== 'running') return 0;
      const clips = ids.map(id => buffers.get(buffers.has(id) ? id : pick(id))).filter(Boolean);
      if (!clips.length) return 0;
      const token = generation, g = ctx.createGain(); g.connect(voiceGain()); sourceGain = g;
      let t = ctx.currentTime + .01, last = null;
      clips.forEach((buffer, i) => { const s = ctx.createBufferSource(); s.buffer = buffer; s.connect(g); s.start(t); t += buffer.duration + (i < clips.length - 1 ? (gap || .08) : 0); last = s; });
      source = last;   // cancel() fades the shared gain, which silences the whole chain
      last.onended = () => { if (token === generation) { source = null; sourceGain = null; duck(false); try { g.disconnect(); } catch (_) {} } };
      duck(true);
      return t - ctx.currentTime;
    } catch (_) { cancel(); return 0; }
  }
  const say = id => chain([id]);
  function enable(on) { enabled = !!on; if (!enabled) cancel(); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });
  loadManifest();   // texts are needed even with sound off (on-screen words match the callouts)
  window.NightShiftAnnouncer = { enable, say, chain, choose, preload, cancel };
})();
