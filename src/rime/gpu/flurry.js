// CPU-driven snowfall: the same deterministic particle paths as the original
// GLSL points shader, wrapped around the camera. WebGPU only draws 1-pixel
// point primitives, so each flake is an instanced camera-facing quad whose
// matrix is written on the CPU (positions + billboard rotation + pixel size).
import * as THREE from 'three/webgpu';

export function createFlurry(geometry, count) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 31);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(.55, 'rgba(255,255,255,.85)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  const quad = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: false
  });
  const mesh = new THREE.InstancedMesh(quad, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  const base = geometry.attributes.position.array.slice();
  const mats = mesh.instanceMatrix.array;
  const smoothstep = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  mesh.userData.tick = (t, cam, quat, heightPx) => {
    const cx = cam.x, cy = cam.y, cz = cam.z;
    const qx = quat.x, qy = quat.y, qz = quat.z, qw = quat.w;
    const xx = qx * qx, yy = qy * qy, zz = qz * qz;
    const xy = qx * qy, xz = qx * qz, yz = qy * qz, wx = qw * qx, wy = qw * qy, wz = qw * qz;
    // camera-right / up basis (world space)
    const r00 = 1 - 2 * (yy + zz), r01 = 2 * (xy - wz), r02 = 2 * (xz + wy);
    const r10 = 2 * (xy + wz), r11 = 1 - 2 * (xx + zz), r12 = 2 * (yz - wx);
    const r20 = 2 * (xz - wy), r21 = 2 * (yz + wx), r22 = 1 - 2 * (xx + yy);
    const H = Math.max(320, heightPx || 900);
    for (let j = 0; j < count; j++) {
      const j3 = j * 3, o = j * 16;
      const bx = base[j3], by = base[j3 + 1], bz = base[j3 + 2];
      const r = (bz * 10.75) % 1;
      const py = by - t * (1.24 + r * .89);
      const px = bx + .49 * Math.sin(t * 1.01 + py * .73) + t * .38;
      const pz = bz + .37 * Math.cos(t * .95 + py * .89) - t * .399;
      let ox = px - cx + 20; ox -= Math.floor(ox / 40) * 40; ox -= 20;
      let oy = py - cy + 10.5; oy -= Math.floor(oy / 21) * 21; oy -= 10.5;
      let oz = pz - cz + 20; oz -= Math.floor(oz / 40) * 40; oz -= 20;
      const wpx = cx + ox, wpy = cy + oy, wpz = cz + oz;
      const inside = wpx >= 110.2 && wpx <= 125 && wpz >= 4 && wpz <= 42 && wpy <= 4.25;
      let alpha = 0;
      const d = Math.sqrt(ox * ox + oy * oy + oz * oz);
      if (!inside && wpy > .08) {
        alpha = smoothstep(.35, 1.9, d) * (1 - smoothstep(13, 20, d)) * (.46 + .54 * r);
      }
      if (alpha < .03) {
        mats[o] = mats[o + 1] = mats[o + 2] = 0;
        mats[o + 4] = mats[o + 5] = mats[o + 6] = 0;
        mats[o + 8] = mats[o + 9] = mats[o + 10] = 0;
        mats[o + 12] = cx; mats[o + 13] = -999; mats[o + 14] = cz;
      } else {
        const px2 = Math.min(16, Math.max(1.44, (22 + r * 21) / Math.max(.3, d)));
        const s = px2 * 2 * Math.max(.3, d) / H * (0.45 + 0.55 * alpha);
        mats[o] = r00 * s; mats[o + 1] = r10 * s; mats[o + 2] = r20 * s;
        mats[o + 4] = r01 * s; mats[o + 5] = r11 * s; mats[o + 6] = r21 * s;
        mats[o + 8] = r02 * s; mats[o + 9] = r12 * s; mats[o + 10] = r22 * s;
        mats[o + 12] = wpx; mats[o + 13] = wpy; mats[o + 14] = wpz;
      }
      mats[o + 3] = mats[o + 7] = mats[o + 11] = 0;
      mats[o + 15] = 1;
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  return mesh;
}