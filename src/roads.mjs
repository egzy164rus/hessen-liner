import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
const errors = []; p.on('pageerror', (e) => errors.push(e.message));
await p.goto('file://' + process.cwd() + '/bus-simulator.html');
await p.waitForFunction(() => window.__game, null, { timeout: 90000 });
await p.evaluate(() => document.getElementById('start').click());
// autopilot along the whole first country road
console.log(await p.evaluate(() => {
  const g = window.__game, { st, job } = g, road = g.branches[0], pts = road.pts;
  job.waiting = 0; job.phase = 'drive'; job.target = 1;
  const a = pts[12]; Object.assign(st, { x: a.x - a.tz * 2.2, z: a.z + a.tx * 2.2, h: Math.atan2(a.tx, a.tz), park: false });
  let i = 12, t = 0, hits = job.rating, maxOff = 0;
  while (t < 500 && i < pts.length - 15) {
    while (i < pts.length - 1 && (pts[i].x - st.x) * pts[i].tx + (pts[i].z - st.z) * pts[i].tz < 9) i++;
    const q = pts[i], tx = q.x - q.tz * 2.2, tz = q.z + q.tx * 2.2;
    let e = Math.atan2(tx - st.x, tz - st.z) - st.h; e = Math.atan2(Math.sin(e), Math.cos(e));
    st.steer = Math.max(-1, Math.min(1, -e * 2.5)); g.keys.KeyW = st.v < 11; g.keys.KeyS = st.v > 13;
    g.tick(0.02); t += 0.02;
    maxOff = Math.max(maxOff, Math.min(...pts.slice(Math.max(0, i - 6), i + 2).map((o) => Math.hypot(o.x - st.x, o.z - st.z))));
  }
  g.keys.KeyW = g.keys.KeyS = false;
  return { done: i / pts.length, seconds: t | 0, maxOff, rating: job.rating, x: st.x | 0, z: st.z | 0 };
}));
const shot = async (n, fn) => { await p.evaluate(fn); await p.waitForTimeout(3500); await p.screenshot({ path: `/tmp/${n}.png`, timeout: 180000 }); };
await shot('village', () => { const g = window.__game, pts = g.branches[0].pts; const i = pts.findIndex((q) => Math.hypot(q.x + 1250, q.z + 1150) < 190), a = pts[i]; Object.assign(g.st, { x: a.x - a.tz * 2.2, z: a.z + a.tx * 2.2, h: Math.atan2(a.tx, a.tz), v: 0, park: true }); });
await shot('cross', () => { const g = window.__game, c = g.at(-135, 6); Object.assign(g.st, { x: c.x, z: c.z, h: c.h }); g.actions.KeyV(); });
console.log(errors);
await b.close();
