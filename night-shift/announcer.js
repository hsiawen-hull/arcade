/* Same-origin, gesture-unlocked arcade callouts. Fail silently when audio is unavailable. */
(() => {
  'use strict';
  let enabled = false, ctx, source, generation = 0, manifest, loading;
  const buffers = new Map();
  const bags = new Map(), lastPlayed = new Map();
  function pick(id) {
    const group = manifest && manifest.groups && manifest.groups[id];
    if (!Array.isArray(group)) return buffers.has(id) ? id : null;
    const available = group.filter(variant => typeof variant === 'string' && buffers.has(variant));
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
  function cancel() {
    generation++;
    if (source) { try { source.onended = null; source.stop(); } catch (_) {} source = null; }
    duck(false);
  }
  async function preload() {
    try {
      if (!enabled) return;
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') await ctx.resume();
      if (!loading) loading = (async () => {
        const response = await fetch('voice/manifest.json');
        if (!response.ok) throw Error('manifest');
        manifest = await response.json();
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
  function say(id) {
    try {
      cancel(); if (!enabled || document.hidden || !ctx || ctx.state !== 'running') return;
      const selected = pick(id); const buffer = buffers.get(selected); if (!buffer) return;
      const token = generation, s = ctx.createBufferSource(); source = s; s.buffer = buffer; s.connect(voiceGain());
      s.onended = () => { if (token === generation) { source = null; duck(false); } };
      duck(true); s.start();
    } catch (_) { cancel(); }
  }
  function enable(on) { enabled = !!on; if (!enabled) cancel(); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });
  window.NightShiftAnnouncer = { enable, say, preload, cancel };
})();
