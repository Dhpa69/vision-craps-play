import { chromium } from 'playwright-core';
import fs from 'node:fs';
const URL = process.argv[2] || 'http://localhost:8931/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 900, height: 600 } }); const errs = []; const logs = [];
p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); if (/roll check|toast/.test(m.text())) logs.push(m.text()); });
await p.goto(URL); await p.evaluate(() => { localStorage.clear(); localStorage.setItem('visionCraps.guide', '1'); }); await p.reload();
await p.waitForFunction(() => window.__craps);
const rnd = (a, b) => a + Math.random() * (b - a);
const mk = () => {
  const c = [];
  for (let i = 0; i < 40; i++) { const s = rnd(2.0, 5.0); c.push({ kind: 'back-wall', localVel: [s, rnd(0.2, 1.4), rnd(-0.5, 0.5)] }); }
  for (let i = 0; i < 15; i++) { const s = rnd(1.8, 4); c.push({ kind: 'forward-at-dealers', localVel: [rnd(-0.3, 0.8), rnd(0.3, 1.2), -s] }); }
  for (let i = 0; i < 10; i++) c.push({ kind: 'diagonal', localVel: [rnd(1.5, 3), rnd(0.3, 1), -rnd(1.2, 2.5)] });
  for (let i = 0; i < 8; i++) c.push({ kind: 'soft-lob', localVel: [rnd(0.55, 0.9), rnd(0.2, 0.5), rnd(-0.1, 0.1)] });
  return c;
};
const placements = [[0, 0, 0], [2.0, -1.0, 90], [-1.5, 3.0, -135], [0.7, 0.4, 180]];
const summary = []; const all = [];
for (const [x, z, yaw] of placements) {
  const pl = await p.evaluate(([x, z, yaw]) => window.__craps.placeTable(x, z, yaw), [x, z, yaw]);
  const res = await p.evaluate((cases) => window.__craps.stressThrows(cases), mk());
  all.push(...res.map((r) => ({ placement: [x, z, yaw], ...r })));
  const by = {};
  for (const r of res) { const k = r.kind; by[k] = by[k] || { n: 0, thrown: 0, short: 0, wall: 0, back: 0, offTable: 0 }; const o = by[k]; o.n++; if (r.thrown) o.thrown++; if (r.short) o.short++; if (r.wall) o.wall++; if (r.back) o.back++; if (r.thrown && !r.onTable) o.offTable++; }
  summary.push({ placement: `pos(${x},${z}) yaw ${yaw}°`, ...by });
}
// one real async throw through the normal game loop after Move/Rotate
await p.evaluate(() => window.__craps.placeTable(1.2, -0.8, 45));
await p.evaluate(() => { window.__craps.speed = 4; window.__craps.handleVoice('ten on the pass line'); });
await p.waitForFunction(() => window.__craps.phase === 'betting' && window.__craps.game.bets.pass, null, { timeout: 60000 });
await p.evaluate(() => window.__craps.autoRoll());
await p.waitForFunction(() => window.__craps.history.length > 0 || /No roll/.test(document.querySelector('#callout').textContent), null, { timeout: 180000 });
const live = await p.evaluate(() => ({ history: window.__craps.history, callout: document.querySelector('#callout').textContent }));
fs.writeFileSync('/workspace/vision-craps-tools/stress-results.json', JSON.stringify({ summary, all, live, logs }, null, 1));
console.log(JSON.stringify(summary, null, 1)); console.log('live after move/rotate:', JSON.stringify(live)); console.log('logs', logs.slice(-3)); console.log('errors', errs);
const bad = all.filter((r) => r.kind !== 'soft-lob' && r.thrown && r.onTable && r.short);
console.log('wrongly-short (non-lob throws flagged short):', bad.length, bad.slice(0, 3));
await b.close();
