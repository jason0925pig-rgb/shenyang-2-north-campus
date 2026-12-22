// Scoring/collapse rules for destructible scenery, plus the GPU slot budget in
// debris.js. building.js/debris.js only need a few Vector3/Box3/Matrix helpers,
// so small stubs keep these regressions runnable with plain Node (no browser,
// no GPU, no network).
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

class Euler {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class Quaternion {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
  set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
  copy(q) { return this.set(q.x, q.y, q.z, q.w); }
  clone() { return new Quaternion(this.x, this.y, this.z, this.w); }
  setFromEuler(e) {
    const c1 = Math.cos(e.x / 2), c2 = Math.cos(e.y / 2), c3 = Math.cos(e.z / 2);
    const s1 = Math.sin(e.x / 2), s2 = Math.sin(e.y / 2), s3 = Math.sin(e.z / 2);
    this.x = s1 * c2 * c3 + c1 * s2 * s3;
    this.y = c1 * s2 * c3 - s1 * c2 * s3;
    this.z = c1 * c2 * s3 + s1 * s2 * c3;
    this.w = c1 * c2 * c3 - s1 * s2 * s3;
    return this;
  }
  setFromRotationMatrix(m) {
    const e = m.elements, m11 = e[0], m12 = e[4], m13 = e[8], m21 = e[1], m22 = e[5], m23 = e[9], m31 = e[2], m32 = e[6], m33 = e[10];
    const t = m11 + m22 + m33;
    if (t > 0) {
      const s = .5 / Math.sqrt(t + 1);
      this.w = .25 / s; this.x = (m32 - m23) * s; this.y = (m13 - m31) * s; this.z = (m21 - m12) * s;
    } else if (m11 > m22 && m11 > m33) {
      const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
      this.w = (m32 - m23) / s; this.x = .25 * s; this.y = (m12 + m21) / s; this.z = (m13 + m31) / s;
    } else if (m22 > m33) {
      const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
      this.w = (m13 - m31) / s; this.x = (m12 + m21) / s; this.y = .25 * s; this.z = (m23 + m32) / s;
    } else {
      const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
      this.w = (m21 - m12) / s; this.x = (m13 + m31) / s; this.y = (m23 + m32) / s; this.z = .25 * s;
    }
    return this;
  }
}

class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  clone() { return new Vector3(this.x, this.y, this.z); }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  subVectors(a, b) { this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; return this; }
  addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  normalize() {
    const l = Math.hypot(this.x, this.y, this.z);
    if (l) { this.x /= l; this.y /= l; this.z /= l; }
    return this;
  }
  applyMatrix4(m) {
    const e = m.elements, x = this.x, y = this.y, z = this.z, w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
    this.x = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
    this.y = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
    this.z = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
    return this;
  }
  applyQuaternion(q) {
    const x = this.x, y = this.y, z = this.z, qx = q.x, qy = q.y, qz = q.z, qw = q.w;
    const ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z;
    const iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z;
    this.x = ix * qw + iw * -qx + iy * -qz - iz * -qy;
    this.y = iy * qw + iw * -qy + iz * -qx - ix * -qz;
    this.z = iz * qw + iw * -qz + ix * -qy - iy * -qx;
    return this;
  }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
  distanceToSquared(v) { const dx = this.x - v.x, dy = this.y - v.y, dz = this.z - v.z; return dx * dx + dy * dy + dz * dz; }
  lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }
  length() { return Math.hypot(this.x, this.y, this.z); }
}

class Matrix4 {
  constructor() { this.elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
  copy(m) { this.elements = m.elements.slice(); return this; }
  clone() { return new Matrix4().copy(this); }
  set(...e) { this.elements = e; return this; }
  makeTranslation(x, y, z) { return this.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1); }
  multiplyMatrices(a, b) {
    const x = a.elements, y = b.elements, o = this.elements;
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = x[r] * y[c * 4] + x[4 + r] * y[c * 4 + 1] + x[8 + r] * y[c * 4 + 2] + x[12 + r] * y[c * 4 + 3];
    return this;
  }
  compose(pos, q, scale) {
    const x = q.x, y = q.y, z = q.z, w = q.w, x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
    return this.set(
      (1 - (yy + zz)) * scale.x, (xy + wz) * scale.x, (xz - wy) * scale.x, 0,
      (xy - wz) * scale.y, (1 - (xx + zz)) * scale.y, (yz + wx) * scale.y, 0,
      (xz + wy) * scale.z, (yz - wx) * scale.z, (1 - (xx + yy)) * scale.z, 0,
      pos.x, pos.y, pos.z, 1
    );
  }
  decompose(pos, q, scale) {
    const e = this.elements;
    let sx = Math.hypot(e[0], e[1], e[2]);
    const sy = Math.hypot(e[4], e[5], e[6]), sz = Math.hypot(e[8], e[9], e[10]);
    if (e[0] * (e[5] * e[10] - e[6] * e[9]) + e[1] * (e[6] * e[8] - e[4] * e[10]) + e[2] * (e[4] * e[9] - e[5] * e[8]) < 0) sx = -sx;
    pos.set(e[12], e[13], e[14]);
    scale.set(sx, sy, sz);
    q.setFromRotationMatrix(this);
    return this;
  }
}

class Box3 {
  constructor() { this.min = new Vector3(Infinity, Infinity, Infinity); this.max = new Vector3(-Infinity, -Infinity, -Infinity); }
  set(min, max) { this.min.copy(min); this.max.copy(max); return this; }
  copy(b) { this.min.copy(b.min); this.max.copy(b.max); return this; }
  clone() { return new Box3().set(this.min, this.max); }
  union(box) {
    if (box.min.x > box.max.x) return this;
    if (this.min.x > this.max.x) return this.set(box.min, box.max);
    this.min.x = Math.min(this.min.x, box.min.x); this.min.y = Math.min(this.min.y, box.min.y); this.min.z = Math.min(this.min.z, box.min.z);
    this.max.x = Math.max(this.max.x, box.max.x); this.max.y = Math.max(this.max.y, box.max.y); this.max.z = Math.max(this.max.z, box.max.z);
    return this;
  }
  applyMatrix4(m) {
    if (this.min.x > this.max.x) return this;
    const x0 = this.min.x, y0 = this.min.y, z0 = this.min.z, x1 = this.max.x, y1 = this.max.y, z1 = this.max.z;
    this.min.set(Infinity, Infinity, Infinity); this.max.set(-Infinity, -Infinity, -Infinity);
    for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
      const p = new Vector3(x, y, z).applyMatrix4(m);
      this.min.x = Math.min(this.min.x, p.x); this.min.y = Math.min(this.min.y, p.y); this.min.z = Math.min(this.min.z, p.z);
      this.max.x = Math.max(this.max.x, p.x); this.max.y = Math.max(this.max.y, p.y); this.max.z = Math.max(this.max.z, p.z);
    }
    return this;
  }
  expandByScalar(s) {
    this.min.x -= s; this.min.y -= s; this.min.z -= s;
    this.max.x += s; this.max.y += s; this.max.z += s;
    return this;
  }
  intersectsBox(b) {
    return b.max.x >= this.min.x && b.min.x <= this.max.x &&
      b.max.y >= this.min.y && b.min.y <= this.max.y &&
      b.max.z >= this.min.z && b.min.z <= this.max.z;
  }
  distanceToPoint(p) {
    const dx = Math.max(this.min.x - p.x, 0, p.x - this.max.x);
    const dy = Math.max(this.min.y - p.y, 0, p.y - this.max.y);
    const dz = Math.max(this.min.z - p.z, 0, p.z - this.max.z);
    return Math.hypot(dx, dy, dz);
  }
  getCenter(v) { return v.set((this.min.x + this.max.x) / 2, (this.min.y + this.max.y) / 2, (this.min.z + this.max.z) / 2); }
  getSize(v) { return v.set(this.max.x - this.min.x, this.max.y - this.min.y, this.max.z - this.min.z); }
}

class Float32BufferAttribute {
  constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; }
}
class BufferGeometry {
  constructor() { this.attributes = {}; }
  setAttribute(name, attr) { this.attributes[name] = attr; }
  computeVertexNormals() {}
}
class Color {
  constructor(v = 0) {
    if (typeof v === 'number') { this.r = ((v >> 16) & 255) / 255; this.g = ((v >> 8) & 255) / 255; this.b = (v & 255) / 255; }
    else { this.r = v.r || 0; this.g = v.g || 0; this.b = v.b || 0; }
  }
  multiplyScalar(s) { this.r *= s; this.g *= s; this.b *= s; return this; }
}
class PlaneGeometry { constructor() { this.type = 'PlaneGeometry'; } }
class MeshBasicMaterial { constructor(o) { Object.assign(this, o); } }
class MeshLambertMaterial { constructor(o) { Object.assign(this, o); } }
class InstancedMesh {
  constructor(geometry, matrices, userData = {}) {
    this.isInstancedMesh = true; this.geometry = geometry; this.matrices = matrices.map(m => m.clone());
    this.count = matrices.length; this.userData = userData; this.visible = true; this.frustumCulled = true;
    this.instanceMatrix = { needsUpdate: false, setUsage() {} };
  }
  getMatrixAt(i, target) { return target.copy(this.matrices[i]); }
  setMatrixAt(i, m) { this.matrices[i] = m.clone(); return this; }
  updateMatrix() {}
}
class Mesh {
  constructor(geometry, materialOrPosition = null, userData = {}) {
    this.isInstancedMesh = false; this.geometry = geometry;
    if (materialOrPosition instanceof Vector3) {
      this.position = materialOrPosition.clone(); this.material = null; this.userData = userData || {};
    } else {
      this.position = new Vector3(); this.material = materialOrPosition; this.userData = {};
    }
    this.rotation = new Euler(); this.quaternion = new Quaternion(); this.scale = new Vector3(1, 1, 1);
    this.matrix = new Matrix4(); this.visible = true; this.frustumCulled = true;
    this.updateMatrix();
  }
  updateMatrix() { this.matrix.compose(this.position, this.quaternion, this.scale); return this; }
  updateMatrixWorld() { this.updateMatrix(); }
}

const THREE = {
  Vector3, Box3, Matrix4, Quaternion, Euler, DynamicDrawUsage: 1,
  Float32BufferAttribute, BufferGeometry, Color, MeshBasicMaterial, MeshLambertMaterial,
  PlaneGeometry, Mesh, InstancedMesh
};
const R = {
  V: (x = 0, y = 0, z = 0) => new Vector3(x, y, z),
  TAU: Math.PI * 2,
  contactMap: () => null,
  random: seed => {
    let s = seed >>> 0;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }
};
const window = { Rime: R, RimeGPU: { THREE } };
const context = { window, THREE, R };
runInNewContext(readFileSync(new URL('../src/rime/building.js', import.meta.url), 'utf8'), context);
runInNewContext(readFileSync(new URL('../src/rime/debris.js', import.meta.url), 'utf8'), context);
runInNewContext(readFileSync(new URL('../src/rime/ordnance.js', import.meta.url), 'utf8'), context);
const { Building, Debris, Ordnance: Rockets } = R;

function boxAt(x, y, z, w = 2, h = 2, d = 2) {
  return new Box3().set(new Vector3(x - w / 2, y - h / 2, z - d / 2), new Vector3(x + w / 2, y + h / 2, z + d / 2));
}
function cellAt(x, y, z, w = 2, h = 2, d = 2) {
  return { parts: [], bounds: boxAt(x, y, z, w, h, d), p: new Vector3(x, y, z), state: 0, walls: [], near: [] };
}
const link = (a, b) => { a.near.push(b); b.near.push(a); };

// Synthetic group with the same fields Building.impact/update/reset touch.
// Cells carry one hazard-striped collision box each to exercise wall disabling.
function group(seed) {
  const b = Object.create(Building.prototype);
  const space = {
    boxes: [],
    set(box, on) { box.enabled = on; },
    add() { const box = { enabled: true, stage: null }; this.boxes.push(box); return box; }
  };
  const debris = { drops: [], accept: true, drop(batch) { if (!this.accept) return false; this.drops.push(batch); return true; } };
  Object.assign(b, {
    game: { space, debris, rockets: { puffs: 0, puff() { this.puffs++; } } },
    barriers: [{ enabled: true }], cells: [], anchors: new Set(), center: new Vector3(0, 5, 0),
    index: 0, pending: [], dirty: new Set(), glass: new Set(), parts: new Map(), rest: [], set: { nodes: [] },
    hits: 0, broken: 0, progress: 0, collapse: false, time: 0, rand: R.random(seed)
  });
  b.moved = []; b.restored = [];
  b.move = (cells, transform) => {
    if (transform) b.moved.push(...cells);
    else b.restored.push(...cells);
  };
  return b;
}
function wire(b, cells, anchors) {
  for (const c of cells) {
    b.cells.push(c);
    (b.bounds ??= new Box3()).union(c.bounds);
    c.walls = [b.game.space.add()];
  }
  b.anchors = new Set(anchors);
  b.rest = [];
  return b;
}
const queuedCells = b => b.pending.flatMap(batch => batch.cells);
const drain = (b, dt = .25, limit = 500) => {
  for (let i = 0; i < limit && b.pending.length; i++) b.update(dt);
  return b;
};
const AXIS = new Vector3(0, 0, -1);

test('10 direct breaks plus 20 chained drops score 20 points and each identity counts once', () => {
  // Root + 10 bridges (each holding 2 leaves) + 100 stable decor blocks = 131 cells.
  // 18% threshold is 23.58, so 20 points stays below the collapse trigger.
  const b = group(101);
  const cells = [];
  const root = cellAt(0, 3, 0); cells.push(root);
  const bridges = [], leaves = [];
  for (let i = 0; i < 10; i++) {
    const bridge = cellAt(20 + i * 8, 12, 0); cells.push(bridge); link(root, bridge);
    const pair = [cellAt(20 + i * 8, 20, 0), cellAt(20 + i * 8 + 3, 20, 2)];
    for (const leaf of pair) { cells.push(leaf); link(bridge, leaf); }
    bridges.push(bridge); leaves.push(...pair);
  }
  const stable = [];
  for (let i = 0; i < 100; i++) {
    const c = cellAt(-30 - i * 6, 3, 30); cells.push(c); link(root, c); stable.push(c);
  }
  wire(b, cells, [root]);
  assert.equal(b.cells.length, 131);

  for (let i = 0; i < 10; i++) {
    b.impact(bridges[i].p, AXIS, bridges[i], 0);
    assert.equal(b.progress, (i + 1) * 2);
  }
  // Exact scoring: 10 direct x1 + 20 chained x0.5 = 20.
  assert.equal(b.progress, 20);
  assert.equal(b.collapse, false, '20 points is below the 23.58 (18%) collapse threshold');
  const queued = queuedCells(b);
  assert.equal(queued.length, 30);
  assert.equal(new Set(queued).size, 30, 'no cell is queued twice');
  for (const bridge of bridges) {
    assert.equal(bridge.state, 1);
    assert.ok(b.pending.some(batch => batch.gravel && batch.cells.length === 1 && batch.cells[0] === bridge));
    assert.ok(b.pending.filter(x => !x.gravel).every(x => x.cells.length === 1), 'chained cells release independently');
  }
  for (const leaf of leaves) {
    assert.equal(leaf.state, 1);
    assert.ok(b.pending.some(batch => !batch.gravel && batch.cells.length === 1 && batch.cells[0] === leaf));
  }
  for (const c of stable) assert.equal(c.state, 0, 'untouched cells stay intact');

  // Hitting an already broken block again must not score or enqueue anything.
  const pendingBefore = b.pending.length, progressBefore = b.progress;
  b.impact(bridges[0].p, AXIS, bridges[0], 0);
  assert.equal(b.progress, progressBefore);
  assert.equal(b.pending.length, pendingBefore);

  // Drain the release queue: every queued cell breaks once, only large panels
  // go to the rigidity solver, and gravel moves one epicentre block away.
  drain(b);
  assert.equal(b.pending.length, 0);
  assert.equal(b.broken, 30);
  assert.equal(b.game.debris.drops.flatMap(x => x.cells).length, 20, 'all 20 chained cells were handed to the rigid body world');
  assert.equal(b.moved.length, 10, 'only the 10 direct epicentre blocks become gravel');
  for (const c of [...bridges, ...leaves]) {
    assert.equal(c.state, 2);
    assert.ok(c.walls.every(w => !w.enabled), 'collision walls are disabled once a cell breaks');
  }
  assert.equal(b.progress, 20, 'processing does not change the score');
});

test('a release blocked by a full rigid body pool stays pending and consistent', () => {
  const b = group(203);
  const root = cellAt(0, 3, 0), bridge = cellAt(12, 3, 0), child = cellAt(15, 3, 0);
  link(root, bridge); link(bridge, child);
  const cells = [root, bridge, child];
  // Keep the group below its collapse threshold so only the chain is pending.
  for (let i = 0; i < 10; i++) { const c = cellAt(-12 - i * 6, 3, 0); link(root, c); cells.push(c); }
  wire(b, cells, [root]);
  b.impact(bridge.p, AXIS, bridge, 0);
  assert.equal(b.collapse, false);
  const chain = b.pending.find(x => !x.gravel);
  assert.ok(chain && chain.cells.length === 1 && chain.cells[0] === child);
  b.game.debris.accept = false;
  for (let i = 0; i < 40; i++) b.update(.25);
  assert.equal(b.pending.includes(chain), true, 'rejected batch stays queued until the solver can take it');
  assert.equal(child.state, 1);
  assert.equal(b.broken, 1);
  assert.equal(bridge.state, 2, 'the gravel batch ahead of it still processed');
  b.game.debris.accept = true;
  drain(b);
  assert.equal(child.state, 2);
  assert.equal(b.pending.length, 0);
  assert.equal(b.game.debris.drops.length, 1);
});

for (const [name, hits, expectCollapse, expectProgress, expectQueued] of [
  ['below threshold (17/100)', 17, false, 17, 17],
  ['exactly at threshold (18/100)', 18, true, 18, 100]
]) {
  test('collapse ' + name + ' triggers only once; an unrelated group stays intact', () => {
    const b = group(303);
    const root = cellAt(0, 3, 0);
    const stars = Array.from({ length: 99 }, (_, i) => cellAt(12 + i * 12, 3, 0));
    const cells = [root, ...stars];
    for (const s of stars) link(root, s);
    wire(b, cells, [root]);
    const other = group(404);
    const oRoot = cellAt(0, 3, 60), oStars = Array.from({ length: 19 }, (_, i) => cellAt(12 + i * 12, 3, 60));
    for (const s of oStars) link(oRoot, s);
    wire(other, [oRoot, ...oStars], [oRoot]);

    for (let i = 0; i < hits; i++) b.impact(stars[i].p, AXIS, stars[i], 0);
    assert.equal(b.progress, expectProgress);
    assert.equal(b.collapse, expectCollapse);
    assert.equal(queuedCells(b).length, expectQueued);
    assert.equal(new Set(queuedCells(b)).size, expectQueued, 'each identity is queued exactly once');
    assert.ok(b.pending.every(x => x.cells.length === 1), 'no synthetic cells are fused into big batches');
    if (!expectCollapse) {
      const untouched = stars.filter(s => s.state === 0);
      assert.equal(untouched.length, 82);
      assert.equal(untouched.every(s => !b.pending.some(x => x.cells.includes(s))), true);
    } else {
      assert.equal(b.cells.every(c => c.state === 1), true, 'every remaining cell joins the same physics queue');
      const snapshot = b.pending.slice(), progress = b.progress;
      // A further hit (above the threshold) must not trigger anything again.
      const extra = b.cells.find(c => c.state === 1);
      b.impact(extra.p, AXIS, extra, 0);
      assert.equal(b.collapse, true);
      assert.equal(b.progress, progress);
      assert.deepEqual(b.pending, snapshot);
    }
    // The other group was never hit: intact, zero score, nothing pending.
    assert.equal(other.hits, 0);
    assert.equal(other.progress, 0);
    assert.equal(other.broken, 0);
    assert.equal(other.collapse, false);
    assert.equal(other.cells.every(c => c.state === 0 && c.walls.every(w => w.enabled)), true);

    drain(b);
    assert.equal(b.pending.length, 0);
    assert.equal(b.cells.every(c => c.state === 2), expectCollapse);
    assert.equal(b.cells.every(c => c.walls.every(w => !w.enabled)), b.cells.every(c => c.state === 2));
    assert.equal(b.broken, expectQueued);
    assert.equal(b.progress, expectProgress);

    // Reset restores the whole group for another run.
    b.reset();
    assert.equal(b.cells.every(c => c.state === 0), true);
    assert.equal(b.progress, 0);
    assert.equal(b.collapse, false);
    assert.equal(b.broken, 0);
    assert.equal(b.pending.length, 0);
    assert.equal(b.hits, 0);
    assert.equal(b.barriers.every(x => x.enabled), true);
    assert.equal(b.restored.length, expectQueued);
  });
}

test('crossing the threshold by chained credit (16 -> 23) collapses the rest exactly once', () => {
  // 1 root + 87 star cells + 12 leaves under star[0] = 100 cells (threshold 18).
  const b = group(505);
  const root = cellAt(0, 3, 0);
  const stars = Array.from({ length: 87 }, (_, i) => cellAt(12 + i * 12, 3, 0));
  const leaves = Array.from({ length: 12 }, (_, i) => cellAt(16 + i * 2, 10, 4));
  for (const s of stars) link(root, s);
  for (const l of leaves) link(stars[0], l);
  wire(b, [root, ...stars, ...leaves], [root]);
  assert.equal(b.cells.length, 100);

  for (let i = 1; i <= 16; i++) b.impact(stars[i].p, AXIS, stars[i], 0);
  assert.equal(b.progress, 16);
  assert.equal(b.collapse, false);

  // One direct block (+1) disconnects its 12 leaves (+6) -> 23, over 18.
  b.impact(stars[0].p, AXIS, stars[0], 0);
  assert.equal(b.progress, 23);
  assert.equal(b.collapse, true);
  const queued = queuedCells(b);
  assert.equal(queued.length, 100);
  assert.equal(new Set(queued).size, 100);
  assert.equal(stars[0].state, 1);
  assert.equal(leaves.every(l => l.state === 1), true);
  const snapshot = b.pending.slice();
  const progress = b.progress;
  b.impact(stars[50].p, AXIS, stars[50], 0);
  assert.equal(b.progress, progress);
  assert.deepEqual(b.pending, snapshot);

  drain(b);
  assert.equal(b.broken, 100);
  assert.equal(b.cells.every(c => c.state === 2), true);
  assert.equal(b.game.debris.drops.flatMap(x => x.cells).length, 100 - 17, '16 earlier direct blocks and the final direct block skip the solver as gravel');
  assert.equal(b.moved.length, 17);
});

function boxGeometry(w, h, d) {
  const g = { type: 'BoxGeometry', boundingBox: new Box3().set(new Vector3(-w / 2, -h / 2, -d / 2), new Vector3(w / 2, h / 2, d / 2)), computeBoundingBox() {} };
  return g;
}
function planeGeometry(w, h) {
  return { type: 'PlaneGeometry', boundingBox: new Box3().set(new Vector3(-w / 2, -h / 2, 0), new Vector3(w / 2, h / 2, 0)), computeBoundingBox() {} };
}
function instancedBoxes(list, userData = {}) {
  const q = new Quaternion();
  return new InstancedMesh(boxGeometry(1, 1, 1), list.map(({ x, y, z, w, h, d }) =>
    new Matrix4().compose(new Vector3(x, y, z), q, new Vector3(w, h, d))), userData);
}
function realGame() {
  const space = {
    boxes: [],
    set(box, on) { box.enabled = on; },
    add(x, z, w, d, top, bottom) { const box = { enabled: true, stage: null, x, z, w, d, top, bottom }; this.boxes.push(box); return box; }
  };
  const fall = new Matrix4().makeTranslation(0, -12, 0);
  const debris = {
    drops: [], accept: true,
    drop(batch) {
      if (!this.accept) return false;
      this.drops.push(batch);
      // Stand in for the solver taking ownership of one released rigid body.
      batch.owner.move(batch.cells, fall);
      return true;
    }
  };
  return { space, debris, rockets: { puffs: 0, puff() { this.puffs++; } } };
}
const sameMatrix = (a, b) => a.elements.every((v, i) => Math.abs(v - b.elements[i]) < 1e-6);

test('real geometry: grounded lower layer anchors the tower, breaking it drops upper cells independently, leaves neighbours and resets', () => {
  const game = realGame();
  const tower = instancedBoxes([
    { x: 0, y: 1.1, z: 0, w: 3.6, h: 2.2, d: .4 }, // lower layer, touches ground
    { x: 0, y: 3.3, z: 0, w: 3.6, h: 2.2, d: .4 }, // middle, face contact with lower
    { x: 0, y: 5.5, z: 0, w: 3.6, h: 2.2, d: .4 }  // upper, face contact with middle
  ], { instanceKind: 'box' });
  const pane = new Mesh(planeGeometry(1.2, 1.5), new Vector3(1.85, 5.5, .25), { breakableGlass: true, instanceKind: 'window' });
  const trim = new Mesh(boxGeometry(1.2, .15, 1.2), new Vector3(5, 5.5, 0), { instanceKind: 'box' });
  const set = { nodes: [tower, pane, trim], barriers: [{ enabled: true }] };
  const building = new Building(game, set, 0);

  assert.equal(building.cells.length, 4, 'three solid floor layers plus one detached exterior trim cell');
  assert.equal(building.parts.get(pane).length, 1, 'non-instanced pane recorded once');
  assert.equal(building.parts.get(tower).length, 3);
  // Exact anchors: only the solid cell touching the ground, never the high trim.
  assert.equal(building.anchors.size, 1);
  const bottom = building.parts.get(tower)[0].cell;
  const middle = building.parts.get(tower)[1].cell;
  const top = building.parts.get(tower)[2].cell;
  const windowPart = building.parts.get(pane)[0];
  const trimPart = building.parts.get(trim)[0];
  const trimCell = trimPart.cell;
  assert.notEqual(bottom, middle); assert.notEqual(middle, top);
  assert.equal(building.anchors.has(bottom), true);
  assert.equal(building.anchors.has(top), false);
  assert.equal(building.anchors.has(trimCell), false);
  assert.equal(trimCell.ground, false);
  assert.equal(trimCell.tie, true, 'the detached trim is tied for intact startup but is not promoted to an anchor');
  assert.equal(building.connected().size, 4, 'all four cells connected at startup');
  assert.equal(building.pending.length, 0, 'detached trim does not self-collapse on load');
  assert.equal(windowPart.cell, top, 'the wall pane belongs to the upper cell it decorates');
  assert.equal(windowPart.glass, true);

  // A separate building at another location must stay completely untouched.
  const otherTower = instancedBoxes([
    { x: 20, y: 1.1, z: 0, w: 3.6, h: 2.2, d: .4 },
    { x: 20, y: 3.3, z: 0, w: 3.6, h: 2.2, d: .4 }
  ], { instanceKind: 'box' });
  const other = new Building(game, { nodes: [otherTower], barriers: [{ enabled: true }] }, 1);
  const otherTopBefore = otherTower.getMatrixAt(1, new Matrix4()).clone();

  // An entirely floating set gets no fabricated anchor and does not explode in place.
  const floatingBox = instancedBoxes([{ x: 40, y: 5.5, z: 0, w: 3.6, h: 2.2, d: .4 }], { instanceKind: 'box' });
  const hangingTrim = new Mesh(boxGeometry(1.2, .15, 1.2), new Vector3(44, 5.5, 0), { instanceKind: 'box' });
  const floating = new Building(game, { nodes: [floatingBox, hangingTrim], barriers: [] }, 2);
  assert.equal(floating.anchors.size, 0, 'high disconnected geometry is never auto-promoted to an anchor');
  assert.equal(floating.cells.every(c => !c.ground && c.state === 0), true);
  assert.equal(floating.pending.length, 0);

  const originalWall = [0, 1, 2].map(i => tower.getMatrixAt(i, new Matrix4()).clone());
  const originalPane = pane.matrix.clone();
  const originalTrim = trim.matrix.clone();

  // Shattering the glass hides it through the original transform, restorable later.
  assert.equal(building.shatter(windowPart), true);
  assert.equal(building.glass.has(windowPart), true);
  assert.ok(Math.abs(pane.matrix.elements[13] + 2000) < 1e-6);

  // Cut the whole grounded lower layer; every upper cell becomes disconnected.
  const axis = new Vector3(0, 0, -1);
  building.impact(bottom.p, axis, bottom, 0);
  assert.equal(bottom.state, 1);
  assert.equal(middle.state, 1); assert.equal(top.state, 1); assert.equal(trimCell.state, 1);
  const queued = queuedCells(building);
  assert.equal(queued.length, 4);
  assert.equal(new Set(queued).size, 4, 'each geometry cell counted/queued exactly once');
  assert.equal(building.progress, 2.5, '1 direct + three disconnected cells at +0.5 each');
  assert.equal(building.collapse, true);
  const solverBatches = building.pending.filter(b => !b.gravel);
  assert.equal(solverBatches.length, 3, 'upper layers and trim drop as three independent bodies');
  assert.ok(solverBatches.every(b => b.cells.length === 1), 'no fused multi-cell slab');
  const solverQueued = solverBatches.flatMap(b => b.cells);
  assert.equal(solverQueued.includes(middle) && solverQueued.includes(top) && solverQueued.includes(trimCell), true,
    'upper layers and isolated trim are handed to rigid bodies, not gravel/hidden shells');
  assert.equal(building.pending.find(b => b.gravel).cells[0], bottom);

  drain(building);
  assert.equal(building.pending.length, 0);
  assert.equal(building.broken, 4);
  assert.equal(building.cells.every(c => c.state === 2), true);
  assert.equal(game.debris.drops.flatMap(b => b.cells).length, 3);
  assert.equal(game.debris.drops.flatMap(b => b.cells).every(c => c !== bottom), true);
  assert.ok(bottom.walls.length > 0, 'ground panel opened a removable walking collision box');
  assert.equal(bottom.walls.every(w => !w.enabled), true);
  assert.equal(game.space.boxes.every(b => !b.enabled), true);
  assert.equal(set.barriers.every(b => !b.enabled), true);
  // Solver transform actually moved the visible upper panel and exterior trim.
  assert.notEqual(Math.abs(tower.getMatrixAt(2, new Matrix4()).elements[13] - originalWall[2].elements[13]) < 1e-6, true);
  assert.notEqual(Math.abs(trim.matrix.elements[13] - originalTrim.elements[13]) < 1e-6, true);
  assert.equal(other.cells.every(c => c.state === 0), true);
  assert.equal(sameMatrix(otherTower.getMatrixAt(1, new Matrix4()), otherTopBefore), true);

  // Reset restores state, collisions, glass, original instance matrices and trim matrix.
  building.reset();
  assert.equal(building.cells.every(c => c.state === 0 && c.walls.length === 0), true);
  assert.equal(building.progress, 0); assert.equal(building.collapse, false); assert.equal(building.broken, 0);
  assert.equal(building.hits, 0); assert.equal(building.pending.length, 0);
  assert.equal(building.anchors.size, 1); assert.equal(building.anchors.has(bottom), true);
  assert.equal(building.glass.size, 0);
  assert.equal(set.barriers.every(b => b.enabled), true);
  assert.equal(game.space.boxes.every(b => !b.enabled), true, 'old collision boxes stay disabled after reset');
  assert.equal([0, 1, 2].every(i => sameMatrix(tower.getMatrixAt(i, new Matrix4()), originalWall[i])), true,
    'original instanced matrices restored');
  assert.equal(sameMatrix(pane.matrix, originalPane), true, 'glass restored to its original matrix');
  assert.equal(sameMatrix(trim.matrix, originalTrim), true, 'non-instanced trim restored to its original matrix');
  assert.equal(pane.frustumCulled, true); assert.equal(trim.frustumCulled, true);
  assert.equal(other.cells.every(c => c.state === 0), true);
  assert.equal(other.progress, 0);
  assert.equal(sameMatrix(otherTower.getMatrixAt(1, new Matrix4()), otherTopBefore), true);
});

test('window panes cluster only a few thin wall slices; other cells fall as single pieces', () => {
  const game = realGame();
  // Base anchor under a 6-panel wall row; a 3.3 x 1.3 m pane spans the inner panels.
  const nodes = [
    instancedBoxes([{ x: 0, y: .6, z: 0, w: 1.6, h: 1.2, d: .4 }], { instanceKind: 'box' }),
    instancedBoxes([
      { x: -4.25, y: 1.9, z: 0, w: 1.7, h: 1.4, d: .4 },
      { x: -2.55, y: 1.9, z: 0, w: 1.7, h: 1.4, d: .4 },
      { x: -.85, y: 1.9, z: 0, w: 1.7, h: 1.4, d: .4 },
      { x: .85, y: 1.9, z: 0, w: 1.7, h: 1.4, d: .4 },
      { x: 2.55, y: 1.9, z: 0, w: 1.7, h: 1.4, d: .4 },
      { x: 4.25, y: 1.9, z: 0, w: 1.7, h: 1.4, d: .4 }
    ], { instanceKind: 'box' }),
    new Mesh(planeGeometry(3.3, 1.3), new Vector3(0, 1.9, .22), { breakableGlass: true, instanceKind: 'window' })
  ];
  const building = new Building(game, { nodes, barriers: [{ enabled: true }] }, 3);
  assert.equal(building.cells.length, 7, 'base + six narrow wall panels stay separate cells');
  assert.equal(building.anchors.size, 1);
  assert.equal(building.windowSlices.length, 1, 'only the obvious upright pane forms a wall slice');
  const slice = building.windowSlices[0];
  assert.ok(slice.cells.length >= 2 && slice.cells.length <= 6);
  assert.ok(slice.cells.every(c => c.slice === slice));
  const size = slice.bounds.getSize(new Vector3());
  assert.ok(size.x <= 6.4 + 1e-6 && size.y <= 3.6 + 1e-6 && size.z <= 6.4 + 1e-6);
  assert.ok(Math.min(size.x, size.y, size.z) <= 1.25, 'slice is a thin wall piece, not a box cluster');
  assert.ok(slice.cells.length < building.cells.length, 'the slice only keeps the few cells around the pane');
  const pane = building.parts.get(nodes[2])[0];
  assert.ok(slice.cells.includes(pane.cell), 'pane owner belongs to the slice');

  const base = building.parts.get(nodes[0])[0].cell;
  building.impact(base.p, AXIS, base, 0);
  assert.equal(building.collapse, true);
  const fresh = queuedCells(building).filter(c => c !== base);
  assert.equal(fresh.length, 6);
  const multi = building.pending.filter(x => !x.gravel && x.cells.length > 1);
  const single = building.pending.filter(x => !x.gravel && x.cells.length === 1);
  assert.equal(multi.length, 1, 'one window wall slice stays clustered');
  assert.ok(single.length >= 2, 'cells away from the window slice fall independently');
  assert.equal(multi[0].cells.length, slice.cells.length - 1, 'all remaining slice cells share one body');
  assert.ok(multi[0].cells.every(c => c.slice === slice), 'clustered cells belong to the slice');
  assert.equal(single.every(x => !x.cells[0].slice), true, 'single bodies are cells outside the slice');
  assert.equal(multi.flatMap(x => x.cells).length + single.length + 1, 7, 'every fresh cell appears in exactly one batch');
  assert.equal(new Set(queuedCells(building)).size, 7);
  drain(building);
  assert.equal(building.broken, 7);
  assert.equal(building.cells.every(c => c.state === 2), true);
  assert.equal(game.debris.drops.length, 1 + single.length, 'rigid bodies: one window slice + single cells (base is gravel)');
});

test('narrow facade geometry statistics: compact single pieces, bounded slices, no 9.2 m batches', (t) => {
  const game = realGame();
  const list = [{ x: -7.65, y: .6, z: 0, w: 1.7, h: 1.2, d: .4 }]; // single grounded pedestal
  for (let j = 0; j < 4; j++) for (let i = 0; i < 10; i++)
    list.push({ x: (i - 4.5) * 1.7, y: 1.8 + j * 1.2, z: 0, w: 1.7, h: 1.2, d: .4 });
  const facade = instancedBoxes(list, { instanceKind: 'box' });
  const paneMatrices = [[-4.25, 1.8], [2.55, 3.0]].map(([x, y]) =>
    new Matrix4().compose(new Vector3(x, y, .22), new Quaternion(), new Vector3(2.8, 1.3, 1)));
  const panes = new InstancedMesh(planeGeometry(1, 1), paneMatrices, { breakableGlass: true, instanceKind: 'window' });
  const building = new Building(game, { nodes: [facade, panes], barriers: [{ enabled: true }] }, 4);
  assert.equal(building.cells.length, 41, '40 narrow facade panels + 1 pedestal, none fused');
  assert.equal(building.anchors.size, 1, 'only the pedestal is grounded');
  assert.ok(building.windowSlices.length >= 1 && building.windowSlices.length <= 4);

  const pedestal = building.parts.get(facade)[0];
  building.impact(pedestal.cell.p, AXIS, pedestal.cell, 0);
  assert.equal(building.collapse, true);
  const batches = building.pending.filter(x => !x.gravel);
  const cells = batches.flatMap(x => x.cells);
  assert.equal(cells.length, 40);
  assert.equal(new Set(cells).size, 40);
  const sizes = cells.map(c => c.bounds.getSize(new Vector3()));
  const spans = sizes.map(s => Math.max(s.x, s.y, s.z));
  spans.sort((a, b) => a - b);
  const solidSpans = cells.map(c => Math.max(...c.parts.filter(p => p.solid).map(p => Math.max(p.size.x, p.size.y, p.size.z))));
  solidSpans.sort((a, b) => a - b);
  const volumes = sizes.map(s => s.x * s.y * s.z).sort((a, b) => a - b);
  let maxBatchSpan = [0, 0, 0], maxCells = 0, multi = 0;
  for (const b of batches) {
    const s = b.bounds.getSize(new Vector3());
    maxBatchSpan = [Math.max(maxBatchSpan[0], s.x), Math.max(maxBatchSpan[1], s.y), Math.max(maxBatchSpan[2], s.z)];
    maxCells = Math.max(maxCells, b.cells.length);
    if (b.cells.length > 1) multi++;
  }
  const sliceCells = building.windowSlices.reduce((n, s) => n + s.cells.length, 0);
  const biggest = cells.map(c => {
    const s = c.bounds.getSize(new Vector3());
    return { size: [+s.x.toFixed(2), +s.y.toFixed(2), +s.z.toFixed(2)], parts: c.parts.length, solid: c.parts.filter(p => p.solid).length };
  }).sort((a, b) => b.size[0] * b.size[1] * b.size[2] - a.size[0] * a.size[1] * a.size[2]).slice(0, 3);
  const stats = {
    cells: building.cells.length, batches: batches.length, singleBatches: batches.length - multi,
    multiBatches: multi, maxCellsPerBatch: maxCells, windowSlices: building.windowSlices.length,
    sliceCells, sliceCellShare: +(sliceCells / building.cells.length).toFixed(3),
    cellSpanMedian: +spans[spans.length >> 1].toFixed(2), cellSpanMax: +spans[spans.length - 1].toFixed(2),
    solidSpanMedian: +solidSpans[solidSpans.length >> 1].toFixed(2), solidSpanMax: +solidSpans[solidSpans.length - 1].toFixed(2),
    cellVolumeMedian: +volumes[volumes.length >> 1].toFixed(2), cellVolumeMax: +volumes[volumes.length - 1].toFixed(2),
    maxBatchSpan: maxBatchSpan.map(v => +v.toFixed(2)), biggest
  };
  t.diagnostic('FACADE_STATS ' + JSON.stringify(stats));
  assert.ok(batches.length - multi >= batches.length * .8, 'at least 80% of bodies are single compact cells');
  assert.ok(multi <= 4, 'only a few window-bearing wall slices are clustered');
  assert.ok(maxCells <= 6, 'no batch fuses more than six panels');
  assert.ok(maxBatchSpan[0] <= 6.4 + 1e-6 && maxBatchSpan[1] <= 3.6 + 1e-6 && maxBatchSpan[2] <= 6.4 + 1e-6,
    'no 9.2 x 7.2 x 9.2 batches remain');
  assert.ok(solidSpans[solidSpans.length - 1] <= 1.75, 'individual solid panels stay narrow (~1.7 m max)');
  assert.ok(spans[spans.length - 1] <= 2.85, 'a cell carrying a window pane stays under 2.85 m');
  assert.ok(volumes[volumes.length - 1] <= 2.0, 'single-piece volume stays compact');
});

// Minimal three-avbd World stand-in: fixed maxBodies slot array, free-list reuse,
// null when full, and synchronous pose snapshots for readback tests.
class FakeBody {
  constructor(world, index, opt) {
    this.world = world; this.index = index; this.alive = true; this.isFixed = !!opt.fixed;
    this.state = {
      position: (opt.position || [0, 0, 0]).slice(), rotation: (opt.rotation || [0, 0, 0, 1]).slice(),
      velocity: (opt.velocity || [0, 0, 0]).slice(), angularVelocity: (opt.angularVelocity || [0, 0, 0]).slice()
    };
  }
  get fixed() { return this.isFixed; }
  get position() { return this.state.position; }
  get rotation() { return this.state.rotation; }
  get velocity() { return this.state.velocity; }
  get angularVelocity() { return this.state.angularVelocity; }
  setFixed(f) {
    if (f === this.isFixed) return;
    this.isFixed = f;
    this.state.velocity = [0, 0, 0]; this.state.angularVelocity = [0, 0, 0];
  }
  set(s) {
    this.state = {
      position: (s.position || this.position).slice(), rotation: (s.rotation || this.rotation).slice(),
      velocity: (s.velocity || this.velocity).slice(), angularVelocity: (s.angularVelocity || this.angularVelocity).slice()
    };
  }
  remove() {
    if (!this.alive) return;
    this.alive = false; this.world.slots[this.index] = null;
    this.world.free.push(this.index); this.world.live--;
  }
}
class FakeWorld {
  constructor(opts) {
    this.opts = opts; this.maxBodies = opts.maxBodies; this.slots = []; this.free = []; this.live = 0;
    this.stepCount = 0; this.readbackEvery = 0; this.readCount = 0;
  }
  addBox(opt) {
    if (this.live >= this.maxBodies) return null;
    const i = this.free.length ? this.free.pop() : this.slots.length;
    if (i >= this.maxBodies) return null;
    const b = new FakeBody(this, i, opt); this.slots[i] = b; this.live++;
    return b;
  }
  onContact() { return () => {}; }
  step() { this.stepCount++; }
  read() { this.readCount++; return Promise.resolve(); }
  destroy() {}
}
function debrisGame() {
  return {
    state: 'playing', renderer: {},
    scene: { children: [], add(m) { this.children.push(m); }, remove(m) { const i = this.children.indexOf(m); if (i >= 0) this.children.splice(i, 1); } },
    rockets: { puffs: 0, puff() { this.puffs++; } },
    sound: { lands: 0, crashes: 0, land() { this.lands++; }, crash() { this.crashes++; } }
  };
}

test('debris GPU slot budget: parked gravel holds no body, sleep/wake recycles slots, airborne expiry never hovers', async (t) => {
  const game = debrisGame();
  const prev = window.RimeGPU;
  window.RimeGPU = { ...prev, createWorld: async (renderer, opts) => new FakeWorld(opts) };
  let debris;
  try { debris = new Debris(game); await debris.initPromise; } finally { window.RimeGPU = prev; }
  assert.equal(debris.ready, true);
  assert.equal(debris.world.maxBodies, debris.caps.maxBodies);
  assert.equal(debris.caps.maxBodies, 128);
  assert.equal(debris.world.live, 1, 'only the ground body is allocated at startup');
  assert.equal(debris.small.length, 64);
  assert.ok(debris.small.every(e => e.asleep && !e.b), 'parked gravel consumes zero GPU slots');

  debris.spray(new Vector3(0, 1.5, 0), new Vector3(0, 0, -1), 20);
  assert.equal(debris.active, 20);
  assert.equal(debris.world.live, 21, 'flying gravel allocates one slot per active chip');
  const flying = debris.small.filter(e => !e.asleep);
  for (const e of flying) {
    e.b.state.position = [0, .2, 0]; e.b.state.rotation = [0, 0, 0, 1];
    e.b.state.velocity = [0, 0, 0]; e.b.state.angularVelocity = [0, 0, 0];
  }
  debris.processRead(flying.map(e => e.b));
  for (const e of flying) { assert.equal(e.slow, true); e.still = .6; }
  debris.processRead(flying.filter(e => e.b).map(e => e.b));
  assert.equal(debris.active, 0, 'settled gravel leaves the awake set');
  assert.equal(debris.world.live, 1, 'resting gravel returned every GPU slot');
  assert.equal(debris.byBody.size, 0);
  assert.ok(flying.every(e => e.asleep && !e.b && e.mesh.visible), 'settled gravel stays visible as static rubble');

  // Fill the active-body cap with independent structural pieces.
  const owner = {
    hidden: 0, applied: 0, flushed: 0,
    move(cells, M) { if (Math.abs(M.elements[13] + 2000) < 1e-6) this.hidden++; else this.applied++; },
    flush() { this.flushed++; }
  };
  const makeBatch = i => {
    const bounds = boxAt(i * 2, 3, 0, 1.6, 1.2, .4);
    return { bounds, velocity: new Vector3(0, 0, -1), cells: [cellAt(i * 2, 3, 0, 1.6, 1.2, .4)], owner };
  };
  let accepted = 0, rejected = 0;
  for (let i = 0; i < 110; i++) { if (debris.drop(makeBatch(i))) accepted++; else rejected++; }
  assert.equal(accepted, debris.caps.active, 'active cap is 96, up from the old throttled 60');
  assert.ok(rejected > 0, 'extra pieces stay pending with their building until slots free up');
  assert.equal(debris.world.live, 1 + accepted, 'one ground body + 96 awake bodies');
  assert.equal(debris.stats.maxLiveBodies <= debris.caps.maxBodies, true);

  const awakeList = [...debris.awake].map(e => e.b);
  for (const b of awakeList) {
    b.state.position = [b.state.position[0], .25, b.state.position[2]];
    b.state.velocity = [0, 0, 0]; b.state.angularVelocity = [0, 0, 0];
  }
  debris.processRead(awakeList);
  for (const e of [...debris.awake]) e.still = .6;
  debris.processRead([...debris.awake].map(e => e.b));
  assert.equal(debris.active, 0);
  assert.equal(debris.sleeping.length, debris.caps.sleepKeep, 'only 24 sleeping wrecks keep wakeable GPU bodies');
  assert.equal(debris.world.live, 1 + debris.caps.sleepKeep, 'older sleeping pieces return their slots');
  assert.equal(debris.world.live <= debris.world.maxBodies, true);
  assert.equal(debris.large.length, accepted, 'landed visuals stay listed for reset/recycle');
  assert.equal(debris.large.filter(e => e.retired && !e.b).length, accepted - debris.caps.sleepKeep);

  // Reset frees everything and restores the initial single ground body.
  debris.reset();
  assert.equal(debris.world.live, 1);
  assert.equal(debris.world.free.length, debris.world.slots.length - 1);
  assert.equal(debris.large.length, 0);
  assert.equal(debris.sleeping.length, 0);
  assert.equal(debris.active, 0);

  // Airborne expiry is retired (hidden + dust puff), never frozen in mid-air.
  const hiddenBefore = owner.hidden, puffsBefore = game.rockets.puffs;
  const high = makeBatch(0);
  high.bounds = boxAt(0, 30, 0, 1.6, 1.2, .4); high.cells = [cellAt(0, 30, 0, 1.6, 1.2, .4)];
  assert.equal(debris.drop(high), true);
  const eHigh = debris.large[0];
  eHigh.age = debris.caps.maxAge + 1;
  eHigh.b.state.position = [0, 30, 0];
  eHigh.b.state.velocity = [0, -4, 0]; eHigh.b.state.angularVelocity = [1, 0, 0];
  debris.processRead([eHigh.b]);
  assert.equal(eHigh.retired, true);
  assert.equal(eHigh.b, null);
  assert.equal(debris.large.includes(eHigh), false);
  assert.equal(owner.hidden - hiddenBefore, 1, 'expired airborne piece is hidden instead of hovering');
  assert.ok(owner.applied > 0, 'the same owner received ordinary solver transforms earlier');
  assert.ok(game.rockets.puffs > puffsBefore, 'expired airborne piece recycles into a dust puff');

  // A grounded piece at its age limit sleeps instead of disappearing.
  const low = makeBatch(1);
  low.bounds = boxAt(2, .3, 0, 1.6, 1.2, .4); low.cells = [cellAt(2, .3, 0, 1.6, 1.2, .4)];
  assert.equal(debris.drop(low), true);
  const eLow = debris.large.find(e => e.batch === low);
  eLow.age = debris.caps.maxAge + 1;
  eLow.b.state.position = [2, .3, 0];
  eLow.b.state.velocity = [0, 0, 0]; eLow.b.state.angularVelocity = [0, 0, 0];
  debris.processRead([eLow.b]);
  assert.equal(eLow.asleep, true);
  assert.equal(eLow.retired, false);
  assert.equal(eLow.b.fixed, true, 'grounded sleeper stays fixed in the solver for wake-up');
  t.diagnostic('DEBRIS_STATS ' + JSON.stringify({ caps: debris.caps, maxLive: debris.stats.maxLiveBodies, accepted, rejected }));
});

async function readyDebris(game) {
  const prev = window.RimeGPU;
  window.RimeGPU = { ...prev, createWorld: async (renderer, opts) => new FakeWorld(opts) };
  try {
    const debris = new Debris(game);
    await debris.initPromise;
    return debris;
  } finally {
    window.RimeGPU = prev;
  }
}
function trackedOwner() {
  return {
    hidden: 0, visibleMoves: 0, flushed: 0, hiddenCells: new Set(),
    move(cells, M) {
      if (Math.abs(M.elements[13] + 2000) < 1e-6) {
        this.hidden++;
        for (const c of cells) this.hiddenCells.add(c);
      } else this.visibleMoves += cells.length;
    },
    flush() { this.flushed++; }
  };
}
function fallbackBatch(owner, i) {
  const x = (i % 32) * 2 - 32, y = 6 + (i % 5) * .8, z = Math.floor(i / 32) * 2 - 12;
  const bounds = boxAt(x, y, z, 1.6, 1.2, .4);
  return { bounds, velocity: new Vector3(0, .5, -1), cells: [cellAt(x, y, z, 1.6, 1.2, .4)], owner, chunk: true };
}

test('simplified falls are capped at 512, never consume GPU slots, land with light bounce, and reset', async (t) => {
  const game = debrisGame();
  const debris = await readyDebris(game);
  assert.equal(debris.caps.simplified, 512);
  assert.ok(debris.caps.simplified >= 250, 'simplified instance budget is at least 250 (recommended 512)');
  assert.equal(debris.simple.length, 512, 'fixed-size transform slot array');

  const gpuOwner = trackedOwner();
  for (let i = 0; i < debris.caps.active; i++) {
    const bounds = boxAt(i * 2, 3, 0, 1.6, 1.2, .4);
    assert.equal(debris.drop({ bounds, velocity: new Vector3(0, 0, 0), cells: [cellAt(i * 2, 3, 0, 1.6, 1.2, .4)], owner: gpuOwner }), true);
  }
  assert.equal(debris.active, 96);
  const blocked = fallbackBatch(gpuOwner, 0);
  assert.equal(debris.drop(blocked), false, 'GPU pool remains capped at 96 active bodies while saturated');
  assert.equal(blocked.simpleOnly, undefined);

  const owner = trackedOwner();
  let accepted = 0, rejected = 0;
  for (let i = 0; i < 524; i++) {
    if (debris.dropSimple(fallbackBatch(owner, i), 'test')) accepted++;
    else rejected++;
  }
  assert.equal(accepted, 512, 'simplified fallback accepts exactly its fixed budget');
  assert.equal(rejected, 12, 'overflow waits for a slot instead of growing unbounded');
  assert.equal(debris.simpleActive, 512);
  assert.equal(debris.simplePeak, 512);
  assert.equal(debris.stats.maxSimplified, 512);
  assert.equal(debris.active, 96, 'simplified slots do not alter the 96 awake GPU count');
  assert.equal(debris.world.live, 97, 'simplified pieces own no three-avbd body');
  assert.equal(debris.large.length, 96, 'GPU batch table stays untouched');
  assert.ok(owner.visibleMoves >= 512, 'cells are transformed visibly through applyLarge, never hidden');
  assert.equal(owner.hiddenCells.size, 0);
  assert.equal(debris.simple.every(e => e.active && !e.landed), true);

  for (let i = 0; i < 120; i++) debris.update(1 / 30);
  assert.equal(debris.simpleActive, 0, 'all simplified pieces settled within the bounded simulation');
  assert.equal(debris.stats.simplifiedLanded, 512);
  assert.ok(debris.stats.simplifiedBounces > 0, 'falling pieces perform a light ground bounce');
  assert.equal(debris.simpleFree.length, 512, 'settled slots return to the fixed free list');
  assert.equal(debris.simple.every(e => !e.active && e.landed && e.pos[1] >= .04 && e.pos[1] < 20), true,
    'landed visuals stay at ground height rather than hovering');
  assert.equal(owner.hiddenCells.size, 0, 'no simplified piece is hidden as dust or a full-building substitute');
  assert.ok(owner.flushed > 0, 'owners are flushed after transform batches');
  assert.equal(debris.active, 96, 'GPU foreground stays independently intact');

  const landed = debris.stats.simplifiedLanded, bounces = debris.stats.simplifiedBounces;
  assert.equal(debris.dropSimple(fallbackBatch(owner, 1000), 'reuse'), true, 'landed slots are reusable');
  assert.equal(debris.simpleActive, 1);
  debris.reset();
  assert.equal(debris.simpleActive, 0);
  assert.equal(debris.simplePeak, 0);
  assert.equal(debris.simpleFree.length, 512);
  assert.equal(debris.simple.every(e => !e.active && !e.landed), true);
  assert.equal(debris.world.live, 1, 'reset frees all GPU and simplified bodies');
  assert.equal(debris.large.length, 0);
  assert.equal(debris.active, 0);
  t.diagnostic('SIMPLIFIED_STATS ' + JSON.stringify({
    cap: debris.caps.simplified, accepted, rejected, landed, bounces
  }));
});

test('ordinary local destruction stays on the GPU path when capacity is available', async () => {
  const game = debrisGame();
  const debris = await readyDebris(game);
  const b = group(606);
  const root = cellAt(0, 3, 0), bridge = cellAt(0, 12, 0);
  link(root, bridge);
  const stable = Array.from({ length: 30 }, (_, i) => {
    const c = cellAt(20 + i * 8, 3, 0); link(root, c); return c;
  });
  const leaves = Array.from({ length: 10 }, (_, i) => {
    const c = cellAt(-12 + i * 3, 17, 0); link(bridge, c); return c;
  });
  wire(b, [root, bridge, ...stable, ...leaves], [root]);
  b.game.debris = debris;
  b.impact(bridge.p, AXIS, bridge, 0);
  assert.equal(b.collapse, false);
  assert.equal(b.progress, 6);
  for (let i = 0; i < 24; i++) { b.update(.1); debris.update(.1); }
  assert.equal(b.pending.length, 0);
  assert.equal(debris.stats.simplified, 0, 'small local releases never fall back while the GPU can accept them');
  assert.equal(debris.large.length, 10, 'all disconnected cells became real GPU bodies');
  assert.equal(debris.active, 10);
  assert.equal(!b.frontier || b.frontier.total === 0, true, 'local destruction does not start a mass frontier');
  debris.reset();
  b.reset();
});

test('saturated mass collapse advances a visible bounded frontier, never hides the building, lands and resets', async (t) => {
  const game = debrisGame();
  const debris = await readyDebris(game);
  const dummyOwner = trackedOwner();
  for (let i = 0; i < debris.caps.active; i++) {
    const bounds = boxAt(i * 2, 3, 0, 1.6, 1.2, .4);
    assert.equal(debris.drop({ bounds, velocity: new Vector3(0, 0, 0), cells: [cellAt(i * 2, 3, 0, 1.6, 1.2, .4)], owner: dummyOwner }), true);
  }
  assert.equal(debris.active, 96);

  const b = group(707);
  const root = cellAt(-2.5, 1, 0, 2.5, 1.9, 2.5);
  const grid = [];
  const at = (x, y, z) => grid[(y * 10 + z) * 10 + x];
  for (let y = 0; y < 10; y++) for (let z = 0; z < 10; z++) for (let x = 0; x < 10; x++) {
    grid[(y * 10 + z) * 10 + x] = cellAt(x * 2.5, 1 + y * 1.9, z *2.5, 2.5, 1.9, 2.5);
  }
  link(root, at(0, 0, 0));
  for (let y = 0; y < 10; y++) for (let z = 0; z < 10; z++) for (let x = 0; x < 10; x++) {
    if (x < 9) link(at(x, y, z), at(x + 1, y, z));
    if (y < 9) link(at(x, y, z), at(x, y + 1, z));
    if (z < 9) link(at(x, y, z), at(x, y, z + 1));
  }
  wire(b, [root, ...grid], [root]);
  b.center = new Vector3(11, 9, 11);
  b.game.debris = debris;
  const hiddenCells = new Set();
  let visibleMoves = 0;
  b.restored = [];
  b.move = (cells, transform) => {
    if (!transform) { b.restored.push(...cells); return; }
    if (Math.abs(transform.elements[13] + 2000) < 1e-6) for (const c of cells) hiddenCells.add(c);
    else visibleMoves += cells.length;
  };

  b.impact(root.p, AXIS, root, 0);
  assert.equal(b.collapse, true);
  assert.equal(b.progress, 501, 'direct hit + 1000 disconnected cells at half credit, no double score');
  assert.equal(b.frontier.total, 1000);
  assert.equal(b.frontier.remaining, 1000);
  const nearCount = b.pending.filter(x => !x.gravel && !x.simpleOnly).length;
  const chunks = b.pending.filter(x => x.simpleOnly && x.chunk);
  assert.equal(nearCount, 96, 'nearest 96 bodies keep priority for real GPU slots');
  assert.ok(chunks.length > 50 && chunks.length < 100, 'far cells are batched into adjacent chunks');
  assert.equal(chunks.every(x => x.front && x.cells.length >= 1 && x.cells.length <= 12), true);
  assert.ok(chunks.filter(x => x.cells.length > 1).length > 50, 'most chunks coalesce adjacent cells');
  assert.equal(chunks.flatMap(x => x.cells).length + nearCount, 1000, 'each cell belongs to exactly one frontier batch');
  for (const x of chunks) {
    const s = x.bounds.getSize(new Vector3());
    assert.ok(s.x <= 10.5 + 1e-6 && s.y <= 7.8 + 1e-6 && s.z <= 10.5 + 1e-6, 'chunks stay compact spatial slabs');
  }
  const prog = b.progress, pendingBefore = b.pending.length;
  b.impact(at(5, 5, 5).p, AXIS, at(5, 5, 5), 0);
  assert.equal(b.progress, prog, 'hitting an already queued cell does not score twice');
  assert.equal(b.pending.length, pendingBefore);

  let frames = 0, maxSimplePerFrame = 0, lastRemaining = b.frontier.remaining, peakSimple = 0;
  for (; frames < 120; frames++) {
    const before = debris.stats.simplified;
    b.update(.08);
    debris.update(.08);
    maxSimplePerFrame = Math.max(maxSimplePerFrame, debris.stats.simplified - before);
    peakSimple = Math.max(peakSimple, debris.simplePeak);
    assert.ok(debris.stats.simplified - before <= 32, 'per-frame simplified dispatch stays bounded');
    assert.ok(debris.active <= 96, 'active GPU bodies never exceed 96');
    assert.ok(b.frontier.remaining <= lastRemaining, 'frontier advances monotonically');
    lastRemaining = b.frontier.remaining;
    if (!b.pending.length && debris.simpleActive === 0) break;
  }
  assert.equal(b.pending.length, 0, 'saturated GPU pool does not block the main fallback queue');
  assert.equal(debris.simpleActive, 0, 'all simplified frontier chunks finished landing');
  assert.equal(b.frontier.remaining, 0);
  assert.equal(b.frontier.simple, 1000);
  assert.equal(b.frontier.gpu, 0, 'all GPUs were occupied, so no cell bypassed the foreground cap');
  assert.equal(debris.stats.simplified, 96 + chunks.length);
  assert.equal(debris.stats.simplifiedLanded, debris.stats.simplified);
  assert.ok(debris.simplePeak <= 512 && debris.stats.maxSimplified <= 512);
  assert.equal(debris.active, 96, 'foreground GPU bodies remain independent and alive');
  assert.equal(hiddenCells.size, 1, 'only the direct gravel epicentre is hidden; the building is never wholesale hidden');
  assert.equal(hiddenCells.has(root), true);
  assert.ok(visibleMoves > 1000, 'frontier pieces visibly move through the existing cells/applyLarge path');
  assert.equal(b.broken, 1001);
  assert.equal(b.cells.every(c => c.state === 2 && c.walls.every(w => !w.enabled)), true);
  assert.equal(b.progress, 501);
  const massHidden = hiddenCells.size, massVisibleMoves = visibleMoves;

  // Building reset cancels any still-falling simplified slots that belong to it
  // even when called on its own; a full debris reset then restores every budget.
  b.reset();
  assert.equal(b.cells.every(c => c.state === 0), true);
  assert.equal(b.pending.length, 0);
  assert.equal(b.broken, 0); assert.equal(b.progress, 0); assert.equal(b.collapse, false);
  assert.equal(b.restored.length, 1001, 'all cells are returned to their original matrices');
  assert.equal(b.frontier.total, 0); assert.equal(b.frontier.dispatched, 0);
  assert.equal(b.frontier.gpu, 0); assert.equal(b.frontier.simple, 0);
  assert.equal(b.frontier.remaining, 0); assert.equal(b.frontier.chunks, 0);
  assert.equal(debris.simpleActive, 0);

  hiddenCells.clear(); visibleMoves = 0; b.restored = [];
  b.impact(root.p, AXIS, root, 0);
  for (let i = 0; i < 16; i++) { b.update(.1); debris.update(.1); }
  assert.ok(debris.simpleActive > 0, 'second run has simplified pieces in flight before reset');
  const activeBeforeReset = debris.simpleActive;
  b.reset();
  assert.equal(debris.simpleActive, 0, 'building reset cancels its in-flight simplified transforms');
  assert.equal(debris.simpleFree.length, 512);
  assert.equal(debris.simple.every(e => !e.active), true);
  assert.equal(b.pending.length, 0);
  debris.reset();
  assert.equal(debris.world.live, 1);
  assert.equal(debris.active, 0);
  assert.equal(debris.large.length, 0);
  assert.equal(debris.simpleActive, 0);
  assert.equal(debris.simpleFree.length, 512);
  t.diagnostic('MASS_FRONTIER_STATS ' + JSON.stringify({
    cells: 1000, frames, chunks: chunks.length, near: nearCount,
    simplified: 96 + chunks.length, maxSimplePerFrame,
    peakSimple, activeBeforeReset, hidden: massHidden, visibleMoves: massVisibleMoves
  }));
});

// Real-geometry hollow shell: perimeter wall panels + interior floor slabs.
// Every box is an ordinary solid Building part, so anchors/near/plates come
// from the production pre-cut cell pipeline rather than synthetic wiring.
function shellBoxes(x0, x1, z0, z1, levels, out) {
  const rows = levels * 2, rowH = 1.8, t = .5;
  const nx = Math.max(1, Math.round((x1 - x0) / 2)), nz = Math.max(1, Math.round((z1 - z0) / 2));
  const pw = (x1 - x0) / nx, pd = (z1 - z0) / nz;
  for (let k = 0; k < rows; k++) {
    const y = k * rowH + rowH * .5;
    for (let i = 0; i < nx; i++) {
      const x = x0 + (i + .5) * pw;
      out.push({ x, y, z: z0, w: pw + .0006, h: rowH, d: t });
      out.push({ x, y, z: z1, w: pw + .0006, h: rowH, d: t });
    }
    for (let i = 0; i < nz; i++) {
      const z = z0 + (i + .5) * pd;
      out.push({ x: x0, y, z, w: t, h: rowH, d: pd + .0006 });
      out.push({ x: x1, y, z, w: t, h: rowH, d: pd + .0006 });
    }
  }
  const sx0 = x0 + t * .5, sx1 = x1 - t * .5, sz0 = z0 + t * .5, sz1 = z1 - t * .5;
  const nxS = Math.max(1, Math.ceil((sx1 - sx0) / 2.4)), nzS = Math.max(1, Math.ceil((sz1 - sz0) / 2.4));
  const sw = (sx1 - sx0) / nxS, sd = (sz1 - sz0) / nzS;
  for (let l = 1; l <= levels; l++) {
    const y = l * rowH * 2 + .135;
    for (let i = 0; i < nxS; i++) for (let j = 0; j < nzS; j++)
      out.push({ x: sx0 + (i + .5) * sw, y, z: sz0 + (j + .5) * sd, w: sw + .0006, h: .27, d: sd + .0006 });
  }
  return out;
}

test('real hollow shell: clearing first-floor walls to a tiny edge strip sheds the upper wing in bottom-up stages, untouched neighbours stay intact', (t) => {
  const game = realGame();
  const boxes = [];
  shellBoxes(0, 14, 0, 12, 4, boxes);          // large intact main wing
  shellBoxes(15, 29, 0, 8, 2, boxes);          // wing whose bottom row is visually cleared
  const mesh = instancedBoxes(boxes, { instanceKind: 'box' });
  const building = new Building(game, { nodes: [mesh], barriers: [{ enabled: true }] }, 0);
  const otherBoxes = shellBoxes(60, 72, 0, 8, 2, []);
  const otherMesh = instancedBoxes(otherBoxes, { instanceKind: 'box' });
  const other = new Building(game, { nodes: [otherMesh], barriers: [{ enabled: true }] }, 1);
  const otherBefore = otherMesh.getMatrixAt(0, new Matrix4()).clone();

  assert.equal(building.local, true, 'real stage geometry builds local layer bands and plates');
  const total = building.cells.length;
  const wingA = building.cells.filter(c => c.p.x < 14.5);
  const wingB = building.cells.filter(c => c.p.x > 14.5);
  assert.ok(wingA.length > 100 && wingB.length > 60, 'both wings are real multi-storey cell assemblies');
  const groundB = wingB.filter(c => c.ground);
  const strip = [groundB.filter(c => c.p.z > 7.4).sort((a, b) => a.p.x - b.p.x)[1]];
  assert.equal(strip.length, 1, 'one grounded edge panel is the tiny root');
  assert.ok(building.anchors.has(strip[0]), 'strip is a real ground anchor, not tampered anchors metadata');
  const cleared = groundB.filter(c => !strip.includes(c));
  assert.ok(cleared.length >= 18);
  // Visually clear the rest of the first floor (already broken cells), while
  // leaving Building.anchors and every cell.ground flag untouched.
  for (const c of cleared) { c.state = 2; building.broken++; for (const w of c.walls) w.enabled = false; }
  const remaining = building.cells.filter(c => !c.state);
  assert.equal(building.connected().size, remaining.length, 'legacy global connectivity still lets the whole wing hover on the strip');
  assert.equal(strip.every(c => c.ground && c.state === 0), true);

  const farGroundAbove = wingB.find(c => !c.state && c.p.y > 2 && c.p.y < 4 && c.p.x > 26 && c.p.z > 2);
  assert.ok(farGroundAbove, 'pick an upper wing panel far from the strip to trigger evaluation');
  building.impact(farGroundAbove.p, AXIS, farGroundAbove, 0);
  assert.equal(building.collapse, false, 'shedding one wing stays below the 18% cumulative collapse trigger');
  const queued = queuedCells(building);
  assert.equal(new Set(queued).size, queued.length, 'no cell is queued twice');
  const lost = wingB.filter(c => c.state === 1 && c !== farGroundAbove);
  const keptB = wingB.filter(c => c.state === 0);
  assert.ok(lost.length > 50, 'upper wing cells lose effective bottom connection even though global connectivity held them');
  assert.equal(wingA.every(c => c.state === 0), true, 'main wing remains intact and is not linked to neighbour damage');
  assert.equal(queuedCells(building).some(c => wingA.includes(c)), false, 'no main-wing cell is pulled into the wing queue');
  // Every remaining wing-B cell is in the local retention window of the real
  // grounded strip (vertical column + short lateral shelf), never far hover.
  assert.ok(keptB.length > 0 && keptB.length < lost.length, 'a conservative local shelf survives around the strip');
  for (const c of keptB) {
    const nearStrip = Math.hypot(c.p.x - strip[0].p.x, c.p.z - strip[0].p.z) <= 8.0;
    assert.equal(nearStrip, true, 'surviving wing cells stay on the local shelf around the anchored strip, never far hover');
  }
  // Real staged release: bottom layers shed before upper layers, with multiple
  // distinct pending times from the two local propagation rounds.
  const times = [...new Set(building.pending.map(b => +b.at.toFixed(4)))].sort((a, b) => a - b);
  assert.ok(times.length >= 4, 'wing failure is released as multiple real stages');
  const byBand = new Map();
  for (const batch of building.pending) for (const c of batch.cells) {
    if (!wingB.includes(c)) continue;
    const arr = byBand.get(c.band) || []; arr.push(batch.at - building.time); byBand.set(c.band, arr);
  }
  const firstWave = band => Math.min(...(byBand.get(band) || [Infinity]));
  assert.ok(firstWave(1) < firstWave(2) && firstWave(2) < firstWave(3),
    'first-wave release times are strictly ordered bottom-up by layer band');
  const spread = Math.max(...times) - Math.min(...times);
  assert.ok(spread > .5, 'stages span real time instead of dumping the wing in one frame');
  assert.equal(other.cells.every(c => c.state === 0 && c.walls.every(w => w.enabled)), true, 'neighbouring building is not linked');
  assert.equal(sameMatrix(otherMesh.getMatrixAt(0, new Matrix4()), otherBefore), true);
  t.diagnostic('LOCAL_SHELL ' + JSON.stringify({ cells: total, wingA: wingA.length, wingB: wingB.length, strip: strip.length, lost: lost.length, kept: keptB.length, stages: times.length }));
});

test('laser cutter opens a compact hole at once, syncs collision, and a stroke cuts the whole path without radius multipliers', () => {
  const game = realGame();
  const list = [];
  for (let i = 0; i < 10; i++) list.push({ x: (i - 4.5) * 1.6, y: .9, z: 0, w: 1.6, h: 1.8, d: .5 });
  const mesh = instancedBoxes(list, { instanceKind: 'box' });
  const building = new Building(game, { nodes: [mesh], barriers: [{ enabled: true }] }, 5);
  const wall = building.cells.filter(c => c.p.y > .5 && c.p.y < 1.5).sort((a, b) => a.p.x - b.p.x);
  assert.equal(wall.length, 10, 'ten grounded wall panels form one continuous wall');
  const centre = wall[5];
  // A single contact opens exactly one compact cell, costs exactly one direct
  // credit (never scaled by a blast radius), and disables its walk walls now.
  const opened = building.cutSegment(centre.p, centre.p, AXIS, centre);
  assert.equal(opened, 1);
  assert.equal(centre.state, 1);
  assert.equal(building.progress, 1);
  assert.equal(building.collapse, false, 'one laser hole does not erase the building');
  assert.equal(wall.filter(c => c.state === 1).length, 1);
  assert.equal(centre.walls.length > 0, true);
  assert.equal(centre.walls.every(w => !w.enabled), true, 'collision matches the new hole synchronously');
  const gravel = building.pending.find(x => x.gravel);
  assert.ok(gravel && gravel.cells.length === 1 && gravel.cells[0] === centre);
  assert.ok(gravel.at - building.time <= .03, 'laser release delay is shortened so the hole appears immediately');
  building.update(.031);
  assert.equal(centre.state, 2);
  assert.equal(building.broken, 1);

  // Sweeping the beam across the wall carves every cell between the two hit
  // points: no gaps between fixed ticks or frames.
  building.reset();
  const stroke = building.cutSegment(wall[0].p, wall[3].p, AXIS, wall[0]);
  assert.equal(stroke, 4, 'the interpolated stroke opens all four crossed panels');
  assert.equal(wall.slice(0, 4).every(c => c.state === 1), true);
  assert.equal(new Set(queuedCells(building)).size, building.cells.length, 'every queued cell appears once');
  assert.equal(building.progress, 4, 'one credit per crossed cell (remaining collapse cells add zero credit), no radius multiplier');
  assert.equal(building.collapse, true, '18% cumulative threshold is reached at 4/10 cells');
  const ops = readFileSync(new URL('../src/rime/ordnance.js', import.meta.url), 'utf8');
  const reach = Number((ops.match(/LASER_REACH=(\d+)/) || [])[1]);
  assert.ok(reach >= 40 && reach <= 60, 'finite laser reach stays in the 40-60 m visual/gameplay band');
  assert.equal(/20\.85/.test(ops), false, 'mid/far targets are not dropped by an old near-only spark cutoff');
  assert.equal(/fire\(kind="rocket"(?:,[^)]*)?\)/.test(ops) && /laserCut\(r\)/.test(ops), true, 'laser uses the per-cell cutter path');
});

test('laser cutter: near and far hits open identical compact holes, no distance falloff inside the 40-60 m reach, and nothing beyond it', () => {
  const makeWall = x0 => {
    const game = realGame();
    const list = [];
    for (let i = 0; i < 10; i++) list.push({ x: x0 + (i - 4.5) * 1.6, y: .9, z: 0, w: 1.6, h: 1.8, d: .5 });
    const mesh = instancedBoxes(list, { instanceKind: 'box' });
    const b = new Building(game, { nodes: [mesh], barriers: [{ enabled: true }] }, 6);
    return { b, game };
  };
  const swipe = (wall, dist) => {
    const r = Object.create(Rockets.prototype);
    r.game = wall.game; r.laserOn = true; r.laserPrev = null; r.laserSpark = 0;
    r.beam = { visible: false }; r.beamHalo = { visible: false };
    r.flash = { position: new Vector3(), intensity: 0, _laser: false };
    r.laserTransform = () => {};
    r.emitCutSparks = () => {};
    const target = wall.b.cells.slice().sort((a, b) => a.p.x - b.p.x)[5];
    const hit = { stage: wall.b, cell: target, part: target.parts[0], point: target.p.clone() };
    r.laserRay = () => ({ dir: AXIS, hit, dist, target: target.p.clone(), muzzle: target.p.clone() });
    r.updateLaser(.016);
    return target;
  };
  const near = makeWall(0), far = makeWall(200), beyond = makeWall(400);
  const nearCell = swipe(near, 5.5);
  const farCell = swipe(far, 50);
  swipe(beyond, 56);
  assert.equal(nearCell.state, 1);
  assert.equal(farCell.state, 1, 'a 50 m hit cuts the same cell immediately');
  assert.equal(near.b.progress, 1);
  assert.equal(far.b.progress, 1, 'damage does not fall off with distance');
  assert.equal(nearCell.walls.every(w => !w.enabled) && farCell.walls.every(w => !w.enabled), true,
    'walk collision is disabled synchronously at both near and far range');
  assert.equal(near.b.collapse || far.b.collapse, false, 'one compact hole still does not erase the building');
  assert.equal(beyond.b.progress, 0, 'nothing is cut beyond the finite reach');
  assert.equal(beyond.b.cells.every(c => c.state === 0 && c.walls.every(w => w.enabled)), true);
  near.b.update(.03); far.b.update(.03);
  assert.equal(near.b.broken, 1); assert.equal(far.b.broken, 1);
});

test('geometry detail: fractured shard geometry carries irregular corners, exposed fracture colours and local chip clusters inside the same 64-slot pool', async () => {
  const game = debrisGame();
  const debris = await readyDebris(game);
  assert.equal(debris.small.length, 64, 'local chip clusters are merged into existing pooled instances, no extra resident count');
  assert.equal(debris.caps.simplified, 512);
  assert.equal(debris.caps.active, 96);
  const g0 = debris.small[0].mesh.geometry, g1 = debris.small[1].mesh.geometry;
  assert.notEqual(g0, g1, 'shards keep per-slot generated detail');
  assert.ok(g0.attributes.position.array.length > 120, 'shard geometry has chipped irregular rings, not a 3-quad wedge');
  const col = g0.attributes.color.array, pos = g0.attributes.position.array;
  assert.equal(col.length, pos.length, 'per-vertex colour is present for fracture face材');
  let minZ = Infinity, maxZ = -Infinity, warm = 0, cool = 0;
  for (let i = 0; i < col.length; i += 3) {
    if (col[i] > col[i + 2] * 1.12 && col[i] > .35) warm++;
    if (col[i] < col[i + 2] * 1.02 && col[i] < .5) cool++;
  }
  for (let i = 1; i < pos.length; i += 3) { minZ = Math.min(minZ, pos[i]); maxZ = Math.max(maxZ, pos[i]); }
  assert.ok(maxZ - minZ > .08, 'shard has real thickness');
  assert.ok(warm > 0 && cool > 0, 'exposed warm fracture aggregate contrasts with dark weathered outer faces');
});
