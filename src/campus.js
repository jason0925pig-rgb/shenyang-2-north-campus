
// Only the selected mode owns the input listeners, audio and render loop.
function startCampus(mode) {
const assets={sky:"./assets/sky.webp",leaf:"./assets/leaf.webp"};

const touchScreen=!mode && (matchMedia('(pointer: coarse), (any-pointer: coarse)').matches || navigator.maxTouchPoints>0);
const retryPage=document.getElementById('retry');
retryPage.onclick=()=>location.reload();
function unableToStart(){
 if(document.getElementById('boot').classList.contains('off'))return;
 document.getElementById('loading').textContent='校园加载失败。请检查网络，或使用支持 WebGL 的浏览器。';
 retryPage.hidden=false;
}
window.addEventListener('error',()=>{if(retryPage.hidden)unableToStart()});
/* Evening on the Pu River. All audio is synthesized locally, after a gesture. */
(function () {
  'use strict';
  const TAU = 2 * Math.PI, SR = 24000;
  const rand = (a, b) => a + (b - a) * Math.random();
  const noise = () => 2 * Math.random() - 1;
  const clamp = v => Math.max(0, Math.min(1, +v || 0));
  const hz = note => 440 * Math.pow(2, (note - 69) / 12);
  const fade = x => { const y = clamp(x); return y * y * (3 - 2 * y); };
  // A constant-peak bandpass for shaping individual samples.
  function band(f, q) {
    const w = TAU * f / SR, a = Math.sin(w) / (2 * q);
    const b = a / (1 + a), c = 2 * Math.cos(w) / (1 + a), d = (a - 1) / (a + 1);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return x => {
      const y = b * (x - x2) + c * y1 + d * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      return y;
    };
  }
  window.makeSound = function () {
    let ctx, output, mix, send, shore, trees, insects, keys, muteTimer;
    let live = false, tick = -1, left = false;
    let river = 0, park = 0, nextBird, nextLap, nextBell = 0, nextKeys, part = 0, index = 0;
    const cache = new Map();
    function buffer(seconds, sample, loop = false) {
      const len = Math.round(seconds * SR);
      const buf = ctx.createBuffer(1, len, SR), data = buf.getChannelData(0);
      let peak = 0;
      // Apply a short equal-power splice on noise loops, with no dip at the join.
      const cross = loop ? 2200 : 0;
      for (let i = 0; i < len + cross; i++) {
        const v = sample(i / SR, i);
        if (i < len) data[i] = v;
        else {
          const j = i - len, a = (j + 1) / cross * TAU / 4;
          data[j] = v * Math.cos(a) + data[j] * Math.sin(a);
        }
      }
      for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(data[i]));
      for (let i = 0; i < len; i++) data[i] *= (loop ? 1 : fade((len - i) / 400)) / Math.max(.0001, peak);
      return buf;
    }
    function gain(parent, initial = 1) {
      const g = ctx.createGain();
      g.gain.value = initial; g.connect(parent);
      return g;
    }
    function play(buf, at, volume, pan = 0, rate = 1, parent = mix, wet = 0, loop = false) {
      const src = ctx.createBufferSource();
      src.buffer = buf; src.playbackRate.value = rate; src.loop = loop;
      const amp = gain(parent, volume);
      if (wet) { const tap = gain(send, wet); amp.connect(tap); }
      if (ctx.createStereoPanner && pan !== 0) {
        const pos = ctx.createStereoPanner();
        pos.pan.value = Math.max(-1, Math.min(1, pan));
        src.connect(pos); pos.connect(amp);
      } else src.connect(amp);
      src.start(at);
      return amp;
    }
    function init() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC({ latencyHint: 'interactive' });
      output = gain(ctx.destination, 0);
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -15; limiter.knee.value = 9;
      limiter.ratio.value = 3; limiter.attack.value = .006; limiter.release.value = .3;
      limiter.connect(output);
      mix = gain(limiter); shore = gain(mix, 0); trees = gain(mix, .3);
      insects = gain(mix, .08); keys = gain(mix);
      // Diffuse reflections with a soft high-frequency roll-off.
      const reverb = ctx.createConvolver();
      const ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 1.67), ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const x = ir.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < x.length; i++) {
          const t = i / ctx.sampleRate;
          lp += .37 * (noise() - lp);
          x[i] = lp * Math.exp(-4.1 * t) * fade((t - .018) / .05);
        }
      }
      reverb.buffer = ir; reverb.connect(mix); send = gain(reverb, .87);
      // Slowly varying stereo air, foliage and water, with incommensurate loops.
      for (const side of [-1, 1]) {
        const a = band(225, .95), b = band(480, .95), c = band(1530, .81);
        const wind = buffer(6.2 + side * .69, t =>
          (.86 * a(noise()) + .33 * b(noise()) + .038 * c(noise())) *
          (.71 + .18 * Math.sin(t * 1.37 + side) + .1 * Math.sin(t * 2.8)), true);
        play(wind, 0, .047, side * .63, 1, mix, 0, true);
        const leaf = band(2470, .74), lower = band(750, 1.17);
        const rustle = buffer(5.9 - side * .38, t =>
          (.54 * lower(noise()) + .18 * leaf(noise())) *
          (.65 + .15 * Math.cos(3.5 * t) + .16 * Math.sin(t * 4.93 + side)), true);
        play(rustle, 0, .032, side * .77, 1, trees, 0, true);
        const lap = band(529, .8), water = band(1800, .87), ripple = band(3000, 1.74);
        const stream = buffer(7.21 + side * .56, t => {
          const v = .68 + .12 * Math.sin(t * 2.7) + .11 * Math.sin(t * 8.2 + side) + .06 * Math.sin(t * 21);
          return (.52 * lap(noise()) + .34 * water(noise()) + .098 * ripple(noise())) * v;
        }, true);
        play(stream, 0, .059, side * .73, 1, shore, 0, true);
        const cicada = band(3950 + side * 312, 13), body = band(2770 + side * 218, 8);
        const hum = buffer(8.11 + side * .52, t => {
          const breath = fade(.36 + .7 * Math.sin(t * 1.04 + side * .66) + .25 * Math.sin(2.4 * t));
          const buzz = .54 + .33 * Math.sin((243 + side * 26) * t + 1.36 * Math.cos(t * 12.8)) + .12 * Math.sin(551 * t);
          return breath * buzz * (cicada(noise()) + .42 * body(noise()));
        }, true);
        play(hum, 0, .019, side * .78, 1, insects, 0, true);
      }
      return true;
    }
    function enable(on) {
      if (!on) {
        live = false;
        if (ctx) {
          output.gain.setTargetAtTime(0, ctx.currentTime, .035);
          clearTimeout(muteTimer);
          muteTimer = setTimeout(() => {
            if (!live && ctx.state === 'running') ctx.suspend().catch(() => {});
          }, 205);
        }
        return;
      }
      try {
        if (!ctx && !init()) return;
        clearTimeout(muteTimer);
        if (ctx.state !== 'running') ctx.resume().catch(() => {});
        if (!live) {
          const now = ctx.currentTime;
          tick = now - .12; nextBird = now + rand(.9, 2.1);
          nextLap = now + .65; nextKeys = now + 3.4; index = 0;
          output.gain.setTargetAtTime(.89, now, .15);
        }
        live = true;
      } catch (_) { live = false; }
    }
    function foot(surface) {
      const soft = surface === 'grass', track = surface === 'track';
      const base = track ? 93 : soft ? 111 : 128, firm = !soft && !track;
      const thump = band(base * 1.7, 1.19), grain = band(soft ? 2450 : track ? 1070 : 1560, .86);
      const scrape = band(soft ? 3280 : track ? 1820 : 2730, 1.52);
      const f = base * rand(.94, 1.06), toe = rand(.062, .109);
      let grit = 0;
      return buffer(.363, t => {
        grit = grit * .952 + (Math.random() < (soft ? .019 : .009) ? Math.random() : 0);
        const heel = Math.exp(-t * (firm ? 35 : 29)) * fade(t / .004);
        const roll = Math.exp(-Math.abs(t - toe) * (soft ? 24 : 45));
        const body = Math.sin(TAU * (t * f + .37 * (1 - Math.exp(-60 * t))));
        const shoe = (.63 * body + 3.2 * thump(noise())) * (heel + .25 * roll);
        const contact = grain(noise()) * ((firm ? 1.1 : .54) * Math.exp(-108 * t) + .32 * roll);
        const gritNoise = scrape(noise()) * (.11 + grit) * (soft ? .66 : .21) * Math.exp(-Math.abs(t - .073) * 16);
        return ((soft ? .51 : .91) * shoe + contact + gritNoise) * fade(t / .002);
      });
    }
    function step(surface, run) {
      if (!live || !ctx || ctx.state !== 'running') return;
      const key = (surface === 'track' ? 'track' : surface === 'grass' ? 'grass' : 'pave') + (Math.random() * 5 | 0);
      if (!cache.has(key)) cache.set(key, foot(surface));
      left = !left;
      const volume = surface === 'grass' ? .103 : surface === 'track' ? .126 : .145;
      play(cache.get(key), ctx.currentTime, volume * rand(.81, 1.03) * (run ? 1.23 : 1),
        (left ? -.16 : .16) + rand(-.04, .04), rand(.92, 1.081) * (run ? 1.09 : 1), mix, surface === 'pave' ? .155 : .065);
    }
    // A muted piano and an outdoor school bell use separate inharmonic partials.
    function tone(note, chime) {
      const id = (chime ? 'chime' : 'felt') + note;
      if (cache.has(id)) return cache.get(id);
      const dur = chime ? 3.5 : 3.91;
      const base = hz(note);
      const parts = chime ? [[1,1,1.65],[2.006,.34,2.23],[2.72,.13,3.38],[3.97,.08,4.1],[5.19,.038,5.68]] :
        [[1,1,1.17],[1.0017,.37,1.71],[2.0008,.46,2.03],[3.003,.225,2.9],[4.013,.114,3.97],
         [5.028,.059,5.17],[6.053,.048,6.38],[7.071,.024,7.1],[8.138,.013,7.36]];
      // Damped complex oscillators keep first-time synthesis cheap while walking.
      const spectrum = parts.map(([ratio, amp, damping]) => {
        const phase = TAU * base * ratio / SR, damp = Math.exp(-damping / SR);
        return {x:0, y:amp, c:Math.cos(phase) * damp, s:Math.sin(phase) * damp};
      });
      const hammer = band(930, 1.1);
      const buf = buffer(dur, (t, i) => {
        let a = 0;
        for (let j = 0; j < spectrum.length; j++) {
          const h = spectrum[j], x = h.x;
          h.x = h.c * x + h.s * h.y;
          h.y = h.c * h.y - h.s * x;
          a += h.x;
        }
        if (!chime && i < 2000) a += .154 * hammer(noise()) * Math.exp(-t * 139);
        return a * fade(t / (chime ? .019 : .009)) * fade((dur - t) / .38);
      });
      cache.set(id, buf);
      return buf;
    }
    function bell() {
      if (!live || !ctx || ctx.currentTime < nextBell) return;
      const now = ctx.currentTime;
      nextBell = now + 12;
      keys.gain.cancelScheduledValues(now);
      keys.gain.setTargetAtTime(.22, now, .16);
      keys.gain.setTargetAtTime(1, now + 4.9, .9);
      [[0,78],[.61,74],[1.22,69],[2.06,71],[2.67,74]].forEach(([d,n], i) => {
        const a = tone(n, true), at = now + d + .05;
        play(a, at, i === 4 ? .113 : .091, -.16, 1, mix, .64);
        play(a, at + .19, .017, .4, .998, mix, .19);
      });
    }
    function bird(now) {
      const pan = rand(-.83, .83), pitch = rand(1350, 2020);
      const length = Math.random() < .6 ? 3 : 2;
      let when = now + .03;
      for (let i = 0; i < length; i++) {
        const d = rand(.117, .247), f = pitch * (i === 1 ? 1.124 : i === 2 ? .928 : 1);
        let phase = 0;
        const voice = buffer(d, t => {
          const p = t / d;
          phase += TAU * f * (1 + .129 * Math.sin(p * 4.16) + (i ? .172 : -.062) * p + .019 * Math.sin(122 * t)) / SR;
          return (Math.sin(phase) + .095 * Math.sin(phase * 2.012)) * fade(p * 6) * fade((1 - p) * 3.2);
        });
        play(voice, when, rand(.009, .018) * (.7 + park * .67), pan, 1, mix, .29);
        when += d + rand(.026, .133);
      }
    }
    function splash(now) {
      const lo = band(rand(450, 775), 1.8), hi = band(rand(1200, 2430), 1.01);
      let bubble = 0;
      const s = buffer(.9, t => {
        bubble = bubble * .977 + (Math.random() < .007 ? Math.random() : 0);
        return (lo(noise()) * .71 + hi(noise()) * (.34 + bubble)) * fade(t / .14) * Math.exp(-4.7 * t);
      });
      play(s, now, rand(.031, .067), rand(-.84, .84), rand(.84, 1.16), shore);
    }
    const phrases = [
      [[0,50,.75],[.05,57,.42],[.32,66,.85],[1.26,69,.77],[1.98,71,.66],[2.51,69,.51],
       [3.4,47,.64],[3.63,54,.47],[3.74,66,.75],[4.97,62,.66],[5.71,64,.57],[6.71,43,.56],
       [6.96,50,.49],[7.13,59,.65],[7.89,62,.77],[8.63,69,.58],[9.36,66,.56],[10.19,50,.67],[10.21,57,.43],[10.26,62,.71]],
      [[0,43,.68],[.24,50,.56],[.77,62,.71],[1.33,66,.64],[2.18,69,.53],[3.1,50,.58],
       [3.34,57,.54],[3.73,66,.67],[4.52,64,.62],[5.67,62,.69],[6.42,45,.62],[6.47,52,.47],
       [6.76,61,.75],[7.42,64,.46],[8.19,69,.68],[9.35,66,.61],[10.03,50,.58],[10.17,57,.39],[10.33,62,.75]]
    ];
    function update(water, forest) {
      if (!live || !ctx || ctx.state !== 'running') return;
      const t = ctx.currentTime;
      if (t - tick < .09) return;
      tick = t;
      river = clamp(water); park = clamp(forest);
      shore.gain.setTargetAtTime(river * (.41 + .31 * river), t, .65);
      trees.gain.setTargetAtTime(.13 + .82 * park, t, .74);
      insects.gain.setTargetAtTime(.063 + .73 * park, t, 1.08);
      if (t >= nextBird) { bird(t); nextBird = t + rand(7.2, 15.2) - 2.6 * park; }
      if (t >= nextLap) {
        if (river > .12) splash(t);
        nextLap = t + rand(.51, 1.96);
      }
      if (t > nextKeys + 12.3) { nextKeys = t + 1.2; index = 0; }
      const phrase = phrases[part];
      while (index < phrase.length && nextKeys + phrase[index][0] < t + .26) {
        const [delay,n,v] = phrase[index++];
        if (nextKeys + delay < t - .1) continue;
        play(tone(n, false), Math.max(nextKeys + delay, ctx.currentTime), v * .119,
          (n - 61) * .017, rand(.9989, 1.0011), keys, .38);
      }
      if (index === phrase.length) {
        part = 1 - part; nextKeys = t + rand(21, 37); index = 0;
      }
    }
    return {enable, step, update, bell};
  };
})();

// School playing field. All distances below are in metres from the centre mark.
function makeSports(E, TT) {
  const OX=-132, OZ=-93, TWOPI=2*Math.PI;
  const B=(x,y,z,w,h,d,col,ry=0)=>E.box(x+OX,y,z+OZ,w,h,d,col,ry);
  const P=(x,y,z,u,v,w,r,col,rr=r)=>E.pole(x+OX,y,z+OZ,u+OX,v,w+OZ,r,col,rr);
  const wall=(x,z,w,d)=>E.barrier(x+OX,z+OZ,w,d);
  const glow=(x,y,z,s,c)=>E.glow(x+OX,y,z+OZ,s,c);
  const standBlue=0x2e5988, steel=0x8295ad, pearl=0xdbe4ec, dark=0x364964;
  const lamps=[[-37,-65],[-37,65],[45.4,-34.5],[45.4,34.5],[22,-78],[22,78]];
  const ground=document.createElement('canvas');
  const scale=20;
  ground.width=109*scale;
  ground.height=170*scale;
  const g=ground.getContext('2d',{alpha:false});
  g.setTransform(scale,0,0,scale,59*scale,85*scale);
  g.lineCap='butt';
  const rect=(x,z,w,d,c)=>{g.fillStyle=c;g.fillRect(x,z,w,d);};
  const stroke=(x,z,u,v,w,c)=>{g.lineWidth=w;g.strokeStyle=c;g.beginPath();g.moveTo(x,z);g.lineTo(u,v);g.stroke();};
  const arc=(x,z,r,a,b,width,c)=>{
    g.beginPath();g.arc(x,z,r,a,b);
    if (width) {g.lineWidth=width;g.strokeStyle=c;g.stroke();}
    else {g.fillStyle=c;g.fill();}
  };
  const circle=(x,z,r,c)=>arc(x,z,r,0,TWOPI,0,c);
  const put=(x,z,str,sz,rot,c,font='Arial')=>{
    g.save();g.translate(x,z);g.rotate(rot);
    g.fillStyle=c;g.textAlign='center';g.textBaseline='middle';
    g.font='bold 100px '+font;
    g.scale(sz/100,sz/100);g.fillText(str,0,0);
    g.restore();
  };
  const bend=37.5;
  const oval=(r,c,width=0)=>{
    g.beginPath();
    g.arc(0,-bend,r,Math.PI,TWOPI);
    g.lineTo(r,bend);g.arc(0,bend,r,0,Math.PI);g.closePath();
    if(width){g.strokeStyle=c;g.lineWidth=width;g.stroke();}
    else {g.fillStyle=c;g.fill();}
  };
  const inner=32.4, lane=1.22, outer=inner+lane*8;
  const chalk='#d8d5cd', ivory='#d9d7ca';
  // Surround, perimeter drains, safety apron and graded competition track.
  rect(-59,-85,109,170,'#254f41');
  for(let i=-59;i<50;i+=7.7)rect(i,-85,3.85,170,'#295346');
  oval(outer+2.24,'#35624d');
  oval(outer+1.83,'#34493f',.20);
  g.setLineDash([.084,.093]); oval(outer+1.83,'#8b9494',.18);g.setLineDash([]);
  oval(outer+1.36,'#983f42');
  for(let i=8;i>0;i--) oval(inner+lane*i,i%2?'#b8514c':'#b24c49');
  oval(inner,'#a74642');
  oval(inner-.22,'#663c40',.14);
  oval(inner-.48,'#b4534a');
  // The west sprint straight extends past both curves, with a 100 m measured run.
  rect(-outer-1.2,-54.6,outer-inner+1.2,109.2,'#a64542');
  for(let i=0;i<8;i++)rect(-outer+i*lane,-54.6,lane+.02,109.2,i%2?'#b8514c':'#b24c49');
  for(let i=0;i<=8;i++)oval(inner+i*lane,chalk,i===0||i===8?.105:.065);
  for(let i=0;i<=8;i++){
    const x=-outer+i*lane;
    for(const sign of [-1,1])stroke(x,sign*bend,x,sign*54.6,i===0||i===8?.105:.065,chalk);
    if(i<8)for(const sign of [-1,1])put(x+lane*.5,sign*52.2,String(8-i),1.4,Math.PI,chalk);
  }
  for(const z of [-50,50])stroke(-outer,z,-inner,z,.13,chalk);
  // Two pale triangular grass insets flank the north jump approach.
  for(const side of [-1,1]){
    const a=side*3.9,b=side*25.85;
    g.beginPath();g.moveTo(a,-67);g.lineTo(b,-51.4);g.lineTo(a,-51.4);g.closePath();
    g.fillStyle='#77a467';g.fill();
    g.lineWidth=.105;g.strokeStyle='#e2d2b9';g.stroke();
  }
  rect(-1.18,-67.8,2.36,17.15,'#a24543');
  for(const x of [-1.18,1.18])stroke(x,-67.8,x,-50.65,.08,chalk);
  rect(-2.15,57.5,4.3,7.75,'#914137');
  rect(-1.93,57.74,3.86,7.26,'#c7a885');
  // Both straightaways have lane numbers and relay markings.
  for(const side of [-1,1]){
    g.save();if(side<0)g.rotate(Math.PI);
    stroke(inner,-31,outer,-31,.117,chalk);
    stroke(inner,34.7,outer,34.7,.085,chalk);
    for(let i=0;i<8;i++){
      const r=inner+lane*(i+.5);
      put(r,-29.54,String(i+1),1.29,0,chalk);
      put(r,36.05,String(i+1),1.19,0,chalk);
      for(let z=-28;z<=32;z+=10){
        stroke(r-lane/2,z,r-.29,z,.084,'#c0d8e1');
        stroke(r+.29,z,r+lane/2,z,.084,'#c0d8e1');
      }
      // A staggered set of start lines laid out radially on each bend.
      const angle=(i*lane*Math.PI+.7)/r;
      g.save();g.translate(0,-bend);g.rotate(-angle);
      stroke(r-lane*.5,0,r+lane*.5,0,.111,chalk);
      g.restore();
      for(const z of [-16,16]){
        g.beginPath();g.moveTo(r-.29,z);g.lineTo(r+.29,z);g.lineTo(r,z-.59);
        g.closePath();g.fillStyle=(z>0?'#d2a052':'#789bb0');g.fill();
      }
    }
    for(let i=-32;i<=32;i+=4)rect(outer+.26,i,.37,.078,'#d6d9ce');
    g.restore();
  }
  // Alternating greens with a narrow cross-grain in the synthetic turf.
  g.save();
  rect(-31.65,-37.5,63.3,75,'#326447');
  rect(-28.96,-50.1,57.92,100.2,'#326447');
  g.beginPath();g.rect(-28.45,-49.8,56.9,99.6);g.clip();
  for(let i=-10;i<10;i++)rect(-28.5,i*5.2,57,5.21,i%2?'#569556':'#31764a');
  for(let i=-9;i<=9;i+=2)rect(i*3.55,-50,3.55,100,'rgba(17,46,55,.055)');
  for(let i=-28;i<=28;i+=4)stroke(i,-50,i,50,.048,'rgba(25,62,65,.22)');
  g.restore();
  // Pitch, penalty boxes, arcs and four corner quadrants.
  const half=46, width=26;
  g.strokeStyle=ivory;g.lineWidth=.104;
  g.strokeRect(-width,-half,width*2,half*2);
  stroke(-width,0,width,0,.10,ivory);
  circle(0,0,.17,ivory);
  arc(0,0,8.3,0,TWOPI,.105,ivory);
  for(const sign of [-1,1]){
    g.save();if(sign>0)g.rotate(Math.PI);
    g.strokeStyle=ivory;g.lineWidth=.106;
    g.strokeRect(-17.8,-46,35.6,14.2);
    g.strokeRect(-8.45,-46,16.9,5.25);
    circle(0,-36,.17,ivory);
    const a=Math.asin(4.2/8.3);
    arc(0,-36,8.3,a,Math.PI-a,.106,ivory);
    arc(-26,-46,1,0,Math.PI/2,.104,ivory);
    arc(26,-46,1,Math.PI/2,Math.PI,.104,ivory);
    rect(-3.73,-47.9,7.46,1.84,'rgba(7,24,51,.14)');
    // Coaching boxes on the sidelines.
    g.strokeStyle='#a1b7ad';g.lineWidth=.062;
    g.setLineDash([.65,.54]);g.strokeRect(27.5,3.2,2.9,11.6);g.strokeRect(27.5,-14.8,2.9,11.6);g.setLineDash([]);
    g.restore();
  }
  // Coherent ground illumination is baked into the one field texture.
  const patch=(x,z,r,rgba)=>{
    const p=g.createRadialGradient(x,z,0,x,z,r);
    p.addColorStop(0,rgba);p.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=p;g.fillRect(x-r,z-r,2*r,2*r);
  };
  for(const [x,z] of lamps){
    patch(x,z,1.5,'rgba(8,14,32,.50)');
    patch(x*.76,z*.88,25,'rgba(255,215,152,.094)');
  }
  const shade=g.createLinearGradient(-46,0,-38.6,0);
  shade.addColorStop(0,'rgba(8,17,39,.49)');shade.addColorStop(1,'rgba(8,17,39,0)');
  rect(-59,-58.85,20.5,116.8,shade);
  const dusk=g.createLinearGradient(-31,-60,30,81);
  dusk.addColorStop(0,'rgba(245,154,143,.077)');dusk.addColorStop(.63,'rgba(48,52,103,.086)');dusk.addColorStop(1,'rgba(28,34,83,.22)');
  rect(-59,-85,109,170,dusk);
  // A small repeated texture avoids allocating an entire second field bitmap.
  const grit=document.createElement('canvas');
  grit.height=grit.width=384;
  const gc=grit.getContext('2d');
  const tile=gc.createImageData(384,384);
  let seed=92317;
  const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  for(let i=0;i<tile.data.length;i+=4){
    const q=rand()>.55?242:8;
    tile.data[i]=q;tile.data[i+1]=q;tile.data[i+2]=q+9;
    tile.data[i+3]=Math.floor(25*rand());
  }
  gc.putImageData(tile,0,0);
  g.setTransform(1,0,0,1,0,0);
  rect(0,0,ground.width,ground.height,g.createPattern(grit,'repeat'));
  const map=new TT.CanvasTexture(ground);
  map.colorSpace=TT.SRGBColorSpace;map.anisotropy=8;
  // A small constant fill protects the markings at dusk. Diffuse light
  // supplies the rest, so the same track also reads correctly in daylight.
  const surface=texture=>new TT.MeshLambertMaterial({
    map:texture,emissiveMap:texture,emissive:0xffffff,emissiveIntensity:.34
  });
  const turf=new TT.Mesh(new TT.PlaneGeometry(109,170),surface(map));
  turf.rotation.x=-Math.PI/2;turf.position.set(OX-4.5,.026,OZ);
  turf.name='沈阳二中北校 · 操场';E.markField?.(turf);E.scene.add(turf);

  // Goals are open at the front and have a lightly sagging, see-through mesh.
  const net=[];
  const strand=(a,b)=>net.push(a[0]+OX,a[1],a[2]+OZ,b[0]+OX,b[1],b[2]+OZ);
  for(const sign of [-1,1]){
    const z=sign*46,back=sign*47.87,top=sign*46.92;
    for(const s of [-1,1]){
      const x=s*3.66;
      P(x,.025,z,x,2.50,z,.061,pearl);
      P(x,2.464,z,x,2.39,top,.042,pearl);
      P(x,2.39,top,x,.083,back,.042,pearl);
      P(x,.083,back,x,.083,z,.042,pearl);
      wall(x,(z+back)/2,.12,1.94);
      for(let i=1;i<12;i++){
        const a=i/12;
        strand([x,.085,z+(back-z)*a],[x,2.462-a*.072,z+(top-z)*a]);
      }
      for(let j=1;j<16;j++){
        const a=j/16;
        strand([x,.085+a*2.305,z],[x,.085+a*2.305,back+(top-back)*a]);
      }
    }
    P(-3.66,2.47,z,3.66,2.47,z,.061,pearl);
    P(-3.66,.081,back,3.66,.081,back,.041,pearl);
    P(-3.66,2.39,top,3.66,2.39,top,.025,pearl);
    wall(0,back,7.4,.13);
    const roof=(x,a)=>[x,2.46-.068*a-.105*Math.sin(a*Math.PI)*(1-x*x/13.4),z+(top-z)*a];
    const rear=(x,a)=>[x,.085+2.305*a,back+(top-back)*a+sign*.14*Math.sin(a*Math.PI)*(1-x*x/13.4)];
    for(let i=0;i<=48;i++){
      const x=-3.66+i*7.32/48;
      for(const [f,n] of [[roof,6],[rear,16]]){
        for(let j=0;j<n;j++){
          if(i!==0&&i!==48)strand(f(x,j/n),f(x,(j+1)/n));
          if(j&&i<48)strand(f(x,j/n),f(x+7.32/48,j/n));
        }
      }
    }
  }
  const geo=new TT.BufferGeometry();
  geo.setAttribute('position',new TT.Float32BufferAttribute(net,3));
  const netting=new TT.LineSegments(geo,new TT.LineBasicMaterial({color:0xe8f0ff,transparent:true,opacity:.164,depthWrite:false}));
  netting.name='球门网';E.scene.add(netting);

  // Long west grandstand. The walkways between seating blocks meet the truss axes.
  beginStage('grandstand');
  const north=-59,south=58,middle=(north+south)/2,span=(south-north)/14;
  const concrete=0x89909e, snow=0xf8f7ef, rail=0xcbd1d7;
  B(-51.6,.129,middle,14.32,.258,116.61,concrete);
  B(-51.6,.275,middle,14.35,.08,116.65,pearl);
  wall(-51.6,middle,14.35,116.65);
  for(let row=0;row<10;row++){
    const x=-46.36-row*1.08, level=.315+(row+1)*.374;
    B(x,level/2,middle,1.08,level,116.2,concrete);
    B(x,level-.04,middle,1.13,.081,116.25,pearl);
    for(let bank=0;bank<7;bank++){
      const z=north+(bank*2+1)*span;
      B(x+.03,level+.134,z,.21,.268,14.32,dark);
      // Alternating short seating sections leave the aisle edges bright.
      for(let j=0;j<12;j++){
        const zz=z+(j-5.5)*1.19;
        const seat=(j===0||j===11||((row+bank+j)%13===0))?0xdce3ec:row%3?0x5a8fba:0x397ab2;
        B(x+.1,level+.295,zz,.49,.079,1.15,seat);
        B(x-.113,level+.458,zz,.094,.389,1.15,seat);
      }
    }
    for(let j=0;j<=7;j++){
      const z=north+2*j*span+(j===0?.78:j===7?-.78:0),w=(j===0||j===7)?1.03:2.18;
      B(x+.81,level-.288,z,.54,.202,w,0xbbbec7);
      B(x+1.043,level-.182,z,.077,.009,w,0xe4b670);
      B(x+.48,level+.006,z,.083,.011,w,0xe4b670);
    }
  }
  B(-57.56,2.19,middle,2.35,4.38,116.47,concrete);
  B(-57.56,4.398,middle,2.39,.16,116.51,pearl);
  for(const z of [north+.57,south-.57]){
    for(let j=0;j<10;j++){
      const x=-46.36-j*1.08,y=.315+(j+1)*.374;
      P(x,y,z,x,y+1.14,z,.043,rail);
    }
    for(let j=0;j<2;j++)P(-46.36,1.83-j*.47,z,-56.08,5.196-j*.47,z,.043,rail);
  }
  // A continuous tensile canopy with fourteen high points. Each panel hangs
  // between two cantilevered steel trusses and rises towards the field.
  const cloth=[],shades=[],triangles=[];
  function sail(u,v,bay){
    const peak=Math.pow(1-Math.abs(2*v-1),1.52);
    const arc=4*u*(1-u);
    return [-58.92+(14.18+.64*peak)*u,
      7.92+u*1.17-.38*arc+(2.34+1.42*u+.57*arc)*peak,
      north+(bay+v)*span];
  }
  for(let i=0;i<14;i++){
    const off=cloth.length/3, nx=8, nz=16;
    for(let j=0;j<=nz;j++)for(let k=0;k<=nx;k++){
      const v=j/nz,u=k/nx,[x,y,z]=sail(u,v,i);
      cloth.push(OX+x,y,OZ+z);
      const t=.61+.37*Math.sin(v*Math.PI);
      shades.push(t,t,.976*t);
      const a=off+j*(nx+1)+k,b=a+nx+1;
      if(k<nx&&j<nz)triangles.push(a,b,a+1,a+1,b,b+1);
    }
    // Front and rear edge cables outline each scallop at long range.
    for(const u of [0,1]){
      for(let j=0;j<8;j++)P(...sail(u,j/8,i),...sail(u,(j+1)/8,i),u?.085:.05,snow);
    }
    for(let k=0;k<4;k++)P(...sail(k/4,.5,i),...sail((k+1)/4,.5,i),.044,snow);
    const z=north+(i+.5)*span;
    P(-58.05,4.3,z,-58.05,10.35,z,.091,rail);
    P(-58.05,7.3,z,-54.1,10.42,z,.054,pearl);
    P(-58.05,10.35,z,-58.05,7.79,z-span*.5,.058,pearl);
    P(-58.05,10.35,z,-58.05,7.79,z+span*.5,.058,pearl);
    B(-46.02,7.83,z,.21,.16,3.95,steel);
    B(-46.02,7.731,z,.17,.057,3.86,0xfff0c9);
    for(const d of [-1.63,1.63])P(-46.02,7.83,z+d,-46.02,7.91,z+Math.sign(d)*span*.5,.046,rail);
  }
  const skin=new TT.BufferGeometry();
  skin.setAttribute('position',new TT.Float32BufferAttribute(cloth,3));
  skin.setAttribute('color',new TT.Float32BufferAttribute(shades,3));
  skin.setIndex(triangles);skin.computeVertexNormals();
  const roof=new TT.Mesh(skin,new TT.MeshLambertMaterial({
    color:0xf4f5f8,vertexColors:true,flatShading:true,side:TT.DoubleSide,
    emissive:0xa2a7af,emissiveIntensity:.62
  }));
  roof.castShadow=true;roof.name='西看台 · 14 跨白色张拉膜';E.markField?.(roof);
  if(E.stageRoof)E.stageRoof(roof);else E.scene.add(roof);
  for(let j=0;j<=14;j++){
    const z=north+j*span;
    P(-58.15,4.33,z,-58.15,7.96,z,.168,pearl);
    P(-58.15,4.84,z,-51.1,7.22,z,.128,rail);
    const top=u=>[-58.92+14.18*u,7.91+1.17*u-1.52*u*(1-u),z];
    const bot=u=>[-58.92+14.18*u,6.55+2.31*u-1.09*u*(1-u),z];
    for(let k=0;k<7;k++){
      const a=k/7,b=(k+1)/7,m=(a+b)*.5;
      P(...top(a),...top(b),.09,snow);P(...bot(a),...bot(b),.072,pearl);
      P(...bot(a),...top(m),.045,rail);P(...top(m),...bot(b),.045,rail);
    }
    P(...top(1),...bot(1),.06,snow);
  }
  for(const y of [4.95,5.41])P(-58.13,y,north,-58.13,y,south,.048,rail);
  for(const y of [6.54,7.81])P(-58.87,y,north,-58.87,y,south,.073,pearl);
  endStage();
  // Facility lighting and safety sleeves. Pole bases stay outside the lanes.
  for(const [x,z] of lamps){
    const sign=-Math.sign(x);
    B(x,.19,z,.83,.38,.83,0x83929e);
    P(x,.34,z,x,13.1,z,.16,steel,.102);
    P(x,.39,z,x,1.57,z,.177,standBlue);
    P(x,1.51,z,x,1.6,z,.18,pearl);
    wall(x,z,.76,.76);
    P(x,12.15,z-1.23,x,12.15,z+1.23,.064,steel);
    P(x,12.93,z-1.23,x,12.93,z+1.23,.064,steel);
    for(let i=0;i<4;i++){
      const zz=z-.942+i*.628;
      for(let j=0;j<2;j++){
        const y=12.19+.71*j;
        B(x+.13*sign,y,zz,.28,.55,.56,dark);
        B(x+.284*sign,y-.033,zz,.043,.43,.459,0xfff7eb);
      }
    }
    glow(x+.41*sign,12.54,z,4.25,0xffedd2);
  }
  E.courts();
  // Twelve outdoor basketball courts, four columns by three rows. Positions
  // in this section are campus coordinates, before the campus-wide rotation.
  const paint=document.createElement('canvas'), density=18;
  paint.width=88*density;paint.height=96*density;
  const d=paint.getContext('2d',{alpha:false});
  d.setTransform(density,0,0,density,183*density,density);
  d.fillStyle='#994842';d.fillRect(-183,-1,88,96);
  const rims=new TT.InstancedMesh(new TT.TorusGeometry(.23,.019,6,24),
    new TT.MeshLambertMaterial({color:0xff6335,emissive:0x83220c,emissiveIntensity:.29}),24);
  const hoopStrings=[];
  let hoopIndex=0;
  function hoop(x,z,s){
    const base=z+s*15.23,board=z+s*12.8,ring=z+s*12.425;
    E.box(x,.156,base,1.05,.312,1.19,0x314a55);
    E.box(x,1.24,base,.266,2.47,.31,0x316c74);
    E.box(x,.964,base-s*.168,.396,1.48,.137,0x317e86);
    E.box(x,2.18,base,.28,.083,.33,pearl);
    E.barrier(x,base,1.03,1.19);
    for(const t of [-1,1]){
      E.pole(x+t*.096,2.41,base,x+t*.46,3.22,board+s*.07,.063,0x539292);
      E.pole(x+t*.096,1.86,base,x+t*.36,3.14,board+s*.42,.046,0x539292);
    }
    E.box(x,3.475,board,1.8,1.05,.07,0x90b7bd);
    for(const t of [-1,1]){
      E.box(x+t*.87,3.475,board,.065,1.06,.086,snow);
      E.box(x,3.475+t*.497,board,1.8,.066,.086,snow);
      E.box(x+t*.3,3.278,board-s*.047,.035,.452,.014,snow);
      E.box(x,3.278+t*.208,board-s*.047,.619,.035,.014,snow);
    }
    E.box(x,3.043,board-s*.097,.18,.09,.2,0xeb592f);
    const mat=new TT.Matrix4().makeRotationX(Math.PI/2);mat.setPosition(x,3.05,ring);
    rims.setMatrixAt(hoopIndex++,mat);
    const knot=(j,k)=>{
      const a=(j+k*.5)*TWOPI/12,r=.224-.081*Math.sin(k*Math.PI*.13);
      return [x+r*Math.cos(a),3.044-.102*k,ring+r*Math.sin(a)];
    };
    for(let j=0;j<12;j++)for(let k=0;k<4;k++){
      hoopStrings.push(...knot(j,k),...knot(j-1,k+1),...knot(j,k),...knot(j,k+1));
    }
  }
  for(let col=0;col<4;col++)for(let row=0;row<3;row++){
    const x=-172+22*col,z=15+32*row;
    d.save();d.translate(x,z);
    d.fillStyle=(col+row)%2?'#a64843':'#aa4d47';
    d.fillRect(-10.88,-15.86,21.76,31.72);
    d.fillStyle=(col+row)%2?'#36795b':'#3e7e5d';d.fillRect(-7.5,-14,15,28);
    d.strokeStyle='#e7e2d3';d.lineWidth=.091;
    d.strokeRect(-7.5,-14,15,28);
    d.beginPath();d.moveTo(-7.5,0);d.lineTo(7.5,0);d.stroke();
    d.beginPath();d.arc(0,0,1.8,0,TWOPI);d.stroke();
    for(const side of [-1,1]){
      d.save();if(side===1)d.rotate(Math.PI);
      d.fillStyle='#b95145';d.fillRect(-2.45,-14,4.9,5.8);d.strokeRect(-2.45,-14,4.9,5.8);
      d.beginPath();d.arc(0,-8.2,1.8,0,Math.PI);d.stroke();
      d.setLineDash([.26,.24]);d.beginPath();d.arc(0,-8.2,1.8,Math.PI,TWOPI);d.stroke();d.setLineDash([]);
      const a=Math.acos(6.6/6.75);
      d.beginPath();d.moveTo(6.6,-14);d.arc(0,-12.425,6.75,a,Math.PI-a);d.lineTo(-6.6,-14);d.stroke();
      d.beginPath();d.arc(0,-12.425,1.25,0,Math.PI);d.stroke();
      d.fillStyle='#dedacf';
      for(const p of [-1,1])for(const q of [-12.31,-11.39,-10.47,-9.55])d.fillRect(p*2.45,q,p*.16,.091);
      d.fillStyle='rgba(27,34,48,.25)';
      d.fillRect(-.54,-15.84,1.13,1.23);
      d.beginPath();d.moveTo(-.17,-15.46);d.lineTo(.19,-15.48);d.lineTo(2.34,-13.27);d.lineTo(2,-13.23);d.closePath();d.fill();
      d.fillRect(1.23,-13.32,1.89,.57);d.restore();
      hoop(x,z,side);
    }
    d.restore();
  }
  const evening=d.createLinearGradient(-183,0,-100,95);
  evening.addColorStop(0,'rgba(255,201,153,.056)');evening.addColorStop(1,'rgba(19,28,69,.194)');
  d.fillStyle=evening;d.fillRect(-183,-1,88,96);
  d.setTransform(1,0,0,1,0,0);d.fillStyle=d.createPattern(grit,'repeat');d.fillRect(0,0,paint.width,paint.height);
  const courtMap=new TT.CanvasTexture(paint);
  courtMap.colorSpace=TT.SRGBColorSpace;courtMap.anisotropy=8;
  const courts=new TT.Mesh(new TT.PlaneGeometry(88,96),surface(courtMap));
  courts.rotation.x=-Math.PI/2;courts.position.set(-139,.026,47);
  courts.name='室外篮球场 · 四列三排';E.markField?.(courts);E.scene.add(courts);
  rims.name='篮球圈';E.scene.add(rims);
  const strings=new TT.BufferGeometry();
  strings.setAttribute('position',new TT.Float32BufferAttribute(hoopStrings,3));
  const baskets=new TT.LineSegments(strings,new TT.LineBasicMaterial({color:0xf0f3ef,transparent:true,opacity:.57,depthWrite:false}));
  baskets.name='篮球网';E.scene.add(baskets);
}

'use strict';
const $=id=>document.getElementById(id),G=mode&&window.RimeGPU?window.RimeGPU:null,T=G?G.THREE:THREE, V=(x,y,z)=>new T.Vector3(x,y,z), PI=Math.PI,TAU=PI*2;
let seed=703211;
function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const R=(lo,hi)=>lo+(hi-lo)*rand(),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const viewAngle=innerWidth<innerHeight?78:65;
const scene=new T.Scene(),cam=new T.PerspectiveCamera(viewAngle,1,.136,1160),mirrorCam=cam.clone();
const glowLayer=G?new T.Group():null;if(glowLayer){glowLayer.name='灯光';scene.add(glowLayer)}
$('loading').textContent='正在准备 3D 场景…';
let renderer,gpuInit=null;
if(G){
 // Survival renders with WebGPU (three r186). The menu click already awaited
 // RimeGPU.limitsReady, so the renderer can be constructed synchronously.
 renderer=new G.WebGPURenderer({canvas:mode.canvas,antialias:!touchScreen,alpha:false,requiredLimits:G.limits||undefined});
 gpuInit=renderer.init().then(()=>{resize();if(mode?.gpuReady)mode.gpuReady()});
 gpuInit.catch(()=>{});
}else{
 try{renderer=new T.WebGLRenderer({canvas:mode?.canvas || $('view'),antialias:!touchScreen,powerPreference:'high-performance',alpha:false,preserveDrawingBuffer:false});}
 catch(err){unableToStart();$('loading').textContent='当前浏览器无法启动 3D 图形，请用手机自带浏览器打开。';throw err}
 (mode?.canvas || $('view')).addEventListener('webglcontextlost',function(e){
  e.preventDefault();$('boot').classList.remove('off');$('loading').textContent='3D 画面已中断，请关闭其他页面后重新加载。';retryPage.hidden=false;
 });
}
renderer.setClearColor(G?0x95889e:0xe09697);
scene.fog=new T.FogExp2(0x94839d,.00312);
const hemi=new T.HemisphereLight(0xffe4ef,0xb9abc8,1.246);scene.add(hemi);
const sun=new T.DirectionalLight(0xffcfb1,.997);sun.position.set(-90,46,59);scene.add(sun);
const rt=G?null:new T.WebGLRenderTarget(600,340,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:true});
const snowUniform={value:1};
let drone=false,day=false;
let density=touchScreen?.8:1,low=touchScreen,W=1,H=1;
function resize(){W=innerWidth;H=innerHeight; const p=Math.min(devicePixelRatio,Math.sqrt(2510000/(W*H)),1.5)*density;
 renderer.setPixelRatio(p);renderer.setSize(W,H,false);if(rt)rt.setSize(Math.round(W*p*.55),Math.round(H*p*.55));
 cam.aspect=W/H;cam.updateProjectionMatrix();mirrorCam.copy(cam)}
resize();if(!mode)addEventListener('resize',resize);
function canvas(w,h){const a=document.createElement('canvas');a.width=w;a.height=h;return a}
function texture(c,srgb=true){const t=new T.CanvasTexture(c);if(srgb)t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t}
const daytime={value:0};
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
sun.position.set(-284,472,220);sun.castShadow=true;
const shadowSize=touchScreen?1536:3072;sun.shadow.mapSize.set(shadowSize,shadowSize);Object.assign(sun.shadow.camera,{near:15,far:1080,left:-354,right:354,top:364,bottom:-364});
sun.shadow.normalBias=.085;sun.shadow.bias=-.000087;
// The WebGPU path skips the projected fog-shadow card plane (survival fog is uniform).
const shadows=G?{visible:false,material:{opacity:0}}:new T.Mesh(new T.PlaneGeometry(770,700),new T.ShadowMaterial({color:0x121128,opacity:.336,transparent:true,depthWrite:false}));
if(!G){shadows.rotation.x=-PI/2;shadows.position.y=.048;shadows.receiveShadow=true;shadows.renderOrder=1;scene.add(shadows);}
function skyChange(){
 let bright=day;
 campusGlass.forEach(o=>o.material.color.set(bright?0xffffff:0xfbbf9c));
 daytime.value=bright?1:0;
 hemi.intensity=bright?1.933:1.266;hemi.color.set(bright?0xf4fbff:0xffe4ef);hemi.groundColor.set(bright?0xc7cbd2:0xb9abc8);
 sun.intensity=bright?2.23:1.01;sun.color.set(bright?0xfff5de:0xffcfb1);
 scene.fog.color.set(bright?0xc2d2da:0x9585a4);
 scene.fog.density=drone?.00094:bright?.00176:.00304;
 if(!G)leafMat.color.setScalar(bright?1.96:1);
 if(!G)paneMats.forEach((m,i)=>{m.map=bright?paneMats[i%8].userData.original:m.userData.original;m.color.set(bright?0xf3f9ff:0xffffff)});
 white.color.setScalar(bright?.812:1);if(glowMat)glowMat.visible=!bright;
 scene.children.forEach(o=>{if(o.isPointLight)o.visible=!bright});
 shadows.material.opacity=bright?.362:.262;mirrorFrame=0;setWeather()
}
const clockU={value:0},textureLoad=new T.LoadingManager(),texLoader=new T.TextureLoader(textureLoad),skyTex=texLoader.load(assets.sky),leafTex=texLoader.load(assets.leaf);leafTex.colorSpace=T.SRGBColorSpace;leafTex.anisotropy=2;
const sky=G?G.makeSky():new T.Mesh(new T.SphereGeometry(1050,48,28),new T.ShaderMaterial({
 uniforms:{frost:snowUniform,bright:daytime,t:clockU,sk:{value:skyTex}},side:T.BackSide,depthWrite:false,
 vertexShader:`varying vec3 d; void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w*.99999;}`,
 fragmentShader:`uniform float t,bright,frost;uniform sampler2D sk;varying vec3 d;
 float hash(vec2 p){vec3 v=fract(vec3(p.xyx)*.1031);v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
 float stars(vec2 p){vec2 f=fract(p)-.5;float n=hash(floor(p));return smoothstep(.924,1.,n)*exp(-117.*dot(f,f))*(.707+.292*sin(n*6522.+t*1.2));}
 void main(){
 vec3 r=normalize(d);float a=atan(r.x,-r.z)/6.2831853+.5;
 float y=asin(clamp(r.y,-1.,1.));float x=1.-abs(1.-mod(4.*a+.201,2.));
 vec3 c=texture2D(sk,vec2(.048+.9*x+.006*sin(t*.039),clamp(.042+y*.976,.012,.988))).rgb;
 float cloud=smoothstep(.02,.76,c.r-.26*c.b);float h=smoothstep(-.1,1.22,y);
 vec3 col=mix(vec3(.966,.608,.641),vec3(.157,.217,.439),smoothstep(-.04,.709,y));
 col=mix(col,vec3(.031,.055,.157),smoothstep(.56,1.47,y));
 col=mix(col,mix(vec3(1.,.647,.57),vec3(.52,.27,.49),smoothstep(.02,.69,y)),cloud*(1.-smoothstep(.59,.901,y))*.82);
 col+=.381*(c-vec3(.61,.455,.63))*(1.-smoothstep(.64,.91,y));
 col*=vec3(.875,.852,.919);
 col=mix(col,vec3(.158,.137,.304),.27*smoothstep(.11,.61,y));
 float milky=exp(-9.*abs(dot(r,normalize(vec3(.35,-.48,.87))))); 
 vec2 s=r.xz/(1.+max(.0,r.y));
 float dotts=stars(s*217.)+.677*stars(s*371.)+.283*stars(s*768.);
 col+=smoothstep(.14,.635,y)*(vec3(.159,.122,.223)*milky+vec3(.89,.912,1.)*dotts*(.53+.65*milky));
 vec3 moon=normalize(vec3(-.362,.48,-1.));float dist=length(r-moon);
 col+=vec3(.31,.23,.119)*exp(-dist*10.)+vec3(.46,.35,.21)*exp(-dist*36.);
 col=mix(col,vec3(1.21,1.10,.91),1.-smoothstep(.0281,.0301,dist));
 col=mix(vec3(.876,.579,.604),col,smoothstep(-.07,.135,y));
 if(bright>.5){
 vec3 blue=mix(vec3(.828,.877,.894),vec3(.221,.512,.778),smoothstep(-.041,.98,y));
 col=mix(blue,vec3(.981,.969,.934),smoothstep(.21,.85,c.r)*.78*(1.-smoothstep(.64,.85,y)));
 }
 if(frost>.5&&bright>.5)col=mix(vec3(.81,.839,.89),vec3(.877,.9,.95),smoothstep(-.07,1.,y))+.06*(c-.5)*(.61+smoothstep(.04,.57,y));
 gl_FragColor=vec4(pow(max(col,vec3(.0)),vec3(2.2)),1.);
 #include <colorspace_fragment>
 }`}));sky.renderOrder=-9;scene.add(sky);
const staticGeo={
 box:new T.BoxGeometry(1,1,1),pole:new T.CylinderGeometry(1,1,1,8),trunk:new T.CylinderGeometry(.55,1,1,7),leaf:new T.PlaneGeometry(),light:new T.PlaneGeometry(),window:new T.PlaneGeometry(),patch:new T.PlaneGeometry()};
let stone=G?null:new T.MeshLambertMaterial(),white=new T.MeshBasicMaterial(),lit=new T.MeshBasicMaterial({color:0xffebc8}),leafMat=G?G.makeLeaf(leafTex):new T.MeshBasicMaterial({map:leafTex,alphaTest:.45,side:T.DoubleSide});
const groups=new Map(),dummy=new T.Object3D(),up=V(0,1,0);
function addInstance(kind,material,x,y,z,w,h,d,c,ry=0,rx=0,rz=0,q=null,pane=0){
 // WebGPU survival: batch by stage flush + kind + material. Cell-sized
 // InstancedMesh chunks each become a separate r186 pipeline, so splitting
 // by 72 m cells multiplies shader compiles without visual gain. The WebGL
 // tour keeps its original cell batches.
 const boxTag=surfaceTag&&!stage&&kind==='box'?surfaceTag:null;
 const tagId=boxTag?':'+boxTag:'';
 const id=kind+':'+material.id+(G?'':':'+Math.floor(x/72)+':'+Math.floor(z/72))+tagId;
 if(!groups.has(id))groups.set(id,{kind,g:staticGeo[kind],m:material,matrices:[],colors:[],panes:G&&kind==='window'?[]:null});
 const g=groups.get(id);dummy.position.set(x,y,z);dummy.scale.set(w,h,d);
 if(q)dummy.quaternion.copy(q);else dummy.rotation.set(rx,ry,rz,'YXZ');dummy.updateMatrix();
 if(g.tags||boxTag){g.tags=g.tags||new Array(g.matrices.length).fill(null);g.tags.push(boxTag)}
 g.matrices.push(dummy.matrix.clone());g.colors.push(new T.Color(c));if(g.panes)g.panes.push(pane)}
function flush(){for(const g of groups.values()){
 let geo=g.g;
 if(g.panes){
  geo=g.g.clone();
  geo.setAttribute('aPane',new T.InstancedBufferAttribute(new Float32Array(g.panes),1));
 }
 const obj=new T.InstancedMesh(geo,g.m,g.matrices.length);
 g.matrices.forEach((m,i)=>{obj.setMatrixAt(i,m);obj.setColorAt(i,g.colors[i])});obj.computeBoundingSphere();obj.castShadow=g.m===stone||g.m===leafMat;obj.receiveShadow=g.m===stone;obj.userData.instanceKind=g.kind;if(stage&&g.kind==='window')obj.userData.breakableGlass=true;if(!stage&&(g.kind==='trunk'||g.kind==='pole')){obj.userData.rimeTrunk=g.kind;trunkBatches.push(obj)}
 if(g.tags&&mode){const list=[];for(let i=0;i<g.tags.length;i++)if(g.tags[i])list.push(i);
  if(list.length)markSurfaces.batches.push({mesh:obj,surface:g.tags[list[0]],indices:list,dirty:true})}
 scene.add(obj)}groups.clear()}
// Keep the original batches intact in the tour. In survival a stage owns
// its geometry and its matching range of walk barriers, including signs.
const stages=[],treeBarriers=[],trunkBatches=[],treeMeshes=[];
// Formal-mode rendered mark surfaces: sign/billboard quads outside stages and
// the sports complex (turf/court planes, canopy and stand box batches).
const markSurfaces={signs:[],fields:[],batches:[],barriers:[]};
let surfaceTag=null;
let stage=null;
function withSurface(tag,fn){
 const prev=surfaceTag;
 if(mode&&!stage)surfaceTag=tag;
 try{return fn()}finally{surfaceTag=prev}
}
function beginStage(name){
 if(!mode)return;
 flush();
 stage={name,first:solids.length,at:scene.children.length,snow:winterParts.children.length};
}
function endStage(){
 if(!stage)return;
 flush();
 const captured=scene.children.slice(stage.at).concat(winterParts.children.slice(stage.snow));
 stage.nodes=[];stage.extras=[];
 for(const node of captured){
  if(node.userData&&node.userData.rimeStageExtra)stage.extras.push(node);
  else stage.nodes.push(node);
 }
 if(stage.name==='classrooms'){
  for(const pane of facadePanes.children)pane.userData.breakableGlass=true;
  stage.nodes.push(...facadePanes.children);
 }
 stage.end=solids.length;
 stages.push(stage);
 stage=null;
}
// One deterministic, slightly irregular partition of a face along one axis.
// The segments sum to the original length and never exceed max, so the intact
// silhouette is unchanged while neighbouring chunks differ in width.
function spanSplit(len,max,salt){
 const n=Math.max(1,Math.ceil(len/(max*.75)));
 if(n===1)return [[0,len]];
 const step=len/n,cuts=[0],j=.16*step;
 for(let i=1;i<n;i++){
  let h=Math.imul((salt+Math.imul(i,374761393))|0,668265263)>>>0;
  h=(h^h>>>13)>>>0;
  cuts.push(i*step+(h/4294967296-.5)*2*j);
 }
 cuts.push(len);
 const out=[];
 for(let i=0;i<n;i++)out.push([(cuts[i]+cuts[i+1])*.5-len*.5,cuts[i+1]-cuts[i]]);
 return out;
}
function box(x,y,z,w,h,d,c,a=0){
 if(!stage)return addInstance('box',stone,x,y,z,w,h,d,c,a);
 // In the survival renderer opaque massing boxes are hollow stage sets.
 // Make their faces separate panels so removing one exposes an interior.
 const C=Math.cos(a),S=Math.sin(a);
 // Narrow, irregular survival panels (~0.9-2.4 m per face) so broken pieces can
 // fall as independent compact rigid bodies instead of whole wall slabs.
 const PX=2.4,PY=1.8;
 const salt=(Math.round(x*7+z*11+y*5)|0)^(Math.round(w*13+d*17+h*19)|0);
 function panel(u,v,base,W,H,D,tone,s){
  const ys=spanSplit(H,PY,s+7919);
  const baseXs=spanSplit(W,PX,s),baseZs=spanSplit(D,PX,s+15887);
  // Row-staggered joints keep the intact silhouette exact while avoiding a
  // rigid grid of identical panels; piece counts stay identical to a single
  // uniform spanSplit so resident instance counts do not grow.
  for(let r=0;r<ys.length;r++){
   const [yo,hh]=ys[r];
   const rowSalt=s+Math.imul(r+1,2654435761);
   const xs=baseXs.length>1?spanSplit(W,PX,rowSalt):baseXs;
   const zs=baseZs.length>1?spanSplit(D,PX,rowSalt^15887):baseZs;
   const ex=xs.length>1?.0006:0,ey=ys.length>1?.0006:0,ez=zs.length>1?.0006:0;
   for(const [xo,ww] of xs)for(const [zo,dd] of zs){
    const X=u+xo,Z=v+zo;
    addInstance('box',stone,x+C*X+S*Z,base+yo,z-S*X+C*Z,ww+ex,hh+ey,dd+ez,tone,a)
   }
  }
 }
 if(w>=7&&d>=7&&h>5){
  const t=.51;
  for(const s of [-1,1]){
   panel(0,s*(d-t)/2,y,w,h,t,c,salt);
   panel(s*(w-t)/2,0,y,t,h,d-2*t+.001,c,salt^3571);
  }
  const n=Math.ceil(h/4.2);
  for(let i=1;i<=n;i++)panel(0,0,y-h*.5+i*h/n-.135,w-2*t+.002,.27,d-2*t+.002,i===n?c:0x626365,salt^12289);
 }else panel(0,0,y,w,h,d,c,salt);
}
function bulb(x,y,z,w,h,d,c=0xffecc5,a=0){addInstance('box',white,x,y,z,w,h,d,c,a)}
function pole(x,y,z,X,Y,Z,r,c,b=r){const dir=V(X-x,Y-y,Z-z);const h=dir.length();const q=new T.Quaternion().setFromUnitVectors(up,dir.normalize());addInstance(b/r<.8?'trunk':'pole',stone,(x+X)/2,(y+Y)/2,(z+Z)/2,r,h,r,c,0,0,0,q)}
function imagePlane(tex,x,y,z,w,h,a=0,glow=false,color=0xffffff){
 const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,color,side:T.FrontSide}));m.position.set(x,y,z);m.rotation.y=a;m.renderOrder=2;if(mode&&!stage){m.userData.rimeSurface='sign';markSurfaces.signs.push(m)}scene.add(m);return m}
const lightC=canvas(128,128),gc=lightC.getContext('2d'),lg=gc.createRadialGradient(64,64,0,64,64,64);
[[0,1],[.046,.99],[.125,.62],[.244,.254],[.416,.098],[.733,.029],[1,0]].forEach(([k,v])=>lg.addColorStop(k,'rgba(255,255,255,'+v+')'));gc.fillStyle=lg;gc.fillRect(0,0,128,128);
let glowMat=null;
if(!G){
 glowMat=new T.MeshBasicMaterial({map:texture(lightC),depthWrite:false,transparent:true,fog:false,blending:T.AdditiveBlending,side:T.DoubleSide});
 glowMat.onBeforeCompile=shader=>{shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`vec4 mvPosition=modelViewMatrix*vec4(instanceMatrix[3].xyz,1.);
 float wid=length(instanceMatrix[0].xyz);
 mvPosition.xy+=position.xy*wid*(1.+min(.8,length(mvPosition.xyz)*.008));
 mvPosition.z+=min(.48,length(mvPosition.xyz)*.019);
 gl_Position=projectionMatrix*mvPosition;`)};
}
const glowColors=G?new Map():null;
function glow(x,y,z,s,c=0xffd194){
 if(G){
  // Reuse one Color key per hex value so RimeGPU.addGlow shares its glow
  // material (and pipeline) between all lamps of the same tint.
  let color=glowColors.get(c);if(!color){color=new T.Color(c);glowColors.set(c,color)}
  return G.addGlow(glowLayer,x,y,z,s,color);
 }
 addInstance('light',glowMat,x,y,z,s,s,1,c)}
const solids=[],benches=[];
// Vertical metadata for walkable props. Low street furniture uses the top of
// its real model (bench back/armrest, planter shrubs, hedge foliage); walls
// and buildings keep the full 8 m default so they cannot be jumped over.
const OBSTACLE=Object.freeze({
  bench:1.008,   // metal back support: .513 + .989 / 2
  planter:1.07,  // planter wall + shrub foliage / flowers
  pot:1.058,     // classroom planter block: .552 + 1.011 / 2
  hedge:1.12,    // low hedge: .793 + .717 / 2 * cos(.64) core + spread
  hedgeLow:1.16, // taller hedge: .859 + 1.29 / 2 * cos(1.2) + spread
  shrub:1.26     // square shrub pot: .754 + 1.13 / 2 * cos(.51)
});
function barrier(x,z,w,d,top=8,bottom=0,kind='solid'){
  const b=[x-w/2,z-d/2,x+w/2,z+d/2];
  b.top=top; b.bottom=bottom; b.kind=kind; b.height=top-bottom;
  solids.push(b);
  if(surfaceTag)markSurfaces.barriers.push(b);
  return b
}
function lowBarrier(x,z,w,d,top,kind){return barrier(x,z,w,d,top,0,kind)}
const fieldSize=touchScreen?2048:4096,field=canvas(fieldSize,fieldSize),fg=field.getContext('2d');fg.setTransform(fieldSize/800,0,0,fieldSize/800,fieldSize/2,fieldSize/2);
function area(x,z,w,d,c){fg.fillStyle=c;fg.fillRect(x-w/2,z-d/2,w,d)}
function radial(x,z,r,col){const g=fg.createRadialGradient(x,z,0,x,z,r);col.forEach(([k,v])=>g.addColorStop(k,v));fg.fillStyle=g;fg.fillRect(x-r,z-r,r*2,r*2)}
function shadow(x,z,r){radial(x,z,r,[[0,'rgba(14,14,31,.83)'],[.38,'rgba(15,14,32,.47)'],[1,'rgba(24,16,42,0)']])}
const poolCanvas=canvas(1024,1024),poolCtx=poolCanvas.getContext('2d');poolCtx.setTransform(1.28,0,0,1.28,512,512);
const poolMap=texture(poolCanvas,false);
function lightpool(x,z,k=4.9){
 const g=poolCtx.createRadialGradient(x,z,0,x,z,k);
 g.addColorStop(0,'rgba(216,153,88,.37)');g.addColorStop(.44,'rgba(223,161,108,.19)');g.addColorStop(1,'rgba(220,134,70,0)');
 poolCtx.globalCompositeOperation='lighter';poolCtx.fillStyle=g;poolCtx.fillRect(x-k,z-k,2*k,2*k)
}
const tile=canvas(512,512),ti=tile.getContext('2d');let noise=ti.createImageData(512,512);
for(let i=0;i<noise.data.length;i+=4){noise.data[i]=rand()*255;noise.data[i+1]=rand()*255;noise.data[i+2]=rand()*255;noise.data[i+3]=255}ti.putImageData(noise,0,0);const randTex=texture(tile,false);randTex.wrapS=randTex.wrapT=T.RepeatWrapping;
const baseMap=texture(field,false);
const tread=canvas(1536,3072),ink=tread.getContext('2d');
if(G)stone=G.makeStone(randTex);
const ground=G?G.makeGround({pools:poolMap,groundTex:baseMap,rnd:randTex,tread:texture(tread,false)}):new T.Mesh(new T.PlaneGeometry(1750,1750),new T.ShaderMaterial({
 uniforms:{frost:snowUniform,bright:daytime,t:clockU,pools:{value:poolMap},groundTex:{value:baseMap},rnd:{value:randTex},mirror:{value:rt.texture},size:{value:new T.Vector2()}},
 vertexShader:`varying vec3 wp;void main(){vec4 w=modelMatrix*vec4(position,1.);wp=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
 fragmentShader:`uniform float t,bright,frost;uniform sampler2D tread;uniform sampler2D groundTex,rnd,mirror,pools; uniform vec2 size; varying vec3 wp;
 vec3 n(vec2 p){return texture2D(rnd,p/512.).rgb;}
 float f(vec2 p){return .54*n(p).r+.26*n(p*2.01).r+.14*n(p*4.04).r+.06*n(p*8.21).r;}
 void main(){
 vec2 p=wp.xz;float x=p.x;float z=p.y;float dst=distance(wp,cameraPosition);float fres=pow(1.-abs(normalize(wp-cameraPosition).y),3.);
 vec2 uv=gl_FragCoord.xy/size;uv.y=1.-uv.y;
 vec2 stretch=p*vec2(1.63,13.21);vec3 pix=n(p*105.)-.5;
 vec3 col=texture2D(groundTex,vec2(.5,-.5)+vec2(x,-z)/800.+vec2(0.,1.)).rgb;
 vec4 lp=texture2D(pools,vec2(.5,.5)+vec2(x,-z)/800.);col+=lp.rgb*lp.a*(1.-bright);
 float bank=z+max(-x-70.,0.)*-.216+max(x-75.,0.)*.133;
 if(bank< -267.&&bank> -307.){
 float a=f(stretch+vec2(t*.36,t*.93)),b=f(stretch*2.2-t*.401);
 float rip=(a-.5)+.83*(b-.5);
 vec2 q=uv+vec2((b-.5)*.026,rip*.117+sin(p.x*.65+p.y*29.+t)*.005);
 vec3 skyRef=pow(texture2D(mirror,clamp(q,.002,.998)).rgb,vec3(.4545));
 col=mix(vec3(.084,.134,.25),skyRef,.57+.34*fres)+.064*rip;
 float shaft=abs(dot(normalize(p-cameraPosition.xz),normalize(vec2(1.,-.47))));
 if(bright>.5)col=mix(col,vec3(.151,.335,.342),.43)+.081*rip;
 col+=(1.-bright)*vec3(1.,.796,.648)*exp(-17.*shaft)*(.169+1.53*smoothstep(.19,.48,rip));
 }else{
 vec2 grid=p*vec2(1.36,2.72);grid.x+=.5*mod(floor(grid.y),2.);
 vec2 st=abs(fract(grid+.5)-.5);vec2 aa=clamp(fwidth(grid),vec2(.001),vec2(.5));
 float grout=1.-smoothstep(.002,.013+max(aa.x,aa.y)*.59,min(st.x,st.y));
 float moss=smoothstep(.028,.107,col.g-col.r);
 float tileNoise=n(floor(grid)*2.72).g-.5;
 float pavement=(1.-moss)*smoothstep(.204,.303,col.b);
 float rough=f(p*1.7);float slick=smoothstep(.408,.666,f(p*.347)+.097*(rough-.5));
 col*=1.+.118*pix.g+.122*(rough-.5)+.055*(f(p*11.)-.5)+pavement*(.069*tileNoise-grout*.201)*(1.-smoothstep(5.,33.,dst));
 if(abs(z)<400.&&abs(x)<400.){
  vec2 d=(n(p*vec2(8.,21.)).xy-.5)*.012 + (n(p*vec2(.99,7.2)).xy-.5)*.014;
  vec3 ref=pow(texture2D(mirror,clamp(uv+d,.002,.998)).rgb,vec3(.455));
  float k=(1.-moss)*(.036+.147*slick+.187*slick*fres);
  col=mix(col,ref,k*(1.-.905*bright))+.23*slick*max(ref-.63,0.)*(1.-bright);
 if(bright>.5)col=mix(col*vec3(1.384,1.361,1.235),col*vec3(1.61,1.973,1.36),moss);
 }else col=mix(vec3(.152,.186,.206),vec3(.327,.435,.282),bright)*(.851+.36*rough);
 if(bright>.5)col=mix(col,vec3(.321,.422,.32),.87*smoothstep(354.,417.,max(abs(x),abs(z))));
 }
 if(frost>.5&&(bank>-267.||bank< -307.)){
  vec2 loc=(p-vec2(64.,-36.))/vec2(48.,96.);
  float mask=smoothstep(0.,.054,loc.x)*smoothstep(0.,.072,loc.y)*(1.-smoothstep(.86,1.,loc.y))*(1.-smoothstep(.956,1.,loc.x));
  float foot=texture2D(tread,vec2(loc.x,1.-loc.y)).r-.4745;
  float cover=(f(p*.63)-.5)*.055+(f(p*6.5)-.5)*.044+.037*pix.r;
  vec2 d1=abs(p-vec2(100.68,-3.76))-vec2(2.326,4.49);
  vec2 d2=abs(p-vec2(101.12,15.11))-vec2(2.124,6.57);
  vec2 d3=abs(p-vec2(101.13,44.24))-vec2(1.919,3.96);
  float ao=min(length(max(d1,0.)),min(length(max(d2,0.)),length(max(d3,0.))));
  cover-=.245*exp(-ao*2.2)+.089*exp(-ao*.68);
  vec3 snowCol=vec3(.851,.878,.934)+cover+.469*mask*foot;
  snowCol+=.074*lp.rgb*(1.-bright);
  float playfield=1.-smoothstep(0.,5.,x+23.);
  float pc=mix(.082,.549,playfield*step(z,-49.));
  vec3 c=mix(snowCol,snowCol*(.59+.704*col),pc);
  col=mix(c*vec3(.857,.781,.812),c,bright);
 }
 float fogK=bright>.5?.00000099:.00000925;
 col=mix(col*mix(vec3(.79,.782,.854),vec3(1.),bright),mix(vec3(.585,.509,.616),vec3(.759,.82,.85),bright),1.-exp(-fogK*dst*dst));
 gl_FragColor=vec4(pow(max(col,vec3(.0)),vec3(2.2)),1.);
 #include <colorspace_fragment>
 }`}));
ground.rotation.x=-PI*.5;
scene.add(ground);
let mirrorFrame=0;
function draw(t){
 clockU.value=t;
 if(G){
  // WebGPU: sky follows the camera, the ground animates its river in TSL, and
  // the snow flurry is driven on the CPU. No mirror render targets are needed.
  ground.material.userData.time.value=t;sky.position.copy(cam.position);
  if(flurry.userData.tick)flurry.userData.tick(t,cam.position,cam.quaternion,mode&&mode.canvas?mode.canvas.height:innerHeight);
  renderer.render(scene,cam);return
 }
 reflectForecourt();
 if((!snowy||cam.position.z< -154||drone||mirrorFrame===0)&&(!low||mirrorFrame%2===0)){
 
 mirrorCam.position.copy(cam.position);mirrorCam.position.y*=-1;
 mirrorCam.rotation.set(-cam.rotation.x,cam.rotation.y,-cam.rotation.z,'YXZ');
 sky.position.copy(mirrorCam.position);ground.visible=false;shadows.visible=false;
 renderer.setRenderTarget(rt);renderer.render(scene,mirrorCam);renderer.setRenderTarget(null);ground.visible=true;shadows.visible=true;
 }
 mirrorFrame++;sky.position.copy(cam.position);renderer.getDrawingBufferSize(ground.material.uniforms.size.value);
 renderer.render(scene,cam)
}

const gray=0xbdb9b9,steel=0x555765,metal=0x353643,dark=0x363444,cream=0xe0d7cb;
function sign(x,y,z,w,h,words,opt={}){
 const c=canvas(Math.max(144,Math.round(w*96)),Math.max(104,Math.round(h*96))),g=c.getContext('2d'),W=c.width,H=c.height;
 if(opt.bg){g.fillStyle=opt.bg;g.fillRect(0,0,W,H)}
 if(opt.trim){g.strokeStyle=opt.trim;g.lineWidth=2.6;g.strokeRect(5,5,W-10,H-10)}
 g.textBaseline='middle';g.textAlign='center';g.fillStyle=opt.ink||'#fff1ca';
 const k=opt.vertical?Math.min(W*.8,H/words.length*.84):Math.min(H*.8,W/words.length*.92);
 g.font=(opt.weight||600)+' '+Math.floor(k)+'px '+(opt.font||'"STKaiti","KaiTi","SimSun",serif');
 if(opt.shadow){g.shadowColor='#100c1c';g.shadowBlur=6;g.shadowOffsetY=3}
 for(let i=0;i<words.length;i++)g.fillText(words[i],opt.vertical?W/2:W*(.5+.91*((i+.5)/words.length-.5)),opt.vertical?H*(.5+.904*((i+.5)/words.length-.5)):H*.53);
 return imagePlane(texture(c),x,y,z,w,h,opt.a||0)
}
function lamp(x,z,h=4.6,ang=0,road=false){
 withSurface('lamp',()=>{
  const dx=Math.sin(ang),dz=Math.cos(ang),a=road?1.56:.62;
  pole(x,0,z,x,h-.42,z,.081,steel,.049);pole(x,0,z,x,.49,z,.158,metal,.114);
  pole(x,h-.42,z,x+dx*a*.68,h,z+dz*a*.68,.053,steel);
  const u=x+dx*a,v=z+dz*a;
  box(u,h,v,.328,.115,.88,steel,ang);bulb(u,h-.073,v,.28,.05,.79,0xffebc6,ang);
  glow(u,h-.17,v,2.96,0xffce9d);lightpool(u,v,h*1.23);barrier(x,z,.23,.23)
 });
}
function bench(x,z,a=0){
 withSurface('bench',()=>{
  const C=Math.cos(a),S=Math.sin(a),part=(u,y,v,w,h,d,c)=>box(x+C*u+S*v,y,z+C*v-S*u,w,h,d,c,a);
  for(let k=0;k<5;k++)part(0,.49,-.232+k*.116,2.14,.059,.107,0x996443);
  for(let k=0;k<3;k++)part(0,.69+k*.128,-.247,2.14,.11,.053,0xaa7047);
  for(const side of [-.813,.813]){
   part(side,.33,-.222,.069,.59,.078,metal);part(side,.24,.22,.07,.48,.07,metal);
   part(side,.513,-.274,.06,.989,.053,metal);part(side,.425,0,.07,.081,.64,metal);part(side,.633,0,.062,.044,.57,metal)
  }
  shadow(x,z,1.55);lowBarrier(x,z,Math.abs(C)*2.16+Math.abs(S)*.61,Math.abs(S)*2.16+Math.abs(C)*.61,OBSTACLE.bench,'bench');benches.push({x,z,a})
 });
}
function foliage(x,y,z,w,h,ang,tilt,bright){
 const tone=new T.Color(.167*bright,.19*bright,.317*bright);
 addInstance('leaf',leafMat,x,y,z,w,h,1,tone,ang,tilt,R(-.35,.35))
}
function tree(x,z,h=8,far=false){
 const r=h*.025;pole(x,0,z,x,h*.54,z,r,0x59473e,r*.59);pole(x,0,z,x,1.25,z,r+.014,0xd5cbc1);
 if(!far){treeBarriers.push(barrier(x,z,r*1.69,r*1.69));shadow(x,z,h*.5)}
 const ph=R(0,TAU);
 for(let i=0;i<(far?4:8);i++){
  const a=ph+2.397*i,d=h*R(.136,.281),u=x+Math.cos(a)*d,v=z+Math.sin(a)*d,y=h*(.552+i*(far?.081:.046));
  if(!far){pole(x,h*(.28+.029*i),z,u,y,v,r*.54,0x564039,.06);
    pole(u-(u-x)*.37,y-.74,v-(v-z)*.37,u+.45,y+.63,v+.39,r*.28,0x59433b,.022)}
  const k=h*R(.39,.653),m=R(.72,1.21);
  foliage(u,y,v,k,k*1.02,a,.34,m);if(!far)foliage(u,y,v,k*1.18,k*.99,a+1.47,.52,m*.86)
 }
 foliage(x,h*.91,z,h*.68,h*.54,ph,.96,.94);
 if(!far){foliage(x,h*.871,z,h*.591,h*.64,ph+1.54,.647,1.1);foliage(x,h*.564,z,h*.53,h*.581,ph,-1.38,.62)}
}
function planter(x,z,w,d,flowers=false){
 box(x,.174,z,w,.344,d,0xacaab2);box(x,.351,z,w+.064,.074,d+.064,0xddcfc1);box(x,.396,z,w-.246,.066,d-.246,0x524740);
 shadow(x,z,Math.max(w,d)*.761);
 let n=Math.ceil(Math.max(w,d)*1.53);
 for(let i=0;i<n;i++){
  let u=x+R(-.4,.4)*w,v=z+R(-.374,.374)*d;
  foliage(u,.689,v,1.16,.706,R(0,TAU),.14,.967);foliage(u,.692,v,1.12,.74,R(0,TAU),1.21,.93);
  if(flowers)for(let j=0;j<6;j++)addInstance('box',stone,u+R(-.5,.5),R(.797,1.03),v+R(-.295,.295),.078,.079,.077,[0xe75879,0xff9d67,0xfff3df,0xf8e276][j%4],rand(),rand(),rand())
 }
 lowBarrier(x,z,w,d,OBSTACLE.planter,'planter')
}
const paneMats=[],paneCanvases=[];
for(let n=0;n<14;n++){
 let c=canvas(192,174),g=c.getContext('2d');let light=n>7;
 let grad=g.createLinearGradient(0,0,0,174);
 grad.addColorStop(0,light?['#ffefc1','#ffdab2','#d8e7ff'][n%3]:['#57788e','#608298','#6c8b9b','#40657d'][n%4]);grad.addColorStop(1,light?['#e79f72','#c58570','#99a0bb'][n%3]:['#334652','#2e434d','#2b4555','#334e5b'][n%4]);
 g.fillStyle=grad;g.fillRect(0,0,192,174);
 if(light){g.fillStyle='#ffffef';g.fillRect(43,21,98,4);g.fillRect(49,49,66,2)}
 g.fillStyle=light?'#5937454f':'#2223389b';
 for(let j=0;j<9;j++)g.fillRect(j*22,R(131,168),R(10,30),62);
 for(let k=0;k<Math.floor(R(2,13));k++){g.fillStyle=k%2?'#83607349':'#e8e5ca31';g.fillRect(k*8,0,8,174)}
 g.fillStyle='#212638';for(let x of [0,58,130,188])g.fillRect(x,0,4,174);
 for(let y of [0,39,170])g.fillRect(0,y,192,4);
 if(G)paneCanvases.push(c);
 else paneMats.push(new T.MeshBasicMaterial({map:texture(c)}))
}
let windowAtlasMat=null;
if(G){
 // One 4x4 atlas + one TSL material replaces 14 separate pane materials.
 // Previously every stage flushed 14 window InstancedMeshes and each one
 // became its own WebGPU pipeline (14 x 8 stages = 112 shader compiles).
 const atlas=canvas(1024,1024),ag=atlas.getContext('2d');
 for(let n=0;n<14;n++){
  const c=paneCanvases[n],col=n%4,row=Math.floor(n/4),x=col*256,y=row*256;
  ag.drawImage(c,0,0,192,174,x,y+12,256,232);
  // Replicate the top and bottom rows into the 12 px gutters so mipmaps do
  // not bleed neighbouring tiles into the pane texture.
  ag.drawImage(c,0,0,192,1,x,y,256,12);
  ag.drawImage(c,0,173,192,1,x,y+244,256,12);
 }
 const S=T.TSL,atlasTex=texture(atlas);
 const paneIdx=S.attribute('aPane','float');
 const col=paneIdx.mod(4),row=paneIdx.div(4).floor();
 const uvs=S.uv();
 // Inner tile rect in atlas UV: 4 px inset on every side, flipY accounted for.
 const au=col.mul(.25).add(uvs.x.mul(.2421875).add(.00390625));
 const av=row.mul(-.25).add(uvs.y.mul(.21875)).add(.765625);
 windowAtlasMat=new T.MeshBasicNodeMaterial();
 windowAtlasMat.colorNode=S.texture(atlasTex,S.vec2(au,av));
 paneMats.push(windowAtlasMat);
}else paneMats.forEach(m=>m.userData.original=m.map);
function windows(x,y,z,w,h,a,idx=0,b=1){
 let i=idx<0?Math.floor(R(0,8)):idx>=1?Math.floor(R(8,14)):Math.floor(R(0,14));
 // A small stand-off keeps panes from competing with coplanar wall faces at distance.
 if(G)addInstance('window',windowAtlasMat,x+Math.sin(a)*.028,y,z+Math.cos(a)*.028,w,h,1,new T.Color(b,b,b),a,0,0,null,i);
 else addInstance('window',paneMats[i],x,y,z,w,h,1,new T.Color(b,b,b),a)
}
function block(x,z,w,d,f=5,clr=0xcac6c4,style=0){
 const h=f*3.72+.44;
 box(x,h*.5,z,w,h,d,clr);barrier(x,z,w,d);
 for(let j=1;j<=f;j++)box(x,j*3.72,z,w+.245,.16,d+.25,style===0?0xe3ddd1:0xbcbfc0);
 box(x,h+.095,z,w+.57,.27,d+.46,0xd5cfd1);box(x,h+.3,z,w+.32,.11,d+.21,steel);
 for(let j=-1;j<=1;j+=2){box(x+j*w*.318,h+.8,z,w*.16,.986,d*.48,0xa4a1aa)}
 for(let a=0;a<4;a++){
  const u=Math.sin(a*PI/2),v=Math.cos(a*PI/2),D=(a%2?w:d)/2,L=(a%2?d:w),cols=Math.floor(L/(style===1?3.05:3.5)),k=L/cols;
  for(let i=0;i<cols;i++){
   let offset=k*(i+.5)-L/2,X=x+u*(D+.028)+v*offset,Z=z+v*(D+.028)-u*offset;
   if(style===0&&i%4===0)box(X-v*k*.43,h*.51,Z+u*k*.43,.34,h,.397,0xe1dfdc,a*PI/2);
   for(let j=0;j<f;j++){
    let Y=1.992+j*3.72;
    windows(X,Y,Z,k*.737,2.08,a*PI/2,rand()<.44?1:-1);
    if(style!==2)box(X+u*.064,Y-1.106,Z+v*.064,k*.793,.13,.24,0x807e89,a*PI/2);
    if(style===1&&j%2&&i%2===0){box(X+u*.243-v*.97,Y-.92,Z+v*.243+u*.97,.8,.512,.417,0xbbb8bb,a*PI/2)}
   }
  }
 }
 area(x,z,w+.79,d+.83,'#343243');
 return h
}
function gate(){
 for(let side of [-1,1]){
  let x=side*8.39,z=185;
  box(x,3.59,z,3.82,7.18,4.6,0xbab4af);
  box(x,3.31,z+2.365,3.65,6.62,.159,0x736f77);
  for(let i of [-1,1])box(x+i*1.047,3.314,z+2.489,1.554,6.628,.41,0xe2dacf);
  box(x,6.362,z+2.52,1.06,.566,.38,0xd7cfc6);box(x,.255,z+2.48,1.07,.51,.32,0xd8d5cf);
  box(x,6.91,z,3.93,.266,4.686,0x807d85);box(x,7.22,z,4.08,.33,4.81,0xe4ded7);
  box(x,7.48,z,3.924,.181,4.633,0x6e6970);box(x,7.971,z,4.156,.86,4.948,0xd1cec7);
  for(let i=1;i<6;i++)for(let j of [-1,1])box(x+j*1.045,i*1.04,z+2.697,1.556,.019,.018,0xaaa39b);
  barrier(x,z+.175,3.847,5.08);shadow(x,z+2.5,4.5);
  for(let k of [-1,1]){
    bulb(x+k*.969,.186,z+2.948,.43,.089,.25,0xffdb98);
    glow(x+k*.969,.26,z+2.958,1.39,0xffc88b)
  }
  lightpool(x,188,4.2);
  const warm=new T.PointLight(0xffc184,18.4,7.3,1.7);warm.position.set(x,1.44,189.71);scene.add(warm);
  const wing=side*17.09;
  box(wing,1.72,z,13.58,3.44,4.35,0xadabae);box(wing,3.453,z,14.18,.72,4.65,0xe0dbd5);
  box(wing,2.943,z,14.03,.14,4.618,metal);barrier(wing,z,13.66,4.4);
  for(let j=0;j<5;j++)windows(wing-5.13+j*2.572,1.844,z+2.195,2.516,1.795,0,j===3?1:-1);
  for(let j=0;j<5;j++)windows(wing-5.13+j*2.572,1.844,z-2.195,2.516,1.795,PI,-1);
  for(let j=0;j<39;j++){
    let a=side*(24.1+j*4.43);box(a,1.04,z,.26,2.08,.31,0xa49fa4);
    for(let k=0;k<17;k++)box(a+side*k*.261,1.,z,.037,1.94,.051,metal);
    box(a+side*2.215,1.84,z,4.43,.065,.067,metal);box(a+side*2.215,.29,z,4.43,.064,.073,metal)
  }
  barrier(side*110.45,185,173.08,.23);
 }
 box(8.39,3.52,187.78,.887,4.86,.187,cream);
 sign(8.39,3.52,187.88,.852,4.76,'沈阳二中',{vertical:true,ink:'#272230',bg:'#ece4d6',font:'"STXingkai","STKaiti","KaiTi",serif'});
 for(let i=0;i<10;i++){
  let x=-6.42+i*.387;
  pole(x,.13,185,x,1.574,185,.052,steel);
  box(x,.147,185,.165,.239,.39,metal);
  for(let s of [1,-1])pole(x,.83+s*.577,185,x+.387,.83-s*.577,185,.033,0x4f5362)
 }
 box(-4.524,1.429,185,3.926,.069,.092,metal);barrier(-4.475,185,3.97,.42);
 for(let j=0;j<6;j++){box(10.1+j*.8,.1,188.81,.76,.199,.305,gray)}
}


// Local +Z is the shop front. The checkout marker is on the customer's side.
let campusCheckout=null;
function campusShop(cx,cz,a=0){
 const ca=Math.cos(a),sa=Math.sin(a),half=Math.PI/2;
 const X=(x,z)=>cx+ca*x+sa*z,Z=(x,z)=>cz+ca*z-sa*x;
 const B=(x,y,z,w,h,d,col,r=0)=>box(X(x,z),y,Z(x,z),w,h,d,col,a+r);
 const L=(x,y,z,w,h,d,col)=>bulb(X(x,z),y,Z(x,z),w,h,d,col,a);
 const wall=(x,z,w,d,r=0)=>{
   const c=Math.abs(Math.cos(a+r)),s=Math.abs(Math.sin(a+r));
   barrier(X(x,z),Z(x,z),w*c+d*s,w*s+d*c)
 };
 campusCheckout={x:X(2.03,.06),z:Z(2.03,.06)};
 const pine=0x174942,deep=0x133932,jade=0x397466,porcelain=0xf1e7cf,
       timber=0xb37e4e,orange=0xe48539,iron=0x353b42,tin=0xc3c7bd;
 // One atlas and one static draw call for every package, shelf edge and sign.
 const N=2048,atlas=canvas(N,N),g=atlas.getContext('2d');
 const vertices=[],uv=[],faces=[];
 const ink='#17483f',paper='#fff5da',amber='#ff963d';
 function rect(x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h)}
 function path(points,c){
   g.beginPath();for(let i=0;i<points.length;i+=2)i?g.lineTo(points[i],points[i+1]):g.moveTo(points[i],points[i+1]);
   g.closePath();g.fillStyle=c;g.fill()
 }
 function oval(x,y,w,h,c,t=0){
   g.fillStyle=c;g.beginPath();g.ellipse(x,y,w,h,t,0,2*Math.PI);g.fill()
 }
 function text(t,x,y,size,c=paper,weight=700,maxWidth=1800,font='"Microsoft YaHei","PingFang SC",sans-serif'){
   g.fillStyle=c;g.font=weight+' '+size+'px '+font;g.textAlign='center';g.textBaseline='middle';
   g.fillText(t,x,y,maxWidth)
 }
 function grad(x,y,w,h,...cols){
   const f=g.createLinearGradient(x,y,x+w,y+h);
   cols.forEach((c,i)=>f.addColorStop(i/(cols.length-1),c));return f
 }
 function panel(x,y,w,h,draw){
   g.save();g.translate(x,y);g.beginPath();g.rect(0,0,w,h);g.clip();draw(w,h);g.restore();
   return [(x+1.6)/N,1-(y+h-1.6)/N,(x+w-1.6)/N,1-(y+1.6)/N]
 }
 function place(t,x,y,z,w,h,r=0,tilt=0){
   const i=vertices.length/3,co=Math.cos(a+r),si=Math.sin(a+r),f=Math.sin(tilt),v=Math.cos(tilt);
   for(const [sx,sy] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
     const u=sx*w*.5,k=sy*h*.5;
     vertices.push(X(x,z)+co*u+si*f*k,y+v*k,Z(x,z)-si*u+co*f*k);
     uv.push(t[sx<0?0:2],t[sy<0?1:3])
   }
   faces.push(i,i+1,i+2,i,i+2,i+3)
 }
 function orangeSlice(x,y,r){
   oval(x,y,r,r,'#ec6c21');oval(x,y,r*.91,r*.91,'#fff5c4');
   g.save();g.translate(x,y);
   for(let j=0;j<9;j++){
     g.rotate(Math.PI*2/9);g.beginPath();g.moveTo(0,0);g.arc(0,0,r*.81,.044,.65);
     g.fillStyle=j%2?'#ffad22':'#ff9619';g.fill()
   }
   g.restore()
 }
 const fascia=panel(4,4,2040,168,(w,h)=>{
   rect(0,0,w,h,grad(0,0,0,h,'#295c4e','#154b40','#103d35'));
   for(let i=0;i<w;i+=4)rect(i,0,1,h,'#162e2215');
   rect(0,6,w,3,'#92a890');rect(0,h-10,w,3,'#b4b99a');
   // Sunrise over an open book, picked out in enamel on the green fascia.
   oval(580,69,33,33,amber);
   path([521,69,573,87,577,124,521,104],paper);path([639,69,587,87,583,124,639,104],paper);
   for(let i=0;i<5;i++){
     const x=731+147*i;
     text('校园小卖部'[i],x+3,92,121,'#092923',900,139);
     text('校园小卖部'[i],x,86,121,'#fffae9',900,139)
   }
   for(const s of [-1,1]){
     const x=1020+s*762;
     text(s<0?'饮 料    ·    零 食':'文 具    ·    冰 品',x,86,41,'#e7eedc',500);
     rect(x-108,127,216,4,'#eb9c51')
   }
   for(const x of [455,1450])rect(x,57,2,55,'#cbdab3')
 });
 const stripe=(w,h,scallop)=>{
   const n=28,s=w/n;
   for(let i=0;i<n;i++){
     const col=i%2?'#f1e9cf':'#286352';
     rect(i*s,0,s+.4,h*(scallop?.62:1),col);
     if(scallop)oval((i+.5)*s,h*.56,s*.51,h*.44,col);
     else {rect(i*s,0,2,h,'#2529173e');rect(i*s+5,0,1.5,h,'#fefce5a8')}
   }
   if(!scallop)rect(0,0,w,h,grad(0,0,0,h,'#192b3859','#f5ebcc08','#1a26132a'))
 };
 const canopy=panel(4,180,2040,120,(w,h)=>stripe(w,h,false));
 const skirt=panel(4,308,2040,40,(w,h)=>stripe(w,h,true));

 // Paint shelves at package scale, including contact shadows and printed price tags.
 function price(x,y,value){
   rect(x-21,y,42,17,'#fff2d0');rect(x-21,y,8,17,'#f18a3a');
   text(value.toFixed(2),x+4,y+9,13,'#382f28',700,30)
 }
 function shelfEdge(w,y,n){
   rect(0,y,w,25,grad(0,y,0,25,'#eadfc8','#a8a893','#52574d','#182523'));
   for(let i=0;i<n;i++)price((i+.5)*w/n,y+1,1+(i*3+y)%5*.5)
 }
 const drinks=panel(4,356,1004,676,(w,h)=>{
   rect(0,0,w,h,'#1b3539');
   for(let j=0;j<3;j++){
     const x=j*w/3;
     rect(x+6,7,w/3-12,65,grad(0,0,0,75,'#e8ffff','#a3dfec'));
     text(['冰 镇 饮 料','鲜 奶 · 果 汁','茶 饮 · 汽 水'][j],x+w/6,41,35,'#195157',800);
     rect(x+11,82,w/3-22,577,grad(x,0,w/3,0,'#bfd8cf','#697f7e','#475d59','#c1d8d8'));
     for(let row=0;row<5;row++){
       const y=174+row*115;
       rect(x+11,y-92,w/3-22,92,grad(0,y-92,0,92,'#0b22297a','#0c132015','#10212799'));
       for(let i=0;i<8;i++){
         const k=(j*3+row*2+(i>>2))%9;
         const col=['#3886ac','#309b6a','#df562a','#e39c27','#6aaec9','#e74632','#9d502c','#75a539','#edb833'][k];
         const item=['泉水','绿茶','汽水','橙汁','牛奶','可乐','红茶','青柠','菠萝'][k];
         const px=x+33+i*38.1,H=86-(row%2)*6-(k===5?19:0);
         g.save();g.translate(px,y);g.scale(.91,H/90);
         oval(0,-2,19,4,'#162326b0');
         if(k===4){
           rect(-16,-72,32,70,'#fffce9');path([-16,-72,-11,-86,12,-86,16,-72],'#8bb8e0');
           rect(-14,-88,26,5,'#477fa6');rect(-15,-26,31,22,col)
         }else if(k===5){
           rect(-17,-87,34,85,col);rect(-16,-90,32,5,'#b9c6c7');rect(-17,-6,34,4,'#abaea4')
         }else{
           const liquid=['#b8dae5','#c0ba65','#f59443','#ffc451','#fff','#932b1b','#a95b33','#cce691','#fcb750'][k];
           path([-16,-5,-17,-64,-8,-77,-8,-83,8,-83,8,-77,17,-64,16,-5,10,-1,-10,-1],liquid);
           rect(-10,-90,20,10,col);rect(-17,-65,34,3,'#fff8');
           rect(-17,-53,34,35,col);rect(-17,-17,34,3,'#f4eac8')
         }
         text(item,0,k===4?-44:-35,15,k===4?'#2573a2':'#fff9dc',800,30);
         rect(-16,-67,32,64,grad(-16,0,32,0,'#13192660','#fff6','#fff0','#18282736'));
         rect(-11,-65,2,56,'#ffffff6b');g.restore()
       }
       g.save();g.translate(x,y);shelfEdge(w/3,0,4);g.restore()
     }
     path([x+12,84,x+110,84,x+316,353,x+316,457],'#efffff21');
     path([x+14,367,x+14,436,x+207,661,x+262,661],'#efffff1a');
     for(const u of [x+6,x+w/3-10])rect(u,80,5,582,'#edffff')
   }
 });
 const kinds=['薯片','米饼','蛋卷','海苔','饼干','面包','果冻','蛋糕','花生'];
 const colors=['#e44930','#f4b532','#387cb3','#3b9457','#da7935','#ecd49b','#d66191','#a76a3e','#438f96'];
 function packet(x,y,w,h,k){
   g.save();g.translate(x,y);g.scale(w/64,h/91);
   rect(-31,-89,62,87,'#1d161852');
   const col=colors[k%9];
   path([-31,-87,30,-87,27,-73,31,-17,29,-2,-31,-2,-28,-16,-32,-70],col);
   for(const j of [-87,-9]){
     rect(-31,j,61,6,'#ffebba44');
     for(let q=-29;q<30;q+=4)rect(q,j,1,6,'#34181755')
   }
   path([-28,-73,28,-81,29,-49,-28,-43],k===5?'#95411a':'#fff5cd');
   g.save();g.rotate(-.11);text(kinds[k%9],6,-60,22,k===5?paper:'#793425',900,53);g.restore();
   for(let j=0;j<3;j++){
     const px=-12+11*j,py=-28+6*(j%2);
     oval(px,py,11,8,'#804322',-.4+j*.4);
     oval(px,py-2,11,8,k%9===3?'#304834':j===1?'#ffbe4b':'#ffe69d',-.4+j*.4)
   }
   rect(-29,-84,58,79,grad(-29,0,59,0,'#5524176b','#fff4','#fff0','#fff2','#361f165a'));g.restore()
 }
 const snacks=panel(1016,356,1028,676,(w,h)=>{
   rect(0,0,w,h,'#513928');rect(0,0,w,62,'#bf5c28');
   text('课 间 零 食',w/2,32,39,'#fff4c9',800);
   for(const x of [178,w-178])rect(x-100,31,200,3,'#f7bb71');
   for(let j=0;j<5;j++){
     const y=160+j*121;
     rect(0,y-99,w,100,grad(0,y-98,0,100,'#231814','#5a4333','#2e2118'));
     for(let i=0;i<16;i++){
       const k=(Math.floor(i/3)+j*3)%9;
       packet((i+.5)*w/16,y,64,82+((i*7+j*9)%16),k)
     }
     shelfEdge(w,y,8)
   }
 });
 const stationery=panel(4,1040,896,520,(w,h)=>{
   rect(0,0,w,h,'#cdbf9b');rect(0,0,w,58,ink);
   text('文 具 用 品',w/2,31,34);
   for(let j=0;j<3;j++){
     const y=190+152*j;
     rect(0,y-129,w,129,grad(0,y-129,0,129,'#4c3925','#a99373','#796344'));
     for(let i=0;i<11;i++){
       const x=8+80*i,col=['#5184a8','#8db36b','#efbe5a','#dc734d','#83c2bd'][((i>>1)+j)%5];
       if(j===1){
         rect(x,y-121,73,121,'#ddd4bb');rect(x,y-120,73,22,col);text(i<6?'中性笔':'自动铅笔',x+36,y-109,14,'#142d33');
         for(let p=0;p<5;p++){
           const u=x+7+13*p;
           rect(u,y-92,8,86,i%2?'#485260':'#f3f5ed');rect(u+1,y-91,2,85,'#fff8');
           rect(u,y-95,8,26,p%2?ink:col);rect(u,y-25,8,19,col)
         }
       }else{
         rect(x,y-115,73,115,col);rect(x+3,y-114,3,110,'#22304060');
         rect(x+10,y-96,55,40,paper);
         text(['作业本','笔记本','练习本'][i%3],x+37,y-83,15,ink,700,51);
         rect(x+18,y-67,39,1,ink);rect(x+32,y-26,27,2,'#fff6')
       }
     }
     shelfEdge(w,y,7)
   }
 });
 function ice(x,y,scale,c){
   g.save();g.translate(x,y);g.scale(scale,scale);g.rotate(.31);
   rect(-8,35,16,63,'#d4944f');oval(0,97,8,6,'#d4944f');
   rect(-35,-40,70,93,c);oval(0,-40,35,30,c);oval(-19,-25,6,28,'#fff5');
   rect(-24,18,48,5,'#fff4');g.restore()
 }
 const iceFront=panel(908,1040,628,244,(w,h)=>{
   rect(0,0,w,h,grad(0,0,w,h,'#67bcda','#308fb5','#305e93'));
   for(let i=0;i<31;i++)oval((i*143)%w,(i*67)%h,i%5+2,i%5+2,'#ecffff73');
   ice(99,110,1.17,'#ff8c38');ice(531,102,1.14,'#ffecd1');
   text('清凉冰品',312,100,69,'#185794',900);text('清凉冰品',312,94,69,'#fff6d9',900);
   text('雪糕  ·  冰棍',312,172,31,'#d0f5fa',500)
 });
 const iceTop=panel(908,1292,628,268,(w,h)=>{
   rect(0,0,w,h,'#dfe6dd');
   for(let k=0;k<6;k++){
     const x=9+102*k;
     rect(x,10,97,249,'#87918e');
     for(let i=0;i<6;i++){
       const y=14+41*i,col=['#4aa497','#d85a45','#458ec6','#edb43c','#693829','#62accc'][k];
       rect(x+5,y,87,36,col);text(k===2?'老冰棍':'雪糕',x+54,y+19,18,paper);
       rect(x+9,y,2,36,'#fff7');rect(x+87,y,2,36,'#fff7');ice(x+22,y+16,.2,'#fff3ce')
     }
   }
   rect(0,0,w,h,grad(0,0,w,h,'#b8ebff55','#d0efff22','#f7ffff65','#96ddf338'));
   for(let i=0;i<3;i++)path([182*i,0,182*i+53,0,182*i+191,h,182*i+138,h],'#ffffff38')
 });
 const drinkAd=panel(1544,1040,244,336,(w,h)=>{
   rect(0,0,w,h,'#fff4cf');rect(6,6,w-12,h-12,'#e85f29');
   for(let i=0;i<18;i++)oval(17+i*59%209,29+i*43%288,i%7+2,i%7+2,'#ffd89485');
   text('冰镇汽水',122,54,46,paper,900);text('清爽橘子味',122,101,26,paper);
   orangeSlice(91,220,78);orangeSlice(161,249,55);oval(166,154,44,14,'#5a964d',-.52)
 });
 const booksAd=panel(1796,1040,248,336,(w,h)=>{
   rect(0,0,w,h,paper);rect(7,7,w-14,h-14,'#34748c');
   text('新学期',124,59,54);text('文具补给站',124,112,32);
   g.save();g.translate(127,231);g.rotate(.35);
   rect(-53,-72,116,150,'#e9b84b');rect(-46,-72,5,150,'#955324');rect(-22,-45,68,34,paper);text('练习本',12,-27,19,ink);
   g.rotate(-.78);rect(-65,-74,18,144,'#e66139');rect(-62,-69,3,134,'#ffbd75');
   path([-65,70,-46,70,-56,92],'#edca93');g.restore()
 });
 const pos=panel(1544,1384,296,176,(w,h)=>{
   rect(0,0,w,h,'#183532');text('欢迎光临',w*.5,58,46,'#b8f4bb',600);
   text('￥ 0.00',w*.5,124,43,'#ffca74',500)
 });
 const open=panel(1848,1384,196,100,(w,h)=>{
   rect(0,0,w,h,paper);rect(5,5,w-10,h-10,ink);text('营业中',w/2,h/2,46)
 });
 const floorTile=panel(4,1568,804,476,(w,h)=>{
   rect(0,0,w,h,'#9f9a84');
   for(let j=0;j<10;j++)for(let i=0;i<17;i++){
     rect(i*w/17,j*h/10,w/17-1,h/10-1,(j+i*7)%4?'#d5cfbe':'#d9d5c7');
     rect(i*w/17,j*h/10,w/17-1,1,'#eee7ce')
   }
   rect(0,0,w,h,grad(0,0,0,h,'#44311288','#27170e14','#43290210','#f4efd120'));
   for(const [x,z,W,D] of [[-2.32,.42,1.68,.78],[2.48,-1,2.1,.88],[3.72,2.05,1.95,.91],[0,-2.72,10.25,.84],[-4.92,.06,.66,4.02]]){
     g.save();g.shadowBlur=19;g.shadowColor='#291c15ba';
     rect(w/2+(x-W/2)*75,h/2+(z-D/2)*74,W*75,D*74,'#442d1729');g.restore()
   }
   rect(w/2-83,h-69,166,55,'#253b34');
   for(let i=0;i<23;i++)rect(w/2-79+i*7,h-65,3,47,'#506554')
 });
 const pay=panel(816,1568,708,236,(w,h)=>{
   rect(0,0,w,h,ink);for(let x=0;x<w;x+=15)rect(x,0,2,h,'#071d1c59');
   rect(0,0,w,10,amber);text('收 银 台',w/2,104,84);text('请 自 觉 排 队',w/2,181,27,'#e8cf9b',500)
 });
 const menu=panel(1532,1568,512,476,(w,h)=>{
   rect(0,0,w,h,'#ac7042');rect(10,10,w-20,h-20,'#fceecb');
   text('今日供应',w/2,68,53,ink);rect(46,113,420,3,'#dc8842');
   const names=['冰镇汽水','纯牛奶','冰红茶','薯片','中性笔'];
   names.forEach((t,i)=>{
     const y=159+63*i;text(t,137,y,36,ink,600);
     rect(236,y,96,2,'#d9ba87');text('￥'+[3,3,3,4,2][i]+'.00',397,y,35,'#a0462e',700)
   })
 });
 const till=panel(816,1812,708,94,(w,h)=>{
   rect(0,0,w,h,ink);rect(0,h-7,w,7,amber);text('收 银 处',w/2,44,61)
 });
 const cake=panel(816,1914,708,130,(w,h)=>{
   rect(0,0,w,h,'#4e3622');
   for(let i=0;i<9;i++)packet((i+.5)*w/9,111,75,105,i<3?5:i<6?2:7);
   shelfEdge(w,109,5)
 });

 // Enclosure sits just below the second-storey slab. The door has a full 2.8 m opening.
 B(0,.035,0,10.77,.07,6.39,0xb3aa99);
 place(floorTile,0,.074,0,10.76,6.38,0,-half);
 B(0,3.28,0,10.77,.88,6.38,porcelain);
 B(0,1.453,-3.115,10.76,2.774,.15,porcelain);wall(0,-3.115,10.76,.15);
 for(const s of [-1,1]){
   B(s*5.305,1.453,.07,.15,2.774,6.21,porcelain);
   wall(s*5.305,.07,.15,6.21);
   B(s*5.208,.48,.03,.044,.81,6.12,jade);
   B(s*5.188,.91,.03,.071,.047,6.12,timber);
   B(s*5.211,2.46,.03,.042,.062,6.12,pine);
   B(s*3.39,.32,3.085,3.98,.50,.21,porcelain);
   B(s*3.39,.152,3.204,3.98,.163,.038,pine);
   B(s*3.39,.566,3.081,3.98,.058,.267,pine);
   wall(s*3.39,3.085,3.98,.21);
   for(const x of [1.46,2.727,4.016,5.303]){
     const w=x===1.46||x>5?.12:.049;
     B(x*s,1.577,3.09,w,2.016,.166,pine);
     B(x*s,1.58,3.181,w*.27,2.01,.021,jade)
   }
   B(s*3.39,2.273,3.091,3.98,.036,.157,pine);
   B(s*3.385,1.105,3.115,3.86,.031,.017,porcelain);
   B(s*3.385,1.063,3.115,3.86,.013,.017,porcelain);
   place(s<0?drinkAd:booksAd,s*4.64,1.62,3.14,.855,1.18);
   B(s*4.64,1.62,3.125,.854,1.18,.012,porcelain);
   B(s*1.455,1.318,3.208,.11,2.502,.096,jade);
   B(s*1.451,1.239,3.303,.038,.74,.053,tin);
   for(let h of [.94,1.54])B(s*1.451,h,3.268,.035,.042,.071,tin)
 }
 const windowMat=new T.MeshBasicMaterial({color:0x90bfc2,side:T.DoubleSide,transparent:true,opacity:.135,depthWrite:false});
 for(const s of [-1,1])addInstance('window',windowMat,X(3.39*s,3.09),1.578,Z(3.39*s,3.09),3.82,1.974,1,0xffffff,a);
 B(0,2.691,3.09,10.76,.302,.22,pine);
 B(0,3.25,3.235,10.79,.878,.16,deep);
 B(0,3.699,3.243,10.799,.041,.212,jade);
 place(fascia,0,3.253,3.323,10.745,.841);
 L(0,2.841,3.329,10.725,.031,.036,0xffdd93);
 const tilt=-half+Math.atan2(.237,.738);
 addInstance('box',stone,X(0,3.632),2.665,Z(0,3.632),10.765,.047,.775,pine,a,Math.atan2(.237,.738));
 place(canopy,0,2.692,3.641,10.78,.775,0,tilt);
 place(skirt,0,2.475,4.014,10.78,.205);
 for(let x of [-5.15,-1.54,1.54,5.15]){
   B(x,2.491,3.585,.038,.04,.795,iron);
   pole(X(x,3.197),2.119,Z(x,3.197),X(x,3.896),2.496,Z(x,3.896),.019,iron)
 }
 for(let x of [-3.5,0,3.5])L(x,2.512,3.477,2.31,.046,.078,0xffebbf);
 B(2.098,1.911,3.131,.732,.364,.019,porcelain);
 place(open,2.098,1.911,3.148,.73,.363);
 for(let x of [1.88,2.32])pole(X(x,3.133),2.072,Z(x,3.133),X(2.098,3.133),2.272,Z(2.098,3.133),.006,iron);
 // Shallow three-dimensional shelf rails stand proud of the painted merchandise.
 function rack(x,z,w,h,d,r,art,rows,first,spacing,shade){
   const c=Math.cos(r),s=Math.sin(r),front=d/2;
   function piece(u,y,v,W,H,D,col){B(x+u*c+v*s,y,z-u*s+v*c,W,H,D,col,r)}
   piece(0,.075+h/2,0,w,h,d-.102,shade);
   wall(x,z,w,d+.04,r);
   place(art,x+(front-.03)*s,.079+h/2,z+(front-.03)*c,w-.044,h-.014,r);
   for(const sign of [-1,1])piece(sign*(w-.03)*.5,.075+h/2,front-.038,.031,h,.092,shade);
   piece(0,.075+h+.019,0,w+.022,.038,d+.035,shade);
   for(let j=0;j<rows;j++){
     const y=.079+h-(first+j*spacing)*h;
     piece(0,y,front+.012,w,.017,.105,tin)
   }
   piece(0,.122,front-.001,w,.081,.096,iron)
 }
 // Triple-door refrigerator with separate bright seals, handles and lower grille.
 rack(-3.49,-2.65,3.04,2.186,.767,0,drinks,5,.289,.17,iron);
 for(let i=0;i<4;i++){
   const x=-5.01+i*3.04/3;
   B(x,1.071,-2.263,.032,1.898,.119,iron);
   if(i<3){
     L(x+.018,1.119,-2.247,.009,1.731,.077,0xd9faff);
     B(x+.128,1.214,-2.177,.027,.493,.04,tin);
     for(let y of [1.002,1.424])B(x+.128,y,-2.25,.024,.03,.154,iron)
   }
 }
 for(let j=0;j<3;j++)B(-3.49,.097+j*.022,-2.22,2.89,.007,.042,0x171b1e);
 rack(-.225,-2.752,3.37,2.108,.54,0,snacks,5,.267,.179,timber);
 rack(3.258,-2.764,3.324,1.952,.519,0,stationery,3,.404,.292,porcelain);
 rack(-4.926,.02,3.74,2.102,.544,half,stationery,3,.404,.292,porcelain);
 B(2.48,2.4,-2.605,2.164,.331,.089,pine);
 place(till,2.48,2.4,-2.554,2.156,.322);
 for(let x of [1.56,3.4])B(x,2.7,-2.605,.015,.294,.015,iron);
 B(5.19,1.741,-.104,.089,1.396,1.494,timber);
 place(menu,5.138,1.741,-.104,1.486,1.391,-half);
 // Small two-sided bakery display. Both long sides are reachable.
 B(-2.32,.679,.42,1.61,1.21,.632,timber);wall(-2.32,.42,1.69,.787);
 for(let j=0;j<4;j++){
   B(-2.32,.147+.311*j,.42,1.695,.039,.784,porcelain);
   for(const s of [-1,1])place(cake,-2.32,.302+.311*j,.42+s*.342,1.586,.281,s<0?Math.PI:0)
 }
 for(let s of [-1,1])B(-2.32+s*.814,.692,.42,.044,1.24,.752,timber);
 B(-2.32,1.363,.42,1.694,.049,.787,porcelain);
 B(-2.32,1.313,.42,1.642,.063,.75,orange);
 // Sliding freezer glass, centre mullion and two inset pulls.
 B(3.72,.535,2.05,1.921,.919,.858,porcelain);wall(3.72,2.05,1.95,.909);
 B(3.72,.171,2.05,1.938,.172,.879,0x356579);
 place(iceFront,3.72,.609,1.614,1.878,.711,Math.PI);
 place(iceFront,3.72,.609,2.486,1.878,.711);
 B(3.72,.999,2.05,1.949,.052,.9,0x76a1aa);
 place(iceTop,3.72,1.031,2.05,1.854,.817,0,-half);
 B(3.72,1.038,2.05,.035,.034,.857,porcelain);
 for(let s of [-1,1])B(3.72+s*.13,1.044,2.05,.042,.043,.242,iron);
 // Counter, till, customer-facing display, and a jar of coloured pens.
 B(2.48,.554,-1,2.04,.962,.756,timber);wall(2.48,-1,2.134,.855);
 B(2.48,1.044,-1,2.134,.064,.855,porcelain);
 B(2.48,.164,-1,2.052,.155,.765,iron);
 place(pay,2.48,.633,-.61,2.024,.733);
 B(2.713,1.106,-1,.477,.061,.36,iron);
 B(2.713,1.237,-1,.076,.241,.081,iron);
 B(2.713,1.404,-1,.5,.31,.061,iron);
 place(pos,2.713,1.404,-.963,.461,.27);
 B(2.162,1.111,-.979,.254,.072,.324,jade);
 B(2.162,1.155,-.979,.189,.018,.245,0x233134);
 function cylinder(x,y,z,r,h,color){
   addInstance('pole',stone,X(x,z),y,Z(x,z),r,h,r,color,a)
 }
 cylinder(3.241,1.161,-.968,.074,.17,0xddad64);
 for(let i=0;i<7;i++){
   const t=2*Math.PI*i/7;
   cylinder(3.241+.043*Math.cos(t),1.294,-.968+.043*Math.sin(t),.009,.12+.018*(i%3),[pine,0x365782,iron,0xc94736][i%4])
 }
 for(const x of [-3.32,0,3.32])for(const z of [-1.43,1.216]){
   B(x,2.794,z,1.768,.091,.345,tin);L(x,2.732,z,1.686,.041,.278,0xffedc4);
   glow(X(x,z),2.642,Z(x,z),1.021,0xffde9e)
 }
 const lamp=new T.PointLight(0xffd496,11.84,6.72,1.75);
 lamp.position.set(X(0,.182),2.555,Z(0,.182));scene.add(lamp);
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
 geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(faces);geometry.computeBoundingSphere();
 const display=new T.Mesh(geometry,new T.MeshBasicMaterial({map:texture(atlas),alphaTest:.46}));
 display.name='校园小卖部';if(mode&&!stage){display.userData.rimeSurface='sign';markSurfaces.signs.push(display)}scene.add(display);
 return campusCheckout
}

// Winter light and a walk across the courtyard. Keep the same site and collisions in both seasons.
let snowy=true;
const winterParts=new T.Group(),summerParts=new T.Group(),facadePanes=new T.Group();
scene.add(winterParts,summerParts,facadePanes);
const snowCap=new T.MeshLambertMaterial({color:0xf0f2fb});
const seasonalLeaf=G?leafMat:leafMat.clone(),insidePlant=G?leafMat:leafMat.clone();
function lobbyLeaves(x,y,z,w,h,ang,tilt,bright){
 const col=new T.Color(.157*bright,.23*bright,.241*bright);
 addInstance('leaf',insidePlant,x,y,z,w,h,1,col,ang,tilt,R(-.35,.35))
}
function seasonLeaves(x,y,z,w,h,ang,tilt,bright){
 const tone=new T.Color(.167*bright,.19*bright,.317*bright);
 addInstance('leaf',seasonalLeaf,x,y,z,w,h,1,tone,ang,tilt,R(-.35,.35))
}
const doorstep=23+9.5*37.8/24;
const stepsToSchool=new T.CatmullRomCurve3([
 V(73.42,0,-30.63),V(80.6,0,-22.38),V(88.258,0,-10),V(92.824,0,2.539),
 V(94.51,0,15.47),V(95.66,0,27.158),V(98.1,0,33.482),V(102.924,0,37.828),
 V(107.35,0,doorstep),V(114.52,0,doorstep)
]);
const entranceDistance=stepsToSchool.getLength();
function traceSnow(){
 const old=seed;seed=27815;
 ink.fillStyle='#797979';ink.fillRect(0,0,1536,3072);
 ink.setTransform(32,0,0,32,-64*32,36*32);
 function blur(x,z,w,h,alpha){
  ink.save();ink.translate(x,z);ink.scale(w,h);
  let q=ink.createRadialGradient(0,0,0,0,0,1);q.addColorStop(0,'rgba(5,8,16,'+alpha+')');q.addColorStop(1,'rgba(5,8,16,0)');
  ink.fillStyle=q;ink.fillRect(-1,-1,2,2);ink.restore()
 }
 function print(px,pz,ang,str){
  ink.save();ink.translate(px,pz);ink.rotate(-ang);ink.globalAlpha=str;
  ink.beginPath();ink.ellipse(.018,.003,.122,.221,0,0,TAU);ink.fillStyle='#f3f7ff47';ink.fill();
  for(let d of [-1,1]){
   ink.beginPath();ink.ellipse(0,d<0?-.099:.045,.058,d<0?.058:.092,0,0,TAU);
   ink.fillStyle='#142239ba';ink.fill();
   ink.strokeStyle='#334259cc';ink.lineWidth=.019;ink.stroke();
   for(let k=0;k<3;k++){ink.fillStyle='#bbd3da82';ink.fillRect(-.048,d*.073-.049+k*.034,.086,.01)}
  }
  ink.fillStyle='#46597a96';for(let k=0;k<9;k++)ink.fillRect(R(-.108,.108),R(-.21,.2),.023,.038);
  ink.restore()
 }
 for(let i=0;i<9;i++){
  let t=R(0,.16),phase=R(0,4),base=[0,-.73,.84,-2,2.22,3.14,-3.04,1.63,-1.41][i];
  for(let j=0;t<.97;j++){
   let p=stepsToSchool.getPointAt(t),d=stepsToSchool.getTangentAt(t),s=j%2?1:-1;
   let shift=(.302*Math.sin(phase+t*11)+base)*Math.min(1,(1-t)*6)+s*.101+R(-.037,.037);
   let x=p.x+shift*d.z,z=p.z-shift*d.x;
   if(i===0||rand()<.87){
    print(x,z,Math.atan2(d.x,d.z)+s*.09+R(-.1,.1),R(.51,.98));blur(x,z,.327,.402,.157)
   }
   t+=R(.513,.767)/entranceDistance
  }
 }
 for(let k=0;k<3;k++){
  for(let j=0;j<88;j++){
   let x=65+j*.514,z=-17+(x-65)*.69+Math.sin(j*.087+k)*.64+k*.99;
   print(x+(j%2?.142:-.142),z,1+R(-.2,.2),R(.35,.71))
  }
 }
 for(let [x,z,w,h] of [[100.68,-3.76,5.92,9.19],[101,15.1,5.68,12.959],[101,44.1,5.34,7.49],[107,-2.1,3.98,11.22],[109.8,22.1,4.28,32.99]])blur(x,z,w,h,.64);
 ink.resetTransform();seed=old
}
traceSnow();
const footfallMap=texture(tread,false);if(!G)ground.material.uniforms.tread={value:footfallMap};
const flecks=new T.BufferGeometry(),sParticles=[];
{
 const old=seed;seed=74;
 for(let j=0;j<4873;j++)sParticles.push(R(0,40),R(0,21),R(0,40));
 seed=old;
}
flecks.setAttribute('position',new T.Float32BufferAttribute(sParticles,3));
const flurry=G?G.createFlurry(flecks,4873):new T.Points(flecks,new T.ShaderMaterial({
 uniforms:{t:clockU},transparent:true,depthWrite:false,
 vertexShader:`uniform float t;varying float a;varying float fl;
 void main(){
 vec3 p=position;float r=fract(position.z*10.75);
 p.y-=t*(1.24+r*.89);p.x+=.49*sin(t*1.01+p.y*.73)+t*.38;p.z+=.37*cos(t*.95+p.y*.89)-t*.399;
 vec3 span=vec3(40.,21.,40.);
 p=mod(p-cameraPosition+span*.5,span)-span*.5;
 vec4 mv=viewMatrix*vec4(cameraPosition+p,1.);
 float d=length(p);
 vec3 wpos=cameraPosition+p;
 float inside=step(110.2,wpos.x)*step(4.,wpos.z)*step(wpos.z,42.)*step(wpos.x,125.)*step(wpos.y,4.25);
 a=smoothstep(.35,1.9,d)*(1.-smoothstep(13.,20.,d))*(.46+.54*r)*smoothstep(.08,1.,wpos.y)*(1.-inside);
 fl=r;gl_Position=projectionMatrix*mv;gl_PointSize=clamp((22.+r*21.)/max(.3,-mv.z),1.44,16.);
 }`,
 fragmentShader:`varying float a;varying float fl;void main(){
 vec2 p=gl_PointCoord-.5;p.x+=p.y*.394;p.x*=1.43+fl*.739;
 float k=1.-smoothstep(.1,.491,length(p));gl_FragColor=vec4(.966,.979,1.,k*a);
 }`}));
flurry.frustumCulled=false;flurry.renderOrder=4;scene.add(flurry);
// Keep the campus materials in the original warm weather. In the snow the
// blue skylight is diffuse, with a thin layer on roofs and stone ledges.
function setWeather(){
 const bright=day;
 snowUniform.value=Number(snowy);summerParts.visible=!snowy;winterParts.visible=snowy;
 if(!G)insidePlant.color.setScalar(day?1.52:1.14);
 seasonalLeaf.visible=!snowy;if(!G)seasonalLeaf.color.copy(leafMat.color);
 if(G){
  // The snowy look is baked into the node materials (survival is always snowy night).
  leafMat.alphaTest=snowy?.657:.45;
 }else{
  leafMat.opacity=snowy?.834:1;leafMat.alphaTest=snowy?.657:.45;
 }
 if(snowy){
  hemi.intensity=bright?2.296:1.503;hemi.color.set(bright?0xf2f6ff:0xdadff8);hemi.groundColor.set(bright?0xc7cbdb:0xb5b7cf);
  sun.intensity=bright?.982:.721;sun.color.set(bright?0xfbfaff:0xffc7b6);
  scene.fog.color.set(bright?0xd3dbea:0x95889e);scene.fog.density=drone?.00136:bright?.00311:.00372;
  shadows.material.opacity=bright?.118:.196;
  if(!G)leafMat.color.setScalar(bright?1.23:.73)
 }
 flurry.visible=snowy&&!drone;
 document.body.classList.toggle('frost',snowy);
 const button=$('weather'),name=snowy?'切换到无雪天气':'切换到雪天';
 button.title=name+'（N）';button.setAttribute('aria-pressed',String(snowy));button.setAttribute('aria-label',name);
 lastProbe='';renderer.shadowMap.needsUpdate=true
}
if(!G)stone.onBeforeCompile=sh=>{
 sh.uniforms.wintry=snowUniform;sh.uniforms.micro={value:randTex};
 sh.vertexShader='varying vec3 ws;varying float upFace;\n'+sh.vertexShader.replace('#include <project_vertex>',`vec4 wv=vec4(transformed,1.);
 vec3 outN=normal;
 #ifdef USE_INSTANCING
 wv=instanceMatrix*wv;outN=normalize(mat3(instanceMatrix)*outN);
 #endif
 ws=(modelMatrix*wv).xyz;upFace=(mat3(modelMatrix)*outN).y;
 #include <project_vertex>`);
 sh.fragmentShader='uniform float wintry;uniform sampler2D micro;varying vec3 ws;varying float upFace;\n'+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
 vec3 grit=texture2D(micro,(ws.xz+ws.y*vec2(.321,.962))*.136).rgb;
 diffuseColor.rgb*=.971+.058*grit.x;
 if(wintry>.5&&upFace>.75){
 float indoor=step(110.1,ws.x)*step(ws.x,125.1)*step(4.,ws.z)*step(ws.z,42.)*step(ws.y,4.1)
 +step(17.2,ws.x)*step(ws.x,45.2)*step(-161.,ws.z)*step(ws.z,-148.7)*step(ws.y,3.9);
 float coat=(1.-clamp(indoor,0.,1.))*smoothstep(.69,.985,upFace);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.735,.777,.887)*(.94+.08*grit.g),coat*.913);
 }`)
};
if(!G)leafMat.onBeforeCompile=sh=>{
 sh.uniforms.wintry=snowUniform;
 sh.fragmentShader='uniform float wintry;\n'+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
 if(wintry>.5){float p=dot(diffuseColor.rgb,vec3(.28,.54,.18));diffuseColor.rgb=vec3(.028,.035,.041)+vec3(.683,.711,.766)*smoothstep(.021,.18,p);}`)
};

// Entrance poplar and old spreading tree. The main forks are shaped by hand;
// smaller shoots grow in 3D, with winter snow on the upward side of each limb.
function entranceTree(x,z,h,style=0){
 const savedSeed=seed,old=style===1,small=style===2;
 let state=(38073+Math.round(x*317+z*31+h*937))>>>0;
 function r(lo=0,hi=1){state=(Math.imul(1664525,state)+1013904223)>>>0;return lo+(hi-lo)*state/4294967296}
 const point=(a,b,c)=>new T.Vector3(a,b,c);
 const base=point(x,.65,z),upward=point(0,1,0);
 const section=()=>({p:[],n:[],c:[],uv:[],i:[],r:[]}),bark=section(),frost=section();
 const fine=[],crown=[];
 const lightBark=old?0x746e6a:0x94908d;
 if(!entranceTree.bark){
  const treeState=state;state=78061;
  const c=canvas(256,512),g=c.getContext('2d');
  g.fillStyle='#e6e2e1';g.fillRect(0,0,256,512);
  for(let j=0;j<4300;j++){
   let a=r(0,256),b=r(-44,512),l=r(2,26)*(j<420?3.6:1),w=r(.3,1.5)*(j<420?1.8:1);
   g.strokeStyle=['#382e2a65','#3b38346b','#ffffff8b','#2f2c292a','#f7f7f7dc','#685e5c51'][j%6];
   g.lineWidth=w;g.beginPath();g.moveTo(a,b);
   for(let k=1;k<=4;k++){a+=r(-w,w);g.lineTo(a,b+l*k*.25)}
   g.stroke()
  }
  const m=texture(c);m.wrapS=m.wrapT=T.RepeatWrapping;
  entranceTree.bark=new T.MeshLambertMaterial({map:m,vertexColors:true});
  entranceTree.snow=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  entranceTree.twigs=new T.LineBasicMaterial({color:0x393339,transparent:true,opacity:.308,depthWrite:false});
  state=treeState
 }
 function emit(data,pt,norm,col,u,v,radius){
   data.p.push(pt.x,pt.y,pt.z);data.n.push(norm.x,norm.y,norm.z);
   data.c.push(col.r,col.g,col.b);data.uv.push(u,v);data.r.push(radius)
 }
 function connect(data,n){
   const a=data.p.length/3-n-1,b=a-n-1;
   for(let k=0;k<n;k++)data.i.push(b+k,b+k+1,a+k+1,b+k,a+k+1,a+k)
 }
 function tube(nodes,startRad,endRad,sides,main){
   let dist=0,axis,previous=-1.94;
   const baseTone=new T.Color(main?lightBark:(old?0x544c4a:0x625c5a));
   const barkScale=startRad*6.28/(startRad>.2?2:1);
   for(let j=0;j<nodes.length;j++){
     const a=nodes[j],v=j/(nodes.length-1);
     const dir=nodes[Math.min(j+1,nodes.length-1)].clone().sub(nodes[Math.max(0,j-1)]).normalize();
     if(!axis)axis=point(.2,0,1);
     axis.addScaledVector(dir,-axis.dot(dir)).normalize();
     const other=dir.clone().cross(axis);
     const rad=(endRad+(startRad-endRad)*Math.pow(1-v,.83))*r(.939,1.05);
     if(j)dist+=a.distanceTo(nodes[j-1]);
     const sunSide=Math.atan2(other.y,axis.y);
     const layer=Math.sqrt(Math.max(.0,1-dir.y*dir.y));
     const textureY=dist/(barkScale*1.37);
     const ringTone=baseTone.clone().multiplyScalar((1-.27*v)*r(.91,1.13));
     const add=(dest,angle,len,color,u,radius)=>{
       const normal=axis.clone().multiplyScalar(Math.cos(angle)).addScaledVector(other,Math.sin(angle));
       emit(dest,a.clone().addScaledVector(normal,len),normal,color,u,textureY,radius)
     };
     for(let k=0;k<=sides;k++){
       const angle=2*Math.PI*k/sides;
       add(bark,angle,rad*(1+.045*Math.sin(angle*5+v*3)),ringTone,k/sides*(startRad>.2?2:1),rad)
     }
     if(j)connect(bark,sides);
     if(main&&j===nodes.length-1){
       const top=bark.p.length/3;
       emit(bark,a,dir,ringTone,.5,textureY+.14,rad);
       for(let k=top-sides-1;k<top-1;k++)bark.i.push(top,k,k+1)
     }
     if(main||startRad>.026){
       const halfWidth=(.02+1.144*layer)*r(.53,1.13),whiteBark=new T.Color(0xe1e8f2).multiplyScalar(r(.46,.973));
       const target=layer<.18?-1.94:sunSide;
       const delta=target-previous;
       const centre=previous=j?previous+Math.max(-1.21,Math.min(1.21,Math.atan2(Math.sin(delta),Math.cos(delta)))):target;
       for(let k=0;k<=4;k++){
         const t=(k-2)*.5;
         const cap=rad*(1.012+.105*(1-t*t))+.021*layer*(1-t*t);
         add(frost,centre+t*halfWidth,cap,whiteBark,k*.25,cap)
       }
       if(j)connect(frost,4)
     }
   }
 }
 function tip(nodes){
   for(let j=1;j<nodes.length;j++){
     const a=nodes[j-1],b=nodes[j];fine.push(a.x,a.y,a.z,b.x,b.y,b.z)
   }
 }
 // Slightly uneven lengths and alternating buds keep the branch silhouette airy.
 function shoot(start,dir,len,order){
   const n=order===3?6:order===2?4:3,pts=[start];
   const tilt=old?.056:.078;
   let d=dir.clone();
   for(let j=1;j<=n;j++){
     const jitter=old?.31:.223;
     d.add(point(r(-jitter,jitter),r(-.16,.16)+tilt,r(-jitter,jitter))).normalize();
     const end=pts[j-1].clone().addScaledVector(d,len/n*r(.81,1.19));
     if(end.y>1.05*h)end.y-=.052*len;
     pts.push(end)
   }
   if(order===3||order===2&&len>.063*h)tube(pts,len*(order===3?.012:.009),len*.0023,order===3?5:4,false);
   else tip(pts);
   if(order===0)return;
   const a=r(0,6.28);
   for(let j=order===3?2:1;j<=n;j++){
     if(order===1&&r()<.17)continue;
     const q=a+j*2.40,direction=pts[j].clone().sub(pts[j-1]).normalize();
     const outward=point(Math.cos(q),r(-.54,.29),Math.sin(q));
     direction.addScaledVector(outward,r(.48,1.31)).normalize();
     const f=(j===n?r(.35,.62):r(.46,.79))*(order===1?.78:1);
     shoot(pts[j],direction,len*f,order-1)
   }
 }
 function limb(path,radius,shoots){
   const points=path.map(([u,v,w])=>point(h*(w*.76-u*.214),v*h,h*(u+w*.15)));
   const spline=new T.CatmullRomCurve3(points);
   const n=Math.max(6,(path.length-1)*4);
   const pts=spline.getPoints(n);
   for(let i=1;i<n;i++)if(i%4!==0)pts[i].add(point(r(-1,1),r(-.2,.2),r(-1,1)).multiplyScalar(h*.0029));
   tube(pts,h*radius,h*(shoots?.00086:radius*.62),shoots?8:13,true);
   if(!shoots)return;
   const phase=r(0,6.28);
   shoots=Math.floor(shoots*(small?1.19:old?1.55:1.783));for(let i=0;i<shoots;i++){
     const f=.084+.887*(i+r(.14,.86))/shoots,a=phase+2.39996*i;
     const root=spline.getPoint(f),vec=spline.getTangent(f);
     vec.multiplyScalar(r(.32,.75)).add(point(Math.cos(a),r(-.46,.59),Math.sin(a)));
     vec.y+=old?.10:.32;
     vec.normalize();
     const length=Math.min(r(.105,.191)*(1.032-.292*f),.05+.39*(1-root.y/h));
     shoot(root,vec,length*h,small?2:3);
     if(i%3===0||i===shoots-1)crown.push(root.clone().addScaledVector(vec,length*h*.74))
   }
 }
 if(old){
   const a=[-.026,.306,.008],b=[.043,.466,.026];
   limb([[0,-.018,0],[-.019,.135,.025],[-.037,.253,.008],a,b],.021,0);
   limb([a,[-.11,.401,.036],[-.14,.54,.023],[-.292,.714,.054],[-.325,.765,.089]],.011,10);
   limb([a,[-.08,.468,-.007],[-.028,.58,-.011],[-.055,.742,.009],[-.159,.856,-.025]],.009,9);
   limb([b,[.097,.526,.018],[.167,.673,.071],[.263,.698,.04],[.377,.749,.025]],.012,12);
   limb([b,[.072,.59,.011],[.016,.71,-.019],[.02,.852,-.051],[.085,.914,-.024]],.010,9);
   limb([b,[.136,.48,-.051],[.225,.58,-.138],[.294,.657,-.159]],.009,8);
   limb([b,[-.021,.602,.143],[-.047,.764,.205],[-.168,.746,.225]],.008,7);
   limb([b,[.148,.613,.01],[.215,.714,.013],[.235,.839,-.059]],.008,7)
 }else{
   const a=[-.014,.309,0],b=[-.026,.445,.003];
   limb([[0,-.017,0],[.004,.071,-.008],a,b],small?.015:.018,0);
   limb([b,[-.052,.609,.028],[-.087,.729,.042],[-.087,.864,.062],[-.127,.946,.05]],.011,10);
   limb([a,[-.078,.428,-.026],[-.143,.541,-.015],[-.191,.71,-.056],[-.236,.824,-.025]],.010,9);
   limb([a,[.047,.398,.056],[.122,.515,.073],[.194,.643,.095],[.25,.754,.072]],.010,10);
   limb([b,[.042,.581,-.041],[.092,.779,-.087],[.063,.92,-.115]],.011,10);
   limb([b,[.004,.69,.015],[.017,.808,.058],[.014,.971,.032]],.009,9);
   limb([a,[-.036,.482,-.074],[-.063,.598,-.169],[-.125,.761,-.209]],.009,8);
   limb([a,[-.073,.43,.063],[-.146,.526,.119],[-.176,.697,.132]],.008,8);
   limb([b,[.101,.586,-.023],[.183,.702,-.05],[.182,.846,-.105]],.008,8)
 }
 function shape(data,material,parent){
   const g=new T.BufferGeometry();
   for(let [name,list,n] of [['position',data.p,3],['normal',data.n,3],['color',data.c,3],['uv',data.uv,2]])g.setAttribute(name,new T.Float32BufferAttribute(list,n));
   g.setIndex(data.i);const part=new T.Mesh(g,material);
   part.position.copy(base);part.castShadow=parent===scene;part.receiveShadow=true;
   part.userData.staticScenery=true;part.userData.rimeTreeSurface=material===entranceTree.bark?'bark':'snow';
   part.userData.rimeRadius=data.r;treeMeshes.push(part);
   parent.add(part)
 }
 shape(bark,entranceTree.bark,scene);
 shape(frost,entranceTree.snow,winterParts);
 const twigs=new T.BufferGeometry();
 twigs.setAttribute('position',new T.Float32BufferAttribute(fine,3));
 const lines=new T.LineSegments(twigs,entranceTree.twigs);lines.position.copy(base);lines.userData.staticScenery=true;scene.add(lines);
 for(const center of crown){
   const p=center.clone().add(base),w=h*r(.176,.287),a=r(0,6.28);
   seasonLeaves(p.x,p.y,p.z,w,w*.98,a,.21,r(.81,1.16));
   seasonLeaves(p.x,p.y,p.z,w*1.176,w*.92,a+1.571,.625,r(.71,.96))
 }
 seed=savedSeed
}

// The curtain wall looks west. Its reflection uses a cropped, off-axis view of
// the same forecourt. The near plane is just in front of the glass.
const frontProbe=new T.PerspectiveCamera(),frontRT=G?null:new T.WebGLRenderTarget(1280,320,{depthBuffer:true});
const frontParams=G?{visible:{value:0},map:{value:null},eye:{value:V(0,0,0)}}:{visible:{value:0},map:{value:frontRT.texture},eye:{value:V(0,0,0)}};
let lastProbe='',probeFrame=0;
function reflectForecourt(){
 const p=cam.position;
 if(drone||p.x>104.88||p.x<28||p.z< -88||p.z>145||Math.sin(cam.rotation.y)>.48){
  frontParams.visible.value=0;return
 }
 if(lastProbe===snowy+'-'+day&&p.distanceToSquared(frontParams.eye.value)<.004){
  frontParams.visible.value=1;return
 }
 if(lastProbe&&frontParams.visible.value&&probeFrame++%(low?5:3))return;
 const dz=105.22-p.x,near=dz+.06;
 frontProbe.position.set(105.22+dz,p.y,p.z);frontProbe.rotation.set(0,PI*.5,0);
 frontProbe.near=near;frontProbe.far=820;
 frontProbe.projectionMatrix.makePerspective((p.z-57)*near/dz,(p.z+11)*near/dz,(13-p.y)*near/dz,(-1-p.y)*near/dz,near,820);
 frontProbe.projectionMatrixInverse.copy(frontProbe.projectionMatrix).invert();
 const rt0=renderer.getRenderTarget();
 sky.position.copy(frontProbe.position);
 const dims=ground.material.uniforms.size.value,xx=dims.x,yy=dims.y;
 dims.set(1280,320);frontParams.visible.value=0;
 facadePanes.visible=false;renderer.setRenderTarget(frontRT);renderer.render(scene,frontProbe);renderer.setRenderTarget(rt0);facadePanes.visible=true;
 dims.set(xx,yy);frontParams.eye.value.copy(p);frontParams.visible.value=1;
 lastProbe=snowy+'-'+day;
}
function makeFacade({cx,cz,B,wall,P,label}){
 const whiteStone=0xc3c2b8,pewter=0xa9aaa9,dark=0x283c47,brass=0xb9af97,rv=-4.4;
 const h=12.68,front=.77,edge=32.24;
 // Build the glass from two layers. The inner skin carries balcony soffits,
 // reveals and ceiling lights. The exterior layer sees the trees and the sky.
 function glass(u,v,w,y0,y1,cols,rows,rot=-PI/2,passage=false){
  const span=y1-y0,c=Math.cos(rot),s=Math.sin(rot),x=cx-v,z=cz+u,y=(y0+y1)*.5;
  const bit=(i,j,k,a,b,d,col)=>box(x+c*i+s*k,j,z-s*i+c*k,a,b,d,col,rot);
  const origSeed=seed;
  const W=cols*88,H=rows*64,img=canvas(W,H),g=img.getContext('2d');
  const step=w/cols,rise=span/rows;
  const back=g.createLinearGradient(0,0,0,H);
  for(let [r,q] of [[0,'#819fa8'],[.25,'#536e76'],[.57,'#467076'],[1,'#2b484d']])back.addColorStop(r,q);
  g.fillStyle=back;g.fillRect(0,0,W,H);
  for(let j=0;j<rows;j++){
   let k=rows-j-1,Y=64*j,band=k%4===3;
   let grad=g.createLinearGradient(0,Y,0,Y+64);
   grad.addColorStop(0,band?'#b1bfba91':'#14202a53');grad.addColorStop(.78,band?'#c6ccc886':'#2638470d');grad.addColorStop(1,'#19272f33');
   g.fillStyle=grad;g.fillRect(0,Y,W,64);
   for(let i=0;i<cols;i++){
    let X=88*i;
    g.fillStyle=rand()<.5?'rgba(22,44,57,'+R(.055,.2)+')':'rgba(218,239,240,'+R(.02,.127)+')';
    g.fillRect(X,Y,88,64);
    if(i%3===0&&!band){
     g.fillStyle='#d8e1d636';g.fillRect(X+11,Y,17,64);g.fillStyle='#011d283b';g.fillRect(X+28,Y,6,64)
    }
    if(k%4===2&&i%3===1){
     g.fillStyle='#e7efea45';g.fillRect(X+9,Y+9,63,3);
     g.fillStyle='#e9e9d52b';g.fillRect(X+22,Y+23,37,2)
    }
    if(!band&&i%5===2){
     for(let l=0;l<15;l++){g.fillStyle=l%2?'#0c23301c':'#eff9f51b';g.fillRect(X+27+l*4,Y,4,64)}
    }
    if(k%4===1&&i%3===1&&!passage){
     const U=-w*.5+step*(i+.5),Y0=y0+rise*(k+.5),aw=step*.71,ah=rise*.815;
     for(let a of [-1,1]){
      bit(U+a*aw*.5,Y0,.052,.036,ah,.054,0x82969b);
      bit(U,Y0+a*ah*.5,.052,aw+.042,.037,.054,0x98a3a2)
     }
     g.fillStyle='#11252d52';g.fillRect(X+12,Y+5,64,55)
    }
   }
  }
  seed=origSeed;
  const mat=G?G.makeGlass({map:texture(img),cols,rows,passage,reflect:rot===-PI/2}):new T.ShaderMaterial({uniforms:{tex:{value:texture(img)},patio:frontParams.map,eye:frontParams.eye,valid:frontParams.visible,
     reflectOn:{value:rot===-PI/2?1:0},bright:daytime,frost:snowUniform,trans:{value:passage?1:0},tiles:{value:new T.Vector2(cols,rows)}},
   transparent:passage,depthWrite:!passage,side:passage?T.DoubleSide:T.FrontSide,
   vertexShader:`varying vec2 st;varying vec3 pos;void main(){st=uv;vec4 q=modelMatrix*vec4(position,1.);pos=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}`,
   fragmentShader:`uniform sampler2D tex,patio;uniform vec3 eye;uniform float reflectOn,bright,valid,frost,trans;uniform vec2 tiles;
   varying vec2 st;varying vec3 pos;
   void main(){
    vec2 tile=floor(st*tiles);
    vec3 base=texture2D(tex,st).rgb;
    vec3 ray=normalize(pos-cameraPosition);
    float d=length(pos-cameraPosition);
    float shift=fract(sin(dot(tile,vec2(77.13,41.912)))*422.34)-.5;
    float shimmer=sin(st.y*37.+st.x*15.)*.0009+shift*.002;
    float t=max(0.,(105.22-eye.x)/max(.01,pos.x-eye.x));
    vec2 hit=eye.zy+(pos.zy-eye.zy)*t;
    vec2 proj=vec2((57.-hit.x)/68.,(hit.y+1.)/14.);
    vec3 ref=texture2D(patio,clamp(proj+shimmer,.001,.999)).rgb;
    float grazing=1.-abs(ray.x);
    vec3 col=base*mix(vec3(.63,.61,.75),vec3(.72,.841,.901),bright);
    col+=max(ray.y,0.)*vec3(.025,.057,.099);
    float k=valid*reflectOn*smoothstep(0.,.97,t)*float(gl_FrontFacing);
    col+=ref*mix(vec3(.142,.236,.28),vec3(.118,.158,.173),frost)*k*(.63+grazing*.99)*(.9+.26*shift);
    col+=vec3(.008,.012,.014)*frost*bright;
    col=mix(col,mix(vec3(.25,.21,.27),vec3(.64,.71,.81),bright),1.-exp(-d*d*mix(.000003,.000008,frost)));
    float opacity=mix(1.,gl_FrontFacing?.77:.25,trans);
    gl_FragColor=vec4(col,opacity);
    #include <colorspace_fragment>
   }`});
  const surface=new T.Mesh(new T.PlaneGeometry(w,span),mat);
  surface.renderOrder=passage?3:0;surface.rotation.y=rot;surface.position.set(x,y,z);facadePanes.add(surface);
  for(let i=0;i<=cols;i++){
   bit(-w*.5+i*step,y,.034,.057,span+.03,.085,dark);
   bit(-w*.5+i*step-.014,y,.082,.011,span,.012,0x657982)
  }
  for(let j=0;j<=rows;j++){
   bit(0,y0+j*rise,.014,w+.045,.051,.093,dark);
   bit(0,y0+j*rise+.024,.064,w,.012,.018,0x73898f)
  }
 }
 // Two unbroken limestone piers and tall glass end bays. All side windows
 // are set back in individual reveals, behind the outer wall plane.
 for(let side of [-1,1]){
  const center=side*25.57;
  wall(center,6.15,-25.94,12.81,12.30,53.21,whiteStone);
  B(center,12.312,-25.94,13.237,.13,53.27,0x808788);
  B(center,12.498,-52.493,13.336,.348,.207,whiteStone);
  for(let t of [-1,1]){
   B(center+t*6.53,12.461,-25.93,.22,.432,53.327,whiteStone);
   B(center+t*6.53,12.68,-25.93,.24,.047,53.344,pewter)
  }
  B(side*29.23,6.302,.536,6.028,12.605,.425,whiteStone);
  B(center,12.397,.456,13.346,.557,.624,whiteStone);
  B(center,12.68,.469,13.46,.065,.693,0xbfc1be);
  B(center,.113,.586,13.227,.224,.389,0xb3b1ad);
  B(side*19.095,6.035,-1.78,.374,12.07,5.088,dark);
  glass(side*22.569,.765,7.316,.219,12.134,5,12);
  glass(side*18.889,-1.81,5.2,.221,12.134,4,12,side>0?PI:0);
  for(let j=1;j<6;j++)B(side*29.23,2.16*j,.751,5.971,.016,.009,0xacaca7);
  for(let j=0;j<2;j++)B(side*(28.25+j*1.996),6.21,.751,.014,12.28,.011,0xafafa9);
  const angle=side>0?0:PI;
  for(let part of [[2.43,2.81],[31.88,5.76]]){
   const [v,w]=part;
   glass(side*32.203,-v,w,.55,11.695,Math.round(w/1.441),12,angle);
   for(let n of [-1,1])B(side*32.083,6.135,-v+n*(w*.5+.23),.341,12.281,.45,whiteStone);
   for(let Y of [.273,12.079])B(side*32.123,Y,-v,.279,Y<1?.543:.772,w+.033,whiteStone)
  }
  B(side*32.092,6.21,.328,.294,12.44,.696,whiteStone);
  P(side*32.304,.142,-4.263,side*32.304,11.532,-4.263,.062,0xc4c5c1);
  for(let Y of [1.34,4.81,8.84,11.49])B(side*32.319,Y,-4.265,.153,.074,.153,pewter);
  for(let [start,pitch,n] of [[4.637,2.176,11],[35.09,2.139,8]]){
   for(let i=0;i<n;i++){
    const v=-start-pitch*(i+.5),w=i===n-1?1.36:1.025;
    for(let j=0;j<3;j++){
     let y=2.12+3.745*j,H=i===n-1?1.22:2.04;
     B(side*32.081,y+H*.25+1.87*.5,v,.298,1.875-H*.5,pitch+.005,whiteStone);
     B(side*32.081,y-H*.25-1.87*.5,v,.298,1.875-H*.5,pitch+.005,whiteStone);
     for(let t of [-1,1])B(side*32.081,y,v+t*(pitch+w)*.25,.299,H,(pitch-w)*.5,whiteStone);
     windows(cx-v,y,cz+side*31.995,w,H,angle,-1,.659);
     B(side*32.119,y-H*.5-.025,v,.341,.071,w+.084,0xa6a6a2)
    }
   }
  }
  for(let v of [-9.13,-24.46,-41.49]){
   B(side*32.453,8.245,v,.451,.588,.959,0xbebebd);
   B(side*32.682,8.251,v,.014,.473,.837,0x788082);
   for(let i=0;i<8;i++)B(side*32.702,8.053+i*.058,v,.029,.024,.829,0xb0b1b1)
  }
  for(let i=0;i<17;i++)for(let j=0;j<3;j++){
   const v=-6.029-2.771*i;
   windows(106-v,2.1+3.74*j,cz+side*19.137,1.86,2.07,side>0?PI:0,-1);
   B(side*19.111,.998+3.74*j,v,.16,.095,1.937,pewter)
  }
  for(let i=-1;i<=1;i++)for(let j=0;j<3;j++)windows(158.572,2.164+j*3.72,cz+center+i*3.24,2.109,2.224,PI/2,-1);
  B(side*32.053,6.056,-52.25,.364,12.105,.54,whiteStone);
  B(side*32.063,.181,-26.447,.384,.362,52.728,0xb8b9b6);
 }

 // Continuous recessed foyer. Each door is cut out of the curtain wall.
 const d=37.8/24,open=9.5*d;
 B(0,6.222,-11.762,38.32,4.354,14.682,0x859195);
 B(0,8.373,-11.773,38.289,.168,14.868,0x969a97);
 glass(0,rv+.044,37.8,4.072,8.491,24,4);
 B(0,8.52,rv,37.94,.111,.187,0x33434a);
 for(let [a,b] of [[-12,-10.5],[-8.5,8.5],[10.5,12]]){
  const mid=(a+b)*d/2,wd=(b-a)*d;
  glass(mid,rv+.042,wd,.211,4.066,Math.round(b-a),4,-PI/2,true);
  wall(mid,.119,rv+.029,wd,.238,.154,0xb1b5b2);
  B(mid,3.682,rv-.126,wd,.794,.161,0x9faeac)
 }
 for(let i=-3;i<=3;i++)B(i*3.778,1.981,rv-.268,.174,3.951,.284,0x9dacaa);
 // Exposed I beams, bolted stiffeners and open slats. The sky is visible through the gaps.
 for(let v of [.65,-5.68]){
  B(0,12.238,v,38.297,.36,.067,0x666965);
  for(let y of [12.038,12.438])B(0,y,v,38.342,.035,.261,0x4e5557);
  for(let i=-12;i<=12;i++){
   B(i*1.532,12.23,v+.078,.052,.369,.129,0x747774);
   if(i%3===0)for(let j of [-1,1])B(i*1.532+.129,12.23+j*.11,v+.061,.061,.061,.039,0x424341)
  }
 }
 for(let i=-12;i<=12;i++){
  B(i*1.532,12.289,-2.51,.057,.11,6.412,0x52575a);
  for(let y of [12.212,12.367])B(i*1.532,y,-2.51,.132,.033,6.41,0x646762)
 }
 // Slim glazed canopies, steel tension rods, paired open doors and side lights.
 for(let s of [-1,1]){
  const U=s*open;
  const canopy=U+s*.625;
  B(U,3.527,rv,2*d,1.063,.272,0x40545b);
  B(U,3.811,rv+.151,2*d-.145,.439,.026,0x768988);
  B(U,3.065,rv,2*d+.067,.183,.317,dark);
  for(let k of [-1,1]){
   B(U+k*d,1.519,rv,.111,3.011,.28,dark);
   B(U+k*(d-.194),1.521,rv,.298,2.976,.127,0x3d5258);
   B(U+k*(d-.362),1.51,rv,.082,2.949,.168,0x99a4a5);
   // Open casements. Glass, kick plates and pull handles face the central aisle.
   const latch=U+k*1.193;
   wall(latch,1.476,rv-.619,.081,2.843,1.216,0x64777a);
   for(let t of [-1,1])windows(cx-rv+.62,1.565,cz+latch+t*.045,1.094,2.541,t<0?PI:0,-1,.857);
   for(let v of [rv-.065,rv-1.194])B(latch,1.503,v,.129,2.902,.084,0xaeb9b7);
   B(latch,.197,rv-.62,.139,.274,1.22,0x8b918d);
   for(let y of [.76,1.469])B(latch-k*.098,y,rv-1.058,.182,.042,.046,brass);
   P(latch-k*.196,.711,rv-1.058,latch-k*.196,1.523,rv-1.058,.029,0xcbbda2)
  }
  B(canopy,3.323,rv+1.456,6.323,.086,3.056,0x49616a);
  for(let i=-3;i<=3;i++)B(canopy+i*1.036,3.246,rv+1.455,.076,.128,3.081,dark);
  for(let v of [rv+.075,rv+1.526,rv+2.991])B(canopy,3.28,v,6.397,.18,.117,0x253a42);
  for(let i of [-1,0,1]){
   P(canopy+i*2.615,4.508,rv+.175,canopy+i*2.615,3.365,rv+2.862,.032,0x687679);
   B(canopy+i*2.615,4.511,rv+.154,.142,.133,.22,dark);
   bulb(cx-rv-1.644,3.16,cz+canopy+i*2.166,.084,.047,1.13,0xffefcf);
   glow(cx-rv-1.646,3.128,cz+canopy+i*2.166,1.698,0xffdaa1)
  }
  lightpool(cx-rv-1.86,cz+U,4.9);
  B(U,2.906,rv+.107,3.116,.419,.242,0x4c3b37);
  nameBoard(cx-rv-.234,2.911,cz+U,3.026,.372,-PI/2,'沈阳二中中加班','','#693936','#f1d8ab');
  const plaque=U-s*2.153;
  B(plaque,1.68,rv+.171,.657,1.057,.092,0xb6a888);
  displayPanel(cx-rv-.221,1.679,cz+plaque,.603,.956,-PI/2,(g,W,H)=>{
   g.fillStyle='#193a49';g.fillRect(0,0,W,H);g.fillStyle='#ecdeba';
   g.font='bold 55px Microsoft YaHei';g.textAlign='center';g.fillText('中加班',128,251);
   g.font='bold 18px Arial';g.fillText('SINO-CANADIAN',128,294);g.letterSpacing='3px';g.fillText('PROGRAM',128,327);
   g.strokeStyle='#ceb785';g.lineWidth=3;g.strokeRect(10,10,W-20,H-20);
   g.beginPath();g.arc(128,118,58,0,TAU);g.stroke();
   g.font='bold 51px KaiTi';g.fillText('二中',128,134);
  },256,405);
  for(let i=0;i<3;i++){
   const l=2.124-.347*i;
   B(U,.038+i*.035,rv+l*.5,6.452-i*.113,.076+i*.07,l,0xbababa);
   B(U,.057+i*.07,rv+l+.01,6.414-i*.11,.026,.03,0x828586)
  }
  B(U,.217,rv+.764,2.849,.019,1.095,0x424c51);
  for(let j=0;j<32;j++)B(U-1.363+.088*j,.23,rv+.766,.037,.006,1.053,0x505959)
 }
 // Stone name plate centered below the flag brackets.
 B(0,3.689,rv+.181,8.652,.713,.173,0x677579);
 nameBoard(110.12,3.689,23,8.583,.659,-PI/2,'沈阳市第二中学中加班','SINO-CANADIAN PROGRAM','#afb2ac','#283438');
 area(98.07,cz,25.38,65.89,'#a39f97');area(110,cz,12.7,39,'#a4a09c');
 for(let j=0;j<6;j++)area(96.73,cz-30+j*12,17.7,.298,'#777c7d');
 // Long stone planters set off the flag court, with snow gathered at their edges.
 function bed(x,z,w,l,spec,kind){
  box(x,.097,z,w+.13,.196,l+.119,0x777974);
  box(x,.395,z,w,.417,l,0xacaeac);barrier(x,z,w+.116,l+.126);
  box(x,.598,z,w+.158,.075,l+.196,0xcfccc7);
  box(x,.643,z,w-.31,.047,l-.291,0x49453e);
  const n=Math.round(l/1.174);
  for(let i=0;i<=n;i++)for(let s of [-1,1])box(x+s*w*.5,.385,z+l*(i/n-.5),.014,.38,.017,0x898988);
  for(let s of [-1,1])for(let i=-2;i<=2;i++)box(x+i*w*.2,.385,z+s*l*.5,.015,.385,.017,0x898989);
  const cap=new T.Mesh(new T.BoxGeometry(w+.087,.098,l+.088),snowCap);
  cap.position.set(x,.678,z);winterParts.add(cap);
  const old=seed;
  for(let i=0;i<l*2;i++){
   const sx=x+R(-w*.37,w*.37),sz=z+R(-l*.46,l*.46);
   for(let a of [0,1.53])seasonLeaves(sx,.842,sz,1.42,.771,a,.13,.817);
  }
  seed=old;
  for(let [offset,ht,style] of spec){
   entranceTree(x,z+offset,ht,style);
   const bank=new T.Mesh(new T.SphereGeometry(1,42,12,0,TAU,0,PI*.5),snowCap);
   bank.position.set(x,.697,z+offset);bank.scale.set(w*.475,.39,Math.min(2.83,l*.38));winterParts.add(bank)
  }
  shadow(x,z,5.65)
 }
 bed(100.68,-3.76,4.652,8.98,[[.071,21.45,0]]);
 bed(101.12,15.11,4.249,13.14,[[-2.41,15.24,1],[1.418,14.09,2]]);
 bed(101.13,44.24,3.831,7.92,[[.253,7.27,2]]);
 // Low terrace and side rail seen to the left of the closest corner.
 for(let i=0;i<3;i++)box(124.62,.067+i*.11,-12.77+i*.335,30,.134+i*.22,.35,0xa6a8a7);
 box(124.62,.174,-10.471,30,.35,3.214,0xa3a6a4);
 for(let j=0;j<=9;j++){
  const X=109.85+j*3.233;
  box(X,1.664,-11.963,.451,2.657,.43,whiteStone);
  if(j<9)for(let j=0;j<8;j++)box(X+1.612,.55+j*.241,-11.96,3.154,.052,.055,0x546268)
 }
 box(124.417,2.816,-11.964,29.634,1.264,.477,whiteStone);
 barrier(124.417,-11.964,29.634,.414);
}
// Stone paving continues into the two lobbies. The short dark mats and
// mullion shadows make the position of each threshold visible indoors.
function lobbyFinish(){
 const backup=seed;
 seed=812;
 const W=2048,H=800,c=canvas(W,H),g=c.getContext('2d');
 g.setTransform(1,0,0,-1,0,H);g.fillStyle='#8e9394';g.fillRect(0,0,W,H);
 for(let i=0;i<45;i++)for(let j=0;j<17;j++){
   const x=i*W/45,y=j*H/17,k=R(.952,1.008);
   g.fillStyle='rgb('+Math.round(182*k)+','+Math.round(182*k)+','+Math.round(178*k)+')';
   g.fillRect(x+.47,y+.55,W/45-.96,H/17-1.07);
   g.fillStyle='#ffffff3e';g.fillRect(x+1,y+1,W/45-2,1)
 }
 for(let i=0;i<9500;i++){
   g.fillStyle=i%2?'#32434815':'#ffffff29';g.fillRect(R(0,W),R(0,H),R(.51,2.26),1.37)
 }
 function soft(x,y,w,h,color){
   g.save();g.translate(x,y);g.scale(w,h);
   let q=g.createRadialGradient(0,0,0,0,0,1);q.addColorStop(0,color);q.addColorStop(1,'rgba(30,37,41,0)');
   g.fillStyle=q;g.fillRect(-1,-1,2,2);g.restore()
 }
 const px=u=>(u/37.32+.5)*W,py=d=>(d-4.49)*H/14.42;
 for(let x of [50,64,W-64,W-50]){g.fillStyle='#536061';g.fillRect(x,0,6,H)}
 for(let y of [52,65,H-68,H-55]){g.fillStyle='#566365';g.fillRect(0,y,W,6)}
 for(let y of [0,H])soft(W*.5,y,W*1.3,95,'#25374660');
 for(let x of [0,W])soft(x,H*.5,90,H*1.6,'#25374670');
 for(let j=-11;j<=11;j++){
   let x=px(j*1.575);
   soft(x,59,67,371,'#e8f4ff7a');soft(x+21,251,69,349,'#e9f2ff29')
 }
 for(let u of [-15.701,-9.179,8.32,17.423])for(let d of [12.32,15.9]){
  if(u>0&&d<15)continue;
  soft(px(u),py(d),85,76,'#152026c7')
 }
 for(let s of [-1,1]){
   let x=px(s*14.9625);
   g.fillStyle='#304550';g.fillRect(x-103,0,206,104);
   for(let i=-96;i<=96;i+=3){g.fillStyle='#a8c0cb42';g.fillRect(x+i,1,1,99)}
   g.strokeStyle='#93a7adc7';g.lineWidth=1;g.strokeRect(x-98,4,196,95);
   g.save();g.translate(0,104);g.scale(1,-1);g.fillStyle='#dcd9c9';g.font='bold 22px Microsoft YaHei';g.textAlign='center';g.fillText('中  加  班',x,52);
   g.font='11px Arial';g.fillText('SINO-CANADIAN PROGRAM',x,74);g.restore()
 }
 const slab=new T.Mesh(new T.PlaneGeometry(37.32,14.42),new T.MeshLambertMaterial({map:texture(c)}));
 slab.rotation.order='YXZ';slab.rotation.y=-PI/2;slab.rotation.x=-PI/2;
 slab.position.set(117.7,.06,23);slab.receiveShadow=true;scene.add(slab);
 for(let s of [-1,1]){
  const U=s*12.98;
  box(124.808,.155,23+U,.101,.21,11.344,0x53626b);
  box(117.66,.155,23+18.528*s,14.37,.21,.115,0x53626b);
  for(let j=0;j<11;j++){
   const x=111.107+j*1.289;
   box(x,3.935,23+U,.019,.027,11.216,0xbdc1c0)
  }
  for(let j=0;j<=9;j++)box(117.65,3.931,23+U-5.452+j*1.212,14.4,.026,.019,0xbdc1c0);
  for(let j=0;j<6;j++)for(let side of [-1,1]){
   const u=U+side*(4.64+j*.156);
   box(124.798,1.952,23+u,.138,3.774,.109,0xb78e66)
  }
  const q=23+s*14.963;
  box(110.775,3.059,q,.174,.341,1.011,0x0d674c);
  nameBoard(110.874,3.059,q,.924,.264,PI/2,'安全出口','EXIT','#146549','#e7ffe0');
  for(let j=0;j<2;j++){
   const x=117.345+2.33*j;
   box(x,1.95,23+18.538*s,1.533,2.067,.107,0x826949);
   displayPanel(x,1.95,23+18.467*s,1.431,1.973,s>0?PI:0,(g,w,h)=>{
    let grad=g.createLinearGradient(0,0,0,h);
    grad.addColorStop(0,j?'#e9c691':'#86aab4');grad.addColorStop(.58,'#ece4ce');grad.addColorStop(1,'#749da1');
    g.fillStyle=grad;g.fillRect(0,0,w,h);
    g.fillStyle='#ffefd1';g.beginPath();g.arc(228,225,57,0,TAU);g.fill();
    for(let k=0;k<3;k++){
     g.beginPath();g.moveTo(0,h);
     for(let u=0;u<w+8;u+=6)g.lineTo(u,316+61*k+Math.sin(.023*u+k)*32+Math.sin(.037*u+k*3)*19+R(-4,4));
     g.lineTo(w,h);g.closePath();g.fillStyle=['#92a1a4','#537883','#24434b'][k];g.fill()
    }
    g.fillStyle='#223a4a';g.textAlign='center';g.font='bold 41px Microsoft YaHei';
    g.fillText(j?'行  远':'求  知',w/2,93);g.font='19px Georgia';g.fillText(j?'GO FURTHER':'STAY CURIOUS',w/2,133)
   },390,538)
  }
 }
 seed=backup
}


// North residential court. X points east, positive Z faces the entrance road.
const campusGlass=[],campusBulbs=[];
function displayPanel(x,y,z,w,h,a,draw,wpx=768,hpx=256){
 let c=canvas(wpx,hpx),g=c.getContext('2d');draw(g,wpx,hpx);
 const m=imagePlane(texture(c),x,y,z,w,h,a);m.material.depthWrite=true;m.material.alphaTest=.06;return m
}
function nameBoard(x,y,z,w,h,a,title,eng,base='#263b51',tone='#fff1cd'){
 return displayPanel(x,y,z,w,h,a,(g,W,H)=>{
  g.fillStyle=base;g.fillRect(0,0,W,H);g.fillStyle=tone;g.textAlign='center';g.textBaseline='middle';
  g.font='bold '+(eng?91:117)+'px "Microsoft YaHei",sans-serif';g.fillText(title,W/2,eng?61:90,W-32);
  if(eng){g.font='500 34px Arial';g.fillText(eng,W/2,139,W-32)}
 },Math.round(w/h*182),182)
}
function foyerDoors(x,z,span,open){
 const blue=0x394954,side=span/2;
 for(let s of [-1,1]){
  const u=x+s*(side-.53);
  box(u,1.41,z,1.06,2.82,.18,blue);windows(u,1.48,z+.097,.94,2.49,0,-1);
  const e=x+s*(side-1.06)/2;
  if(!open){box(e,1.28,z,side-1.06,2.56,.14,steel);windows(e,1.31,z+.079,side-1.18,2.41,0,-1);box(x+s*.13,1.14,z+.169,.05,.92,.085,ivory)}
  else{
   const m=x+s*(side-1.08),d=side-1.08;
   box(m,1.341,z-d/2,.086,2.68,d,blue);
   windows(m-s*.047,1.375,z-d/2,d-.095,2.49,-s*PI/2,-1);
   barrier(m,z-d/2,.091,d)
  }
  barrier(u,z,1.07,.25)
 }
 box(x,2.775,z,span,.358,.31,blue);bulb(x,2.757,z+.16,span-.21,.16,.027,0xd5e8e6)
}
function dorms(){
 let base=0xe2e2dc,band=0xbfc5c6,lead=0x545d65;
 const F=3.46,H=3.75+F*5;
 // Narrow arms out of the three southern projections, leaving two open courts.
 function arm(x1,z1,x2,z2,d){
  let w=Math.hypot(x2-x1,z2-z1),a=-Math.atan2(z2-z1,x2-x1);
  oblique((x1+x2)/2,(z1+z2)/2,w,0,a,(b,win,pt)=>{
   for(let i=0;i<=Math.round(w);i++){
    let p=pt(i/Math.round(w)*w-w/2,0);
    barrier(...p,d/Math.abs(Math.sin(a)),1.15)
   }
   b(0,H/2,0,w,H,d,base);b(0,H+.12,0,w+.36,.247,d+.26,0x898b8a);
   b(0,.46,0,w+.1,.93,d+.18,0x9a9995);
   for(let s of [-1,1]){
    let z=(d/2+.057)*s,rot=s===1?0:PI;
    b(0,H+.39,z,w,.48,.21,0xcdcecd);
    for(let i=-4;i<=4;i++){
     let p=i*w/9;
     if(i%3===0)b(p-1.94,10.72,z,.133,21.35,.18,band);
     for(let j=0;j<6;j++){
      const y=2.032+F*j;
      win(p,y,z,2.255,1.8,rot,rand()>.4?-1:1);
      b(p,y-.973,z+s*.104,2.47,.113,.31,0x929fa6);
      if(i%3===-1||i%3===2){
       b(p+1.56,y-.65,z+s*.146,.74,.46,.41,0xcececa);
       b(p+1.56,y-.647,z+s*.369,.53,.26,.05,0x899096)
      }
     }
    }
   }
   b(w*.5,H/2,0,.19,H,d+.12,ivory);
   for(let j=0;j<6;j++)for(let k of [-1,1])win(w*.5+.107,2.02+j*F,2.24*k,1.48,1.78,PI/2,-1)
  })
 }
 for(let k=0;k<3;k++){
  beginStage(['dorm','dorm-2','dorm-3'][k]);
  const x=31.2+50*k,z=-149.;
  // Ground floor is open under the boys' residence. Rooms above share the same footprint.
  box(x,(H+3.75)*.5,-161.27,27.4,H-3.75,24.54,base);
  box(x,H+.165,-161.27,27.7,.33,24.84,0x8e9290);
  for(let s of [-1,1]){
   box(x+s*13.64,H+.416,-161.27,.21,.49,24.54,ivory);box(x,H+.416,-161.27+s*12.2,27.39,.49,.19,ivory);
   box(x+s*9.1,H+.584,-163.83,1.661,.749,2.44,band);
   for(let i=0;i<5;i++)for(let j=0;j<6;j++){
    const y=2.+i*F+3.7;
    windows(x+s*13.744,y,-151.43-j*3.88,2.224,1.84,s*PI/2,rand()<.34?1:-1);
   }
   arm(x+s*8.1,-172.31,x+s*(k===0&&s===-1?16.62:14.11),-211.4,10.64);
  }
  if(k>0){
   box(x,1.88,-161.27,27.4,3.76,24.54,0xcacac7);barrier(x,-161.27,27.4,24.54);
   foyerDoors(x,-148.85,4.48,false)
  }else{
   const solid=(X,Z,w,d,c=base)=>{box(X,1.87,Z,w,3.74,d,c);barrier(X,Z,w,d)};
   solid(31.2,-166.675,27.4,13.73);
   solid(17.65,-154.5,.3,11);solid(23.22,-157.76,11.13,4.5);
   solid(28.74,-154.41,.28,10.86);solid(39.85,-154.41,10.1,10.86,0xcbd0d0);
   solid(29.24,-149.12,.98,.242);solid(34.26,-149.12,1.08,.242);
   foyerDoors(31.73,-148.945,4.81,true);
   campusShop(23.2,-152.2,0);
   box(31.82,.031,-154.34,5.98,.061,10.84,0xcac8bc);
   box(31.82,3.684,-154.34,5.98,.125,10.84,0xe6e3d9);
   for(let Z of [-151,-155,-158.1]){bulb(31.7,3.57,Z,1.59,.053,.45,0xfff1d7);glow(31.7,3.48,Z,2.82)}
   for(let i=0;i<6;i++)for(let j=0;j<4;j++){
    let Z=-152.88-i*.89,Y=.37+j*.566;
    box(29.174,Y,Z,.59,.543,.847,i%2?0x678491:0x718a95);
    box(29.478,Y-.02,Z+.224,.045,.166,.049,steel);
    box(29.483,Y+.133,Z,.054,.073,.201,cream)
   }
   barrier(29.183,-155.11,.645,5.38);
   for(let j=0;j<2;j++){
    let X=30.79+j*2.04;
    box(X,1.19,-159.654,1.71,2.4,.19,0x94775b);box(X+.55,1.07,-159.52,.22,.072,.112,0xd8cfb8);
    sign(X,1.74,-159.55,.598,.224,'10'+(1+j),{bg:'#355669',ink:'#fff5db',font:'Arial'})
   }
   nameBoard(31.78,2.95,-159.773,3.2,.521,0,'安静休息  轻声慢步','');
   box(34.714,1.84,-154.51,.117,1.577,2.8,0x6d5942);
   sign(34.649,2.29,-154.51,2.68,.463,'宿舍公告栏',{bg:'#223c46',a:-PI/2});
   for(let k=-1;k<=1;k++){box(34.63,1.55,-154.52+k*.81,.03,.798,.666,k?0xdedcca:0xeab88e);for(let l=0;l<5;l++)box(34.599,1.34+.098*l,-154.51+k*.81,.021,.015,.461,0x696a6d)}
  }
  for(let s of [-1,1]){
   for(let j=0;j<3;j++){
    let X=x+s*(4.33+j*3.84);
    for(let i=0;i<6;i++){
     if(i===0&&k===0&&s===-1)continue;
     if(i===0&&j===0)continue;
     let Y=i?2.02+3.73+F*(i-1):1.97;
     windows(X,Y,z+.058,2.128,1.872,0,rand()<.39?1:-1);
     box(X,Y-1.006,z+.121,2.28,.104,.31,0xadb4b8);
     if(j===1){box(X+s*1.544,Y-.747,z+.26,.756,.471,.412,0xcac9c1);box(X+s*1.544,Y-.737,z+.486,.58,.292,.051,0x717579)}
    }
   }
   box(x+s*2.28,(H+3.77)/2,z+.157,.421,H-3.71,.482,base);
   box(x+s*12.66,(H+3.77)/2,z+.115,.112,H-3.69,.245,0xb2b7b7);
   for(let Z of [-151,-155,-159])windows(x+s*13.746,1.94,Z,2.05,1.71,s*PI/2,-1)
  }
  box(x,(H+3.76)*.5,z+.093,4.06,H-3.74,.21,lead);
  for(let j=0;j<5;j++){
   const y=5.64+F*j;windows(x,y,z+.226,3.851,2.594,0,rand()<.52?1:-1);
   box(x,y-1.422,z+.421,4.32,.231,.864,band)
  }
  box(x,3.83,-148.91,27.91,.263,.71,band);
  const X=x+(k===0?.53:0);
  box(X,3.375,-147.73,6.13,.597,2.765,lead);box(X,3.708,-147.76,6.33,.187,2.945,ivory);
  nameBoard(X,3.33,-146.269,4.26,.599,0,['男生宿舍','学生公寓','学生公寓'][k],'','#314257');
  for(let s of [-1,1]){box(X+s*2.82,1.65,-146.68,.24,3.3,.24,lead);barrier(X+s*2.82,-146.68,.246,.246);glow(X+s*1.51,3.05,-147.27,2.16)}
  endStage();
  area(x,-143.12,29.61,12.05,'#8d8984');
  for(let j=0;j<2;j++)area(X+2.57*(2*j-1),-142.82,.284,11.9,'#a39d94');
  for(let s of [-1,1]){
   if(k===0&&s===-1)continue;
   planter(x+s*9.52,-146.689,5.528,1.39,true);
   bench(x+s*9.52,-145.11)
  }
  if(k<2){
   beginStage(k===0?'gallery-a':'gallery-b');
   let mid=x+25;
   // Galleries span the rear ends of the two dorm courtyards.
   box(mid,(H+3.74)/2,-205.61,23.67,H-3.74,11.62,base);box(mid,H+.215,-205.61,24.49,.431,11.97,0x898d8f);
   box(mid,3.47,-204.13,23.88,.54,15.21,0x696f74);
   for(let i=-2;i<=2;i++)for(let j=0;j<5;j++)for(let n of [-1,1])windows(mid+i*4.126,5.83+F*j,-205.61+n*5.85,2.624,1.8,n>0?0:PI,rand()<.45?1:-1);
   for(let u of [-8,-4,4,8])for(let v of [-209,-199]){box(mid+u,1.67,v,.42,3.33,.44,ivory);barrier(mid+u,v,.44,.446)}
   // Ground-level foundation beams give the gallery real removable support
   // cells instead of relying only on the decorative non-solid columns.
   for(let zz of [-210.95,-200.27]){box(mid,.39,zz,23.88,.78,.44,0x898d8f);barrier(mid,zz,23.88,.44,.78)}
   endStage();
   area(mid,-181,13.78,80.41,'#878684');
   for(let s of [-1,1])for(let j=0;j<4;j++){
    let Z=-152.83-j*9.251;tree(mid+s*7.13,Z,R(5.18,7.95));area(mid+s*7.13,Z,1.46,1.46,'#434f2e');
    if(j===1||j===3)lamp(mid+s*5.6,Z+3.6,4.86,-s*PI/2)
   }
  }
 }
}

function canada(){
 beginStage('classrooms');
 // The glazed front looks west. Measured in its own frame, u goes to the right,
 // v positive towards the road, y vertical. The doors stand behind the end wings.
 const cx=106,cz=23,ice=0xe8e8e3,post=0x344957,sky=0x657f90,iv=0xd2d2cc,wood=0xbd9065;
 const B=(u,y,v,w,h,d,c)=>box(cx-v,y,cz+u,d,h,w,c);
 const wall=(u,y,v,w,h,d,c)=>{B(u,y,v,w,h,d,c);barrier(cx-v,cz+u,d,w)};
 const P=(u,y,v,u2,y2,v2,r,c)=>pole(cx-v,y,cz+u,cx-v2,y2,cz+u2,r,c);
 const label=(u,y,v,w,h,title,en,color)=>nameBoard(cx-v,y,cz+u,w,h,-PI/2,title,en,color);
 const rv=-4.4;
 makeFacade({cx,cz,B,wall,P,label});
 // A flag on angled steel brackets, with a cloth profile shaped by a light breeze.
 function flag(k){
  let u=k*1.956,h=5.6,v=rv+1.934;
  P(u,3.931,rv,u-.22,h+.1,v,.036,0xaab6b8);
  const c=canvas(240,160),g=c.getContext('2d');
  g.fillStyle=k===0?'#df302a':'#f7f2e7';g.fillRect(0,0,240,160);
  if(k===1){
   g.fillStyle='#d52b29';g.fillRect(0,0,58,160);g.fillRect(182,0,58,160);
   g.beginPath();for(let [x,y] of [[120,19],[130,46],[142,40],[137,72],[153,56],[155,67],[171,63],[165,80],[173,86],[143,106],[146,116],[122,112],[122,136],[118,136],[118,112],[93,116],[97,106],[67,86],[75,80],[69,63],[85,67],[87,56],[103,72],[98,40],[110,46]])g.lineTo(x,y);g.fill()
  }else if(k===0){
   g.fillStyle='#ffe458';for(let [x,y,r] of [[40,40,24],[80,16,8],[96,32,8],[96,56,8],[80,72,8]]){
    g.beginPath();for(let i=0;i<10;i++){let a=i*PI/5-PI/2,d=r*(i%2?.382:1);g.lineTo(x+Math.cos(a)*d,y+Math.sin(a)*d)}g.fill()
   }
  }else{g.fillStyle='#214d8b';g.beginPath();g.arc(119,80,56,0,TAU);g.fill();g.fillStyle='white';g.font='bold 44px KaiTi';g.fillText('二中',75,94)}
  let geo=new T.PlaneGeometry(1.61,1.05,32,12),mat=new T.MeshLambertMaterial({map:texture(c),side:T.DoubleSide});
  if(!G)mat.onBeforeCompile=sh=>{
   sh.uniforms.windTime=clockU;
   sh.vertexShader='uniform float windTime;\n'+sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    transformed.x+=.108*uv.x*sin(windTime*2.39+position.z*7.14+uv.y*1.9);
    transformed.y+=.069*uv.x*sin(windTime*1.83+position.z*5.1);
    transformed.z+=.217*uv.x*sin(windTime*1.17+.52*position.z+uv.y*.3);`);
  };
  const p=geo.attributes.position;
  for(let i=0;i<p.count;i++){let t=p.getX(i)+.805,y=p.getY(i);
   let amp=.926+Math.sin(t*7+k+y*3)*.082;
   p.setXYZ(i,cx-v+(.525-y)*1.046+Math.sin(t*7+k+y*3)*.15*t-.243*t,
      h+.084-(.525-y)*.811-.681*t*amp,cz+u-.223+.489*t+.062*(.525-y))}
  geo.computeVertexNormals();
  const mesh=new T.Mesh(geo,mat);mesh.castShadow=true;scene.add(mesh)
 }
 for(let i=-1;i<=1;i++)flag(i);
 // Open lobby with wall notices and an adjoining classroom.
 wall(0,2.04,-19.05,38.1,4.1,.27,0xe8e2d5);
 B(0,.028,-11.817,38.8,.056,14.6,0xc4b8a1);B(0,4.03,-11.827,38.8,.16,14.66,0xf2f0e4);
 wall(-18.71,2.,-11.68,.25,4.,14.51,0xedeae1);
 
 // Both entrance bays open into the same corridor behind the glass.
 wall(18.71,2.,-11.68,.25,4.,14.51,0xedeae1);
 wall(6.46,2.,-14.39,.222,4.,9.13,0xe2dacc);
 wall(6.46,2.,-6.979,.222,4.,1.067,0xe2dacc);
 B(6.46,3.35,-8.602,.241,1.29,2.61,0xe6e3d8);
 for(let v of [-9.77,-7.41])B(6.46,1.394,v,.286,2.79,.14,0x805637);
 B(6.46,2.738,-8.59,.26,.176,2.46,0x805637);
 nameBoard(cx+8.57,3.055,cz+6.59,1.532,.364,0,'双语教室','','#29404b');
 B(12.53,1.979,-18.818,9.383,2.913,.155,0x294558);
 label(12.53,2.348,-18.724,7.72,1.496,'欢迎来到中加班','WELCOME TO THE SINO-CANADIAN PROGRAM','#294558');
 label(12.53,.975,-18.723,3.809,.54,'←   双语教室','','#294558');
 for(let u of [8.32,17.423]){
  wall(u,.539,-15.9,1.025,1.026,.996,0x987154);
  for(let k=0;k<6;k++)lobbyLeaves(cx+15.9,1.57,cz+u,1.44,1.79,.56*k,.54,1.11)
 }
 lobbyFinish();
 // The central doorway in the rear classroom wall keeps the cross-corridor open.
 for(let s of [-1,1]){
  let u=-.79+s*4.146;
  wall(u,1.985,-6.493,5.65,3.96,.177,0xe3e4da);
  B(-.79+s*1.333,1.348,-6.493,.115,2.715,.249,0x826249);
  for(let j of [-1,1]){
   B(u+s*j*1.209,1.93,-6.4,1.815,1.308,.026,0x476273);
   B(u+s*j*1.209,1.93,-6.38,1.711,1.18,.027,0x9baeb2)
  }
 }
 B(-.79,3.353,-6.493,2.723,1.232,.177,0xe3e4da);
 B(-.79,2.719,-6.493,2.735,.128,.243,0x80624c);
 label(-.79,3.113,-6.382,1.8,.45,'双语教室','CLASSROOM','#254154');

 wall(-7.74,2.,-14.39,.19,4.,9.13,0xe8e5de);wall(-7.74,2.,-6.979,.19,4.,1.067,0xe8e5de);
 B(-7.74,3.35,-8.602,.216,1.29,2.61,0xe6e3d8);
 for(let v of [-9.77,-7.41])B(-7.74,1.394,v,.286,2.79,.14,0x805637);
 B(-7.74,2.738,-8.59,.26,.176,2.46,0x805637);
 nameBoard(cx+8.57,3.055,cz-7.89,1.532,.364,PI,'双语教室','','#29404b');
 B(-13.06,1.962,-18.818,9.05,2.88,.155,0x274052);
 label(-13.06,2.25,-18.724,7.769,1.59,'欢迎来到中加班','WELCOME TO THE SINO-CANADIAN PROGRAM','#274052');
 label(-13.06,.976,-18.723,3.75,.536,'双语教室   →','','#274052');
 for(let s of [-1,1])for(let i=0;i<2;i++){
  let u=-12.44+s*3.261,v=-12.32-i*3.54;B(u,.552,v,1.192,1.011,1.03,0x8e6242);
  lowBarrier(cx-v,cz+u,1.03,1.192,OBSTACLE.pot,'planter');for(let k=0;k<6;k++)foliage(cx-v,1.63,cz+u,1.44,1.79,.56*k,.54,1.11)
 }
 for(let u of [-15,-10,-5,0,4,9,14,17])for(let v of [-7,-11,-16]){
  bulb(cx-v,3.872,cz+u,.674,.061,1.68,0xfff9e6);glow(cx-v,3.8,cz+u,2.45)
 }
 B(-.81,2.015,-18.83,8.295,2.176,.155,0x8c7860);
 displayPanel(cx+18.742,2.015,cz-.81,8.037,1.99,-PI/2,(g,w,h)=>{
  g.fillStyle='#254740';g.fillRect(0,0,w,h);g.textAlign='left';g.fillStyle='#f2efdb';g.font='italic 53px Georgia';g.fillText('A letter to my future self',58,80);
  g.strokeStyle='#daca8d';g.lineWidth=2;g.beginPath();g.moveTo(55,100);g.lineTo(622,100);g.stroke();
  g.font='italic 39px Georgia';g.fillText('What will you remember about this place?',56,162);
  g.font='32px KaiTi';g.fillStyle='#efd48c';g.fillText('给未来的自己写一封信',56,225);
  g.strokeStyle='#dddacc';g.lineWidth=2;g.beginPath();g.moveTo(995,55);g.lineTo(1178,87);g.lineTo(1124,177);g.lineTo(975,139);g.closePath();g.moveTo(995,55);g.lineTo(1052,134);g.lineTo(1178,87);g.stroke();
 },1248,310);
 wall(-.9,.516,-17.124,3.297,.95,1.,wood);B(-.9,1.011,-17.124,3.386,.098,1.12,0xdabc8a);
 for(let r=0;r<4;r++)for(let i=-2;i<=2;i++){
  let u=-.79+i*2.184,v=-15.073+1.981*r;
  B(u,.798,v,1.207,.079,.621,0xd4b790);B(u,.636,v,1.156,.214,.584,0xbc956a);
  B(u,.473,v+.647,.557,.094,.52,0xb1815b);B(u,.793,v+.869,.566,.393,.061,wood);
  for(let t of [-1,1]){
   B(u+t*.48,.305,v,.059,.586,.529,steel);B(u+t*.221,.297,v+.817,.05,.564,.055,steel);B(u+t*.221,.241,v+.433,.043,.471,.052,steel)
  }
  B(u-.174,.863,v,.473,.047,.313,(i+r)%2?0xe4e2ce:0x798fa3);barrier(cx-v-.4,cz+u,1.202,1.204)
 }

 // Timber flooring with baked contact shadows beneath each seat.
 const boards=canvas(1024,1024),cc=boards.getContext('2d');
 cc.fillStyle='#aa9376';cc.fillRect(0,0,1024,1024);
 for(let j=0;j<56;j++)for(let k=-1;k<7;k++){
   let l=R(.82,1.011),x=k*166+58*(j%3),y=j*18.6;
   cc.fillStyle='rgb('+Math.round(204*l)+','+Math.round(175*l)+','+Math.round(141*l)+')';
   cc.fillRect(x,y,165.3,17.88);
   for(let k=0;k<5;k++){cc.fillStyle='#523e2610';cc.fillRect(x+R(0,87),y+R(0,17),R(33,71),.84)}
 }
 function shadowSeat(u,v,w,h){
  cc.save();cc.translate(1024*(v+18.91)/12.49,1024*(6.32-u)/13.946);cc.scale(w,h);
  const g=cc.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0,'#26180686');g.addColorStop(.65,'#2c150c4d');g.addColorStop(1,'#28190a00');cc.fillStyle=g;cc.fillRect(-1,-1,2,2);cc.restore()
 }
 for(let i=-2;i<=2;i++)for(let j=0;j<4;j++)shadowSeat(-.79+i*2.184,-14.772+j*1.981,82,83);
 shadowSeat(-.9,-17.12,92,171);
 const floor=new T.Mesh(new T.PlaneGeometry(12.49,13.946),new T.MeshBasicMaterial({map:texture(boards),color:0xe7dfd7}));
 floor.rotation.x=-PI/2;floor.position.set(118.668,.064,22.347);scene.add(floor);
 B(-.626,.609,-18.863,13.956,1.13,.07,0x91aba9);B(-.626,1.162,-18.806,13.95,.089,.1,0x59716f);
 B(-.626,.139,-18.765,13.956,.18,.08,0x656768);
 B(6.263,.625,-14.37,.112,1.17,9.051,0x9db3af);B(6.197,1.203,-14.37,.104,.073,9.051,0x637c79);
 for(let x of [-7.559,6.263]){
  B(x,.625,-6.956,.112,1.17,.769,0x9db3af);B(x+(x>0?-.066:.066),1.203,-6.956,.104,.073,.769,0x637c79)
 }
 B(-7.559,.625,-14.371,.128,1.17,9.119,0x9db3af);B(-7.497,1.203,-14.371,.082,.066,9.119,0x637c79);
 for(let s of [-1,1]){
  let X=s<0?-7.56:6.226;
  for(let j=0;j<3;j++){
   let Z=-11.22-j*2.67;
   B(X,2.256,Z,.128,1.953,2.542,0x456577);
   for(let i of [-1,1])windows(106-Z+i*.59,2.257,23+X-s*.092,1.17,1.78,s>0?PI:0,-1);
   B(X-s*.091,1.238,Z,.319,.129,2.61,0xe3e0d7);
   B(X-s*.118,2.766,Z,.066,.069,2.54,ivory);
   for(let k=0;k<4;k++)B(X-s*(.162+.083*(k%2)),2.28,Z+.968+k*.116,.128,2.08,.138,k%2?0x92a9b1:0xb9ccd1);
   B(X-s*.124,3.318,Z,.211,.134,2.644,0x859a9d)
  }
  const at=-.828+5.313*s;
  B(at,2.101,-18.718,1.628,2.043,.092,0x897860);
  displayPanel(124.66,2.101,23+at,1.495,1.93,-PI/2,(g,w,h)=>{
   g.fillStyle='#f3edda';g.fillRect(0,0,w,h);
   g.fillStyle=s<0?'#a9423a':'#346079';g.fillRect(0,0,w,89);g.fillStyle='white';g.font='bold 39px Arial';g.textAlign='center';g.fillText(s<0?'CLASS NOTES':'ENGLISH CLUB',w/2,61);
   for(let i=0;i<4;i++){
    g.fillStyle=i%2?'#dbd7bd':'#cdd8d1';g.fillRect(20,111+i*96,w-40,80);
    g.fillStyle='#455b63';g.font='bold 27px Georgia';
    g.fillText((s<0?['Monday   ·   Reading','Tuesday   ·   Art','Thursday   ·   Writing','Friday   ·   Sports']:['Film & discussion','Book exchange','Spelling bee','Conversation'])[i],w/2,160+i*96)
   }
  },410,522)
 }
 B(-.81,.927,-18.676,8.41,.079,.323,0x797e7c);
 for(let j=0;j<5;j++)B(-3.4+.138*j,1.002,-18.64,.098,.051,.051,j%2?0xffedc0:0xe2e6ea);
 B(1.79,1.052,-18.651,.281,.129,.15,0xbb7546);
 displayPanel(124.711,3.514,22.19,.681,.681,-PI/2,(g,w,h)=>{
   g.translate(w/2,h/2);g.beginPath();g.arc(0,0,157,0,TAU);g.fillStyle='#fffff7';g.fill();g.strokeStyle='#374656';g.lineWidth=14;g.stroke();
   for(let i=0;i<12;i++){g.rotate(PI/6);g.fillStyle='#293641';g.fillRect(-4,-142,9,22)}
   g.lineCap='round';g.beginPath();g.moveTo(-66,28);g.lineTo(0,0);g.lineTo(64,-90);g.stroke()
 },330,330);
 for(let u of [-4.2,2.66]){
  B(u,3.53,-17.69,2.986,.132,.25,0xbec8c8);B(u,3.438,-17.699,2.941,.054,.196,0xf8f6ed);
  for(let du of [-1,1])B(u+du,3.767,-17.69,.045,.402,.044,steel)
 }
 B(-.84,3.701,-13.18,.084,.472,.091,0x7e8389);B(-.84,3.37,-13.18,.669,.276,.52,ivory);
 B(-.84,3.366,-12.9,.516,.19,.051,0x919397);
 for(let j=0;j<6;j++)B(-1.05+j*.056,3.38,-12.863,.027,.13,.009,0x434a4d);
 for(let j=0;j<4;j++)for(let i=-2;i<=2;i++){
   let u=-.79+i*2.184,v=-15.073+1.981*j;
   B(u,.558,v+.853,.512,.317,.046,0x5a5c5e);
   B(u-.174,.888,v,.413,.009,.263,0xf2ecdf);
   B(u-.174,.898,v,.014,.007,.263,0xc0b099);
   B(u+.223,.849,v+.09,.204,.024,.021,i%2?0x4d545b:0x486677);
   if((j+i)%3===1){
    P(u+.461,.84,v-.093,u+.461,1.098,v-.093,.055,i%2?0x547979:0xc79270);
    P(u+.461,1.1,v-.093,u+.461,1.146,v-.093,.058,0xdddddd)
   }
 }
 endStage();
 for(let i=0;i<9;i++){
  let X=132.2+i%3*8,Z=cz-10.3+Math.floor(i/3)*9.9;tree(X,Z,R(5.59,8.01));
  for(let j=0;j<9;j++)foliage(X+R(-1.58,1.58),R(3,5.65),Z+R(-1.5,1.5),2.132,1.934,j*.741,.51,1.24)
 }
 tracePath([[127,cz-12],[127,cz+15],[156,cz+15]],2.8,'#91867e');
 roadSign(98.43,cz+28.29,'中加班',-PI*.5)
}

function campusLife(){
 // Dining centre and the route students take between the two courts.
 area(108.5,-68.,27.8,13.74,'#858384');
 for(let j=0;j<5;j++)tree(134.3+j*5.88,-65.19,R(4.87,6.92));
 roadSign(74.65,-132.11,'学生公寓');roadSign(79.78,-59.2,'餐饮中心',-.78);
 roadSign(9.8,-134.4,'小卖部  →',.08);roadSign(85.6,106.9,'中加班',-.8);
 // Shade trees, footpaths and a small rest area to the south of the teaching block.
 for(let X of [109,119,132,149]){
  tree(X,65.5,R(6.15,8.1));tree(X,84.94,R(4.06,6.11));
  if(X===119||X===132)bench(X,69.21)
 }
 for(let j=0;j<2;j++)planter(107.08+j*42.47,72.5,5.1,1.43,true);
 tracePath([[102,61],[107,70.65],[144,70.65],[158,79]],2.21,'#a1998e');
 tracePath([[117,71],[118,77],[119,86]],1.9,'#97928c');
 // Extend the garden between the buildings; improve distant canopy density.
 for(let i=0;i<95;i++){
  let x=R(-243,293);if(Math.abs(x-50)>8)tree(x,-352+R(-30,1)+Math.max(-x-70,0)*.216-Math.max(x-75,0)*.133,R(8,17),true)
 }
 for(let j=0;j<48;j++){
   const x=171.38+R(-.99,.99),z=-214+j*8.01;
   if(Math.abs(z+134)<5||Math.abs(z+184)<5||Math.abs(z+13)<4)continue;
   tree(x,z,R(6.9,11.44),j%2===0)
 }
 for(let i=0;i<5;i++){tree(151.7-i*6.4,147.7,R(6.,8.4));tree(68.3-i*7,116.81,R(5.4,8.5))}
 // A thin boundary and a real path beyond the sports area.
 for(let i=0;i<10;i++){tree(-206.54-i*1.068,-56.01+i*8.36,R(5.6,7.1))}
}

function eastGround(){
 // Neighbouring oval visible over the tree line, shown only as context.
 const x=231,z=86;
 const shape=(r,color)=>{
   fg.beginPath();fg.arc(x,z-31,r,PI,TAU);fg.lineTo(x+r,z+31);fg.arc(x,z+31,r,0,PI);fg.closePath();
   fg.fillStyle=color;fg.fill()
 };
 shape(47,'#998778');shape(45,'#82534b');
 for(let k=0;k<6;k++){
  shape(44.4-k*1.207,'#bf9182');shape(44.18-k*1.207,'#764638')
 }
 shape(37.4,'#315337');
 for(let k=0;k<14;k++)area(x,z-48.75+k*7.5,65.9,7.5,k%2?'#30503a':'#32563e');
 const chalk='#b1b4a2';
 function circle(x,z,r){fg.beginPath();fg.arc(x,z,r,0,TAU);fg.lineWidth=.244;fg.strokeStyle=chalk;fg.stroke()}
 circle(x,z,9.15);area(x,z,63,.25,chalk);
 for(let s of [-1,1]){
  area(x+s*31.5,z,.234,97, chalk);
  area(x,z+s*48.5,63,.244,chalk);area(x,z+s*32.1,40,.224,chalk);
  for(let side of [-1,1]){
    area(x+side*20,z+s*40.25,.233,16.5,chalk);
    pole(x+3.66*side,0,z+s*48.5,x+3.66*side,2.45,z+s*48.5,.062,ivory)
  }
  pole(x-3.66,2.45,z+s*48.5,x+3.66,2.45,z+s*48.5,.062,ivory)
 }
 for(let i=0;i<7;i++){
  box(179.3,.147+i*.28,z,10-i*1.219,.29,87,0x9ca4a4);
  pole(175.21,0,z-41.4+i*13.8,175.21,6.7,z-41.4+i*13.8,.134,ivory)
 }
 box(179.231,6.753,z,11.53,.298,89,ivory);barrier(179.31,z,10.31,87.58);
 const roof=new T.Mesh(new T.SphereGeometry(1,36,18,0,TAU,0,PI/2),new T.MeshLambertMaterial({color:0xe8e5d9}));
 roof.position.set(309.69,5.6,124.48);roof.scale.set(23.5,11.9,30.74);roof.castShadow=roof.receiveShadow=true;scene.add(roof);
 const plinth=new T.Mesh(new T.CylinderGeometry(1,1,5.6,36),new T.MeshLambertMaterial({color:0x959d9d}));
 plinth.position.set(309.69,2.8,124.48);plinth.scale.set(23.42,1,30.63);scene.add(plinth);
 for(let i=0;i<30;i++){const q=(i+.5)/15-1;barrier(309.69,124.48+30.62*q,47*Math.sqrt(1-q*q),2.122)}
 for(let j=0;j<32;j++){
   let z=-214+j*12.35,x=169.45;box(x,.244,z,.294,.496,12.41,gray);
   for(let k=0;k<4;k++)box(x,1.07,z-6.09+3.09*k,.143,2.14,.153,steel);
   for(let h of [.52,1.233,1.92])box(x,h,z,.069,.071,12.45,steel)
 }
 barrier(169.45,-22.51,.34,395.35)
}



const ivory=0xdedcd3,whiteStone=0xe7e5db,roofGray=0x858687,slate=0x404852,glass=0x3a4a56;
function lineRoad(x,z,u,v,w,col,cap='butt'){
 fg.beginPath();fg.moveTo(x,z);fg.lineTo(u,v);fg.lineWidth=w;fg.strokeStyle=col;fg.lineCap=cap;fg.stroke()
}
function lines(x,z,u,v,color,w=1){lineRoad(x,z,u,v,w,color)}
function oblique(x,z,w,d,a,fn){
 function pt(u,v){return [x+Math.cos(a)*u+Math.sin(a)*v,z-Math.sin(a)*u+Math.cos(a)*v]}
 function b(u,y,v,L,H,D,c){let [X,Z]=pt(u,v);box(X,y,Z,L,H,D,c,a)}
 function win(u,y,v,W,H,ang=0,k=0){let [X,Z]=pt(u,v);windows(X,y,Z,W,H,ang+a,k)}
 if(d>0){
  let steps=Math.ceil(w/.87);
  if(Math.abs(a)<.001)barrier(x,z,w,d);
  else for(let i=0;i<steps;i++){
    let [X,Z]=pt(((i+.5)/steps-.5)*w,0);
    barrier(X,Z,w/steps+.04,d/Math.cos(a))
  }
 }
 fn(b,win,pt)
}
function slab(x,z,w,d,f,a=0,paint=ivory,style=0){
 let h=f*3.73+.31;
 oblique(x,z,w,d,a,(b,win)=>{
   b(0,h*.5,0,w,h,d,paint);b(0,h+.035,0,w+.12,.26,d+.12,roofGray);
   for(let s of [-1,1]){
     b(0,h+.287,s*(d-.124)/2,w+.273,.438,.235,paint);
     b(s*(w-.134)/2,h+.286,0,.256,.433,d+.11,paint);
     b(s*w*.298,h+.61,0,4.26,.94,3.86,0xa6aba9);
     b(s*(w*.5-.32),1.144,0,.92,2.265,d+.158,0x9a9b9e);
     for(let i=0;i<Math.floor(w/6.7);i++)b(-w*.5+2.51+6.7*i,h+.462,s*d*.36,.651,.79,.566,0xb4b4ae);
     let n=Math.round((w-3)/(style===1?3.78:3.026)),step=(w-3)/n;
     for(let j=0;j<f;j++){
      let y=2.092+3.73*j;
      for(let i=0;i<n;i++){
       let px=(i+.5-n*.5)*step;
       if(style===1){
        win(px,y,s*(d/2+.068),step*.832,2.19,s<0?PI:0,rand()<.328?1:-1);
        b(px,y-1.292,s*(d/2+.28),step*.88,.52,.919,0xc3c1bc);
        if(i%3===0)b(px-step*.5,y,s*(d/2+.138),.268,3.805,.69,0xebeadf);
       }else win(px,y,s*(d/2+.068),style===2?1.29:step*.599,1.823,s<0?PI:0,rand()<.301?1:-1);
      }
      const cnt=Math.max(1,Math.round(d/4.2));
      for(let k=0;k<cnt;k++)win(s*(w*.5+.052),y,(k+.5-cnt*.5)*3.62,1.485,1.92,s*PI*.5,-1);
     }
   }
 })
}
function skylights(x,z,w,d,n,m){
 box(x,.09,z,w+.32,.185,d+.32,0x454954);
 box(x,.187,z,w,.022,d,0x74a29e);
 for(let j=0;j<=n;j++)box(x-w*.5+w*j/n,.213,z,.063,.049,d,0x52686a);
 for(let j=0;j<=m;j++)box(x,.213,z-d*.5+d*j/m,w,.049,.063,0x4a6068)
}
function teaching(){
 beginStage('main');
 const H=25.12;
 box(0,12.56,-9.65,134,H,21.7,ivory);
 barrier(0,-9.65,134,21.7);
 for(let side of [-1,1]){
  box(side*36.25,12.18,1.75,59.8,24.35,2.291,whiteStone);
  barrier(side*36.25,1.732,59.81,2.31);
  for(let i=0;i<5;i++){
   let x=side*(16.26+i*9.211);
   box(x,12.34,3.183,8.42,24.68,1.134,ivory);barrier(x,3.177,8.42,1.145);
   box(x,12.3,3.68,7.83,24.24,.382,0xe4e2d8);
   for(let j=0;j<6;j++){
    let y=2.36+3.97*j;
    windows(x,y,3.89,6.087,2.12,0,rand()<.45?1:-1);
    for(let a of [-1,1])box(x+1.015*a,y,3.938,.112,2.13,.18,ivory);
    box(x,y-1.13,3.922,6.25,.12,.345,0xb1b4b2)
   }
   if(i<4)box(x+side*4.565,12.5,3.125,.396,24.9,.557,0x727e85)
  }
  let X=side*61.29;
  for(let j=0;j<6;j++){
   let y=2.35+j*3.97;
   windows(X,y,2.959,5.528,2.079,0,j%3===1?1:-1);
   for(let k=-1;k<=1;k++)windows(side*67.05,y,k*3.356-8.94,1.566,1.951,side*PI*.5,-1);
  }
  for(let j=0;j<5;j++)for(let i=0;i<3;i++)windows(side*(2.21+3.58*i),6.326+j*3.992,1.263,2.544,2.18,0,j%2===0?1:-1);
  // North-facing folded wall and service cores.
  let a=-side*.106;
  oblique(side*45.05,-21.173,42.72,5.19,a,(b,win)=>{
   b(0,12,0,42.72,24.,5.19,0xd8d8d0);
   b(side*19.53,12.2,-2.74,2.1,24.31,.64,0x50616b);
   for(let j=0;j<6;j++){
    const y=2.246+j*3.927;
    for(let k=0;k<6;k++)win(side*(k*3.178-2.963),y,-2.652,1.908,1.901,PI,rand()>.67?1:-1);
    win(-side*11.76,y,-2.65,8.59,1.938,PI,-1);
   }
  })
  box(side*19.1,12.01,-20.71,10.02,24.01,2.41,0xd6d6cb);barrier(side*19.1,-20.71,10.04,2.43);
  for(let j=1;j<6;j++)windows(side*20.34,2.1+3.96*j,-21.968,1.62,1.628,PI,-1);
  for(let u=0;u<7;u++)box(side*(20+6*u),24.813,-9.5,.461,2.438,26.24,steel);
 }
 box(0,24.818,-9.7,134.1,2.683,21.86,0x384350);
 for(let n=-11;n<=11;n++){
  box(n*5.9,25.151,3.672,.314,2.338,.309,steel);
  box(n*5.9,25.151,-23.23,.314,2.338,.309,steel)
 }
 box(0,26.369,-9.721,137.69,.612,30.152,0xd8d8cb);
 box(0,26.712,-9.721,137.87,.145,30.296,0xeaebe4);
 for(let s of [-1,1]){
  box(s*68.314,13.68,-9.721,.603,25.98,29.58,0xd6d8d2);
  for(let j=0;j<6;j++)for(let k=-1;k<=1;k++)windows(s*68.688,2.51+j*3.97,-10.+k*3.179,1.319,1.666,s*PI/2,-1);
  barrier(s*68.,-9.72,1.32,29.576);
  if(s>0)for(let side of [-1,1])box(0,26.889,-9.72+side*14.98,137.88,.174,.211,ivory)
 }
 for(let u of [-1,0,1]){
  let count=u===0?12:4,dx=u===0?2.127:2.11;
  for(let i=0;i<count;i++)for(let j=0;j<(u?3:6);j++){
    let x=u*61.24+(i-count*.5+.5)*dx,z=-9.7+(j-(u?1:2.5))*3.47;
    box(x,26.869,z,dx-.211,.174,3.26,0x556771);box(x,26.969,z,dx-.473,.062,3.01,0x364452)
  }
 }
 box(40.52,26.92,-13.67,10.5,.388,6.46,slate);
 for(let s of [-1,1]){
  for(let k=0;k<4;k++){
   let x=s*(13.34+11.766*k);
   box(x,12.4,3.665,.98,24.716,1.45,ivory);
   box(x-.44*s,25.51,2.697,1.426,1.69,4.35,0xb9bec1);
  }
  for(let j=0;j<6;j++)for(let k=0;k<2;k++)windows(s*(55.626+2.058*k),2.2+j*3.97,3.752,1.634,1.93,0,-1)
 }
 // South portico, slender square pillars and a glass vestibule
 for(let i=-4;i<=4;i++)windows(i*1.987,2.184,1.25,1.963,4.26,0,1);
 box(0,4.781,4.758,20.23,.81,7.204,slate);
 for(let x of [-9.417,9.417]){box(x,2.36,7.56,.772,4.72,.842,slate);barrier(x,7.56,.81,.88)}
 sign(0,4.81,8.389,8.78,.802,'沈阳二中北校',{bg:'#354259',ink:'#ffde9e',font:'"STXingkai","KaiTi",serif'});
 for(let k=-3;k<4;k++){bulb(k*2.59,4.341,6.715,.211,.082,.24);glow(k*2.59,4.223,6.715,1.45);lightpool(k*2.59,6.93,4.1)}
 // Rear recessed window banks, broad steps and polygonal projecting glass hall
 for(let j=0;j<4;j++)for(let i=-5;i<=5;i++)windows(i*2.255,9.633+j*3.67,-20.601,1.234,1.939,PI,rand()<.43?1:-1);
 for(let j of [7.71,11.41,15.11,18.81,22.51])box(0,j,-20.85,26.08,.182,1.123,0xbabec3);
 for(let i=0;i<12;i++)box(0,(i+1)*.092,-28.16+i*.25,43.02,(i+1)*.181,10.85-i*.5,0x9b9a93);
 barrier(0,-26.046,42.98,14.99);
 for(let j=0;j<10;j++){
   const a=PI+(j-4.5)*PI/10,x=10.06*Math.sin(a),z=-26.23+10.06*Math.cos(a);
   box(x,3.965,z,3.18,5.026,.71,0x45555a,a);
   windows(x+.4*Math.sin(a),4.037,z+.4*Math.cos(a),3.056,4.497,a,j%3===0?1:-1);
   box(x,6.28,z,3.29,.422,.909,ivory,a)
 }
 const hoodMat=G?new T.MeshLambertMaterial({color:0xcec9bc}):stone.clone();
 let hood;
 if(G){
  // Split the round roof into twenty original-like radial wedges in one
  // InstancedMesh: same silhouette and one draw call, but compact roof chunks.
  const wedge=new T.CylinderGeometry(11.036,11.046,.666,1,1,false,0,TAU/20);
  hood=new T.InstancedMesh(wedge,hoodMat,20);
  const d=new T.Object3D();
  for(let i=0;i<20;i++){d.position.set(0,6.685,-26.08);d.rotation.set(0,i*TAU/20,0);d.updateMatrix();hood.setMatrixAt(i,d.matrix);}
  hood.instanceMatrix.needsUpdate=true;hood.computeBoundingSphere();
 }else{
  hood=new T.Mesh(new T.CylinderGeometry(11.036,11.046,.666,20),hoodMat);hood.material.color.set(0xcec9bc);hood.position.set(0,6.685,-26.08);
 }
 hood.castShadow=hood.receiveShadow=true;scene.add(hood);
 barrier(0,-33.642,17.87,6.399);box(0,6.29,-23.,29.31,.745,5.513,ivory);
 endStage();
 // North flag platform
 for(let j=0;j<3;j++)box(0,.103+j*.189,-43.52,7.02-j*.63,.209,4.71-j*.64,gray);
 barrier(0,-43.52,7.02,4.71);pole(0,.56,-43.52,0,20.,-43.52,.107,0xc0c1ba,.059);
}
function wing(s){
 beginStage(s<0?'west':'east');
 // Inner gallery with a small open court behind each wing
 slab(s*60,22.844,45.35,11.05,3,0,ivory,2);
 slab(s*60,49.86,45.35,11.6,3,0,ivory,2);
 slab(s*77.1,36.22,11.55,17.14,3,0,ivory,2);
 box(s*59.7,5.5,36.1,23.2,11.0,17.4,ivory);barrier(s*59.7,36.13,23.2,17.4);
 box(s*59.71,11.5,36.11,38.16,.418,17.4,0x878887);
 box(s*59.71,11.85,36.11,20.85,.541,4.12,0xb8b9b6);
 for(let n=-5;n<6;n++)box(s*59.71+1.828*n,12.18,36.11,1.55,.195,3.68,slate);
 for(let n=-2;n<3;n++)box(s*59.71+5.068*n,11.884,29.921,.672,.91,.854,ivory);
 
 box(s*36.54,3.98,45.22,9.521,7.96,58.05,ivory);barrier(s*36.54,45.22,9.52,58.05);
 const a=-s*PI/2;
 for(let j=0;j<2;j++)for(let i=0;i<21;i++){
  let z=17.689+i*2.73;
  windows(s*31.721,1.983+j*3.93,z,2.568,3.659,a,(j+i)%4? -1:1);
  box(s*31.558,4.,z-1.37,.363,8.,.102,steel)
 }
 box(s*31.69,4.,45.1,.51,.215,57.,steel);
 for(let z of [21,50,74]){
  box(s*35.,7.946,z,12.4,.651,1.046,slate)
 }
 for(let j=0;j<2;j++){
   let z=j===0?54.47:4.284;
   let D=j===0?22:13.25;
   for(let k of [31.86,40.81]){
    box(s*k,10.96,z+D/2,.219,.356,D+.619,steel);
    for(let m of [z,z+D]){box(s*k,5.48,m,.24,10.96,.267,steel);barrier(s*k,m,.3,.3)}
   }
   for(let m=z;m<z+D;m+=1.484)box(s*36.34,11.,m,9.295,.248,.148,steel)
 }
 endStage();
 beginStage(s<0?'west-annex':'east-annex');
 // Mirrored splayed bars and dark blue louver ends
 let theta=-s*.264;
 slab(s*61.28,86.24,47.38,13.32,3,theta,0xdddcd6,2);
 box(s*35.72,6.53,77.21,13.54,13.06,13.24,ivory);barrier(s*35.72,77.21,13.54,13.24);
 box(s*35.72,6.47,83.92,13.11,12.66,.27,0x223345);
 for(let j=0;j<18;j++)box(s*35.72,.619+j*.673,84.15,13.115,.155,.57,0x808d9b);
 box(s*35.72,13.17,77.28,15.14,.37,15.864,0xd9dbd2);
 for(let j=0;j<3;j++)for(let i=0;i<4;i++)windows(s*28.86,2.14+j*3.88,72.36+i*3.077,2.983,3.647,a,-1);
 for(let j=0;j<3;j++)box(s*35.72,13.472,77.28+j*2,8.14,.321,1.91,0x8f9395)
 endStage();
}

function athletics(){
 surfaceTag=mode?'field':null;
 try{
 let a=-.235,C=Math.cos(a),S=Math.sin(a),g=new T.Group(),ox=-132,oz=-93,bx=-97,bz=-146;
 function pt(x,z){return [bx+C*(x-ox)+S*(z-oz),bz-S*(x-ox)+C*(z-oz)]}
 function place(){
  g.rotation.y=a;const [x,z]=pt(0,0);g.position.set(x,0,z);scene.add(g);g=new T.Group()
 }
 makeSports({
   scene:{add:o=>{g.add(o)}},markField:mode?o=>{o.userData.rimeSurface='field';markSurfaces.fields.push(o)}:null,courts:()=>{place();ox=-139;oz=47;bx=-157;bz=-14},
   // The tensile canopy is one continuous mesh outside the rigid-cell set: it
   // joins the grandstand stage as a hide-on-collapse extra, baked into world
   // space with the same transform the old group had.
   stageRoof:mode?o=>{const [x,z]=pt(0,0);o.position.set(x,0,z);o.rotation.y=a;o.userData.rimeStageExtra=true;scene.add(o)}:null,
   box:(x,y,z,w,h,d,c,ry=0)=>{let p=pt(x,z);box(p[0],y,p[1],w,h,d,c,ry+a)},
   pole:(x,y,z,X,Y,Z,r,c,rr=r)=>{let p=pt(x,z),q=pt(X,Z);pole(p[0],y,p[1],q[0],Y,q[1],r,c,rr)},
   barrier:(x,z,w,d)=>{let n=Math.ceil(Math.max(d,w)/1.18);
    for(let j=0;j<n;j++){let f=(j+.5)/n-.5,p=pt(x+(w>d?w*f:0),z+(w>d?0:d*f));barrier(p[0],p[1],w>d?w/n:w/C,w>d?d/C:d/n)}},
   glow:(x,y,z,s,c)=>{let p=pt(x,z);glow(p[0],y,p[1],s,c)}
 },T);place();
 slab(-174,68,62,39,3,a,0xd5d2c9,2);
 oblique(-174,68,62,0,a,b=>{
  b(0,12.57,0,63.14,.83,40.7,0x626977);
  for(let i=-2;i<=2;i++)b(i*12.07,13.03,0,1.26,.24,40.08,0x999e9f);
 });
 // East court area seen beyond the arched building
 area(216,-45,77,69,'#854c46');
 for(let j=0;j<4;j++)for(let k=0;k<2;k++){
  const x=187.5+j*19,z=-61+k*32.4;
  area(x,z,15.6,28.5,'#c7b9a8');area(x,z,15.23,28.1,'#517763');area(x,z,15.2,.189,'#d5c3b8');
  for(let m of [-1,1]){area(x,z+m*11.,4.9,5.7,'#a15351');pole(x,0,z+m*14.85,x,3.56,z+m*14.85,.103,steel);box(x,3.5,z+m*13.76,1.8,1.02,.118,0xd1d7d1);barrier(x,z+m*14.85,.3,.3)}
 }
 }finally{surfaceTag=null}
}
function arcHall(){
 beginStage('canteen');
 // Two offset crescent roofs on a rounded base
 function segment(cx,cz,rx,rz,y,h,c){
  const shape=new T.Shape();shape.moveTo(0,rz);
  for(let j=0;j<=52;j++){let a=j*PI/52;shape.lineTo(-rx*Math.sin(a),rz*Math.cos(a))}
  shape.lineTo(11,-rz);shape.lineTo(11,rz);shape.closePath();
  let geo=new T.ExtrudeGeometry(shape,{depth:h,bevelEnabled:false});
  geo.rotateX(-PI/2);
  let m=new T.Mesh(geo,new T.MeshLambertMaterial({color:c}));m.position.set(cx,y,cz);m.castShadow=m.receiveShadow=true;m.userData.rimeStageExtra=true;scene.add(m)
 }
 box(145,6.24,-101.4,38,12.48,50,ivory);barrier(145,-101.4,38,50);
 box(121,4.06,-106.8,45.1,8.12,39.2,ivory);barrier(120.45,-106.8,44.5,39.2);
 // Long curved canopy over the terrace
 segment(137,-102,43,24.6,8.02,.785,0xb8bab8);
 segment(137,-102,42.7,24.14,8.83,.158,0x454d57);
 segment(149,-101.32,35.1,24.4,8.79,3.73,0xdeddd5);
 segment(149,-101.32,35.74,25.09,12.48,.414,0xc0bfb7);
 segment(149,-101.32,35.46,24.76,12.91,.069,0x92938f);
 for(let j=0;j<31;j++){
   let a=PI*(j+.5)/31,x=149-35.19*Math.sin(a),z=-101.32+24.47*Math.cos(a);
   let b=Math.atan2(-Math.sin(a)/35.19,Math.cos(a)/24.47);
   windows(x,10.66,z,2.48,1.966,b,rand()<.25?1:-1);
   if(j%3===0){x=137-42.29*Math.sin(a);z=-102+24.01*Math.cos(a);pole(x,0,z,x,8.31,z,.238,ivory);barrier(x,z,.48,.48)}
 }
 for(let j=0;j<2;j++)for(let i=0;i<9;i++)windows(98.32,2.03+3.86*j,-90.11-i*3.98,3.6,2.84,-PI/2,rand()<.42?1:-1);
 for(let j=0;j<3;j++)for(let i=0;i<11;i++)windows(129+i*3.217,2.09+3.78*j,-76.3,1.71,1.94,0,-1);
 for(let k=0;k<8;k++)box(111,.112*k,-73.6-.66*k,26.44,.224*k+.081,1.02,gray);
 barrier(111,-75.75,26.48,5.12);
 for(let k=0;k<6;k++)box(155,13.56,-117+k*6.18,3.51,1.11,2.14,0x72767d);
 // Dining-centre frontage and sign join this stage so the whole hall is one
 // destructible structure (the surrounding path, trees and road sign stay out).
 for(let i=0;i<5;i++)windows(104.85+3.17*i,2.826,-86.98,3.117,4.961,0,i%2?1:-1);
 box(112.83,4.58,-81.59,22.1,.97,11.13,0xb9bcb8);
 box(112.83,4.174,-75.97,22.14,.82,.239,0x293f46);
 nameBoard(112.74,4.225,-75.82,7.42,.886,0,'餐饮中心','DINING HALL','#2b4147');
 for(let x of [102.51,122.63]){pole(x,0,-77.55,x,4.48,-77.55,.231,ivory);barrier(x,-77.55,.46,.46)}
 endStage();
}
function northWings(){
 dorms();
 for(let j=0;j<3;j++)slab(239.,-210+51.6*j,113.4,15.92,6,.087,0xc7c6c5,1);
 for(let j of [0,3]){
  beginStage(j?'east-court':'east-hall');
  const z=[-48,-2.,52,114][j],x=[128,130,132,135][j];
  if(j===0){slab(x,z,63,14.7,4,.105,ivory,2);endStage();continue}
  slab(x,z-17,55.,12.1,3,0,0xdddcd5,2);
  slab(x-20.45,z,14.1,24.97,3,0,ivory,2);
  slab(x,z+17,55.,12.1,3,j===3?-.221:0,0xd9d7cf,2);
  if(j===3)slab(x+19.,z,14.1,25.2,3,0,ivory,2);
  box(x-27.96,5.51,z,.72,11.43,17.64,slate);
  for(let i=0;i<5;i++)for(let y=0;y<3;y++)windows(x-28.34,1.91+y*3.7,z-6+i*3.02,2.88,3.26,-PI/2,-1);
  endStage();
 }
}
function bridge(){
 const x=50;
 box(x,.228,-287,4.79,.407,42.45,0xa39587);
 for(let k=0;k<78;k++)box(x,.46,-308+k*.548,4.602,.052,.525,0x966e53);
 for(let s of [-1,1]){
  for(let h of [1.01,1.63])box(x+s*2.161,h,-287,.084,.097,42.48,0x826353);
  for(let k=0;k<35;k++)box(x+s*2.166,1.05,-307.97+k*1.23,.096,1.274,.103,0xb59d84);
  for(let j of [-1,1]){
   let z=-287+j*18.6;
   box(x,.241,z,7.11,.619,4.545,gray);
   pole(x+s*3.,.3,z,x+s*.97,9.41,z,.463,0xe5c19d,.334);
   pole(x+s*.97,9.41,z,x+s*2.8,.65,z+j*6,.097,steel);
   box(x,8.76,z,3.29,.325,.751,0xd5bb9e);
   glow(x+s*2.87,1.6,z,1.83);
  }
  for(let k=0;k<32;k++){
    let a=k/32,b=(k+1)/32;
    function anchor(q){return [x+s*(1.03+1.18*Math.sin(PI*q)),9.28-6.87*Math.sin(PI*q),-305.6+q*37.2]}
    pole(...anchor(a),...anchor(b),.056,metal);
    pole(...anchor(a),x+s*2.161,1.62,-305.6+a*37.2,.022,steel)
  }
 }
 for(let s of [-1,1]){
  box(x,.124,-287+21.85*s,4.6,.213,1.61,gray);
  lamp(x+4.8,-287+24*s,4.8,-PI/2);
 }
}
function skyline(){
 // Apartment towers just beyond the west stands
 for(let i=0;i<5;i++){
  let x=-168-i*8.05,z=-190+i*31.16;
  let h=24.8+R(-2,2);barrier(x,z,23.7,25.5);
  box(x,h*.5,z,23,h,25.,0xc9b9a9);box(x,h+1,z,18,2.02,19.52,0xb3a896);
  for(let k=0;k<7;k++){
   box(x+11.565,k*3.24+1.79,z,.29,1.858,23.31,0x55535b);
   box(x,k*3.24+1.79,z+12.59,21.91,1.855,.32,0x535562)
  }
  box(x,1.86,z,23.57,3.7,25.6,0x885f50);
  for(let j=-4;j<=4;j++){box(x+11.8,h*.5,z+j*2.67,.612,h+.24,.81,0xd7c5a9);box(x+j*2.58,h*.5,z+12.73,.64,h,.74,0xcbbaa4)}
 }
 // Low wooded skyline across the river, with the residential blocks on the south.
 for(let j=0;j<18;j++){
  let x=-325+j*39,z=R(326,374),h=R(18.,27.);
  box(x,h*.5,z,32,h,15,0xab9f98);box(x,h,z,33,.32,15.8,0x777784);
  for(let u=-3;u<=3;u++)for(let k=0;k<7;k++)bulb(x+u*4.22,h*(k+.46)/7,z-7.08-.49,2.41,1.43,.176,rand()<.25?0xffda91:0x555a6a)
 }
 for(let j=0;j<2;j++){
  let verts=[],n=500;
  function ridge(i){let a=i*TAU/n,d=j?590:505;
   let h=14.+j*5.+6.57*Math.sin(9*a)+5.*Math.cos(4*a+j*4)+2.07*Math.sin(26*a+j)+Math.cos(61*a)+Math.sin(103*a)*1.22;
   return [Math.cos(a)*d,h,Math.sin(a)*d]}
  for(let i=0;i<n;i++){let u=ridge(i),v=ridge(i+1),p=[u[0],-5.,u[2]],q=[v[0],-5.,v[2]];verts.push(...p,...u,...v,...v,...p,...q)}
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));scene.add(new T.Mesh(geo,new T.MeshBasicMaterial({color:j?0x91a0ad:0x6f838b,side:T.DoubleSide})))
 }
}
function roadSign(x,z,label,a=0){
 pole(x,0,z,x,3.14,z,.056,0x9295a0);
 box(x,2.75,z,2.28,.672,.086,metal,a);
 sign(x+.061*Math.sin(a),2.75,z+.061*Math.cos(a),2.23,.65,label,{bg:'#254060',ink:'#f2ebdd',trim:'#cac9cc',a,font:'"Microsoft YaHei",sans-serif',weight:500});
 barrier(x,z,.2,.2)
}

// Paths traced in campus coordinates. North is -Z.
function tracePath(pts,w,col){
 fg.beginPath();fg.moveTo(...pts[0]);for(let k=1;k<pts.length;k++)fg.lineTo(...pts[k]);
 fg.lineJoin='round';fg.lineCap='round';fg.lineWidth=w;fg.strokeStyle=col;fg.stroke()
}
function paving(x,z,w,d,cols,rows,base,joint,s=.3){
 area(x,z,w,d,base);
 for(let i=0;i<=cols;i++)area(x+w*(i/cols-.5),z,s,d,joint);
 for(let j=0;j<=rows;j++)area(x,z+d*(j/rows-.5),w,s,joint)
}
function yard(){
 area(0,0,800,800,'#34472e');
 for(let i=0;i<5300;i++)area(R(-390,390),R(-390,390),R(.4,20),R(.6,16),i%2?'#777e3321':'#172c1416');
 const p='#979491',asphalt='#626267',sh='#7a7979',light='#aea7a0',ed='#aaa6a1';
 const lane=(pts,w=7,c=sh)=>{tracePath(pts,w+.81,ed);tracePath(pts,w,c)};
 lane([[-390,221],[390,221]],27,asphalt);
 for(let z of [211,220.78,221.22,231]){for(let x=-390;x<397;x+=7)area(x,z,z===211||z===231?3.45:7,.14,'#d4c2a2')}
 area(0,202,790,11,'#757478');area(0,191.7,740,9,'#777575');
 for(let x=-24;x<=24;x+=2)area(x,213.5,.58,10.8,'#c5bca6');
 lane([[-143,-210],[-232,53],[-224,103],[-189,170],[165,170],[165,-225]],6);
 lane([[-33,-224],[-46,-141],[-62,-78],[-74,-52],[-80,-31],[-89,7],[-93,39],[-93,105],[-83,123],[-83,170]],9.8,p);
 lane([[-127,-64],[-84,-53],[-69,-47],[163,-47]],13.7,p);
 lane([[-42,-137],[162,-137]],7.1,p);
 lane([[165,-225],[316,-225],[309,-87],[162,-87]],5.4);
 lane([[92,171],[92,-51],[84,-70],[84,-136]],10.2,p);
 lane([[-211,102],[172,102]],7.2,p);lane([[-97,61],[94,61]],5.4,p);
 lane([[-133,100],[-114,44],[-102,-3],[-93,-55]],5);
 for(let z of [-184,-133,-13])lane([[166,z],[z===-13?261:310,z]],4.9,p);
 lane([[-40,-222],[50,-222],[50,-241]],6.2,p);lane([[6,-223],[5,-137]],5);
 lane([[162,-221],[50,-221]],6.04,p);
 for(let z of [-23,77,145])lane([[96,z],[165,z]],4.08,p);
 for(let x of [46,97]){area(x+7.2,-171,15.3,52,p);area(x+7.2,-155,21.3,5.1,p);area(x+7.2,-144.22,8.26,11.97,p)}
 area(-19.24,-157.6,25.59,31.6,'#868988');
 tracePath([[-35,-165],[-24,-182],[-10,-193],[6,-197],[10,-183],[9,-171],[-4,-165]],2.21,p);
 tracePath([[-13,-173],[-16,-200],[21,-211],[58,-219]],1.54,light);
 // Inner court and north assembly area
 paving(0,53.1,64.63,104.2,5,8,'#948e8d','#776f70',.324);
 paving(0,118.8,53.06,34.5,5,3,'#8a8786','#787778',.29);
 paving(0,163,36,66,4,6,'#898786','#807a7b',.314);
 area(0,197.06,47.,19.46,'#8a8887');area(0,197,1.,20,'#736b68');
 for(let s of [-1,1]){
  area(s*11.6,155.5,.39,73,'#c8b5a1');area(s*17.4,165.5,.57,56,'#a6a19c');
  area(s*30,12,4,12,p);area(s*36.7,12.2,66.48,5.,p);
  for(let x of [44,60,72,82])area(s*x,12,2.21,13.5,p);
  for(let k of [4,50,90])area(s*59.07,k+.55,38,1.8,p);
 }
 for(let x of [-78,-69,-60,-51,-42,-33])area(x,95.32,2.31,15.95,p);
 for(let z of [90,97.4])area(-54,z,46.33,2.17,p);
 for(let x of [-79,-66,-51,-38])area(x,70.3,1.6,21,p);
 for(let z of [64.2,73])area(-62,z,47.33,1.97,p);
 for(let s of [-1,1]){
  for(let z of [-25,20,48,84])area(s*84,z,12,2.45,p);
  for(let z of [22.9,63.7])skylights(s*26.05,z,10.63,16.52,7,10)
 }
 for(let z of [22.9,63.7])skylights(0,z,14.67,14.62,9,9);
 area(0,-47.17,91.41,30.46,p);
 area(0,-32.06,55.17,18.2,p);
 area(0,-66.5,65.43,11.7,p);
 paving(1.2,-98.45,59.9,64.6,6,6,'#a88e79','#bfb3a3',.97);
 for(let x of [33.6,38.6]){
  area(x,-98.45,4.67,65,sh);
  for(let j=0;j<12;j++){
   let z=-128.3+j*5.433;area(x,z,3.79,3.88,p);area(x,z,1.56,1.55,'#414e28');
   box(x,.124,z,1.94,.246,1.94,gray);box(x,.346,z,1.58,.37,1.58,0x5b743e);lowBarrier(x,z,1.96,1.96,OBSTACLE.shrub,'shrub');
   foliage(x,.754,z,1.87,1.13,R(-1,1),.51,1.39);
  }
 }
 for(let s of [-1,1]){
  tracePath([[s*38,-20],[s*49,-34],[s*69,-43],[s*85,-38],[s*95,-32]],2.91,light);
  tracePath([[s*50,-26],[s*36,-35],[s*18,-38]],2.13,p)
 }
 tracePath([[42,-124],[49,-114],[57,-107],[67,-102],[76,-99],[84,-92]],2.36,light);
 tracePath([[42,-102],[52,-87],[69,-77],[75,-55]],2.04,light);
 tracePath([[-36,-134],[-47,-119],[-49,-101],[-53,-88],[-64,-67]],2.64,light);
 for(let k=0;k<145;k++){
  let t=k/144,z=-129+t*62,x=-31-14*t+3.727*Math.sin(t*PI*5.32);
  area(x,z,2.31,2.14,'#293a1e');
  box(x,.39,z,1.516,.779,1.084,0x50622c,-.13);
  foliage(x,.793,z,1.828,.717,k*.4,.64,1.28);
  if(k%3===0)lowBarrier(x,z,1.502,1.51,OBSTACLE.hedge,'hedge')
 }
 for(let k=0;k<=70;k++){
  let t=k/70,x=43+t*28,z=-105+10*Math.sin(PI*t)-15*t;
  area(x,z,2.48,2.37,'#2b381f');
  box(x,.387,z,1.228,.748,1.388,0x45592e,.183);foliage(x,.859,z,1.27,1.29,k*.396,1.2,1.36);
  if(k%2===0)lowBarrier(x,z,1.38,1.46,OBSTACLE.hedgeLow,'hedge')
 }
}

function planted(){
 // Gate tree and grove cast varied shadows across the approach.
 planter(-2.14,146.86,7.38,6.38,true);tree(-2.14,146.86,11.34);
 for(let s of [-1,1]){
  for(let j=0;j<5;j++){
   tree(s*(19.31+R(-.34,.34)),138.02+8.593*j,R(7.14,10.66));
   tree(s*(28.47+R(-.52,.52)),93.21+8.887*j,R(5.12,8.76))
  }
  for(let j=0;j<7;j++){
   let x=s*(28.57+R(.2,17.6)),z=129+j*6;
   tree(x,z,R(6.2,10.14))
  }
  for(let j=0;j<95;j++){
   const x=s*R(34.,163),z=R(110,181);
   if(Math.abs(x)>85&&Math.abs(x)<160&&s>0&&z<152||Math.abs(Math.abs(x)-88)<8||Math.abs(z-170)<5)continue;
   tree(x,z,R(6.58,14.42),true)
  }
  for(let j=0;j<6;j++)tree(s*(42.08+j*6.6),-34.22+R(-2.2,1.6),R(4.2,6.55));
  for(let j=0;j<5;j++)tree(s*(45.23+j*8.18),7.81,R(4.2,6.23));
  for(let j=0;j<20;j++){
   let x=s>0?158.96:-99.07,z=20.23+j*7.97;
   if(Math.abs(z-61)<3.5||Math.abs(z-102)<4.5||Math.abs(z-170)<4)continue;
   tree(x,z,R(5.,8.47),j%2===1)
  }
  for(let z of [160,125,98,67,37,12])lamp(s*(z<100?17.27:z<140?24.81:15.72),z,4.89,-s*PI/2);
  for(let z of [165,131,92,59,26,-17,-62,-109,-144])if(!(s===1&&[26,-17].includes(z)))lamp(s*(z< -71?48:z<0?75:86),z,6.46,-s*PI/2,true);
  for(let z of [152,135,110,87,42,14])bench(s*(z<90?26.61:z<135?22.1:16.9),z,-s*PI/2);
  for(let z of [-126,-98,-71])lamp(s*30.65,z,5.73,-s*PI/2);
  for(let z of [-101,-87])bench(s*30.1,z,-s*PI/2);
  for(let x of [15,35,58,84,116,151])lamp(x*s,196.72,7.5,0,true);
  for(let x of [25,48,66])lamp(x*s,-57.41,6.32,0);
  for(let j=0;j<13;j++)tree(s*(28.46+j*8.32),192.55,R(6.4,10.3),j>6);
  for(let j=0;j<25;j++)tree(s*(4.28+j*9.),239+R(0.,4.),R(7.9,15.5),true);
  for(let z of [94.77,118.59])planter(s*25.16,z,2.05,5.41,true)
 }
 for(let x of [46.5,96.4])for(let j=0;j<4;j++)for(let side of [-1,1])tree(x+7+side*8.8,-151.68-j*8.47,R(4.32,6.07));
 for(let i=0;i<12;i++)tree(71.2+R(-7,7),-127.36+R(-4.6,43.9),R(6.7,9.98),i%3===0);
 for(let j=0;j<14;j++){
  let z=-207+j*9.68;tree(-34.17-.277*(z+207),z,R(3.49,5.15));
 }
 for(let i=0;i<3;i++)for(let j=0;j<15;j++)tree(177.29+j*8.32,-201+i*50.38+R(3.,8.),R(6.23,8.45),true);
 for(let j=0;j<96;j++)tree(R(280,354),R(-81,192),R(6.52,13.63),true);
 for(let j=0;j<123;j++)tree(R(-365,-244),R(-205,108),R(7.11,14.3),true);
 for(let k=0;k<104;k++)tree(R(-280,320),R(245,310),R(6.66,17.32),true);
 roadSign(-13.65,176.8,'沈北路');roadSign(16.81,140.91,'教学区');roadSign(-30.51,108.62,'运动场');
 roadSign(-69.94,-44.31,'田径场');roadSign(45.5,-149.27,'学生公寓',PI);
 roadSign(-88,51.09,'体育馆',PI/2);roadSign(98.33,59.22,'中加班',-.79)
}
function alongBank(){
 const dz=x=>Math.max(-x-70,0)*.216-Math.max(x-75,0)*.133;
 function band(z,w,color){
  tracePath([[-398,z+dz(-398)],[-70,z],[75,z],[398,z+dz(398)]],w,color)
 }
 band(-245,13.76,'#a19588');band(-245,11.37,'#61616a');band(-245,.153,'#e1b877');
 for(let z of [-250,-240,-258,-264])band(z,.17,'#e0c7ac');
 band(-260.94,11.64,'#80766a');band(-265.46,.58,'#b1a49b');band(-255.99,.39,'#ad9d95');
 band(-310.49,6.75,'#786f67');band(-329,6.88,'#706e6c');
 area(50,-232,8.53,27.12,'#888284');area(50,-253.3,6.61,6.86,'#857971');
 area(50,-321,5.41,28.66,'#877661');area(50,-341,30,13,'#899078');
 for(let x=44;x<57;x+=1.37)area(x,-245,.583,10.15,'#b8b0a2');
 for(let x=-236;x<312;x+=4.236){
  let z=-234+dz(x),b=x+4.236,v=-234+dz(b),w=4.236;
  if(x<40||x>=55){
   box(x,1,z,.299,2.05,.314,gray);
   for(let y of [.24,1.79])pole(x,y,z,b,y,v,.051,metal);
   for(let k=0;k<12;k++)box(x+k*w/12,.947,z+(v-z)*k/12,.048,1.83,.048,steel);
   barrier(x+2.12,(z+v)*.5,4.27,.39+Math.abs(v-z))
  }
  if(x> -184&&x<224&&(b<47||x>53)){
   let u=-266.17+dz(x),t=-266.17+dz(b);
   for(let h of [.322,.61,1.1])pole(x,h,u,b,h,t,.047,0x9f9388);
   for(let f of [0,.5])pole(x+w*f,0,u+(t-u)*f,x+w*f,1.11,u+(t-u)*f,.078,steel)
  }
 }
 for(let i=0;i<120;i++){
  let x=-380+i*6.46;
  if(Math.abs(x-50)>7){
   tree(x,-253.5+dz(x)+R(-.96,.7),R(6.25,11.65),i%3!==0);
   tree(x,-237+dz(x)+R(-1.35,.81),R(7.1,12.23),true);
   tree(x,-317.9+dz(x)+R(-3.31,2.53),R(6.81,12.21),true)
  }
 }
 for(let x=-221;x<285;x+=18.8)if(Math.abs(x-50)>8){
  lamp(x,-254.51+dz(x),5.25,PI);bench(x+3.24,-254.41+dz(x+3.24),PI);
  if(x<-26||x>67)bench(x+10.,-263.92+dz(x+10),PI);
  if(x<128&&x>-96)lamp(x,-314.9+dz(x),5.02,0)
 }
 for(let x=-290;x<=321;x+=6.2){
  if(Math.abs(x-50)<17)continue;
  for(let j=0;j<3;j++)tree(x+R(-2.7,2.33),-340-j*10+dz(x)+R(-4,4),R(7.,16.09),true)
 }
 for(let x of [43.65,56.35]){
  box(x,1.56,-233.76,1.382,3.12,1.34,ivory);barrier(x,-233.76,1.42,1.34);
  box(x,3.18,-233.76,1.51,.22,1.56,slate)
 }
 roadSign(44.72,-230.3,'蒲河岸');roadSign(61.33,-255.2,'滨河路',PI);
 bridge()
}
function landscape(){
 yard();eastGround();alongBank();gate();teaching();wing(-1);wing(1);athletics();arcHall();northWings();skyline();planted();canada();campusLife();
 baseMap.needsUpdate=true;flush()
}
const breezeGeo=new T.BufferGeometry(),air=[];
for(let j=0;j<4220;j++)air.push(R(-146.,146.),R(0.,15.),R(-337.,195.));
breezeGeo.setAttribute('position',new T.Float32BufferAttribute(air,3));
const breeze=G?new T.Object3D():new T.Points(breezeGeo,new T.ShaderMaterial({
 uniforms:{t:clockU},transparent:true,depthWrite:false,vertexShader:`uniform float t;varying float strength;void main(){vec3 p=position;float r=fract(p.z*22.5332);p.y=mod(position.y-t*(.4+.52*r),15.);p.x+=sin(p.y+t*.59+r*3.)*1.16;vec4 mv=modelViewMatrix*vec4(p,1.);
 strength=smoothstep(0.,.9,p.y)*(1.-smoothstep(13.,15.,p.y))*(1.-smoothstep(9.,51.,length(mv.xyz)))*(.46+.37*sin(t*3.+r*53.));
 gl_Position=projectionMatrix*mv;gl_PointSize=clamp(51./max(.1,-mv.z),1.,12.);}`,
 fragmentShader:`varying float strength;void main(){vec2 d=gl_PointCoord-.5;if(length(d)> .424||abs(d.y+d.x*.38)>.24)discard;gl_FragColor=vec4(.97,.688,.286,strength);}`}));scene.add(breeze);



// The navigation chart comes from the same scene graph as the walking view.
// Orthographic north-up camera, one scale on both axes.
const campusMapView={W:1152,H:1152,X:x=>(x+249)*2,Y:z=>(z+342)*2};
function makePlanImage(){
 const {W,H,X,Y}=campusMapView;
 const topView=new T.OrthographicCamera(-288,288,288,-288,.1,600);
 topView.position.set(39,225,-54);topView.up.set(0,0,-1);topView.lookAt(39,0,-54);
 const output=canvas(W,H),c=output.getContext('2d');
 const rtMap=new T.WebGLRenderTarget(W,H,{minFilter:T.LinearFilter,magFilter:T.LinearFilter});
 rtMap.texture.colorSpace=T.SRGBColorSpace;
 const prevRT=renderer.getRenderTarget(),prevFlurry=flurry.visible,prevAir=breeze.visible,prevFog=scene.fog,prevSnow=snowy,prevDay=day,screen=ground.material.uniforms.size.value.clone();
 const px=new Uint8Array(4*W*H);
 try{
  day=true;snowy=false;skyChange();scene.fog=null;breeze.visible=false;flurry.visible=false;
  ground.material.uniforms.size.value.set(W,H);
  renderer.setRenderTarget(rtMap);renderer.render(scene,topView);
  renderer.readRenderTargetPixels(rtMap,0,0,W,H,px)
 }finally{
  renderer.setRenderTarget(prevRT);rtMap.dispose();snowy=prevSnow;day=prevDay;scene.fog=prevFog;skyChange();breeze.visible=prevAir;flurry.visible=prevFlurry;
  ground.material.uniforms.size.value.copy(screen)
 }
 const img=c.createImageData(W,H);
 for(let j=0;j<H;j++)img.data.set(px.subarray(j*4*W,(j+1)*4*W),(H-1-j)*W*4);
 c.putImageData(img,0,0);
 c.fillStyle='rgba(11,33,45,.29)';c.fillRect(0,0,W,H);
 let shade=c.createRadialGradient(W*.48,H*.53,220,W*.48,H*.53,709);
 shade.addColorStop(0,'#0a213001');shade.addColorStop(1,'#0d213b73');c.fillStyle=shade;c.fillRect(0,0,W,H);
 c.lineJoin='round';c.textAlign='center';c.textBaseline='middle';
 const secondary=(x,z,word,sz=23)=>{
  c.font='600 '+sz+'px "Microsoft YaHei",sans-serif';c.lineWidth=5;c.strokeStyle='#10253799';c.strokeText(word,X(x),Y(z));c.fillStyle='#e8f1ee';c.fillText(word,X(x),Y(z))
 };
 secondary(-81,-287,'蒲    河',27);secondary(-139,215,'沈 北 路',23);
 secondary(-175,69,'体育馆');secondary(-159,-17,'篮球场');
 c.save();c.translate(1068,91);c.fillStyle='#0e2737dd';c.beginPath();c.arc(0,0,53,0,TAU);c.fill();
 c.fillStyle='white';c.font='bold 22px Georgia';c.fillText('N',0,-29);
 c.beginPath();c.moveTo(0,-12);c.lineTo(-17,30);c.lineTo(0,20);c.lineTo(17,30);c.fill();c.restore();
 c.strokeStyle='#fff';c.lineWidth=3;c.beginPath();c.moveTo(987,1098);c.lineTo(987,1107);c.lineTo(1087,1107);c.lineTo(1087,1098);c.stroke();
 c.fillStyle='#fff';c.font='22px Arial';c.fillText('50 m',1037,1081);
 return output
}
function drawPlan(canvas,player,places){
 const {W,H,X,Y}=campusMapView,c=canvas.getContext('2d'),flight=Number.isFinite(player.y);
 if(!drawPlan.base)drawPlan.base=makePlanImage();
 c.drawImage(drawPlan.base,0,0,W,H);
 const hits=canvas._hits=[];
 c.lineJoin=c.lineCap='round';c.textBaseline='middle';
 function dot(x,y,r,col){c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,TAU);c.fill()}
 // The dot marks the structure; numbers travel with the label.
 let marks=[
  [0,184,42,181],[0,-9,-26,26],[-97,-146,-154,-111],[-3,-90,-28,-71],
  [50,-288,92,-290],[110,38,134,51],[59,-179,91,-201],[23.2,-150,9,-175],[125,-106,150,-86]
 ];
 const px=X(player.x),py=Y(player.z);
 for(let i=0;i<marks.length;i++){
  let [x,z,u,v]=marks[i],name=i===0&&flight?'校园全景':places[i].name;
  let ox=X(x),oy=Y(z),tx=X(u),ty=Y(v);
  c.font='600 29px "Microsoft YaHei",sans-serif';
  const wid=c.measureText(name).width+84;
  let left=tx<ox?tx-wid+32:tx-28;
  left=clamp(left,12,W-wid-12);
  const hot=(flight?aerial:places).some((p,k)=>k===i&&Math.hypot(p.x-player.x,p.z-player.z)<6.1);
  c.strokeStyle='#102435e8';c.lineWidth=7;c.beginPath();c.moveTo(ox,oy);c.lineTo(tx,ty);c.stroke();c.strokeStyle='#ffdd9f';c.lineWidth=3;c.stroke();
  dot(ox,oy,7,'#112332');dot(ox,oy,4.5,'#ffdfa9');
  c.beginPath();c.roundRect(left,ty-27,wid,54,15);
  c.fillStyle=hot?'#144659':'#10263be9';c.fill();
  c.strokeStyle=hot?'#95f3ff':'#e2ebef77';c.lineWidth=hot?3:1.55;c.stroke();
  dot(left+27,ty,19,hot?'#94eff7':'#ffdc9f');c.fillStyle='#112c40';c.font='bold 26px Georgia';c.textAlign='center';c.fillText(i+1,left+27,ty+.4);
  c.textAlign='left';c.font='600 29px "Microsoft YaHei",sans-serif';c.fillStyle='#fcf6e8';c.fillText(name,left+57,ty+1);
  hits.push({left,top:ty-28,wid,ox,oy,x:X(places[i].x),y:Y(places[i].z)})
 }
 const ex=clamp(px,24,W-24),ey=clamp(py,24,H-24);
 c.save();c.translate(ex,ey);c.rotate(px!==ex||py!==ey?Math.atan2(py-ey,px-ex)+PI/2:-player.yaw);
 let grad=c.createLinearGradient(0,-95,0,0);grad.addColorStop(0,'#73efff03');grad.addColorStop(1,'#5eeaffd6');
 c.beginPath();c.moveTo(0,0);c.arc(0,0,93,-2.154,-.988);c.fillStyle=grad;c.fill();
 dot(0,0,19,'#0a273be8');dot(0,0,15,'#72e3f9');
 c.beginPath();c.moveTo(0,-24);c.lineTo(-12,11);c.lineTo(0,5);c.lineTo(12,11);c.closePath();c.fillStyle='white';c.fill();c.restore();
}
function pickPlace(canvas,places,event){
 const b=canvas.getBoundingClientRect(),x=(event.clientX-b.left)*canvas.width/b.width,y=(event.clientY-b.top)*canvas.height/b.height;
 if(!canvas._hits)return -1;
 const line=canvas._hits.findIndex(p=>x>p.left-5&&x<p.left+p.wid+5&&y>p.top-4&&y<p.top+60);
 if(line>=0)return line;
 let nearest=-1,d=37;
 canvas._hits.forEach((p,i)=>{const v=Math.min(Math.hypot(x-p.ox,y-p.oy),Math.hypot(x-p.x,y-p.y));if(v<d){d=v;nearest=i}});
 return nearest
}

const places=[
 {name:'校门',x:2.45,z:202.5,yaw:.006,pitch:.125},
 {name:'教学楼',x:0,z:46,yaw:0,pitch:.19},
 {name:'操场',x:-70.34,z:-98.48,yaw:-.234,pitch:.09},
 {name:'北广场',x:1,z:-99,yaw:Math.PI,pitch:.143},
 {name:'蒲河桥',x:50,z:-261.3,yaw:0,pitch:.186},
 {name:'中加班',x:73.42,z:-30.63,yaw:-2.384,pitch:.115},
 {name:'宿舍楼',x:31.73,z:-132.87,yaw:0,pitch:.286},
 {name:'小卖部',x:23.2,z:-140.45,yaw:0,pitch:.091},
 {name:'餐饮中心',x:71,z:-67.56,yaw:-.967,pitch:.146}];
// Flight positions followed by the point each camera looks at, in metres.
const aerial=[
 [14,225,360,14,0,26],[-57,102,191,0,4,37],[-137,138,52,-99,0,-147],
 [0,93,-216,0,6,-47],[140,94,-173,38,0,-273],
 [13,54,69,120,3,21],[54,87,-51,75,3,-181],[11,32,-102,25,3,-150],[22,62,-54,122,4,-106]
].map(([x,y,z,tx,ty,tz],i)=>({
 name:i===0?'校园全景':places[i].name,x,y,z,
 yaw:Math.atan2(x-tx,z-tz),pitch:Math.atan2(ty-y,Math.hypot(x-tx,z-tz))
}));
// A second controller can own this exact landscape without installing tour inputs.
if(mode){
 textureLoad.onError=mode.error;
 textureLoad.onLoad=()=>{
  if(mode.failed)return;
  if(mode.scene)mode.scene('textures');
  requestAnimationFrame(()=>{
  if(mode.failed)return;
  const finish=()=>{
   if(mode.failed)return;
   try{
    if(mode.scene)mode.scene('build');
    if(G&&skyTex.image&&sky.userData.paint)sky.userData.paint(skyTex.image);
    landscape();day=false;skyChange();breeze.visible=false;
    scene.fog.density=.0064;
    if(mode.scene)mode.scene('built');
    mode.ready({scene,cam,renderer,solids,stages,riverBank,section,draw,resize,flurry,
      surfaces:markSurfaces,
      trunks:{batches:trunkBatches,meshes:treeMeshes,barriers:treeBarriers}})
   }catch(error){mode.error(error)}
  };
  // WebGPU: wait for the renderer/device, then build the staged set.
  if(G)gpuInit.then(finish,error=>{if(!mode.failed)mode.error(error)});else finish();
 });
 };
 return
}
const you={...places[5]},keys=new Set(),sfx=makeSound(),view=$('view'),hint=$('enter');
let vx=0,vz=0,vy=0,gait=0,nextStep=0,head=1.69,seated=null,near=null,enabled=false,started=false,timer,hideTimer,drag=null,joy=null,stickX=0,stickY=0,hidden=false;
let approach=null,approachDx=0,approachDz=0,groundPose=null,trip=null,zone='',prevHint='',swing=0;
day=true;
function note(text){$('note').textContent=text;$('note').classList.add('on');clearTimeout(timer);timer=setTimeout(()=>$('note').classList.remove('on'),1900)}
function hideGuide(){if(!started){started=true;hideTimer=setTimeout(()=>$('guide').classList.add('fade'),1650)}}
function mute(v){enabled=v;sfx.enable(enabled);$('waves').setAttribute('d',enabled?'M16 8q3 4 0 8m3-11q5 7 0 14':'m17 10 4 4m0-4-4 4');$('sound').classList.toggle('lit',enabled);$('sound').setAttribute('aria-pressed',String(enabled))}
function unlock(){if(document.pointerLockElement)document.exitPointerLock()}
function cancel(){
 keys.clear();vx=vz=vy=0;drag=joy=null;stickX=stickY=0;
 $('stick').firstElementChild.style.transform='none'
}
function guide(){
 clearTimeout(hideTimer);$('guide').classList.remove('fade');started=false
}
function refreshMap(){
 drawPlan($('plan'),you,places);
 $('mapInfo').textContent=touchScreen?(drone?'点选航拍机位':'点选地标直达'):(drone?'航拍视角 · 按 1–9 切换':'点选地标或按 1–9 直达');
 Array.from($('choices').children).slice(0,9).forEach((b,i)=>{const p=(drone?aerial:places)[i];b.classList.toggle('on',Math.hypot(you.x-p.x,you.z-p.z)<5)});
 $('choices').firstElementChild.lastElementChild.textContent=drone?'校园全景':'校门'
}
function counter(on){
 $('counter').hidden=!on;cancel();if(on){unlock();$('counterExit').focus()}else view.focus()
}
const goodies=['冰镇汽水','纯牛奶','冰红茶','薯片','中性笔'];
function takeItem(i){
 counter(false);note('已放进书包　·　'+goodies[i]);$('bag').hidden=false;$('bagText').textContent=goodies[i];
 clearTimeout(takeItem.timer);takeItem.timer=setTimeout(()=>$('bag').hidden=true,4700)
}
$('counterExit').onclick=()=>counter(false);
$('counter').onclick=e=>{if(e.target===$('counter'))counter(false)};
document.querySelectorAll('#goods button').forEach((b,i)=>b.onclick=()=>takeItem(i));
function mapToggle(on){
 endTrip();cancel();$('map').hidden=!on;
 if(on){unlock();refreshMap();$('close').focus()}else view.focus()
}
function setLight(){
 skyChange();
 const label=day?'切换到黄昏':'切换到白天';
 $('time').title=label+'（T）';$('time').setAttribute('aria-label',label);
 $('time').setAttribute('aria-pressed',String(!day));document.body.classList.toggle('dusk',!day)
}
function changeTime(){day=!day;setLight();note(day?'白天':'黄昏')}

function toggleWeather(){
 snowy=!snowy;setLight();drawPlan.base=null;
 note(snowy?'冬日 · 飘雪':'无雪天气')
}
$('weather').onclick=toggleWeather;
function walkToClass(dt){
 approach=Math.min(1,approach+dt/16.8);
 const t=approach,r=.086;
 const u=t<r?t*t/(2*r*(1-r)):t>1-r?1-(1-t)**2/(2*r*(1-r)):(t-.5*r)/(1-r);
 // Only translate along the footpath. The player controls where to look.
 const p=stepsToSchool.getPointAt(u);
 you.x=p.x+approachDx*(1-u);you.z=p.z+approachDz*(1-u);
 if(t>=1){approach=null;note('已到中加班门厅 · 按 0 进入双语教室')}
}

function changeMode(flying){
 if(drone===flying)return;
 endTrip();cancel();
 if(flying){
  groundPose={pose:{...you},seated,head,swing};
  seated=near=null;swing=0;Object.assign(you,aerial[0])
 }else{
  delete you.y;Object.assign(you,groundPose.pose);
  seated=groundPose.seated;head=groundPose.head;swing=groundPose.swing;groundPose=null
 }
 drone=flying;
 document.body.classList.toggle('flying',drone);
 const label=drone?'返回步行':'切换无人机';
 $('flight').title=label+'（G）';$('flight').setAttribute('aria-label',label);
 $('flight').setAttribute('aria-pressed',String(drone));
 setLight();guide();zone='';renderHint();
 if(!$('map').hidden)refreshMap()
}
function toggleFlight(){
 changeMode(!drone);note(drone?'无人机 · 1–9 切换机位':'已回到步行位置')
}
function insideClass(){
 changeMode(false);mapToggle(false);
 Object.assign(you,{name:'双语教室',x:113.03,z:22.22,yaw:-PI/2,pitch:-.023});
 seated=near=null;head=1.69;swing=0;nextStep=0;mirrorFrame=0;renderHint();hideGuide();note('中加班 · 双语教室')
}
$('classroom').onclick=insideClass;
function go(i){
 mapToggle(false);const p=(drone?aerial:places)[i];Object.assign(you,p);
 seated=near=null;head=1.69;swing=0;nextStep=0;mirrorFrame=0;
 renderHint();hideGuide();note(drone?'航拍 · '+p.name:p.name)
}
function resetPose(){if(seated){Object.assign(you,seated);seated=null}}
function interact(){if(drone)return;endTrip();if(seated){resetPose();return}if(!near)return;
 if(near==='walkIn'){
  approachDx=you.x-places[5].x;approachDz=you.z-places[5].z;
  approach=0;cancel();hideGuide();near=null;renderHint();return}
 if(near==='shop'){counter(true);return}
 if(near==='bell'){if(!enabled)mute(true);sfx.bell();note('放学铃响了');return}
 seated={x:you.x,z:you.z,yaw:you.yaw,pitch:you.pitch};you.x=near.x;you.z=near.z;you.pitch=.081;you.yaw=near.a+PI;cancel()}
function shot(){draw(performance.now()*.001);view.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob);let a=document.createElement('a');a.href=url;a.download='沈阳二中北校-'+$('where').textContent.split('·').pop().trim()+'-'+Date.now()+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),8000);note('已拍下当前风景')},'image/png')}
async function fullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{note('可按 F11 进入全屏')}}
$('nav').onclick=()=>mapToggle(true);$('close').onclick=()=>mapToggle(false);$('sound').onclick=()=>mute(!enabled);$('full').onclick=fullscreen;$('snap').onclick=shot;hint.onclick=interact;
$('map').onclick=e=>{if(e.target===$('map'))mapToggle(false)};
$('plan').onclick=e=>{const i=pickPlace($('plan'),places,e);if(i>=0)go(i)};
$('plan').onpointermove=e=>$('plan').style.cursor=(pickPlace($('plan'),places,e)>=0?'pointer':'auto');
$('flight').onclick=toggleFlight;$('time').onclick=changeTime;
places.forEach((p,i)=>{
 const b=document.createElement('button');
 b.innerHTML='<b>0'+(i+1)+'</b><span>'+p.name+'</span>';b.onclick=()=>go(i);$('choices').appendChild(b)
});
$('choices').appendChild($('classroom'));
const motionKeys=['KeyW','KeyS','KeyD','KeyA','ArrowLeft','ArrowRight','ArrowDown','ArrowUp'];
document.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.altKey||e.metaKey)return;
 const k=e.code,motion=motionKeys.includes(k)||drone&&(k==='KeyQ'||k==='KeyE');
 if(motion&&$('map').hidden)e.preventDefault();
 if(e.repeat)return;
 if(!$('counter').hidden){
  if(/^(Digit|Numpad)[1-5]$/.test(k))takeItem(Number(k.slice(-1))-1);
  else if(k==='KeyE'||k==='Escape'||motion)counter(false);
  return
 }
 if(k==='KeyB'){if(trip!==null)endTrip();else startTrip();return}
 if((motion&&(!k.startsWith('Arrow')||trip!==null))||k==='Escape'||k==='KeyH')endTrip();
 if(k==='KeyM'||k==='Escape'&&!$('map').hidden){mapToggle($('map').hidden);return}
 if(/^(Digit|Numpad)[1-9]$/.test(k)){go(Number(k.slice(-1))-1);return}
 if(k==='Digit0'||k==='Numpad0'){insideClass();return}
 if(k==='KeyG'){toggleFlight();return}
 if(!$('map').hidden)return;
 if(k==='KeyT')changeTime();
 else if(k==='KeyN')toggleWeather();
 else if(k==='KeyV')mute(!enabled);
 else if(k==='KeyR')go(0);
 else if(k==='KeyP')shot();
 else if(k==='KeyE'&&!drone)interact();
 else if(k==='KeyF')fullscreen();
 else if(k==='KeyH'){hidden=!hidden;document.body.classList.toggle('clean',hidden);if(!hidden)guide()}
 else if(k==='KeyL'){low=!low;density=low?.7:1;resize();note(low?'流畅画质':'标准画质')}
 else if(motion||k==='ShiftLeft'||k==='ShiftRight'){
  keys.add(k);if(motion)hideGuide()
 }
});
document.addEventListener('keyup',e=>keys.delete(e.code));window.addEventListener('blur',cancel);
document.addEventListener('visibilitychange',()=>{cancel();if(enabled)sfx.enable(!document.hidden)});
view.ondblclick=()=>{if(document.pointerLockElement)return;try{let p=view.requestPointerLock();if(p&&p.catch)p.catch(()=>note('按住鼠标拖动即可环视'))}catch{note('按住鼠标拖动即可环视')}};
view.onpointerdown=e=>{if(trip!==null)endTrip();if(document.pointerLockElement)return;if(e.button!==0||drag)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY};view.setPointerCapture(e.pointerId)};
view.onlostpointercapture=()=>drag=null;view.onpointerup=()=>drag=null;view.onpointercancel=()=>drag=null;
function look(x,y,s){if(trip!==null)endTrip();you.yaw-=x*s;you.pitch=clamp(you.pitch-y*s,drone?-1.559:-1.38,1.406);hideGuide()}
view.onpointermove=e=>{if(!drag||drag.id!==e.pointerId||document.pointerLockElement)return;look(e.clientX-drag.x,e.clientY-drag.y,e.pointerType==='touch'?.0052:.00385);drag.x=e.clientX;drag.y=e.clientY};
document.addEventListener('mousemove',e=>{if(document.pointerLockElement===view&&(e.movementX||e.movementY))look(e.movementX,e.movementY,.00243)});
document.addEventListener('pointerlockchange',()=>{drag=null;if(document.pointerLockElement)note('按 Esc 释放鼠标')});
const stick=$('stick');
function steer(e){if(joy!==e.pointerId)return;let b=stick.getBoundingClientRect(),x=e.clientX-b.left-54,y=e.clientY-b.top-54;const d=Math.max(34,Math.hypot(x,y));stickX=x/d;stickY=-y/d;stick.firstElementChild.style.transform='translate('+stickX*34+'px,'+-stickY*34+'px)'}
stick.onpointerdown=e=>{endTrip();joy=e.pointerId;stick.setPointerCapture(joy);steer(e)};stick.onpointermove=steer;stick.onlostpointercapture=()=>{joy=null;stickX=stickY=0;stick.firstElementChild.style.transform='none'};
for(const [id,key] of [['up','KeyE'],['down','KeyQ']]){
 const b=$(id);
 b.onpointerdown=e=>{if(drone){b.setPointerCapture(e.pointerId);keys.add(key)}};
 b.onpointercancel=b.onpointerup=b.onlostpointercapture=()=>keys.delete(key)
}
function riverBank(x,z){return z-Math.max(-x-70,0)*.216+Math.max(x-75,0)*.133}
function fieldAt(x,z){
 const c=Math.cos(.235),s=Math.sin(.235);
 return {x:c*(x+97)+s*(z+146),z:c*(z+146)-s*(x+97)}
}
function section(x,z){
 const bank=riverBank(x,z),field=fieldAt(x,z);
 if(bank< -249)return Math.abs(x-50)<5&&bank< -259&&bank> -315?'蒲河桥':'蒲河岸';
 if(bank< -235)return '滨河路';
 if(z>165)return '校门';
 if(field.x> -59&&field.x<50&&Math.abs(field.z)<85)return '操场';
 if(x>=17.62&&x<=28.72&&z>=-155.55&&z<=-139.99)return '小卖部';
 if(x>=28.72&&x<45&&z>=-172&&z< -141)return '男生宿舍';
 if(x>8&&x<161&&z< -131&&z>=-222)return '宿舍楼';
 if(x>67&&x<165&&z>=-130&&z< -59)return '餐饮中心';
 if(x>112.5&&x<125.1&&z>15.27&&z<29.55)return '中加班 · 双语教室';
 if(x>110.41&&x<125.1&&z>4&&z<42)return '中加班 · 门厅';
 if(x>70&&x<109.8&&z>=-33&&z<51)return '中加楼门前';
 if(x>84&&x<164&&z>-11&&z<58)return '中加班';
 if(x>170)return '校园东侧';
 if(z< -142)return '林荫道';
 if(x< -116&&z>36&&z<101)return '体育馆';
 if(x< -109&&z> -77&&z<52||x>174&&x<257&&z> -82&&z< -8)return '篮球场';
 if(Math.abs(x)<38&&z< -52)return '北广场';
 if(x>87)return '东区';
 if(Math.abs(x)<69&&z> -29&&z<88)return '教学楼';
 return Math.abs(x)<33&&z>=88?'校前广场':'林荫道'
}
function move(x,z){
 const r=.347;
 x=clamp(x,-227,310);z=clamp(z,-353,215);
 for(let a of solids){
  if(x>a[0]-r&&x<a[2]+r&&z>a[1]-r&&z<a[3]+r){
   if(you.x<=a[0]-r+.00002)x=a[0]-r;
   else if(you.x>=a[2]+r-.00002)x=a[2]+r;
   else if(you.z<=a[1]-r+.00002)z=a[1]-r;
   else if(you.z>=a[3]+r-.00002)z=a[3]+r;
   else {x=you.x;z=you.z}
  }
 }
 const bank=riverBank(x,z);
 if(bank< -266.03&&bank> -307.95&&(x<48.33||x>51.67)){
  const oldBank=riverBank(you.x,you.z);
  if(you.x>=48.33&&you.x<=51.67&&oldBank<=-266.03&&oldBank>=-307.95){
   x=clamp(x,48.33,51.67)
  }else{
   z+=(bank< -286.99?-307.951:-266.029)-bank
  }
 }
 you.x=x;you.z=z
}
function startTrip(){
 changeMode(false);unlock();mapToggle(false);seated=near=null;
 clearTimeout(timer);$('note').classList.remove('on');
 trip=0;document.body.classList.add('clean');$('guide').classList.add('fade');started=true;
 riverWalk(0);head=1.69;swing=0;nextStep=1;mirrorFrame=0
}
function endTrip(){approach=null;if(trip===null)return;trip=null;document.body.classList.toggle('clean',hidden)}
$('walk').onclick=startTrip;
function riverWalk(s){
 const S=(lo,hi)=>{const k=clamp((s-lo)/(hi-lo),0,1);return k*k*(3-2*k)};
 // Ease to a stop at the water, turn to face the bridge, then resume walking.
 function glide(t,d,r){
  t=clamp(t,0,d);
  if(t<r)return t*t/(2*r*(d-r));
  if(t>d-r)return 1-(d-t)**2/(2*r*(d-r));
  return (t-r/2)/(d-r)
 }
 you.x=36-50*glide(s,25,2.34)+12*glide(s-25,8,1.91);
 you.z=-256.64-.236*(1-Math.cos(.518*s))*(1-S(12,21))-7.36*S(14.35,25.14)+.3*S(26.6,33);
 you.yaw=1.58+.384*S(1.1,6.7)-.704*S(7,13.6)+.346*S(13.8,16.2)-1.86*S(16.6,24.1)-1.256*S(24.2,29.4)+.236*S(30,33);
 you.pitch=.071+.318*S(.74,5.53)-.352*S(5.84,10.17)+.285*S(10.6,15.5)-.29*S(15.6,20.8)-.227*S(20.91,23.98)+.297*S(24.2,29.24)-.094*S(29.66,33)
}
function renderHint(){
 const msg=drone?'':seated?'站起来':near==='walkIn'?'步行到中加楼门厅':near==='shop'?'选购零食和文具':near==='bell'?'听放学铃':near?'坐下歇一会儿':'';
 if(msg!==prevHint){hint.classList.toggle('trail',near==='walkIn');hint.innerHTML=msg?'<kbd>E</kbd> '+msg:'';hint.classList.toggle('on',!!msg);prevHint=msg}
}
function showLocation(name){
 if(name!==zone){zone=name;$('where').textContent=(drone?'航拍 · ':'沈北新区 · ')+name}
}
// Clear the five tall buildings west of the athletics field even during low passes.
function minimumAltitude(x,z){
 let d=75;
 if(x< -95&&z< -10)for(let i=0;i<5;i++)d=Math.min(d,Math.hypot(x+168+i*8.05,z+190-i*31.16));
 const t=clamp((75-d)/55,0,1);
 return 32+1*t*t*(3-2*t)
}
function update(dt){
 const held=k=>keys.has(k)?1:0;
 you.yaw+=(held('ArrowLeft')-held('ArrowRight'))*dt*(drone?1.05:1.56);
 you.pitch=clamp(you.pitch+dt*(held('ArrowUp')-held('ArrowDown'))*(drone?.77:1.052),drone?-1.559:-1.38,1.406);
 const f=held('KeyW')-held('KeyS')+stickY,l=held('KeyD')-held('KeyA')+stickX;
 const run=held('ShiftLeft')||held('ShiftRight')||joy!==null&&Math.hypot(stickX,stickY)>.92;
 if((f||l)&&seated)resetPose();
 const speed=drone?(run?62:24):(run?9.36:4.26);
 const stride=speed/Math.max(1,Math.hypot(f,l)),a=you.yaw,alpha=1-Math.exp(-(drone?6.6:15)*dt);
 vx+=((Math.cos(a)*l-Math.sin(a)*f)*stride-vx)*alpha;
 vz+=((-Math.sin(a)*l-Math.cos(a)*f)*stride-vz)*alpha;
 if(drone){
  breeze.visible=!snowy;flurry.visible=false;
  vy+=((held('KeyE')-held('KeyQ'))*speed*.64-vy)*alpha;
  you.x=clamp(you.x+vx*dt,-308,377);you.z=clamp(you.z+vz*dt,-391,398);
  const extent=Math.max(1,Math.hypot(you.x,you.z)/455);
  you.x/=extent;you.z/=extent;
  you.y=clamp(you.y+vy*dt,minimumAltitude(you.x,you.z),260);
  cam.position.set(you.x,you.y,you.z);cam.rotation.set(you.pitch,you.yaw,0,'YXZ');
  showLocation(Math.round(you.y)+' 米');
  if(enabled)sfx.update(0,.08);
  return
 }
 const ox=you.x,oz=you.z;
 if(trip!==null){trip=Math.min(33,trip+dt);riverWalk(trip);if(trip>=33)endTrip()}
 if(approach!==null)walkToClass(dt);
 if(trip===null&&approach===null&&!seated&&(Math.abs(vx)+Math.abs(vz)>.002)){
  const sub=Math.ceil(Math.hypot(vx,vz)*dt/.16);
  for(let i=0;i<sub;i++)move(you.x+vx*dt/sub,you.z+vz*dt/sub)
 }
 const ds=Math.hypot(you.x-ox,you.z-oz),bank=riverBank(you.x,you.z);
 showLocation(section(you.x,you.z));
 const inside=zone.includes('双语教室')||zone.includes('门厅')||zone==='男生宿舍'||zone==='小卖部';
 breeze.visible=!snowy&&!inside;flurry.visible=snowy&&zone!=='男生宿舍'&&zone!=='小卖部';
 const onField=zone==='操场';
 gait+=ds/(run?2.29:1.64)*PI;nextStep-=ds;
 if(nextStep<0&&ds>.003){
  if(enabled){
   const p=fieldAt(you.x,you.z);
   const surface=onField?(Math.abs(p.x)<32&&Math.abs(p.z)<50?'grass':'track'):'pave';
   sfx.step(surface,!!run)
  }
  nextStep=run?2.22:1.68
 }
 if(enabled)sfx.update(clamp((57-Math.abs(bank+287))/36,0,1),onField?.17:zone==='校门'?.46:.78);
 // Both paths through the Sino-Canadian building use a level, unanimated camera.
 // Fade the ordinary gait outside the forecourt, away from the entrance route.
 const away=clamp(Math.max(63-you.x,you.x-164,-40-you.z,you.z-60,0)/9,0,1);
 swing+=(clamp(ds/(dt*4+.0001),0,1)-swing)*alpha;
 const bob=swing*away*away*(3-2*away);
 const bridgeLift=you.x>=48.33&&you.x<=51.67?.47*clamp(Math.min(-264.38-bank,bank+309.6)/1.65,0,1):0;
 head+=((seated?1.21:1.69+bridgeLift)-head)*(1-Math.exp(-7*dt));
 cam.position.set(you.x+Math.cos(you.yaw)*.019*Math.sin(gait)*bob,head+Math.sin(gait*2)*.023*bob,you.z);
 cam.rotation.set(you.pitch+Math.cos(gait*2)*bob*.0019,you.yaw,.0038*bob*Math.cos(gait),'YXZ');
 near=benches.find(p=>Math.hypot(p.x-you.x,p.z-you.z)<2.25);
 if(Math.hypot(you.x-campusCheckout.x,you.z-campusCheckout.z)<2.25&&you.z< -149.12)near='shop';
 if(!near&&approach===null&&Math.hypot(you.x-73.42,you.z+30.63)<1.2&&Math.abs(Math.sin((you.yaw+2.384)*.5))<.302)near='walkIn';
 if(!near&&Math.abs(you.x)<7&&you.z<=14&&you.z>=1)near='bell';
 renderHint()
}
let prev=0;
function loop(ms){const dt=Math.min(.119,(ms-prev)*.001);prev=ms;
 if(!document.hidden&&$('map').hidden&&$('counter').hidden){update(dt);draw(ms/1000)}
 requestAnimationFrame(loop)}
function start(){
 landscape();setLight();update(0);draw(0);requestAnimationFrame(ms=>{prev=ms;$('boot').classList.add('off');loop(ms)})
}

textureLoad.onError=()=>{unableToStart();$('loading').textContent='浏览器未能读取贴图，请更新微信或用系统浏览器打开。'};
textureLoad.onLoad=()=>{if(retryPage.hidden)requestAnimationFrame(start)};
const shareButton=$('copyLink');
let shareTimer;
shareButton.onclick=async()=>{
 const url=location.origin+location.pathname;
 try {
   await navigator.clipboard.writeText(url);
   shareButton.textContent='网址已复制';
 } catch {
   const field=$('manualLink');field.value=url;field.hidden=false;field.focus();field.select();
   shareButton.textContent='长按网址复制';
 }
 clearTimeout(shareTimer);
 shareTimer=setTimeout(()=>{shareButton.textContent='复制网址'},2400)
};
}


