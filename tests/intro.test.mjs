import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

function loadIntro() {
  const R = { tuning: { eye: 1.65, fov: 68 } };
  const context = { window: { Rime: R }, RimeGPU: null, console };
  vm.runInNewContext(read('src/rime/intro.js'), context, { filename: 'intro.js' });
  return R.Intro;
}

const Intro = loadIntro();
const close = (a, b, eps = 1e-4) => Math.abs(a - b) <= eps;

test('four-shot prologue has four one-sentence captions matched to their shots', () => {
  assert.equal(Intro.SHOTS.length, 4);
  const keywords = [
    ['2027', '元旦前夕', '雪夜', '沈阳二中'],
    ['丧尸病毒', '感染者', '主路'],
    ['北广场', '幸存者', '坚守'],
    ['探照灯', '搜救直升机']
  ];
  Intro.SHOTS.forEach((shot, i) => {
    assert.match(shot.copy, /^[^。！？]+。$/, `shot ${i} should be one concise sentence`);
    for (const word of keywords[i]) assert.ok(shot.copy.includes(word), `shot ${i} missing ${word}`);
    assert.ok(shot.duration > 2);
  });
  assert.ok(close(Intro.TOTAL, Intro.SHOTS.reduce((n, s) => n + s.duration, 0), 1e-9));
  assert.equal(Intro.shotAt(0), 0);
  assert.equal(Intro.shotAt(Intro.SHOT_START[1] + 0.01), 1);
  assert.equal(Intro.shotAt(Intro.SHOT_START[2] + 0.01), 2);
  assert.equal(Intro.shotAt(Intro.SHOT_START[3] + 0.01), 3);
});

test('camera path uses scene landmarks, starts clear, ends at playable spawn orientation', () => {
  const first = Intro.sampleShot(0, 0);
  assert.ok(first.position[1] >= 40 && first.position[2] >= 190, 'panorama starts above the south boundary');
  assert.ok(first.position[2] > Intro.LANDMARKS.gate.z, 'panorama starts outside the gate boundary');

  for (let i = 0; i <= 40; i++) {
    const p = Intro.sampleShot(1, i / 40).position;
    assert.ok(p[1] > 1.0 && p[1] < 1.8, 'low tracking shot stays low');
    assert.ok(p[0] > -28 && p[0] < 28 && p[2] > -129 && p[2] < -68, 'low shot stays in the open north plaza');
    assert.ok(Math.abs(p[0]) < Intro.LANDMARKS.lamps.x - 2, 'low shot clears the avenue lamp columns');
  }

  const holdEnd = Intro.sampleShot(2, 1);
  assert.ok(close(holdEnd.position[0], Intro.SPAWN.x));
  assert.ok(close(holdEnd.position[1], Intro.EYE));
  assert.ok(close(holdEnd.position[2], Intro.SPAWN.z));
  assert.ok(close(holdEnd.target[0], 0) && close(holdEnd.target[1], Intro.EYE) && close(holdEnd.target[2], -95));

  for (let i = 0; i <= 30; i++) {
    const s = Intro.sampleShot(3, i / 30);
    assert.ok(close(s.position[0], Intro.SPAWN.x) && close(s.position[1], Intro.EYE) && close(s.position[2], Intro.SPAWN.z));
  }
  const rescueEnd = Intro.sampleShot(3, 1);
  assert.ok(close(rescueEnd.target[0], 0) && close(rescueEnd.target[1], Intro.EYE) && close(rescueEnd.target[2], -95));
  assert.ok(close(rescueEnd.fov, 68));

  const mid = Intro.sampleShot(3, .45);
  const heli = Intro.sampleHeliShot(.45);
  assert.ok(close(mid.target[0], heli[0]) && close(mid.target[1], heli[1]) && close(mid.target[2], heli[2]));
  assert.ok(heli[1] > 28 && heli[2] < -130, 'search helicopter stays airborne north of the plaza');
});

test('path easing is smooth and endpoints have near-zero velocity', () => {
  assert.ok(Intro.ease(.001) < 1e-6);
  assert.ok(Intro.ease(.999) > 1 - 1e-6);
  for (let i = 0; i < 3; i++) {
    let prev = Intro.sampleShot(i, 0).position;
    const startStep = Math.hypot(
      Intro.sampleShot(i, .02).position[0] - prev[0],
      Intro.sampleShot(i, .02).position[1] - prev[1],
      Intro.sampleShot(i, .02).position[2] - prev[2]);
    let midStep = 0, maxStep = 0;
    for (let k = 1; k <= 100; k++) {
      const cur = Intro.sampleShot(i, k / 100).position;
      const d = Math.hypot(cur[0] - prev[0], cur[1] - prev[1], cur[2] - prev[2]);
      maxStep = Math.max(maxStep, d);
      if (k === 50) midStep = d;
      prev = cur;
    }
    const endStep = Math.hypot(
      prev[0] - Intro.sampleShot(i, .98).position[0],
      prev[1] - Intro.sampleShot(i, .98).position[1],
      prev[2] - Intro.sampleShot(i, .98).position[2]);
    assert.ok(startStep < midStep && endStep < midStep, `shot ${i} eases in and out`);
    assert.ok(maxStep < 2.2, `shot ${i} has no teleport-like jump (${maxStep.toFixed(2)})`);
  }
});

test('path audit accepts the real open-space obstacles and rejects an intruding box', () => {
  const clearSpace = { boxes: [
    { left: -12, right: 12, back: 182, front: 188, bottom: 0, top: 8, enabled: true }, // 校门
    { left: -31, right: -30.3, back: -99, front: -97, bottom: 0, top: 8, enabled: true }, // 左侧路灯
    { left: 30.3, right: 31, back: -99, front: -97, bottom: 0, top: 8, enabled: true }   // 右侧路灯
  ] };
  const good = Intro.validatePath(clearSpace);
  assert.equal(good.ok, true, JSON.stringify(good.hits.slice(0, 3)));
  assert.ok(good.tested >= 200);

  const blocked = Intro.sampleShot(1, .5).position;
  const bad = Intro.validatePath({ boxes: [{ left: blocked[0] - .5, right: blocked[0] + .5,
    back: blocked[2] - .5, front: blocked[2] + .5, bottom: 0, top: 8, enabled: true }] });
  assert.equal(bad.ok, false);
  assert.ok(bad.hits.length > 0);
});

test('large real damage triggers one route/searchlight change and a short radio call', () => {
  const v = () => ({ x: 0, y: 0, z: 0, copy(o) { this.x = o.x; this.y = o.y; this.z = o.z; return this; },
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; },
    sub(o) { this.x -= o.x; this.y -= o.y; this.z -= o.z; return this; },
    normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; } });
  const intro = Object.create(Intro.prototype);
  Object.assign(intro, {
    flightTime: 12, routeBlend: 0, routeMode: 'patrol', routeHold: 0, orbitAngle: Math.PI, orbitSpeed: .055,
    focus: { x: 1, y: .1, z: -98.45, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    lightTarget: v(), _v: v(), _v2: v(), _e: { set() {} }, _q: { setFromEuler() {} },
    gimbal: { position: v(), quaternion: { copy() {}, slerp() {} } },
    heliRoot: { position: v(), rotation: { set() {} }, updateMatrixWorld() {}, worldToLocal(o) { return o; } },
    heli: { pool: { position: v() }, beacon: { visible: true, scale: { setScalar() {} } },
      lightTarget: { position: v(), updateMatrixWorld() {} } },
    mainRotor: { rotation: { y: 0 } }, tailRotor: { rotation: { x: 0 } },
    radioEl: null, lastRadio: '', radio: null, events: [], alertedCollapses: new Set(), pendingAlert: null,
    cooldown: 0, recentDamage: 0, recentTimer: 0, lastBroken: 0,
    heliState: { route: 'patrol', focus: [1, .1, -98.45], lightTarget: [1, .1, -98.45], events: 0 }
  });
  const stage = { set: { name: 'main' }, center: { x: 2, z: -12 }, broken: 0, collapse: false, cells: 90 };
  const game = { state: 'playing', elapsed: 8, rockets: { stages: [stage] } };

  intro.updateGameplay(.016, game);
  assert.equal(intro.events.length, 0, 'no alert before real damage');

  stage.broken = 2;
  for (let i = 0; i < 5; i++) intro.updateGameplay(.05, game);
  assert.equal(intro.events.length, 0, 'small damage below the mass threshold does not call the helicopter');

  stage.broken = 9;
  intro.updateGameplay(.05, game);
  assert.equal(intro.routeMode, 'reroute');
  assert.equal(intro.events.length, 1);
  assert.ok(close(intro.focus.x, 2) && close(intro.focus.z, -12));
  assert.equal(intro.lastRadio, intro.events[0].text);
  assert.match(intro.lastRadio, /改航/);
  assert.match(intro.lastRadio, /探照灯/);
  assert.ok(intro.lastRadio.length <= 40, 'radio line stays brief');

  for (let i = 0; i < 20; i++) intro.updateGameplay(.05, game);
  assert.equal(intro.events.length, 1, 'cooldown prevents radio spam');

  const before = intro.orbitAngle;
  for (let i = 0; i < 30; i++) intro.updateGameplay(.05, game);
  assert.ok(Math.abs(intro.orbitAngle - before) > 0, 'orbit continues after reroute');

  intro.cooldown = 0;
  stage.broken = 35; stage.collapse = true;
  intro.updateGameplay(.05, game);
  assert.equal(intro.events.length, 2, 'a collapsed building group triggers a fresh reroute after cooldown');
  assert.equal(intro.events[1].collapse, true);
  assert.ok(intro.routeBlend === 0 || intro.routeBlend > 0);
});

test('startup wiring is ordered for offline file:// use and preserves latest campus work', () => {
  const html = read('src/index.html');
  for (const id of ['rf-start', 'rf-startGame', 'rf-startSkip', 'rf-skip', 'rf-progress-bar',
    'rf-intro', 'rf-intro-text', 'rf-radio', 'rf-play', 'rf-retry']) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
  }
  const loading = html.slice(html.indexOf('id="rf-start"'), html.indexOf('id="rf-intro"'));
  assert.ok(loading.includes('id="rf-start-title">加载中<'), 'loading card has one minimal 加载中 heading');
  assert.equal((loading.match(/role="progressbar"/g) || []).length, 1, 'loading card has exactly one progress bar');
  assert.ok(!loading.includes('rf-stages') && !loading.includes('GPU / 初始化') && !loading.includes('rf-progress-hint'),
    'loading card no longer lists backend stages or long explanatory copy');
  assert.ok(!loading.includes('rf-lead') && !loading.includes('rf-note') && !loading.includes('rf-kicker'),
    'loading card keeps copy to 加载中 plus the bar');
  assert.ok(html.indexOf('id="rf-start-actions"') > html.indexOf('id="rf-progress-bar"'));
  const order = ['rime/feedback.js', 'rime/intro.js', 'rime/main.js'].map(s => html.indexOf(`src="${s}"`));
  assert.ok(order.every(i => i > 0) && order[0] < order[1] && order[1] < order[2], 'intro.js loads before main.js');
  assert.ok(html.includes('本作纯属虚构剧情，不模拟现实事件。'));

  const main = read('src/rime/main.js');
  assert.ok(main.includes("$('expedition').onclick"));
  assert.ok(main.includes("$('rf-startGame').onclick"));
  assert.ok(main.includes("$('rf-startSkip').onclick"));
  assert.ok(main.includes("$('rf-skip').onclick"));
  assert.ok(main.includes('this.intro.updateGameplay(dt, this)'));
  assert.ok(main.includes('requestAnimationFrame(animate)') && main.includes('cap = Math.min(.97'),
    'single loading bar advances live while waiting for real readiness');
  assert.ok(main.includes('prewarm') && main.includes('i < 8 && this.state'),
    'warm-up draws all eight yaw directions before enabling entry');
  const intro = read('src/rime/intro.js');
  assert.ok(intro.includes('new R.Model(root, modelMats)'));
  assert.ok(intro.includes('new T.SpotLight'));
  assert.ok(intro.includes('mainRotor') && intro.includes('tailRotor'));
  assert.ok(!/https?:\/\//.test(intro), 'no downloaded assets');

  const campus = read('src/campus.js');
  for (const protection of ['const PX=2.4,PY=1.8', 'treeBarriers', 'rimeTrunk', 'trunkBatches', 'const paneMats=[],paneCanvases=[]',
    'windowAtlasMat', 'const glowColors=G?new Map():null']) {
    assert.ok(campus.includes(protection), `campus.js lost ${protection}`);
  }
  assert.ok(!campus.includes('function barrier(x,z,w,d){solids.push([x-w/2'), 'campus tree barrier return contract must stay intact');
});