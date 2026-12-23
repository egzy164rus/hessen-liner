import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await p.goto('file://' + process.cwd() + '/bus-simulator.html');
await p.waitForFunction(() => window.__game, null, { timeout: 60000 });
const shot = async (n) => { await p.waitForTimeout(1500); await p.screenshot({ path: `/tmp/${n}.png`, timeout: 120000 }); };
await p.click('#start', { timeout: 60000 });
await p.keyboard.press('KeyF');
await p.evaluate(() => { const g = window.__game; for (let i = 0; i < 900; i++) g.tick(0.02); });
await p.waitForTimeout(12000);
await shot('1-cab');
// drive the whole loop with a simple autopilot
const result = await p.evaluate(() => {
  const g = window.__game, { st, job, world } = g;
  job.waiting = 0; job.alight = 0; st.door = false; st.park = false;
  job.target = 1; job.phase = 'drive';
  let maxLat = 0, t = 0, reached = false;
  const goal = world.stops[1].s;
  while (t < 600) {
    const n = g.nearRoad(st.x, st.z);
    if (!n) break;
    const toGo = goal - n.s;
    const look = g.at(n.s + 8 + st.v * 0.6, toGo > -5 && toGo < 80 ? 9.4 : 6);
    let e = Math.atan2(look.x - st.x, look.z - st.z) - st.h;
    e = Math.atan2(Math.sin(e), Math.cos(e));
    st.steer = Math.max(-1, Math.min(1, -e * 2.5));
    const target = toGo > 0 && toGo < 150 ? Math.min(13, toGo * 0.15) : 13;
    g.keys.KeyW = st.v < target; g.keys.KeyS = st.v > target + 1.5 || (toGo < 1 && toGo > -20);
    for (const l of world.lights) l.state = 'g';
    g.tick(0.02); t += 0.02;
    maxLat = Math.max(maxLat, Math.abs(n.lat));
    if (Math.abs(toGo) < 20 && st.v < 0.1) { reached = true; break; }
  }
  g.keys.KeyW = g.keys.KeyS = false;
  return { reached, seconds: t | 0, maxLat, rating: job.rating, km: st.odo / 1000, lat: g.nearRoad(st.x, st.z)?.lat };
});
console.log(result);
await p.keyboard.press('KeyF'); await shot('2-arrived');
await p.keyboard.press('KeyV'); await shot('3-chase');
await p.evaluate(() => { const g = window.__game, c = g.at(window.__game.world.stops[0].s - 200, 6); Object.assign(g.st, { x: c.x, z: c.z, h: c.h, v: 0 }); });
await p.keyboard.press('KeyV'); await p.keyboard.press('KeyV'); await p.keyboard.press('KeyV'); await shot('4-city');
await p.keyboard.press('KeyN'); await p.keyboard.press('KeyN'); await p.keyboard.press('KeyM'); await p.keyboard.press('KeyL'); await shot('5-night-rain');
console.log('errors', errors);
await b.close();
