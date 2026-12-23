import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
for (const [name, viewport] of [['land', { width: 844, height: 390 }], ['port', { width: 390, height: 844 }]]) {
  const p = await b.newPage({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errors.push(m.text().slice(0, 300)));
  await p.goto('file://' + process.cwd() + '/bus-simulator.html');
  await p.waitForFunction(() => window.__game, null, { timeout: 90000 });
  const shot = async (n) => { await p.waitForTimeout(3000); await p.screenshot({ path: `/tmp/${name}-${n}.png`, timeout: 180000 }); };
  if (name === 'port') await shot('menu');
  await p.evaluate(() => document.getElementById('start').click());
  await shot('cab');
  if (name === 'land') {
    await p.evaluate(() => { const g = window.__game, s = g.world.stops[0].s + 1300, c = g.at(s, 6); Object.assign(g.st, { x: c.x, z: c.z, h: c.h, v: 22, park: false, cruise: 22 }); g.cars[0].s = s + 25; g.cars[2].s = s + 55; });
    await shot('road');
    await p.evaluate(() => window.__game.actions.KeyV()); await shot('chase');
    await p.evaluate(() => { const g = window.__game, a = g.actions; a.KeyV(); a.KeyV(); a.KeyV(); const c = g.at(150, 6); Object.assign(g.st, { x: c.x, z: c.z, h: c.h, v: 0, cruise: 0, park: true }); a.KeyN(); a.KeyN(); a.KeyM(); a.KeyL(); });
    await shot('night');
  }
  await p.close();
}
console.log([...new Set(errors)].slice(0, 10));
await b.close();
