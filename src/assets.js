import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

/* Photo textures and skies from Poly Haven (CC0). If they cannot be loaded
   (for example when the file is opened on its own) the drawn ones stay. */
const BASE = 'assets/';
const loader = new THREE.TextureLoader();
const cache = new Map();
const load = (file) => {
  if (!cache.has(file)) cache.set(file, new Promise((res, rej) => loader.load(BASE + file, res, undefined, rej)));
  return cache.get(file);
};
async function tex(name, kind, repeat) {
  const t = (await load(`${name}_${kind}.jpg`)).clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8;
  if (kind === 'col') t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true; return t;
}
/* material.userData.pbr = { name, repeat, color, only: ['nor','rgh'] } */
export function applyTextures(scene) {
  const seen = new Set();
  scene.traverse((o) => {
    const m = o.material;
    if (!m || seen.has(m)) return; seen.add(m);
    const d = m.userData.pbr;
    if (d) {
      const kinds = d.only || ['col', 'nor', 'rgh'], rep = d.repeat || [1, 1];
      Promise.all(kinds.map((k) => tex(d.name, k, rep))).then((list) => {
        list.forEach((t, i) => { m[{ col: 'map', nor: 'normalMap', rgh: 'roughnessMap' }[kinds[i]]] = t; });
        if (d.color !== undefined) m.color.setHex(d.color);
        if (kinds.includes('rgh') && d.rough !== undefined) m.roughness = d.rough;
        m.needsUpdate = true;
      }).catch(() => {});
    }
    // building fronts repaint themselves over a photo of the wall
    if (m.userData.wall) load(`${m.userData.wall}_col.jpg`).then((t) => { m.userData.repaint(t.image); m.map.needsUpdate = true; }).catch(() => {});
  });
}

const half = THREE.DataUtils.fromHalfFloat;
function analyse(hdr) {
  const { data, width, height } = hdr.image;
  let best = 0, bx = 0, by = 0; const horizon = [0, 0, 0]; let n = 0;
  for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) {
    const i = (y * width + x) * 4, r = half(data[i]), g = half(data[i + 1]), b = half(data[i + 2]), l = r + g + b;
    if (y < height / 2 && l > best) { best = l; bx = x; by = y; }
    if (y > height * 0.46 && y < height * 0.495) { horizon[0] += r; horizon[1] += g; horizon[2] += b; n++; }
  }
  const el = Math.max(0.3, (0.5 - by / height) * Math.PI), az = (bx / width - 0.5) * Math.PI * 2;
  return {
    sun: new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)),
    horizon: new THREE.Color(horizon[0] / n, horizon[1] / n, horizon[2] / n),
  };
}
export function makePhotoSky(renderer) {
  const pm = new THREE.PMREMGenerator(renderer), skies = new Map();
  return (name) => {
    if (!skies.has(name)) {
      const bg = load(`sky_${name}.jpg`).then((t) => { t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; return t; });
      const hdr = new Promise((res, rej) => new HDRLoader().load(`${BASE}sky_${name}.hdr`, res, undefined, rej));
      skies.set(name, Promise.all([bg, hdr]).then(([background, h]) => {
        h.mapping = THREE.EquirectangularReflectionMapping;
        const info = analyse(h);
        // the sun disc is so bright that it overflows the reflection filter: cap it, the sun light replaces it
        const d = h.image.data, cap = THREE.DataUtils.toHalfFloat(12);
        for (let i = 0; i < d.length; i++) if (!(half(d[i]) <= 12)) d[i] = cap;
        h.needsUpdate = true;
        const out = { background, env: pm.fromEquirectangular(h).texture, ...info };
        h.dispose(); return out;
      }));
    }
    return skies.get(name);
  };
}
