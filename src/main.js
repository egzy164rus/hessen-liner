import * as THREE from 'three';
import { buildWorld, at, wrap, path, LEN, HALF, LANE, nearRoad, hitSolid, limitAt, isAutobahn, cityAt, cities, rnd, branches, nearBranch, village, onBranch } from './world.js';
import { makeBus, makeCar } from './bus.js';
import { addScenery, blobShadow } from './extras.js';
import { addStreetDetails } from './detail.js';
import { makePerson } from './people.js';
import { applyTextures, makePhotoSky } from './assets.js';
import { buildStation } from './station.js';
import { skyU, makeSky, makeEnv, makeComposer } from './gfx.js';

const $ = (id) => document.getElementById(id);
const clamp = THREE.MathUtils.clamp;
/* ---------- screen: always landscape ---------- */
const app = $('app');
const touch = matchMedia('(pointer: coarse)').matches;
let W = innerWidth, H = innerHeight, rotated = false;
function measure() {
  rotated = touch && innerHeight > innerWidth;
  W = rotated ? innerHeight : innerWidth; H = rotated ? innerWidth : innerHeight;
  app.style.width = W + 'px'; app.style.height = H + 'px';
  app.style.transform = rotated ? `translateX(${innerWidth}px) rotate(90deg)` : 'none';
}
measure();
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
const PR = Math.min(devicePixelRatio, 2);
let quality = 'ultra';
renderer.setPixelRatio(PR); renderer.setSize(W, H);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.autoClear = false;
app.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xbfd3e6, 250, 1900);
const camera = new THREE.PerspectiveCamera(68, W / H, 0.15, 6000);

const sky = makeSky(); scene.add(sky);
const bakeEnv = makeEnv(renderer);
const photoSky = makePhotoSky(renderer);
let skyRequest = 0, photoSun = null;
const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x55503f, 1.2);
const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
sun.castShadow = true; sun.shadow.mapSize.set(Math.min(4096, renderer.capabilities.maxTextureSize), Math.min(4096, renderer.capabilities.maxTextureSize));
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 250 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
scene.add(hemi, sun, sun.target);

const world = buildWorld(scene);
const { composer, bloom } = makeComposer(renderer, scene, camera);
composer.setPixelRatio(PR); composer.setSize(W, H);
const B = makeBus(); scene.add(B.bus);
addScenery(scene);
addStreetDetails(scene);
const station = buildStation(scene);
B.bus.add(blobShadow(2.6, 13));

/* ---------- time of day & weather ---------- */
const TIMES = [
  { n: 'День', top: 0x4a86d0, bot: 0xc4d8ea, sun: 2.6, sc: 0xfff0d8, hemi: 1.3, night: 0, dir: [40, 90, 30] },
  { n: 'Закат', top: 0x33406e, bot: 0xf0a267, sun: 1.8, sc: 0xffab63, hemi: 0.75, night: 0.45, dir: [90, 25, 20] },
  { n: 'Ночь', top: 0x02040c, bot: 0x121a30, sun: 0.18, sc: 0x8fa8ff, hemi: 0.22, night: 1, dir: [-30, 80, -20] },
  { n: 'Утро', top: 0x6488b8, bot: 0xe8cdb8, sun: 1.6, sc: 0xffd5a8, hemi: 0.95, night: 0.15, dir: [-80, 35, 30] },
];
let timeIdx = 0, rain = false;
function applyEnv() {
  const t = TIMES[timeIdx];
  skyU.top.value.setHex(t.top); skyU.bottom.value.setHex(t.bot);
  if (rain) { const g = new THREE.Color(t.night > 0.8 ? 0x0d1016 : 0x8b949e); skyU.top.value.lerp(g, 0.8); skyU.bottom.value.lerp(g, 0.7); }
  scene.fog.color.copy(skyU.bottom.value); scene.fog.far = rain ? 800 : 1900; scene.fog.near = rain ? 60 : 250;
  sun.intensity = t.sun * (rain ? 0.3 : 1) * 1.15; sun.color.setHex(t.sc); hemi.intensity = t.hemi * 0.55;
  skyU.sunColor.value.setHex(t.sc); skyU.sunDir.value.set(...t.dir).normalize();
  skyU.night.value = t.night > 0.8 ? 1 : 0; skyU.cover.value = rain ? 0.95 : 0.45;
  scene.environment = bakeEnv(new THREE.Color(0x3c4436).multiplyScalar(1 - t.night * 0.85));
  scene.environmentIntensity = 0.75;
  bloom.strength = 0.12 + t.night * 0.45; bloom.threshold = t.night > 0.8 ? 0.85 : 1.6;
  world.facades.forEach((m) => (m.emissiveIntensity = t.night));
  world.lampHead.emissiveIntensity = t.night > 0.3 ? 4 : 0;
  world.roadMat.roughness = rain ? 0.14 : 0.88; world.roadMat.metalness = rain ? 0.45 : 0; world.roadMat.normalScale.setScalar(rain ? 0.25 : 1);
  B.cabinLight.intensity = t.night > 0.8 ? 1.2 : 0; B.dashLight.intensity = t.night * 0.6;
  const name = t.night > 0.8 ? 'night' : rain ? 'overcast' : timeIdx === 0 ? 'day' : 'sunset';
  const request = ++skyRequest;
  photoSky(name).then((p) => {
    if (request !== skyRequest) return;
    scene.background = p.background; sky.visible = false;
    scene.backgroundIntensity = name === 'night' ? 0.3 : name === 'sunset' ? 0.8 : rain ? 0.75 : 1.15;
    scene.environment = p.env;
    // the sky photos were shot with very different exposures, so each needs its own strength
    scene.environmentIntensity = { day: 0.85, sunset: 0.3, overcast: 0.4, night: 0.12 }[name];
    hemi.intensity = { day: 1.15, sunset: 0.45, overcast: 0.6, night: 0.2 }[name];
    photoSun = name === 'night' ? null : p.sun;
    scene.fog.color.copy(p.horizon).multiplyScalar(name === 'night' ? 0.9 : 0.85);
  }).catch(() => { sky.visible = true; scene.background = null; photoSun = null; });
}

/* time and weather change by themselves during a shift, behind a short fade */
let autoWeather = true, weatherTimer = 150, fade = null;
const CYCLE = [0, 1, 2, 3];
function updateWeather(dt) {
  if (autoWeather) {
    weatherTimer -= dt;
    if (weatherTimer <= 0 && !fade) {
      weatherTimer = 150;
      fade = { t: 0, swapped: false, apply() {
        timeIdx = CYCLE[(CYCLE.indexOf(timeIdx) + 1) % CYCLE.length];
        rain = Math.random() < 0.25; applyEnv();
        toast(`${TIMES[timeIdx].n}${rain ? ', начинается дождь. Включите дворники' : ''}`);
        if (TIMES[timeIdx].night > 0.3 && !st.lights) setTimeout(() => toast('Темнеет: включите фары'), 3800);
      } };
    }
  }
  if (!fade) return;
  fade.t += dt;
  if (!fade.swapped && fade.t > 0.9) { fade.swapped = true; fade.apply(); }
  renderer.toneMappingExposure = Math.max(0.06, Math.abs(fade.t - 0.9) / 0.9);
  if (fade.t > 1.8) { fade = null; renderer.toneMappingExposure = 1; }
}
const rainN = 2200, rainPos = new Float32Array(rainN * 6);
const drops = Array.from({ length: rainN }, () => [Math.random() * 50 - 25, Math.random() * 18, Math.random() * 50 - 25]);
const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rainMesh = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xbfd0e0, transparent: true, opacity: 0.4 }));
rainMesh.frustumCulled = false; rainMesh.visible = false; scene.add(rainMesh);

/* ---------- state ---------- */
const startStop = world.stops[0];
let manualTickets = true;
const st = { x: 0, z: 0, h: 0, v: 0, steer: 0, aim: 0, rate: 0, throttle: 0, brake: 0, gear: 1, rpm: 600, ratio: 1, park: true, air: 9, retarder: 0, cruise: 0, door: false, doorK: 0, blink: 0, lights: 0, wipers: false, odo: 0, fuel: 96 };
function placeAt(s, off) { const p = at(s, off); Object.assign(st, { x: p.x, z: p.z, h: p.h, v: 0, steer: 0, aim: 0, rate: 0, cruise: 0 }); }
placeAt(startStop.s - 16, LANE[1]);

const SAVE = 'hessen-liner-v1';
let career = { money: 0, trips: 0, km: 0, fuel: 96, rating: 100 };
try { career = { ...career, ...JSON.parse(localStorage.getItem(SAVE) || '{}') }; } catch { /* storage blocked: play without saving */ }
const RANKS = [[0, 'Стажёр'], [5, 'Водитель'], [15, 'Опытный водитель'], [35, 'Мастер маршрута'], [70, 'Легенда автобана']];
function rankName(trips) { return RANKS.filter(([n]) => trips >= n).pop()[1]; }
function save() {
  if (!started) return;
  try {
    localStorage.setItem(SAVE, JSON.stringify({ money: Math.round(job.money), trips: career.trips + job.trips, km: career.km + st.odo / 1000, fuel: st.fuel, rating: job.rating }));
  } catch { /* ignore */ }
}
const job = { target: 0, phase: 'load', timer: 0, board: 0, alight: 0, pax: 0, money: 0, rating: 100, deadline: 0, trips: 0, waiting: 9 };
job.money = career.money; st.fuel = Math.max(15, career.fuel);
$('career').textContent = `${rankName(career.trips)} · рейсов: ${career.trips} · ${career.km.toFixed(1)} км · ${career.money} €`;
const nextName = () => world.stops[job.target].city.name;
B.setDest('FRANKFURT ZOB');

let msgT = 0;
function toast(text, bad) {
  const m = $('toast'); m.textContent = text; m.className = bad ? 'show bad' : 'show'; msgT = 3.5;
}
const cooldown = {};
function penalty(kind, pts, text, cd = 6) {
  const now = clock;
  if (cooldown[kind] && now - cooldown[kind] < cd) return;
  cooldown[kind] = now; job.rating = Math.max(0, job.rating - pts); toast(`${text}  −${pts}`, true);
}

/* ---------- audio ---------- */
let ac, engOsc, engOsc2, engGain, engFilter, noiseGain, rainGain, hornGain, muted = false, master, turbo, turboGain, rumble, wasBraking = false;
function initAudio() {
  if (ac) return;
  ac = new AudioContext(); master = ac.createGain(); master.gain.value = 0.55; master.connect(ac.destination);
  engFilter = ac.createBiquadFilter(); engFilter.type = 'lowpass'; engFilter.frequency.value = 220;
  engGain = ac.createGain(); engGain.gain.value = 0.12; engFilter.connect(engGain).connect(master);
  engOsc = ac.createOscillator(); engOsc.type = 'sawtooth'; engOsc2 = ac.createOscillator(); engOsc2.type = 'square';
  engOsc.connect(engFilter); engOsc2.connect(engFilter); engOsc.start(); engOsc2.start();
  const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const loop = (freq, type) => {
    const s = ac.createBufferSource(); s.buffer = buf; s.loop = true;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = ac.createGain(); g.gain.value = 0; s.connect(f).connect(g).connect(master); s.start(); return g;
  };
  noiseGain = loop(600, 'lowpass'); rainGain = loop(2500, 'highpass');
  turbo = ac.createOscillator(); turbo.type = 'sine'; turboGain = ac.createGain(); turboGain.gain.value = 0; turbo.connect(turboGain).connect(master); turbo.start();
  rumble = ac.createOscillator(); rumble.type = 'triangle'; const rg = ac.createGain(); rg.gain.value = 0.09; rumble.connect(rg).connect(master); rumble.start();
  hornGain = ac.createGain(); hornGain.gain.value = 0; hornGain.connect(master);
  for (const f of [311, 370]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(hornGain); o.start(); }
}
function blip(freq, dur, vol = 0.08, type = 'square') {
  if (!ac) return;
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
  o.connect(g).connect(master); o.start(); o.stop(ac.currentTime + dur);
}
function hiss(dur) {
  if (!ac) return;
  const buf = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  f.type = 'highpass'; f.frequency.value = 3000; g.gain.value = 0.18; s.buffer = buf; s.connect(f).connect(g).connect(master); s.start();
}

/* ---------- input ---------- */
const keys = {};
let view = 0, lookYaw = 0, lookPitch = 0, dragging = null, started = false, paused = false;
const actions = {
  KeyF() {
    if (Math.abs(st.v) > 0.3) return toast('Двери открываются только после остановки', true);
    st.door = !st.door; hiss(0.8); blip(880, 0.15, 0.05, 'sine');
  },
  Space() { st.park = !st.park; hiss(0.4); toast(st.park ? 'Стояночный тормоз включён' : 'Стояночный тормоз снят'); },
  KeyX() {
    if (Math.abs(st.v) > 0.3) return toast('Сначала остановитесь', true);
    st.gear = st.gear === 1 ? -1 : 1; toast(st.gear === 1 ? 'Передача D (вперёд)' : 'Передача R (задний ход)');
  },
  KeyQ() { st.blink = st.blink === 1 ? 0 : 1; },
  KeyE() { st.blink = st.blink === -1 ? 0 : -1; },
  KeyL() { st.lights = (st.lights + 1) % 2; toast(st.lights ? 'Фары включены' : 'Фары выключены'); },
  KeyK() { st.wipers = !st.wipers; },
  KeyB() { st.retarder = (st.retarder + 1) % 4; toast('Ретардер: ' + st.retarder); },
  KeyC() {
    if (st.cruise) { st.cruise = 0; toast('Круиз выключен'); } else if (st.v > 5.5) { st.cruise = st.v; toast(`Круиз ${Math.round(st.v * 3.6)} км/ч`); } else toast('Круиз работает от 20 км/ч', true);
  },
  KeyV() { view = (view + 1) % 4; lookYaw = lookPitch = 0; toast(['Вид из кабины', 'Вид сзади', 'Из салона', 'Вид сверху'][view]); },
  KeyN() { timeIdx = (timeIdx + 1) % TIMES.length; applyEnv(); toast(TIMES[timeIdx].n); },
  KeyM() { rain = !rain; applyEnv(); toast(rain ? 'Дождь. Дворники: K. Тормозной путь длиннее' : 'Прояснилось'); },
  KeyO() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.55; },
  KeyP() { paused = !paused; $('pause').hidden = !paused; },
  KeyR() {
    const n = nearRoad(st.x, st.z);
    let s = n ? n.s : path.reduce((m, p) => { const d = Math.hypot(p.x - st.x, p.z - st.z); return d < m[0] ? [d, p.s] : m; }, [1e9, 0])[1];
    const b = nearBranch(st.x, st.z), m = at(s);
    if (b && b.d < Math.hypot(m.x - st.x, m.z - st.z)) {
      const p = b.p; Object.assign(st, { x: p.x - p.tz * 2.2, z: p.z + p.tx * 2.2, h: Math.atan2(p.tx, p.tz), v: 0, steer: 0, aim: 0, rate: 0, cruise: 0 });
    } else placeAt(s, LANE[1]);
    st.park = true; penalty('tow', 5, 'Эвакуация на дорогу', 1);
  },
};
addEventListener('keydown', (e) => {
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  keys[e.code] = true;
  if (!started || e.repeat) return;
  actions[e.code]?.();
});
addEventListener('keyup', (e) => (keys[e.code] = false));
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
renderer.domElement.addEventListener('pointerdown', (e) => (dragging = [e.clientX, e.clientY, e.pointerId]));
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, (e) => { if (dragging && e.pointerId === dragging[2]) dragging = null; });
addEventListener('pointermove', (e) => {
  if (!dragging) return;
  if (e.pointerId !== dragging[2]) return;
  let dx = e.clientX - dragging[0], dy = e.clientY - dragging[1];
  if (rotated) [dx, dy] = [dy, -dx];
  lookYaw = clamp(lookYaw - dx * 0.004, -2.6, 2.6);
  lookPitch = clamp(lookPitch - dy * 0.003, -0.7, 0.6);
  dragging = [e.clientX, e.clientY, e.pointerId];
});
document.querySelectorAll('[data-k]').forEach((el) => {
  const k = el.dataset.k;
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); keys[k] = true; actions[k]?.(); el.classList.add('on'); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, () => { keys[k] = false; el.classList.remove('on'); });
});
// virtual steering wheel: turn it with a thumb, it springs back
const wheelEl = $('wheel');
const wheelInput = { id: null, last: 0 };
const angleOf = (e) => { const r = wheelEl.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2); };
wheelEl.addEventListener('pointerdown', (e) => { e.preventDefault(); wheelEl.setPointerCapture(e.pointerId); wheelInput.id = e.pointerId; wheelInput.last = angleOf(e); });
wheelEl.addEventListener('pointermove', (e) => {
  if (e.pointerId !== wheelInput.id) return;
  const a = angleOf(e); let d = a - wheelInput.last; d = Math.atan2(Math.sin(d), Math.cos(d));
  wheelInput.last = a; st.aim = clamp(st.aim + d / 3.8, -1, 1);
});
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) wheelEl.addEventListener(ev, () => (wheelInput.id = null));
addEventListener('contextmenu', (e) => e.preventDefault());

document.querySelectorAll('[data-t]').forEach((el) => (el.onclick = () => {
  manualTickets = el.dataset.t === '1';
  document.querySelectorAll('[data-t]').forEach((x) => x.classList.toggle('sel', x === el));
}));
document.querySelectorAll('[data-w]').forEach((el) => (el.onclick = () => {
  autoWeather = el.dataset.w === '1';
  document.querySelectorAll('[data-w]').forEach((x) => x.classList.toggle('sel', x === el));
}));
$('more').onclick = () => $('extra').classList.toggle('open');
document.querySelectorAll('[data-q]').forEach((el) => (el.onclick = () => {
  quality = el.dataset.q;
  document.querySelectorAll('[data-q]').forEach((x) => x.classList.toggle('sel', x === el));
  applyQuality();
}));
function applyQuality() {
  const pr = quality === 'ultra' ? PR : quality === 'high' ? Math.min(PR, 1.4) : 1;
  renderer.setPixelRatio(pr); renderer.setSize(W, H); composer.setPixelRatio(pr); composer.setSize(W, H);
  const size = Math.min(quality === 'ultra' ? 4096 : quality === 'high' ? 2048 : 1024, renderer.capabilities.maxTextureSize);
  sun.shadow.mapSize.set(size, size); sun.shadow.map?.dispose(); sun.shadow.map = null;
  scene.traverse((o) => { if (o.userData.tuft) o.visible = quality !== 'medium'; });
}
$('start').onclick = async () => {
  started = true; $('menu').hidden = true; initAudio();
  announce([['Добро пожаловать на борт', 'ru-RU']]); toast('Откройте двери кнопкой «Двери» и примите пассажиров');
  if (!touch) return;
  try { await document.documentElement.requestFullscreen(); await screen.orientation.lock('landscape'); } catch { /* not supported: the page rotates itself */ }
};
function resize() { measure(); camera.aspect = W / H; camera.updateProjectionMatrix(); renderer.setSize(W, H); composer.setSize(W, H); }
addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 250));
renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); toast('Не хватило видеопамяти. Перезагрузите и выберите качество ниже', true); msgT = 999; });

/* ---------- traffic ---------- */
const COLORS = [0xb3121b, 0x1b3f8b, 0x111111, 0xdadada, 0x8a9097, 0xf2f2f2, 0x2e6b4f, 0xd98a1f];
const cars = [];
const NC = 76;
for (let i = 0; i < NC; i++) {
  const dir = i % 2 ? 1 : -1;
  const truck = i % 9 === 3;
  const c = makeCar(truck ? null : COLORS[i % COLORS.length]);
  c.dir = dir; c.lane = truck ? 1 : (i >> 1) % 2;
  c.s = wrap(startStop.s + 90 + (i * LEN) / NC + rnd() * 40); c.v = 10;
  c.pref = truck ? 22 : 29 + rnd() * 12; c.truck = truck;
  c.g.add(blobShadow(truck ? 2.5 : 1.9, truck ? 9 : 4.6));
  scene.add(c.g); cars.push(c);
}
function updateTraffic(dt) {
  const n = nearRoad(st.x, st.z);
  const busLat = n ? n.lat : 999;
  for (const c of cars) {
    const lat = c.dir * LANE[c.lane];
    let target = Math.min(c.pref, (limitAt(c.s) / 3.6) * (c.truck ? 0.9 : 1.02));
    if (c.truck) target = Math.min(target, 23.5);
    const stopFor = (gap, vLead = 0) => {
      if (gap < 0 || gap > 120) return;
      target = Math.min(target, Math.sqrt(Math.max(0, vLead * vLead + 2 * 3 * (gap - 4))));
    };
    for (const o of cars) {
      if (o === c || o.dir !== c.dir || o.lane !== c.lane) continue;
      const gap = wrap((o.s - c.s) * c.dir);
      if (gap < 120) stopFor(gap - (o.len + c.len) / 2, o.v);
    }
    if (n && Math.abs(busLat - lat) < 2.6) {
      const gap = wrap((n.s - c.s) * c.dir);
      if (gap < 120) stopFor(gap - 6.5 - c.len / 2, Math.max(0, st.v * Math.cos(st.h - at(c.s).h) * c.dir));
    }
    for (const l of world.lights) {
      if (l.state === 'g') continue;
      const gap = wrap((l.s - c.s) * c.dir) - 3 - c.len / 2;
      if (gap > 0 && gap < 90 && (l.state !== 'y' || gap > c.v * 1.5)) stopFor(gap + 3, 0);
    }
    const acc = clamp((target - c.v) * 1.5, -8, 2.2);
    c.braking = acc < -1;
    c.v = Math.max(0, c.v + acc * dt);
    c.s = wrap(c.s + c.dir * c.v * dt);
    const p = at(c.s, lat);
    c.g.position.set(p.x, 0, p.z); c.g.rotation.y = c.dir > 0 ? p.h : p.h + Math.PI;
    c.g.visible = (p.x - st.x) ** 2 + (p.z - st.z) ** 2 < 900 * 900;
    c.tail.emissiveIntensity = c.braking || c.v < 0.5 ? 3 : 0.3 + TIMES[timeIdx].night;
    c.head.emissiveIntensity = 0.4 + TIMES[timeIdx].night * 3;
  }
}

/* local traffic on the country roads */
const local = [];
branches.filter((b) => b.country).forEach((b, bi) => {
  for (let i = 0; i < 7; i++) {
    const c = makeCar(COLORS[(i * 3 + bi) % COLORS.length]);
    Object.assign(c, { b, dir: i % 2 ? 1 : -1, t: ((i + 0.5) / 7) * b.len, v: 0 });
    c.g.add(blobShadow(1.9, 4.6)); scene.add(c.g); local.push(c);
  }
});
function updateLocal(dt) {
  for (const c of local) {
    const n = c.b.pts.length - 1, f = clamp((c.t / c.b.len) * n, 0, n - 1e-3), i = Math.floor(f), k = f - i;
    const a = c.b.pts[i], q = c.b.pts[i + 1], off = c.dir * 2.2;
    const x = a.x + (q.x - a.x) * k - a.tz * off, z = a.z + (q.z - a.z) * k + a.tx * off;
    const fx = a.tx * c.dir, fz = a.tz * c.dir;
    const ahead = (st.x - x) * fx + (st.z - z) * fz, side = Math.abs((st.x - x) * fz - (st.z - z) * fx);
    let target = 21;
    if (ahead > 0 && ahead < 40 && side < 3.5) target = Math.max(0, (ahead - 14) * 0.7);
    for (const o of local) if (o !== c && o.b === c.b && o.dir === c.dir) { const g = (o.t - c.t) * c.dir; if (g > 0 && g < 30) target = Math.min(target, Math.max(0, g - 8)); }
    c.v = Math.max(0, c.v + clamp((target - c.v) * 1.5, -8, 2.2) * dt);
    c.t += c.dir * c.v * dt;
    // at the end of the road the car turns round
    if (c.t > c.b.len - 25) c.dir = -1; else if (c.t < 25) c.dir = 1;
    c.g.position.set(x, 0, z); c.g.rotation.y = Math.atan2(fx, fz);
    c.g.visible = (x - st.x) ** 2 + (z - st.z) ** 2 < 900 * 900;
    c.tail.emissiveIntensity = target < c.v - 1 ? 3 : 0.3 + TIMES[timeIdx].night;
    c.head.emissiveIntensity = 0.4 + TIMES[timeIdx].night * 3;
  }
}

/* ---------- physics ---------- */
const MASS = 18500, WB = 7.0;
let accel = 0, prevS = null, prevLat = 0, clock = 0, over = 0;
const fwd = () => ({ x: Math.sin(st.h), z: Math.cos(st.h) });
function busPoints(x, z, h) {
  const fx = Math.sin(h), fz = Math.cos(h);
  return [5.3, 2.7, 0, -2.7, -5.3].map((d) => [x + fx * d, z + fz * d]);
}
function collide(x, z, h) {
  for (const [px, pz] of busPoints(x, z, h)) {
    const s = hitSolid(px, pz, 1.25); if (s) return s;
    for (const c of cars.concat(local)) {
      const dx = px - c.g.position.x, dz = pz - c.g.position.z;
      if (dx * dx + dz * dz > 100) continue;
      const fx = Math.sin(c.g.rotation.y), fz = Math.cos(c.g.rotation.y);
      const along = clamp(dx * fx + dz * fz, -c.len / 2 + 0.9, c.len / 2 - 0.9);
      const ex = dx - fx * along, ez = dz - fz * along, d = Math.hypot(ex, ez);
      if (d < 2.25) return { nx: ex / (d || 1), nz: ez / (d || 1), pen: 2.25 - d, car: c };
    }
  }
  return null;
}
function physics(dt) {
  const up = keys.KeyW || keys.ArrowUp, down = keys.KeyS || keys.ArrowDown;
  const left = keys.KeyA || keys.ArrowLeft, right = keys.KeyD || keys.ArrowRight;
  st.throttle += clamp((up ? 1 : 0) - st.throttle, -dt * 4, dt * 1.6);
  st.brake += clamp((down ? 1 : 0) - st.brake, -dt * 5, dt * 1.8);
  // steering: positive = right. Less lock at speed, self-centres when rolling.
  const lock = 0.72 / (1 + Math.abs(st.v) / 7);
  const want = (right ? 1 : 0) - (left ? 1 : 0);
  if (want) st.aim = clamp(st.aim + want * dt * (Math.sign(st.aim) !== want ? 1.6 : 0.65), -1, 1);
  else if (wheelInput.id === null) {
    // the wheel returns gently, faster the faster the bus rolls
    st.aim *= Math.exp(-dt * Math.min(2.2, Math.abs(st.v) * 0.35));
  }
  // critically damped follow: no jerks when the thumb twitches
  st.rate += ((st.aim - st.steer) * 55 - st.rate * 15) * dt;
  st.steer = clamp(st.steer + st.rate * dt, -1, 1);
  const speed = Math.abs(st.v);
  if ((st.brake > 0.05 || st.park) && st.cruise) st.cruise = 0;
  let thr = st.throttle;
  if (st.cruise) thr = Math.max(thr, clamp((st.cruise - st.v) * 0.8 + 0.12, 0, 1));
  if (st.door) thr = 0; // door interlock
  // engine: traction limited at low speed, power limited above
  const vmax = st.gear > 0 ? 29.2 : 3.5; // 105 km/h governor
  let drive = thr * Math.min(30000, 320000 / Math.max(speed, 1));
  if (speed > vmax || st.fuel <= 0) drive *= st.fuel <= 0 ? 0.12 : 0; // limp on the reserve
  let resist = speed > 0.02 ? 1100 + 3.4 * speed * speed : 0;
  const grip = rain ? 0.62 : 1;
  let braking = st.brake * 105000 * grip + (st.park ? 90000 : 0) + (st.door ? 60000 : 0);
  if (speed > 3) braking += st.retarder * 9000 + (thr < 0.05 ? 2500 : 0);
  const prev = st.v;
  let v = st.v + st.gear * (drive / MASS) * dt;
  const dec = ((resist + braking) / MASS) * dt;
  v = Math.abs(v) <= dec ? 0 : v - Math.sign(v) * dec;
  st.v = v;
  accel = accel * 0.9 + ((v - prev) / dt) * 0.1;

  const delta = Math.sign(st.steer) * Math.abs(st.steer) ** 1.35 * lock; // finer near the centre
  let yaw = -(st.v / WB) * Math.tan(delta);
  const latMax = (rain ? 3.0 : 4.5);
  if (Math.abs(yaw * st.v) > latMax) yaw = (Math.sign(yaw) * latMax) / Math.max(speed, 0.1);
  const h = st.h + yaw * dt, x = st.x + Math.sin(h) * st.v * dt, z = st.z + Math.cos(h) * st.v * dt;
  const hit = collide(x, z, h);
  if (hit) {
    const f = fwd(), into = (f.x * hit.nx + f.z * hit.nz) * st.v;
    if (into < 0.05 || collide(st.x, st.z, st.h)) {
      if (speed > 1) penalty('crash', Math.min(25, 3 + Math.round(speed)), hit.car ? 'ДТП с автомобилем!' : 'Столкновение!', 3);
      if (speed > 1) blip(70, 0.5, 0.4, 'sawtooth');
      st.cruise = 0;
      // push out a little and stop
      st.x += hit.nx * Math.min(hit.pen, 0.08); st.z += hit.nz * Math.min(hit.pen, 0.08);
      st.v = into < 0 ? 0 : st.v * 0.5;
      if (hit.car) hit.car.v = 0;
    } else { st.x = x; st.z = z; st.h = h; }
  } else { st.x = x; st.z = z; st.h = h; }
  st.odo += speed * dt; st.fuel = Math.max(0, st.fuel - speed * dt * 0.0035 - dt * 0.004);

  // automatic gearbox (for sound and tachometer)
  const bounds = [0, 4, 8, 12.5, 17.5, 23, 31];
  let g = 1; while (g < 6 && speed > bounds[g]) g++;
  st.ratio = g;
  const f = (speed - bounds[g - 1]) / (bounds[g] - bounds[g - 1]);
  const rpm = speed < 0.3 ? 600 + thr * 700 : 850 + clamp(f, 0, 1) * 850 + thr * 200;
  st.rpm += (rpm - st.rpm) * Math.min(1, dt * 7);

  rules(dt);
}
const branchHere = () => { const b = nearBranch(st.x, st.z); return b && b.d < b.b.hw + 1 ? b : null; };
function currentLimit() {
  const n = nearRoad(st.x, st.z);
  if (n && Math.abs(n.lat) < HALF + 0.5) return limitAt(n.s);
  const b = branchHere();
  if (!b) return n ? limitAt(n.s) : 50;
  return b.b.country && Math.hypot(st.x - village.x, st.z - village.z) < 270 ? 50 : b.b.limit;
}
function rules(dt) {
  const n = nearRoad(st.x, st.z);
  const kmh = Math.abs(st.v) * 3.6;
  if (accel < -4.2 && Math.abs(st.v) > 2) penalty('brake', 3, 'Резкое торможение, пассажиры недовольны', 5);
  const n2 = n && Math.abs(n.lat) < HALF + 1;
  if (n2) {
    const lim = limitAt(n.s);
    over = kmh > lim + 6 ? over + dt : 0;
    if (over > 2.5) { penalty('speed', 3, `Превышение скорости: лимит ${lim}`, 8); over = 0; }
    // direction of travel relative to the road
    const along = Math.sin(st.h) * n.p.tx + Math.cos(st.h) * n.p.tz;
    if (st.v > 4 && ((along > 0.6 && n.lat < -1) || (along < -0.6 && n.lat > 1))) penalty('wrong', 8, 'Вы на встречной полосе!', 5);
    // median barrier on the autobahn
    if (prevS !== null && isAutobahn(n.s) && Math.sign(prevLat) !== Math.sign(n.lat) && Math.abs(prevLat - n.lat) < 3) {
      const side = Math.sign(prevLat) || 1;
      st.x += n.p.rx * (side * 0.35 - n.lat); st.z += n.p.rz * (side * 0.35 - n.lat); st.v *= 0.96;
      n.lat = side * 0.35; penalty('median', 4, 'Удар о разделительный барьер', 3);
    }
    if (prevS !== null) for (const l of world.lights) {
      const dir = along > 0 ? 1 : -1, a = wrap((l.s - 2.4 * dir - prevS) * dir), moved = wrap((n.s - prevS) * dir);
      // front bumper is 6.5 m ahead of the centre
      const front = wrap((l.s - 2.4 * dir - (prevS + 6.5 * dir)) * dir);
      const frontNow = wrap((l.s - 2.4 * dir - (n.s + 6.5 * dir)) * dir);
      if (front < 20 && frontNow > LEN / 2 && l.state === 'r') penalty('red', 10, 'Проезд на красный свет!', 8);
      void a; void moved;
    }
    prevS = n.s; prevLat = n.lat;
  } else {
    prevS = null;
    if (branchHere()) {
      const lim = currentLimit();
      over = kmh > lim + 6 ? over + dt : 0;
      if (over > 2.5) { penalty('speed', 3, `Превышение скорости: лимит ${lim}`, 8); over = 0; }
    }
  }
}

/* ---------- route job ---------- */
function updateJob(dt) {
  const stop = world.stops[job.target];
  const n = nearRoad(st.x, st.z);
  let atStop = false, dist = 0;
  if (n && Math.abs(wrap(n.s - stop.s + 30) - 30) < 24 && n.lat > 5 && n.lat < HALF + 5) atStop = true;
  const onMain = n && Math.abs(n.lat) < HALF + 12;
  if (onMain) { dist = wrap(stop.s - n.s); if (dist > LEN - 40) dist = 0; }
  else { const p = at(stop.s); dist = Math.hypot(p.x - st.x, p.z - st.z); }
  if (job.phase === 'drive') {
    if (atStop && Math.abs(st.v) < 0.2 && st.door) {
      job.phase = 'load';
      const docked = n.lat > HALF - 0.6;
      const late = clock - job.deadline;
      job.alight = job.target === 0 ? job.pax : Math.round(job.pax * (0.3 + Math.random() * 0.4));
      job.waiting = 6 + Math.floor(Math.random() * 10);
      let bonus = Math.round(120 + job.pax * 6);
      if (late <= 0) bonus += 80; else job.rating = Math.max(0, job.rating - Math.min(10, Math.ceil(late / 15)));
      if (docked) { job.rating = Math.min(100, job.rating + 5); bonus += 40; }
      job.money += bonus; job.trips++;
      const rank = rankName(career.trips + job.trips);
      if (rank !== rankName(career.trips + job.trips - 1)) setTimeout(() => toast('Новое звание: ' + rank), 3600);
      toast(`${stop.city.name}: ${late <= 0 ? 'по расписанию' : 'опоздание ' + fmt(late)}${docked ? ', точно в кармане' : ''}. +${bonus} €`);
    }
  } else if (st.door && atStop) {
    job.timer += dt;
    if (job.timer > 0.6 && st.doorK > 0.8) {
      job.timer = 0;
      if (job.alight > 0) { job.alight--; job.pax--; spawnAlighting(stop); blip(440, 0.07, 0.03, 'sine'); }
      else if (job.waiting > 0 && !ticket && walkers.filter((w) => w.in).length < 2 && job.pax + walkers.filter((w) => w.in).length < B.riders.length) {
        job.waiting--; spawnBoarding(job.waiting);
      }
    }
  } else if (job.alight === 0 && (job.waiting === 0 || job.pax >= B.riders.length) && !st.door && !walkers.some((w) => w.in) && !ticket) {
    job.target = (job.target + 1) % world.stops.length;
    job.phase = 'drive';
    const d = wrap(world.stops[job.target].s - stop.s);
    job.deadline = clock + d / 17 + 45;
    B.setDest(world.stops[job.target].city.de.toUpperCase().replace(' HBF', ' ZOB'));
    const de = world.stops[job.target].city.de.replace(' Hbf', ' Hauptbahnhof');
    announce([['Nächster Halt: ' + de, 'de-DE'], ['Следующая остановка: ' + nextName() + '. Пристегните ремни', 'ru-RU']]);
    toast(`Посадка окончена. Следующая остановка: ${nextName()}. Снимите тормоз ${touch ? '(кнопка Ⓟ)' : '(Пробел)'}`);
  }
  // doors closed early: whoever has not got in yet goes back to the platform
  if (!st.door) {
    for (let i = walkers.length - 1; i >= 0; i--) if (walkers[i].in) { job.waiting++; removeWalker(i); }
    if (ticket) { job.waiting++; closeTicket(); }
  }
  updateWalkers(dt);
  // drove off without finishing boarding
  if (job.phase === 'load' && !st.door && n && (job.waiting || job.alight) && Math.abs(wrap(n.s - stop.s + LEN / 2) - LEN / 2) > 90) {
    if (job.waiting) job.rating = Math.max(0, job.rating - 8);
    closeTicket();
    job.waiting = 0; job.alight = 0; toast('Вы уехали без части пассажиров', true);
  }
  B.riders.forEach((r, i) => (r.visible = i < job.pax));
  updatePeople(stop);
  return { dist, atStop };
}
/* boarding, alighting and ticket sales */
const walkers = [];
let ticket = null, sold = 0;
const PRICES = { 'Франкфурт': 14, 'Оффенбах': 5, 'Дармштадт': 9, 'Майнц': 12, 'Висбаден': 8 };
const doorPoint = (z) => B.bus.localToWorld(new THREE.Vector3(-1.7, 0, z));
function spawnWalker(from, to, into, colorIdx) {
  const g = people[colorIdx % people.length].clone(); g.visible = true; g.position.copy(from); scene.add(g);
  walkers.push({ g, to, in: into, k: 0 });
}
function removeWalker(i) { scene.remove(walkers[i].g); walkers.splice(i, 1); }
function spawnBoarding(i) { spawnWalker(people[i % people.length].position.clone(), doorPoint(5.35), true, i); }
function spawnAlighting(stop) {
  const q = at(stop.s - 12 + Math.random() * 8, HALF + 9.5);
  spawnWalker(doorPoint(-1.1), new THREE.Vector3(q.x, 0.22, q.z), false, (Math.random() * 24) | 0);
}
function updateWalkers(dt) {
  for (let i = walkers.length - 1; i >= 0; i--) {
    const w = walkers[i], dx = w.to.x - w.g.position.x, dz = w.to.z - w.g.position.z, d = Math.hypot(dx, dz);
    w.k += dt * 9;
    if (d > 0.25) {
      const step = Math.min(d, dt * 2.6);
      w.g.position.x += (dx / d) * step; w.g.position.z += (dz / d) * step;
      w.g.position.y = 0.2 + Math.abs(Math.sin(w.k)) * 0.06;
      w.g.rotation.y = Math.atan2(dx, dz) - Math.PI / 2;
      w.g.children[0].rotation.z = Math.sin(w.k) * 0.5; w.g.children[1].rotation.z = -Math.sin(w.k) * 0.5;
    } else {
      const into = w.in; removeWalker(i);
      if (into) board();
    }
  }
}
function board() {
  sold++;
  // every third passenger pays cash at the door, the rest show a phone ticket
  if (manualTickets && sold % 3 === 1) return openTicket();
  job.pax++; job.money += PRICES[nextCity()]; blip(1320, 0.08, 0.04, 'sine');
}
const nextCity = () => world.stops[(job.target + 1) % world.stops.length].city.name;
function openTicket() {
  const dest = nextCity(), price = PRICES[dest], cash = price < 10 ? 10 : 20, change = cash - price;
  const options = [change, change + 1 + ((Math.random() * 2) | 0), Math.max(0, change - 2)].sort(() => Math.random() - 0.5);
  ticket = { change, price };
  $('ticket').innerHTML = `<div>«Один билет до <b>${dest}</b>, пожалуйста»</div><div>Билет <b>${price} €</b> · получено <b>${cash} €</b> · сдача?</div><div class="row">${options.map((o) => `<button data-c="${o}">${o} €</button>`).join('')}</div>`;
  $('ticket').hidden = false;
  $('ticket').querySelectorAll('button').forEach((b) => (b.onclick = () => {
    if (!ticket) return;
    if (+b.dataset.c === ticket.change) { job.money += ticket.price; job.rating = Math.min(100, job.rating + 1); blip(1320, 0.1, 0.06, 'sine'); toast('Danke! Сдача верная'); }
    else { job.rating = Math.max(0, job.rating - 3); job.money += ticket.price; blip(200, 0.25, 0.08); toast(`Неверная сдача, нужно ${ticket.change} €  −3`, true); }
    job.pax++; closeTicket();
  }));
}
function closeTicket() { ticket = null; $('ticket').hidden = true; }

/* stop announcements through the phone's speech synthesiser */
function announce(lines) {
  if (muted || !window.speechSynthesis) return;
  speechSynthesis.cancel();
  for (const [text, lang] of lines) { const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = 0.98; speechSynthesis.speak(u); }
}

// people waiting on the platforms
const people = Array.from({ length: 24 }, (_, i) => { const g = makePerson(i, true); scene.add(g); return g; });
/* strollers on the city pavements, recycled around the bus */
const strollers = Array.from({ length: 36 }, (_, i) => {
  const g = makePerson(i * 7 + 3, false); g.visible = false; scene.add(g);
  return { g, s: 0, side: i % 2 ? 1 : -1, dir: i % 4 < 2 ? 1 : -1, v: 1 + (i % 7) * 0.09, k: i, lane: 2 + (i % 3) * 0.35, live: false };
});
function updateStrollers(dt) {
  const n = nearRoad(st.x, st.z);
  for (const w of strollers) {
    if (!n) { w.g.visible = false; w.live = false; continue; }
    const gap = Math.abs(wrap(w.s - n.s + LEN / 2) - LEN / 2);
    if (!w.live || gap > 190) {
      // first placement anywhere near, later only out of sight range
      w.s = wrap(n.s + (w.live ? (Math.random() < 0.5 ? -1 : 1) * (110 + Math.random() * 60) : Math.random() * 300 - 150));
      w.live = true;
    }
    w.s = wrap(w.s + w.dir * w.v * dt); w.k += dt * 7 * w.v;
    const off = w.side * (HALF + w.lane), p = at(w.s, off);
    const station_ = w.side > 0 && cities.some((c) => Math.abs(wrap(w.s - c.s + LEN / 2) - LEN / 2) < 45);
    w.g.visible = !!cityAt(w.s) && !station_ && !onBranch(p.x, p.z, 0);
    w.g.position.set(p.x, 0.12, p.z); w.g.rotation.y = Math.atan2(p.tx * w.dir, p.tz * w.dir) - Math.PI / 2;
    w.g.children[0].rotation.z = Math.sin(w.k) * 0.5; w.g.children[1].rotation.z = -Math.sin(w.k) * 0.5;
  }
}
function updatePeople(stop) {
  const count = job.phase === 'load' || job.phase === 'drive' ? job.waiting : 0;
  people.forEach((p, i) => {
    p.visible = i < count;
    const q = at(stop.s + 14 - (i % 12) * 2.1, HALF + 6.3 + Math.floor(i / 12) * 1.1);
    p.position.set(q.x, 0.22, q.z);
  });
}

/* ---------- HUD ---------- */
const fmt = (s) => `${s < 0 ? '-' : ''}${Math.floor(Math.abs(s) / 60)}:${String(Math.floor(Math.abs(s) % 60)).padStart(2, '0')}`;
const dc = B.dashCanvas.getContext('2d');
function drawDash(limit) {
  dc.fillStyle = '#07090d'; dc.fillRect(0, 0, 768, 256);
  const gauge = (cx, val, max, label, text) => {
    dc.lineWidth = 14; dc.strokeStyle = '#1d2633'; dc.beginPath(); dc.arc(cx, 140, 100, 2.35, 7.07); dc.stroke();
    dc.strokeStyle = '#3aa8ff'; dc.beginPath(); dc.arc(cx, 140, 100, 2.35, 2.35 + 4.72 * clamp(val / max, 0, 1)); dc.stroke();
    dc.fillStyle = '#fff'; dc.textAlign = 'center'; dc.font = 'bold 66px Arial'; dc.fillText(text, cx, 158);
    dc.font = '24px Arial'; dc.fillStyle = '#8fa2b8'; dc.fillText(label, cx, 196);
  };
  gauge(130, Math.abs(st.v) * 3.6, 130, 'км/ч', Math.round(Math.abs(st.v) * 3.6));
  gauge(638, st.rpm, 2500, 'об/мин ×100', Math.round(st.rpm / 100));
  dc.fillStyle = '#fff'; dc.textAlign = 'center'; dc.font = 'bold 56px Arial';
  dc.fillText(st.gear > 0 ? 'D' + st.ratio : 'R', 384, 70);
  dc.font = '26px Arial'; dc.fillStyle = '#8fa2b8';
  dc.fillText(`лимит ${limit}`, 384, 112); dc.fillText(`топливо ${Math.round(st.fuel)}%`, 384, 144); dc.fillText(`${(st.odo / 1000).toFixed(1)} км`, 384, 176);
  const on = Math.floor(clock * 2.6) % 2 === 0;
  const lamp = (x, txt, c, active) => { dc.fillStyle = active ? c : '#1d2633'; dc.font = 'bold 30px Arial'; dc.fillText(txt, x, 232); };
  lamp(280, '◀', '#2ee66b', st.blink === 1 && on); lamp(488, '▶', '#2ee66b', st.blink === -1 && on);
  lamp(336, 'Ⓟ', '#ff4433', st.park); lamp(384, '🚪', '#ffb020', st.door); lamp(432, 'CC', '#3aa8ff', !!st.cruise);
  B.dashTex.needsUpdate = true;
}
const map = $('map'), mc = map.getContext('2d');
function drawMap() {
  const W = map.width, k = W / 5500, X = (x) => (x + 3450) * k + W * 0.04, Y = (z) => W - (z + 3550) * k - W * 0.01;
  // north (+z) is up; mirror x so that right turns look right
  const PX = (x) => W - X(x), PY = (z) => Y(z) - 0;
  mc.clearRect(0, 0, W, W);
  mc.strokeStyle = '#8aa0b8'; mc.lineWidth = 3; mc.beginPath();
  path.forEach((p, i) => (i ? mc.lineTo(PX(p.x), PY(p.z)) : mc.moveTo(PX(p.x), PY(p.z)))); mc.closePath(); mc.stroke();
  mc.strokeStyle = '#66798f'; mc.lineWidth = 1.5;
  for (const b of branches) if (b.country) { mc.beginPath(); b.pts.forEach((p, i) => (i ? mc.lineTo(PX(p.x), PY(p.z)) : mc.moveTo(PX(p.x), PY(p.z)))); mc.stroke(); }
  mc.fillStyle = '#b9c8d8'; mc.beginPath(); mc.arc(PX(village.x), PY(village.z), 3, 0, 7); mc.fill();
  cities.forEach((c, i) => {
    mc.fillStyle = job.phase === 'drive' && i === job.target ? '#ffcc33' : '#fff';
    mc.beginPath(); mc.arc(PX(c.x), PY(c.z), 5, 0, 7); mc.fill();
    mc.font = '11px sans-serif'; mc.textAlign = 'center'; mc.fillText(c.name, clamp(PX(c.x), 34, W - 34), PY(c.z) - 9);
  });
  mc.font = '12px sans-serif'; mc.fillText('⛽', PX(station.x), PY(station.z) + 4);
  const x = PX(st.x), y = PY(st.z), dx = -Math.sin(st.h), dy = -Math.cos(st.h);
  mc.fillStyle = '#2ee66b'; mc.beginPath(); mc.moveTo(x + dx * 10, y + dy * 10); mc.lineTo(x - dx * 6 - dy * 6, y - dy * 6 + dx * 6); mc.lineTo(x - dx * 6 + dy * 6, y - dy * 6 - dx * 6); mc.fill();
}
let hudT = 0;
/* what is coming up: red light or bend */
function navHint() {
  const n = nearRoad(st.x, st.z);
  if (!n || Math.abs(n.lat) > HALF + 1) return '';
  const dir = Math.sin(st.h) * n.p.tx + Math.cos(st.h) * n.p.tz > 0 ? 1 : -1;
  for (const l of world.lights) {
    const d = wrap((l.s - n.s) * dir);
    if (d > 8 && d < 220) return `🚦 ${Math.round(d / 10) * 10} м · ${l.state === 'g' ? 'зелёный' : l.state === 'r' ? 'красный' : 'жёлтый'}`;
  }
  const h0 = at(n.s).h;
  for (let d = 60; d <= 320; d += 20) {
    let turn = at(n.s + d * dir).h - h0; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    if (Math.abs(turn) > 0.55) return `${turn * 1 > 0 ? '↰ Поворот налево' : '↱ Поворот направо'} · ${d} м`;
  }
  return '';
}
function updateHud(info, dt) {
  msgT -= dt; if (msgT < 0) $('toast').className = '';
  hudT -= dt; if (hudT > 0) return; hudT = 0.12;
  const limit = currentLimit();
  drawDash(limit); drawMap();
  {
    const g = B.navCanvas.getContext('2d'), k = 0.55;
    g.fillStyle = '#101a26'; g.fillRect(0, 0, 256, 192);
    g.save(); g.translate(128, 130); g.rotate(st.h - Math.PI); g.scale(-1, 1); g.scale(k, k); g.translate(-st.x, -st.z);
    g.lineJoin = g.lineCap = 'round';
    g.strokeStyle = '#5b6b80'; g.lineWidth = 9;
    for (const b of branches) { g.beginPath(); b.pts.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z))); g.stroke(); }
    g.strokeStyle = '#3aa8ff'; g.lineWidth = 17; g.beginPath(); path.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z))); g.closePath(); g.stroke();
    g.restore();
    g.fillStyle = '#2ee66b'; g.beginPath(); g.moveTo(128, 116); g.lineTo(138, 142); g.lineTo(128, 136); g.lineTo(118, 142); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 20px Arial'; g.textAlign = 'left'; g.fillText(`${world.stops[job.target].city.name}`, 8, 24);
    B.navTex.needsUpdate = true;
  }
  const stop = world.stops[job.target];
  const left = job.deadline - clock;
  $('task').innerHTML = job.phase === 'drive'
    ? `<b>Едем в ${stop.city.name}</b><br>${info.dist > 950 ? (info.dist / 1000).toFixed(1) + ' км' : Math.round(info.dist) + ' м'} · <span class="${left < 0 ? 'red' : ''}">${left < 0 ? 'опоздание ' : 'прибытие через '}${fmt(left)}</span><br><small>${info.atStop ? 'Остановитесь и откройте двери (F)' : 'Остановка справа по ходу. Держитесь правой стороны'}</small>`
    : `<b>Остановка ${stop.city.name}</b><br>ждут: ${job.waiting} · выходят: ${job.alight}<br><small>${!st.door && (job.waiting || job.alight) ? `Откройте двери ${touch ? '(кнопка «Двери»)' : '(F)'}` : st.door && !(job.waiting || job.alight) ? `Все на борту. Закройте двери ${touch ? '' : '(F)'}` : 'Идёт посадка…'}</small>`;
  const hint = navHint(); if (hint && job.phase === 'drive') $('task').innerHTML += `<div class="nav">${hint}</div>`;
  $('stats').innerHTML = `👥 ${job.pax} &nbsp; 💶 ${job.money} € &nbsp; ⭐ ${job.rating}%`;
  $('speed').innerHTML = `<i>${limit}</i><b>${Math.round(Math.abs(st.v) * 3.6)}</b> км/ч · ${st.gear > 0 ? 'D' : 'R'}${st.park ? ' · Ⓟ' : ''}${st.cruise ? ' · CC' : ''}${st.retarder ? ' · R' + st.retarder : ''}${st.door ? ' · двери' : ''}${st.blink ? (st.blink > 0 ? ' · ◀' : ' · ▶') : ''}`;
}

/* ---------- mirrors ---------- */
const mirrors = [1, -1].map((side) => {
  const rt = new THREE.WebGLRenderTarget(384, 576, { samples: 4, type: THREE.HalfFloatType });
  const cam = new THREE.PerspectiveCamera(32, 2 / 3, 0.3, 6000);
  cam.position.set(side * 1.65, 2.75, 6.8);
  cam.rotation.set(-0.07, -side * 0.13, 0, 'YXZ');
  B.bus.add(cam);
  return { rt, cam, side };
});
const hudScene = new THREE.Scene(), hudCam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
const quads = mirrors.map((m) => {
  const g = new THREE.PlaneGeometry(1, 1);
  const uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setX(i, 1 - uv.getX(i));
  const q = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: m.rt.texture }));
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.06), new THREE.MeshBasicMaterial({ color: 0x0c0d10, toneMapped: false }));
  frame.position.z = -0.5; q.add(frame); hudScene.add(q); return q;
});
function layoutMirrors() {
  const h = Math.min(H * 0.3, W * 0.2), w = h * 0.66;
  hudCam.right = W; hudCam.top = H; hudCam.updateProjectionMatrix();
  quads.forEach((q, i) => {
    q.scale.set(w, h, 1);
    q.position.set(i === 0 ? w / 2 + 12 : W - w / 2 - 12, H * (touch ? 0.57 : 0.52), 0);
  });
}

/* ---------- camera ---------- */
const camPos = new THREE.Vector3(), camTarget = new THREE.Vector3();
function updateCamera(dt) {
  B.bus.updateMatrixWorld();
  const inside = view === 0 || view === 2;
  B.cab.visible = true;
  B.bus.userData.driver.visible = view === 1;
  B.ext.visible = !inside;
  B.wipers.forEach((w) => (w.visible = view === 0));
  camera.fov = view === 0 ? (W / H > 1.9 ? 60 : W < H ? 85 : 66) : 60; camera.updateProjectionMatrix();
  if (inside) {
    camera.position.copy(B.bus.localToWorld(view === 0 ? camPos.set(0.62, 2.42 + clamp(-accel, -3, 3) * 0.004, 4.78) : camPos.set(0, 2.75, -5.9)));
    camera.rotation.set((view === 0 ? (W / H > 1.9 ? -0.12 : -0.1) : -0.12) + lookPitch + accel * 0.003, st.h + Math.PI + lookYaw, 0, 'YXZ');
  } else {
    const d = view === 1 ? 18 : 8, hgt = view === 1 ? 5.5 : 60, a = st.h + lookYaw;
    camTarget.set(st.x - Math.sin(a) * d, hgt - lookPitch * 10, st.z - Math.cos(a) * d);
    camera.position.lerp(camTarget, camera.position.distanceTo(camTarget) > 60 ? 1 : Math.min(1, dt * 6));
    camera.lookAt(st.x + Math.sin(st.h) * (view === 1 ? 4 : 10), 2, st.z + Math.cos(st.h) * (view === 1 ? 4 : 10));
  }
}

/* ---------- loop ---------- */
let last = performance.now(), frame = 0, blinkPhase = false;
function tick(dt) {
  clock += dt;
  physics(dt);
  updateTraffic(dt);
  updateLocal(dt);
  updateStrollers(dt);
  updateWeather(dt);
  refuel(dt);
  autoCancel();
}

/* fuel, saved career, self-cancelling indicators */
let fuelling = false, lowWarned = false;
function refuel(dt) {
  const here = Math.hypot(st.x - station.x, st.z - station.z) < station.radius;
  if (here && Math.abs(st.v) < 0.3 && st.park && st.fuel < 99.5 && job.money > 0) {
    if (!fuelling) { fuelling = true; toast('Заправка… не снимайте стояночный тормоз'); hiss(0.6); }
    const add = Math.min(dt * 9, 100 - st.fuel); st.fuel += add; job.money = Math.max(0, job.money - add * 1.6);
  } else if (fuelling) { fuelling = false; job.money = Math.round(job.money); toast(`Бак: ${Math.round(st.fuel)}%`); }
  if (st.fuel < 20 && !lowWarned) { lowWarned = true; toast('Мало топлива! Заправка в Рюссельсхайме, отмечена на карте ⛽', true); }
  if (st.fuel > 30) lowWarned = false;
}
let turned = 0;
function autoCancel() {
  if (!st.blink) { turned = 0; return; }
  if (st.steer * -st.blink > 0.35) turned = 1;
  else if (turned && Math.abs(st.steer) < 0.06) { st.blink = 0; turned = 0; }
}
setInterval(save, 4000);
addEventListener('pagehide', save);
function render(dt) {
  world.update(clock, dt);
  const info = updateJob(dt);
  // bus visuals
  B.bus.position.set(st.x, 0, st.z); B.bus.rotation.set(0, st.h, 0);
  B.bus.rotation.order = 'YXZ';
  B.bus.rotation.x = clamp(-accel * 0.0035, -0.02, 0.02);
  const lock = 0.72 / (1 + Math.abs(st.v) / 7);
  for (const w of B.wheels) { w.spin.rotation.x += (st.v / 0.53) * dt; w.pivot.rotation.y = w.front ? -st.steer * lock : 0; }
  B.steering.rotation.z = st.steer * 3.8;
  st.doorK += clamp((st.door ? 1 : 0) - st.doorK, -dt, dt);
  B.doors.forEach((d) => { d.position.x = -1.285 - Math.min(st.doorK * 4, 1) * 0.12; d.position.z = d.userData.z ??= d.position.z; d.position.z = d.userData.z - clamp((st.doorK - 0.25) / 0.75, 0, 1) * 1.1; });
  const on = Math.floor(clock * 2.6) % 2 === 0;
  if (st.blink && on !== blinkPhase) blip(on ? 1500 : 1100, 0.03, 0.05);
  blinkPhase = on;
  B.blinkL.emissiveIntensity = st.blink === 1 && on ? 3 : 0;
  B.blinkR.emissiveIntensity = st.blink === -1 && on ? 3 : 0;
  B.tailM.emissiveIntensity = st.brake > 0.1 ? 3 : st.lights ? 1 : 0.2;
  B.headlights.forEach((l) => (l.intensity = st.lights ? 260 : 0));
  B.lampM.emissiveIntensity = st.lights ? 3 : 0.3;
  B.wipers.forEach((w) => (w.rotation.z = st.wipers ? 0.35 + Math.sin(clock * 4.5) * 1.1 : 1.55));
  updateCamera(dt);
  sky.position.copy(camera.position);
  const t = TIMES[timeIdx];
  if (photoSun) sun.position.set(st.x + photoSun.x * 100, photoSun.y * 100, st.z + photoSun.z * 100);
  else sun.position.set(st.x + t.dir[0], t.dir[1], st.z + t.dir[2]); sun.target.position.set(st.x, 0, st.z);
  rainMesh.visible = rain;
  if (rain) {
    rainMesh.position.set(camera.position.x, 0, camera.position.z);
    const f = fwd(), inside = view === 0 || view === 2;
    drops.forEach((d, i) => {
      d[1] -= dt * 17; if (d[1] < 0) d[1] += 18;
      // no drops inside the cabin
      const wx = camera.position.x + d[0] - st.x, wz = camera.position.z + d[2] - st.z;
      const along = wx * f.x + wz * f.z, side = wx * f.z - wz * f.x;
      const hidden = inside && Math.abs(along) < 7 && Math.abs(side) < 1.5;
      const y = hidden ? -50 : d[1];
      rainPos.set([d[0], y, d[2], d[0] + 0.02, y + 0.45, d[2]], i * 6);
    });
    rainGeo.attributes.position.needsUpdate = true;
  }
  updateHud(info, dt);
  if (ac) {
    const f = st.rpm / 30;
    engOsc.frequency.value = f; engOsc2.frequency.value = f * 0.5;
    engFilter.frequency.value = 130 + st.rpm * 0.12 + st.throttle * 250;
    engGain.gain.value = 0.07 + st.throttle * 0.09;
    noiseGain.gain.value = Math.min(0.25, Math.abs(st.v) * 0.008);
    rainGain.gain.value = rain ? 0.09 : 0;
    hornGain.gain.value = keys.KeyH ? 0.12 : 0;
    rumble.frequency.value = st.rpm / 62;
    turbo.frequency.value = 900 + st.rpm * 1.3; turboGain.gain.value = st.throttle * Math.min(1, Math.abs(st.v) / 8) * 0.012;
    if (wasBraking && st.brake < 0.1) hiss(0.5);
    wasBraking = st.brake > 0.6;
  }
  if (view === 0) {
    if (frame % 2 === 0) {
      B.ext.visible = true; B.cab.visible = false; rainMesh.visible = false; B.extMirrors.visible = false;
      renderer.shadowMap.autoUpdate = false;
      for (const m of mirrors) { renderer.setRenderTarget(m.rt); renderer.clear(); renderer.render(scene, m.cam); }
      renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = true;
      B.ext.visible = false; B.cab.visible = true; rainMesh.visible = rain; B.extMirrors.visible = true;
    }
  }
  skyU.time.value = clock;
  composer.render(dt);
  wheelEl.style.transform = `rotate(${st.aim * 218}deg)`;
  if (view === 0) { layoutMirrors(); renderer.clearDepth(); renderer.render(hudScene, hudCam); }
  frame++;
}
function loop(now) {
  const real = (now - last) / 1000; last = now;
  const dt = Math.min(real, 0.1);
  if (started && !paused) { const n = Math.ceil(dt / 0.02); for (let i = 0; i < n; i++) tick(dt / n); }
  render(started && !paused ? dt : 0.0001);
  requestAnimationFrame(loop);
}
applyEnv();
applyTextures(scene);
requestAnimationFrame(loop);
window.__game = { B, composer, scene, renderer, camera, hemi, sun, sky, render, updateJob, st0: () => st, branches, local, st, job, keys, actions, tick, world, cars, at, nearRoad, LANE };
