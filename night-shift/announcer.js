/* Same-origin, gesture-unlocked arcade callouts. Fail silently when audio is unavailable. */
(() => {
  'use strict';
  let enabled = false, ctx, source, generation = 0, manifest, loading;
  const buffers = new Map();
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
            if (!/^voice\/[a-z0-9_]+\.mp3$/.test(entry.file)) return;
            const r = await fetch(entry.file); if (!r.ok) return;
            buffers.set(id, await ctx.decodeAudioData(await r.arrayBuffer()));
          } catch (_) {}
        }));
      })().catch(() => { loading = null; });
      await loading;
    } catch (_) {}
  }
  function say(id) {
    try {
      cancel(); if (!enabled || document.hidden || !ctx || ctx.state !== 'running') return;
      const buffer = buffers.get(id); if (!buffer) return;
      const token = generation, s = ctx.createBufferSource(); source = s; s.buffer = buffer; s.connect(ctx.destination);
      s.onended = () => { if (token === generation) { source = null; duck(false); } };
      duck(true); s.start();
    } catch (_) { cancel(); }
  }
  function enable(on) { enabled = !!on; if (!enabled) cancel(); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });
  window.NightShiftAnnouncer = { enable, say, preload, cancel };
})();
