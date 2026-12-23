import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { at, HALF, cities, onBranch, nearRoad, addSolid, wrap, LEN, circDist, cityAt, branches, textSign } from './world.js';
import { normalMap } from './gfx.js';

export function canvas(w, h, draw, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
  return t;
}
/* paving slabs: the pavement ribbons map 8 m to one tile */
export function pavingMaterial() {
  const map = canvas(1024, 1024, (g) => {
    g.fillStyle = '#6f6c67'; g.fillRect(0, 0, 1024, 1024);
    for (let y = 0; y < 16; y++) for (let x = -1; x < 16; x++) {
      const v = 128 + Math.random() * 30 | 0; g.fillStyle = `rgb(${v + 6},${v + 2},${v - 6})`; g.fillRect(x * 64 + (y % 2) * 32 + 2, y * 64 + 2, 61, 61);
    }
    for (let i = 0; i < 14000; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,.16)' : 'rgba(255,255,255,.12)'; g.fillRect(Math.random() * 1024, Math.random() * 1024, 3, 3); }
  });
  return new THREE.MeshStandardMaterial({ map, normalMap: normalMap(256, 1500, 2, 1.2, 4, 4), roughness: 0.9 });
}
export function roofTileTexture() {
  return canvas(256, 256, (g) => {
    g.fillStyle = '#7a3f31'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 16; y++) for (let x = -1; x < 16; x++) {
      g.fillStyle = `hsl(${8 + Math.random() * 12},${38 + Math.random() * 18}%,${24 + Math.random() * 16}%)`;
      g.beginPath(); g.roundRect(x * 16 + (y % 2) * 8, y * 16, 15, 17, [0, 0, 8, 8]); g.fill();
    }
  }, 4, 1);
}

/* street furniture, crossings, billboards */
export function addStreetDetails(scene) {
  const buckets = new Map();
  const mats = {
    metal: new THREE.MeshStandardMaterial({ color: 0x3b4046, metalness: 0.7, roughness: 0.4 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.8 }),
    red: new THREE.MeshStandardMaterial({ color: 0xb8231c, roughness: 0.4, metalness: 0.3 }),
    bin: new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.6 }),
    paint: new THREE.MeshStandardMaterial({ color: 0xeeeee8, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    kerb: new THREE.MeshStandardMaterial({ color: 0xc2bfb8, roughness: 0.85 }),
  };
  mats.kerb.userData.pbr = { name: 'concrete', color: 0xe0ddd6 };
  mats.wood.userData.pbr = { name: 'bark', only: ['nor'] };
  const push = (mat, geo, x, z) => {
    const k = mat + ':' + Math.floor(x / 300) + ',' + Math.floor(z / 300);
    if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(geo);
  };
  const put = (mat, w, h, d, s, off, y, turn = 0) => {
    const p = at(s, off), g = new THREE.BoxGeometry(w, h, d);
    g.rotateY(p.h + turn); g.translate(p.x, y, p.z); push(mat, g, p.x, p.z);
  };
  const cyl = (mat, r, h, s, off, y) => { const p = at(s, off), g = new THREE.CylinderGeometry(r, r, h, 10); g.translate(p.x, y, p.z); push(mat, g, p.x, p.z); };

  for (const c of cities) {
    for (let s = c.s - c.r; s < c.s + c.r; s += 4) for (const side of [-1, 1]) {
      const p = at(s, side * (HALF + 0.15));
      const station = side > 0 && circDist(s, c.s) < 45;
      if (!station && !onBranch(p.x, p.z, 1)) put('kerb', 0.28, 0.16, 3.95, s, side * (HALF + 0.14), 0.08);
    }
    let i = 0;
    for (let s = c.s - c.r + 11; s < c.s + c.r; s += 17) for (const side of [-1, 1]) {
      const off = side * (HALF + 3.3), p = at(s, off);
      if (circDist(s, c.s) < 50 || onBranch(p.x, p.z, 2.5)) continue;
      switch (i++ % 5) {
        case 0: // bench
          put('wood', 0.5, 0.08, 1.8, s, off, 0.55); put('wood', 0.08, 0.45, 1.8, s, off + side * 0.27, 0.9);
          for (const d of [-0.7, 0.7]) put('metal', 0.45, 0.45, 0.08, s + d, off, 0.32);
          break;
        case 1: cyl('bin', 0.28, 0.9, s, off, 0.55); cyl('metal', 0.3, 0.07, s, off, 1.04); break;
        case 2: for (let d = -3; d <= 3; d += 1.5) cyl('metal', 0.07, 0.85, s + d, side * (HALF + 0.55), 0.5); break;
        case 3: cyl('red', 0.16, 0.65, s, off, 0.42); cyl('red', 0.2, 0.09, s, off, 0.78); break;
        default: put('metal', 0.5, 1.15, 1.1, s, off, 0.68); // electrical cabinet
      }
    }
    // zebra crossings behind the stop lines
    for (const d of [-260, 250]) for (let off = -HALF + 0.7; off < HALF - 0.4; off += 1.1) {
      put('paint', 0.55, 0.012, 3.2, c.s + d, off, 0.04);
    }
  }
  buckets.forEach((list, k) => { const m = new THREE.Mesh(mergeGeometries(list), mats[k.split(':')[0]]); m.receiveShadow = true; m.castShadow = !k.startsWith('paint'); scene.add(m); });

  // billboards beside the autobahn
  const ads = [['KAFFEE PAUSE', 'Rasthof in 2 km', '#7a3b12'], ['APFELWEIN', 'aus Hessen', '#356b21'], ['HOTEL RHEINBLICK', 'Mainz · Zentrum', '#1d3d6e'], ['BÄCKEREI SCHMIDT', 'frisch seit 1952', '#8c1f2b']]
    .map(([a, b, bg]) => new THREE.MeshStandardMaterial({ map: textSign([a, b], bg, '#fff6de', 768, 320), roughness: 0.6 }));
  let n = 0;
  for (let s = 120; s < LEN; s += 390) {
    if (cityAt(s) || cities.some((c) => circDist(s, c.s) < c.r + 200)) continue;
    const p = at(s, HALF + 17), r = nearRoad(p.x, p.z);
    if (onBranch(p.x, p.z, 8) || (r && Math.abs(r.lat) < HALF + 8)) continue;
    const g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.rotation.y = p.h + Math.PI - 0.25;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.75), ads[n++ % ads.length]); board.position.y = 5.2; g.add(board);
    for (const x of [-3, 3]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 5, 8), mats.metal); post.position.set(x, 2.4, -0.15); post.castShadow = true; g.add(post); }
    scene.add(g);
  }
}
