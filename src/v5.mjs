import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const srv = createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(readFileSync('bus-simulator.html')); }).listen(8099);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
const errors = []; p.on('pageerror', (e) => errors.push(e.message));
await p.goto('http://localhost:8099/'); await p.waitForFunction(() => window.__game, null, { timeout: 90000 });
await p.evaluate(() => document.getElementById('start').click());
const shot = async (n) => { await p.waitForTimeout(4000); await p.screenshot({ path: `/tmp/${n}.png`, timeout: 180000 }); };
await p.evaluate(() => window.__game.actions.KeyF()); await shot('p-stop');
// refuel at the station
console.log(await p.evaluate(() => {
  const g = window.__game, { st, job } = g, pts = g.branches[0].pts, d = (q) => Math.hypot(q.x + 1020, q.z + 1150);
  const a = pts.reduce((m, q) => (d(q) < d(m) ? q : m)), h = Math.atan2(a.tx, a.tz);
  Object.assign(st, { x: a.x - a.tz * 8.5, z: a.z + a.tx * 8.5, h, v: 0, park: true, door: false, fuel: 15 }); job.money = 500;
  for (let i = 0; i < 700; i++) g.tick(0.02);
  return { fuel: st.fuel, money: job.money };
}));
await p.evaluate(() => { const g = window.__game, { st } = g; st.x -= Math.sin(st.h) * 30; st.z -= Math.cos(st.h) * 30; }); await shot('p-station');
await p.waitForTimeout(5000);
await p.reload(); await p.waitForFunction(() => window.__game, null, { timeout: 90000 });
console.log(await p.evaluate(() => document.getElementById('career').textContent));
await shot('p-menu');
console.log(errors);
await b.close(); srv.close();
