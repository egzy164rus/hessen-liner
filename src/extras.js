import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeCar } from './bus.js';
import { at, LEN, HALF, path, nearRoad, onBranch, branches, cities, circDist, cityAt, addSolid, village, textSign } from './world.js';

let seed = 99;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

export function blobShadow(w, l) {
  if (!blobShadow.mat) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'); g.filter = 'blur(10px)'; g.fillStyle = '#000'; g.fillRect(24, 20, 80, 88);
    blobShadow.mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.6, l * 1.45), blobShadow.mat);
  m.rotation.x = -Math.PI / 2; m.position.y = 0.14;
  return m;
}

function cropTexture(base, row, flowers) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  g.fillStyle = row; for (let x = 0; x < 256; x += 16) g.fillRect(x, 0, 6, 256);
  for (let i = 0; i < 9000; i++) { g.fillStyle = rnd() < 0.5 ? flowers : 'rgba(0,0,0,.18)'; g.fillRect(rnd() * 256, rnd() * 256, 2, 3); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function addScenery(scene) {
  /* patchwork of fields: rapeseed, wheat, ploughed earth, young crop */
  const crops = [
    ['#b9a514', '#8f8a18', '#f2df2e'], ['#b99b55', '#9b7f42', '#e0c883'], ['#6a4a33', '#4c3323', '#8a6647'], ['#55822f', '#3f6624', '#86ab4a'],
  ].map((c) => ({ mat: new THREE.MeshStandardMaterial({ map: cropTexture(...c), roughness: 1, envMapIntensity: 0.3, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), list: [] }));
  const taken = [];
  const free = (x, z, r) => {
    for (let dx = -r; dx <= r; dx += 25) for (let dz = -r; dz <= r; dz += 25) {
      if (nearRoad(x + dx, z + dz) || onBranch(x + dx, z + dz, 14)) return false;
    }
    return !taken.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r) && Math.hypot(x - village.x, z - village.z) > 260 + r;
  };
  for (let s = 0; s < LEN; s += 45) for (const side of [-1, 1]) {
    if (cities.some((c) => circDist(s, c.s) < c.r + 100)) continue;
    const w = 60 + rnd() * 80, d = 60 + rnd() * 90, r = Math.max(w, d) / 2;
    const p = at(s, side * (HALF + 45 + r + rnd() * 120));
    if (!free(p.x, p.z, r)) continue;
    taken.push({ x: p.x, z: p.z, r: r * 0.85 });
    const g = new THREE.PlaneGeometry(w, d, 4, 4);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 24, uv.getY(i) * d / 24);
    g.rotateX(-Math.PI / 2); g.rotateY(p.h); g.translate(p.x, -0.2 + rnd() * 0.02, p.z);
    crops[(rnd() * 4) | 0].list.push(g);
  }
  for (const c of crops) if (c.list.length) { const m = new THREE.Mesh(mergeGeometries(c.list), c.mat); m.receiveShadow = true; scene.add(m); }

  /* parked cars along city side streets, merged by material */
  const colors = [0xb3121b, 0x1b3f8b, 0x15161a, 0xdadada, 0x8a9097, 0x2e6b4f];
  const buckets = new Map(), shadows = [];
  for (const b of branches.filter((b) => !b.country)) for (let i = 4; i < b.pts.length - 4; i += 4) {
    if (rnd() > 0.3) continue;
    const p = b.pts[i], side = rnd() < 0.5 ? 1 : -1, off = side * (b.hw + 1.3);
    const x = p.x - p.tz * off, z = p.z + p.tx * off, n = nearRoad(x, z);
    if (n && Math.abs(n.lat) < HALF + 8) continue;
    if (branches.some((o) => o !== b && o.pts.some((q) => Math.hypot(q.x - x, q.z - z) < o.hw + 3))) continue;
    const car = makeCar(colors[(rnd() * colors.length) | 0]);
    car.g.position.set(x, 0, z); car.g.rotation.y = Math.atan2(p.tx, p.tz) + (side < 0 ? Math.PI : 0); car.g.updateMatrixWorld(true);
    car.g.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material, key = [m.color.getHex(), m.metalness, m.roughness].join();
      if (!buckets.has(key)) buckets.set(key, { mat: m, list: [] });
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.clearGroups(); buckets.get(key).list.push(g.applyMatrix4(o.matrixWorld));
    });
    const s = blobShadow(1.9, 4.6); s.updateMatrix(); const sg = s.geometry.clone().applyMatrix4(s.matrix);
    sg.rotateY(car.g.rotation.y); sg.translate(x, 0, z); shadows.push(sg);
    addSolid({ x, z, hw: 0.95, hd: 2.3, a: car.g.rotation.y });
  }
  buckets.forEach(({ mat, list }) => { const m = new THREE.Mesh(mergeGeometries(list), mat); m.castShadow = m.receiveShadow = true; scene.add(m); });
  if (shadows.length) scene.add(new THREE.Mesh(mergeGeometries(shadows), blobShadow.mat));

  /* blue overhead gantries on the autobahn */
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa1a8, metalness: 0.8, roughness: 0.4 });
  const sorted = [...cities].sort((a, b) => a.s - b.s);
  sorted.forEach((c, i) => {
    const next = sorted[(i + 1) % sorted.length], gap = (next.s - c.s + LEN) % LEN;
    for (const [dir, target, s] of [[1, next, c.s + gap * 0.45], [-1, c, c.s + gap * 0.62]]) {
      if (cityAt(s)) continue;
      const p = at(s, 0), g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.rotation.y = p.h + (dir > 0 ? 0 : Math.PI);
      for (const x of [-HALF - 1.8, 0]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 7.4, 8), steel); post.position.set(x, 3.7, 0); post.castShadow = true; g.add(post); addSolid({ x: p.x + Math.cos(g.rotation.y) * x, z: p.z - Math.sin(g.rotation.y) * x, r: 0.25 }); }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(HALF + 2, 0.3, 0.3), steel); beam.position.set(-HALF / 2 - 0.9, 7.3, 0); g.add(beam);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(8, 2.6), new THREE.MeshStandardMaterial({ map: textSign([target.name + '  ↑', `${Math.round((dir > 0 ? gap * 0.55 : gap * 0.62) / 100) / 10} km`], '#14539a', '#fff', 768, 250), roughness: 0.45 }));
      sign.position.set(-HALF / 2 - 0.4, 6.1, -0.2); sign.rotation.y = Math.PI; g.add(sign);
      scene.add(g);
    }
  });
}
