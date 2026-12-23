import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
const errors = []; p.on('pageerror', (e) => errors.push(e.message));
await p.goto('file://' + process.cwd() + '/bus-simulator.html');
await p.waitForFunction(() => window.__game, null, { timeout: 90000 });
console.log(await p.evaluate(async () => {
  document.getElementById('start').click();
  const g = window.__game, { st, job } = g, log = [];
  const run = () => { for (let i = 0; i < 1500; i++) { g.updateJob(0.05); const t = document.getElementById('ticket'); if (!t.hidden) t.querySelector('button').click(); } };
  g.actions.KeyF(); st.doorK = 1; run();
  log.push({ waiting: job.waiting, pax: job.pax, money: job.money });
  g.actions.KeyF(); run();
  log.push({ phase: job.phase, target: job.target });
  // arrive at the next stop
  const c = g.at(g.world.stops[1].s, 8.5); Object.assign(st, { x: c.x, z: c.z, h: c.h, v: 0 });
  await new Promise((r) => setTimeout(r, 3000)); g.actions.KeyF(); st.doorK = 1; run();
  log.push({ phase: job.phase, alight: job.alight, waiting: job.waiting, pax: job.pax, money: job.money });
  g.actions.KeyF(); run();
  log.push({ phase: job.phase, target: job.target });
  return log;
}));
const c = await p.evaluate(() => { const g = window.__game, q = g.at(-200, 6); Object.assign(g.st, { x: q.x, z: q.z, h: q.h, v: 0 }); g.actions.KeyV(); });
await p.waitForTimeout(4000); await p.screenshot({ path: '/tmp/bal.png', timeout: 180000 });
console.log(errors);
await b.close();
