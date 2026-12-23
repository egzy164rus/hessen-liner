import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
const errors = []; p.on('pageerror', (e) => errors.push(e.message));
await p.goto('file://' + process.cwd() + '/bus-simulator.html');
await p.waitForFunction(() => window.__game, null, { timeout: 90000 });
await p.evaluate(() => { document.getElementById('start').click(); const g = window.__game, s = g.world.stops[0].s + 1300, c = g.at(s, 6); Object.assign(g.st, { x: c.x, z: c.z, h: c.h, v: 0 }); });
await p.waitForTimeout(3000); await p.screenshot({ path: '/tmp/r.png', timeout: 180000 });
// drag the on-screen wheel a quarter turn
const r = await p.locator('#wheel').boundingBox(), cx = r.x + r.width / 2, cy = r.y + r.height / 2;
await p.mouse.move(cx, cy - 50); await p.mouse.down(); await p.mouse.move(cx + 35, cy - 35, { steps: 4 }); await p.mouse.move(cx + 50, cy, { steps: 4 });
console.log('steer', await p.evaluate(() => window.__game.st.steer), errors); await p.mouse.up();
await b.close();
