// Original synthesized foley. Buffers and the audio context live for one mode.
(function (R) {
  'use strict';
  class Sound {
    constructor() {
      this.volume = .65;
      this.left = false;
    }
    resume() {
      try {
        if (!this.ctx) {
          const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
          this.out = ctx.createGain();
          this.out.gain.value = 0;
          const limiter = ctx.createDynamicsCompressor();
          limiter.threshold.value = -11;
          limiter.ratio.value = 5;
          this.out.connect(limiter).connect(ctx.destination);
          this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
          const data = this.noise.getChannelData(0);
          for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        }
        this.ctx.resume().catch(() => {});
        this.bus?.disconnect();
        this.bus = this.ctx.createGain();
        this.bus.connect(this.out);
        this.out.gain.setTargetAtTime(this.volume, this.ctx.currentTime, .025);
      } catch (_) { this.ctx = null; }
    }
    pause() {
      this.stopSlide();
      this.laserStop();
      this.bus?.disconnect();
      this.bus = null;
      this.ctx?.suspend().catch(() => {});
    }
    voice(kind, start, end, dur, level, offset = 0, pan = 0, attack = .004, tail = 4) {
      const ctx = this.ctx;
      if (!ctx || !this.bus || !this.volume) return;
      const t = ctx.currentTime + offset;
      let src, node;
      if (kind === 'noise' || kind === 'lowpass') {
        src = ctx.createBufferSource();
        src.buffer = this.noise;
        node = ctx.createBiquadFilter();
        node.type = kind === 'noise' ? 'bandpass' : 'lowpass';
        node.Q.value = kind === 'noise' ? 1.3 : .7;
        src.connect(node);
      } else {
        node = src = ctx.createOscillator();
        src.type = kind;
      }
      node.frequency.setValueAtTime(start, t);
      node.frequency.exponentialRampToValueAtTime(end, t + dur);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(level, t + attack);
      gain.gain.setTargetAtTime(0, t + attack, (dur - attack) / tail);
      gain.gain.linearRampToValueAtTime(0, t + dur);
      node.connect(gain);
      if (pan && ctx.createStereoPanner) {
        const side = ctx.createStereoPanner();
        side.pan.value = R.clamp(pan, -1, 1);
        gain.connect(side).connect(this.bus);
      } else gain.connect(this.bus);
      if (src.buffer) src.start(t, Math.random() * .55);
      else src.start(t);
      src.stop(t + dur + .01);
      return gain;
    }
    step(x, z, sprint, low) {
      const indoors = R.indoors(x, z);
      const pan = (this.left = !this.left) ? -.17 : .17;
      const a = (low ? .38 : sprint ? 1.23 : .88) * (.87 + Math.random()*.25);
      const pitch = .88 + Math.random()*.24;
      this.voice('sine', (indoors ? 158 : 117)*pitch, 44, .135, .125*a, 0, pan);
      this.voice('lowpass', indoors ? 1220 : 700, 185, .21, .52*a, .004, pan);
      this.voice('noise', (indoors ? 1650 : 4250)*pitch, 950, .14, .13*a, .035, pan, .021);
      if (!indoors) this.voice('noise', 7900*pitch, 1835, .18, .075*a, .061, pan, .03);
    }
    gear(pitch = 1) {
      this.voice('noise', 1230, 420, .25, .16, 0, .27, .057);
      for (const t of [.06, .136]) {
        this.voice('triangle', 810*pitch, 265*pitch, .055, .107, t, .13);
        this.voice('noise', 4350*pitch, 1400, .07, .168, t, .12);
      }
    }
    drawBow() {
      this.voice('noise',325,780,.48,.092,0,.17,.25);
      this.voice('triangle',85,177,.41,.035,0,.15,.28);
    }
    loose(tension) {
      this.voice('triangle',238+tension*127,105,.21,.107,.006,.09);
      this.voice('noise',2800,620,.228,.28);
      this.voice('lowpass',1630,185,.165,.41);
    }
    report(auto) {
      const f=.95+Math.random()*.1, tail=auto?.034:.05;
      // Tight muzzle burst, then a short mechanical latch/spring tail.
      this.voice('noise',(auto?5000:5600)*f,auto?1480:1620,auto?.044:.058,auto?.19:.28,0,.08,.0008,3.2);
      this.voice('sine',(auto?164:204)*f,50,auto?.068:.092,auto?.21:.31,0,.06,.001,3.8);
      this.voice('lowpass',(auto?3150:4300)*f,185,auto?.072:.088,auto?.46:.68,0,.05,.001,3.2);
      this.voice('triangle',(auto?1470:1700)*f,auto?620:575,auto?.044:.058,auto?.06:.092,tail,.28,.0012,5);
      this.voice('noise',(auto?3850:4200)*f,auto?1160:1040,auto?.052:.068,auto?.055:.082,tail+.014,-.24,.004,4.5);
      this.voice('triangle',(auto?2740:2920)*f,auto?1120:980,.11,auto?.02:.028,tail+.044,.16,.002,6);
    }
    swing() {
      this.voice('sine', 70, 232, .174, .083, 0,.2,.121);
      this.voice('noise', 362, 1970, .234, .5, .038,.15,.137);
      this.voice('lowpass', 900, 145, .317, .68, .052,-.2,.141);
    }
    growl(range,pan,sharp=false) {
      const amp=.21/(1+range*.16), f=(sharp?137:73)*(1+Math.random()*.29);
      this.voice('lowpass',650,230,.66,amp*2,0,pan,.12);
      for(const r of [.96,1.03,1.98,2.09]) this.voice('triangle', f*r, f*r*.51,.68,amp*.46,0,pan,.08);
      this.voice('noise',sharp?2390:1270,360,.53,amp,.066,pan,.09);
    }
    hurt() {
      this.voice('sine',126,38,.44,.44);
      this.voice('noise',1720,390,.19,.61);
      this.voice('lowpass',730,110,.32,.74);
    }
    pickup() {
      this.voice('noise',1600,500,.19,.18);
      this.voice('sine',553,556,.27,.072,.032);
      this.voice('sine',830,837,.35,.122,.101);
    }
    land(mass,v) {
      const amp=R.clamp(v/7,.11,.85);
      const f=(mass>5?90:460)*(1+Math.random()*.4);
      this.voice('triangle',f,f*.51,.19,amp*.16);
      this.voice('noise',f*6,f*2,.12,amp*.35);
    }
    fracture(ice) {
      this.voice('lowpass',ice?2510:1300,131,.85,.79);
      this.voice('sine',91,32,.49,.32);
      for(let i=0;i<9;i++){
        const f=(ice?1270:180)*(1+Math.random()*2.8);
        this.voice(ice?'sine':'triangle',f,f*.76,.36,.046,i*.037,Math.random()-.5);
        this.voice('noise',f*1.9,f*.68,.16,.127,i*.025);
      }
    }
    crash() {
      this.voice('lowpass',240,44,.33,.24,0,0,.015);
      this.voice('noise',760,180,.31,.12,0,0,.018);
    }
    impact(power = 1) {
      this.voice('sine', 131, 34, .48, .34*power);
      this.voice('lowpass', 1760, 87, .25, .92*power);
      for (const f of [305,649,1328]) this.voice('sine', f, f*.92, .66, .047*power);
    }
    slide() {
      this.stopSlide();
      this.scrape = [
        this.voice('noise', 2100, 480, .88, .31, 0, -.17, .064, 2.2),
        this.voice('lowpass', 690, 130, .84, .82, 0, .15, .086, 2.1),
        this.voice('sine', 143, 45, .28, .11)
      ];
    }
    stopSlide() {
      for (const g of this.scrape || []) {
        if (g) {
          g.gain.cancelScheduledValues(this.ctx.currentTime);
          g.gain.setTargetAtTime(0, this.ctx.currentTime, .018);
        }
      }
      this.scrape = [];
    }
    // ---- 6. thermal cutter: sustained loop + ignition / spin-down ----
    laserStart() {
      const ctx = this.ctx;
      if (!ctx || !this.bus || !this.volume || this.laserLoop) return;
      try {
        const t = ctx.currentTime;
        const master = ctx.createGain();
        master.gain.setValueAtTime(0, t);
        master.gain.linearRampToValueAtTime(.34, t + .016);
        master.connect(this.bus);
        const nodes = [];
        for (const [type, f, lvl, det] of [['sawtooth', 92, .42, 0], ['sawtooth', 184, .2, 9], ['triangle', 368, .12, -6]]) {
          const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det;
          const gg = ctx.createGain(); gg.gain.value = lvl;
          o.connect(gg).connect(master); o.start(t); nodes.push(o);
        }
        const n = ctx.createBufferSource(); n.buffer = this.noise; n.loop = true;
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = .9;
        const ng = ctx.createGain(); ng.gain.value = .34;
        n.connect(bp).connect(ng).connect(master); n.start(t); nodes.push(n);
        const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 27;
        const lg = ctx.createGain(); lg.gain.value = .11;
        lfo.connect(lg).connect(ng.gain); lfo.start(t); nodes.push(lfo);
        const lfo2 = ctx.createOscillator(); lfo2.type = 'triangle'; lfo2.frequency.value = 3.4;
        const lg2 = ctx.createGain(); lg2.gain.value = 620;
        lfo2.connect(lg2).connect(bp.frequency); lfo2.start(t); nodes.push(lfo2);
        this.laserLoop = { master, nodes };
        // ignition snap
        this.voice('noise', 3900, 780, .055, .16, 0, .06, .002);
        this.voice('triangle', 620, 190, .075, .075, 0, .06, .002);
      } catch (_) { this.laserLoop = null; }
    }
    laserStop() {
      const loop = this.laserLoop;
      if (!loop) return;
      this.laserLoop = null;
      const ctx = this.ctx;
      if (!ctx) return;
      const t = ctx.currentTime;
      try {
        loop.master.gain.cancelScheduledValues(t);
        loop.master.gain.setTargetAtTime(0, t, .016);
        for (const o of loop.nodes) { try { o.stop(t + .1); } catch (_) {} }
      } catch (_) {}
      this.voice('triangle', 260, 92, .085, .055, 0, .05, .003);
    }
    // ---- 7. delayed charge: wind-up click, throw, ticks, landing, blast ----
    toolWindup(kind) {
      if (kind === 'charge') {
        this.voice('noise', 2600, 900, .035, .22, 0, .08, .002);
        this.voice('triangle', 640, 420, .045, .09, 0, .08, .002);
        this.voice('noise', 1900, 700, .04, .14, .055, .1, .002);
        this.voice('triangle', 480, 330, .05, .07, .055, .1, .002);
      } else if (kind === 'ball') {
        this.voice('lowpass', 210, 520, .2, .46, 0, .16, .13);
        this.voice('sine', 54, 40, .2, .12, 0, .14, .12);
        this.voice('noise', 300, 900, .18, .09, 0, .12, .11);
      }
    }
    chargeThrow() {
      this.voice('noise', 520, 1500, .19, .22, 0, .05, .09);
      this.voice('triangle', 230, 360, .12, .05, 0, .05, .06);
    }
    chargeLand() {
      this.voice('lowpass', 1050, 190, .1, .5, 0, 0, .002);
      this.voice('triangle', 190, 86, .09, .2, 0, 0, .002);
      this.voice('noise', 3300, 1200, .045, .14, 0, .08, .002);
      this.voice('noise', 900, 240, .16, .1, .03, 0, .02);
    }
    chargeTick(progress = 0, i = 0) {
      const f = 860 + progress * 520 + (i % 2) * 40;
      this.voice('square', f, f * .985, .06, .05 + progress * .05, 0, .05, .003);
      this.voice('triangle', f * 2, f * 1.98, .035, .025, 0, .05, .002);
      this.voice('lowpass', 520, 160, .05, .16, 0, .04, .004);
    }
    chargeBlast() {
      this.voice('sine', 84, 25, .95, .5, 0, 0, .002, 3.2);
      this.voice('lowpass', 1650, 64, .64, 1.05, 0, 0, .002, 3.2);
      this.voice('noise', 4900, 900, .11, .4, 0, .04, .001);
      this.voice('lowpass', 430, 72, .95, .42, .025, 0, .02, 3.0);
      for (let i = 0; i < 6; i++) {
        const t = .07 + i * .065 + Math.random() * .04, f = 170 + Math.random() * 260, pan = (Math.random() - .5) * .7;
        this.voice('triangle', f, f * .55, .16, .05 + Math.random() * .05, t, pan, .004);
        this.voice('noise', f * 5, f * 1.7, .1, .07, t, pan, .004);
      }
      this.voice('noise', 2700, 700, .5, .06, .18, 0, .08);
    }
    // ---- 8. demolition ball: heavy throw whoosh and low metallic hit ----
    ballThrow() {
      this.voice('lowpass', 330, 86, .34, .62, 0, .06, .17, 2.6);
      this.voice('noise', 190, 470, .25, .2, 0, .04, .14);
      this.voice('sine', 50, 34, .25, .14, 0, .04, .12);
    }
    ballImpact() {
      this.voice('sine', 92, 29, .55, .5, 0, 0, .002, 3);
      this.voice('lowpass', 1250, 70, .34, .88, 0, 0, .002, 3);
      this.voice('noise', 2700, 620, .085, .3, 0, .05, .001);
      for (const [f, lvl, d] of [[176, .12, .36], [327, .09, .3], [512, .065, .24], [742, .045, .2]])
        this.voice('triangle', f, f * .94, d, lvl, 0, (Math.random() - .5) * .3, .002, 3);
      this.voice('noise', 720, 220, .32, .15, .06, 0, .03);
      this.voice('lowpass', 180, 52, .4, .24, .09, 0, .02);
    }
  }
  R.Sound = Sound;
})(window.Rime);
