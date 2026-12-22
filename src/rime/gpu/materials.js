// WebGPU materials for the survival campus (three r186 TSL).
// Every material here replaces one of the GLSL ShaderMaterial / onBeforeCompile
// patches that the tour uses. Survival is always a snowy night, so the night
// and snow branches are baked instead of branching on the weather uniforms.
import * as THREE from 'three/webgpu';
import {
  texture, uv, positionWorld, normalWorld, cameraPosition, vec2, vec3, float, mix, smoothstep, clamp,
  fract, floor, abs, pow, sin, cos, exp, max, min, length, normalize, dot, fwidth, uniform, instanceColor,
  faceDirection
} from 'three/tsl';

const V2 = (x, y) => vec2(x, y);
const V3 = (x, y, z) => vec3(x, y, z);
const F = x => float(x);
// Hard masks written with smoothstep so argument order never depends on step().
const geM = (x, e) => smoothstep(e - 1e-4, e + 1e-4, x);
const leM = (x, e) => F(1).sub(smoothstep(e - 1e-4, e + 1e-4, x));

function paintNightSkyCanvas(canvas, skyImage) {
  const W = canvas.width, H = canvas.height;
  const ctx = canvas.getContext('2d');
  const out = ctx.createImageData(W, H);
  const data = out.data;
  // Sample the painted cloud texture at a modest size; clouds are low frequency.
  const sw = 512, sh = 256, sc = document.createElement('canvas');
  sc.width = sw; sc.height = sh;
  const sg = sc.getContext('2d');
  sg.drawImage(skyImage, 0, 0, sw, sh);
  const sp = sg.getImageData(0, 0, sw, sh).data;
  const sampleSky = (u, v) => {
    let ix = Math.floor(u * sw) % sw; if (ix < 0) ix += sw;
    let iy = Math.floor((1 - v) * sh); if (iy < 0) iy = 0; else if (iy >= sh) iy = sh - 1;
    const k = (iy * sw + ix) * 4;
    return [sp[k] / 255, sp[k + 1] / 255, sp[k + 2] / 255];
  };
  const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
  const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const mixv = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const hash = (x, y) => {
    const hx = x * 0.1031 - Math.floor(x * 0.1031), hy = y * 0.1031 - Math.floor(y * 0.1031);
    const dd = hx * (hy + 33.33) + hy * (hx + 33.33) + hx * (hx + 33.33);
    const vx = hx + dd, vy = hy + dd, vz = hx + dd;
    const fx = (vx + vy) * vz;
    return fx - Math.floor(fx);
  };
  const stars = (sx, sy) => {
    const fx = sx - Math.floor(sx), fy = sy - Math.floor(sy);
    const nx = sx - fx - 0.5, ny = sy - fy - 0.5;
    const n = hash(sx - fx, sy - fy);
    return sstep(0.924, 1, n) * Math.exp(-117 * (nx * nx + ny * ny));
  };
  // Equirect pixel -> sphere direction. SphereGeometry maps u = .25 - azimuth.
  const moon = [-0.362, 0.48, -1];
  const ml = Math.hypot(moon[0], moon[1], moon[2]);
  const moonN = [moon[0] / ml, moon[1] / ml, moon[2] / ml];
  const milky = [0.35, -0.48, 0.87];
  const milkyL = Math.hypot(milky[0], milky[1], milky[2]);
  const milkyN = [milky[0] / milkyL, milky[1] / milkyL, milky[2] / milkyL];
  let o = 0;
  for (let py = 0; py < H; py++) {
    const v = 1 - (py + 0.5) / H;
    const y = (v - 0.5) * Math.PI;
    const cy = Math.cos(y), sy2 = Math.sin(y);
    for (let px = 0; px < W; px++) {
      const u = (px + 0.5) / W;
      let a = 0.25 - u; a -= Math.floor(a);
      const ang = (a - 0.5) * Math.PI * 2;
      const rx = cy * Math.sin(ang), ry = sy2, rz = -cy * Math.cos(ang);
      let skx = 1 - Math.abs(1 - ((4 * a + 0.201) % 2));
      const c = sampleSky(0.048 + 0.9 * skx, clamp01(0.042 + y * 0.976) * 0.976 + 0.012);
      const cloud = sstep(0.02, 0.76, c[0] - 0.26 * c[2]);
      let col = [0.966, 0.608, 0.641];
      col = mixv(col, [0.157, 0.217, 0.439], sstep(-0.04, 0.709, y));
      col = mixv(col, [0.031, 0.055, 0.157], sstep(0.56, 1.47, y));
      col = mixv(col, mixv([1.0, 0.647, 0.57], [0.52, 0.27, 0.49], sstep(0.02, 0.69, y)),
        cloud * (1 - sstep(0.59, 0.901, y)) * 0.82);
      const ck = 0.381 * (1 - sstep(0.64, 0.91, y));
      col[0] += ck * (c[0] - 0.61); col[1] += ck * (c[1] - 0.455); col[2] += ck * (c[2] - 0.63);
      col = [col[0] * 0.875, col[1] * 0.852, col[2] * 0.919];
      col = mixv(col, [0.158, 0.137, 0.304], 0.27 * sstep(0.11, 0.61, y));
      const md = rx * milkyN[0] + ry * milkyN[1] + rz * milkyN[2];
      const mw = Math.exp(-9 * Math.abs(md));
      const denom = 1 + Math.max(0, ry);
      const sxx = (rx / denom) * 217, syy = (rz / denom) * 217;
      const dots = stars(sxx, syy) + 0.677 * stars(sxx * 1.70968, syy * 1.70968) + 0.283 * stars(sxx * 3.53917, syy * 3.53917);
      const starK = sstep(0.14, 0.635, y) * (0.53 + 0.65 * mw);
      col[0] += starK * (0.159 * mw + 0.89 * dots);
      col[1] += starK * (0.122 * mw + 0.912 * dots);
      col[2] += starK * (0.223 * mw + 1.0 * dots);
      const dx = rx - moonN[0], dy = ry - moonN[1], dz = rz - moonN[2];
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const m1 = Math.exp(-dist * 10) * 0.31, m1g = Math.exp(-dist * 10) * 0.23, m1b = Math.exp(-dist * 10) * 0.119;
      const m2 = Math.exp(-dist * 36) * 0.46, m2g = Math.exp(-dist * 36) * 0.35, m2b = Math.exp(-dist * 36) * 0.21;
      col[0] += m1 + m2; col[1] += m1g + m2g; col[2] += m1b + m2b;
      const disk = 1 - sstep(0.0281, 0.0301, dist);
      col = mixv(col, [1.21, 1.10, 0.91], disk);
      col = mixv([0.876, 0.579, 0.604], col, sstep(-0.07, 0.135, y));
      data[o++] = Math.round(clamp01(col[0]) * 255);
      data[o++] = Math.round(clamp01(col[1]) * 255);
      data[o++] = Math.round(clamp01(col[2]) * 255);
      data[o++] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
}

export function makeSky() {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 1024;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1050, 48, 28), mat);
  mesh.renderOrder = -9;
  mesh.frustumCulled = false;
  mesh.userData.paint = image => {
    paintNightSkyCanvas(c, image);
    tex.needsUpdate = true;
  };
  return mesh;
}

export function makeGround({ pools, groundTex, rnd, tread }) {
  const time = uniform(0);
  const p = positionWorld.xz;
  const x = p.x, z = p.y;
  const toCam = positionWorld.sub(cameraPosition);
  const dst = length(toCam);
  const fres = pow(F(1).sub(abs(normalize(toCam).y)), 3);
  const n = q => texture(rnd, q.mul(1 / 512)).rgb;
  const f = q => n(q).r.mul(.54).add(n(q.mul(2.01)).r.mul(.26)).add(n(q.mul(4.04)).r.mul(.14)).add(n(q.mul(8.21)).r.mul(.06));
  const uvG = V2(F(.5).add(x.mul(1 / 800)), F(.5).sub(z.mul(1 / 800)));
  const pix = n(p.mul(105)).sub(.5);
  let col = texture(groundTex, uvG).rgb;
  const lp = texture(pools, uvG);
  col = col.add(lp.rgb.mul(lp.a));
  const bank = z.add(max(x.negate().sub(70), 0).mul(-.216)).add(max(x.sub(75), 0).mul(.133));
  const inRiver = geM(bank, -307).mul(leM(bank, -267));

  // --- river band -----------------------------------------------------------
  const stretch = V2(x.mul(1.63), z.mul(13.21));
  const da = f(stretch.add(V2(time.mul(.36), time.mul(.93))));
  const db = f(stretch.mul(2.2).sub(time.mul(.401)));
  const rip = da.sub(.5).add(db.sub(.5).mul(.83));
  const skyRefN = mix(V3(.17, .24, .47), V3(.52, .40, .58), smoothstep(F(8), F(170), dst));
  let river = mix(V3(.084, .134, .25), skyRefN, F(.57).add(fres.mul(.34))).add(rip.mul(.064));
  const camXZ = cameraPosition.xz;
  const shaftDir = normalize(V2(1, -.47));
  const shaft = abs(dot(normalize(p.sub(camXZ)), shaftDir));
  river = river.add(V3(1, .796, .648).mul(exp(shaft.mul(-17))).mul(F(.169).add(smoothstep(F(.19), F(.48), rip).mul(1.53))));

  // --- dry stone and snow ---------------------------------------------------
  const gridY = z.mul(2.72);
  const grid = V2(x.mul(1.36).add(floor(gridY).sub(floor(gridY.div(2)).mul(2)).mul(.5)), gridY);
  const st = abs(fract(grid.add(.5)).sub(.5));
  const aa = clamp(fwidth(grid), V2(.001, .001), V2(.5, .5));
  const grout = F(1).sub(smoothstep(F(.002), F(.013).add(max(aa.x, aa.y).mul(.59)), min(st.x, st.y)));
  const moss = smoothstep(F(.028), F(.107), col.g.sub(col.r));
  const tileNoise = n(floor(grid).mul(2.72)).g.sub(.5);
  const pavement = F(1).sub(moss).mul(smoothstep(F(.204), F(.303), col.b));
  const rough = f(p.mul(1.7));
  const slick = smoothstep(F(.408), F(.666), f(p.mul(.347)).add(rough.sub(.5).mul(.097)));
  const detail = F(1).add(pix.g.mul(.118)).add(rough.sub(.5).mul(.122)).add(f(p.mul(11)).sub(.5).mul(.055))
    .add(pavement.mul(tileNoise.mul(.069).sub(grout.mul(.201))).mul(F(1).sub(smoothstep(F(5), F(33), dst))));
  col = col.mul(detail);
  const inField = leM(abs(x), 400).mul(leM(abs(z), 400));
  const landRef = mix(V3(.24, .27, .50), V3(.44, .40, .62), smoothstep(F(4), F(120), dst));
  const k = F(1).sub(moss).mul(F(.036).add(slick.mul(.147)).add(slick.mul(fres).mul(.187)));
  const fieldCol = mix(col, landRef, k).add(landRef.sub(.63).max(0).mul(slick).mul(.23));
  const outerCol = V3(.152, .186, .206).mul(F(.851).add(rough.mul(.36)));
  col = mix(outerCol, fieldCol, inField);

  // snow cover (frost = 1)
  const loc = p.sub(V2(64, -36)).div(V2(48, 96));
  const mask = smoothstep(F(0), F(.054), loc.x).mul(smoothstep(F(0), F(.072), loc.y))
    .mul(F(1).sub(smoothstep(F(.86), F(1), loc.y))).mul(F(1).sub(smoothstep(F(.956), F(1), loc.x)));
  const foot = texture(tread, V2(loc.x, F(1).sub(loc.y))).r.sub(.4745);
  const cover = f(p.mul(.63)).sub(.5).mul(.055).add(f(p.mul(6.5)).sub(.5).mul(.044)).add(pix.r.mul(.037));
  const d1 = abs(p.sub(V2(100.68, -3.76))).sub(V2(2.326, 4.49));
  const d2 = abs(p.sub(V2(101.12, 15.11))).sub(V2(2.124, 6.57));
  const d3 = abs(p.sub(V2(101.13, 44.24))).sub(V2(1.919, 3.96));
  const ao = min(length(max(d1, 0)), min(length(max(d2, 0)), length(max(d3, 0))));
  const snowBase = V3(.851, .878, .934).add(cover).add(mask.mul(foot).mul(.469));
  const snowCol = snowBase.add(lp.rgb.mul(.074)).sub(exp(ao.mul(-2.2)).mul(.245)).sub(exp(ao.mul(-.68)).mul(.089));
  const playfield = F(1).sub(smoothstep(F(0), F(5), x.add(23)));
  const pc = mix(F(.082), F(.549), playfield.mul(geM(z, -49)));
  const snowy = mix(snowCol, snowCol.mul(col.mul(.704).add(.59)), pc);
  const snowLand = snowy.mul(V3(.857, .781, .812));
  col = mix(snowLand, river, inRiver);

  // fog baked in paint space, then linearised for the node material output
  const fogK = exp(dst.mul(dst).mul(-.00000925));
  col = mix(col.mul(V3(.79, .782, .854)), V3(.585, .509, .616), F(1).sub(fogK));
  const material = new THREE.MeshBasicNodeMaterial({ fog: false });
  material.colorNode = pow(max(col, V3(0, 0, 0)), V3(2.2, 2.2, 2.2));
  material.userData.time = time;
  return new THREE.Mesh(new THREE.PlaneGeometry(1750, 1750), material);
}

export function makeStone(rnd) {
  const m = new THREE.MeshLambertNodeMaterial();
  const ws = positionWorld;
  const upFace = normalWorld.y;
  const grit = texture(rnd, ws.xz.add(ws.y.mul(V2(.321, .962))).mul(.136)).rgb;
  let base = instanceColor.mul(grit.x.mul(.058).add(.971));
  const indoor1 = geM(ws.x, 110.1).mul(leM(ws.x, 125.1)).mul(geM(ws.z, 4)).mul(leM(ws.z, 42)).mul(leM(ws.y, 4.1));
  const indoor2 = geM(ws.x, 17.2).mul(leM(ws.x, 45.2)).mul(geM(ws.z, -161)).mul(leM(ws.z, -148.7)).mul(leM(ws.y, 3.9));
  const indoor = clamp(indoor1.add(indoor2), 0, 1);
  const coat = F(1).sub(indoor).mul(smoothstep(F(.69), F(.985), upFace));
  base = mix(base, V3(.735, .777, .887).mul(grit.g.mul(.08).add(.94)), coat.mul(.913));
  m.colorNode = base;
  return m;
}

export function makeLeaf(leafTex) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: false });
  const texel = texture(leafTex, uv());
  const dc = texel.rgb.mul(instanceColor).mul(.73);
  const p = dot(dc, V3(.28, .54, .18));
  m.colorNode = V3(.028, .035, .041).add(V3(.683, .711, .766).mul(smoothstep(F(.021), F(.18), p)));
  m.opacityNode = texel.a;
  m.alphaTest = .657;
  return m;
}

// A small painted reflection of the forecourt for the curtain wall glass.
function reflectionCanvas() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, '#44557f'); sky.addColorStop(.45, '#8b7aa0'); sky.addColorStop(.7, '#c996a4');
  sky.addColorStop(.78, '#8a8fa6'); sky.addColorStop(1, '#5b6079');
  g.fillStyle = sky; g.fillRect(0, 0, 512, 256);
  // dark courtyard trees and the bright snow-covered beds
  g.fillStyle = '#2a3148';
  for (const [x, r, h] of [[70, 46, 120], [150, 34, 96], [300, 52, 132], [420, 38, 108], [478, 28, 84]]) {
    g.beginPath(); g.ellipse(x, 196 - h * .4, r, h * .5, 0, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = '#cdd2e6aa';
  g.beginPath(); g.ellipse(120, 236, 120, 22, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(360, 240, 150, 24, 0, 0, Math.PI * 2); g.fill();
  return c;
}

let patioTexture = null;
function getPatioTexture() {
  if (!patioTexture) {
    patioTexture = new THREE.CanvasTexture(reflectionCanvas());
    patioTexture.colorSpace = THREE.SRGBColorSpace;
    patioTexture.wrapS = patioTexture.wrapT = THREE.ClampToEdgeWrapping;
  }
  return patioTexture;
}

export function makeGlass({ map, cols, rows, passage, reflect = true }) {
  const st = uv();
  const pos = positionWorld;
  const tiles = V2(cols, rows);
  const tile = floor(st.mul(tiles));
  const base = texture(map, st).rgb;
  const ray = normalize(pos.sub(cameraPosition));
  const d = length(pos.sub(cameraPosition));
  const shift = fract(sin(dot(tile, V2(77.13, 41.912))).mul(422.34)).sub(.5);
  const shimmer = sin(st.y.mul(37).add(st.x.mul(15))).mul(.0009).add(shift.mul(.002));
  const ref = texture(getPatioTexture(), clamp(V2(st.x, st.y.mul(.5).add(.3)).add(shimmer.mul(6)), V2(.001, .001), V2(.999, .999))).rgb;
  const grazing = F(1).sub(abs(ray.x));
  let col = base.mul(V3(.63, .61, .75));
  col = col.add(max(ray.y, 0).mul(V3(.025, .057, .099)));
  const facing = faceDirection; // +1 front, -1 back
  const front = smoothstep(F(-.001), F(.001), facing);
  const k = reflect ? front : F(0);
  col = col.add(ref.mul(V3(.142, .236, .28)).mul(k).mul(grazing.mul(.99).add(.63)).mul(shift.mul(.26).add(.9)));
  col = mix(col, V3(.25, .21, .27), F(1).sub(exp(d.mul(d).mul(-.000008))));
  const material = new THREE.MeshBasicNodeMaterial({
    transparent: !!passage, depthWrite: !passage, side: passage ? THREE.DoubleSide : THREE.FrontSide, fog: false
  });
  material.colorNode = col;
  if (passage) {
    const opacity = mix(F(1), mix(F(.25), F(.77), front), F(1));
    material.opacityNode = opacity;
  }
  return material;
}

// --- glow billboards --------------------------------------------------------
let glowTexture = null;
const glowMaterials = new Map();
export function addGlow(layer, x, y, z, s, color) {
  if (!glowTexture) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const lg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    [[0, 1], [.046, .99], [.125, .62], [.244, .254], [.416, .098], [.733, .029], [1, 0]]
      .forEach(([k, v]) => lg.addColorStop(k, 'rgba(255,255,255,' + v + ')'));
    g.fillStyle = lg; g.fillRect(0, 0, 128, 128);
    glowTexture = new THREE.CanvasTexture(c);
    glowTexture.colorSpace = THREE.SRGBColorSpace;
  }
  let mat = glowMaterials.get(color);
  if (!mat) {
    mat = new THREE.SpriteMaterial({
      map: glowTexture, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false
    });
    glowMaterials.set(color, mat);
  }
  const sprite = new THREE.Sprite(mat);
  sprite.position.set(x, y, z);
  sprite.scale.set(s * 1.22, s * 1.22, 1);
  layer.add(sprite);
  return sprite;
}

