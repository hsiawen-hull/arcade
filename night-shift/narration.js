/* Optional speech: only voices the browser identifies as local are eligible. */
(() => {
  'use strict';
  let enabled = false, activated = false, voice = null, current = '', utterance = null, generation = 0, watchdog = null;
  const synth = window.speechSynthesis;
  const duck = on => { try { if (window.NightShiftMusic) window.NightShiftMusic.duck(on); } catch (_) {} };
  function discover() {
    try {
      const voices = synth && typeof synth.getVoices === 'function' ? synth.getVoices() : [];
      voice = voices.find(v => v.localService === true && /^en(?:[-_]|$)/i.test(v.lang || '')) || null;
    } catch (_) { voice = null; }
    try { window.dispatchEvent(new Event('nightshiftvoices')); } catch (_) {}
    return !!voice;
  }
  function cancel() {
    generation++; clearTimeout(watchdog); watchdog = null;
    if (utterance) { utterance.onend = null; utterance.onerror = null; utterance.onstart = null; utterance = null; }
    try { if (synth) synth.cancel(); } catch (_) {}
    duck(false);
  }
  function speak(text) {
    try {
      cancel(); current = String(text || '').trim();
      if (!enabled || !activated || !current || document.hidden || !discover() || typeof window.SpeechSynthesisUtterance !== 'function') return;
      const token = generation, u = new SpeechSynthesisUtterance(current);
      u.voice = voice; u.lang = voice.lang; utterance = u;
      const finish = () => { if (token !== generation) return; clearTimeout(watchdog); watchdog = null; utterance = null; duck(false); };
      u.onstart = () => { if (token === generation) duck(true); };
      u.onend = finish; u.onerror = finish;
      duck(true);
      watchdog = setTimeout(() => { if (token === generation) cancel(); }, Math.min(120000, Math.max(15000, current.length * 110 + 10000)));
      synth.speak(u);
    } catch (_) { cancel(); }
  }
  function enable(on) { try { enabled = !!on; if (!enabled) cancel(); else discover(); } catch (_) {} }
  function activate() { try { activated = true; discover(); } catch (_) {} }
  function clear() { cancel(); current = ''; }
  function replay() { try { if (current) speak(current); } catch (_) {} }
  try { if (synth && synth.addEventListener) synth.addEventListener('voiceschanged', discover); } catch (_) {}
  window.NightShiftNarration = { enable, activate, speak, cancel, clear, replay, available: () => !!voice };
})();
