import * as THREE from 'three';
import { branches, village, addSolid, textSign } from './world.js';

/* filling station beside the country road in Rüsselsheim */
export function buildStation(scene) {
  const road = branches[0];
  let best = 0;
  road.pts.forEach((p, i) => { if (Math.hypot(p.x - village.x - 230, p.z - village.z) < Math.hypot(road.pts[best].x - village.x - 230, road.pts[best].z - village.z)) best = i; });
  const p = road.pts[best], h = Math.atan2(p.tx, p.tz);
  const g = new THREE.Group(); g.name = 'station'; g.position.set(p.x, 0, p.z); g.rotation.y = h; scene.add(g);
  const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });
  const add = (w, height, d, x, y, z, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, height, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  const side = -1; // local -x is to the right of the branch direction
  add(13, 0.1, 34, side * 11, 0.07, 0, M(0x55565a, { roughness: 0.85 }));
  const white = M(0xf0f0ee), red = M(0xc8231c, { roughness: 0.35 }), dark = M(0x2a2d31);
  add(10, 0.5, 20, side * 11, 5.2, 0, white); add(10.1, 0.18, 20.1, side * 11, 5.0, 0, red);
  const lamp = M(0xffffff, { emissive: 0xfff3da, emissiveIntensity: 0.9 });
  for (const z of [-6, 0, 6]) add(6, 0.04, 0.5, side * 11, 4.9, z, lamp);
  const toWorld = (x, z) => ({ x: p.x + Math.cos(h) * x + Math.sin(h) * z, z: p.z - Math.sin(h) * x + Math.cos(h) * z });
  for (const z of [-7, 7]) {
    add(0.35, 5, 0.35, side * 12.5, 2.5, z, white);
    add(1, 0.2, 3, side * 12.5, 0.2, z, M(0xbab7b0));
    add(0.7, 1.7, 0.9, side * 12.5, 1.15, z, red); add(0.72, 0.4, 0.6, side * 12.5, 1.55, z, dark);
    add(0.05, 1, 0.05, side * 12.5 - side * 0.42, 1.1, z + 0.3, dark);
    addSolid({ ...toWorld(side * 12.5, z), hw: 0.5, hd: 1.5, a: h });
  }
  add(6, 3.6, 10, side * 22, 1.8, 0, white); add(0.1, 2, 8, side * 18.95, 1.4, 0, M(0x8fb4c8, { roughness: 0.05, metalness: 0.5, emissive: 0x223344 }));
  addSolid({ ...toWorld(side * 22, 0), hw: 3, hd: 5, a: h });
  const price = textSign(['TANKSTELLE', 'Diesel 1,69⁹'], '#c8231c', '#fff', 512, 384);
  for (const dir of [1, -1]) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(3, 2.25), new THREE.MeshBasicMaterial({ map: price }));
    s.position.set(side * 7, 5.2, -19 + dir * 0.04); s.rotation.y = dir > 0 ? 0 : Math.PI; g.add(s);
  }
  add(0.25, 4.2, 0.25, side * 7, 2.1, -19, dark);
  const bay = toWorld(side * 8.5, 0);
  return { x: bay.x, z: bay.z, radius: 13 };
}
