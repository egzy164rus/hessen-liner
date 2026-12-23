import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { normalMap, crownGeometry, pineGeometry, grassTuft } from './gfx.js';
import { pavingMaterial, roofTileTexture } from './detail.js';

export const HALF = 8.6; // half width of the main road
export const LANE = [2.25, 6.0]; // lane centres, right of the centre line

let seed = 7;
export const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const R = (a, b) => a + (b - a) * rnd();

/* ---------- main loop: Frankfurt -> Darmstadt -> Mainz -> Frankfurt ---------- */
const ctrl = [
  [0, 0], [0, -350], [120, -720], [620, -880], [1250, -1050], [1680, -1500], [1600, -2050], [1150, -2350], [720, -2500], [600, -2800], [560, -3200],
  [200, -3450], [-500, -3300], [-1100, -2700], [-1900, -2350], [-2500, -1700], [-3000, -1150],
  [-3050, -700], [-3100, -50], [-3150, 700], [-2950, 1350], [-2450, 1750], [-1750, 1800], [-1100, 1520], [-500, 1150], [-120, 750], [-10, 380],
];
const curve = new THREE.CatmullRomCurve3(ctrl.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
curve.arcLengthDivisions = 3000;
export const LEN = curve.getLength();
const STEP = 4;
const N = Math.round(LEN / STEP);
export const DS = LEN / N;
export const path = [];
for (let i = 0; i < N; i++) {
  const u = i / N, p = curve.getPointAt(u), t = curve.getTangentAt(u);
  path.push({ x: p.x, z: p.z, tx: t.x, tz: t.z, rx: -t.z, rz: t.x, s: i * DS, i });
}
export const wrap = (s) => ((s % LEN) + LEN) % LEN;
export function at(s, off = 0) {
  s = wrap(s);
  const f = s / DS, i = Math.floor(f) % N, k = f - Math.floor(f);
  const a = path[i], b = path[(i + 1) % N];
  let tx = a.tx + (b.tx - a.tx) * k, tz = a.tz + (b.tz - a.tz) * k;
  const l = Math.hypot(tx, tz); tx /= l; tz /= l;
  return {
    x: a.x + (b.x - a.x) * k - tz * off, z: a.z + (b.z - a.z) * k + tx * off,
    tx, tz, h: Math.atan2(tx, tz),
  };
}
const nearestS = (x, z) => path.reduce((m, p) => {
  const d = (p.x - x) ** 2 + (p.z - z) ** 2; return d < m[0] ? [d, p.s] : m;
}, [1e18, 0])[1];

export const cities = [
  { name: 'Франкфурт', de: 'Frankfurt Hbf', x: 0, z: 0, r: 520, tall: true },
  { name: 'Оффенбах', de: 'Offenbach Hbf', x: 1680, z: -1500, r: 330 },
  { name: 'Дармштадт', de: 'Darmstadt Hbf', x: 600, z: -2800, r: 430 },
  { name: 'Майнц', de: 'Mainz Hbf', x: -3000, z: -900, r: 430 },
  { name: 'Висбаден', de: 'Wiesbaden Hbf', x: -2450, z: 1750, r: 380 },
];
cities.forEach((c) => { c.s = nearestS(c.x, c.z); });
export const circDist = (a, b) => { const d = Math.abs(wrap(a - b)); return Math.min(d, LEN - d); };
export const cityAt = (s) => cities.find((c) => circDist(s, c.s) < c.r);
export const limitAt = (s) => {
  if (cityAt(s)) return 50;
  return cities.some((c) => circDist(s, c.s) < c.r + 160) ? 70 : 100;
};
export const isAutobahn = (s) => !cities.some((c) => circDist(s, c.s) < c.r + 160);

/* ---------- spatial hashes ---------- */
const CELL = 40;
const key = (x, z) => Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
const roadHash = new Map();
const addHash = (m, x, z, v) => { const k = key(x, z); (m.get(k) || m.set(k, []).get(k)).push(v); };
path.forEach((p) => addHash(roadHash, p.x, p.z, p));
export function nearRoad(x, z) {
  let best = null, bd = 1e9;
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    for (const p of roadHash.get(cx + i + ',' + (cz + j)) || []) {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
  }
  if (!best) return null;
  const dx = x - best.x, dz = z - best.z;
  const along = dx * best.tx + dz * best.tz;
  return { s: wrap(best.s + along), lat: dx * best.rx + dz * best.rz, p: best };
}
export const solids = new Map(); // circles {x,z,r} and boxes {x,z,hw,hd,a}
export function addSolid(o) {
  const ext = o.r ?? Math.hypot(o.hw, o.hd);
  for (let x = Math.floor((o.x - ext) / CELL); x <= Math.floor((o.x + ext) / CELL); x++)
    for (let z = Math.floor((o.z - ext) / CELL); z <= Math.floor((o.z + ext) / CELL); z++) {
      const k = x + ',' + z; (solids.get(k) || solids.set(k, []).get(k)).push(o);
    }
}
export function hitSolid(x, z, rad) {
  for (const o of solids.get(key(x, z)) || []) {
    if (o.r !== undefined) {
      const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz);
      if (d < o.r + rad) return { nx: dx / (d || 1), nz: dz / (d || 1), pen: o.r + rad - d };
    } else {
      const c = Math.cos(o.a), s = Math.sin(o.a), dx = x - o.x, dz = z - o.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      const px = o.hw + rad - Math.abs(lx), pz = o.hd + rad - Math.abs(lz);
      if (px > 0 && pz > 0) {
        let nx = 0, nz = 0, pen;
        if (px < pz) { nx = Math.sign(lx) || 1; pen = px; } else { nz = Math.sign(lz) || 1; pen = pz; }
        return { nx: nx * c + nz * s, nz: -nx * s + nz * c, pen };
      }
    }
  }
  return null;
}

/* ---------- branch roads: side streets and country roads ---------- */
export const branches = [];
const branchHash = new Map();
function addBranch(pts, hw, limit, country) {
  const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  c.arcLengthDivisions = 1000;
  const len = c.getLength(), n = Math.max(2, Math.round(len / 4));
  const b = { hw, limit, country, len, pts: [] };
  for (let i = 0; i <= n; i++) {
    const p = c.getPointAt(i / n), t = c.getTangentAt(i / n);
    const q = { x: p.x, z: p.z, tx: t.x, tz: t.z, b };
    b.pts.push(q); addHash(branchHash, q.x, q.z, q);
  }
  branches.push(b);
}
export function nearBranch(x, z) {
  let best = null, score = 1e9;
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of branchHash.get(cx + i + ',' + (cz + j)) || []) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d - p.b.hw < score) { score = d - p.b.hw; best = { p, d, b: p.b, lat: (x - p.x) * -p.tz + (z - p.z) * p.tx }; }
  }
  return best;
}
let forecourt = null;
export const onBranch = (x, z, m = 0) => {
  if (forecourt && Math.hypot(x - forecourt.x, z - forecourt.z) < 26 + m) return true;
  const n = nearBranch(x, z); return !!n && n.d < n.b.hw + m;
};
const onPath = (x, z) => { const s = nearestS(x, z), p = at(s); return [p.x, p.z]; };
export const village = { name: 'Рюссельсхайм', x: -1250, z: -1150 };
addBranch([onPath(0, -350), [-130, -440], [-450, -640], [-850, -950], [village.x, village.z], [-1700, -1180], [-2200, -930], [-2700, -1000], onPath(-3000, -1150)], 4.6, 100, true);
addBranch([[village.x, village.z], [-1000, -1500], [-550, -1780], [-150, -2250], [250, -2450], onPath(720, -2500)], 4.6, 100, true);
for (const c of cities) {
  const offs = [-175, -95, 95, 175];
  for (const side of [-1, 1]) {
    const far = side * (HALF + 100);
    for (const d of offs) {
      const a = at(c.s + d, side * HALF), m = at(c.s + d, side * (HALF + 50)), e = at(c.s + d, far);
      addBranch([[a.x, a.z], [m.x, m.z], [e.x, e.z]], 4, 30);
    }
    const line = [];
    for (let d = -175; d <= 175; d += 50) { const p = at(c.s + d, far); line.push([p.x, p.z]); }
    addBranch(line, 4, 30);
  }
}

{
  const pts = branches[0].pts, d = (p) => Math.hypot(p.x - village.x - 230, p.z - village.z);
  const p = pts.reduce((a, b) => (d(b) < d(a) ? b : a));
  forecourt = { x: p.x - p.tz * 14, z: p.z + p.tx * 14 };
}

/* ---------- textures ---------- */
function canvasTex(w, h, draw, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d', { willReadFrequently: true }), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const noise = (g, w, h, n, a, b) => {
  for (let i = 0; i < n; i++) {
    const v = R(a, b) | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(rnd() * w, rnd() * h, 2, 2);
  }
};
export function textSign(lines, bg, fg, w = 512, h = 256) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach((l, i) => {
      g.font = `bold ${Math.min(h / (lines.length + 1), 90)}px Arial`;
      g.fillText(l, w / 2, ((i + 1) * h) / (lines.length + 1), w - 40);
    });
  });
}

export function buildWorld(scene) {
  const asphaltTex = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#47484b'; g.fillRect(0, 0, w, h); noise(g, w, h, 100000, 46, 110);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `hsla(${R(20, 220)},8%,${R(50, 72)}%,.5)`; g.beginPath(); g.arc(rnd() * w, rnd() * h, R(1, 2.6), 0, 7); g.fill(); }
    for (let i = 0; i < 3; i++) { g.fillStyle = 'rgba(25,25,28,.35)'; g.fillRect(R(80, w - 200), R(80, h - 200), R(60, 150), R(80, 220)); }
    for (let i = 0; i < 40; i++) { g.strokeStyle = 'rgba(20,20,22,.35)'; g.lineWidth = 1; let x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += R(-9, 9); y += R(2, 14); g.lineTo(x, y); } g.stroke(); }
    for (const x of [0.2, 0.8]) { g.fillStyle = 'rgba(15,15,18,.12)'; g.fillRect(x * w - 30, 0, 60, h); }
  });
  const roadMat = new THREE.MeshStandardMaterial({ map: asphaltTex, normalMap: normalMap(512, 9000, 2.2, 1.6), roughness: 0.88 });
  roadMat.userData.pbr = { name: 'asphalt', repeat: [2.5, 2.5], color: 0x9a9a9e };
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xe8e8e2, roughness: 0.6 });
  const walkMat = pavingMaterial();
  walkMat.userData.pbr = { name: 'paving', repeat: [4, 4], color: 0xd4d0c8 };
  const railMat = new THREE.MeshStandardMaterial({ color: 0xb8bec4, roughness: 0.4, metalness: 0.7, side: THREE.DoubleSide });

  // ground
  const grass = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#56703a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) { g.fillStyle = `hsla(${R(55, 110)},${R(25, 45)}%,${R(22, 42)}%,.22)`; g.beginPath(); g.arc(rnd() * w, rnd() * h, R(20, 90), 0, 7); g.fill(); }
    for (let i = 0; i < 80000; i++) {
      g.fillStyle = `hsl(${R(70, 105)},${R(25, 45)}%,${R(24, 38)}%)`; g.fillRect(rnd() * w, rnd() * h, 2, 4);
    }
  }, 900, 900);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000, 140, 140), new THREE.MeshStandardMaterial({ map: grass, normalMap: normalMap(256, 2500, 3, 2.5, 900, 900), roughness: 1, envMapIntensity: 0.35 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(-1200, -0.3, -1400); ground.receiveShadow = true;
  ground.material.userData.pbr = { name: 'grass', repeat: [3200, 3200], color: 0xd9e4c4 };
  {
    // broad light and dark patches so the repeating photo is not noticeable
    const p = ground.geometry.attributes.position, c = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / 100, y = p.getY(i) / 100;
      const k = 0.86 + 0.13 * Math.sin(x * 0.9 + Math.sin(y * 0.6) * 2) * Math.cos(y * 1.3) + 0.08 * Math.sin((x + y) * 3.7);
      c.push(k * 1.03, k, k * 0.92);
    }
    ground.geometry.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); ground.material.vertexColors = true;
  }
  scene.add(ground);

  // ribbon along the loop between offsets a..b, split in chunks so culling works
  function ribbon(a, b, y, mat, s0 = 0, s1 = LEN, dash = 0, gap = 0, vertical = 0) {
    const CH = 320;
    for (let c0 = s0; c0 < s1; c0 += CH) {
      const pos = [], uv = [], idx = [];
      const c1 = Math.min(s1, c0 + CH);
      const seg = (u0, u1) => {
        const n = Math.max(1, Math.ceil((u1 - u0) / 4)), base = pos.length / 3;
        for (let i = 0; i <= n; i++) {
          const s = u0 + ((u1 - u0) * i) / n, p = at(s, a), q = at(s, b);
          pos.push(p.x, y, p.z, q.x, y + vertical, q.z);
          uv.push(0, s / 8, (b - a) / 8 || 1, s / 8);
          if (i < n) { const k = base + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
        }
      };
      if (dash) for (let s = Math.ceil(c0 / (dash + gap)) * (dash + gap); s < c1; s += dash + gap) seg(s, s + dash);
      else seg(c0, c1);
      if (!pos.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; scene.add(m);
    }
  }
  ribbon(-HALF, HALF, 0.02, roadMat);
  ribbon(HALF - 0.55, HALF - 0.38, 0.035, lineMat);
  ribbon(-HALF + 0.38, -HALF + 0.55, 0.035, lineMat);
  ribbon(0.22, 0.36, 0.035, lineMat); ribbon(-0.36, -0.22, 0.035, lineMat);
  ribbon(4.05, 4.2, 0.035, lineMat, 0, LEN, 6, 9);
  ribbon(-4.2, -4.05, 0.035, lineMat, 0, LEN, 6, 9);
  for (const c of cities) {
    ribbon(HALF, HALF + 4, 0.09, walkMat, c.s - c.r, c.s + c.r);
    ribbon(-HALF - 4, -HALF, 0.09, walkMat, c.s - c.r, c.s + c.r);
  }
  // autobahn: median and side guard rails
  const sorted = [...cities].sort((a, b) => a.s - b.s);
  sorted.forEach((c, i) => {
    const n = sorted[(i + 1) % sorted.length];
    const s0 = c.s + c.r + 160;
    let s1 = n.s - n.r - 160; if (s1 < s0) s1 += LEN;
    for (const off of [-HALF - 1, 0, HALF + 1]) {
      ribbon(off, off + 0.02, 0.45, railMat, s0, s1, 0, 0, 0.35);
      ribbon(off, off + 0.02, 0.35, railMat, s0, s1, 0.15, 3.85, 0.3);
    }
  });

  /* river Main with bridge railings */
  {
    const riverS = wrap(cities[0].s + cities[0].r + 520);
    const p = at(riverS);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(1100, 90), new THREE.MeshStandardMaterial({ color: 0x3c6478, roughness: 0.15, metalness: 0.4 }));
    water.rotation.x = -Math.PI / 2; water.rotation.z = p.h; water.position.set(p.x, -0.12, p.z);
    scene.add(water);
    const stone = new THREE.MeshStandardMaterial({ color: 0xa79a86 });
    stone.userData.pbr = { name: 'concrete', repeat: [1, 6], color: 0xffffff };
    for (const off of [-HALF - 1.6, HALF + 1.6]) ribbon(off, off + 0.3, 0.02, stone, riverS - 55, riverS + 55, 0, 0, 1.1);
  }

  /* ---------- cities ---------- */
  const facades = [0xc9b8a0, 0x9fb0bd, 0xb5684e, 0xd8d3c8, 0x7d8a94, 0xc7a15a].map((col, fi) => {
    const mk = () => { const c = document.createElement('canvas'); c.width = c.height = 512; return c; };
    const lit = mk(), rough = mk(), bump = mk();
    const lg = lit.getContext('2d', { willReadFrequently: true }), rg = rough.getContext('2d', { willReadFrequently: true }), bg = bump.getContext('2d', { willReadFrequently: true });
    lg.fillStyle = '#000'; lg.fillRect(0, 0, 512, 512); rg.fillStyle = '#e0e0e0'; rg.fillRect(0, 0, 512, 512);
    const brick = fi === 2 || fi === 5;
    let wall = null;
    const paintFront = (g) => {
      g.fillStyle = '#' + col.toString(16).padStart(6, '0'); g.fillRect(0, 0, 512, 512);
      if (wall) {
        const n = brick ? 3 : 2, size = 512 / n;
        g.globalCompositeOperation = brick ? 'source-over' : 'multiply';
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) g.drawImage(wall, x * size, y * size, size, size);
        if (brick && fi === 5) { g.globalCompositeOperation = 'multiply'; g.fillStyle = '#ffd9a0'; g.fillRect(0, 0, 512, 512); }
        g.globalCompositeOperation = 'source-over';
      }
      for (let i = 0; i < (wall ? 0 : 7000); i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},.07)`; g.fillRect(rnd() * 512, rnd() * 512, brick ? 9 : 3, 3); }
      if (brick && !wall) { g.fillStyle = 'rgba(230,220,200,.25)'; for (let y = 0; y < 512; y += 8) g.fillRect(0, y, 512, 1); }
      for (let y = 0; y < 4; y++) {
        g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, y * 128 + 122, 512, 6);
        for (let x = 0; x < 4; x++) {
          const X = x * 128 + 24, Y = y * 128 + 20;
          g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(X - 4, Y - 2, 88, 96);
          g.fillStyle = '#ebe9e3'; g.fillRect(X, Y, 80, 90);
          const gr = g.createLinearGradient(X, Y, X + 80, Y + 90); const l = R(16, 34);
          gr.addColorStop(0, `hsl(208,35%,${l + 22}%)`); gr.addColorStop(0.5, `hsl(210,32%,${l}%)`); gr.addColorStop(1, `hsl(215,30%,${l - 6}%)`);
          g.fillStyle = gr; g.fillRect(X + 6, Y + 6, 68, 78);
          if (rnd() < 0.45) { g.fillStyle = `hsla(${R(0, 60)},30%,75%,.8)`; g.fillRect(X + 6, Y + 6, 68, R(12, 40)); }
          g.fillStyle = '#ebe9e3'; g.fillRect(X + 38, Y + 6, 4, 78);
          g.fillStyle = '#bdb8ae'; g.fillRect(X - 6, Y + 90, 92, 8);
          rg.fillStyle = '#181818'; rg.fillRect(X + 6, Y + 6, 68, 78);
          bg.fillStyle = '#000'; bg.fillRect(X + 6, Y + 6, 68, 78);
          if (rnd() < 0.35) { lg.fillStyle = `hsl(40,90%,${R(45, 72)}%)`; lg.fillRect(X + 6, Y + 6, 68, 78); lg.fillStyle = '#000'; lg.fillRect(X + 38, Y + 6, 4, 78); }
        }
      }
    };
    const map = canvasTex(512, 512, paintFront);
    const tx = (c) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
    const material = new THREE.MeshStandardMaterial({ map, emissiveMap: tx(lit), emissive: 0xffffff, emissiveIntensity: 0, roughnessMap: tx(rough), roughness: 1, metalness: 0.25 });
    material.userData.wall = brick ? 'brick' : 'plaster';
    material.userData.repaint = (img) => { wall = img; paintFront(map.image.getContext('2d')); };
    return material;
  });
  const tiles = roofTileTexture();
  const roofMat = new THREE.MeshStandardMaterial({ map: tiles, bumpMap: tiles, bumpScale: 2, roughness: 0.85 });
  roofMat.userData.pbr = { name: 'roof', repeat: [6, 1.5], color: 0xffffff };
  const buckets = facades.map(() => new Map());
  const roofs = new Map();
  const trimB = new Map(), shopB = new Map(), awnB = [new Map(), new Map(), new Map()];
  const chunk = (x, z) => Math.floor(x / 350) + ',' + Math.floor(z / 350);
  const push = (m, x, z, g) => { const k = chunk(x, z); (m.get(k) || m.set(k, []).get(k)).push(g); };
  const placed = [];

  function building(x, z, w, d, h, a, mi) {
    const rad = Math.hypot(w, d) / 2;
    // keep clear of the main road and of neighbours
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const px = x + (i * w) / 4, pz = z + (j * d) / 4;
      const n = nearRoad(px * 1, pz * 1);
      if (n && Math.abs(n.lat) < HALF + 9) return;
      if (onBranch(px, pz, 3)) return;
    }
    if (placed.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + rad * 0.75) ** 2)) return;
    if (cities.some((c) => { const p = at(c.s, HALF + 14); return Math.hypot(p.x - x, p.z - z) < 48 + rad; })) return;
    placed.push({ x, z, r: rad * 0.75 });
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      if (f === 2 || f === 3) uv.setXY(i, 0.01, 0.01);
      else uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(dims[f][0] / 12)), uv.getY(i) * Math.max(1, Math.round(h / 12)));
    }
    g.rotateY(a); g.translate(x, h / 2, z);
    push(buckets[mi], x, z, g);
    if (h < 16) {
      const r = new THREE.CylinderGeometry(0.01, 0.71, 3.2, 4, 1); r.rotateY(Math.PI / 4); r.scale(w, 1, d); r.rotateY(a); r.translate(x, h + 1.6, z);
      push(roofs, x, z, r);
    }
    addSolid({ x, z, hw: w / 2, hd: d / 2, a });
    const part = (map, bw, bh, bd, lx, ly, lz) => { const k = new THREE.BoxGeometry(bw, bh, bd); k.translate(lx, ly, lz); k.rotateY(a); k.translate(x, 0, z); push(map, x, z, k); };
    part(trimB, w + 0.35, 0.28, d + 0.35, 0, h - 0.1, 0);
    part(trimB, w + 0.25, 0.2, d + 0.25, 0, 3.1, 0);
    part(trimB, w + 0.2, 0.45, d + 0.2, 0, 0.2, 0);
    for (const side of [-1, 1]) {
      if (h < 60 && rnd() < 0.55) {
        const floors = Math.min(6, Math.floor(h / 3)), lz = R(-d / 4, d / 4);
        for (let f = 1; f < floors; f++) {
          part(trimB, 0.9, 0.14, 2.6, side * (w / 2 + 0.45), f * 3 + 0.2, lz);
          part(trimB, 0.06, 0.08, 2.6, side * (w / 2 + 0.88), f * 3 + 1.2, lz);
          for (let k = -1.25; k <= 1.3; k += 0.5) part(trimB, 0.04, 0.95, 0.04, side * (w / 2 + 0.88), f * 3 + 0.72, lz + k);
        }
      }
      if (cityAt(nearestS(x, z)) && rnd() < 0.7) {
        part(shopB, 0.1, 2.2, d * 0.8, side * (w / 2 + 0.05), 1.55, 0);
        part(awnB[(rnd() * 3) | 0], 1.1, 0.12, d * 0.8, side * (w / 2 + 0.5), 2.85, 0);
      }
    }
    if (h >= 16) for (let i = 0; i < 3; i++) part(trimB, R(1.2, 3), R(0.8, 1.8), R(1.2, 3), R(-w / 3, w / 3), h + 0.6, R(-d / 3, d / 3));
  }
  for (const c of cities) {
    for (let s = c.s - c.r; s < c.s + c.r; s += 21) {
      for (const side of [-1, 1]) for (let row = 0; row < 4; row++) {
        if (row && rnd() < 0.3) continue;
        const off = side * (HALF + 18 + row * 27 + R(0, 4));
        const p = at(s + R(-3, 3), off);
        const center = circDist(s, c.s) < 220;
        const tower = c.tall && center && row >= 1 && rnd() < 0.28;
        const h = tower ? R(60, 170) : center ? R(12, 26) : R(7, 14);
        building(p.x, p.z, tower ? R(18, 26) : R(12, 18), tower ? R(18, 26) : R(10, 16), h, p.h, tower ? (rnd() < 0.5 ? 1 : 4) : (rnd() * 6) | 0);
      }
    }
  }
  // village
  for (const b of branches.filter((b) => b.country)) for (let i = 0; i < b.pts.length; i += 6) {
    const p = b.pts[i];
    if (Math.hypot(p.x - village.x, p.z - village.z) > 230) continue;
    for (const side of [-1, 1]) for (const off of [14, 34]) {
      if (off > 20 && rnd() < 0.5) continue;
      building(p.x - p.tz * side * off, p.z + p.tx * side * off, R(9, 13), R(9, 12), R(5, 9), Math.atan2(p.tx, p.tz), [0, 2, 3, 5][(rnd() * 4) | 0]);
    }
  }
  const mergeAdd = (map, mat) => map.forEach((list) => {
    const m = new THREE.Mesh(mergeGeometries(list), mat); m.castShadow = m.receiveShadow = true; scene.add(m);
  });
  buckets.forEach((b, i) => mergeAdd(b, facades[i]));
  mergeAdd(roofs, roofMat);
  const trimM = new THREE.MeshStandardMaterial({ color: 0xbdb7ac, roughness: 0.8 });
  trimM.userData.pbr = { name: 'plaster', color: 0xd8d4cc, only: ['col', 'nor'] };
  mergeAdd(trimB, trimM);
  mergeAdd(shopB, new THREE.MeshStandardMaterial({ color: 0x7f9aad, roughness: 0.08, metalness: 0.25, emissive: 0x16242e, envMapIntensity: 1.5 }));
  [0x9e2a2b, 0x1f5f8b, 0x2f6b3a].forEach((c, i) => mergeAdd(awnB[i], new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 })));

  /* ---------- trees, lamps, wind turbines ---------- */
  const trunkG = new THREE.CylinderGeometry(0.22, 0.32, 2.4, 6); trunkG.translate(0, 1.2, 0);
  const crownG = crownGeometry();
  const pineG = pineGeometry();
  const trees = new Map();
  for (let s = 0; s < LEN; s += 7) for (const side of [-1, 1]) {
    const city = cityAt(s);
    const forest = Math.sin(s / 390) + Math.sin(s / 137 + side * 2) > 0.3;
    const count = city ? (rnd() < 0.12 ? 1 : 0) : forest ? 4 : rnd() < 0.12 ? 1 : 0;
    for (let i = 0; i < count; i++) {
      const off = side * (city ? HALF + 3 : R(HALF + 9, forest ? HALF + 75 : HALF + 30));
      const p = at(s + R(-4, 4), off), n = nearRoad(p.x, p.z);
      if (n && Math.abs(n.lat) < HALF + 2.5) continue;
      if (onBranch(p.x, p.z, 3)) continue;
      if (!city && placed.some((o) => (o.x - p.x) ** 2 + (o.z - p.z) ** 2 < (o.r + 3) ** 2)) continue;
      if (city && circDist(s, city.s) < 60) continue;
      push(trees, p.x, p.z, { x: p.x, z: p.z, k: R(0.7, 1.3), pine: !city && Math.sin(s / 800) > 0 });
      if (Math.abs(off) < HALF + 30) addSolid({ x: p.x, z: p.z, r: 0.35 });
    }
  }
  const trunkM = new THREE.MeshStandardMaterial({ color: 0x4d3a2a, roughness: 1 });
  trunkM.userData.pbr = { name: 'bark', repeat: [2, 1], color: 0xffffff };
  const leafM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, envMapIntensity: 0.4, normalMap: normalMap(256, 1800, 4, 3, 3, 3) });
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  trees.forEach((list) => {
    for (const [geo, mat, filt] of [[trunkG, trunkM, () => true], [crownG, leafM, (t) => !t.pine], [pineG, leafM, (t) => t.pine]]) {
      const items = list.filter(filt); if (!items.length) continue;
      const m = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach((t, i) => {
        dummy.position.set(t.x, 0, t.z); dummy.scale.setScalar(t.k); dummy.rotation.y = t.k * 9; dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
        if (mat === leafM) m.setColorAt(i, col.setHSL(t.pine ? 0.34 : 0.24 + (t.k % 0.07), 0.42, t.pine ? 0.11 : 0.2));
      });
      m.computeBoundingSphere(); m.castShadow = true; scene.add(m);
    }
  });

  // grass tufts along the verges
  {
    const { geo, mat } = grassTuft(), tufts = new Map();
    for (let s = 0; s < LEN; s += 1.1) for (const side of [-1, 1]) {
      const city = cityAt(s);
      const off = side * (city ? HALF + 4.6 + R(0, 4) : HALF + 1.7 + R(0, 9) ** 1.2);
      const p = at(s + R(-0.6, 0.6), off), n = nearRoad(p.x, p.z);
      if (n && Math.abs(n.lat) < HALF + (city ? 4.4 : 1.5)) continue;
      if (cities.some((c) => circDist(s, c.s) < 50) && side > 0) continue;
      if (onBranch(p.x, p.z, 1)) continue;
      push(tufts, p.x, p.z, [p.x, p.z, R(0.6, 1.3), R(0, 3)]);
    }
    tufts.forEach((list) => {
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(([x, z, k, a], i) => { dummy.position.set(x, -0.2, z); dummy.scale.setScalar(k); dummy.rotation.y = a; dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); });
      m.computeBoundingSphere(); m.receiveShadow = true; m.userData.tuft = true; scene.add(m);
    });
  }

  // street lamps in cities
  const lampHead = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xffd28a, emissiveIntensity: 0 });
  const poleM = new THREE.MeshStandardMaterial({ color: 0x55595e, metalness: 0.6, roughness: 0.5 });
  for (const c of cities) {
    const poles = [], heads = [];
    for (let s = c.s - c.r; s < c.s + c.r; s += 36) for (const side of [-1, 1]) {
      const p = at(s, side * (HALF + 1.2)), q = at(s, side * (HALF - 0.2));
      if (side > 0 && circDist(s, c.s) < 55) continue;
      const lp = at(s, side * (HALF + 1.2)); if (onBranch(lp.x, lp.z, 1.5)) continue;
      const g = new THREE.CylinderGeometry(0.08, 0.14, 8, 6); g.translate(p.x, 4, p.z); poles.push(g);
      const h = new THREE.BoxGeometry(0.7, 0.18, 0.7); h.translate(q.x, 8, q.z); heads.push(h);
      addSolid({ x: p.x, z: p.z, r: 0.15 });
    }
    scene.add(new THREE.Mesh(mergeGeometries(poles), poleM), new THREE.Mesh(mergeGeometries(heads), lampHead));
  }

  // wind turbines in the fields
  const rotors = [];
  const white = new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.6 });
  for (let i = 0; i < 26; i++) {
    const s = R(0, LEN); if (cityAt(s)) continue;
    const p = at(s, (rnd() < 0.5 ? -1 : 1) * R(160, 450)), n = nearRoad(p.x, p.z);
    if ((n && Math.abs(n.lat) < 40) || onBranch(p.x, p.z, 30)) continue;
    const t = new THREE.Mesh(new THREE.CylinderGeometry(1, 2.2, 70, 8), white); t.position.set(p.x, 35, p.z); scene.add(t);
    const rot = new THREE.Group(); rot.position.set(p.x, 70, p.z); rot.rotation.y = p.h;
    for (let b = 0; b < 3; b++) {
      const arm = new THREE.Group(); arm.rotation.z = (b * Math.PI * 2) / 3;
      const bl = new THREE.Mesh(new THREE.BoxGeometry(1.6, 30, 0.3), white); bl.position.y = 15; arm.add(bl); rot.add(arm);
    }
    scene.add(rot); rotors.push(rot);
  }

  // distant hills
  const hillM = new THREE.MeshStandardMaterial({ color: 0x4a6247, roughness: 1, flatShading: true });
  for (let i = 0; i < 70; i++) {
    const a = (i / 70) * Math.PI * 2;
    const hill = new THREE.Mesh(new THREE.ConeGeometry(R(350, 800), R(90, 300), 9), hillM);
    hill.position.set(-800 + Math.cos(a) * R(4700, 5400), 20, -800 + Math.sin(a) * R(4600, 5300));
    scene.add(hill);
  }

  /* ---------- draw branch roads ---------- */
  {
    const surf = [], marks = [];
    const strip = (out, pts, a, b, y, dashed) => {
      const pos = [], uv = [], idx = [], norm = [];
      pts.forEach((p, i) => {
        pos.push(p.x - p.tz * a, y, p.z + p.tx * a, p.x - p.tz * b, y, p.z + p.tx * b);
        uv.push(0, i / 2, (b - a) / 8, i / 2); norm.push(0, 1, 0, 0, 1, 0);
        if (i < pts.length - 1 && !(dashed && i % 3)) {
          const q = pts[i + 1], n = nearRoad((p.x + q.x) / 2, (p.z + q.z) / 2);
          if (!n || Math.abs(n.lat) > HALF - 0.3) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
        }
      });
      if (!idx.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); out.push(g);
    };
    branches.forEach((b, bi) => {
      // chunked so that off-screen parts are culled
      for (let i = 0; i < b.pts.length - 1; i += 60) {
        const part = b.pts.slice(i, i + 61), s = [], m = [];
        strip(s, part, -b.hw, b.hw, 0.1 + (bi % 5) * 0.002);
        strip(m, part, -0.08, 0.08, 0.125, true);
        if (b.country) for (const side of [-1, 1]) strip(m, part, side * (b.hw - 0.35), side * (b.hw - 0.2), 0.125);
        for (const [list, mat] of [[s, roadMat], [m, lineMat]]) if (list.length) { const mesh = new THREE.Mesh(mergeGeometries(list), mat); mesh.receiveShadow = true; scene.add(mesh); }
      }
    });
  }

  /* ---------- road signs ---------- */
  const signAt = (s, off, tex, w, h, y, face = 1) => {
    const p = at(s, off);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }));
    m.position.set(p.x, y, p.z); m.rotation.y = p.h + (face > 0 ? Math.PI : 0); scene.add(m);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, y - h / 2, 6), poleM);
    post.position.set(p.x, (y - h / 2) / 2, p.z); scene.add(post);
  };
  const limitTex = (v) => canvasTex(128, 128, (g) => {
    g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill();
    g.strokeStyle = '#c8102e'; g.lineWidth = 14; g.beginPath(); g.arc(64, 64, 54, 0, 7); g.stroke();
    g.fillStyle = '#111'; g.font = 'bold 54px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(v, 64, 68);
  });
  const round = (s, v) => {
    const p = at(s, HALF + 2);
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.75, 24), new THREE.MeshStandardMaterial({ map: limitTex(v) }));
    m.position.set(p.x, 3, p.z); m.rotation.y = p.h + Math.PI; scene.add(m);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.3, 6), poleM); post.position.set(p.x, 1.15, p.z); scene.add(post);
  };
  for (const c of cities) {
    signAt(c.s - c.r, HALF + 3.5, textSign([c.name.toUpperCase(), c.de.replace(' Hbf', '')], '#f5cf1d', '#111'), 4, 2, 3.2);
    round(c.s - c.r + 12, 50); round(c.s - c.r - 160, 70); round(c.s + c.r + 8, 70); round(c.s + c.r + 165, 100);
    for (const d of [900, 450]) signAt(c.s - c.r - d, HALF + 4.5, textSign([`A${c.tall ? 3 : c.x > 0 ? 5 : 60}  ${c.name}`, `${d + c.r} m  🚌`], '#14539a', '#fff'), 6, 3, 5);
  }

  {
    const vt = textSign(['RÜSSELSHEIM'], '#f5cf1d', '#111', 512, 160);
    for (const b of branches.filter((b) => b.country)) for (let i = 1; i < b.pts.length; i++) {
      const p = b.pts[i], q = b.pts[i - 1];
      const d = (o) => Math.hypot(o.x - village.x, o.z - village.z);
      if ((d(p) < 270) === (d(q) < 270)) continue;
      const dir = d(p) < d(q) ? 1 : -1, x = p.x - p.tz * dir * 6, z = p.z + p.tx * dir * 6;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.1), new THREE.MeshStandardMaterial({ map: vt }));
      m.position.set(x, 2.2, z); m.rotation.y = Math.atan2(p.tx * dir, p.tz * dir) + Math.PI; scene.add(m);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.7, 6), poleM); post.position.set(x, 0.85, z); scene.add(post);
    }
  }

  /* ---------- bus stations ---------- */
  const stops = cities.map((c) => {
    const s = c.s, h = at(s).h;
    ribbon(HALF, HALF + 5.2, 0.11, roadMat, s - 34, s + 34);
    ribbon(HALF + 0.05, HALF + 0.2, 0.13, new THREE.MeshStandardMaterial({ color: 0xf2c200 }), s - 34, s + 34, 1.5, 1);
    ribbon(HALF + 5.2, HALF + 11, 0.22, walkMat, s - 34, s + 34);
    const shelter = new THREE.Group(); const p = at(s, HALF + 8);
    shelter.position.set(p.x, 0.22, p.z); shelter.rotation.y = h;
    const glass = new THREE.MeshStandardMaterial({ color: 0x9cc8d8, transparent: true, opacity: 0.35, roughness: 0.05 });
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3, 0.18, 18), new THREE.MeshStandardMaterial({ color: 0x1f8a4c })); roof.position.y = 3.1;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.4, 17), glass); back.position.set(-1.3, 1.4, 0);
    shelter.add(roof, back);
    for (let z = -8; z <= 8; z += 4) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3, 0.12), poleM); post.position.set(-1.3, 1.5, z); shelter.add(post);
    }
    scene.add(shelter);
    signAt(s + 22, HALF + 6, textSign(['Ⓗ ' + c.de, 'ZOB · Fernbus'], '#1f8a4c', '#fff'), 3.6, 1.8, 3.4);
    signAt(s - 120, HALF + 3, textSign(['Ⓗ 120 m'], '#14539a', '#fff', 256, 128), 2.4, 1.2, 3);
    return { city: c, s };
  });

  /* ---------- traffic lights ---------- */
  const lights = [];
  cities.forEach((c, ci) => {
    for (const d of [-260, 250]) {
      const s = wrap(c.s + d), mats = [0xff2a1a, 0xffc400, 0x22e060].map((e) => new THREE.MeshStandardMaterial({ color: 0x151515, emissive: e, emissiveIntensity: 0 }));
      for (const dir of [1, -1]) {
        const p = at(s, dir * (HALF + 0.7)), g = new THREE.Group();
        g.position.set(p.x, 0, p.z); g.rotation.y = p.h + (dir > 0 ? Math.PI : 0);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 5.6, 8), poleM); pole.position.y = 2.8;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(5, 0.14, 0.14), poleM); arm.position.set(dir > 0 ? 2.5 : 2.5, 5.55, 0);
        g.add(pole, arm);
        for (const x of [0, 4.6]) {
          const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.4, 0.35), new THREE.MeshStandardMaterial({ color: 0x1b1b1b })); box.position.set(x, x ? 5 : 3.4, 0.02); g.add(box);
          mats.forEach((m, i) => { const l = new THREE.Mesh(new THREE.CircleGeometry(0.17, 16), m); l.position.set(x, (x ? 5 : 3.4) + 0.42 - i * 0.42, 0.2); g.add(l); });
        }
        scene.add(g);
      }
      // stop lines
      const white2 = lineMat;
      ribbon(0.4, HALF - 0.5, 0.04, white2, s - 2.6, s - 2.1);
      ribbon(-HALF + 0.5, -0.4, 0.04, white2, s + 2.1, s + 2.6);
      lights.push({ s, mats, phase: ci * 7 + (d > 0 ? 17 : 0), state: 'g' });
    }
  });

  return {
    stops, lights, facades, lampHead, roadMat, rotors,
    update(t, dt) {
      for (const l of lights) {
        const c = (t + l.phase) % 40;
        l.state = c < 22 ? 'g' : c < 25 ? 'y' : c < 38 ? 'r' : 'ry';
        l.mats[0].emissiveIntensity = l.state[0] === 'r' ? 3 : 0;
        l.mats[1].emissiveIntensity = l.state.includes('y') ? 3 : 0;
        l.mats[2].emissiveIntensity = l.state === 'g' ? 3 : 0;
      }
      for (const r of rotors) r.rotation.z += dt * 0.7;
    },
  };
}
