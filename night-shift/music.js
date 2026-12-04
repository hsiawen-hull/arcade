/* Original Night Shift score: all synthesis stays in this browser. */
(() => {
  'use strict';
  let context, master, trackBus, timer, enabled = false, current = null, step = 0, next = 0;
  const scores = {
    title: { bpm: 132, root: 45, notes: [0,4,7,11, 7,4,2,7, 0,5,9,12, 9,5,4,7], bass: [0,0,5,5, -3,-3,2,2] },
    stage: { bpm: 150, root: 45, notes: [0,7,3,10, 7,3,12,10, 5,12,8,15, 10,8,7,3], bass: [0,0,-3,-3, 5,5,2,2] },
    boss: { bpm: 172, root: 40, notes: [0,1,7,8, 0,12,10,7, 3,4,10,11, 3,15,13,10], bass: [0,0,1,1, -2,-2,1,1] },
    win: { bpm: 140, root: 48, notes: [0,4,7,12, 7,12,16,12, 5,9,12,17, 12,16,19,16], bass: [0,0,5,5, -3,-3,7,7] },
    lose: { bpm: 92, root: 45, notes: [0,3,7,3, -2,1,5,1, -4,0,3,0, -5,-2,2,-2], bass: [0,0,-2,-2, -4,-4,-5,-5] }
  };
  const hz = n => 440 * Math.pow(2, (n - 69) / 12);
  function tone(bus, time, freq, length, type, volume, endFreq) {
    const osc = context.createOscillator(), gain = context.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, time);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, time + length);
    gain.gain.setValueAtTime(.0001, time); gain.gain.exponentialRampToValueAtTime(volume, time + .008);
    gain.gain.exponentialRampToValueAtTime(.0001, time + length);
    osc.connect(gain); gain.connect(bus); osc.start(time); osc.stop(time + length + .01);
  }
  function noise(bus, time, length, volume) {
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * length), context.sampleRate);
    const data = buffer.getChannelData(0); for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
    source.buffer = buffer; filter.type = 'highpass'; filter.frequency.value = 1900;
    gain.gain.setValueAtTime(volume, time); gain.gain.exponentialRampToValueAtTime(.0001, time + length);
    source.connect(filter); filter.connect(gain); gain.connect(bus); source.start(time); source.stop(time + length);
  }
  function schedule() {
    if (!enabled || !context || !current || !trackBus) return;
    const s = scores[current], duration = 60 / s.bpm / 4;
    while (next < context.currentTime + .12) {
      const i = step % 32, n = s.notes[i % 16], bar = i >= 16 ? 12 : 0;
      tone(trackBus, next, hz(s.root + 12 + n + (bar ? 0 : 0)), duration * .78, 'square', .065);
      if (i % 2 === 0) tone(trackBus, next, hz(s.root - 12 + s.bass[Math.floor(i / 4) % 8]), duration * 1.7, 'sawtooth', .095);
      if (i % 8 === 0) tone(trackBus, next, 115, .12, 'sine', .22, 42);
      if (i % 8 === 4) noise(trackBus, next, .09, .09);
      if (i % 2 === 0) noise(trackBus, next, .025, .025);
      next += duration; step++;
    }
  }
  function stop() {
    try {
      clearInterval(timer); timer = null; current = null;
      if (trackBus && context) { const old = trackBus, t = context.currentTime; old.gain.cancelScheduledValues(t); old.gain.setValueAtTime(old.gain.value, t); old.gain.linearRampToValueAtTime(0, t + .08); setTimeout(() => { try { old.disconnect(); } catch (_) {} }, 250); trackBus = null; }
    } catch (_) {}
  }
  function enable(on) {
    try {
      enabled = !!on;
      if (!enabled) { stop(); if (master && context) master.gain.setTargetAtTime(0, context.currentTime, .015); return; }
      const Audio = window.AudioContext || window.webkitAudioContext; if (!Audio) return;
      if (!context) { context = new Audio(); master = context.createGain(); master.gain.value = .22; master.connect(context.destination); }
      master.gain.setTargetAtTime(.22, context.currentTime, .02);
      if (context.state === 'suspended') { const promise = context.resume(); if (promise && promise.catch) promise.catch(() => {}); }
    } catch (_) {}
  }
  function play(name) {
    try {
      if (!enabled || !context || !scores[name] || current === name) return;
      stop(); current = name; trackBus = context.createGain(); trackBus.gain.setValueAtTime(0, context.currentTime); trackBus.gain.linearRampToValueAtTime(1, context.currentTime + .1); trackBus.connect(master);
      step = 0; next = context.currentTime + .04; schedule(); timer = setInterval(schedule, 25);
    } catch (_) {}
  }
  function sfx(name) {
    try {
      if (!enabled || !context || !master) return;
      const patterns = { move:[740], pick:[480,720], good:[523,659,880], ok:[440,550], bad:[240,150], breach:[130,90,65], boss:[110,116,82], win:[523,659,784,1047] };
      const notes = patterns[name]; if (!notes) return;
      const t = context.currentTime + .01;
      notes.forEach((f,i) => tone(master,t+i*.075,f,name === 'breach' ? .19 : .11,'square',.12));
      if (name === 'bad' || name === 'breach' || name === 'boss') noise(master,t,.12,.1);
    } catch (_) {}
  }
  window.NightShiftMusic = { enable, play, stop, sfx };
})();
