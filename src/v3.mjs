import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
const errors = []; p.on('pageerror', (e) => errors.push(e.message));
await p.goto('file://' + process.cwd() + '/bus-simulator.html');
await p.waitForFunction(() => window.__game, null, { timeout: 90000 });
const shot = async (n) => { await p.waitForTimeout(3500); await p.screenshot({ path: `/tmp/${n}.png`, timeout: 180000 }); };
await shot('menu');
await p.evaluate(() => { document.getElementById('start').click(); window.__game.actions.KeyF(); });
// run the boarding: advance frames until everyone is in, answering tickets
for (let i = 0; i < 90; i++) {
  await p.waitForTimeout(1000);
  const r = await p.evaluate(() => ({ t: !document.getElementById('ticket').hidden, ...window.__game.job }));
  if (r.t) { if (!globalThis.seen) { globalThis.seen = 1; await shot('ticket'); } await p.evaluate(() => document.querySelector('#ticket button').click()); }
  if (i % 15 === 0 || (!r.waiting && i > 5)) console.log(i, r.waiting, r.pax, r.money, r.rating, r.phase);
  if (!r.waiting && !r.t && r.pax >= 9) break;
}
await p.evaluate(() => window.__game.actions.KeyF()); await p.waitForTimeout(6000);
console.log('after close', await p.evaluate(() => window.__game.job));
await p.evaluate(() => { const g = window.__game, s = g.world.stops[0].s + 1500, c = g.at(s, 6); Object.assign(g.st, { x: c.x, z: c.z, h: c.h, v: 0 }); }); await shot('ab');
await p.evaluate(() => { const g = window.__game, c = g.at(120, 6); Object.assign(g.st, { x: c.x, z: c.z, h: c.h }); }); await shot('city');
await p.evaluate(() => window.__game.actions.KeyV()); await shot('chase');
console.log(errors);
await b.close();
