import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { textSign } from './world.js';

const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });
function box(g, mat, w, h, d, x, y, z, round = 0) {
  const geo = round ? new RoundedBoxGeometry(w, h, d, 3, round) : new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m;
}

/* Local axes: +z forward, +x is the driver's LEFT, doors are on -x. Length 13 m. */
export function makeBus() {
  const bus = new THREE.Group();
  const ext = new THREE.Group(), cab = new THREE.Group();
  bus.add(ext, cab);
  const paint = new THREE.MeshPhysicalMaterial({ color: 0x0f8f3e, roughness: 0.32, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.08 });
  const dark = M(0x15171a, { roughness: 0.5 });
  const glass = M(0x2a3d4c, { roughness: 0.03, metalness: 0.95 });
  const chrome = M(0xcfd4da, { metalness: 0.9, roughness: 0.2 });

  // body
  box(ext, paint, 2.55, 1.35, 13, 0, 1.15, 0, 0.18);
  box(ext, glass, 2.5, 1.25, 12.7, 0, 2.42, -0.05, 0.12);
  box(ext, paint, 2.55, 0.55, 13, 0, 3.28, 0, 0.22);
  for (let z = -5.2; z <= 4; z += 1.55) box(ext, dark, 2.54, 1.22, 0.09, 0, 2.42, z);
  box(ext, paint, 2.54, 1.25, 0.5, 0, 2.42, -6.2);
  box(ext, M(0xffffff), 1.6, 0.35, 5, 0, 3.66, -1, 0.12);
  const logoMat = new THREE.MeshStandardMaterial({ map: textSign(['HESSEN LINER'], '#17a34a', '#ffffff', 1024, 160), roughness: 0.3 });
  for (const side of [1, -1]) {
    const l = new THREE.Mesh(new THREE.PlaneGeometry(6, 0.9), logoMat);
    l.position.set(side * 1.282, 1.3, -0.6); l.rotation.y = (side * Math.PI) / 2; ext.add(l);
  }
  const wheels = [];
  const tyre = new THREE.CylinderGeometry(0.53, 0.53, 0.4, 20); tyre.rotateZ(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(0.3, 0.3, 0.42, 8); rim.rotateZ(Math.PI / 2);
  for (const z of [3.9, -2.8, -4.2]) for (const x of [1.1, -1.1]) {
    const pivot = new THREE.Group(); pivot.position.set(x, 0.53, z);
    const spin = new THREE.Group();
    spin.add(new THREE.Mesh(tyre, M(0x0c0c0c, { roughness: 0.95 })), new THREE.Mesh(rim, chrome));
    pivot.add(spin); ext.add(pivot); wheels.push({ pivot, spin, front: z > 0 });
  }
  // lights
  const lampM = M(0xdddddd, { emissive: 0xfff2d0, emissiveIntensity: 0.3 });
  const tailM = M(0x550000, { emissive: 0xff1100, emissiveIntensity: 0.3 });
  const blinkL = M(0x553300, { emissive: 0xff9900, emissiveIntensity: 0 });
  const blinkR = blinkL.clone();
  for (const s of [1, -1]) {
    box(ext, lampM, 0.5, 0.16, 0.05, s * 0.85, 0.8, 6.51);
    box(ext, tailM, 0.3, 0.4, 0.05, s * 0.95, 1.1, -6.51);
    const bm = s > 0 ? blinkL : blinkR;
    box(ext, bm, 0.18, 0.16, 0.1, s * 1.2, 0.8, 6.46);
    box(ext, bm, 0.18, 0.16, 0.1, s * 1.2, 1.55, -6.47);
    box(ext, bm, 0.05, 0.12, 0.3, s * 1.28, 0.9, 1.2);
    box(ext, dark, 0.09, 0.09, 0.8, s * 1.42, 3.0, 6.55);
    box(ext, dark, 0.14, 0.55, 0.28, s * 1.5, 2.75, 6.9, 0.05);
  }
  const headlights = [];
  for (const s of [0.8, -0.8]) {
    const l = new THREE.SpotLight(0xfff0d0, 0, 90, 0.5, 0.6, 1.2);
    l.position.set(s, 1, 6.6); l.target.position.set(s * 1.3, 0, 30); bus.add(l, l.target); headlights.push(l);
  }
  // doors (front and middle) slide out and back
  const doors = [];
  for (const z of [5.35, -1.1]) {
    const d = new THREE.Group(); d.position.set(-1.285, 1.55, z);
    box(d, dark, 0.04, 2.35, 1.15, 0, 0, 0); box(d, glass, 0.05, 1.9, 0.9, -0.005, 0.1, 0);
    ext.add(d); doors.push(d);
  }
  const destCanvas = document.createElement('canvas'); destCanvas.width = 512; destCanvas.height = 96;
  const destTex = new THREE.CanvasTexture(destCanvas); destTex.colorSpace = THREE.SRGBColorSpace;
  const dest = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.36), new THREE.MeshBasicMaterial({ map: destTex }));
  dest.position.set(0, 3.28, 6.512); ext.add(dest);

  /* ---------- cockpit ---------- */
  const plastic = M(0x24272c, { roughness: 0.75 });
  const soft = M(0x15161a, { roughness: 0.95 });
  const trim = M(0x3a3f47, { roughness: 0.6 });
  box(cab, soft, 2.5, 0.08, 12.6, 0, 0.98, -0.1); // floor
  box(cab, trim, 2.5, 0.08, 12.6, 0, 3.32, -0.1); // ceiling
  box(cab, plastic, 2.5, 0.75, 0.55, 0, 1.45, 6.15, 0.1); // dashboard
  box(cab, soft, 0.95, 0.16, 0.5, 0.62, 1.86, 6.0, 0.07); // instrument hood
  box(cab, plastic, 0.32, 0.5, 1.1, 1.08, 1.55, 5.35, 0.06); // side console
  for (let i = 0; i < 8; i++) box(cab, M(i % 3 ? 0x666c74 : 0xbb3322), 0.06, 0.03, 0.08, 1.0 + (i % 2) * 0.12, 1.82, 5.0 + Math.floor(i / 2) * 0.2);
  // pillars and window frames
  for (const s of [1, -1]) {
    const p = box(cab, dark, 0.1, 1.75, 0.12, s * 1.22, 2.55, 6.42); p.rotation.x = -0.05;
    for (let z = 4; z >= -5.6; z -= 1.55) box(cab, trim, 0.08, 1.45, 0.12, s * 1.23, 2.5, z);
    box(cab, plastic, 0.1, 0.75, 12.4, s * 1.22, 1.4, -0.3);
    box(cab, plastic, 0.12, 0.28, 12.4, s * 1.2, 3.16, -0.1);
    box(cab, trim, 0.4, 0.07, 9.5, s * 1.03, 2.98, -1.2); // luggage rack
  }
  box(cab, dark, 2.5, 0.22, 0.1, 0, 3.28, 6.4);
  // steering wheel
  const wheelMount = new THREE.Group(); wheelMount.position.set(0.62, 1.78, 5.52); wheelMount.rotation.x = 0.95;
  const steering = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.028, 10, 40), M(0x0b0b0d, { roughness: 0.5 }));
  steering.add(ring);
  for (const a of [Math.PI / 2 * 0, Math.PI, -Math.PI / 2]) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.05, 0.025), plastic);
    sp.position.set(Math.cos(a) * 0.135, Math.sin(a) * 0.135, 0); sp.rotation.z = a; steering.add(sp);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 20), plastic); hub.rotation.x = Math.PI / 2; steering.add(hub);
  wheelMount.add(steering); cab.add(wheelMount);
  // live instrument cluster
  const dashCanvas = document.createElement('canvas'); dashCanvas.width = 768; dashCanvas.height = 256;
  const dashTex = new THREE.CanvasTexture(dashCanvas); dashTex.colorSpace = THREE.SRGBColorSpace; dashTex.anisotropy = 8;
  const cluster = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.26), new THREE.MeshBasicMaterial({ map: dashTex, toneMapped: false }));
  cluster.position.set(0.62, 2.025, 5.72); cluster.rotation.set(-0.22, Math.PI, 0, 'YXZ'); cluster.rotation.x = 0.22; cab.add(cluster);
  // seats
  const fabric = M(0x1d4e89, { roughness: 0.95 });
  const seats = [];
  for (let z = 3.0; z >= -5.6; z -= 0.95) for (const x of [0.92, 0.45, -0.45, -0.92]) {
    if (z < 0 && z > -2 && x < 0) continue;
    box(cab, fabric, 0.43, 0.12, 0.45, x, 1.42, z, 0.04);
    box(cab, fabric, 0.43, 0.75, 0.12, x, 1.85, z - 0.24, 0.05);
    seats.push([x, 1.45, z]);
  }
  // passengers (hidden until they board)
  const skin = [0xf1c7a5, 0xc68a63, 0x8d5a3b].map((c) => M(c));
  const shirts = [0xc0392b, 0x2c3e50, 0xe2b93b, 0x7d3c98, 0xecf0f1, 0x117a65].map((c) => M(c));
  const order = seats.map((s, i) => [Math.sin(i * 91.7) % 1, s]).sort((a, b) => a[0] - b[0]).map((a) => a[1]);
  const riders = order.map(([x, y, z], i) => {
    const g = new THREE.Group();
    box(g, shirts[i % 6], 0.36, 0.55, 0.22, 0, 0.35, -0.08, 0.08);
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), skin[i % 3]); h.position.set(0, 0.78, -0.08); g.add(h);
    g.position.set(x, y, z); g.visible = false; cab.add(g); return g;
  });
  const cabinLight = new THREE.PointLight(0xdfe8ff, 0, 7, 1.5); cabinLight.position.set(0, 3, 1); cab.add(cabinLight);
  const dashLight = new THREE.PointLight(0x9fb8ff, 0, 2, 2); dashLight.position.set(0.6, 2.3, 5.3); cab.add(dashLight);

  // windscreen wipers
  const wipers = [0.95, -0.15].map((x) => {
    const g = new THREE.Group(); g.position.set(x, 1.82, 6.5);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.025, 1.0, 0.02), dark); arm.position.y = 0.5; g.add(arm);
    g.rotation.z = 1.5; bus.add(g); return g;
  });

  function setDest(text) {
    const g = destCanvas.getContext('2d');
    g.fillStyle = '#050505'; g.fillRect(0, 0, 512, 96);
    g.fillStyle = '#ffb020'; g.font = 'bold 52px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 256, 50, 490); destTex.needsUpdate = true;
  }
  return { bus, ext, cab, wheels, doors, steering, dashCanvas, dashTex, lampM, tailM, blinkL, blinkR, headlights, riders, cabinLight, dashLight, wipers, setDest };
}

const carGlass = M(0x233240, { roughness: 0.03, metalness: 0.95 });
const tyreM = M(0x0c0c0c, { roughness: 0.9 }), rimM = M(0xd5d9de, { metalness: 1, roughness: 0.18 });
function profile(pts, width, mat) {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (const p of pts.slice(1)) p.length === 4 ? shape.quadraticCurveTo(p[0], p[1], p[2], p[3]) : shape.lineTo(p[0], p[1]);
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - 0.2, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.08, bevelSegments: 4, curveSegments: 10 });
  g.rotateY(-Math.PI / 2); g.translate((width - 0.2) / 2, 0, 0);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
}
export function makeCar(color) {
  const g = new THREE.Group();
  const truck = color === null;
  const paint = new THREE.MeshPhysicalMaterial({ color: truck ? 0xd9dde2 : color, roughness: 0.35, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.06 });
  if (truck) {
    box(g, paint, 2.45, 2.7, 6.5, 0, 2.35, -1.2, 0.08);
    box(g, M(0x2458a8, { metalness: 0.4, roughness: 0.3 }), 2.4, 2.3, 2.1, 0, 1.75, 3.3, 0.3);
    box(g, carGlass, 2.2, 0.8, 0.05, 0, 2.35, 4.37);
    box(g, M(0x222428), 2.3, 0.3, 8.6, 0, 0.85, -0.2);
  } else {
    // side profile: [z, y] with optional curve control points
    g.add(profile([[-2.2, 0.42], [2.15, 0.42], [2.32, 0.55, 2.2, 0.82], [2.05, 0.98, 1.05, 1.05], [-1.75, 1.08], [-2.3, 1.02, -2.25, 0.7], [-2.2, 0.42]], 1.86, paint));
    g.add(profile([[1.1, 1.0], [0.25, 1.52, -0.3, 1.54], [-1.05, 1.56, -1.7, 1.05], [1.1, 1.0]], 1.66, carGlass));
    box(g, paint, 1.52, 0.07, 1.0, 0, 1.56, -0.45, 0.03);
    for (const x of [0.99, -0.99]) box(g, paint, 0.14, 0.13, 0.22, x, 1.12, 0.95, 0.05);
  }
  const r = truck ? 0.52 : 0.35;
  const wg = new THREE.CylinderGeometry(r, r, 0.28, 24); wg.rotateZ(Math.PI / 2);
  const rg = new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.3, 10); rg.rotateZ(Math.PI / 2);
  for (const z of truck ? [3.2, -2.4, -3.7] : [1.45, -1.45]) for (const x of [1, -1]) {
    for (const [geo, mat] of [[wg, tyreM], [rg, rimM]]) {
      const w = new THREE.Mesh(geo, mat); w.position.set(x * (truck ? 1.1 : 0.86), r, z); g.add(w);
    }
  }
  const head = M(0xffffff, { emissive: 0xfff4d8, emissiveIntensity: 0.4 });
  const tail = M(0x550000, { emissive: 0xff1100, emissiveIntensity: 0.3 });
  const L = truck ? [4.37, -4.47] : [2.33, -2.31];
  for (const x of [0.6, -0.6]) { box(g, head, 0.34, 0.12, 0.04, x, 0.76, L[0]); box(g, tail, 0.34, 0.12, 0.04, x, 0.86, L[1]); }
  return { g, tail, head, len: truck ? 9 : 4.6 };
}
