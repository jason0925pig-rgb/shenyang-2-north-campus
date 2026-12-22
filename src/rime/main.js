(function (R, T) {
  'use strict';
  const $ = id => document.getElementById(id);
  const field = $('field');
  let launchStamp = 0;
  let startView = null;

  // Loading view: one large progress bar that keeps creeping in real time,
  // plus minimal text. Internal stage status still drives startup telemetry and
  // keeps the action buttons locked until WebGPU, scene, physics and the spawn
  // view are actually ready; the on-screen percentage is intentionally a
  // comfort animation rather than a precise measure of backend work.
  const STAGE_ORDER = ['gpu', 'scene', 'pipeline', 'prologue'];
  function createStartView() {
    const root = $('rf-start'), bar = $('rf-progress-bar'), fill = bar?.querySelector('i');
    const heading = $('rf-start-title'), actions = $('rf-start-actions');
    const start = $('rf-startGame'), skip = $('rf-startSkip');
    const st = {};
    for (const name of STAGE_ORDER) st[name] = { status: 'pending', frac: 0, detail: '等待', unknown: false };
    let enabled = false, failed = false, raf = 0, shown = 0, startedAt = performance.now();
    function paintBar(v) {
      const value = R.clamp(v, 0, 1);
      if (fill) fill.style.width = (value * 100).toFixed(1) + '%';
      if (bar) {
        bar.setAttribute('aria-valuenow', String(Math.round(value * 100)));
        bar.setAttribute('aria-valuetext', Math.round(value * 100) + '%');
      }
    }
    function animate(now) {
      raf = 0;
      if (enabled || failed) return;
      const t = Math.max(0, (now - startedAt) / 1000);
      // Fast at first, then an endless slow creep toward 97% so the bar never
      // freezes while a slow GPU pipeline or shader compile is still running.
      const cap = Math.min(.97, .9 + t * .004);
      const target = cap * (1 - Math.exp(-t / 1.5));
      if (target > shown) shown = target;
      paintBar(shown);
      raf = requestAnimationFrame(animate);
    }
    function startLive() {
      cancelAnimationFrame(raf);
      startedAt = performance.now();
      shown = 0;
      paintBar(0);
      raf = requestAnimationFrame(animate);
    }
    function reset() {
      enabled = false;
      failed = false;
      if (start) start.disabled = true;
      if (skip) skip.disabled = true;
      if (actions) actions.hidden = true;
      if (heading) heading.textContent = '加载中';
      if (root) root.classList.remove('ready', 'error');
      for (const n of STAGE_ORDER) Object.assign(st[n], { status: 'pending', frac: 0, detail: '等待', unknown: false });
      startLive();
    }
    function set(name, patch) { Object.assign(st[name], patch); return st[name]; }
    function enable() {
      if (failed || !STAGE_ORDER.every(n => st[n].status === 'done')) return false;
      enabled = true;
      cancelAnimationFrame(raf);
      if (heading) heading.textContent = '加载完成';
      if (actions) actions.hidden = false;
      if (start) start.disabled = false;
      if (skip) skip.disabled = false;
      if (root) root.classList.add('ready');
      const from = shown, t0 = performance.now();
      const glide = now => {
        const k = Math.min(1, (now - t0) / 260);
        const v = from + (1 - from) * (1 - Math.pow(1 - k, 3));
        shown = v;
        paintBar(v);
        raf = k < 1 ? requestAnimationFrame(glide) : 0;
      };
      raf = requestAnimationFrame(glide);
      try { start?.focus({ preventScroll: true }); } catch (_) {}
      return true;
    }
    const api = {
      st, reset, enable, set, paint() { paintBar(shown); },
      get enabled() { return enabled; },
      gpuStart() { set('gpu', { status: 'active', detail: '初始化中', unknown: true, frac: 0 }); },
      gpuAdapter() { if (st.gpu.status !== 'done') set('gpu', { detail: '创建 WebGPU 渲染器', unknown: true }); },
      gpuDone() {
        set('gpu', { status: 'done', detail: '完成', unknown: false, frac: 1 });
        if (st.scene.status === 'pending') set('scene', { status: 'active', detail: '读取贴图', frac: .12 });
      },
      scene(step) {
        if (st.scene.status === 'pending') set('scene', { status: 'active', frac: .12, detail: '读取贴图' });
        if (st.scene.status === 'done' || st.scene.status === 'error') return;
        if (step === 'textures') set('scene', { frac: .45, detail: '贴图就绪' });
        else if (step === 'build') set('scene', { frac: .72, detail: '搭建校园' });
        else if (step === 'built') set('scene', { frac: 1, detail: '完成', status: 'done' });
      },
      pipelineStart() {
        if (st.pipeline.status === 'pending') set('pipeline', { status: 'active', frac: .08, detail: '准备 GPU 物理' });
      },
      pipeline(step) {
        if (st.pipeline.status === 'pending' || st.pipeline.status === 'done')
          set('pipeline', { status: 'active', frac: .08, detail: '准备 GPU 物理' });
        if (step === 'physics') set('pipeline', { frac: .12, detail: '创建物理世界' });
        else if (step === 'physicsDone') set('pipeline', { frac: .3, detail: '物理就绪' });
        else if (step === 'prewarm') set('pipeline', { frac: .4, detail: '预热各方向视野' });
        else if (step === 'prewarmDone') set('pipeline', { frac: .62, detail: '视野预热完成' });
        else if (step === 'spawn') set('pipeline', { frac: .7, detail: '绘制出生帧' });
        else if (step === 'spawnDone') set('pipeline', { frac: .82, detail: '出生帧就绪' });
        else if (step === 'submit') set('pipeline', { frac: .88, detail: '提交 GPU 工作' });
        else if (step === 'submitDone') set('pipeline', { frac: .96, detail: 'GPU 已同步' });
        else if (step === 'ready') set('pipeline', { frac: 1, detail: '完成', status: 'done' });
      },
      prologueBuilding() { set('prologue', { status: 'active', frac: .2, detail: '构建搜救机与镜头' }); },
      prologueReady() { set('prologue', { status: 'done', frac: 1, detail: '就绪' }); },
      prologuePlaying() { set('prologue', { status: 'active', frac: 1, detail: '播放中' }); },
      prologuePlayed() { set('prologue', { status: 'done', frac: 1, detail: '已播放' }); },
      error(name, detail) {
        failed = true;
        cancelAnimationFrame(raf);
        set(name || 'gpu', { status: 'error', detail: detail || '失败', unknown: false });
        if (root) root.classList.add('error');
        if (heading) heading.textContent = '加载失败';
        if (start) start.disabled = true;
        if (skip) skip.disabled = true;
      }
    };
    reset();
    return api;
  }

  function preferences() {
    const settings = {};
    for (const name of ['shake', 'sens', 'volume']) {
      const key = 'rime.' + name;
      const input = $('rf-' + name);
      try { input.value = localStorage.getItem(key) ?? input.value; } catch (_) {}
      const update = () => {
        settings[name] = Number(input.value) / 100;
        input.nextElementSibling.value = input.value + '%';
      };
      input.oninput = () => {
        update();
        try { localStorage.setItem(key, input.value); } catch (_) {}
      };
      update();
    }
    return settings;
  }

  // CPU orthographic preview of the real viewmodel geometry for the weapon wheel.
  // The models already carry merged, vertex-coloured triangle batches, so a
  // small painter-sorted canvas render gives every slot a true 3D icon without
  // adding a second WebGPU pipeline or reading pixels back from the frame.
  function drawWheelThumb(canvas, root, animate, spec, slot) {
    const g = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    if (!g) return;
    const bg = g.createRadialGradient(W * .54, H * .42, 3, W * .5, H * .52, W * .68);
    bg.addColorStop(0, '#304352'); bg.addColorStop(.55, '#1a2733'); bg.addColorStop(1, '#0b1118');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // Subtle turntable glow under the silhouette.
    const spot = g.createRadialGradient(W * .5, H * .8, 1, W * .5, H * .8, W * .44);
    spot.addColorStop(0, 'rgba(245,217,159,.22)'); spot.addColorStop(1, 'rgba(245,217,159,0)');
    g.fillStyle = spot; g.fillRect(0, 0, W, H);
    try {
      try {
        if (spec.charged) animate(0, 0, 0, 0, 0);
        else animate(0, 0, 0, 0, { toolToss: 0, spec, inspect: 0, reload: 0, empty: false, tension: 0 });
      } catch (_) {}
      root.updateMatrixWorld(true);
      const inv = new T.Matrix4().copy(root.matrixWorld).invert();
      const C = new T.Vector3(.86, .38, -.34).normalize();
      const V = C.clone().negate();
      const up = new T.Vector3(0, 1, 0);
      const right = new T.Vector3().crossVectors(V, up).normalize();
      const upS = new T.Vector3().crossVectors(right, V).normalize();
      const light = right.clone().multiplyScalar(-.28).addScaledVector(upS, .68).addScaledVector(C, .58).normalize();
      const tris = [];
      const M = new T.Matrix4(), p = new T.Vector3(), n = new T.Vector3();
      const collect = node => {
        if (!node || node.visible === false) return;
        if (node.isMesh && node.geometry?.attributes?.position) {
          const mat = node.material || {};
          // Text/label planes and additive glows are not part of the silhouette.
          const geo = node.geometry, pos = geo.attributes.position;
          if (!(mat.transparent && mat.map) && (pos && (geo.attributes.color || mat.color))) {
            const nrm = geo.attributes.normal, col = geo.attributes.color, idx = geo.index;
            M.multiplyMatrices(inv, node.matrixWorld);
            const P = new Float32Array(pos.count * 3);
            const N = new Float32Array(pos.count * 3);
            const CO = new Float32Array(pos.count * 3);
            const baseColor = mat.color || null;
            for (let i = 0; i < pos.count; i++) {
              p.fromBufferAttribute(pos, i).applyMatrix4(M);
              P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z;
              if (nrm) { n.fromBufferAttribute(nrm, i).transformDirection(M); N[i * 3] = n.x; N[i * 3 + 1] = n.y; N[i * 3 + 2] = n.z; }
              if (col) { CO[i * 3] = col.getX(i); CO[i * 3 + 1] = col.getY(i); CO[i * 3 + 2] = col.getZ(i); }
              else if (baseColor) { CO[i * 3] = baseColor.r; CO[i * 3 + 1] = baseColor.g; CO[i * 3 + 2] = baseColor.b; }
              else { CO[i * 3] = CO[i * 3 + 1] = CO[i * 3 + 2] = .8; }
            }
            const count = idx ? idx.count : pos.count;
            for (let k = 0; k + 2 < count; k += 3) {
              const ia = idx ? idx.getX(k) : k, ib = idx ? idx.getX(k + 1) : k + 1, ic = idx ? idx.getX(k + 2) : k + 2;
              const ax = P[ia * 3], ay = P[ia * 3 + 1], az = P[ia * 3 + 2];
              const bx = P[ib * 3], by = P[ib * 3 + 1], bz = P[ib * 3 + 2];
              const cx = P[ic * 3], cy = P[ic * 3 + 1], cz = P[ic * 3 + 2];
              const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
              const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
              let fx = e1y * e2z - e1z * e2y, fy = e1z * e2x - e1x * e2z, fz = e1x * e2y - e1y * e2x;
              const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
              if (fx * C.x + fy * C.y + fz * C.z < -.04) continue;
              let nx = N[ia * 3] + N[ib * 3] + N[ic * 3], ny = N[ia * 3 + 1] + N[ib * 3 + 1] + N[ic * 3 + 1], nz = N[ia * 3 + 2] + N[ib * 3 + 2] + N[ic * 3 + 2];
              const nl = Math.hypot(nx, ny, nz);
              if (nl > 1e-5) { nx /= nl; ny /= nl; nz /= nl; } else { nx = fx; ny = fy; nz = fz; }
              const diff = Math.max(0, nx * light.x + ny * light.y + nz * light.z);
              const rim = Math.pow(1 - Math.min(1, Math.abs(nx * C.x + ny * C.y + nz * C.z)), 2.2) * .16;
              const shade = .4 + diff * .78 + rim;
              const toS = v => Math.round(255 * Math.pow(Math.max(0, Math.min(1, v * shade)), 1 / 2.2));
              const r = (CO[ia * 3] + CO[ib * 3] + CO[ic * 3]) / 3;
              const gg = (CO[ia * 3 + 1] + CO[ib * 3 + 1] + CO[ic * 3 + 1]) / 3;
              const b = (CO[ia * 3 + 2] + CO[ib * 3 + 2] + CO[ic * 3 + 2]) / 3;
              const mx = (ax + bx + cx) / 3, my = (ay + by + cy) / 3, mz = (az + bz + cz) / 3;
              tris.push({
                sx0: right.x * ax + right.y * ay + right.z * az, sy0: upS.x * ax + upS.y * ay + upS.z * az,
                sx1: right.x * bx + right.y * by + right.z * bz, sy1: upS.x * bx + upS.y * by + upS.z * bz,
                sx2: right.x * cx + right.y * cy + right.z * cz, sy2: upS.x * cx + upS.y * cy + upS.z * cz,
                depth: C.x * mx + C.y * my + C.z * mz,
                color: 'rgb(' + toS(r) + ',' + toS(gg) + ',' + toS(b) + ')'
              });
            }
          }
        }
        for (const ch of node.children) collect(ch);
      };
      for (const ch of root.children) collect(ch);
      if (tris.length) {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const t of tris) {
          const loX = Math.min(t.sx0, t.sx1, t.sx2), hiX = Math.max(t.sx0, t.sx1, t.sx2);
          const loY = Math.min(t.sy0, t.sy1, t.sy2), hiY = Math.max(t.sy0, t.sy1, t.sy2);
          if (loX < minX) minX = loX; if (hiX > maxX) maxX = hiX;
          if (loY < minY) minY = loY; if (hiY > maxY) maxY = hiY;
        }
        const bw = Math.max(.001, maxX - minX), bh = Math.max(.001, maxY - minY);
        const fit = Math.min((W - 20) / bw, (H - 18) / bh);
        const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
        // Soft ground shadow behind the model.
        const shY = H * .5 - (minY - cy) * fit;
        g.fillStyle = 'rgba(0,0,0,.28)';
        g.beginPath(); g.ellipse(W / 2, Math.min(H - 8, shY + 3), Math.min(W * .31, bw * fit * .46), 10, 0, 0, Math.PI * 2); g.fill();
        tris.sort((a, b) => a.depth - b.depth);
        for (const t of tris) {
          const x0 = W / 2 + (t.sx0 - cx) * fit, y0 = H / 2 - (t.sy0 - cy) * fit;
          const x1 = W / 2 + (t.sx1 - cx) * fit, y1 = H / 2 - (t.sy1 - cy) * fit;
          const x2 = W / 2 + (t.sx2 - cx) * fit, y2 = H / 2 - (t.sy2 - cy) * fit;
          g.fillStyle = t.color; g.strokeStyle = t.color; g.lineWidth = .6;
          g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineTo(x2, y2); g.closePath();
          g.fill(); g.stroke();
        }
        // A tiny per-slot accent line sells the physical card without covering it.
        g.fillStyle = 'rgba(245,217,159,.5)';
        g.fillRect(W / 2 - 18, H - 7, 36, 1.5);
      }
    } catch (error) {
      console.warn('Rime wheel thumb', slot, error);
    }
  }

  class Session {
    constructor(campus, hooks = {}) {
      const sessionAt = performance.now();
      this.startup = { launchAt: launchStamp || sessionAt, sessionAt, stages: {}, progress: [], introPlayed: false };
      this.hooks = hooks || {};
      this.state = 'loading';
      this.lookGuardUntil = 0;
      this.settings = preferences();
      this.sound = new R.Sound();
      this.space = new R.Space();
      this.player = new R.Player(this.space, this.sound);
      this.campus = campus;
      this.scene = campus.scene;
      this.camera = campus.cam;
      this.camera.near = .065;
      this.renderer = campus.renderer;
      this.resize();
      R.buildLevel(this.scene, this.space, campus);
      this.gear = new R.Gear(this, [R.hammer,R.bow,R.pistol,R.smg,R.launcher,R.laser,R.charge,R.ball]);
      this.fx = new R.Feedback(this);
      this.horde = new R.Horde(this);
      this.debris = new R.Debris(this);
      this.rockets = new R.Ordnance(this);
      this.classrooms=this.rockets.stages.find(s=>s.set.name==='classrooms');
      this.introPlayed = false;
      this.emit('prologue', 'building');
      if (startView) startView.prologueBuilding();
      this.intro = R.Intro ? new R.Intro(this) : null;
      this.emit('prologue', 'ready');
      if (startView) startView.prologueReady();
      this.createWheel();
      this.bind();
      this.resetState();
      this.startup.sessionMs = +(performance.now() - sessionAt).toFixed(1);
      R.startup = this.startup;
      this.warm();
    }
    emit(stage, step) {
      this.startup.progress.push({ t: +(performance.now() - this.startup.launchAt).toFixed(1), stage, step });
      if (this.hooks && typeof this.hooks.stage === 'function') this.hooks.stage(stage, step, this);
    }
    resize() {
      this.campus.resize();
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
    }
    resetState() {
      this.player.reset();
      this.gear.reset();
      this.elapsed = 0;
      this.kick = this.hurt = this.hit = this.kills = 0;
      this.health = 100;
      this.fx.reset();
      this.debris.reset();
      this.rockets.reset();
      this.horde.reset();
      if (this.intro) this.intro.resetGameplay(this);
    }
    reset() {
      if (this.state === 'intro' || this.state === 'ready') {
        cancelAnimationFrame(this.frameId);
        this.intro?.finish(this, { skipped: true });
      }
      this.resetState();
      this.introPlayed = true;
      this.intro?.onRetry(this);
      if (this.state === 'loading' || this.state === 'ready' || this.state === 'error') return;
      this.resume();
    }
    // Stage only the visuals the held hammer can produce on its first hit:
    // sparks/chips (fx.mesh), a small stone chip with its contact shadow, and
    // the two dust/fire sprite blend states. Everything else (other weapons,
    // projectiles, decals, beams) stays cold and is compiled on demand or in
    // the background, so the loading screen does not pay for the whole game.
    prime(){
      const scene=this.scene,O=this.rockets,undo=[];
      const show=(m,x,y,z,s)=>{
        const v=m.visible,c=m.frustumCulled;
        m.visible=true;m.frustumCulled=false;m.position.set(x,y,z);if(s)m.scale.setScalar(s);
        scene.add(m);undo.push(()=>{scene.remove(m);m.visible=v;m.frustumCulled=c});
      };
      const fx=this.fx.mesh,oldCount=fx.count;
      const t=new T.Matrix4().makeTranslation(.35,1.3,-79.4);
      fx.count=Math.max(1,oldCount);
      fx.setMatrixAt(0,t);fx.setColorAt(0,new T.Color(0xd6d0c2));
      fx.instanceMatrix.needsUpdate=true;if(fx.instanceColor)fx.instanceColor.needsUpdate=true;
      undo.push(()=>{fx.count=oldCount;fx.instanceMatrix.needsUpdate=true;});
      for(const [i,blend] of [[0,T.NormalBlending],[1,T.AdditiveBlending]]){
        const s=O.cloud[i],v=s.visible;
        s.material.blending=blend;s.material.opacity=.65;
        s.visible=true;s.position.set(.6+i*.7,1.3,-79.4);s.scale.setScalar(1.4);
        undo.push(()=>{s.visible=v});
      }
      const e=this.debris.small[0];
      if(e){
        e.mesh.visible=true;e.mesh.frustumCulled=false;e.mesh.position.set(1.4,1.1,-79.4);
        const shadow=e.shadow;
        if(shadow){shadow.visible=true;shadow.position.set(1.4,.05,-79.4);}
        undo.push(()=>{
          e.mesh.visible=false;
          e.mesh.frustumCulled=true;
          if(shadow){shadow.visible=false;shadow.position.set(0,0,0);}
        });
      }
      return ()=>{for(const f of undo)f()};
    }
    // WebGPU startup: wait for the GPU rigid-body world, then draw one frame
    // of the actual spawn view (campus + held hammer + first-hit visuals +
    // rescue helicopter pipeline) and wait for that single submission once.
    async warm() {
      const r = this.renderer, d = r.backend && r.backend.device, S = this.startup, stages = S.stages;
      let unprime = null;
      try {
        this.emit('pipeline', 'physics');
        const tPhysics = performance.now();
        if (r.backend && r.backend.isWebGPUBackend) {
          await this.debris.initPromise;
          if (this.debris.initError) throw this.debris.initError;
          if (!this.debris.ready) throw new Error('WebGPU rigid-body world did not become ready');
        } else {
          for (let i = 1; i <= 6; i++) {
            this.camera.rotation.y = i * Math.PI / 3;
            this.campus.draw(0);
          }
        }
        stages.physicsMs = +(performance.now() - tPhysics).toFixed(1);
        this.emit('pipeline', 'physicsDone');
        if (this.state !== 'loading') return;
        const tDraw = performance.now();
        const programs0 = r.info.memory.programs;
        unprime = this.prime();
        this.intro?.preview(this);
        const spawnYaw = this.player.yaw;
        // Turning right after entry used to expose unseen WebGPU material
        // pipelines and stall for 50-260 ms per new view. Draw all eight yaw
        // directions behind the loading card so the first real mouse turn is
        // already warm (the measured cost is ~4-5 s once, not per turn).
        this.emit('pipeline', 'prewarm');
        for (let i = 0; i < 8 && this.state === 'loading'; i++) {
          this.player.yaw = spawnYaw + i * Math.PI / 4;
          this.player.camera(this.camera, 0);
          this.campus.draw(0);
          if (d && d.queue && d.queue.onSubmittedWorkDone) await d.queue.onSubmittedWorkDone();
        }
        this.player.yaw = spawnYaw;
        this.player.camera(this.camera, 0);
        this.emit('pipeline', 'prewarmDone');
        this.emit('pipeline', 'spawn');
        this.campus.draw(0);
        this.gear.draw(r, this.camera.aspect);
        this.emit('pipeline', 'spawnDone');
        if (d && d.queue && d.queue.onSubmittedWorkDone) {
          this.emit('pipeline', 'submit');
          await d.queue.onSubmittedWorkDone();
          this.emit('pipeline', 'submitDone');
        }
        stages.spawnMs = +(performance.now() - tDraw).toFixed(1);
        S.programsBefore = programs0;
        S.programsSpawn = r.info.memory.programs;
      } catch (error) {
        if (unprime) unprime();
        this.intro?.endPreview(this);
        this.fail(error);
        return;
      }
      if (unprime) unprime();
      this.intro?.endPreview(this);
      if (this.state !== 'loading') return;
      this.player.camera(this.camera, 0);
      this.render();
      const now = performance.now();
      S.warmDoneAt = now;
      S.readyAt = now;
      S.toReadyMs = +(now - S.launchAt).toFixed(1);
      this.state = 'ready';
      this.emit('pipeline', 'ready');
      R.startup = S;
      if (startView) startView.enable();
    }
    startGame(skip = false) {
      if (this.state !== 'ready') return false;
      if (skip) {
        this.introPlayed = true;
        this.intro?.finish(this, { skipped: true });
        this.resume();
        return true;
      }
      if (!this.intro) {
        this.introPlayed = true;
        this.enterPausedAfterIntro('序章结束。点击继续行动以锁定鼠标。');
        return true;
      }
      this.state = 'intro';
      this.introPlayed = false;
      $('rf-start').hidden = true;
      $('rf-pause').hidden = true;
      $('rf-load').hidden = true;
      $('hud').hidden = true;
      const introEl = $('rf-intro'); if (introEl) introEl.hidden = false;
      this.intro.start(this);
      if (startView) startView.prologuePlaying();
      this.introLast = performance.now();
      cancelAnimationFrame(this.frameId);
      this.frameId = requestAnimationFrame(this.introFrame);
      return true;
    }
    introFrame(now) {
      if (this.state !== 'intro') return;
      const dt = R.clamp((now - this.introLast) / 1000, 0, .1);
      this.introLast = now;
      const res = this.intro.updateIntro(dt, this);
      this.intro.render(this);
      if (res.done || this.intro.elapsed >= this.intro.duration - 1e-6) {
        this.finishIntro();
        return;
      }
      this.frameId = requestAnimationFrame(this.introFrame);
    }
    finishIntro() {
      if (this.state !== 'intro') return;
      cancelAnimationFrame(this.frameId);
      this.introPlayed = true;
      this.intro?.finish(this, { skipped: false });
      if (startView) startView.prologuePlayed();
      this.enterPausedAfterIntro('序章结束。点击继续行动以锁定鼠标。');
    }
    enterPausedAfterIntro(message) {
      this.state = 'playing';
      this.player.camera(this.camera, 0);
      this.render();
      this.stop('paused', message);
      const title = $('rf-title'); if (title) title.textContent = '行动准备';
      const play = $('rf-play'); if (play) play.textContent = '进入行动';
    }
    skipIntro() {
      if (this.state === 'ready') {
        this.introPlayed = true;
        this.intro?.finish(this, { skipped: true });
        this.resume();
        return;
      }
      if (this.state !== 'intro') return;
      cancelAnimationFrame(this.frameId);
      this.introPlayed = true;
      this.intro?.finish(this, { skipped: true });
      this.resume();
    }
    fail(error){
      if(this.state==='error')return;
      this.state='error';
      this.failed=error;
      console.error('RimeGPU:',error);
      cancelAnimationFrame(this.frameId);
      if(document.pointerLockElement)document.exitPointerLock();
      try{this.player.release();this.gear.release();this.closeWheel(false);this.sound.pause();}catch(_){}
      this.intro?.endPreview(this); this.intro?.hideIntroUi?.();
      $('rf-start').hidden=true; const introEl=$('rf-intro'); if(introEl)introEl.hidden=true;
      $('hud').hidden=true;$('rf-load').hidden=true;$('rf-pause').hidden=false;
      $('rf-title').textContent='无法进入关卡';
      $('rf-result').textContent='WebGPU 初始化失败，请确认浏览器已开启硬件加速并更新显卡驱动，或返回主菜单。';
      $('rf-play').hidden=$('rf-retry').hidden=true;
      if(this.hooks&&typeof this.hooks.error==='function')this.hooks.error(error,'pipeline');
      else if(startView)startView.error('pipeline','失败');
    }
    resume() {
      if (this.state === 'playing') return;
      if (this.state === 'intro') {
        cancelAnimationFrame(this.frameId);
        this.introPlayed = true;
        this.intro?.finish(this, { skipped: true });
      }
      this.state = 'playing';
      $('rf-start').hidden = true;
      const introEl = $('rf-intro'); if (introEl) introEl.hidden = true;
      $('rf-pause').hidden = $('rf-load').hidden = true;
      $('hud').hidden = false;
      field.focus();
      this.sound.volume = this.settings.volume;
      this.sound.resume();
      this.last = performance.now();
      cancelAnimationFrame(this.frameId);
      this.frameId = requestAnimationFrame(this.frame);
      const failed = () => {
        if (this.state === 'playing' && document.pointerLockElement !== field)
          this.stop('paused', '浏览器未能锁定鼠标，请点击继续。');
      };
      try {
        if (document.pointerLockElement !== field) field.requestPointerLock()?.catch(failed);
      } catch (_) { failed(); }
      const S = this.startup, now = performance.now();
      if (!S.playingAt) { S.playingAt = now; S.toPlayingMs = +(now - S.launchAt).toFixed(1); }
      S.resumedAt = now; S.toResumedMs = +(now - S.launchAt).toFixed(1);
      S.introPlayed = !!this.introPlayed;
      R.startup = S;
      if (startView) startView.prologuePlayed();
    }
    stop(state = 'paused', message = '') {
      if (this.state !== 'playing') return;
      this.state = state;
      cancelAnimationFrame(this.frameId);
      this.player.release();
      this.gear.release();
      this.closeWheel(false);
      this.sound.pause();
      if (document.pointerLockElement === field) document.exitPointerLock();
      $('hud').hidden = true;
      $('rf-load').hidden = true;
      $('rf-pause').hidden = false;
      $('rf-result').textContent = message;
      $('rf-title').textContent = { paused:'行动暂停', lost:'信号中断', won:'守住六波' }[state];
      $('rf-play').hidden = state === 'lost';
      $('rf-play').textContent = state === 'won' ? '继续生存' : '继续行动';
      $(state === 'paused' ? 'rf-play' : 'rf-retry').focus();
    }
    createWheel(){
      this.wheel=$('rf-wheel');
      this.wheelItems=this.gear.items.map(({spec,root,animate},i)=>{
        const item=document.createElement('div');
        item.className='rf-wheel-item';
        item.setAttribute('aria-label',(i+1)+' '+spec.name);
        const angle=i*Math.PI/4;
        item.style.left=50+37.5*Math.sin(angle)+'%';
        item.style.top=50-37.5*Math.cos(angle)+'%';
        const canvas=document.createElement('canvas');
        canvas.className='rf-wheel-thumb';
        canvas.width=176; canvas.height=132;
        canvas.setAttribute('aria-hidden','true');
        drawWheelThumb(canvas,root,animate,spec,i+1);
        const index=document.createElement('b');
        index.className='rf-wheel-index'; index.textContent=String(i+1);
        const label=document.createElement('span');
        label.className='rf-wheel-label'; label.textContent=spec.name;
        item.append(canvas,index,label);
        this.wheel.append(item);
        return item;
      });
    }
    selectWheel(slot){
      this.wheelSlot=slot;
      for(const [i,item] of this.wheelItems.entries())item.classList.toggle('selected',i===slot);
      $('rf-wheel-name').textContent=this.gear.items[slot].spec.name;
    }
    closeWheel(select){
      if(this.wheel.hidden)return;
      this.wheel.hidden=true;
      if(select)this.gear.select(this.wheelSlot);
    }
    bind() {
      this.frame = this.frame.bind(this);
      this.introFrame = this.introFrame.bind(this);
      $('rf-play').onclick = () => this.resume();
      $('rf-retry').onclick = () => this.reset();
      window.addEventListener('resize', () => {
        this.resize();
        if (this.state === 'intro' && this.intro) this.intro.render(this);
        else if (this.state !== 'loading' && this.state !== 'error') this.render();
      });
      window.addEventListener('blur', () => this.stop());
      document.addEventListener('visibilitychange', () => { if (document.hidden) this.stop(); });
      document.addEventListener('pointerlockchange', () => {
        if (document.pointerLockElement !== field) this.stop();
        else {
          // Pointer lock can synthesize one jump-sized movement event while
          // the cursor warps to the canvas centre. Ignore that first window.
          this.lookGuardUntil = performance.now() + 70;
          if (this.player) this.player.lastLookAt = 0;
          if (this.state !== 'playing') document.exitPointerLock();
        }
      });
      document.addEventListener('pointerlockerror', () => {
        if (this.state === 'playing' && document.pointerLockElement !== field)
          this.stop('paused', '浏览器未能锁定鼠标，请点击继续。');
      });
      document.addEventListener('mousemove', e => {
        if(!this.wheel.hidden){
          this.wheelX=R.clamp(this.wheelX+e.movementX,-140,140);
          this.wheelY=R.clamp(this.wheelY+e.movementY,-140,140);
          if(Math.hypot(this.wheelX,this.wheelY)>12){
            const a=Math.atan2(this.wheelX,-this.wheelY);
            this.selectWheel((Math.round(a/(Math.PI/4))+8)%8);
          }
          return;
        }
        if (document.pointerLockElement === field && this.state === 'playing') {
          const now = performance.now();
          if (now >= (this.lookGuardUntil || 0))
            this.player.lookEvent(e.movementX, e.movementY, this.settings.sens * (1 - .39 * this.gear.aim), now);
        }
      });
      document.addEventListener('keydown', e => {
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        if (this.state === 'intro') {
          if (!e.repeat && (e.code === 'Escape' || e.code === 'Enter')) { e.preventDefault(); this.skipIntro(); }
          return;
        }
        if (this.state !== 'playing') return;
        if (e.code === 'Space') e.preventDefault();
        if (e.code === 'Tab') e.preventDefault();
        if (e.repeat) return;
        if (e.code === 'Escape' || e.code === 'KeyP') return this.stop();
        if(e.code==='Tab'){
          this.wheelX=this.wheelY=0;
          this.gear.release();
          this.player.release();
          this.selectWheel(this.gear.slot);
          this.wheel.hidden=false;
          return;
        }
        if(!this.wheel.hidden){
          if(/^Digit[1-8]$/.test(e.code))this.selectWheel(Number(e.code.at(-1))-1);
          return;
        }
        this.player.down(e.code);
        this.gear.action(e.code);
      });
      document.addEventListener('mousedown', e => {
        if(this.state!=='playing'||document.pointerLockElement!==field||!this.wheel.hidden)return;
        if(!e.button)this.gear.press();
        if(e.button===2)this.gear.aimAt(true);
      });
      document.addEventListener('mouseup', e => {
        if(!e.button)this.gear.lift();
        if(e.button===2)this.gear.aimAt(false);
      });
      document.addEventListener('keyup', e => {
        this.player.keys.delete(e.code);
        if(e.code==='Tab')this.closeWheel(this.state==='playing');
      });
      field.addEventListener('wheel',e=>{
        if(this.state !== 'playing'||!e.deltaY||!this.wheel.hidden)return;
        const g=this.gear,n=g.items.length;
        g.select((g.slot+Math.sign(e.deltaY)+n)%n);
      });
      field.oncontextmenu = e => e.preventDefault();
      field.addEventListener('webglcontextlost', e => {
        e.preventDefault();
        this.stop('lost', '图形设备连接已中断，请返回主菜单重新进入。');
        $('rf-retry').hidden = $('rf-play').hidden = true;
      });
      // WebGPU: a lost device is terminal for this session; return to the menu.
      const device = this.renderer?.backend?.device;
      if (device?.lost) device.lost.then(info => {
        const error = new Error('WebGPU device lost' + (info?.message ? ': ' + info.message : ''));
        if (this.state === 'error') return;
        if (this.state === 'loading') { this.fail(error); return; }
        console.error('RimeGPU:', error);
        this.stop('lost', '图形设备连接已中断，请返回主菜单重新进入。');
        this.state = 'lost';
        $('rf-load').hidden = true;
        $('rf-pause').hidden = false;
        $('hud').hidden = true;
        $('rf-title').textContent = '信号中断';
        $('rf-result').textContent = '图形设备连接已中断，请返回主菜单重新进入。';
        $('rf-retry').hidden = $('rf-play').hidden = true;
      });
    }
    strike(spec) {
      const p=this.player;
      const height=p.eye+this.space.floor(p.x,p.z);
      const ax=-Math.sin(p.yaw),az=-Math.cos(p.yaw);
      const wall=this.space.trace(p.x,height,p.z,ax,Math.tan(p.pitch),az,spec.reach);
      const shot=this.rockets.aim();
      const scenery=this.rockets.cast(shot.point,shot.dir,spec.reach);
      if(scenery?.stage)this.rockets.wallHit(scenery,shot.dir,1.78);
      let hit=false;
      for (const u of this.horde.pool) {
        if(!u.active||u.hp<=0)continue;
        const x=u.x-p.x,z=u.z-p.z,d=Math.hypot(x,z);
        if(d>spec.reach || x*ax+z*az<d*Math.cos(spec.halfAngle) ||
            this.space.trace(p.x,height,p.z,x,1.21+this.space.floor(u.x,u.z)-height,z) || Math.abs(p.pitch)>.99)continue;
        this.horde.hit(u,spec.damage,spec.knock);
        hit=true;
      }
      if (hit) this.hit=.16;
      if (hit || wall) this.sound.impact(hit?1:.65);
      this.kick=hit || wall ? -.063 : -.018;
    }
    shoot(spec,charge) {
      if(spec.launcher){
        const shot=this.rockets.aim(spec,{targetKick:this.kick,viewKick:.058});
        this.lastShot=shot;
        this.rockets.fire('rocket',shot);
        return;
      }
      if(spec.tool)return this.rockets.fire(spec.tool);
      if(spec.capacity){
        const shot=this.rockets.aim(spec,{targetKick:this.kick,viewKick:spec.kick||0});
        this.lastShot=shot;
        this.kick=spec.kick||0;
        const origin=shot.point, dir=shot.dir, wall=shot.hit||null;
        const hl=Math.hypot(dir.x,dir.z)||1e-6, hx=dir.x/hl, hz=dir.z/hl, slope=dir.y/hl;
        let limit=wall?wall.distance:shot.range, target=null;
        for(const u of this.horde.pool) {
          if(!u.active||u.hp<=0)continue;
          const dx=u.x-origin.x,dz=u.z-origin.z,hd=dx*hx+dz*hz;
          if(hd<=0)continue;
          const dist=hd/hl;
          if(dist>limit)continue;
          const y=origin.y+slope*hd-this.space.floor(u.x,u.z);
          if(y<.02||y>1.96)continue;
          if(Math.abs(dx*hz-dz*hx)>.335+Math.min(.18,.011*hd))continue;
          limit=dist;target=u;
        }
        const end=target?origin.clone().addScaledVector(dir,limit):
          wall&&wall.point?wall.point.clone():origin.clone().addScaledVector(dir,limit);
        const delta=end.clone().sub(origin), length=delta.length();
        if(length>.035&&T.CylinderGeometry&&T.MeshBasicMaterial&&T.Mesh&&this.scene){
          if(!this.tracers){
            this.tracers=[];this.tracerCursor=0;
            const geo=new T.CylinderGeometry(.0055,.0055,1,5);
            for(let i=0;i<8;i++){
              const mat=new T.MeshBasicMaterial({color:0xffdca6,transparent:true,opacity:.78,
                depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});
              const mesh=new T.Mesh(geo,mat);
              mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=3;
              this.scene.add(mesh);
              this.tracers.push({mesh,life:0,duration:.07});
            }
          }
          const tr=this.tracers[this.tracerCursor++%this.tracers.length];
          tr.mesh.position.copy(origin).addScaledVector(delta,.5);
          tr.mesh.quaternion.setFromUnitVectors(R.V(0,1,0),delta.multiplyScalar(1/length));
          tr.mesh.scale.set(1,length,1);
          tr.mesh.material.opacity=.78;
          tr.mesh.visible=true;
          tr.life=tr.duration;
        }
        if(target){
          this.horde.hit(target,spec.damage,spec.knock);
          this.hit=.115;
        }else if(wall)this.rockets.firearm(wall,dir);
        return;
      }
      const shot=this.rockets.aim(spec,{targetKick:this.kick,viewKick:0});
      this.lastShot=shot;
      const origin=shot.point, dir=shot.dir, wall=shot.hit||null;
      const hl=Math.hypot(dir.x,dir.z)||1e-6, hx=dir.x/hl, hz=dir.z/hl, slope=dir.y/hl;
      let limit=wall?wall.distance:shot.range, target=null;
      for(const u of this.horde.pool) {
        if(!u.active||u.hp<=0)continue;
        const dx=u.x-origin.x,dz=u.z-origin.z,hd=dx*hx+dz*hz;
        if(hd<=0)continue;
        const dist=hd/hl;
        if(dist>limit)continue;
        const y=origin.y+slope*hd-this.space.floor(u.x,u.z);
        if(y<.02||y>1.96)continue;
        if(Math.abs(dx*hz-dz*hx)>.335+Math.min(.18,.011*hd))continue;
        limit=dist;target=u;
      }
      const end=target?origin.clone().addScaledVector(dir,limit):
        wall&&wall.point?wall.point.clone():origin.clone().addScaledVector(dir,limit);
      const length=end.distanceTo(origin);
      this.fx.fly(origin.x,origin.y,origin.z,dir.x,dir.y,dir.z,length,true);
      if(target){
        this.horde.hit(target,31+83*charge,2+charge*4);
        this.hit=.18;
        this.sound.impact(.29);
      }else if(wall)this.rockets.firearm(wall,dir);
      this.kick=.027*charge;
    }
    damage(n) {
      if (this.state!=='playing'||this.hurt>.35)return;
      this.health=Math.max(0,this.health-n);
      this.sound.hurt();
      this.kick=.067;
      this.hurt=.79;
      if (!this.health) this.stop('lost','存活至第 '+this.horde.wave+' 波　·　击倒 '+this.kills+' 只');
    }
    update(dt) {
      this.elapsed += dt;
      this.player.update(dt, this.gear.mobility);
      this.kick *= Math.exp(-14 * dt);
      this.gear.update(dt);
      this.hit=Math.max(0,this.hit-dt);
      this.hurt=Math.max(0,this.hurt-dt);
      this.horde.update(dt);
      this.rockets.update(dt);
      this.debris.update(dt);
      this.rockets.flush();
      this.fx.update(dt);
      if(this.tracers)for(const tr of this.tracers)if(tr.life>0){
        tr.life=Math.max(0,tr.life-dt);
        if(tr.life<=0)tr.mesh.visible=false;
        else tr.mesh.material.opacity=.78*(tr.life/tr.duration);
      }
      if (this.intro) this.intro.updateGameplay(dt, this);
      const h=this.horde;
      $('rf-task').textContent = '第 '+h.wave+' 波　 /　击倒 '+this.kills+(h.wait?'　 ·　休整 '+Math.ceil(h.wait)+' s':'');
      $('rf-hand').textContent = this.gear.status;
      $('rf-hint').textContent = this.fx.heal ? '体力 +'+this.fx.gain : '';
      $('rf-life').firstElementChild.textContent = '+ '+this.health;
      $('rf-life').lastElementChild.value = this.health;
      $('rf-hurt').style.opacity = Math.max(this.hurt,this.health<=24?.18:0);
      $('rf-hit').hidden=!this.hit;
      $('rf-aim').hidden = this.gear.weight > .15;
    }
    render() {
      this.player.camera(this.camera, this.settings.shake*(1-.82*this.gear.aim), this.kick,this.gear.aim);
      this.camera.position.y += this.space.floor(this.player.x,this.player.z);
      const p=this.player;
      const outside=p.x>100&&this.classrooms.collapse;
      this.campus.flurry.visible = outside||!R.indoors(p.x,p.z);
      this.campus.draw(this.elapsed);
      this.gear.draw(this.renderer, this.camera.aspect);
    }
    frame(now) {
      if (this.state !== 'playing') return;
      const dt = R.clamp((now-this.last)/1000, 0, .1);
      this.last = now;
      if (dt > 0) this.update(dt);
      this.render();
      if (this.state === 'playing') this.frameId = requestAnimationFrame(this.frame);
    }
  }
  R.Session = Session;

  // A mode owns its canvas and document events until returning to the menu.
  // Reloading locally releases the WebGPU device and Web Audio even on mobile browsers.
  document.querySelectorAll('.home').forEach(el => el.onclick = () => location.reload());
  $('visit').onclick = () => {
    $('modes').hidden = true;
    $('tour').hidden = false;
    startCampus();
  };
  $('expedition').onclick = async () => {
    launchStamp = performance.now();
    $('modes').hidden = true;
    $('rime').hidden = false;
    $('rf-load').hidden = true;
    $('rf-pause').hidden = true;
    $('rf-start').hidden = false;
    document.title = '霜线 · 雪夜回声';
    const GPU = window.RimeGPU;
    const view = startView = createStartView();
    let session = null;
    const mode = {
      canvas: field, failed: false,
      gpuReady() { view.gpuDone(); },
      scene(step) { view.scene(step); },
      ready(campus) {
        view.pipelineStart();
        try {
          session = new R.Session(campus, {
            stage: (name, step) => { if (name === 'pipeline') view.pipeline(step); },
            error: (error, stage) => mode.error(error, stage || 'pipeline')
          });
          R.session = session;
        } catch (error) { mode.error(error, 'pipeline'); }
      },
      error(error, stage) {
        if (mode.failed) return;
        mode.failed = true;
        const failedStage = stage || (view.st.gpu.status === 'done'
          ? (view.st.scene.status === 'done' ? 'pipeline' : 'scene') : 'gpu');
        if (document.pointerLockElement) document.exitPointerLock();
        view.error(failedStage, '失败');
        $('rf-start').hidden = true;
        const introEl = $('rf-intro'); if (introEl) introEl.hidden = true;
        $('rf-load').hidden = true;
        $('rf-pause').hidden = false;
        $('hud').hidden = true;
        $('rf-title').textContent = '无法进入关卡';
        $('rf-result').textContent = GPU
          ? 'WebGPU 设备初始化失败，请确认浏览器已开启硬件加速并更新显卡驱动，或返回主菜单。'
          : '生存模式需要支持 WebGPU 的桌面浏览器（Chrome / Edge 113 及以上），或返回主菜单。';
        $('rf-play').hidden = $('rf-retry').hidden = true;
        console.error(error);
      }
    };
    $('rf-startGame').onclick = () => { if (session) session.startGame(false); };
    $('rf-startSkip').onclick = () => { if (session) session.startGame(true); };
    $('rf-skip').onclick = () => { if (session) session.skipIntro(); };
    try {
      view.gpuStart();
      if (!GPU) throw new Error('RimeGPU runtime is not loaded');
      if (!navigator.gpu) throw new Error('WebGPU is not available in this browser');
      await GPU.limitsReady;
      if (mode.failed) return;
      view.gpuAdapter();
      startCampus(mode);
    } catch (error) { mode.error(error, 'gpu'); }
  };
})(window.Rime, window.RimeGPU?window.RimeGPU.THREE:THREE);
