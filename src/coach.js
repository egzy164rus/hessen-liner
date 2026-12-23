import * as THREE from 'three';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o });
const GREEN = '#0f8f3e';

/* a solid made from a side profile ([z, y] points, 4 numbers = curve) */
function solid(build, width, mat, bevel = 0.09) {
  const shape = new THREE.Shape(); build(shape);
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 5, curveSegments: 24 });
  g.rotateY(-Math.PI / 2); g.translate((width - bevel * 2) / 2, 0, 0);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
}
/* drop the lid of the lower body so the saloon floor and seats show through the windows */
function openTop(geo, y) {
  const p = geo.attributes.position, keep = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), t = new THREE.Triangle();
  for (let i = 0; i < p.count; i += 3) {
    t.set(a.fromBufferAttribute(p, i), b.fromBufferAttribute(p, i + 1), c.fromBufferAttribute(p, i + 2));
    const n = t.getNormal(new THREE.Vector3());
    if (!(a.y > y && b.y > y && c.y > y && n.y > 0.9)) keep.push(i, i + 1, i + 2);
  }
  geo.setIndex(keep);
}
const ARCHES = [-4.2, -2.8, 3.9], AR = 0.64;
function skirt(s, y0, y1) {
  s.moveTo(-6.45, y0);
  for (const z of ARCHES) { const a = Math.asin((y0 - 0.53) / AR); s.lineTo(z - Math.cos(a) * AR, y0); s.absarc(z, 0.53, AR, Math.PI - a, a, true); }
  s.lineTo(6.35, y0); s.quadraticCurveTo(6.52, y0 + 0.05, 6.52, y0 + 0.3); s.lineTo(6.52, y1);
  s.lineTo(-6.5, y1); s.lineTo(-6.5, y0 + 0.2); s.quadraticCurveTo(-6.5, y0, -6.45, y0);
}

/* painted side panel: stripes, luggage hatches, lettering */
function livery(mirrored) {
  const W = 2048, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const X = (z) => ((mirrored ? -z : z) + 6.5) / 13 * W, Y = (y) => (1.75 - y) / 1.35 * H;
  const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#17a74c'); gr.addColorStop(1, '#0a6e2e'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  const swoosh = (color, y, th) => {
    g.strokeStyle = color; g.lineWidth = th; g.beginPath();
    g.moveTo(X(-6.6), Y(y + 0.75)); g.bezierCurveTo(X(-3.5), Y(y + 0.55), X(-1.5), Y(y - 0.15), X(6.6), Y(y)); g.stroke();
  };
  swoosh('#ffffff', 0.72, 22); swoosh('#b8e35a', 0.6, 10);
  g.strokeStyle = 'rgba(0,30,10,.55)'; g.lineWidth = 2;
  for (let z = -1.9; z < 2.7; z += 1.15) {
    g.strokeRect(X(z) - (mirrored ? 1.12 / 13 * W : 0), Y(1.22), 1.12 / 13 * W, Y(0.5) - Y(1.22));
    g.fillStyle = '#0b3d1c'; g.fillRect(X(z + 0.56) - 14, Y(1.14), 28, 7);
  }
  g.beginPath(); g.moveTo(0, Y(1.68)); g.lineTo(W, Y(1.68)); g.stroke();
  g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'italic bold 74px Arial'; g.fillText('HESSEN LINER', X(2.1), Y(1.44));
  g.font = 'bold 24px Arial'; g.fillText('www.hessen-liner.de', X(-3.5), Y(1.55));
  g.fillStyle = '#ffa31a'; for (let z = -5.6; z < 6; z += 1.9) g.fillRect(X(z), Y(0.99), 22, 10);
  g.fillStyle = '#d7dbe0'; g.beginPath(); g.arc(X(1.9), Y(0.85), 15, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
  return t;
}
function plate(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 56;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 56);
  g.fillStyle = '#103f91'; g.fillRect(0, 0, 30, 56); g.fillStyle = '#fff'; g.font = 'bold 20px Arial'; g.fillText('D', 8, 46);
  g.fillStyle = '#111'; g.font = 'bold 38px Arial'; g.textAlign = 'center'; g.fillText(text, 143, 42);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.115), new THREE.MeshStandardMaterial({ map: t, roughness: 0.3 }));
}

export function buildCoach(ext, box) {
  const paint = new THREE.MeshPhysicalMaterial({ color: GREEN, roughness: 0.3, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.05 });
  const silver = new THREE.MeshPhysicalMaterial({ color: 0xe4e8ec, roughness: 0.25, metalness: 0.6, clearcoat: 1 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x30424f, roughness: 0.02, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.2, transparent: true, opacity: 0.52, depthWrite: false });
  const black = std(0x0d0e10, { roughness: 0.35, metalness: 0.2 });
  const rubber = std(0x0b0b0b, { roughness: 0.95 });
  const chrome = std(0xdde2e8, { metalness: 1, roughness: 0.12 });

  const body = solid((s) => skirt(s, 0.42, 1.75), 2.55, paint);
  openTop(body.geometry, 1.7);
  ext.add(body);
  // side artwork over the body, with the same wheel arches
  for (const side of [1, -1]) {
    const s = new THREE.Shape(); skirt(s, 0.44, 1.73);
    const g = new THREE.ShapeGeometry(s, 24), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, ((side < 0 ? p.getX(i) : -p.getX(i)) + 6.5) / 13, (p.getY(i) - 0.4) / 1.35);
    g.rotateY(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ map: livery(side > 0), roughness: 0.3, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide }));
    m.position.x = side * 1.279; ext.add(m);
  }
  // glasshouse with a raked, curved windscreen
  ext.add(solid((s) => { s.moveTo(-6.42, 1.72); s.lineTo(6.5, 1.72); s.quadraticCurveTo(6.55, 2.55, 6.12, 3.28); s.lineTo(-6.35, 3.28); s.quadraticCurveTo(-6.5, 2.6, -6.42, 1.72); }, 2.51, glass, 0.12));
  // domed roof
  ext.add(solid((s) => { s.moveTo(-6.44, 3.2); s.lineTo(6.16, 3.2); s.quadraticCurveTo(6.1, 3.6, 5.3, 3.66); s.lineTo(-5.9, 3.7); s.quadraticCurveTo(-6.46, 3.68, -6.44, 3.2); }, 2.55, silver, 0.18));
  for (const side of [1, -1]) {
    // window pillars, belt line and the swept rear pillar
    for (let z = -4.3; z <= 4.3; z += 1.45) box(ext, black, 0.03, 1.5, 0.09, side * 1.262, 2.48, z);
    box(ext, chrome, 0.03, 0.045, 12.7, side * 1.282, 1.75, -0.05);
    box(ext, black, 0.03, 0.09, 12.4, side * 1.265, 3.2, -0.1);
    const sweep = solid((s) => { s.moveTo(-6.46, 1.7); s.lineTo(-4.3, 1.7); s.quadraticCurveTo(-5.4, 2.2, -5.7, 3.25); s.lineTo(-6.4, 3.25); s.lineTo(-6.46, 1.7); }, 0.05, paint, 0.015);
    sweep.position.x = side * 1.268; ext.add(sweep);
    // wheel arch trims
    for (const z of ARCHES) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(AR + 0.02, 0.045, 8, 32, Math.PI), black);
      t.position.set(side * 1.27, 0.53, z); t.rotation.y = Math.PI / 2; ext.add(t);
      box(ext, rubber, 0.04, 0.5, 0.05, side * 1.1, 0.42, z - 0.66);
    }
  }
  // roof: air conditioning, hatches, antenna
  box(ext, silver, 1.85, 0.24, 3.6, 0, 3.8, -1.2, 0.1);
  for (let z = -2.6; z <= 0.3; z += 0.22) box(ext, black, 1.4, 0.02, 0.08, 0, 3.925, z);
  for (const z of [2.6, -4.4]) box(ext, silver, 0.8, 0.08, 0.8, 0, 3.72, z, 0.03);
  box(ext, black, 0.02, 0.35, 0.02, 0.7, 3.85, 4.8);
  // nose: bumper, grille, lamp clusters, badge, plate
  box(ext, black, 2.5, 0.3, 0.14, 0, 0.55, 6.47, 0.06);
  box(ext, black, 1.15, 0.3, 0.05, 0, 0.95, 6.52, 0.02);
  for (let y = 0.86; y <= 1.05; y += 0.065) box(ext, chrome, 1.05, 0.015, 0.02, 0, y, 6.55);
  const badge = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.018, 8, 32), chrome); badge.position.set(0, 1.33, 6.53); ext.add(badge);
  box(ext, chrome, 0.22, 0.025, 0.02, 0, 1.33, 6.53);
  box(ext, chrome, 2.36, 0.035, 0.03, 0, 1.6, 6.525);
  for (const s of [1, -1]) {
    box(ext, black, 0.66, 0.3, 0.05, s * 0.9, 0.95, 6.51, 0.02);
    for (const x of [0.74, 1.0]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.015, 8, 24), chrome); ring.position.set(s * x, 0.93, 6.56); ext.add(ring);
    }
    // wipers parked on the windscreen
    const w = box(ext, black, 0.95, 0.025, 0.025, s * 0.55, 1.86, 6.57); w.rotation.z = s * 0.06;
  }
  const front = plate('F·HL 2026'); front.position.set(0, 0.62, 6.55); ext.add(front);
  const rear = plate('F·HL 2026'); rear.position.set(0, 0.98, -6.54); rear.rotation.y = Math.PI; ext.add(rear);
  // tail: engine grille, rear window frame, bumper
  box(ext, black, 1.5, 0.55, 0.04, 0, 1.38, -6.515, 0.02);
  for (let y = 1.16; y <= 1.62; y += 0.075) box(ext, silver, 1.4, 0.018, 0.02, 0, y, -6.54);
  box(ext, black, 2.5, 0.28, 0.12, 0, 0.55, -6.48, 0.05);
  box(ext, paint, 2.36, 0.4, 0.06, 0, 1.95, -6.47, 0.02);
  for (const x of [0.45, -0.45]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.18, 12), chrome); e.rotation.x = Math.PI / 2; e.position.set(x + 0.4, 0.42, -6.5); ext.add(e); }

  /* "rabbit ear" mirrors hanging in front of the windscreen */
  const mirrors = new THREE.Group(); ext.add(mirrors);
  for (const s of [1, -1]) {
    const curve = new THREE.CatmullRomCurve3([[s * 1.12, 3.4, 5.9], [s * 1.34, 3.42, 6.55], [s * 1.5, 3.15, 6.9], [s * 1.52, 2.75, 6.95]].map((p) => new THREE.Vector3(...p)));
    const arm = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.045, 8), black); arm.castShadow = true; mirrors.add(arm);
    box(mirrors, black, 0.2, 0.62, 0.24, s * 1.52, 2.52, 6.95, 0.08);
    box(mirrors, chrome, 0.15, 0.4, 0.01, s * 1.52, 2.6, 6.825);
    box(mirrors, paint, 0.22, 0.2, 0.1, s * 1.52, 2.82, 7.05, 0.05);
    box(mirrors, chrome, 0.15, 0.13, 0.01, s * 1.52, 2.3, 6.825);
  }
  return { paint, mirrors, chrome, black };
}

/* wheel with a rounded tyre and a polished alloy */
export function buildWheel(side) {
  const g = new THREE.Group();
  const rubber = std(0x0c0c0d, { roughness: 0.92 }), alloy = std(0xc9ced4, { metalness: 0.95, roughness: 0.22 }), dark = std(0x17181a, { metalness: 0.5, roughness: 0.5 });
  const prof = [[0.33, -0.19], [0.46, -0.2], [0.52, -0.15], [0.54, -0.07], [0.525, -0.05], [0.54, -0.03], [0.54, 0.03], [0.525, 0.05], [0.54, 0.07], [0.52, 0.15], [0.46, 0.2], [0.33, 0.19]];
  const tyre = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 36), rubber);
  tyre.rotation.z = Math.PI / 2; tyre.castShadow = true; g.add(tyre);
  const disc = (r, len, x, mat, seg = 32) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat); m.rotation.z = Math.PI / 2; m.position.x = side * x; g.add(m); return m; };
  disc(0.335, 0.32, 0, alloy);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.025, 10, 36), alloy); lip.rotation.y = Math.PI / 2; lip.position.x = side * 0.17; g.add(lip);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; const h = disc(0.052, 0.012, 0.163, dark, 14); h.position.y = Math.cos(a) * 0.215; h.position.z = Math.sin(a) * 0.215; }
  disc(0.12, 0.06, 0.18, alloy);
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; const n = disc(0.014, 0.03, 0.215, dark, 8); n.position.y = Math.cos(a) * 0.085; n.position.z = Math.sin(a) * 0.085; }
  disc(0.05, 0.05, 0.22, dark);
  return g;
}
