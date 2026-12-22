// Destructible scenery groups. These are abstract game blocks, not a structural
// engineering model: solid-looking panels are grouped into compact cells, the
// cells touch/overlap in a spatial graph, and only explicit ground cells anchor
// a building. Exterior trim, glass and roofs are assigned to the game group they
// belong to so damaged supports can take them down with the rest of the group.
(function (R, T) {
  if (!R || !T) return;
  const hidden = new T.Matrix4().makeTranslation(0, -2000, 0);
  const result = new T.Matrix4();
  const sample = new T.Matrix4();
  const pickMatrix = new T.Matrix4(), pickInstance = new T.Matrix4();
  const UP = new T.Vector3(0, 1, 0);

  // Compact cells matched to the narrower survival panels (~0.9-2.4 m).
  const CELL = Object.freeze({ x: 2.5, y: 1.9, z: 2.5 });
  const MAX_CELL = Object.freeze({ x: 3.0, y: 2.15, z: 3.0 });
  const LINK_GAP = .16;
  const ATTACH_REACH = 1.8;
  const LARGE_DECOR = 5.2;
  const GROUND_LOW = .35;
  const GROUND_HIGH = .58;
  const SPATIAL = 4.5;
  const TIE_BUCKET = 6;
  // Only a few thin wall slices carrying an obvious upright window stay
  // clustered; every other cell drops as one independent compact rigid body.
  const WINDOW_SLICES = 4;
  const WINDOW_MIN_EDGE = 1.25;
  // 6.4 m covers the widest teaching-block window slabs (~6.1 m) as one thin
  // wall slice; still far below the old 9.2 x 7.2 x 9.2 batch envelope.
  const SLICE_MAX = Object.freeze({ cells: 6, x: 6.4, y: 3.6, z: 6.4, thick: 1.25 });
  const RELEASE_PER_TICK = 18;
  // Masks (> GPU active cap) use an independent simplified-fall frontier:
  // nearest cells stay GPU-priority, adjacent far cells are grouped into
  // modest slabs and fall visibly without waiting for a three-avbd slot.
  const MASS_RELEASE = 128;
  const MASS_GPU_BODIES = 96;
  const SIMPLE_CHUNK_CELLS = 12;
  const SIMPLE_CHUNK_MAX = Object.freeze({ x: 10.5, y: 7.8, z: 10.5 });
  const SIMPLE_RELEASE_PER_TICK = 32;
  const SIMPLE_WAIT = .45;
  const SCAN_PER_TICK = 512;
  // Cumulative collapse share (trial value for this round). Direct laser hits
  // open one compact cell at a time; a single contact never scales by radius.
  const COLLAPSE_SHARE = .18;
  // Game-scale local support: layer bands + lateral floor/plate components.
  // A plate keeps lateral load sharing only while enough of its original
  // bottom-support zones survive; otherwise cells outside the local retention
  // window around surviving supports shed in bottom-up stages.
  const LOCAL_BAND = 2.2;
  const LOCAL_ZONE = 2.8;
  const LOCAL_LAT_GAP = .22;
  const LOCAL_RETENTION = 1.4;
  const LOCAL_MIN_SUPPORT = .6;
  const LOCAL_ROUNDS = 2;
  // Whole-structure overturning check: the standing mass needs a minimum
  // grounded base and its centre of mass must project inside the live support
  // footprint. Destroying three walls of a small house leaves one narrow wall
  // whose support footprint cannot carry the upper mass, so it topples as well.
  const GROUND_MIN_SHARE = .32;
  const GROUND_COM_MARGIN = .45;
  const LASER_CUT_DELAY = .02;
  const LASER_CUT_TOL = .16;
  const LASER_STROKE_STEP = .24;
  const LASER_STROKE_MAX = 12;
  function zoneKey(p) {
    return Math.floor(p.x / LOCAL_ZONE) + ',' + Math.floor(p.z / LOCAL_ZONE);
  }
  function pointBoxDistanceSq(b, x, y, z) {
    const dx = Math.max(b.min.x - x, 0, x - b.max.x);
    const dy = Math.max(b.min.y - y, 0, y - b.max.y);
    const dz = Math.max(b.min.z - z, 0, z - b.max.z);
    return dx * dx + dy * dy + dz * dz;
  }

  function cellKey(x, y, z) {
    return Math.floor(x / CELL.x) + ',' + Math.floor(y / CELL.y) + ',' + Math.floor(z / CELL.z);
  }
  function bucketKey(x, y, z) { return x + ',' + y + ',' + z; }
  function spread3(v) {
    v &= 1023;
    v = (v | (v << 16)) & 0x030000ff;
    v = (v | (v << 8)) & 0x0300f00f;
    v = (v | (v << 4)) & 0x030c30c3;
    v = (v | (v << 2)) & 0x09249249;
    return v;
  }
  function morton(x, y, z) { return spread3(x) | (spread3(y) << 1) | (spread3(z) << 2); }
  function boxDistanceSq(a, b) {
    const dx = Math.max(a.min.x - b.max.x, b.min.x - a.max.x, 0);
    const dy = Math.max(a.min.y - b.max.y, b.min.y - a.max.y, 0);
    const dz = Math.max(a.min.z - b.max.z, b.min.z - a.max.z, 0);
    return dx * dx + dy * dy + dz * dz;
  }
  function fits(bounds, part, max) {
    if (bounds.min.x > bounds.max.x) return true;
    return Math.max(bounds.max.x, part.max.x) - Math.min(bounds.min.x, part.min.x) <= max.x &&
      Math.max(bounds.max.y, part.max.y) - Math.min(bounds.min.y, part.min.y) <= max.y &&
      Math.max(bounds.max.z, part.max.z) - Math.min(bounds.min.z, part.min.z) <= max.z;
  }
  function putBucket(map, value, bounds, size, pad) {
    const x0 = Math.floor((bounds.min.x - pad) / size), x1 = Math.floor((bounds.max.x + pad) / size);
    const y0 = Math.floor((bounds.min.y - pad) / size), y1 = Math.floor((bounds.max.y + pad) / size);
    const z0 = Math.floor((bounds.min.z - pad) / size), z1 = Math.floor((bounds.max.z + pad) / size);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const key = bucketKey(x, y, z);
      let list = map.get(key);
      if (!list) map.set(key, list = []);
      list.push(value);
    }
  }

  // Walking collision: only wall-like parts intersecting body height become
  // colliders. Broad floor slabs are excluded, and wall pieces are merged per
  // cell into a few boxes (rotated walls become short axis-aligned chords)
  // instead of one collider per fine part.
  const WALK_MIN_Y = .08;
  // Wall pieces that begin at ground level cover the whole body height; pieces
  // starting on the next storey (~1.8 m up) are left out so a broken ground
  // cell opens a clean standing gap instead of a half-height lintel.
  const WALK_MAX_Y = 1.6;
  const WALL_SEGMENT = .9;
  function localRect(part, x0, x1, z0, z1, y0, y1) {
    const e = part.matrix.elements;
    let l = Infinity, r = -Infinity, b = Infinity, f = -Infinity;
    for (const x of [x0, x1]) for (const z of [z0, z1]) {
      const wx = e[0] * x + e[8] * z + e[12];
      const wz = e[2] * x + e[10] * z + e[14];
      if (wx < l) l = wx; if (wx > r) r = wx;
      if (wz < b) b = wz; if (wz > f) f = wz;
    }
    return { l, r, b, f, y0, y1 };
  }
  function wallRects(part) {
    if (!part || part.glass || !part.bounds || !part.size || !part.node) return null;
    const geo = part.node.geometry;
    if (!geo || geo.type !== 'BoxGeometry') return null;
    const bounds = part.bounds, size = part.size;
    if (bounds.max.y <= WALK_MIN_Y || bounds.min.y >= WALK_MAX_Y - 1e-3) return null;
    if (size.y < .55) return null;
    // Broad low floor slabs/platforms are walkable ground, not walls.
    if (size.y <= 1.05 && Math.min(size.x, size.z) >= 1.7 && Math.max(size.x, size.z) >= 2.8) return null;
    const y0 = Math.max(0, bounds.min.y), y1 = bounds.max.y;
    const bb = geo.boundingBox;
    if (!part.matrix || !part.matrix.elements || !bb)
      return [{ l: bounds.min.x, r: bounds.max.x, b: bounds.min.z, f: bounds.max.z, y0, y1 }];
    const e = part.matrix.elements;
    const sx = Math.hypot(e[0], e[1], e[2]) || 1;
    if (Math.abs(e[0]) / sx > .985 || Math.abs(e[2]) / sx > .985)
      return [localRect(part, bb.min.x, bb.max.x, bb.min.z, bb.max.z, y0, y1)];
    // Rotated walls: approximate the oriented rectangle with short AABB chords.
    const sz = Math.hypot(e[8], e[9], e[10]) || 1;
    const lx = (bb.max.x - bb.min.x) * sx, lz = (bb.max.z - bb.min.z) * sz;
    const out = [];
    if (lx >= lz) {
      const n = Math.max(1, Math.ceil(lx / WALL_SEGMENT));
      for (let i = 0; i < n; i++) {
        const a = bb.min.x + (bb.max.x - bb.min.x) * i / n;
        const b = bb.min.x + (bb.max.x - bb.min.x) * (i + 1) / n;
        out.push(localRect(part, a, b, bb.min.z, bb.max.z, y0, y1));
      }
    } else {
      const n = Math.max(1, Math.ceil(lz / WALL_SEGMENT));
      for (let i = 0; i < n; i++) {
        const a = bb.min.z + (bb.max.z - bb.min.z) * i / n;
        const b = bb.min.z + (bb.max.z - bb.min.z) * (i + 1) / n;
        out.push(localRect(part, bb.min.x, bb.max.x, a, b, y0, y1));
      }
    }
    return out;
  }
  function mergeWallRects(rects) {
    const groups = [];
    for (const r of rects) {
      if (r.r - r.l < .015 || r.f - r.b < .015) continue;
      const ra = (r.r - r.l) * (r.f - r.b);
      let best = -1, bestScore = Infinity;
      for (let i = 0; i < groups.length; i++) {
        const g = groups[i];
        if (Math.min(g.y1, r.y1) - Math.max(g.y0, r.y0) < -.12) continue;
        const l = Math.min(g.l, r.l), rr = Math.max(g.r, r.r), b = Math.min(g.b, r.b), f = Math.max(g.f, r.f);
        const area = (rr - l) * (f - b);
        if (area > (g.area + ra) * 1.35 + .03) continue;
        const score = area - g.area - ra;
        if (score < bestScore) { bestScore = score; best = i; }
      }
      if (best >= 0) {
        const g = groups[best];
        g.l = Math.min(g.l, r.l); g.r = Math.max(g.r, r.r);
        g.b = Math.min(g.b, r.b); g.f = Math.max(g.f, r.f);
        g.area = (g.r - g.l) * (g.f - g.b);
        g.y0 = Math.min(g.y0, r.y0); g.y1 = Math.max(g.y1, r.y1);
      } else groups.push({ l: r.l, r: r.r, b: r.b, f: r.f, y0: r.y0, y1: r.y1, area: ra });
    }
    return groups;
  }

  class Building {
    constructor(game, set, index) {
      this.game = game;
      this.set = set;
      this.index = index;
      this.generation = 0;
      this.cells = [];
      this.parts = new Map();
      this.nodes = [];
      this.pending = [];
      this.dirty = new Set();
      this.glass = new Set();
      this.barriers = set.barriers || game.space.boxes.slice(set.first, set.end);
      for (const barrier of this.barriers) barrier.stage = this;
      // Large continuous shells that cannot become compact rigid cells (the
      // grandstand's tensile canopy) stay rendered with the intact stage and
      // disappear when the whole stage collapses; reset restores them.
      this.extras = (set.extras || []).filter(node => node && node.isMesh);
      this.extrasRest = this.extras.map(node => [node, node.visible]);
      this.time = this.hits = this.broken = this.progress = 0;
      this.collapse = false;
      this.bounds = new T.Box3();
      this.anchors = new Set();
      this.rest = [];
      this.windowSlices = [];
      this.local = false;
      this.localGrid = null;
      this.localBands = [];
      this.plateBase = new Map();
      this.rand = R.random(57091 + index);
      this.frontier = { total: 0, dispatched: 0, gpu: 0, simple: 0, remaining: 0, chunks: 0 };
      this.caps = Object.freeze({
        release: RELEASE_PER_TICK, massRelease: MASS_RELEASE, massGpu: MASS_GPU_BODIES,
        simpleChunkCells: SIMPLE_CHUNK_CELLS, simplePerTick: SIMPLE_RELEASE_PER_TICK,
        simpleWait: SIMPLE_WAIT
      });

      for (const node of set.nodes) {
        if (!node || !node.geometry) continue;
        const user = node.userData || {};
        // Trees and planted foliage are landscape rooted in the ground, not
        // building panels. Leave those scene nodes completely untouched.
        if (user.staticScenery || user.instanceKind === 'leaf') continue;
        node.updateMatrix();
        const count = node.isInstancedMesh ? node.count : 1;
        let used = false;
        for (let i = 0; i < count; i++) {
          let matrix;
          if (node.isInstancedMesh) { node.getMatrixAt(i, sample); matrix = sample.clone(); }
          else matrix = node.matrix.clone();
          if (!this.record(node, node.isInstancedMesh ? i : -1, matrix)) continue;
          used = true;
        }
        if (!used) continue;
        this.nodes.push(node);
        this.rest.push([node, node.visible, node.frustumCulled]);
        if (node.isInstancedMesh) node.instanceMatrix.setUsage(T.DynamicDrawUsage);
      }
      this.center = R.V();
      if (this.bounds.min.x > this.bounds.max.x) {
        this.createLinks();
        this.reset();
        return;
      }
      this.center = this.bounds.getCenter(R.V());

      const solids = [];
      for (const list of this.parts.values()) for (const part of list) {
        if (!part) continue;
        part.solid = part.node.geometry.type === 'BoxGeometry' &&
          part.size.y > .21 && Math.max(part.size.x, part.size.z) > 1.2 &&
          Math.min(part.size.x, part.size.z) > .11;
        if (part.solid) solids.push(part);
      }

      const grid = new Map();
      const loose = new Map();
      const add = (part, cell) => {
        cell.bounds.union(part.bounds);
        cell.bounds.getCenter(cell.p);
        cell.parts.push(part);
        part.cell = cell;
        if (part.solid && part.bounds.min.y <= GROUND_LOW && part.bounds.max.y >= GROUND_HIGH)
          cell.ground = true;
      };
      const cellFrom = (map, key, part, max) => {
        let list = map.get(key);
        if (!list) map.set(key, list = []);
        let cell = list.find(c => fits(c.bounds, part.bounds, max));
        if (!cell) {
          cell = { parts: [], bounds: new T.Box3(), p: new T.Vector3(), near: [], walls: [], state: 0, ground: false };
          list.push(cell);
          this.cells.push(cell);
        }
        return cell;
      };

      for (const part of solids) {
        const key = cellKey(part.p.x, part.p.y, part.p.z);
        add(part, cellFrom(grid, key, part, MAX_CELL));
      }

      const nearestSolid = part => {
        const p = part.p;
        let best = null, bestD = ATTACH_REACH * ATTACH_REACH + 1e-9, bestC = Infinity;
        const x0 = Math.floor((p.x - ATTACH_REACH) / CELL.x) - 1, x1 = Math.floor((p.x + ATTACH_REACH) / CELL.x) + 1;
        const y0 = Math.floor((p.y - ATTACH_REACH) / CELL.y) - 1, y1 = Math.floor((p.y + ATTACH_REACH) / CELL.y) + 1;
        const z0 = Math.floor((p.z - ATTACH_REACH) / CELL.z) - 1, z1 = Math.floor((p.z + ATTACH_REACH) / CELL.z) + 1;
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
          const list = grid.get(bucketKey(x, y, z));
          if (!list) continue;
          for (const cell of list) {
            const d = boxDistanceSq(part.bounds, cell.bounds);
            if (d > ATTACH_REACH * ATTACH_REACH) continue;
            if (part.glass) {
              // A pane touches several wall panels along its edges; attach it
              // to the panel behind its own centre so the rigid body stays a
              // compact wall slice instead of reaching to a corner neighbour.
              const cd = p.distanceToSquared(cell.p);
              if (cd < bestC - 1e-9 || (Math.abs(cd - bestC) <= 1e-9 && d < bestD)) {
                best = cell; bestD = d; bestC = cd;
              }
            } else if (d < bestD) { best = cell; bestD = d; }
          }
        }
        return best;
      };

      for (const list of this.parts.values()) for (const part of list) {
        if (part.solid) continue;
        const span = Math.max(part.size.x, part.size.y, part.size.z);
        const large = !part.glass && span > LARGE_DECOR;
        let cell = large ? null : nearestSolid(part);
        if (!cell) {
          if (large) cell = cellFrom(new Map(), 'single', part, MAX_CELL);
          else cell = cellFrom(loose, 'd:' + cellKey(part.p.x, part.p.y, part.p.z), part, MAX_CELL);
        }
        add(part, cell);
      }

      for (const cell of this.cells) cell.bounds.getCenter(cell.p);
      this.buildWindowSlices();
      this.createLinks();
      this.prepareLocal();
      this.reset();
    }

    // Retain at most WINDOW_SLICES compact, single-plane wall slices behind
    // clearly visible upright windows. Each slice moves as one body so the pane
    // and its supporting wall panels stay together; all other cells stay single.
    buildWindowSlices() {
      const slices = this.windowSlices = [];
      for (const c of this.cells) c.slice = null;
      const panes = [];
      for (const list of this.parts.values()) for (const part of list) {
        if (!part || !part.glass) continue;
        const s = part.size;
        if (s.y < WINDOW_MIN_EDGE || Math.min(s.x, s.y, s.z) > .45) continue;
        const axis = s.x <= s.z ? 'x' : 'z';
        const across = axis === 'x' ? s.z : s.x;
        if (across < WINDOW_MIN_EDGE) continue;
        panes.push({ part, axis, area: across * s.y });
      }
      panes.sort((a, b) => b.area - a.area);
      const used = new Set();
      const spans = (b, k) => k === 'x' ? b.max.x - b.min.x : k === 'z' ? b.max.z - b.min.z : b.max.y - b.min.y;
      const thinOf = b => {
        const sx = b.max.x - b.min.x, sy = b.max.y - b.min.y, sz = b.max.z - b.min.z;
        return sx <= sy && sx <= sz ? 'x' : sy <= sz ? 'y' : 'z';
      };
      let tried = 0;
      for (const pane of panes) {
        if (slices.length >= WINDOW_SLICES || tried >= 32) break;
        const owner = pane.part.cell;
        if (!owner || used.has(owner) || owner.slice) continue;
        if (thinOf(owner.bounds) !== pane.axis || spans(owner.bounds, pane.axis) > SLICE_MAX.thick) continue;
        tried++;
        const pb = pane.part.bounds;
        const px = (pb.min.x + pb.max.x) * .5, py = (pb.min.y + pb.max.y) * .5, pz = (pb.min.z + pb.max.z) * .5;
        const pad = .38;
        const cand = [];
        for (const c of this.cells) {
          if (used.has(c) || c.slice || c === owner) continue;
          const b = c.bounds;
          if (thinOf(b) !== pane.axis || spans(b, pane.axis) > SLICE_MAX.thick) continue;
          if (b.max.x + pad < pb.min.x || b.min.x - pad > pb.max.x ||
              b.max.y + pad < pb.min.y || b.min.y - pad > pb.max.y ||
              b.max.z + pad < pb.min.z || b.min.z - pad > pb.max.z) continue;
          const dx = (b.min.x + b.max.x) * .5 - px, dy = (b.min.y + b.max.y) * .5 - py, dz = (b.min.z + b.max.z) * .5 - pz;
          cand.push({ c, d: dx * dx + dy * dy + dz * dz });
        }
        cand.sort((a, b) => a.d - b.d || a.c.p.x - b.c.p.x || a.c.p.y - b.c.p.y || a.c.p.z - b.c.p.z);
        const chosen = [owner];
        const box = owner.bounds.clone();
        const span = new T.Vector3();
        for (const { c } of cand) {
          if (chosen.length >= SLICE_MAX.cells) break;
          if (!chosen.some(o => boxDistanceSq(o.bounds, c.bounds) <= .0625)) continue;
          const next = box.clone().union(c.bounds);
          const size = next.getSize(span);
          if (size.x > SLICE_MAX.x || size.y > SLICE_MAX.y || size.z > SLICE_MAX.z) continue;
          box.min.copy(next.min); box.max.copy(next.max);
          chosen.push(c);
        }
        const slice = { id: slices.length, bounds: box, cells: chosen };
        for (const c of chosen) { c.slice = slice; used.add(c); }
        slices.push(slice);
      }
    }

    record(node, i, matrix) {
      const geometry = node.geometry;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const bounds = geometry.boundingBox.clone().applyMatrix4(matrix);
      const part = {
        node, i, matrix, glass: !!node.userData.breakableGlass,
        p: new T.Vector3(), size: new T.Vector3(), bounds, cell: null
      };
      bounds.getCenter(part.p);
      bounds.getSize(part.size);
      // Flat ground markings/shadows are also rooted scenery, not falling trim.
      if (!part.glass && geometry.type !== 'BoxGeometry' &&
          bounds.max.y <= .18 && Math.max(part.size.x, part.size.z) > 4) return null;
      if (!this.parts.has(node)) this.parts.set(node, []);
      this.parts.get(node)[i < 0 ? 0 : i] = part;
      this.bounds.union(bounds);
      return part;
    }

    // Neighbour graph through a spatial hash: no all-pairs scan of all cells.
    createLinks() {
      this.anchors = new Set(this.cells.filter(c => c.ground));
      for (const c of this.cells) { c.near = []; c.tie = false; }
      const order = new Map();
      const buckets = new Map();
      for (let i = 0; i < this.cells.length; i++) {
        const c = this.cells[i];
        order.set(c, i);
        putBucket(buckets, c, c.bounds, SPATIAL, LINK_GAP);
      }
      const gap2 = LINK_GAP * LINK_GAP;
      for (let i = 0; i < this.cells.length; i++) {
        const a = this.cells[i], b = a.bounds, seen = new Set();
        const x0 = Math.floor((b.min.x - LINK_GAP) / SPATIAL), x1 = Math.floor((b.max.x + LINK_GAP) / SPATIAL);
        const y0 = Math.floor((b.min.y - LINK_GAP) / SPATIAL), y1 = Math.floor((b.max.y + LINK_GAP) / SPATIAL);
        const z0 = Math.floor((b.min.z - LINK_GAP) / SPATIAL), z1 = Math.floor((b.max.z + LINK_GAP) / SPATIAL);
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
          const list = buckets.get(bucketKey(x, y, z));
          if (!list) continue;
          for (const other of list) {
            if (other === a || order.get(other) <= i || seen.has(other)) continue;
            seen.add(other);
            if (boxDistanceSq(a.bounds, other.bounds) <= gap2) { a.near.push(other); other.near.push(a); }
          }
        }
      }
      if (!this.anchors.size) return;

      // Initially loose high decorations must not self-collapse when the level
      // starts, and must not become ground anchors either. Tie each unconnected
      // component to the nearest connected game cell; when that support is
      // removed in play the component disconnects and joins the normal drops.
      const whole = this.connected();
      const missing = this.cells.filter(c => !whole.has(c));
      if (!missing.length) return;
      const targets = new Map();
      const addTarget = c => putBucket(targets, c, c.bounds, TIE_BUCKET, 0);
      for (const c of whole) addTarget(c);
      const size = new T.Vector3();
      this.bounds.getSize(size);
      const maxRadius = Math.hypot(size.x, size.y, size.z) + 12;
      const visited = new Set();
      for (const start of missing) {
        if (whole.has(start) || visited.has(start)) continue;
        const comp = [start];
        visited.add(start);
        for (let q = 0; q < comp.length; q++) for (const n of comp[q].near) {
          if (whole.has(n) || visited.has(n)) continue;
          visited.add(n);
          comp.push(n);
        }
        let bestA = null, bestB = null, bestD = Infinity;
        for (const a of comp) {
          const b = a.bounds;
          let radius = TIE_BUCKET;
          while (radius <= maxRadius) {
            const seen = new Set();
            let hit = null, hitD = Infinity;
            const x0 = Math.floor((b.min.x - radius) / TIE_BUCKET), x1 = Math.floor((b.max.x + radius) / TIE_BUCKET);
            const y0 = Math.floor((b.min.y - radius) / TIE_BUCKET), y1 = Math.floor((b.max.y + radius) / TIE_BUCKET);
            const z0 = Math.floor((b.min.z - radius) / TIE_BUCKET), z1 = Math.floor((b.max.z + radius) / TIE_BUCKET);
            for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
              const list = targets.get(bucketKey(x, y, z));
              if (!list) continue;
              for (const other of list) {
                if (!whole.has(other) || seen.has(other)) continue;
                seen.add(other);
                const d = boxDistanceSq(a.bounds, other.bounds);
                if (d < hitD) { hitD = d; hit = other; }
              }
            }
            if (hit) {
              if (hitD < bestD) { bestD = hitD; bestA = a; bestB = hit; }
              break;
            }
            radius *= 2;
          }
        }
        if (!bestA) continue;
        bestA.near.push(bestB); bestB.near.push(bestA);
        bestA.tie = bestB.tie = true;
        for (const c of comp) { whole.add(c); addTarget(c); }
      }
    }

    // Local layer-band / support-plate model for real stage geometry. It is
    // intentionally coarse and conservative: only solid cells participate,
    // vertical support must come from a touching lower cell, and lateral load
    // sharing inside a band is trusted only while the plate keeps enough of
    // its original bottom-support zones. Detached tied trim keeps the legacy
    // connectivity/tie path (mark local = false).
    prepareLocal() {
      this.local = false;
      this.localGrid = null;
      this.localBands = [];
      this.plateBase = new Map();
      const cells = this.cells;
      if (!cells.length || this.bounds.min.x > this.bounds.max.x) return;
      const grid = new Map();
      const minY = this.bounds.min.y;
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        c.idx = i;
        c.band = Math.floor((c.p.y - minY) / LOCAL_BAND);
        c.structural = !!c.ground || c.parts.some(p => p && p.solid);
        c.sup = [];
        c.lat = [];
        c.local = c.structural;
        c.dropDelay = 0;
        putBucket(grid, c, c.bounds, SPATIAL, .35);
      }
      this.localGrid = grid;
      const structural = cells.filter(c => c.structural);
      if (!structural.length) return;
      this.groundBase = 0;
      for (const c of structural) if (c.ground) this.groundBase++;
      for (const c of structural) {
        for (const n of c.near) {
          if (!n || !n.structural || n === c) continue;
          if (n.p.y < c.p.y - .18) {
            const vgap = Math.max(0, c.bounds.min.y - n.bounds.max.y);
            if (vgap <= .34) c.sup.push(n);
          } else if (n.band === c.band && n.idx > c.idx && Math.abs(n.p.y - c.p.y) < .18) {
            const hx = Math.max(c.bounds.min.x - n.bounds.max.x, n.bounds.min.x - c.bounds.max.x, 0);
            const hz = Math.max(c.bounds.min.z - n.bounds.max.z, n.bounds.min.z - c.bounds.max.z, 0);
            if (Math.hypot(hx, hz) > LOCAL_LAT_GAP) continue;
            const ov = Math.min(c.bounds.max.y, n.bounds.max.y) - Math.max(c.bounds.min.y, n.bounds.min.y);
            const sy = Math.min(c.bounds.max.y - c.bounds.min.y, n.bounds.max.y - n.bounds.min.y);
            if (ov < Math.max(.05, sy * .3)) continue;
            if (boxDistanceSq(c.bounds, n.bounds) > LOCAL_LAT_GAP * LOCAL_LAT_GAP) continue;
            c.lat.push(n); n.lat.push(c);
          }
        }
      }
      // Re-scan lateral edges from the other side as well (near order is not
      // sorted), avoiding duplicate pairs with idx ordering.
      for (const c of structural) {
        for (const n of c.near) {
          if (!n || !n.structural || n === c || n.idx <= c.idx) continue;
          if (n.band !== c.band) continue;
          if (c.lat.includes(n)) continue;
          const hx = Math.max(c.bounds.min.x - n.bounds.max.x, n.bounds.min.x - c.bounds.max.x, 0);
          const hz = Math.max(c.bounds.min.z - n.bounds.max.z, n.bounds.min.z - c.bounds.max.z, 0);
          if (Math.hypot(hx, hz) > LOCAL_LAT_GAP) continue;
          const ov = Math.min(c.bounds.max.y, n.bounds.max.y) - Math.max(c.bounds.min.y, n.bounds.min.y);
          const sy = Math.min(c.bounds.max.y - c.bounds.min.y, n.bounds.max.y - n.bounds.min.y);
          if (ov < Math.max(.05, sy * .3)) continue;
          if (boxDistanceSq(c.bounds, n.bounds) > LOCAL_LAT_GAP * LOCAL_LAT_GAP) continue;
          c.lat.push(n); n.lat.push(c);
        }
      }
      const byBand = new Map();
      for (const c of structural) {
        let list = byBand.get(c.band);
        if (!list) byBand.set(c.band, list = []);
        list.push(c);
      }
      const bands = [...byBand.keys()].sort((a, b) => a - b)
        .map(k => byBand.get(k).sort((a, b) => a.p.y - b.p.y || a.idx - b.idx));
      this.localBands = bands;
      const effective = new Set();
      let nextPlate = 0;
      for (const list of bands) {
        const compOf = new Map(), comps = [];
        for (const c of list) {
          if (compOf.has(c)) continue;
          const comp = [c];
          compOf.set(c, comps.length);
          for (let q = 0; q < comp.length; q++) for (const n of comp[q].lat) {
            if (n.band !== c.band || compOf.has(n)) continue;
            compOf.set(n, comps.length); comp.push(n);
          }
          const id = nextPlate++;
          for (const k of comp) k.plateId = id;
          comps.push(comp);
        }
        const direct = new Set();
        for (const c of list) {
          let ok = c.ground;
          if (!ok) for (const s of c.sup) if (effective.has(s)) { ok = true; break; }
          if (ok) { direct.add(c); effective.add(c); }
        }
        for (const comp of comps) {
          const zones = new Set();
          for (const c of comp) if (direct.has(c)) zones.add(zoneKey(c.p));
          this.plateBase.set(comp[0].plateId, zones.size);
          if (zones.size > 0) for (const c of comp) effective.add(c);
          else for (const c of comp) c.local = false;
        }
      }
      this.local = true;
    }

    // One conservative local-support pass. Cells already queued (state != 0)
    // are treated as gone. Returns the cells that lost effective bottom
    // connection outside the retention window; the caller releases them and
    // runs a second pass so dependants above also shed (two-round propagation).
    localPass(point, round) {
      if (!this.local || this.collapse) return [];
      const effective = new Set();
      const lost = [];
      for (const list of this.localBands) {
        const alive = [];
        for (const c of list) if (c.local && !c.state) alive.push(c);
        if (!alive.length) continue;
        const compOf = new Map(), comps = [];
        for (const c of alive) {
          if (compOf.has(c)) continue;
          const comp = [c];
          compOf.set(c, comps.length);
          for (let q = 0; q < comp.length; q++) for (const n of comp[q].lat) {
            if (!n.local || n.state || n.band !== c.band || compOf.has(n)) continue;
            compOf.set(n, comps.length); comp.push(n);
          }
          comps.push(comp);
        }
        const direct = new Set();
        for (const c of alive) {
          let ok = c.ground;
          if (!ok) for (const s of c.sup) if (effective.has(s)) { ok = true; break; }
          if (ok) { direct.add(c); effective.add(c); }
        }
        for (const comp of comps) {
          const seeds = [];
          const zones = new Set();
          for (const c of comp) if (direct.has(c)) { seeds.push(c); zones.add(zoneKey(c.p)); }
          const base = Math.max(1, this.plateBase.get(comp[0].plateId) || 1);
          if (seeds.length && zones.size >= base * LOCAL_MIN_SUPPORT) {
            for (const c of comp) effective.add(c);
            continue;
          }
          if (!seeds.length) {
            for (const c of comp) lost.push(c);
            continue;
          }
          const dist = new Map();
          const queue = [];
          for (const s of seeds) { dist.set(s, 0); queue.push(s); }
          for (let q = 0; q < queue.length; q++) {
            const c = queue[q], d = dist.get(c);
            for (const n of c.lat) {
              if (compOf.get(n) !== compOf.get(c) || dist.has(n)) continue;
              const nd = d + Math.hypot(c.p.x - n.p.x, c.p.z - n.p.z);
              if (nd <= LOCAL_RETENTION + 1e-6) { dist.set(n, nd); queue.push(n); }
            }
          }
          for (const c of comp) {
            if (dist.has(c)) effective.add(c);
            else lost.push(c);
          }
        }
      }
      for (const c of lost) {
        c.dropDelay = .04 + (round - 1) * .3 + Math.min(.8, (c.band || 0) * .2);
      }
      return lost;
    }

    // Lateral / overturning stability of the whole remaining structure. The
    // layer-band pass above answers "is this cell connected to something below
    // it?"; this check answers "can that remaining support base, as a whole,
    // carry the surviving centre of mass without tipping over?". A building
    // whose first floor is gone (zero live ground cells), or whose last wall
    // is a narrow support strip far from the mass centre, fails and collapses.
    stands() {
      if (!this.local || !this.localBands || !this.localBands.length) return true;
      let alive = 0, mass = 0, cx = 0, cz = 0, supports = 0;
      let sx0 = Infinity, sx1 = -Infinity, sz0 = Infinity, sz1 = -Infinity;
      for (const list of this.localBands) for (const c of list) {
        if (!c.local || c.state) continue;
        alive++;
        const b = c.bounds;
        const bx = Math.max(.25, Math.min(8, b.max.x - b.min.x));
        const by = Math.max(.2, Math.min(8, b.max.y - b.min.y));
        const bz = Math.max(.25, Math.min(8, b.max.z - b.min.z));
        const w = bx * by * bz;
        mass += w; cx += c.p.x * w; cz += c.p.z * w;
        if (c.ground) {
          supports++;
          if (b.min.x < sx0) sx0 = b.min.x; if (b.max.x > sx1) sx1 = b.max.x;
          if (b.min.z < sz0) sz0 = b.min.z; if (b.max.z > sz1) sz1 = b.max.z;
        }
      }
      if (!alive) return true;
      if (!supports) return false;
      const base = Math.max(1, this.groundBase || 0);
      if (supports + 1e-9 < base * GROUND_MIN_SHARE) return false;
      cx /= mass; cz /= mass;
      // The centre of mass must sit inside the surviving ground footprint with
      // a margin on every side (never on the edge of the last support strip).
      // Thin one-wall test panels scale the margin down so an intact wall that
      // is only half a metre deep is not mistaken for an overturning one.
      const mx = Math.min(GROUND_COM_MARGIN, (sx1 - sx0) * .25);
      const mz = Math.min(GROUND_COM_MARGIN, (sz1 - sz0) * .25);
      if (!(cx - sx0 >= mx && sx1 - cx >= mx && cz - sz0 >= mz && sz1 - cz >= mz)) return false;
      // Surviving floors must actually sit over the surviving ground footprint.
      // The local-support pass keeps a short retention shelf around any grounded
      // strip so nearby facade cells do not pop off one by one; on a large plan
      // that shelf can leave most of the upper storeys cantilevered over three
      // demolished sides. Weight the overhang and tip the structure if too much
      // of its mass is outside the support rectangle.
      let overhang = 0;
      const padX = Math.max(.5, GROUND_COM_MARGIN), padZ = Math.max(.5, GROUND_COM_MARGIN);
      for (const list of this.localBands) for (const c of list) {
        if (!c.local || c.state || c.ground) continue;
        if (c.p.x >= sx0 - padX && c.p.x <= sx1 + padX && c.p.z >= sz0 - padZ && c.p.z <= sz1 + padZ) continue;
        const b = c.bounds;
        overhang += Math.max(.25, Math.min(8, b.max.x - b.min.x)) *
          Math.max(.2, Math.min(8, b.max.y - b.min.y)) * Math.max(.25, Math.min(8, b.max.z - b.min.z));
      }
      if (overhang > mass * .2) return false;
      return true;
    }

    connected() {
      const queue = [...this.anchors].filter(c => c && !c.state);
      const seen = new Set(queue);
      for (let i = 0; i < queue.length; i++) for (const c of queue[i].near) {
        if (c.state || seen.has(c)) continue;
        seen.add(c);
        queue.push(c);
      }
      return seen;
    }

    // Only replace the tour's broad footprints when a building is hit.
    // Each cell owns a small merged set of removable wall boxes (no per-part
    // flood, no floor-slab blockers) so a broken gap is immediately walkable.
    open() {
      if (this.opened) return;
      this.opened = true;
      const space = this.game.space;
      for (const b of this.barriers) space.set(b, false);
      for (const c of this.cells) {
        if (c.state === 2) continue;
        const rects = [];
        for (const part of c.parts) {
          const r = wallRects(part);
          if (r) for (const piece of r) rects.push(piece);
        }
        for (const g of mergeWallRects(rects)) {
          const w = g.r - g.l, d = g.f - g.b;
          if (w < .02 || d < .02) continue;
          const b = space.add((g.l + g.r) / 2, (g.b + g.f) / 2, w, d, g.y1, g.y0);
          b.stage = this;
          c.walls.push(b);
        }
      }
    }

    hideExtras() {
      for (const node of this.extras || []) node.visible = false;
    }

    reset() {
      this.generation = (this.generation || 0) + 1;
      const debris = this.game && this.game.debris;
      if (debris && typeof debris.cancelSimple === 'function') debris.cancelSimple(this);
      for (const [node, visible] of this.extrasRest || []) node.visible = visible;
      if (this.hits || this.opened) {
        if (this.hits) for (const [node, visible, culled] of this.rest) {
          node.visible = visible;
          node.frustumCulled = culled;
        }
        for (const c of this.cells) {
          for (const wall of c.walls) this.game.space.set(wall, false);
          if (c.state === 2) this.move([c], null);
          c.state = 0;
          c.walls.length = 0;
          c.dropDelay = 0;
        }
        for (const b of this.barriers) this.game.space.set(b, true);
        this.flush();
      }
      this.opened = false;
      this.pending.length = this.time = this.hits = this.broken = 0;
      this.progress = 0;
      this.collapse = false;
      if (!this.frontier) this.frontier = {};
      this.frontier.total = this.frontier.dispatched = this.frontier.gpu = 0;
      this.frontier.simple = this.frontier.remaining = this.frontier.chunks = 0;
      if (this.glass) {
        for (const part of this.glass) this.place(part, part.matrix);
        this.flush();
      }
      this.glass = new Set();
      this.rand = R.random(57091 + this.index);
    }

    move(cells, transform) {
      for (const c of cells) for (const part of c.parts) {
        const matrix = this.glass.has(part) ? hidden : part.matrix;
        this.place(part, transform ? result.multiplyMatrices(transform, matrix) : matrix);
        if (transform) part.node.frustumCulled = false;
      }
    }

    place(part, matrix) {
      const { node, i } = part;
      if (i < 0) {
        matrix.decompose(node.position, node.quaternion, node.scale);
        node.updateMatrixWorld(true);
      } else {
        node.setMatrixAt(i, matrix);
        this.dirty.add(node);
      }
    }

    shatter(part) {
      if (!part.glass || this.glass.has(part)) return false;
      this.glass.add(part);
      this.place(part, hidden);
      this.flush();
      return true;
    }

    flush() {
      for (const node of this.dirty) node.instanceMatrix.needsUpdate = true;
      this.dirty.clear();
    }

    pick(ray) {
      if (this.broken === this.cells.length || !ray.ray.intersectsBox(this.bounds)) return null;
      for (const hit of ray.intersectObjects(this.nodes, false)) {
        const part = this.parts.get(hit.object)?.[hit.instanceId ?? 0];
        if (part && part.cell.state !== 2 && !this.glass.has(part))
          return { distance: hit.distance, stage: this, cell: part.cell, part, point: hit.point, face: hit.face };
      }
      return null;
    }

    // Current rendered world matrix of one recorded part. move()/place() update
    // instance matrices or node transforms in place, so part.matrix (the intact
    // pose) is stale once a cell has detached as debris.
    renderedMatrix(part, out) {
      const node = part.node;
      if (!node) return out.identity();
      node.updateWorldMatrix(true, false);
      if (part.i >= 0 && node.isInstancedMesh && node.instanceMatrix && node.instanceMatrix.array) {
        pickInstance.fromArray(node.instanceMatrix.array, part.i * 16);
        return out.multiplyMatrices(node.matrixWorld, pickInstance);
      }
      return out.copy(node.matrixWorld);
    }

    // Raycast only the visible detached fragments owned by this stage (batches
    // supplied by debris.visibleFragments) at their current rendered pose.
    // Intact cells keep using pick(); broken glass keeps its hidden logic.
    pickFragments(ray, probe, hits, batches) {
      let best = null;
      for (const batch of batches) {
        if (batch.owner !== this) continue;
        for (const cell of batch.cells) {
          for (const part of cell.parts) {
            if (this.glass.has(part)) continue;
            const node = part.node;
            if (!node || !node.visible || !node.parent) continue;
            const geometry = node.geometry;
            if (!geometry) continue;
            if (!geometry.boundingSphere && geometry.computeBoundingSphere) geometry.computeBoundingSphere();
            const sphere = geometry.boundingSphere;
            if (!sphere) continue;
            const matrix = this.renderedMatrix(part, pickMatrix);
            const e = matrix.elements;
            const cx = e[0] * sphere.center.x + e[4] * sphere.center.y + e[8] * sphere.center.z + e[12];
            const cy = e[1] * sphere.center.x + e[5] * sphere.center.y + e[9] * sphere.center.z + e[13];
            const cz = e[2] * sphere.center.x + e[6] * sphere.center.y + e[10] * sphere.center.z + e[14];
            const sx = Math.hypot(e[0], e[1], e[2]), sy = Math.hypot(e[4], e[5], e[6]), sz = Math.hypot(e[8], e[9], e[10]);
            const bound = sphere.radius * Math.max(sx, sy, sz) + 1e-4;
            if (!(bound > 0) || !Number.isFinite(cx + cy + cz + bound)) continue;
            const origin = ray.ray.origin, dir = ray.ray.direction;
            const ox = cx - origin.x, oy = cy - origin.y, oz = cz - origin.z;
            let t = ox * dir.x + oy * dir.y + oz * dir.z;
            if (t < 0) t = 0; else if (t > ray.far) t = ray.far;
            const dx = origin.x + dir.x * t - cx, dy = origin.y + dir.y * t - cy, dz = origin.z + dir.z * t - cz;
            if (dx * dx + dy * dy + dz * dz > bound * bound) continue;
            probe.geometry = geometry;
            probe.material = node.material;
            probe.matrixWorld.copy(matrix);
            hits.length = 0;
            probe.raycast(ray, hits);
            for (const h of hits) {
              if (h.distance > ray.far || (best && h.distance >= best.distance)) continue;
              best = { distance: h.distance, stage: this, cell, part, point: h.point.clone(), face: h.face, matrix: matrix.clone(), debris: true };
            }
          }
        }
      }
      return best;
    }

    // Split a wide cell that fuses several solid panels into one rigid body per
    // panel cluster. Trims, glass and cables attach to their nearest panel.
    // Cells with one panel (and synthetic test cells without part geometry)
    // keep their existing cell identity unchanged.
    splitCell(c) {
      if (!c || c.slice || !c.parts || !c.parts.length) return null;
      const solids = [];
      for (const p of c.parts) if (p && p.solid && p.bounds) solids.push(p);
      if (solids.length < 2) return null;
      const pieces = solids.map(p => ({
        parts: [p], bounds: p.bounds.clone(), p: new T.Vector3(), source: c, state: 0, split: true
      }));
      for (const p of c.parts) {
        if (!p || p.solid || !p.bounds) continue;
        let best = pieces[0], bestD = Infinity;
        for (const piece of pieces) {
          const d = boxDistanceSq(piece.bounds, p.bounds);
          if (d < bestD) { bestD = d; best = piece; }
        }
        best.parts.push(p);
        best.bounds.union(p.bounds);
      }
      for (const piece of pieces) piece.bounds.getCenter(piece.p);
      return pieces;
    }
    queue(cells, at, axis, power, gravel = false, extra = null) {
      const fresh = cells.filter(c => !c.state);
      if (!fresh.length) return null;
      const bounds = new T.Box3();
      for (const c of fresh) {
        c.state = 1;
        if (c.source) c.source.state = 1;
        bounds.union(c.bounds);
      }
      const velocity = axis.clone().multiplyScalar(power);
      velocity.y = power * .43;
      velocity.x += (this.rand() - .5) * 2.5;
      velocity.z += (this.rand() - .5) * 2.5;
      const batch = {
        owner: this, cells: fresh, bounds, velocity, at: this.time + at, gravel,
        units: fresh.length,
        waitAt: null, simpleOnly: !!(extra && extra.simpleOnly),
        chunk: !!(extra && extra.chunk), front: !!(extra && extra.front)
      };
      this.pending.push(batch);
      return batch;
    }

    impact(point, axis, direct, reach) {
      if (!this.hits) this.open();
      this.hits++;
      const r = this.rand;
      // An expanding, irregular game effect. The damage pattern depends on
      // the contact point and prior hits, never a real building model.
      for (const c of this.cells) {
        if (c.state) continue;
        const d = c.bounds.distanceToPoint(point);
        if (c === direct || d < reach * (.78 + .39 * r())) {
          const near = c === direct || d < 1.52;
          const out = R.V().subVectors(c.p, point);
          out.y = 0; out.normalize().addScaledVector(axis, near ? 1.5 : .91).normalize();
          this.queue([c], near ? 0 : .048 + d * .037 + r() * .26, out, near ? 6 + r() * 2 : 2.7 + r() * 3, c === direct);
          this.progress++;
        }
      }
      if (this.local) {
        for (let round = 1; round <= LOCAL_ROUNDS; round++) {
          const lost = this.localPass(point, round);
          if (!lost.length) break;
          this.releaseClusters(lost, point, .5);
        }
      }
      const stable = this.connected();
      this.releaseClusters(this.cells.filter(c => !c.state && !stable.has(c)), point, .5);
      const topple = this.local && !this.collapse && !this.stands();
      if (!this.collapse && (topple || this.progress >= this.cells.length * COLLAPSE_SHARE)) {
        this.collapse = true;
        this.hideExtras();
        this.releaseClusters(this.cells.filter(c => !c.state), point, 0, true);
      }
      this.pending.sort((a, b) => b.at - a.at);
    }

    // Continuous laser stroke on real stage geometry: sample the swept segment
    // between the previous and current hit points and open every compact cell
    // it crosses. A hit opens its hole immediately: the cell is queued with a
    // tiny delay and its walking collision walls are disabled synchronously.
    // No radius multiplier: one crossed cell scores exactly one direct credit.
    cutSegment(a, b, axis, direct = null, reach = LASER_CUT_TOL) {
      if (this.broken === this.cells.length) return 0;
      const targets = new Set();
      if (direct && !direct.state) targets.add(direct);
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const len = Math.hypot(dx, dy, dz);
      const tol2 = reach * reach;
      const seen = new Set();
      const sample = (x, y, z) => {
        const list = this.localGrid && this.localGrid.get(bucketKey(
          Math.floor(x / SPATIAL), Math.floor(y / SPATIAL), Math.floor(z / SPATIAL)));
        if (!list) return;
        for (const c of list) {
          if (c.state || seen.has(c)) continue;
          if (pointBoxDistanceSq(c.bounds, x, y, z) <= tol2) { seen.add(c); targets.add(c); }
        }
      };
      if (len > LASER_STROKE_MAX || len < 1e-6) sample(b.x, b.y, b.z);
      else {
        const steps = Math.max(1, Math.min(64, Math.ceil(len / LASER_STROKE_STEP)));
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          sample(a.x + dx * t, a.y + dy * t, a.z + dz * t);
        }
      }
      if (!targets.size) return 0;
      if (!this.hits) this.open();
      this.hits++;
      const r = this.rand, opened = [];
      let k = 0;
      for (const c of targets) {
        if (c.state) continue;
        const out = R.V().subVectors(c.p, a);
        out.y = 0;
        if (out.lengthSq() < 1e-8) out.set(r() - .5, 0, r() - .5);
        out.normalize();
        if (!this.queue([c], LASER_CUT_DELAY + k * .004, out, 1.6 + r() * 1.1, true)) continue;
        k++;
        this.progress++;
        for (const w of c.walls) if (w.enabled !== false) this.game.space.set(w, false);
        opened.push(c);
      }
      if (!opened.length) return 0;
      if (this.local) {
        for (let round = 1; round <= LOCAL_ROUNDS; round++) {
          const lost = this.localPass(a, round);
          if (!lost.length) break;
          this.releaseClusters(lost, a, .5, false, .45);
        }
      }
      const stable = this.connected();
      this.releaseClusters(this.cells.filter(c => !c.state && !stable.has(c)), a, .5, false, .45);
      const topple = this.local && !this.collapse && !this.stands();
      if (!this.collapse && (topple || this.progress >= this.cells.length * COLLAPSE_SHARE)) {
        this.collapse = true;
        this.hideExtras();
        this.releaseClusters(this.cells.filter(c => !c.state), a, 0, true);
      }
      this.pending.sort((x, y) => y.at - x.at);
      return opened.length;
    }

    releaseClusters(cells, point, credit, wave = false, pace = 1) {
      const fresh = cells.filter(c => !c.state);
      if (!fresh.length) return;
      const r = this.rand;
      const stagedDelay = (center, extra) => {
        if (extra > 0 || wave) {
          const w = wave ? Math.min(.7, Math.max(0, center.y - this.bounds.min.y) * .06) : 0;
          return (.12 + extra + w + Math.sqrt(center.distanceTo(point)) * .04 + .03 * r()) * pace;
        }
        return (.36 + Math.sqrt(center.distanceTo(point)) * .23 + .28 * r()) * pace;
      };
      this.progress += fresh.length * credit;
      const min = this.bounds.min;
      const ordered = fresh.map(c => ({
        c,
        m: morton(
          Math.max(0, Math.min(1023, Math.floor((c.p.x - min.x) / CELL.x))),
          Math.max(0, Math.min(1023, Math.floor((c.p.y - min.y) / CELL.y))),
          Math.max(0, Math.min(1023, Math.floor((c.p.z - min.z) / CELL.z)))
        )
      }));
      ordered.sort((a, b) => a.m - b.m);
      // One rigid atom per compact panel/cell. Wide multi-panel cells split
      // into individual panels (with trims/glass attached to the nearest one);
      // window-bearing wall slices keep their bounded shared body.
      const atoms = [];
      const sliceAtoms = new Map();
      for (const { c } of ordered) {
        if (c.slice) {
          let a = sliceAtoms.get(c.slice);
          if (!a) {
            a = { cells: [], bounds: new T.Box3(), units: 0 };
            sliceAtoms.set(c.slice, a);
            atoms.push(a);
          }
          a.cells.push(c);
          a.bounds.union(c.bounds);
          a.units++;
          continue;
        }
        const pieces = this.splitCell(c);
        if (pieces) {
          for (const piece of pieces) atoms.push({ cells: [piece], bounds: piece.bounds, units: 1 });
        } else {
          atoms.push({ cells: [c], bounds: c.bounds, units: 1 });
        }
      }
      const totalUnits = atoms.reduce((n, a) => n + a.units, 0);
      const debris = this.game.debris;
      // Small local damage stays entirely on the GPU path. Only a mask larger
      // than the active cap uses the independent visible frontier.
      const mass = fresh.length >= MASS_RELEASE && debris &&
        typeof debris.dropSimple === 'function';
      if (!mass) {
        for (const a of atoms) {
          const center = a.bounds.getCenter(R.V());
          const out = R.V(center.x - this.center.x, 0, center.z - this.center.z);
          if (out.lengthSq() < 1e-8) out.set(r() - .5, 0, r() - .5);
          out.normalize();
          let stage = 0;
          for (const c of a.cells) if ((c.dropDelay || 0) > stage) stage = c.dropDelay;
          this.queue(a.cells, stagedDelay(center, stage), out, 2.4 + r() * 2.3);
        }
        return;
      }

      if (!this.frontier) this.frontier = { total: 0, dispatched: 0, gpu: 0, simple: 0, remaining: 0, chunks: 0 };
      const nearCap = Math.max(1, Math.min(MASS_GPU_BODIES, (debris.caps && debris.caps.active) || MASS_GPU_BODIES));
      const measured = atoms.map(a => {
        const center = a.bounds.getCenter(R.V());
        return { g: a, center, dist: center.distanceTo(point) };
      });
      const byDist = measured.slice().sort((a, b) => a.dist - b.dist);
      const nearSet = new Set(), near = [];
      for (const item of byDist) {
        if (near.length >= nearCap) break;
        nearSet.add(item.g); near.push(item);
      }
      // Nearest atoms keep priority for real GPU bodies, with the earliest
      // visible delays. If the solver is saturated, update() downgrades them
      // only after SIMPLE_WAIT.
      for (const { g, center, dist } of near) {
        const out = R.V(center.x - this.center.x, 0, center.z - this.center.z);
        if (out.lengthSq() < 1e-8) out.set(r() - .5, 0, r() - .5);
        out.normalize();
        let stage = 0;
        for (const c of g.cells) if ((c.dropDelay || 0) > stage) stage = c.dropDelay;
        const delay = stagedDelay(center, stage) + Math.sqrt(dist) * .08;
        this.queue(g.cells, delay, out, 2.4 + r() * 2.3, false, { front: true });
      }
      // Remaining cells advance as adjacent chunks (Morton-adjacent groups),
      // so thousands of cells fit the 512-slot simplified budget.
      const chunks = [];
      for (const { g } of measured) {
        if (nearSet.has(g)) continue;
        let chunk = chunks[chunks.length - 1];
        const spanX = chunk && Math.max(chunk.bounds.max.x, g.bounds.max.x) - Math.min(chunk.bounds.min.x, g.bounds.min.x);
        const spanY = chunk && Math.max(chunk.bounds.max.y, g.bounds.max.y) - Math.min(chunk.bounds.min.y, g.bounds.min.y);
        const spanZ = chunk && Math.max(chunk.bounds.max.z, g.bounds.max.z) - Math.min(chunk.bounds.min.z, g.bounds.min.z);
        if (!chunk || chunk.cells.length + g.cells.length > SIMPLE_CHUNK_CELLS ||
            boxDistanceSq(chunk.bounds, g.bounds) > .45 * .45 ||
            spanX > SIMPLE_CHUNK_MAX.x || spanY > SIMPLE_CHUNK_MAX.y || spanZ > SIMPLE_CHUNK_MAX.z) {
          chunk = { cells: [], bounds: new T.Box3() };
          chunks.push(chunk);
        }
        for (const c of g.cells) chunk.cells.push(c);
        chunk.bounds.union(g.bounds);
      }
      for (const chunk of chunks) {
        const center = chunk.bounds.getCenter(R.V());
        const out = R.V(center.x - this.center.x, 0, center.z - this.center.z);
        if (out.lengthSq() < 1e-8) out.set(r() - .5, 0, r() - .5);
        out.normalize();
        let stage = 0;
        for (const c of chunk.cells) if ((c.dropDelay || 0) > stage) stage = c.dropDelay;
        const delay = stagedDelay(center, stage) + .12;
        this.queue(chunk.cells, delay, out, 2.2 + r() * 2.0, false,
          { simpleOnly: true, chunk: true, front: true });
      }
      this.frontier.total += totalUnits;
      this.frontier.chunks += chunks.length;
      this.frontier.remaining = Math.max(0, this.frontier.total - this.frontier.dispatched);
    }

    update(dt) {
      this.time += dt;
      if (!this.pending.length) return;
      const { space, debris, rockets } = this.game;
      const canSimple = debris && typeof debris.dropSimple === 'function';
      const ready = [];
      while (this.pending.length && ready.length < SCAN_PER_TICK) {
        const batch = this.pending[this.pending.length - 1];
        if (batch.at > this.time) break;
        ready.push(this.pending.pop());
      }
      if (!ready.length) return;
      const deferred = [];
      let releases = 0, simples = 0, chunkPuffs = 0;
      for (let i = 0; i < ready.length; i++) {
        const batch = ready[i];
        let mode = null;
        if (batch.gravel) {
          if (releases < RELEASE_PER_TICK) { releases++; mode = 'gravel'; }
        } else if (batch.simpleOnly) {
          if (canSimple && simples < SIMPLE_RELEASE_PER_TICK &&
              debris.dropSimple(batch, 'frontier')) {
            simples++; mode = 'simple';
          }
        } else if (releases < RELEASE_PER_TICK) {
          if (debris.drop(batch)) {
            releases++; mode = 'gpu';
          } else {
            if (batch.waitAt == null) batch.waitAt = this.time;
            // GPU saturation is no longer a head-of-line blocker: after a
            // short window this disconnected batch falls on the simplified
            // visual budget while later frontier chunks keep advancing.
            if (canSimple && this.time - batch.waitAt >= SIMPLE_WAIT &&
                simples < SIMPLE_RELEASE_PER_TICK &&
                debris.dropSimple(batch, 'saturated')) {
              simples++; mode = 'simple';
            }
          }
        }
        if (!mode) { deferred.push(batch); continue; }
        batch.dispatched = true;
        for (const cell of batch.cells) {
          const src = cell.source || cell;
          const freshSource = src.state !== 2;
          cell.state = 2;
          if (freshSource) {
            src.state = 2;
            this.broken++;
            for (const b of src.walls) space.set(b, false);
          }
        }
        // Only the direct epicentre turns into chipped stone. Simplified
        // batches stay visible and are transformed by Debris.applyLarge().
        if (batch.gravel) this.move(batch.cells, hidden);
        const center = batch.bounds.getCenter(R.V());
        if (!batch.chunk || chunkPuffs < 6) {
          rockets.puff(center.x, center.y, center.z,
            (mode === 'simple' ? 1.7 : 2.8) + this.rand() * 2.1, 'dust');
          if (batch.chunk) chunkPuffs++;
        }
        if (batch.front && this.frontier) {
          const units = batch.units ?? batch.cells.length;
          this.frontier.dispatched += units;
          if (mode === 'gpu') this.frontier.gpu += units;
          else if (mode === 'simple') this.frontier.simple += units;
          this.frontier.remaining = Math.max(0, this.frontier.total - this.frontier.dispatched);
        }
      }
      // Reinsert skipped batches in reverse so pending stays sorted by `at`.
      for (let i = deferred.length - 1; i >= 0; i--) this.pending.push(deferred[i]);
    }
  }
  R.Building = Building;
})(window.Rime, window.RimeGPU ? window.RimeGPU.THREE : THREE);