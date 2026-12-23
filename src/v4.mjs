import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
const errors = []; p.on('pageerror', (e) => errors.push(e.message));
await p.goto('file://' + process.cwd() + '/bus-simulator.html');
await p.waitForFunction(() => window.__game, null, { timeout: 90000 });
await p.evaluate(() => { document.getElementById('start').click(); });
const shot = async (n) => { if (n !== 'side') return; await p.waitForTimeout(4000); await p.screenshot({ path: '/tmp/final-side.png', timeout: 180000 }); };
await shot('cab4');
const hud = (v) => p.evaluate((v) => { for (const id of ['touch', 'task', 'toast', 'stats', 'speed', 'map']) document.getElementById(id).style.visibility = v; }, v);
await p.evaluate(() => { const g = window.__game, q = g.at(150, 6); Object.assign(g.st, { x: q.x, z: q.z, h: q.h, v: 0 }); g.actions.KeyV(); });
await hud('hidden');
const yaw = async (dx) => { await p.mouse.move(420, 120); await p.mouse.down(); await p.mouse.move(420 + dx, 120, { steps: 5 }); await p.mouse.up(); };
await yaw(-560); await shot('front');   // swing the camera round the bus
await yaw(190); await shot('side');
await yaw(370); await shot('rear');
// steering: a flick of the thumb must be followed smoothly and without overshoot
console.log(await p.evaluate(() => { const { st, tick } = window.__game; Object.assign(st, { aim: 0.5, steer: 0, rate: 0, v: 0 }); const out = []; for (let i = 0; i < 40; i++) { st.aim = 0.5; tick(0.02); if (i % 5 === 4) out.push(+st.steer.toFixed(3)); } return out.join(' '); }));
console.log(errors);
await b.close();
