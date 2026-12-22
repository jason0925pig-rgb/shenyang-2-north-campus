// The walkable plane is XZ, up is +Y. All distances are in metres.
// No renderer or physics-engine dependencies in the player controller.
window.Rime = {};
(function (R) {
  'use strict';
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const damp = (a, b, rate, dt) => a + (b - a) * -Math.expm1(-rate * dt);
  function smooth(v) {
    v = clamp(v);
    return v * v * (3 - 2 * v);
  }
  function random(seed) {
    return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  }

  // Sweeps along each axis use the actual rounded disc/box corners. The short
  // motion substeps keep these sweeps accurate even for a diagonal slide.
  class Space {
    constructor() {
      this.boxes = [];
      this.grid = new Map();
      this.revision = 0;
      this._stamp = 0;
    }
    add(x, z, width, depth, top = 8, bottom = 0) {
      const b = { x, z, width, depth, bottom, top, enabled: true,
        left: x - width / 2, right: x + width / 2, back: z - depth / 2, front: z + depth / 2 };
      this.boxes.push(b);
      this._index(b);
      this.revision++;
      return b;
    }
    // Register a box in the 12 m grid with two metres of padding, which also
    // covers adjacent cells for movement and short casts.
    _index(b) {
      b._keys = [];
      b._gx0 = Math.floor((b.left - 2) / 12); b._gx1 = Math.floor((b.right + 2) / 12);
      b._gz0 = Math.floor((b.back - 2) / 12); b._gz1 = Math.floor((b.front + 2) / 12);
      for (let i = b._gx0; i <= b._gx1; i++)
        for (let j = b._gz0; j <= b._gz1; j++) {
          const key = i * 1024 + j;
          if (!this.grid.has(key)) this.grid.set(key, []);
          this.grid.get(key).push(b);
          b._keys.push(key);
        }
    }
    _unindex(b) {
      if (!b._keys) return;
      for (const key of b._keys) {
        const list = this.grid.get(key);
        if (!list) continue;
        const i = list.indexOf(b);
        if (i >= 0) list.splice(i, 1);
        if (!list.length) this.grid.delete(key);
      }
      b._keys.length = 0;
    }
    // Dynamic AABBs (settled/falling rubble) move every simulation frame.
    // Only re-index when their 12 m cell range changes.
    resize(b, left, right, back, front, bottom, top, enabled = true) {
      if (!b || b._removed) return false;
      if (right < left) { const t = left; left = right; right = t; }
      if (front < back) { const t = back; back = front; front = t; }
      if (top < bottom) { const t = bottom; bottom = top; top = t; }
      const changed = b.left !== left || b.right !== right || b.back !== back || b.front !== front ||
        b.bottom !== bottom || b.top !== top || b.enabled !== enabled;
      if (!changed) return false;
      b.left = left; b.right = right; b.back = back; b.front = front;
      b.bottom = bottom; b.top = top; b.enabled = enabled;
      b.x = (left + right) * .5; b.z = (back + front) * .5;
      b.width = right - left; b.depth = front - back;
      const gx0 = Math.floor((left - 2) / 12), gx1 = Math.floor((right + 2) / 12);
      const gz0 = Math.floor((back - 2) / 12), gz1 = Math.floor((front + 2) / 12);
      if (gx0 !== b._gx0 || gx1 !== b._gx1 || gz0 !== b._gz0 || gz1 !== b._gz1) {
        this._unindex(b);
        this._index(b);
      }
      this.revision++;
      return true;
    }
    remove(b) {
      if (!b || b._removed) return;
      b._removed = true; b.enabled = false;
      this._unindex(b);
      const i = this.boxes.indexOf(b);
      if (i >= 0) this.boxes.splice(i, 1);
      this.revision++;
    }
    set(b, enabled) {
      if (b.enabled === enabled) return;
      b.enabled = enabled;
      this.revision++;
    }
    // All temporary scenery and settled rubble are appended after loading.
    trim(count) {
      const removed = this.boxes.splice(count);
      if (!removed.length) return;
      for (const b of removed) { b._removed = true; b.enabled = false; this._unindex(b); }
      this.revision++;
    }
    near(x,z) {
      return this.grid.get(Math.floor(x/12)*1024+Math.floor(z/12)) || [];
    }
    // Candidate boxes along an XZ segment via the 12 m grid instead of all boxes.
    collect(x0,z0,x1,z1) {
      const out=[], stamp=++this._stamp;
      const dx=x1-x0, dz=z1-z0;
      let cx=Math.floor(x0/12), cz=Math.floor(z0/12);
      const ex=Math.floor(x1/12), ez=Math.floor(z1/12);
      if (Math.abs(ex-cx)+Math.abs(ez-cz)>512) return this.boxes;
      const visit=(i,j)=>{
        const list=this.grid.get(i*1024+j); if(!list)return;
        for(const b of list) if(b._q!==stamp){ b._q=stamp; out.push(b); }
      };
      const sx=dx>0?1:dx<0?-1:0, sz=dz>0?1:dz<0?-1:0;
      let tMaxX=Infinity,tMaxZ=Infinity,tDeltaX=Infinity,tDeltaZ=Infinity;
      if(sx){ tMaxX=((cx+(sx>0?1:0))*12-x0)/dx; tDeltaX=Math.abs(12/dx); }
      if(sz){ tMaxZ=((cz+(sz>0?1:0))*12-z0)/dz; tDeltaZ=Math.abs(12/dz); }
      for(let guard=0;guard<520;guard++){
        visit(cx,cz);
        if(cx===ex && cz===ez) return out;
        if(tMaxX<tMaxZ-1e-12){ cx+=sx; tMaxX+=tDeltaX; }
        else if(tMaxZ<tMaxX-1e-12){ cz+=sz; tMaxZ+=tDeltaZ; }
        else { cx+=sx; cz+=sz; tMaxX+=tDeltaX; tMaxZ+=tDeltaZ; }
      }
      return this.boxes;
    }
    overlaps(b, x, z, r) {
      const dx = Math.max(b.left - x, x - b.right, 0);
      const dz = Math.max(b.back - z, z - b.front, 0);
      return dx * dx + dz * dz < r * r - 1e-8;
    }
    // Body occupies [foot, height]; boxes are skipped only when the body clears
    // their top (walking/jumping above) or stays below their underside.
    clear(x, z, radius, height, foot = 0) {
      for (const b of this.near(x,z)) {
        if (b.enabled && height > b.bottom + 1e-9 && foot < b.top - 1e-9 &&
            this.overlaps(b, x, z, radius)) return false;
      }
      return true;
    }
    ceiling(x, z, radius, foot = 0) {
      let h = Infinity;
      for (const b of this.near(x,z)) {
        if (b.enabled && b.bottom > foot + 1e-9 && b.bottom < h && this.overlaps(b, x, z, radius)) h = b.bottom;
      }
      return h;
    }
    // Highest enabled box top under the disc that is at or below the feet.
    support(x, z, radius, feet = 0, step = 0) {
      let top = -Infinity;
      const limit = feet + step + 1e-6;
      for (const b of this.near(x,z)) {
        if (!b.enabled || b.top > limit || b.top <= top) continue;
        if (this.overlaps(b, x, z, radius)) top = b.top;
      }
      return top;
    }
    move(p, dx, dz, r, h) {
      const dist = Math.hypot(dx, dz);
      if (!(dist > 0)) return;
      // Cap the step length so a high-speed frame cannot skip a thin wall.
      const steps = Math.min(4096, Math.max(1, Math.ceil(dist / .45)));
      const sx = dx / steps, sz = dz / steps;
      for (let i = 0; i < steps; i++) this.stepMove(p, sx, sz, r, h);
    }
    stepMove(p, dx, dz, r, h) {
      const base = this.floor ? this.floor(p.x, p.z) : 0;
      const feet = base + (p.y || 0);
      const ox = p.x, oz = p.z;
      let x = ox + dx, z = oz + dz;
      const local = Math.max(Math.abs(dx), Math.abs(dz)) + r < 2 ? this.near(ox, oz) : this.collect(ox, oz, x, z);
      const blocks = b => b.enabled && h > b.bottom + 1e-9 && feet < b.top - 1e-9;
      if (dx) for (const b of local) {
        if (!blocks(b) || oz <= b.back - r || oz >= b.front + r ||
            Math.max(x, ox) < b.left - r || Math.min(x, ox) > b.right + r) continue;
        const d = Math.max(0, b.back - oz, oz - b.front);
        const edge = Math.sqrt(Math.max(0, r*r - d*d));
        if (dx > 0) {
          const lim = b.left - edge;
          if (ox <= lim + 1e-6 || (ox < (b.left + b.right) / 2 && x > lim)) x = Math.min(x, lim);
        } else {
          const lim = b.right + edge;
          if (ox >= lim - 1e-6 || (ox > (b.left + b.right) / 2 && x < lim)) x = Math.max(x, lim);
        }
      }
      if (dz) for (const b of local) {
        if (!blocks(b) || x <= b.left - r || x >= b.right + r ||
            Math.max(z, oz) < b.back - r || Math.min(z, oz) > b.front + r) continue;
        const d = Math.max(0, b.left - x, x - b.right);
        const edge = Math.sqrt(Math.max(0, r*r - d*d));
        if (dz > 0) {
          const lim = b.back - edge;
          if (oz <= lim + 1e-6 || (oz < (b.back + b.front) / 2 && z > lim)) z = Math.min(z, lim);
        } else {
          const lim = b.front + edge;
          if (oz >= lim - 1e-6 || (oz > (b.back + b.front) / 2 && z < lim)) z = Math.max(z, lim);
        }
      }
      p.x = x;
      p.z = z;
    }
    // A navigation sweep covers the whole standing body. A ray at eye
    // height alone misses short stacks and leaves pursuers walking into them.
    blocked(a,b) {
      return this.trace(a.x,1.78,a.z,b.x-a.x,0,b.z-a.z,1,.319,true);
    }
    // Slab test for visibility, aim and enemy navigation. Direction need not be
    // normalized. Use [0,1] to test a segment, metres for a unit direction.
    trace(x, y, z, dx, dy, dz, limit = 1, pad = 0, standing = false, skipScenery = false) {
      let hit = null;
      const local=Math.abs(dx)*limit+Math.abs(dz)*limit+pad<2?this.near(x,z):this.collect(x,z,x+dx*limit,z+dz*limit);
      for (const b of local) {
        if (!b.enabled || (skipScenery&&b.stage)) continue;
        const ax = b.left-pad-x, bx = b.right+pad-x;
        const ay = b.bottom-y, by = standing ? 0 : b.top-y;
        const az = b.back-pad-z, bz = b.front+pad-z;
        if ((!dx && (ax > 0 || bx < 0)) || (!dy && (ay > 0 || by < 0)) ||
            (!dz && (az > 0 || bz < 0))) continue;
        const t = Math.max(0, dx ? (dx > 0 ? ax : bx)/dx : 0,
          dy ? (dy > 0 ? ay : by)/dy : 0, dz ? (dz > 0 ? az : bz)/dz : 0);
        // A disc on a rounded corner may start just inside the box's
        // padded square. Let it steer out along either outward normal.
        if (standing && t===0 && ((x<b.left && dx<0)||(x>b.right && dx>0)||
            (z<b.back && dz<0)||(z>b.front && dz>0))) continue;
        if (t >= limit || (dx && (dx > 0 ? bx : ax)/dx < t) ||
            (dy && (dy > 0 ? by : ay)/dy < t) || (dz && (dz > 0 ? bz : az)/dz < t)) continue;
        limit = t;
        hit = b;
      }
      return hit ? { box: hit, distance: limit } : null;
    }
  }

  const tuning = Object.freeze({
    radius: .33, eye: 1.65, lowEye: .82, crown: .18, walk: 4.25, sprint: 7.75, crouch: 2.28,
    jump: 7.3, gravity: 17.5, jumpBuffer: .13, jumpClearance: .025, airAccel: 14, airDrag: 2.4,
    slideMin: 4.95, slideMax: 9.45, slideTime: .88, slideDrag: 7.5, slideRecovery: .26,
    fov: 68, pitchLimit: 1.46, sensitivity: .00215
  });

  class Player {
    constructor(space, audio) {
      this.space = space;
      this.audio = audio;
      this.keys = new Set();
      this.reset();
    }
    reset() {
      this.x = 0;
      this.z = -77;
      this.yaw = this.pitch = 0;
      this.eye = this.stance = tuning.eye;
      this.y = this.vy = 0;
      this.grounded = true;
      this.gait = this.stepDist = this.bob = this.run = this.lean = this.cool = this.dip = 0;
      this.low = false;
      this.release();
    }
    release() {
      this.keys.clear();
      this.vx = this.vz = this.speed = this.slide = this.queue = this.lookX = this.lookY = 0;
      this.jumpBuffer = 0;
      this.sprinting = false;
      this.lastLookAt = 0;
    }
    look(dx, dy, sensitivity) {
      const k = tuning.sensitivity * sensitivity;
      this.yaw -= dx * k;
      this.pitch = clamp(this.pitch - dy * k, -tuning.pitchLimit, tuning.pitchLimit);
      // Only equipment lags behind the mouse. Aim updates on the input event.
      this.lookX = clamp(this.lookX + dx * k, -.22, .22);
      this.lookY = clamp(this.lookY + dy * k, -.18, .18);
    }
    // Mouse-look from a real pointer-lock event. Chrome on Windows can emit
    // occasional teleport-sized movementX/Y spikes (especially around lock
    // changes and fast sprint turns); drop impossible outliers and cap only
    // physically impossible per-event jumps. Ordinary flicks are untouched.
    lookEvent(dx, dy, sensitivity, now = 0) {
      let x = Number.isFinite(dx) ? dx : 0, y = Number.isFinite(dy) ? dy : 0;
      if (!x && !y) return;
      if (now > 0) {
        const dt = this.lastLookAt ? Math.max(0, now - this.lastLookAt) : 200;
        this.lastLookAt = now;
        const cap = Math.max(48, Math.min(460, dt * 18));
        const mag = Math.hypot(x, y);
        if (mag > cap * 3) return;
        if (mag > cap) { const k = cap / mag; x *= k; y *= k; }
      }
      this.look(x, y, sensitivity);
    }
    down(code) {
      this.keys.add(code);
      if (code === 'KeyC') this.queue = .19;
      if (code === 'Space') this.jumpBuffer = tuning.jumpBuffer;
    }
    update(dt, mobility = 1) {
      if (dt <= 0) return;
      // Integrate the full render delta, including its fractional last step.
      // That avoids fixed-step jitter on high refresh displays.
      const n = Math.max(1, Math.ceil(dt * 120));
      for (let i = 0; i < n; i++) this.step(dt / n, mobility);
    }
    step(dt, mobility) {
      const t = tuning, k = this.keys;
      const f = k.has('KeyW') - k.has('KeyS'), l = k.has('KeyD') - k.has('KeyA');
      const size = Math.max(1, Math.hypot(l, f)), c = Math.cos(this.yaw), s = Math.sin(this.yaw);
      const x = (c*l - s*f) / size, z = (-s*l - c*f) / size;
      const wantsRun = f > 0 && (k.has('ShiftLeft') || k.has('ShiftRight')) && mobility >= 1;
      this.cool = Math.max(0, this.cool - dt);
      if (this.queue > 0 && this.grounded && !this.slide && !this.cool && this.speed >= t.slideMin &&
          (this.sprinting || wantsRun)) {
        const boost = Math.min(t.slideMax, this.speed + 1.8) / this.speed;
        this.vx *= boost;
        this.vz *= boost;
        this.slide = t.slideTime;
        this.queue = 0;
        this.audio.slide();
      }
      this.queue = Math.max(0, this.queue - dt);
      const terrain = this.space.floor ? this.space.floor(this.x, this.z) : 0;
      let ground = terrain;
      const supNow = this.space.support ? this.space.support(this.x, this.z, t.radius, terrain + this.y + .02) : -Infinity;
      if (supNow > ground) ground = supNow;
      if (this.grounded) {
        if (ground < terrain + this.y - 1e-3) { this.grounded = false; this.vy = 0; }
        else if (ground > terrain + this.y) this.y = ground - terrain;
      }
      const feet = terrain + this.y;
      const ceiling = this.space.ceiling(this.x, this.z, t.radius, feet);
      const waitForRun = this.queue > 0 && wantsRun;
      this.low = this.slide > 0 || (k.has('KeyC') && !waitForRun) || ceiling < feet + t.eye + t.crown;
      this.stance = damp(this.stance, this.low ? t.lowEye : t.eye, this.low ? 17 : 10.8, dt);
      if (ceiling < Infinity) this.stance = Math.min(this.stance, Math.max(0, ceiling - feet - t.crown));
      const headroom = ceiling - feet - this.stance - t.crown;
      if (this.grounded && this.jumpBuffer > 0) {
        if (headroom > t.jumpClearance && mobility > 0) {
          if (this.slide > 0) {
            // Slide-jump cancels the slide, keeps its momentum, and pays the normal cooldown.
            this.slide = 0;
            this.cool = t.slideRecovery;
            this.audio.stopSlide();
          }
          this.vy = t.jump;
          this.grounded = false;
          this.jumpBuffer = 0;
        } else this.jumpBuffer = 0;
      }
      this.sprinting = wantsRun && !this.low && this.grounded;
      if (!this.grounded) {
        this.vy -= t.gravity * dt;
        let next = this.y + this.vy * dt;
        const land = Math.max(0, ground - terrain);
        const cap = ceiling < Infinity ? Math.max(0, ceiling - terrain - this.stance - t.crown) : Infinity;
        if (this.vy > 0 && next > cap) { next = cap; this.vy = 0; }
        if (this.vy <= 0 && next <= land) {
          const impact = Math.max(0, -this.vy);
          this.y = land;
          this.vy = 0;
          this.grounded = true;
          if (impact > 2.2) this.audio.land?.(1, Math.min(1.7, impact * .26));
        } else {
          this.y = Math.max(0, next);
          if (this.y <= 1e-9 && this.vy <= 0) {
            this.y = this.vy = 0;
            this.grounded = true;
          }
        }
      }
      // Eye height is the single camera/aim height: stance height + jump offset.
      this.eye = this.stance + this.y;
      if (this.slide > 0) {
        // Momentum stays in world space while the player looks around.
        const speed = Math.max(.01, Math.hypot(this.vx, this.vz) - t.slideDrag*dt);
        let a = this.vx + x*dt*3.2, b = this.vz + z*dt*3.2;
        const scale = speed / Math.max(.01, Math.hypot(a,b));
        this.vx = a * scale;
        this.vz = b * scale;
        this.slide = Math.max(0, this.slide - dt);
        if (!this.slide) this.cool = t.slideRecovery;
      } else if (!this.grounded) {
        // Carry slide/sprint momentum through the arc; air input only steers gently.
        const wish = (f || l) ? (this.low ? t.crouch : wantsRun ? t.sprint : t.walk) * mobility : 0;
        const current = Math.hypot(this.vx, this.vz);
        if (current > wish + .01) {
          const speed = Math.max(wish, current - t.airDrag*dt);
          const a = this.vx + x*dt*1.8, b = this.vz + z*dt*1.8;
          const scale = speed / Math.max(.01, Math.hypot(a,b));
          this.vx = a * scale;
          this.vz = b * scale;
        } else {
          const dx = x*wish - this.vx, dz = z*wish - this.vz;
          const scale = Math.min(1, t.airAccel*dt / (Math.hypot(dx, dz) || 1));
          this.vx += dx*scale;
          this.vz += dz*scale;
        }
      } else {
        const speed = (this.low ? t.crouch : this.sprinting ? t.sprint : t.walk) * mobility;
        const dx = x*speed - this.vx, dz = z*speed - this.vz;
        const accel = !f && !l ? 44 : this.sprinting ? 32 : 39;
        const scale = Math.min(1, accel*dt / (Math.hypot(dx, dz) || 1));
        this.vx += dx*scale;
        this.vz += dz*scale;
      }
      const ox = this.x, oz = this.z;
      const top = Math.min(ceiling, terrain + this.eye + t.crown);
      this.space.move(this, this.vx*dt, this.vz*dt, t.radius, top);
      const dx = this.x-ox, dz = this.z-oz;
      // Landing on or stepping off a low obstacle top is resolved after the
      // horizontal sweep so the body can never remain inside the box.
      if (this.grounded) {
        const terrain2 = this.space.floor ? this.space.floor(this.x, this.z) : 0;
        const sup2 = this.space.support ? this.space.support(this.x, this.z, t.radius, terrain2 + this.y + .02) : -Infinity;
        const ground2 = Math.max(terrain2, sup2), feet2 = terrain2 + this.y;
        if (ground2 < feet2 - 1e-3) { this.grounded = false; this.vy = 0; }
        else if (ground2 > feet2) this.y = ground2 - terrain2;
      }
      if (Math.abs(dx - this.vx*dt) > 1e-6) this.vx = 0;
      if (Math.abs(dz - this.vz*dt) > 1e-6) this.vz = 0;
      const ds = Math.hypot(dx, dz);
      this.speed = ds / dt;
      if (this.slide && this.speed < 1.4) {
        this.slide = 0;
        this.cool = t.slideRecovery;
        this.audio.stopSlide();
      }
      if (!this.slide && this.grounded) {
        const stride = this.low ? 1.28 : this.sprinting ? 2.13 : 1.76;
        this.gait += ds / stride * Math.PI;
        this.stepDist -= ds;
        if (ds > .00001 && this.stepDist <= 0) {
          this.audio.step(this.x, this.z, this.sprinting, this.low);
          this.stepDist = stride;
        }
      }
      this.run = damp(this.run, this.sprinting ? clamp(this.speed/t.sprint) : 0, 10, dt);
      this.bob = damp(this.bob, this.slide || !this.grounded ? 0 : clamp(this.speed/t.walk), 14, dt);
      this.lean = damp(this.lean, (c*this.vx-s*this.vz)/t.sprint, 12, dt);
      this.dip = damp(this.dip, this.slide ? 1 : 0, this.slide ? 15 : 8, dt);
      this.lookX *= Math.exp(-12*dt);
      this.lookY *= Math.exp(-12*dt);
      this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    }
    camera(cam, amount, kick = 0, aim = 0) {
      const a = this.gait, sway = this.bob * amount * (1 + .42*this.run);
      const y = this.eye - Math.cos(2*a)*.021*sway;
      cam.position.set(this.x, y, this.z);
      cam.rotation.set(this.pitch + kick*amount + Math.sin(2*a)*.002*sway, this.yaw,
        (-.034*this.lean + .046*this.dip)*amount + Math.sin(a)*.006*sway, 'YXZ');
      const fov = tuning.fov - 23*aim + amount*(5.2*this.run + 6.3*this.dip);
      if (Math.abs(fov-cam.fov) > .004) {
        cam.fov = fov;
        cam.updateProjectionMatrix();
      }
    }
  }
  Object.assign(R, { clamp, damp, smooth, random, Space, Player, tuning });
})(window.Rime);
