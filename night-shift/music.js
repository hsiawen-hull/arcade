/* Harborview: Night Shift — original Web Audio arcade score. */
(() => {
  'use strict';
  // mix (operator 2026-12-04: "voice is too loud, music too low"): master 0.22 -> 0.6, duck to 50% not 25%
  const MASTER = .6, DUCK = .5;
  let ctx, master, musicGain, noiseBuffer, enabled = false, current = null, timer = null, ducked = false, duckTimer = null;
  let bus = null, effects = null, step = 0, next = 0, score, variant = '';
  const hz = n => 440 * Math.pow(2, (n - 69) / 12);
  // Each string is one bar of eight eighth notes. -1 is a rest. Every
  // melody below has eight independently written bars (antecedent/consequent).
  const melody = rows => rows.map(row => row.split(' ').map(Number));
  const scores = {
    title: {
      bpm:132, root:48,
      a:melody(['7 12 11 7 4 -1 7 9','12 -1 14 12 9 -1 7 -1','9 12 14 16 14 12 9 7','5 -1 7 9 7 -1 4 -1','7 12 11 7 4 -1 7 9','16 -1 14 12 11 -1 9 -1','12 14 16 19 16 14 12 11','9 7 5 7 4 -1 -1 -1']),
      b:melody(['16 -1 14 12 14 -1 16 19','17 16 14 12 9 -1 12 -1','14 -1 16 17 16 14 12 9','11 -1 12 14 7 -1 -1 -1','16 -1 14 12 14 -1 16 19','21 19 17 16 14 -1 12 -1','14 16 17 19 17 16 14 11','12 -1 7 9 12 -1 -1 -1']),
      bridge:melody(['4 -1 -1 7 9 -1 7 -1','5 -1 -1 9 12 -1 9 -1','7 -1 11 -1 12 -1 11 9','7 -1 -1 -1 4 -1 -1 -1','9 -1 -1 12 14 -1 12 -1','11 -1 -1 14 16 -1 14 -1','17 16 14 12 11 9 7 5','7 -1 11 14 12 -1 -1 -1']),
      harmony:{intro:'0M 5M 9m 7M 0M 5M 2m 7M',a:'0M 5M 9m 7M 0M 5M 2m 7M',b:'5M 7M 4m 9m 2m 5M 7M 7M',bridge:'9m 4m 5M 0M 2m 9m 5M 7M',out:'5M 7M 9m 4m 5M 2m 7M 7M'},
      form:['intro','a','a2','b','bridge','a','b','a2','out']
    },
    stage: {
      bpm:150, root:45,
      a:melody(['12 12 10 7 10 -1 7 3','7 10 12 15 12 -1 10 7','8 8 12 10 8 -1 7 5','7 10 7 5 3 -1 2 -1','12 12 10 7 10 -1 7 3','15 14 12 10 12 -1 15 -1','17 15 12 10 8 10 12 7','10 7 5 3 2 -1 -1 -1']),
      b:melody(['15 -1 14 12 10 12 15 -1','17 15 12 10 12 -1 10 7','12 15 19 17 15 -1 12 10','8 -1 10 12 7 -1 -1 -1','15 -1 14 12 10 12 15 -1','19 17 15 12 14 -1 15 -1','17 19 20 19 17 15 14 12','10 12 14 10 7 -1 -1 -1']),
      bridge:melody(['3 -1 -1 7 -1 10 -1 7','5 -1 -1 8 -1 12 -1 8','7 -1 10 -1 12 -1 10 -1','8 -1 -1 -1 7 -1 -1 -1','3 -1 7 10 -1 12 10 7','5 -1 8 12 -1 15 12 8','7 8 10 12 14 15 17 15','14 12 10 8 7 -1 2 -1']),
      harmony:{intro:'0m 0m 8M 7M 0m 3M 5m 7M',a:'0m 8M 3M 10M 0m 8M 5m 7M',b:'3M 10M 0m 7M 3M 8M 5m 7M',bridge:'5m 5m 8M 8M 0m 0m 5m 7M',out:'0m 8M 5m 7M 3M 8M 5m 7M'},
      form:['intro','a','a2','b','a','bridge','b','a2','b','out']
    },
    boss: {
      bpm:172, root:40,
      a:melody(['0 1 7 -1 0 1 10 7','0 1 7 8 7 -1 3 -1','0 1 7 -1 10 8 7 3','1 -1 0 -1 7 -1 -1 -1','0 1 7 -1 0 1 10 7','12 13 12 10 8 -1 7 -1','3 4 10 11 10 8 7 4','1 0 1 7 0 -1 -1 -1']),
      b:melody(['12 13 12 10 7 8 7 3','10 -1 12 13 12 -1 8 7','15 13 12 10 12 13 15 -1','13 12 10 8 7 -1 3 -1','12 13 12 10 7 8 7 3','15 16 15 13 12 -1 10 -1','8 10 12 13 15 13 12 10','8 7 4 3 1 -1 0 -1']),
      bridge:melody(['0 -1 1 -1 7 -1 6 -1','3 -1 4 -1 1 -1 0 -1','7 -1 -1 8 -1 7 -1 3','1 -1 -1 -1 0 -1 -1 -1','0 1 -1 7 0 1 -1 8','3 4 -1 10 3 4 -1 11','7 8 10 11 12 13 15 13','12 10 8 7 4 3 1 -1']),
      harmony:{intro:'0m 1M 0m 10m 0m 1M 3M 1M',a:'0m 1M 0m 10m 0m 1M 3M 1M',b:'3M 1M 8M 7M 3M 1M 5m 7M',bridge:'0m 0m 1M 1M 3m 3m 1M 7M',out:'0m 1M 3M 1M 0m 8M 1M 7M'},
      form:['intro','a','a2','b','a','bridge','b','a2','b','a','out']
    },
    win: {
      bpm:120, root:48,
      a:melody(['12 16 19 -1 24 -1 19 16','17 16 14 12 14 -1 19 -1','16 19 21 -1 19 16 14 12','14 -1 12 -1 7 -1 -1 -1','12 16 19 -1 24 -1 19 16','21 19 17 16 14 -1 12 -1','14 16 17 19 21 19 17 14','16 -1 12 -1 7 -1 -1 -1']),
      b:melody(['7 -1 12 -1 16 -1 14 12','9 -1 12 -1 14 -1 12 -1','7 -1 9 12 14 -1 16 -1','14 -1 12 -1 9 -1 -1 -1','7 -1 12 -1 16 -1 14 12','17 -1 16 14 12 -1 9 -1','11 -1 12 14 16 -1 14 11','12 -1 7 -1 4 -1 -1 -1']),
      bridge:melody(['4 -1 7 -1 12 -1 11 -1','9 -1 7 -1 5 -1 -1 -1','9 -1 12 -1 14 -1 12 -1','11 -1 7 -1 4 -1 -1 -1','5 -1 9 -1 12 -1 14 -1','16 -1 14 -1 12 -1 -1 -1','9 11 12 14 12 -1 11 -1','7 -1 9 -1 12 -1 -1 -1']),
      harmony:{intro:'0M 5M 0M 7M 0M 5M 2m 7M',a:'0M 5M 0M 7M 0M 5M 2m 7M',b:'0M 4m 5M 0M 9m 4m 5M 7M',bridge:'9m 4m 5M 0M 2m 5M 7M 7M',out:'5M 0M 2m 7M 9m 5M 7M 0M'},
      form:['intro','a','b','bridge','b','bridge','b','out','b','out'], loopStart:2
    },
    lose: {
      bpm:84, root:45,
      a:melody(['12 -1 10 -1 7 -1 3 -1','5 -1 3 -1 2 -1 -1 -1','7 -1 8 -1 7 -1 5 -1','3 -1 -1 -1 2 -1 -1 -1','12 -1 10 -1 7 -1 3 -1','8 -1 7 -1 5 -1 3 -1','5 -1 7 -1 3 -1 2 -1','0 -1 -1 -1 -1 -1 -1 -1']),
      b:melody(['7 -1 -1 5 3 -1 -1 -1','2 -1 3 -1 0 -1 -1 -1','5 -1 -1 7 8 -1 7 -1','5 -1 -1 -1 3 -1 -1 -1','7 -1 -1 5 3 -1 -1 -1','10 -1 8 -1 7 -1 5 -1','3 -1 5 -1 7 -1 2 -1','3 -1 -1 -1 0 -1 -1 -1']),
      bridge:melody(['3 -1 -1 -1 7 -1 -1 -1','5 -1 -1 -1 2 -1 -1 -1','8 -1 -1 -1 7 -1 -1 -1','3 -1 -1 -1 2 -1 -1 -1','5 -1 -1 7 8 -1 -1 -1','7 -1 -1 5 3 -1 -1 -1','2 -1 3 -1 5 -1 7 -1','2 -1 -1 -1 0 -1 -1 -1']),
      harmony:{intro:'0m 8M 5m 7M 0m 3M 5m 7M',a:'0m 8M 5m 7M 0m 3M 5m 7M',b:'3M 10M 0m 0m 8M 3M 5m 7M',bridge:'5m 0m 8M 3M 5m 0m 7M 7M',out:'0m 3M 8M 7M 5m 3M 7M 0m'},
      form:['intro','a','b','bridge','a2','b','out'], loopStart:1
    }
  };
  // Four separate eight-bar melodies, layered over the shared stage harmony.
  const attackers = {
    phisher:melody(['12 -1 14 15 14 -1 10 -1','12 -1 10 7 10 -1 -1 -1','8 -1 10 12 10 -1 8 -1','7 -1 5 7 3 -1 -1 -1','12 -1 14 15 17 -1 15 -1','14 -1 12 10 12 -1 -1 -1','15 -1 12 10 8 -1 10 12','7 -1 5 3 2 -1 -1 -1']),
    guesser:melody(['0 0 7 0 3 0 7 0','0 0 10 0 7 0 3 -1','8 8 3 8 7 8 3 8','10 10 7 10 2 10 7 -1','0 0 7 0 3 0 7 0','3 3 10 3 7 3 10 -1','5 5 12 5 8 5 12 8','7 7 2 7 10 7 2 -1']),
    thief:melody(['12 -1 -1 10 -1 -1 7 -1','-1 3 -1 -1 7 -1 -1 -1','8 -1 -1 -1 12 -1 10 -1','-1 7 -1 -1 5 -1 -1 -1','12 -1 -1 15 -1 -1 12 -1','-1 10 -1 -1 7 -1 -1 -1','8 -1 -1 10 -1 -1 12 -1','-1 7 -1 5 3 -1 -1 -1']),
    intruder:melody(['0 -1 0 7 0 -1 3 7','8 -1 8 3 8 -1 7 -1','3 -1 3 10 3 -1 7 10','10 -1 10 7 5 -1 2 -1','0 -1 0 7 0 -1 3 7','8 -1 8 12 10 -1 8 7','5 -1 5 12 8 -1 5 3','7 7 10 7 2 -1 -1 -1'])
  };
  Object.keys(scores).forEach(k => {
    const sc = scores[k];
    Object.keys(sc.harmony).forEach(section => {
      sc.harmony[section] = sc.harmony[section].split(' ').map(ch => [parseInt(ch,10), ch.endsWith('M')]);
    });
  });
  function disconnect(node) { try { node.disconnect(); } catch (_) {} }
  function init() {
    if (ctx) return true;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return false;
    const audio = new Audio();
    const output = audio.createGain(); output.gain.value = MASTER; output.connect(audio.destination);
    const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * .5), audio.sampleRate);
    const data = buffer.getChannelData(0); let seed = 15485863;
    for (let i=0;i<data.length;i++) { seed=(Math.imul(seed,1664525)+1013904223)|0; data[i]=(seed>>>0)/2147483648-1; }
    ctx=audio; master=output; musicGain=audio.createGain(); musicGain.gain.value=ducked ? DUCK : 1; musicGain.connect(master); noiseBuffer=buffer; return true;
  }
  function tone(target, time, frequency, duration, type, volume, endFrequency, attack) {
    const osc=ctx.createOscillator(), gain=ctx.createGain();
    osc.type=type; osc.frequency.setValueAtTime(frequency,time);
    if (endFrequency) osc.frequency.exponentialRampToValueAtTime(endFrequency,time+duration);
    gain.gain.setValueAtTime(.0001,time); gain.gain.exponentialRampToValueAtTime(volume,time+(attack||.008));
    gain.gain.exponentialRampToValueAtTime(.0001,time+duration);
    osc.connect(gain); gain.connect(target);
    osc.onended=()=>{disconnect(osc);disconnect(gain);}; osc.start(time); osc.stop(time+duration+.01);
  }
  function noise(target,time,duration,volume,cutoff) {
    const source=ctx.createBufferSource(), filter=ctx.createBiquadFilter(), gain=ctx.createGain();
    source.buffer=noiseBuffer; filter.type='highpass'; filter.frequency.value=cutoff;
    gain.gain.setValueAtTime(volume,time); gain.gain.exponentialRampToValueAtTime(.0001,time+duration);
    source.connect(filter);filter.connect(gain);gain.connect(target);
    source.onended=()=>{disconnect(source);disconnect(filter);disconnect(gain);}; source.start(time);source.stop(time+duration);
  }
  // Detuned, filtered saw pad. Each voice owns and releases its nodes.
  function pad(time, midi, duration, volume) {
    const filter=ctx.createBiquadFilter(), gain=ctx.createGain(), a=ctx.createOscillator(), b=ctx.createOscillator();
    filter.type='lowpass';filter.frequency.value=850;filter.Q.value=.4;
    a.type=b.type='sawtooth';a.frequency.value=hz(midi);b.frequency.value=hz(midi)*1.004;
    gain.gain.setValueAtTime(.0001,time);gain.gain.exponentialRampToValueAtTime(volume,time+.16);
    gain.gain.setValueAtTime(volume,time+duration-.18);gain.gain.exponentialRampToValueAtTime(.0001,time+duration);
    a.connect(filter);b.connect(filter);filter.connect(gain);gain.connect(bus);
    a.onended=()=>disconnect(a);b.onended=()=>{disconnect(b);disconnect(filter);disconnect(gain);};
    a.start(time);b.start(time);a.stop(time+duration+.01);b.stop(time+duration+.01);
  }
  function rand(n,salt) { let x=Math.imul((n+1)^salt,0x45d9f3b);x=Math.imul(x^(x>>>16),0x45d9f3b);return ((x^(x>>>16))>>>0)/4294967296; }
  function kick(t,v) { tone(bus,t,115,.13,'sine',v,42); }
  function snare(t,v) { noise(bus,t,.115,v,1100);tone(bus,t,175,.09,'triangle',v*.45,105); }
  function locate(bar) {
    const intro=score.loopStart||0, loop=score.form.length-intro;
    const block=Math.floor(bar/8);
    const cycle=block<score.form.length?0:Math.floor((block-intro)/loop);
    const pos=block<score.form.length?block:intro+(block-intro)%loop;
    return {name:score.form[pos], block:pos, inBar:bar%8, cycle};
  }
  function arrange(n,t) {
    const bar=Math.floor(n/16), s=n%16, beat=60/score.bpm, eighth=beat/2;
    const p=locate(bar), section=p.name, base=section==='a2'?'a':section;
    const harmony=score.harmony[base]||score.harmony.a;
    const chord=harmony[p.inBar], keyShift=(section==='a2' && current==='stage')?2:0;
    const root=score.root+keyShift, triad=chord[1]?[0,4,7,12]:[0,3,7,12];
    const soft=current==='lose'||(current==='win' && p.block>=2), bridge=section==='bridge';
    const intro=section==='intro', climax=section==='a2'||section==='out';
    const random=rand(bar+p.cycle*73,117), fill=p.inBar===7;
    // Sustained harmony gives the quieter sections weight on small speakers.
    if (s===0 && (soft||bridge||section==='b'||intro||climax)) {
      pad(t,root+chord[0],beat*3.9,soft?.047:.026);
      if (soft || section==='b' || climax) pad(t,root+chord[0]+triad[1]+12,beat*3.9,soft?.027:.015);
    }
    const bassSteps=soft?[0,8]:bridge?[0,8,14]:section==='b'?[0,4,7,10,14]:[0,3,6,8,11,14];
    if (bassSteps.includes(s)) {
      let d=(s===6||s===14)?7:(s===11&&random>.55?12:0);
      tone(bus,t,hz(root-12+chord[0]+d),beat*(soft?1.6:.43),'triangle',soft?.13:.115);
    }
    // Chord arpeggio: thins in the bridge, moves more urgently in the B section.
    const arpEvery=soft||bridge?4:2;
    if (s%arpEvery===0) {
      const pattern=section==='b'?[0,2,3,1,2,0,1,3]:p.cycle%2?[0,2,1,3,2,1,3,1]:[0,1,2,3,2,1,2,1];
      tone(bus,t,hz(root+12+chord[0]+triad[pattern[(s/2|0)%8]]),eighth*.72,'triangle',soft?.045:.026);
    }
    if (s%2===0) {
      let phrase=score[base]||score.a;
      let note=phrase[p.inBar][s/2];
      // Every attacker has its own eight-bar phrase and articulation, while B
      // sections answer with the shared melody. Their motifs return developed.
      if (variant && (base==='a'||base==='intro'||base==='out')) note=attackers[variant][p.inBar][s/2];
      if (intro && p.inBar<2 && s%4!==0) note=-1;
      if (section==='a2' && note>=0 && !variant && p.inBar>=4) note+=current==='boss'?0:12;
      if (p.cycle%2 && fill && s===12 && note>=0) note+=2;
      if (note>=0) {
        let octave=12, type='square', duration=eighth*(s===6||s===14?1.25:.8), vol=soft?.066:.052, bend=0, when=t;
        if (variant==='phisher') { type='triangle';vol=.09;when+=s%4===2?beat*.07:0; bend=hz(root+octave+note); }
        if (variant==='thief') { type='triangle';duration=eighth*.42;vol=.09; }
        if (variant==='guesser') { octave=0;vol=.073;duration=eighth*.62; }
        if (variant==='intruder') { octave=0;vol=.07;duration=eighth*.82; }
        let frequency=hz(root+octave+note);
        if (bend) frequency*=.94;
        tone(effects.lead,when,frequency,duration,type,vol,bend);
        if (variant==='guesser' && base!=='b') tone(effects.lead,when,hz(root+note+12),duration,'square',.027);
        if (variant==='intruder' && base!=='b') tone(effects.lead,when,hz(root+note+7),duration,'square',.035);
      }
    }
    // An answering counterline enters later, then drops out of the breakdown.
    if ((base==='b'||climax) && !soft && (s===5||s===13)) {
      const d=triad[s===5?1:2]+(p.inBar%2?0:12);
      tone(bus,t,hz(root+chord[0]+d),eighth*1.25,'triangle',.035);
    }
    // NULL SOVEREIGN accumulates an extra voice and glitches in later cycles.
    if (current==='boss' && p.cycle>0 && !bridge && s%4===2 && rand(bar*16+s,p.cycle)>.44) {
      const pitch=root+12+chord[0]+triad[(s/4|0)%3];
      tone(effects.lead,t,hz(pitch),eighth*.32,'square',.028);
      if (p.cycle%3===2) tone(effects.lead,t+eighth*.48,hz(pitch+1),eighth*.25,'square',.018);
    }
    if (!soft) {
      const half=bridge;
      if (s===0||(!half&&(s===8||(s===6&&random>.4)))||(variant==='intruder'&&s===4)||(variant==='guesser'&&s===12)) kick(t,half?.11:.19);
      if ((half?s===8:(s===4||s===12)) && (!intro||p.inBar>=2)) snare(t,half?.045:.075);
      if (s%(half?4:2)===0) noise(bus,t,.025,half?.012:.021,4800);
      if (fill && s>=12 && (s%2===0||s===15)) snare(t,.025+(s-12)*.008);
      if (s===0 && (p.inBar===0) && !intro) noise(bus,t,.34,.052,2600);
      if (variant==='guesser' && s%2===1 && !bridge) tone(bus,t,640,.035,'square',.012,320);
    } else if (s===8 && bar%2===0) noise(bus,t,.04,.013,3500);
  }
  function schedule() {
    try {
      if (!enabled||!ctx||!current||!bus) return;
      const duration=60/score.bpm/4, now=ctx.currentTime;
      if (next<now-.05) { const missed=Math.ceil((now-next)/duration);step+=missed;next+=missed*duration; }
      while(next<now+.25) { arrange(step++,next);next+=duration; }
    } catch (_) {}
  }
  function makeEffects() {
    const lead=ctx.createGain(), delay=ctx.createDelay(1), feedback=ctx.createGain(), wet=ctx.createGain();
    lead.gain.value=1;delay.delayTime.value=60/score.bpm*.75;feedback.gain.value=variant==='thief'?.38:.25;wet.gain.value=variant==='thief'?.30:.16;
    const nodes=[lead,delay,feedback,wet];
    if (variant==='intruder') {
      const shape=ctx.createWaveShaper(), curve=new Float32Array(257);
      for(let i=0;i<curve.length;i++) { const x=i*2/(curve.length-1)-1;curve[i]=Math.tanh(x*2.2)*.7; }
      shape.curve=curve;lead.connect(shape);shape.connect(bus);nodes.push(shape);
    } else lead.connect(bus);
    lead.connect(delay);delay.connect(feedback);feedback.connect(delay);delay.connect(wet);wet.connect(bus);
    return {lead,nodes};
  }
  function stop() {
    try {
      clearInterval(timer);timer=null;current=null;
      if (bus&&ctx) {
        const old=bus, oldEffects=effects, at=ctx.currentTime;bus=null;effects=null;
        old.gain.cancelScheduledValues(at);old.gain.setValueAtTime(old.gain.value,at);old.gain.linearRampToValueAtTime(0,at+.09);
        setTimeout(()=>{ if(oldEffects) oldEffects.nodes.forEach(disconnect);disconnect(old); },400);
      }
    } catch (_) {}
  }
  function enable(on) {
    try {
      enabled=!!on;
      if(!enabled) { stop();if(master&&ctx) {master.gain.cancelScheduledValues(ctx.currentTime);master.gain.setTargetAtTime(0,ctx.currentTime,.01);}return; }
      if(!init()) return;
      master.gain.cancelScheduledValues(ctx.currentTime);master.gain.setTargetAtTime(MASTER,ctx.currentTime,.02);
      if(ctx.state==='suspended') { const p=ctx.resume();if(p&&p.catch)p.catch(()=>{}); }
    } catch (_) {}
  }
  function play(name) {
    try {
      if(!enabled||!ctx||typeof name!=='string') return;
      const parts=name.split(':'), base=parts[0];
      if(!Object.prototype.hasOwnProperty.call(scores,base)||parts.length>2||(parts.length===2&&(base!=='stage'||!Object.prototype.hasOwnProperty.call(attackers,parts[1])))) return;
      if(current===name) return;
      stop();current=name;score=scores[base];variant=parts[1]||'';
      bus=ctx.createGain();bus.gain.setValueAtTime(0,ctx.currentTime);bus.gain.linearRampToValueAtTime(1,ctx.currentTime+.10);bus.connect(musicGain);
      effects=makeEffects();step=0;next=ctx.currentTime+.04;schedule();timer=setInterval(schedule,50);
    } catch (_) { stop(); }
  }
  function sfx(name) {
    try {
      if(!enabled||!ctx||!master)return;
      const patterns={move:[740],pick:[480,720],good:[523,659,880],ok:[440,550],bad:[240,150],breach:[130,90,65],boss:[110,116,82],win:[523,659,784,1047]};
      if(!Object.prototype.hasOwnProperty.call(patterns,name))return;
      const now=ctx.currentTime+.01;
      patterns[name].forEach((f,i)=>tone(master,now+i*.065,f,name==='breach'?.17:.10,'square',.105));
      if(name==='bad'||name==='breach'||name==='boss')noise(master,now,.1,.08,1200);
    } catch (_) {}
  }
  function duck(on) {
    try {
      ducked=!!on; clearTimeout(duckTimer); duckTimer=null;
      if(musicGain&&ctx) {
        const gain=musicGain.gain, at=ctx.currentTime;
        gain.cancelScheduledValues(at); gain.setValueAtTime(gain.value,at);
        gain.linearRampToValueAtTime(ducked ? DUCK : 1,at+.12);
      }
      if(ducked) duckTimer=setTimeout(()=>duck(false),120000);
    } catch (_) { ducked=false; }
  }
  window.NightShiftMusic={enable,play,stop,sfx,duck};
})();
