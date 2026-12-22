import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

const window = {};
runInNewContext(readFileSync(new URL('../src/rime/motion.js', import.meta.url), 'utf8'), { window });
const { Space, Player, tuning: t } = window.Rime;
const fresh = () => Object.assign(new Player(new Space(), { step() {}, slide() {}, stopSlide() {} }), { z:64 });

test('a zero-delta initial animation frame keeps camera inputs finite', () => {
  const p = fresh();
  p.update(0);
  p.update(.01);
  assert.ok([p.speed,p.gait,p.eye,p.bob,p.run].every(Number.isFinite));
});

test('pointer-lock look drops teleport spikes but keeps normal flicks responsive', () => {
  const p = fresh();
  p.lookEvent(NaN, Infinity, 1, 100);
  assert.equal(p.yaw, 0);
  // A huge impossible jump (Windows pointer-lock glitches) is rejected whole.
  p.lookEvent(40000, 0, 1, 108);
  assert.equal(p.yaw, 0, 'outlier movement must not teleport the view');
  // A normal flick at ~125 Hz changes the view on the very same event.
  p.lookEvent(40, 0, 1, 116);
  assert.ok(Math.abs(p.yaw + 40 * t.sensitivity) < 1e-12);
  // A moderate overshoot is capped to the physical per-event budget.
  const y0 = p.yaw;
  p.lookEvent(400, 0, 1, 132);
  assert.ok(Math.abs((p.yaw - y0) + 288 * t.sensitivity) < 1e-12, '12 ms budget allows at most 288 px');
  // Dropping a spike resets the clock, so the next real event still works.
  const y1 = p.yaw;
  p.lookEvent(24, 0, 1, 140);
  assert.ok(Math.abs((p.yaw - y1) + 24 * t.sensitivity) < 1e-12);
});

for (const hz of [20, 60, 144, 240]) {
  test('sprint, coast under a low ceiling and stand after clearing at ' + hz + ' Hz', () => {
    const p = fresh();
    p.space.add(0, 51, 4, 6, 3, 1.26);
    p.down('KeyW');
    p.down('ShiftLeft');
    const advance = duration => {
      for (let i = 0; i < Math.round(duration*hz); i++) p.update(1/hz);
    };
    advance(1.2);
    assert.equal(p.sprinting, true);
    assert.ok(Math.abs(p.speed - t.sprint) < 1e-6);
    p.down('KeyC');
    advance(.1);
    const initial = p.speed;
    assert.ok(initial > t.sprint && p.eye < 1.15 && p.eye > t.lowEye);
    p.keys.clear();
    p.look(500, 0, 1);
    advance(.4);
    assert.ok(p.slide && p.speed < initial && p.speed > 4);
    advance(1);
    assert.ok(p.z > 48 && p.z < 54 && Math.abs(p.x) < .001 && p.speed === 0);
    assert.ok(p.eye + t.crown < 1.26 && p.low && !p.slide);
    p.look(-500, 0, 1);
    p.down('KeyW');
    advance(2);
    assert.ok(p.eye > 1.63 && !p.low && p.z < 47.5);
  });
}

test('a thin obstacle stops a slide and has a tangential exit', () => {
  const p = fresh();
  const b = p.space.add(0, 55, 3, .027);
  p.down('KeyW');
  p.down('ShiftLeft');
  p.update(1);
  p.down('KeyC');
  p.update(.6);
  assert.ok(!p.slide && Math.abs(p.z - b.front - t.radius) < 1e-5);
  p.down('KeyD');
  p.update(1.3);
  assert.ok(p.x > b.right && p.z < b.back);
  p.release();
  assert.equal(p.keys.size + p.speed + p.queue + p.slide, 0);
});

test('occlusion and navigation change when a barrier opens', () => {
  const s = new Space();
  const gate = s.add(0, 0, 4, 1, 4, 1.26);
  assert.equal(s.trace(0, 1.5, 4, 0, 0, -1, 10).distance, 3.5);
  assert.equal(s.trace(0, .8, 4, 0, 0, -1, 10), null);
  assert.ok(!s.clear(0, 0, .3, 2));
  s.set(gate, false);
  assert.equal(s.trace(0, 1.5, 4, 0, 0, -1, 10), null);
  assert.ok(s.clear(0, 0, .3, 2));
});

test('a pursuer routes around short stacks even with a clear eye line', () => {
  const s = new Space();
  s.add(0,-90,4,2.12,1.88,1.26);
  s.add(-2.57,-90,1.14,2.25,1.34);
  const u={x:-2.802,z:-91.445}, p={x:0,z:-77};
  assert.equal(s.trace(u.x,1.55,u.z,p.x-u.x,0,p.z-u.z), null);
  assert.ok(s.blocked(u,p));
  assert.equal(s.blocked(u,{x:-4,z:-92}), null);
});

test('Space jumps in a short grounded arc with gravity and rejects mid-air double jumps', () => {
  const p = fresh();
  assert.equal(p.grounded, true);
  p.down('Space');
  p.update(1/120);
  assert.equal(p.grounded, false);
  assert.ok(p.y > 0 && p.vy > 0);
  const firstY = p.y, firstVy = p.vy;
  p.down('Space');
  p.update(1/120);
  assert.ok(p.y > firstY);
  assert.ok(p.vy < firstVy);
  let apex = 0, landed = false;
  for (let i = 0; i < 180; i++) {
    p.update(1/120);
    apex = Math.max(apex, p.y);
    if (p.grounded) { landed = true; break; }
  }
  const ideal = t.jump * t.jump / (2 * t.gravity);
  assert.ok(apex > ideal * .9 && apex < ideal * 1.05);
  assert.ok(ideal >= 1.3 && ideal <= 1.55, 'controllable jump arc reaches real seat/bush height');
  assert.ok(landed && p.grounded && p.y === 0 && p.vy === 0);
});

test('a low ceiling caps jump height and a zero-headroom ceiling refuses the jump', () => {
  const p = fresh();
  p.space.add(0,62,4,6,4,2.12);
  p.down('Space');
  let apex = 0;
  for (let i = 0; i < 180; i++) {
    p.update(1/120);
    apex = Math.max(apex, p.y);
    assert.ok(p.eye + t.crown <= 2.12 + 1e-6);
  }
  assert.ok(apex > 0 && apex <= 2.12 - t.eye - t.crown + 1e-6);
  assert.ok(p.grounded && p.y === 0 && p.vy === 0);
  const cramped = fresh();
  cramped.space.add(0,62,4,6,4,.95);
  cramped.update(1/120);
  cramped.down('Space');
  cramped.update(1/120);
  assert.ok(cramped.grounded && cramped.y === 0 && cramped.vy === 0);
  assert.equal(cramped.jumpBuffer, 0);
  assert.ok(cramped.eye + t.crown <= .95 + 1e-6);
});

test('slide-jump cancels the slide with momentum and air crouch cannot start a slide', () => {
  const p = fresh();
  p.down('KeyW'); p.down('ShiftLeft');
  for (let i = 0; i < 100; i++) p.update(1/120);
  p.down('KeyC');
  p.update(.08);
  assert.ok(p.slide > 0);
  p.down('Space');
  p.update(1/120);
  assert.equal(p.slide, 0);
  assert.equal(p.grounded, false);
  assert.ok(p.vy > 0 && p.cool > 0);
  assert.ok(p.speed > t.walk && Math.hypot(p.vx, p.vz) > t.walk);
  p.keys.delete('KeyC');
  p.down('KeyC');
  p.update(.05);
  assert.equal(p.slide, 0);
  assert.equal(p.grounded, false);
});

test('a jump cannot cross a full-height wall or tunnel through it', () => {
  const p = fresh();
  const wall = p.space.add(0,60,6,.18);
  p.down('KeyW'); p.down('ShiftLeft'); p.down('Space');
  for (let i = 0; i < 180; i++) p.update(1/120);
  assert.ok(p.z >= wall.front + t.radius - 1e-6);
  assert.ok(Math.abs(p.z - wall.front - t.radius) < 1e-4);
});

test('release clears jump requests, reset clears an airborne jump, and camera uses jump eye height', () => {
  const p = fresh();
  p.down('Space');
  p.release();
  assert.equal(p.jumpBuffer, 0);
  assert.equal(p.keys.size, 0);
  p.update(.05);
  assert.ok(p.grounded && p.y === 0);
  p.down('Space');
  p.update(.05);
  assert.equal(p.grounded, false);
  p.reset();
  assert.ok(p.grounded && p.y === 0 && p.vy === 0 && p.jumpBuffer === 0);
  assert.equal(p.eye, t.eye);
  p.update(.05);
  assert.ok(p.grounded && p.y === 0);
  const cam = { position: { set(x,y,z) { this.x=x; this.y=y; this.z=z; } },
    rotation: { set() {} }, fov: t.fov, updateProjectionMatrix() {} };
  p.down('Space');
  p.update(.1);
  p.camera(cam, 1);
  assert.ok(p.eye > t.eye);
  assert.ok(Math.abs(cam.position.y - p.eye) < 1e-9);
  assert.ok(Math.abs((cam.position.y - p.stance) - p.y) < 1e-9);
});

test('Space collision uses vertical intervals: low tops are passable, undersides cap, walls never tunnel', () => {
  const s = new Space();
  const low = s.add(0, 0, 4, 2, 1.1, 0);
  assert.equal(s.clear(0, 0, .3, .8), false, 'a ground body overlaps a low obstacle');
  assert.equal(s.clear(0, 0, .3, 1.0), false);
  assert.equal(s.clear(0, 0, .3, 1.2, 1.1), true, 'feet on the top clear it');
  assert.equal(s.clear(0, 0, .3, 2.0, 1.15), true);
  assert.equal(s.support(0, 0, .3, 1.5), 1.1);
  assert.equal(s.support(0, 0, .3, .5), -Infinity, 'cannot snap up through an obstacle');
  assert.equal(s.support(5, 0, .3, 1.5), -Infinity);
  const gate = s.add(0, 10, 4, 1, 4, 1.26);
  assert.equal(s.clear(0, 10, .3, 1.0), true, 'crouched body fits under the underside');
  assert.equal(s.clear(0, 10, .3, 2.0), false);
  assert.equal(s.ceiling(0, 10, .3), 1.26);
  assert.equal(s.ceiling(0, 10, .3, 1.3), Infinity, 'boxes below the feet are not ceilings');
  // Ground movement is blocked, while feet raised above the top pass over it.
  const ground = { x: 0, z: 3 };
  s.move(ground, 0, -6, .33, 1.8);
  assert.ok(Math.abs(ground.z - (low.front + .33)) < 1e-5);
  const leap = { x: 0, z: 3, y: 1.2 };
  s.move(leap, 0, -6, .33, 2.4);
  assert.ok(leap.z < low.back - .33 - 1e-4, 'raised body crosses horizontally');
  // Pursuers cannot jump: the same low obstacle blocks pathing and sweeping.
  assert.ok(s.blocked({ x: 0, z: 3 }, { x: 0, z: -3 }));
  assert.equal(s.clear(0, 0, .48, 1.78), false);
  assert.equal(s.clear(0, 0, .48, 1.78, 1.1), true);
  // Thin full-height wall vs a high-speed step, including a slightly overlapping start.
  const w = new Space();
  const wall = w.add(0, 0, .12, 4, 8, 0);
  const fast = { x: -6, z: 0 };
  w.move(fast, 40, 0, .33, 1.8);
  assert.ok(fast.x <= wall.left - .33 + 1e-6, `stopped at ${fast.x}`);
  const overlap = { x: wall.left - .32, z: 0 };
  w.move(overlap, 2, 0, .33, 1.8);
  assert.ok(overlap.x <= wall.left - .33 + 1e-6, 'overlapping start is pushed back out');
  const diag = { x: -2, z: 1.8 };
  w.move(diag, 5, -4, .33, 1.8);
  assert.ok(diag.x <= wall.left - .33 + 1e-4 || Math.abs(diag.z) >= 2 + .33 - 1e-4);
});

test('low seats and shrubs can be jumped over or stood on, and falling never enters them', () => {
  const s = new Space();
  const bench = s.add(0, 60, 3, .6, 1.1, 0);
  // Walking at ground level stops at the seat edge.
  const walker = Object.assign(new Player(s, { step() {}, slide() {}, stopSlide() {} }), { x: 0, z: 62 });
  walker.down('KeyW');
  for (let i = 0; i < 200; i++) walker.update(1/120);
  assert.ok(Math.abs(walker.z - (bench.front + t.radius)) < 1e-4);
  // Falling from above lands on the obstacle top, not inside or on the ground.
  const drop = Object.assign(new Player(s, { step() {}, slide() {}, stopSlide() {} }), { x: 0, z: 60, y: 3, grounded: false, vy: 0 });
  for (let i = 0; i < 240 && !drop.grounded; i++) drop.update(1/120);
  assert.ok(drop.grounded && Math.abs(drop.y - 1.1) < 1e-6, `landed at ${drop.y}`);
  // Walking off the top makes the player fall back to the ground.
  drop.down('KeyW');
  for (let i = 0; i < 180; i++) drop.update(1/120);
  assert.ok(drop.grounded && Math.abs(drop.y) < 1e-9 && drop.z < bench.back - t.radius);
  // A sprinting jump clears both a seat and a 1.26 m shrub planter.
  const jumpOver = (startZ, box, lead) => {
    const p = Object.assign(new Player(s, { step() {}, slide() {}, stopSlide() {} }), { x: 0, z: startZ });
    p.down('KeyW'); p.down('ShiftLeft');
    let jumped = false, airborne = false;
    for (let i = 0; i < 700; i++) {
      if (!jumped && p.z <= box.front + lead) { p.down('Space'); jumped = true; }
      p.update(1/120);
      if (jumped && !p.grounded) airborne = true;
      if (airborne && p.grounded) break;
    }
    return { p, jumped };
  };
  const overSeat = jumpOver(64, bench, 1.9);
  assert.equal(overSeat.jumped, true);
  assert.ok(overSeat.p.grounded && overSeat.p.y === 0);
  assert.ok(overSeat.p.z < bench.back - t.radius - 1e-3, `cleared seat to ${overSeat.p.z}`);
  const shrub = s.add(0, 30, 3, 1.4, 1.26, 0);
  const overShrub = jumpOver(35, shrub, 2.6);
  assert.equal(overShrub.jumped, true);
  assert.ok(overShrub.p.grounded && overShrub.p.y === 0);
  assert.ok(overShrub.p.z < shrub.back - t.radius - 1e-3, `cleared shrub to ${overShrub.p.z}`);
});

test('jump arc under an overhead canopy on a low obstacle is still crown-limited', () => {
  const s = new Space();
  s.add(0, 60, 3, 3, 1.1, 0);
  s.add(0, 60, 3, 3, 4.2, 3.8);
  const p = Object.assign(new Player(s, { step() {}, slide() {}, stopSlide() {} }), { x: 0, z: 60, y: 1.1, grounded: true, vy: 0 });
  p.update(1/120);
  p.down('Space');
  let apex = p.y;
  for (let i = 0; i < 160; i++) {
    p.update(1/120);
    apex = Math.max(apex, p.y);
    assert.ok(p.eye + t.crown <= 3.8 + 1e-6, 'crown never passes the canopy underside');
  }
  assert.ok(apex > 1.3 && apex <= 3.8 - t.eye - t.crown + 1e-6);
  assert.ok(p.grounded && Math.abs(p.y - 1.1) < 1e-6, 'lands back on the low top');
});

test('destructible-building open merges wall collision per cell, skips floors, and restores on reset', () => {
  const bWin = { Rime: { random: () => () => .5 }, RimeGPU: { THREE: {
    Matrix4: class { makeTranslation() { return this; } }, Vector3: class {}
  } } };
  runInNewContext(readFileSync(new URL('../src/rime/building.js', import.meta.url), 'utf8'),
    { window: bWin, THREE: bWin.RimeGPU.THREE });
  const Building = bWin.Rime.Building;
  const part = (x, y, z, w, h, d, ry = 0, glass = false) => {
    const c = Math.cos(ry), s = Math.sin(ry);
    const ex = Math.abs(w * c) + Math.abs(d * s), ez = Math.abs(w * s) + Math.abs(d * c);
    return { glass,
      node: { geometry: { type: 'BoxGeometry', boundingBox: { min: { x: -.5, y: -.5, z: -.5 }, max: { x: .5, y: .5, z: .5 } } } },
      matrix: { elements: [w * c, 0, -w * s, 0, 0, h, 0, 0, d * s, 0, d * c, 0, x, y, z, 1] },
      bounds: { min: { x: x - ex / 2, y: y - h / 2, z: z - ez / 2 }, max: { x: x + ex / 2, y: y + h / 2, z: z + ez / 2 } },
      size: { x: ex, y: h, z: ez } };
  };
  const space = { boxes: [], set(b, on) { b.enabled = on; },
    add(x, z, w, d, top, bottom) { const b = { x, z, w, d, top, bottom, enabled: true }; this.boxes.push(b); return b; } };
  const cell = parts => ({ parts, walls: [], state: 0 });
  const walls = cell([part(-1, .9, 0, 2, 1.8, .3), part(1, .9, 0, 2, 1.8, .3)]); // adjacent panels
  const floor = cell([part(0, .3, 5, 8, .6, 8)]);                            // broad low slab
  const rotated = cell([part(10, .9, 0, 4, 1.8, .3, Math.PI / 6)]);          // 30-degree wall
  const upper = cell([part(0, 3.3, 0, 3, 1.8, .3)]);                         // above walk band
  const b = { opened: false, barriers: [{ enabled: true }], cells: [walls, floor, rotated, upper],
    game: { space }, index: 0, dirty: new Set(), glass: new Set(), frontier: {}, rest: [],
    pending: [], time: 0, hits: 0, broken: 0, progress: 0, collapse: false };
  b.move = () => {}; b.flush = () => {};
  Building.prototype.open.call(b);
  assert.equal(b.barriers[0].enabled, false, 'broad intact footprint is replaced');
  assert.equal(walls.walls.length, 1, 'adjacent wall panels merge into one collider');
  assert.ok(Math.abs(walls.walls[0].w - 4) < 1e-6 && Math.abs(walls.walls[0].d - .3) < 1e-6);
  assert.equal(walls.walls[0].top, 1.8);
  assert.equal(floor.walls.length, 0, 'interior floor slabs never become full-building blockers');
  assert.equal(upper.walls.length, 0, 'upper storeys outside body height are skipped');
  assert.ok(rotated.walls.length >= 2 && rotated.walls.length <= 5, 'rotated wall is a bounded chord set');
  assert.ok(rotated.walls.every(w => w.w <= 1.7 && w.d <= 1.7), 'no inflated corner-filling AABB');
  assert.ok(space.boxes.length <= 6, `bounded collider count, got ${space.boxes.length}`);
  assert.ok(space.boxes.every(w => w.stage === b));
  // Breaking a cell disables only that cell's removable walls; reset restores barriers.
  walls.state = 2;
  for (const w of walls.walls) space.set(w, false);
  Building.prototype.reset.call(b);
  assert.equal(b.barriers[0].enabled, true);
  assert.ok(space.boxes.every(w => !w.enabled), 'old wall boxes stay disabled after reset');
  assert.ok(b.cells.every(c => c.state === 0 && c.walls.length === 0));
  assert.equal(b.opened, false);
});
