import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
const pick = (list, i) => list[Math.abs(i) % list.length];
function part(geo, color, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo; g.deleteAttribute('uv');
  g.scale(sx, sy, sz); g.translate(x, y, z);
  const c = new THREE.Color(color), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const capsule = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10);
const ball = (r) => new THREE.SphereGeometry(r, 14, 10);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

/* A person facing +x. children[0] and [1] are the legs, hinged at the hip. */
export function makePerson(i, luggage) {
  const skin = pick([0xf0c4a0, 0xd9a47c, 0xb57a52, 0x7d4f35, 0xeab793], i * 3);
  const shirt = pick([0xb3261e, 0x1f4e8c, 0x22262c, 0xd8d5cd, 0x5a6b47, 0xd98a1f, 0x6b3f7a, 0x13756b], i);
  const pants = pick([0x26303f, 0x3b3f46, 0x4a4038, 0x1c2430, 0x8b8272], i * 5 + 1);
  const hair = pick([0x2a1c12, 0x6b4423, 0x111111, 0xc9a45a, 0x8d8d8d], i * 7 + 2);
  const g = new THREE.Group();
  for (const z of [-0.11, 0.11]) {
    const leg = new THREE.Mesh(mergeGeometries([part(capsule(0.085, 0.66), pants, 0, -0.4), part(box(0.27, 0.1, 0.13), 0x17120e, 0.06, -0.82)]), mat);
    leg.position.set(0, 0.88, z); leg.castShadow = true; g.add(leg);
  }
  const bits = [
    part(capsule(0.19, 0.34), shirt, 0, 1.19, 0, 0.72, 1, 1.05), part(capsule(0.15, 0.04), pants, 0, 0.9, 0, 0.75, 1, 1.1),
    part(new THREE.CylinderGeometry(0.055, 0.065, 0.1, 8), skin, 0, 1.54), part(ball(0.125), skin, 0.005, 1.69, 0, 0.95, 1.12, 0.92),
    part(ball(0.135), hair, -0.025, 1.74, 0, 1, 0.95, 1), part(ball(0.025), skin, 0.12, 1.68),
    part(ball(0.015), 0x1a1410, 0.112, 1.715, -0.042), part(ball(0.015), 0x1a1410, 0.112, 1.715, 0.042),
    part(box(0.02, 0.014, 0.06), 0x8a4a42, 0.114, 1.64, 0),
  ];
  if (i % 3 === 0) bits.push(part(capsule(0.11, 0.22), hair, -0.08, 1.6, 0, 0.7, 1, 1.15)); // long hair
  for (const z of [-0.26, 0.26]) bits.push(part(capsule(0.055, 0.5), shirt, 0, 1.13, z), part(ball(0.052), skin, 0, 0.8, z));
  if (i % 4 === 1) bits.push(part(box(0.18, 0.42, 0.3), pick([0x1c1c1c, 0x7a1f1f, 0x1d3d2a], i), -0.23, 1.2, 0));
  if (luggage && i % 2 === 0) {
    const c = pick([0x8a1c1c, 0x123a66, 0x2b2b2b, 0xc78a12], i);
    bits.push(part(box(0.24, 0.55, 0.36), c, 0.02, 0.37, 0.52), part(box(0.03, 0.3, 0.03), 0x999999, -0.06, 0.78, 0.44), part(box(0.03, 0.3, 0.03), 0x999999, -0.06, 0.78, 0.6), part(box(0.05, 0.03, 0.2), 0x222222, -0.06, 0.93, 0.52));
  }
  const body = new THREE.Mesh(mergeGeometries(bits), mat); body.castShadow = true; g.add(body);
  g.scale.setScalar(0.93 + (i % 5) * 0.03);
  return g;
}
