import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/* warm, contrasty camera look with a soft vignette */
const Grade = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 v;
void main(){
  vec3 c = texture2D(tDiffuse, v).rgb;
  vec2 px = 1./vec2(textureSize(tDiffuse, 0));
  vec3 blur = (texture2D(tDiffuse, v+vec2(px.x,0.)).rgb + texture2D(tDiffuse, v-vec2(px.x,0.)).rgb + texture2D(tDiffuse, v+vec2(0.,px.y)).rgb + texture2D(tDiffuse, v-vec2(0.,px.y)).rgb)*.25;
  c += (c - blur)*.3;
  float l = dot(c, vec3(.299,.587,.114));
  c = mix(vec3(l), c, 1.18);
  c = (c - .5)*1.07 + .5;
  c *= mix(vec3(.97,.99,1.04), vec3(1.04,1.01,.96), smoothstep(.1,.8,l));
  vec2 q = v - .5; c *= 1. - dot(q,q)*.38;
  gl_FragColor = vec4(c, 1.);
}`,
};

/* sky with clouds, sun disc and stars */
export const skyU = {
  top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() }, sunColor: { value: new THREE.Color() },
  sunDir: { value: new THREE.Vector3(0, 1, 0) }, cover: { value: 0.45 }, night: { value: 0 }, time: { value: 0 },
};
export function makeSky() {
  return new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 24), new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `
uniform vec3 top, bottom, sunColor, sunDir; uniform float cover, night, time; varying vec3 d;
float hash(vec2 p){ p = fract(p*vec2(123.34,345.45)); p += dot(p,p+34.345); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p=p*2.03+7.1; a*=.5; } return v; }
void main(){
  vec3 n = normalize(d); float h = max(n.y, 0.);
  vec3 c = mix(bottom, top, pow(h, .55));
  float s = max(dot(n, sunDir), 0.);
  c += sunColor * (pow(s, 900.)*12. + pow(s, 12.)*.25) * (1. - cover*.8);
  vec2 sp = n.xz/(n.y+.3)*220.;
  c += vec3(step(.997, hash(floor(sp)))) * night * smoothstep(.05,.3,n.y) * (1.-cover) * 1.5;
  if(n.y > 0.){
    vec2 p = n.xz/(n.y+.12)*1.4 + time*.006;
    float k = fbm(p), m = smoothstep(1.-cover-.12, 1.-cover+.25, k + .08);
    vec3 cl = mix(bottom*1.15 + sunColor*.25*(1.-night), bottom*.6, smoothstep(.5,.85,fbm(p*1.7+3.)));
    c = mix(c, cl, m * smoothstep(0., .15, n.y));
  }
  gl_FragColor = vec4(c, 1.);
}`,
  }));
}

/* reflections: the sky plus a ground disc baked into an environment map */
export function makeEnv(renderer) {
  const pm = new THREE.PMREMGenerator(renderer), sc = new THREE.Scene();
  const sky = makeSky(); sky.scale.setScalar(0.01); sc.add(sky);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(48, 32), new THREE.MeshBasicMaterial({ color: 0x333a30 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -2; sc.add(ground);
  let rt;
  return (groundColor) => {
    ground.material.color.copy(groundColor);
    const next = pm.fromScene(sc, 0.02); rt?.dispose(); rt = next; return rt.texture;
  };
}

export function makeComposer(renderer, scene, camera) {
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.5, 1.1);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  composer.addPass(new ShaderPass(Grade));
  return { composer, bloom };
}

/* tiling normal map from random height noise */
export function normalMap(size, dots, radius, strength, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, size, size);
  for (let i = 0; i < dots; i++) {
    const v = Math.random() * 255 | 0, x = Math.random() * size, y = Math.random() * size, r = radius * (0.5 + Math.random());
    g.fillStyle = `rgba(${v},${v},${v},.7)`;
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) { g.beginPath(); g.arc(x + ox, y + oy, r, 0, 7); g.fill(); }
  }
  const src = g.getImageData(0, 0, size, size).data, out = g.createImageData(size, size);
  const at = (x, y) => src[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const nx = (at(x - 1, y) - at(x + 1, y)) * strength, ny = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(nx, ny, 1), i = (y * size + x) * 4;
    out.data[i] = (nx / l * 0.5 + 0.5) * 255; out.data[i + 1] = (ny / l * 0.5 + 0.5) * 255; out.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; out.data[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeatX, repeatY); t.anisotropy = 8;
  return t;
}

/* lumpy foliage */
export function crownGeometry() {
  const blob = (r, x, y, z) => {
    let g = new THREE.IcosahedronGeometry(r, 2); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + 0.22 * Math.sin(p.getX(i) * 5.1 + p.getY(i) * 3.3) * Math.cos(p.getZ(i) * 4.7 + p.getY(i) * 2.1);
      p.setXYZ(i, p.getX(i) * k + x, p.getY(i) * k + y, p.getZ(i) * k + z);
    }
    g.computeVertexNormals(); return g;
  };
  return mergeGeometries([blob(2.1, 0, 4.6, 0), blob(1.5, 1.3, 3.8, 0.4), blob(1.5, -1.1, 4.1, -0.8), blob(1.4, -0.2, 6.2, 0.5), blob(1.2, 0.1, 3.6, 1.4)]);
}
export function pineGeometry() {
  return mergeGeometries([[2.5, 3, 3.2], [2, 2.8, 4.9], [1.5, 2.6, 6.5], [0.9, 2.2, 8]].map(([r, h, y]) => {
    const g = new THREE.ConeGeometry(r, h, 11); g.translate(0, y, 0); return g;
  }));
}
export function grassTuft() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  for (let i = 0; i < 70; i++) {
    const x = 14 + Math.random() * 100;
    g.strokeStyle = `hsl(${72 + Math.random() * 35},${35 + Math.random() * 20}%,${25 + Math.random() * 22}%)`; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x, 80, x + (Math.random() - 0.5) * 40, 20 + Math.random() * 70); g.stroke();
  }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const a = new THREE.PlaneGeometry(1.3, 0.7); a.translate(0, 0.3, 0);
  const b = a.clone(); b.rotateY(Math.PI / 2);
  const geo = mergeGeometries([a, b]);
  // back faces as separate triangles, so both sides are lit like the ground
  const idx = Array.from(geo.index.array), back = [];
  for (let i = 0; i < idx.length; i += 3) back.push(idx[i], idx[i + 2], idx[i + 1]);
  geo.setIndex(idx.concat(back));
  const n = geo.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return { geo, mat: new THREE.MeshStandardMaterial({ map, alphaTest: 0.35, roughness: 1, envMapIntensity: 0.35 }) };
}
