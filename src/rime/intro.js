// 序章四镜、工业搜救直升机与楼群破坏后的改航/探照联动。
// 本文件只依赖现有 Rime 模型与场景几何，不加载任何外部素材。
(function (R, T) {
  'use strict';
  if (!R) return;
  const PI = Math.PI;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const ease = t => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
  const EYE = (R.tuning && R.tuning.eye) || 1.65;
  const SPAWN = Object.freeze({ x: 0, z: -77, y: EYE, yaw: 0, pitch: 0 });
  // 与 campus.js 的校门、主楼、北广场及路灯坐标一致，镜头沿真实空地运动。
  const LANDMARKS = Object.freeze({
    gate: Object.freeze({ x: 0, y: 4, z: 185 }),
    mainBuilding: Object.freeze({ x: 0, y: 12, z: -9.65 }),
    plaza: Object.freeze({ x: 1, y: 0, z: -98.45, halfW: 29.95, halfD: 32.3 }),
    lamps: Object.freeze({ x: 30.65, zs: Object.freeze([-126, -98, -71]) }),
    spawn: SPAWN
  });
  const SHOTS = Object.freeze([
    Object.freeze({ id: 'campus', label: '雪夜校园全景', duration: 4.4,
      copy: '2027 年元旦前夕，雪夜笼罩沈阳二中北校。' }),
    Object.freeze({ id: 'road', label: '低位掠过感染者群', duration: 4.4,
      copy: '丧尸病毒在校园里暴发，感染者涌上主路。' }),
    Object.freeze({ id: 'hold', label: '北广场第一人称', duration: 4.0,
      copy: '北广场上，幸存者握紧武器，坚守待援。' }),
    Object.freeze({ id: 'rescue', label: '搜救直升机与探照灯', duration: 5.2,
      copy: '破拆建筑的动静会引来搜救直升机，探照灯随即扫向校园。' })
  ]);
  const TOTAL = SHOTS.reduce((n, s) => n + s.duration, 0);
  const SHOT_START = SHOTS.reduce((out, s, i) => { out.push(i ? out[i - 1] + SHOTS[i - 1].duration : 0); return out; }, []);

  // ---- pure paths (also used by Node tests) --------------------------------
  function bezier(p0, p1, p2, p3, t, out) {
    const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    out[0] = a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0];
    out[1] = a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1];
    out[2] = a * p0[2] + b * p1[2] + c * p2[2] + d * p3[2];
    return out;
  }
  function mix3(a, b, t, out) {
    out[0] = lerp(a[0], b[0], t); out[1] = lerp(a[1], b[1], t); out[2] = lerp(a[2], b[2], t);
    return out;
  }
  function sampleHeliShot(t) {
    t = clamp(t);
    const a = PI - .52 + .60 * t;
    return [1 + Math.sin(a) * 64, 30.5 + 1.2 * Math.sin(PI * t), -102 + Math.cos(a) * 38];
  }
  const SPAWN_LOOK = Object.freeze([SPAWN.x, SPAWN.y, -95]);
  const PATH0 = {
    p: [[14, 42, 192], [10, 37, 171], [3, 31, 148], [0, 27, 128]],
    q: [[0, 7, 78], [0, 9, 28], [0, 11, -14], [0, 12, -8]]
  };
  const PATH1 = {
    p: [[-22, 1.35, -101], [-10, 1.15, -99.6], [8, 1.22, -98.7], [21, 1.55, -96.8]],
    q: [[-8, 1.4, -92.5], [-2, 1.32, -91], [5, 1.28, -91.2], [10.5, 1.38, -92.5]]
  };
  const PATH2 = {
    p: [[6, 3.4, -74], [4, 2.6, -75.8], [.9, 1.8, -77], [SPAWN.x, EYE, SPAWN.z]],
    q: [[1.5, 1.2, -98.45], [2, 1.35, -96.5], [1, 1.55, -95.5], [SPAWN.x, EYE, -95]]
  };
  function sampleShot(index, rawT) {
    const t = clamp(rawT), pos = [0, 0, 0], target = [0, 0, 0];
    let fov = 65;
    if (index === 0) {
      const u = ease(t);
      bezier(...PATH0.p, u, pos); bezier(...PATH0.q, u, target);
      fov = 52;
    } else if (index === 1) {
      const u = ease(t);
      bezier(...PATH1.p, u, pos); bezier(...PATH1.q, u, target);
      fov = 62;
    } else if (index === 2) {
      const u = ease(t);
      bezier(...PATH2.p, u, pos); bezier(...PATH2.q, u, target);
      fov = 68;
    } else {
      pos[0] = SPAWN.x; pos[1] = EYE; pos[2] = SPAWN.z;
      const hp = sampleHeliShot(t);
      if (t < .16) {
        mix3(SPAWN_LOOK, hp, ease(t / .16), target);
      } else if (t < .72) {
        target[0] = hp[0]; target[1] = hp[1]; target[2] = hp[2];
      } else {
        mix3(hp, SPAWN_LOOK, ease((t - .72) / .28), target);
      }
      if (t <= 0 || t >= 1) {
        target[0] = SPAWN_LOOK[0]; target[1] = SPAWN_LOOK[1]; target[2] = SPAWN_LOOK[2];
      }
      const zoom = t < .20 ? ease(t / .20) : t < .66 ? 1 : 1 - ease((t - .66) / .34);
      fov = lerp(68, 54, zoom);
    }
    return { position: pos, target, fov };
  }
  function insideSpace(space, p, margin = .22) {
    if (!space || !space.boxes) return false;
    for (const b of space.boxes) {
      if (b.enabled === false) continue;
      const left = b.left ?? b.x - b.width / 2, right = b.right ?? b.x + b.width / 2;
      const back = b.back ?? b.z - b.depth / 2, front = b.front ?? b.z + b.depth / 2;
      const bottom = b.bottom ?? 0, top = b.top ?? 8;
      if (p[0] > left - margin && p[0] < right + margin &&
          p[2] > back - margin && p[2] < front + margin &&
          p[1] > bottom - margin && p[1] < top + margin) return true;
    }
    return false;
  }
  function validatePath(space) {
    const hits = []; let tested = 0;
    for (let s = 0; s < SHOTS.length; s++) {
      const steps = s === 3 ? 24 : 64;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, p = sampleShot(s, t).position;
        tested++;
        if (insideSpace(space, p, s === 1 ? .30 : .24)) hits.push({ shot: s, t: +t.toFixed(3), position: p.map(v => +v.toFixed(2)) });
      }
    }
    return { ok: hits.length === 0, tested, hits };
  }
  function shotAt(elapsed) {
    let t = clamp(elapsed, 0, TOTAL - 1e-6);
    for (let i = SHOTS.length - 1; i >= 0; i--) if (t >= SHOT_START[i]) return i;
    return 0;
  }

  // ---- geometry helpers ----------------------------------------------------
  function makeMaterials() {
    if (!R._introMaterials) R._introMaterials = R.surfaces();
    const s = R._introMaterials;
    if (!R._introLights) {
      // Keep new pipelines tiny: Model batches share the two surface materials
      // and the vertex-coloured light material; only glass, beam and pool add
      // dedicated materials, all three warmed during the pipeline stage.
      R._introLights = {
        glass: new T.MeshStandardMaterial({ color: 0x162b3d, roughness: .16, metalness: .52 }),
        beam: new T.MeshBasicMaterial({ color: 0xcfe7ff, transparent: true, opacity: .075, depthWrite: false,
          side: T.DoubleSide, blending: T.AdditiveBlending, fog: false }),
        pool: null
      };
    }
    return { surfaces: s, lights: R._introLights };
  }
  function makePoolTexture() {
    if (R._introLights.pool) return R._introLights.pool;
    return R._introLights.pool = R.canvasMap(128, 128, g => {
      const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
      grad.addColorStop(0, 'rgba(230,244,255,.72)');
      grad.addColorStop(.34, 'rgba(190,222,255,.34)');
      grad.addColorStop(.7, 'rgba(140,190,255,.09)');
      grad.addColorStop(1, 'rgba(120,170,255,0)');
      g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    });
  }

  // Narrow, original industrial rescue helicopter. No livery or brand marks.
  function buildHelicopter(scene, mats) {
    const root = new T.Group(); root.name = '工业搜救直升机';
    root.position.set(15, 30.5, -139);
    const { surfaces, lights } = mats;
    const modelMats = Object.assign({}, surfaces, { glass: lights.glass });
    const m = new R.Model(root, modelMats);
    // 机身：浅灰救援涂装 + 橙色识别带 + 深色机腹，无任何品牌字样。
    m.box('coat', 0xbcc5c4, 0, .04, -.15, 2.34, 1.92, 4.25, .48, [0, 0, 0], 2);
    m.box('coat', 0xd47a32, 0, -.20, -.25, 2.39, .50, 3.55, .16, [0, 0, 0], 2);
    m.box('coat', 0x354246, 0, -.85, -.10, 1.86, .30, 3.65, .12, [0, 0, 0], 1);
    m.oval('coat', 0xb4bebe, 0, -.06, 2.04, 1.10, .80, 1.28);
    // 驾驶舱风挡与侧窗。
    m.box('glass', 0x172d40, 0, .43, 2.43, 1.62, .76, .15, .17, [-.43, 0, 0], 1);
    for (const s of [-1, 1]) {
      m.box('glass', 0x172d40, s * .96, .34, 1.97, .075, .60, 1.02, .10, [0, s * .24, 0], 1);
      m.box('glass', 0x172d40, s * 1.185, .38, .34, .07, .56, .78, .07);
      m.box('glass', 0x172d40, s * 1.185, .38, -.84, .07, .56, .76, .07);
      m.box('alloy', 0x6d797c, s * 1.202, -.15, -.26, .045, .10, 1.35, .02);
      m.rod('alloy', 0x3b464a, [s * .92, -1.56, -2.05], [s * .92, -1.62, 1.42], .085, .085, 8);
      m.rod('alloy', 0x3b464a, [s * .92, -1.62, 1.42], [s * 1.16, -1.04, 2.24], .085, .068, 8);
      m.rod('alloy', 0x424d51, [s * .72, -.88, .86], [s * .92, -1.58, .98], .055, .055, 7);
      m.rod('alloy', 0x424d51, [s * .72, -.88, -1.05], [s * .92, -1.58, -1.02], .055, .055, 7);
      // 航行灯：左红右绿，位于短翼端。
      m.box('coat', 0x8f9a9c, s * 1.32, .0, .70, .34, .10, .58, .04);
    }
    m.oval('light', 0xff4636, -1.50, .02, .72, .095, .095, .095, [0, 0, 0], 8);
    m.oval('light', 0x55ff8e, 1.50, .02, .72, .095, .095, .095, [0, 0, 0], 8);
    m.oval('light', 0xffffff, 0, 1.18, -6.44, .085, .085, .085, [0, 0, 0], 8);
    // 尾梁、垂尾、平尾与尾撬。
    m.rod('alloy', 0x98a3a4, [0, .29, -2.12], [0, .64, -6.22], .34, .14, 10);
    m.box('coat', 0xcbd1cf, 0, .88, -6.13, .18, 1.38, .98, .10, [-.28, 0, 0]);
    m.box('coat', 0xd47a32, 0, 1.03, -6.20, .205, .38, .66, .05, [-.28, 0, 0]);
    m.box('alloy', 0x677276, 0, .55, -6.10, 2.05, .11, .68, .06);
    m.rod('alloy', 0x3b464a, [0, .12, -5.92], [0, -.56, -6.28], .05, .04, 6);
    // 主旋翼桅杆、尾旋翼护圈与探照灯支架。
    m.rod('alloy', 0x394448, [0, 1.00, -.10], [0, 1.64, -.10], .22, .16, 10);
    m.ring('alloy', 0x4b5558, .30, .98, -6.12, .64, .032, [0, PI / 2, 0], 24, 6);
    m.box('alloy', 0x4f5b5f, 0, -1.04, 1.16, .26, .24, .48, .06);
    m.finish(false);

    // 主旋翼（绕 Y 轴）。
    const mainRotor = new T.Group(); mainRotor.name = '主旋翼'; mainRotor.position.set(0, 1.70, -.10); root.add(mainRotor);
    const rm = new R.Model(mainRotor, modelMats);
    rm.oval('alloy', 0x333c40, 0, 0, 0, .25, .15, .25, [0, 0, 0], 10);
    for (let i = 0; i < 4; i++) {
      const a = i * PI / 2 + .18;
      rm.box('alloy', 0x2b3336, Math.cos(a) * 2.88, 0, -Math.sin(a) * 2.88, 5.72, .055, .31, .012, [0, a, 0]);
    }
    rm.finish(false);
    const blurDisc = new T.Mesh(new T.CircleGeometry(5.7, 44), lights.beam);
    blurDisc.rotation.x = -PI / 2; blurDisc.position.set(0, 1.73, -.10); root.add(blurDisc);

    // 尾旋翼（绕 X 轴）。
    const tailRotor = new T.Group(); tailRotor.name = '尾旋翼'; tailRotor.position.set(.30, .98, -6.12); root.add(tailRotor);
    const tm = new R.Model(tailRotor, modelMats);
    tm.box('alloy', 0x2b3336, 0, .0, .52, .05, 1.04, .13, .01);
    tm.box('alloy', 0x2b3336, 0, 0, 0, .05, .13, 1.04, .01);
    tm.oval('alloy', 0x3b4548, 0, 0, 0, .11, .11, .11, [0, 0, 0], 8);
    tm.finish(false);

    // 防撞信标：独立小模型，便于隐藏/闪烁而不增加材质。
    const beacon = new T.Group(); beacon.position.set(0, 1.03, -.20); root.add(beacon);
    const bm = new R.Model(beacon, modelMats);
    bm.oval('light', 0xffd8a0, 0, 0, 0, .10, .10, .10, [0, 0, 0], 8);
    bm.finish(false);

    // 机腹探照灯：万向节 + SpotLight + 可见光束 + 地面光斑。
    const gimbal = new T.Group(); gimbal.name = '探照灯万向节';
    gimbal.position.set(0, -1.22, 1.18); gimbal.rotation.order = 'YXZ'; root.add(gimbal);
    const gm = new R.Model(gimbal, modelMats);
    gm.rod('alloy', 0x4a565a, [0, 0, -.10], [0, 0, .35], .24, .27, 16);
    gm.ring('alloy', 0x4a565a, 0, 0, .34, .25, .035, [0, 0, 0], 20, 6);
    gm.oval('light', 0xe7f5ff, 0, 0, .35, .20, .20, .04, [0, 0, 0], 12);
    gm.finish(false);
    const beamGeo = new T.CylinderGeometry(7.2, .16, 46, 24, 1, true);
    beamGeo.rotateX(PI / 2); beamGeo.translate(0, 0, 23);
    const beam = new T.Mesh(beamGeo, lights.beam);
    beam.renderOrder = 3; beam.frustumCulled = false; gimbal.add(beam);
    const spot = new T.SpotLight(0xd9edff, 900, 96, .25, .72, 1.45);
    spot.position.set(0, 0, .34); gimbal.add(spot);
    const lightTarget = new T.Object3D(); lightTarget.name = '探照灯目标'; scene.add(lightTarget);
    spot.target = lightTarget;
    const poolMat = new T.MeshBasicMaterial({ map: makePoolTexture(), color: 0xd9edff, transparent: true,
      opacity: .72, depthWrite: false, blending: T.AdditiveBlending, fog: false });
    const pool = new T.Mesh(new T.PlaneGeometry(15, 15), poolMat);
    pool.rotation.x = -PI / 2; pool.position.set(1, .12, -98.45); pool.renderOrder = 2; scene.add(pool);

    scene.add(root);
    return { root, mainRotor, tailRotor, blurDisc, beacon, gimbal, spot, beam, pool, lightTarget };
  }

  function poseCrowdActor(actor, i) {
    const { root, bones } = actor;
    const s = i % 2 ? 1 : -1;
    bones.hip.rotation.set(-.05 - .04 * (i % 3), .12 * Math.sin(i * 1.7), 0);
    bones.spine.rotation.set(.12 + .03 * (i % 3), .11 * Math.cos(i * 2.1), .04 * s);
    bones.neck.rotation.set(-.08, .15 * Math.sin(i * 1.1), .06 * s);
    bones.head.rotation.set(.06, .18 * Math.cos(i * .9), 0);
    bones['arm' + s].rotation.set(-1.08 - .14 * (i % 3), s * .12, s * .15);
    bones['elbow' + s].rotation.set(-.42 - .10 * (i % 2), 0, 0);
    bones['arm' + (-s)].rotation.set(-.28, -s * .08, -s * .10);
    bones['elbow' + (-s)].rotation.set(-.34, 0, 0);
    bones['thigh' + s].rotation.set(.10 + .08 * (i % 2), 0, 0);
    bones['knee' + s].rotation.set(-.16 - .08 * (i % 3), 0, 0);
    bones['thigh' + (-s)].rotation.set(-.08, 0, 0);
    bones['knee' + (-s)].rotation.set(-.24, 0, 0);
    root.updateMatrixWorld(true);
  }

  class Intro {
    constructor(game) {
      this.game = game;
      this.scene = game.scene;
      this.mats = makeMaterials();
      this.heli = buildHelicopter(this.scene, this.mats);
      this.heliRoot = this.heli.root;
      this.mainRotor = this.heli.mainRotor;
      this.tailRotor = this.heli.tailRotor;
      this.gimbal = this.heli.gimbal;
      this.spot = this.heli.spot;
      this.searchlight = this.gimbal;
      this.lightTarget = new T.Vector3(1, .1, -98.45);
      this.heliState = { route: 'patrol', focus: [1, .1, -98.45], lightTarget: [1, .1, -98.45], events: 0 };
      this.orbitAngle = PI + .08;
      this.flightTime = 12;
      this.orbitSpeed = .055;
      this.routeBlend = 0;
      this.routeMode = 'patrol';
      this.routeHold = 0;
      this.focus = new T.Vector3(1, .1, -98.45);
      this.active = false;
      this.finished = false;
      this.elapsed = 0;
      this.duration = TOTAL;
      this.shotIndex = -1;
      this.showGear = false;
      this.skipped = false;
      this.played = false;
      this.lastRadio = '';
      this.radio = null;
      this.events = [];
      this.alertedCollapses = new Set();
      this.pendingAlert = null;
      this.cooldown = 0;
      this.recentDamage = 0;
      this.recentTimer = 0;
      this.lastBroken = 0;
      this._v = new T.Vector3();
      this._v2 = new T.Vector3();
      this._q = new T.Quaternion();
      this._e = new T.Euler(0, 0, 0, 'YXZ');
      this._dir = new T.Vector3();

      // 序章专用静态人群（不改动 Horde 池、波次或任何击杀状态）。
      this.crowdGroup = new T.Group();
      this.crowdGroup.name = '序章·感染者群';
      this.scene.add(this.crowdGroup);
      this.crowd = [];
      const factoryA = game.horde?.models?.[0], factoryB = game.horde?.models?.[1];
      const spots = [
        [-11.5, -92.0, .45], [-7.2, -90.2, .25], [-2.8, -89.4, .1], [2.0, -90.8, -.12],
        [6.5, -92.1, -.22], [11.2, -90.7, -.40], [-8.8, -95.4, .55], [4.2, -95.8, -.35],
        [8.8, -96.3, -.42], [-3.6, -94.0, .2]
      ];
      for (let i = 0; i < spots.length; i++) {
        const factory = (i % 2 ? factoryB : factoryA) || factoryA;
        if (!factory) break;
        const actor = factory(this.crowdGroup);
        actor.root.position.set(spots[i][0], 0, spots[i][1]);
        actor.root.rotation.y = spots[i][2];
        actor.root.userData.baseYaw = spots[i][2];
        actor.root.userData.phase = i * 1.31;
        poseCrowdActor(actor, i);
        this.crowd.push(actor);
      }
      this.crowdGroup.visible = false;
      this.radioEl = document.getElementById('rf-radio');
      this.introEl = document.getElementById('rf-intro');
      this.copyEl = document.getElementById('rf-intro-text');
      this.indexEl = document.getElementById('rf-intro-index');
      this.dotsEl = document.getElementById('rf-intro-dots');
      this.pathAudit = validatePath(game.space);
      this.preview = this.preview.bind(this);
      // Put the helicopter in its patrol pose before any warm-up frame.
      this.placePatrol(0, game, true);
      this.setGearSafe(true);
    }
    setGearSafe(on) {
      // 仅在拥有可绘制第一人称装备的会话中启用；Node 测试桩可省略。
      this.showGear = !!on;
    }
    // ---- patrol / destroy reaction ----------------------------------------
    patrolDesired(out, game, blendOverride) {
      const blend = blendOverride == null ? this.routeBlend : blendOverride;
      const focus = this.focus;
      const cx = 1 + (clamp(focus.x, -105, 115) - 1) * .27 * blend;
      const cz = -102 + (clamp(focus.z, -185, 30) + 102) * .27 * blend;
      const rx = 64 * (1 - .48 * blend), rz = 38 * (1 - .48 * blend);
      const alt = 30.5 - 5.2 * blend;
      const a = this.orbitAngle;
      out[0] = cx + Math.sin(a) * rx;
      out[1] = alt + Math.sin(this.flightTime * .7) * 1.2 * (1 - .6 * blend);
      out[2] = cz + Math.cos(a) * rz;
      return out;
    }
    placePatrol(dt, game, instant) {
      this.flightTime += dt;
      this.orbitSpeed = .055 + this.routeBlend * .060;
      if (!instant) this.orbitAngle += dt * this.orbitSpeed;
      const p = this.patrolDesired([0, 0, 0], game);
      const next = [0, 0, 0];
      const save = this.orbitAngle;
      this.orbitAngle = save + .012;
      this.patrolDesired(next, game);
      this.orbitAngle = save;
      this.heliRoot.position.set(p[0], p[1], p[2]);
      const dx = next[0] - p[0], dz = next[2] - p[2];
      const yaw = dx || dz ? Math.atan2(dx, dz) : 0;
      this.heliRoot.rotation.set(.035, yaw, -.08 - .28 * this.routeBlend, 'YXZ');
    }
    updateRotors(dt) {
      this.mainRotor.rotation.y += dt * 22;
      this.tailRotor.rotation.x += dt * 58;
      const blink = Math.sin(this.flightTime * 7.5) > .25;
      this.heli.beacon.visible = blink;
      this.heli.beacon.scale.setScalar(blink ? 1.22 : .82);
    }
    aimSearchlight(target, dt, instant) {
      this.lightTarget.copy(target);
      this.heli.lightTarget.position.copy(target);
      this.heli.lightTarget.updateMatrixWorld();
      this.heli.pool.position.set(target.x, .12, target.z);
      this.heliRoot.updateMatrixWorld(true);
      const local = this.heliRoot.worldToLocal(this._v.copy(target));
      local.sub(this.gimbal.position).normalize();
      const yaw = Math.atan2(local.x, local.z);
      const pitch = Math.atan2(-local.y, Math.hypot(local.x, local.z));
      this._e.set(pitch, yaw, 0, 'YXZ');
      this._q.setFromEuler(this._e);
      if (instant) this.gimbal.quaternion.copy(this._q);
      else this.gimbal.quaternion.slerp(this._q, 1 - Math.exp(-dt * 4.2));
      this.heliState.lightTarget = [target.x, target.y, target.z];
    }
    patrolTarget(out) {
      const t = this.flightTime;
      let x = LANDMARKS.plaza.x + Math.sin(t * .42) * 22;
      let z = LANDMARKS.plaza.z + Math.cos(t * .31) * 24;
      let y = .15;
      if (this.routeBlend > .001) {
        x = lerp(x, this.focus.x, this.routeBlend);
        z = lerp(z, this.focus.z, this.routeBlend);
        y = lerp(y, this.focus.y, this.routeBlend);
      }
      out[0] = x; out[1] = y; out[2] = z;
      return out;
    }
    totalBroken(game) {
      let n = 0;
      const stages = game?.rockets?.stages;
      if (stages) for (const s of stages) n += s.broken || 0;
      return n;
    }
    resetGameplay(game) {
      this.lastBroken = game ? this.totalBroken(game) : 0;
      this.recentDamage = 0; this.recentTimer = 0; this.cooldown = 0;
      this.pendingAlert = null; this.alertedCollapses = new Set();
      this.routeMode = 'patrol'; this.routeHold = 0; this.routeBlend = 0;
      this.focus.set(1, .1, -98.45);
      this.lightTarget.set(1, .1, -98.45);
      this.events = [];
      this.lastRadio = ''; this.radio = null;
      this.hideRadio();
      this.heliState.route = 'patrol';
      this.heliState.events = 0;
    }
    triggerReroute(stage, game, collapse) {
      const center = stage?.center || { x: 0, z: -10 };
      const x = clamp(center.x ?? 0, -95, 105), z = clamp(center.z ?? -10, -180, 25);
      this.focus.set(x, .12, z);
      this.routeMode = 'reroute';
      this.routeHold = 11;
      this.cooldown = 12;
      this.recentDamage = 0; this.recentTimer = 0;
      const text = collapse
        ? '灯塔呼叫猎隼：楼体大面积坍塌，目标明显，正在改航，探照灯已转向。'
        : '灯塔呼叫猎隼：楼群受损严重，正在改航核查，探照灯已转向。';
      this.events.push({ time: +(game?.elapsed || 0).toFixed(2), stage: stage?.set?.name || 'building',
        broken: stage?.broken || 0, collapse: !!collapse, text });
      this.heliState.route = 'reroute';
      this.heliState.focus = [x, .12, z];
      this.heliState.events = this.events.length;
      this.emitRadio(text, game);
    }
    emitRadio(text, game) {
      this.lastRadio = text;
      this.radio = { text, remaining: 5.2 };
      if (this.radioEl) {
        this.radioEl.textContent = '无线电　' + text;
        this.radioEl.hidden = false;
        this.radioEl.classList.add('on');
      }
      if (game?.sound && game.sound.ctx && game.sound.ctx.state === 'running' && game.sound.voice) {
        try {
          game.sound.voice('noise', 1650, 880, .07, .11, 0, .28);
          game.sound.voice('noise', 1650, 880, .07, .11, .15, .28);
        } catch (_) {}
      }
    }
    hideRadio() {
      if (this.radioEl) {
        this.radioEl.classList.remove('on');
        this.radioEl.hidden = true;
        this.radioEl.textContent = '';
      }
    }
    // Called only while Session is actually playing (never loading/intro/pause).
    updateGameplay(dt, game) {
      dt = clamp(dt || 0, 0, .1);
      this.flightTime += dt;
      this.orbitSpeed = .055 + this.routeBlend * .060;
      this.orbitAngle += dt * this.orbitSpeed;
      this.routeBlend = damp(this.routeBlend, this.routeMode === 'reroute' ? 1 : 0, 1.6, dt);
      if (this.routeMode === 'reroute') {
        this.routeHold -= dt;
        if (this.routeHold <= 0) { this.routeMode = 'patrol'; this.heliState.route = 'patrol'; }
      }
      this.placePatrol(0, game, true);
      this.updateRotors(dt);
      this.flightTime += 0; // rotors use flightTime; patrol remains smooth
      const target = this.patrolTarget([0, 0, 0]);
      this.aimSearchlight(this._v2.set(target[0], target[1], target[2]), dt, false);
      if (this.radio) {
        this.radio.remaining -= dt;
        if (this.radio.remaining <= 0) { this.radio = null; this.hideRadio(); }
      }
      if (game?.state !== 'playing') return;
      const stages = game.rockets?.stages || [];
      let broken = 0, hottest = null;
      const collapsed = [];
      for (const s of stages) {
        const n = s.broken || 0; broken += n;
        if (n > (hottest?.broken || 0)) hottest = s;
        if (s.collapse) collapsed.push(s);
      }
      if (broken < this.lastBroken) {
        // Safety for a reset that arrived without resetGameplay().
        this.alertedCollapses = new Set(collapsed);
        this.lastBroken = broken; this.recentDamage = 0; this.recentTimer = 0;
      }
      const delta = Math.max(0, broken - this.lastBroken);
      this.lastBroken = broken;
      if (delta > 0) { this.recentDamage += delta; this.recentTimer = 3.0; }
      else if (this.recentTimer > 0) {
        this.recentTimer -= dt;
        if (this.recentTimer <= 0) this.recentDamage = 0;
      }
      let freshCollapse = null;
      for (const s of collapsed) {
        if (!this.alertedCollapses.has(s)) { freshCollapse = s; break; }
      }
      if (freshCollapse) this.pendingAlert = { stage: freshCollapse, collapse: true };
      else if (this.recentDamage >= 8 && hottest) this.pendingAlert = { stage: hottest, collapse: false };
      this.cooldown = Math.max(0, this.cooldown - dt);
      if (this.pendingAlert && this.cooldown <= 0) {
        const alert = this.pendingAlert; this.pendingAlert = null;
        if (alert.collapse) this.alertedCollapses.add(alert.stage);
        this.triggerReroute(alert.stage, game, alert.collapse);
      }
    }

    // ---- cinematic intro --------------------------------------------------
    preview() {
      this.crowdGroup.visible = true;
      this.heliRoot.visible = true;
      this.heli.pool.visible = true;
      this.placePatrol(0, this.game, true);
      this.aimSearchlight(this._v2.set(1, .1, -98.45), 0, true);
    }
    endPreview() {
      this.crowdGroup.visible = false;
      this.heliRoot.visible = true;
      this.heli.pool.visible = true;
    }
    start(game) {
      if (game) this.game = game;
      this.active = true; this.finished = false; this.skipped = false;
      this.elapsed = 0; this.shotIndex = -1; this.showGear = false;
      this.crowdGroup.visible = true;
      this.heliRoot.visible = true; this.heli.pool.visible = true;
      this.resetGameplay(game);
      if (this.introEl) this.introEl.hidden = false;
      const skip = document.getElementById('rf-skip');
      if (skip) skip.hidden = false;
      const first = sampleShot(0, 0);
      this.game.camera.position.set(first.position[0], first.position[1], first.position[2]);
      this.game.camera.lookAt(first.target[0], first.target[1], first.target[2]);
      this.applyShot(0, 0, false, 0);
      this._lastCaption = 0;
    }
    applyShot(index, rawT, render = true, dt = .016) {
      const t = clamp(rawT), game = this.game, camera = game.camera;
      if (index !== this.shotIndex) {
        this.shotIndex = index;
        this.showGear = index >= 2;
        if (this.copyEl) this.copyEl.textContent = SHOTS[index].copy;
        if (this.indexEl) this.indexEl.textContent = '0' + (index + 1) + ' / 04';
        if (this.introEl) this.introEl.dataset.shot = SHOTS[index].id;
        if (this.dotsEl) {
          Array.from(this.dotsEl.children).forEach((el, i) => el.classList.toggle('on', i === index));
        }
      }
      const s = sampleShot(index, t);
      if (index === 3 && t >= .9999) {
        camera.position.set(SPAWN.x, EYE, SPAWN.z);
        camera.rotation.set(SPAWN.pitch, SPAWN.yaw, 0, 'YXZ');
        s.fov = (R.tuning && R.tuning.fov) || 68;
      } else {
        camera.position.set(s.position[0], s.position[1], s.position[2]);
        camera.lookAt(s.target[0], s.target[1], s.target[2]);
      }
      if (Math.abs(camera.fov - s.fov) > .005) {
        camera.fov = s.fov; camera.updateProjectionMatrix();
      }
      if (!render) return s;
      this.showGear = (index === 2 && t > .40) || (index === 3 && (t < .13 || t > .80));
      if (game.campus && game.campus.flurry) game.campus.flurry.visible = index >= 1;
      // 直升机在四镜中保持同一套灯光/材质管线；第四镜切入精确飞行弧线。
      const step = clamp(dt || 0, 0, .12);
      this.flightTime += step;
      if (index === 3) {
        const hp = sampleHeliShot(t);
        const hp2 = sampleHeliShot(Math.min(1, t + .015));
        const hp0 = sampleHeliShot(Math.max(0, t - .015));
        this.heliRoot.position.set(hp[0], hp[1], hp[2]);
        const dx = hp2[0] - hp0[0], dz = hp2[2] - hp0[2];
        this.heliRoot.rotation.set(.045, Math.atan2(dx, dz), -.16, 'YXZ');
        this.heliRoot.visible = true;
        this.heli.pool.visible = true;
        // 探照灯在广场与人群上方缓慢横扫，与机身弧形航线分离。
        const tx = LANDMARKS.plaza.x + Math.sin(t * PI * 1.6 + .4) * 15;
        const tz = LANDMARKS.plaza.z + 3 + Math.cos(t * PI * 1.3) * 10;
        this.aimSearchlight(this._v2.set(tx, .12, tz), step || .016, false);
      } else {
        this.placePatrol(0, game, true);
        const target = this.patrolTarget([0, 0, 0]);
        this.aimSearchlight(this._v2.set(target[0], target[1], target[2]), 0, true);
      }
      this.updateRotors(step);
      if (index >= 1) {
        const time = this.elapsed;
        for (const actor of this.crowd) {
          const ph = actor.root.userData.phase || 0;
          actor.root.rotation.y = actor.root.userData.baseYaw + Math.sin(time * .8 + ph) * .06;
          actor.bones.spine.rotation.x = .12 + Math.sin(time * 1.7 + ph) * .035;
        }
      }
      return s;
    }
    updateIntro(dt, game) {
      if (!this.active || this.finished) return { done: true, shot: 3, t: 1 };
      const step = clamp(dt || 0, 0, .12);
      this.elapsed += step;
      const idx = shotAt(this.elapsed);
      const local = clamp((this.elapsed - SHOT_START[idx]) / SHOTS[idx].duration);
      this.applyShot(idx, local, true, step);
      return { done: this.elapsed >= TOTAL - 1e-6, shot: idx, t: local };
    }
    render(game) {
      const g = game || this.game;
      g.campus.draw(this.elapsed);
      if (this.showGear && g.gear && g.gear.draw) g.gear.draw(g.renderer, g.camera.aspect);
    }
    hideIntroUi() {
      if (this.introEl) this.introEl.hidden = true;
    }
    finish(game, { skipped = false } = {}) {
      this.game = game || this.game;
      this.active = false;
      this.finished = true;
      this.skipped = !!skipped;
      this.played = true;
      this.crowdGroup.visible = false;
      this.hideIntroUi();
      this.heliRoot.visible = true;
      this.heli.pool.visible = true;
      this.routeMode = 'patrol'; this.routeHold = 0; this.routeBlend = 0;
      this.orbitAngle = PI + .08;
      this.flightTime = 12;
      this.resetGameplay(this.game);
      this.placePatrol(0, this.game, true);
      const target = this.patrolTarget([0, 0, 0]);
      this.aimSearchlight(this._v2.set(target[0], target[1], target[2]), 0, true);
      const p = this.game.player, cam = this.game.camera;
      if (p && p.camera) p.camera(cam, 0);
      else { cam.position.set(SPAWN.x, EYE, SPAWN.z); cam.rotation.set(0, 0, 0, 'YXZ'); }
      const fov = (R.tuning && R.tuning.fov) || 68;
      if (Math.abs(cam.fov - fov) > .005) { cam.fov = fov; cam.updateProjectionMatrix(); }
      if (this.game.campus && this.game.campus.flurry) this.game.campus.flurry.visible = true;
    }
    // Retry: never replay the cinematic, but restore helicopter and radio state.
    onRetry(game) {
      this.game = game || this.game;
      this.active = false; this.finished = true; this.played = true;
      this.crowdGroup.visible = false;
      this.hideIntroUi();
      this.orbitAngle = PI + .08; this.flightTime = 12;
      this.resetGameplay(this.game);
      this.placePatrol(0, this.game, true);
      const target = this.patrolTarget([0, 0, 0]);
      this.aimSearchlight(this._v2.set(target[0], target[1], target[2]), 0, true);
    }
  }

  Intro.SHOTS = SHOTS;
  Intro.TOTAL = TOTAL;
  Intro.LANDMARKS = LANDMARKS;
  Intro.SPAWN = SPAWN;
  Intro.EYE = EYE;
  Intro.ease = ease;
  Intro.sampleShot = sampleShot;
  Intro.sampleHeliShot = sampleHeliShot;
  Intro.insideSpace = insideSpace;
  Intro.validatePath = validatePath;
  Intro.shotAt = shotAt;
  Intro.SHOT_START = SHOT_START;
  R.Intro = Intro;
})(window.Rime, window.RimeGPU ? window.RimeGPU.THREE : (typeof THREE !== 'undefined' ? THREE : null));