import test from 'node:test';
import assert from 'node:assert/strict';
import { Craps } from '../js/rules.js';
import { parseCommand, splitPlace, dealerCount } from '../js/voice.js';
import { areaAt, betAnchor, AREAS } from '../js/layout.js';

const g = (bets = {}, point = null, bank = 1000) => new Craps({ bank, point, bets });
const ev = (r, key) => r.events.find((e) => e.key === key);

test('come-out: 7 and 11 win pass, lose dont pass', () => {
  for (const [d1, d2] of [[3, 4], [5, 6]]) {
    const c = g({ pass: 10, dontPass: 10 }, null, 980); const r = c.roll(d1, d2);
    assert.equal(ev(r, 'pass').type, 'win'); assert.equal(ev(r, 'dontPass').type, 'lose');
    assert.equal(c.bank, 1000); assert.equal(c.point, null);
  }
});
test('come-out craps: 2,3 lose pass & win dont; 12 pushes dont pass', () => {
  let c = g({ pass: 10, dontPass: 10 }, null, 980); let r = c.roll(1, 1);
  assert.equal(ev(r, 'pass').type, 'lose'); assert.equal(ev(r, 'dontPass').type, 'win'); assert.equal(c.bank, 1000);
  c = g({ pass: 10, dontPass: 10 }, null, 980); r = c.roll(6, 6);
  assert.equal(ev(r, 'dontPass').type, 'push'); assert.equal(c.bets.dontPass, 10); assert.equal(c.bank, 980);
  assert.match(r.callout, /Twelve/);
});
test('point established, then hit: pass + true odds', () => {
  const c = new Craps(); c.placeBet('pass', 10);
  let r = c.roll(4, 2); assert.equal(c.point, 6); assert.match(r.callout, /point is six/i);
  assert.ok(c.placeBet('passOdds', 50).ok); assert.equal(c.canBet('passOdds', 1).ok, false, '5x max on 6');
  r = c.roll(5, 1); assert.equal(r.pointEvent, 'hit');
  // 10 even + 50 odds at 6:5 = 60
  assert.equal(c.bank, 1000 + 10 + 60); assert.equal(c.point, null);
});
test('seven out loses pass & odds, wins dont pass + lay odds', () => {
  const c = g({ pass: 10, passOdds: 30, dontPass: 10, dontPassOdds: 60 }, 4, 890);
  const r = c.roll(3, 4); assert.equal(r.pointEvent, 'sevenOut'); assert.match(r.callout, /Seven out/);
  // dont pass 10 + 10, lay 60 on 4 pays 30 -> 60+30
  assert.equal(c.bank, 890 + 20 + 90); assert.deepEqual(c.bets, {});
});
test('odds payouts for every point', () => {
  const want = { 4: 20, 5: 15, 6: 12, 8: 12, 9: 15, 10: 20 }; // $10 odds
  for (const p of [4, 5, 6, 8, 9, 10]) {
    const c = g({ pass: 10, passOdds: 10 }, p, 980);
    const d1 = Math.min(6, p - 1), r = c.roll(d1, p - d1);
    assert.equal(ev(r, 'passOdds').profit, want[p], `odds on ${p}`);
  }
  const lay = { 4: 5, 5: 6.66, 6: 8.33, 8: 8.33, 9: 6.66, 10: 5 };
  for (const p of [4, 5, 6, 8, 9, 10]) { const c = g({ dontPass: 10, dontPassOdds: 10 }, p, 980); const r = c.roll(3, 4); assert.equal(ev(r, 'dontPassOdds').profit, lay[p]); }
});
test('place bets: payouts, stay up, off on come-out, lose on 7', () => {
  const pays = { 4: 9, 5: 7, 6: 7, 8: 7, 9: 7, 10: 9 };
  for (const n of [4, 5, 6, 8, 9, 10]) {
    const amt = n === 6 || n === 8 ? 6 : 5; const c = g({ ['place' + n]: amt }, 9 === n ? 5 : 9, 1000 - amt);
    const d1 = Math.min(6, n - 1); const r = c.roll(d1, n - d1);
    assert.equal(ev(r, 'place' + n).profit, pays[n], `place ${n}`); assert.equal(c.bets['place' + n], amt, 'stays up');
  }
  for (const [k, amt, n, want] of [['place6', 12, 6, 14], ['place6', 5, 6, 5], ['place6', 21, 6, 24], ['place8', 30, 8, 35], ['place5', 10, 5, 14], ['place9', 25, 9, 35], ['place4', 10, 4, 18], ['place10', 25, 10, 45]]) {
    const cc = g({ [k]: amt }, n === 4 ? 10 : 4, 1000 - amt); const r = cc.roll(...{ 4: [1, 3], 5: [2, 3], 6: [2, 4], 8: [3, 5], 9: [4, 5], 10: [4, 6] }[n]);
    assert.equal(ev(r, k).profit, want, `${amt} on ${n} pays ${want}`); }
  let c = g({ place6: 12 }, null, 988); c.roll(3, 3); assert.equal(c.bets.place6, 12); assert.equal(c.bank, 988, 'off on come-out');
  c = g({ place6: 12 }, 5, 988); c.roll(3, 4); assert.equal(c.bets.place6, undefined);
});
test('field: 2 double, 12 triple, 3/4/9/10/11 even, else lose', () => {
  const exp = { 2: 20, 3: 10, 4: 10, 9: 10, 10: 10, 11: 10, 12: 30 };
  for (let t = 2; t <= 12; t++) {
    const c = g({ field: 10 }, 6, 990); const d1 = Math.max(1, t - 6); const r = c.roll(d1, t - d1);
    if (exp[t]) assert.equal(ev(r, 'field').profit, exp[t], 'field ' + t); else assert.equal(ev(r, 'field').type, 'lose');
    assert.equal(c.bets.field, undefined, 'one roll');
  }
});
test('hardways: win hard, lose easy or 7, off on come-out', () => {
  let c = g({ hard8: 5, hard4: 5 }, 6, 990); let r = c.roll(4, 4);
  assert.equal(ev(r, 'hard8').profit, 45); assert.equal(c.bets.hard8, 5);
  r = c.roll(2, 2); assert.equal(ev(r, 'hard4').profit, 35);
  c = g({ hard8: 5 }, 6, 995); r = c.roll(5, 3); assert.equal(ev(r, 'hard8').type, 'lose');
  c = g({ hard6: 5 }, null, 995); r = c.roll(3, 4); assert.equal(c.bets.hard6, 5, 'off on come-out');
  c = g({ hard10: 5 }, 4, 995); r = c.roll(5, 5); assert.equal(ev(r, 'hard10').profit, 35);
});
test('any 7 4:1, any craps 7:1, big 6/8 even', () => {
  let c = g({ any7: 5, anyCraps: 5, big8: 10 }, 5, 980); let r = c.roll(6, 1);
  assert.equal(ev(r, 'any7').profit, 20); assert.equal(ev(r, 'anyCraps').type, 'lose'); assert.equal(ev(r, 'big8').type, 'lose');
  c = g({ anyCraps: 5, big8: 10 }, 5, 985); r = c.roll(1, 2); assert.equal(ev(r, 'anyCraps').profit, 35);
  r = c.roll(5, 3); assert.equal(ev(r, 'big8').profit, 10); assert.equal(c.bets.big8, 10);
});
test('come bet travels to number, then wins with odds', () => {
  const c = g({ pass: 10 }, 4, 990); assert.ok(c.placeBet('come', 10).ok);
  let r = c.roll(3, 3); assert.equal(c.bets.come6, 10); assert.equal(ev(r, 'come').type, 'move');
  assert.ok(c.placeBet('comeOdds6', 25).ok);
  r = c.roll(4, 2); assert.equal(ev(r, 'come6').type, 'win'); assert.equal(ev(r, 'comeOdds6').profit, 30);
  assert.equal(c.bank, 990 - 10 - 25 + 20 + 25 + 30);
});
test('come odds are off on the come-out: returned on 7', () => {
  const c = g({ come6: 10, comeOdds6: 20 }, null, 970); const r = c.roll(3, 4);
  assert.equal(ev(r, 'come6').type, 'lose'); assert.equal(ev(r, 'comeOdds6').type, 'return'); assert.equal(c.bank, 990);
});
test('come: 7/11 win, craps lose; dont come: 2/3 win, 12 push, then travels and wins on 7', () => {
  let c = g({ pass: 5, come: 10 }, 8, 985); let r = c.roll(5, 6); assert.equal(ev(r, 'come').type, 'win');
  c = g({ pass: 5, come: 10 }, 8, 985); r = c.roll(1, 2); assert.equal(ev(r, 'come').type, 'lose');
  c = g({ dontCome: 10 }, 8, 990); r = c.roll(6, 6); assert.equal(ev(r, 'dontCome').type, 'push'); assert.equal(c.bets.dontCome, 10);
  r = c.roll(2, 3); assert.equal(c.bets.dontCome5, 10);
  assert.ok(c.placeBet('dontComeOdds5', 30).ok);
  r = c.roll(3, 4); assert.equal(ev(r, 'dontCome5').type, 'win'); assert.equal(ev(r, 'dontComeOdds5').profit, 20);
});
test('bet validation & take-downs', () => {
  const c = new Craps();
  assert.equal(c.canBet('come', 5).ok, false); assert.equal(c.canBet('passOdds', 5).ok, false); assert.equal(c.canBet('pass', 2000).ok, false);
  c.placeBet('pass', 10); c.roll(2, 2);
  assert.equal(c.canBet('pass', 5).ok, false, 'no new pass after point');
  assert.equal(c.takeDown('pass'), 0, 'contract bet');
  c.placeBet('place8', 12); assert.equal(c.takeDown('place8'), 12); assert.equal(c.bank, 990);
  c.placeBet('passOdds', 20); assert.equal(c.takeDown('passOdds'), 20);
});
test('bankroll starts at $1,000 and serializes', () => {
  const c = new Craps(); assert.equal(c.bank, 1000);
  c.placeBet('field', 5); const c2 = new Craps(JSON.parse(JSON.stringify(c))); assert.equal(c2.bank, 995); assert.equal(c2.bets.field, 5);
});
test('voice parser', () => {
  const P = (t, ctx) => parseCommand(t, ctx);
  assert.deepEqual(P('twenty-five on the pass line').bets, { pass: 25 });
  assert.deepEqual(P('hundred on the six').bets, { place6: 100 });
  assert.deepEqual(P('odds fifty', { bets: { pass: 10 } }).bets, { passOdds: 50 });
  assert.deepEqual(P('$32 across').bets, { place4: 5, place5: 5, place6: 6, place8: 6, place9: 5, place10: 5 });
  assert.deepEqual(P('12 six and eight').bets, { place6: 6, place8: 6 });
  assert.deepEqual(P('a hundred on the hard eight').bets, { hard8: 100 });
  assert.deepEqual(P('five hundred on the field').bets, { field: 500 });
  assert.deepEqual(P("ten on the don't pass").bets, { dontPass: 10 });
  assert.deepEqual(P('five any craps').bets, { anyCraps: 5 });
  assert.deepEqual(P('twenty on the come').bets, { come: 20 });
  assert.deepEqual(P('give me twenty five odds on the come six', { bets: { come6: 10 } }).bets, { comeOdds6: 25 });
  assert.deepEqual(P('thirty on the six').bets, { place6: 30 });
  assert.equal(P('yes').kind, 'confirm'); assert.equal(P('no thanks').yes, false);
  assert.equal(P('hello there').kind, 'unknown');
  const B = { place4: 10, place9: 5, pass: 10 };
  assert.deepEqual(P('place the 6 and 8 for $12 each').bets, { place6: 12, place8: 12 });
  assert.deepEqual(P('press the 9', { bets: B }), { kind: 'press', keys: ['place9'], amount: null });
  assert.deepEqual(P('take down my 4', { bets: B }), { kind: 'down', keys: ['place4'] });
  assert.deepEqual(P('pass line $10').bets, { pass: 10 });
  assert.deepEqual(P('odds $20', { bets: B }).bets, { passOdds: 20 });
  assert.deepEqual(P('come bet', { unit: 5 }).bets, { come: 5 });
  assert.equal(P('same bet').kind, 'same');
  assert.deepEqual(P('across for $44').bets, { place4: 5, place5: 5, place6: 12, place8: 12, place9: 5, place10: 5 });
  assert.deepEqual(P('hard 8 for $5').bets, { hard8: 5 });
  assert.deepEqual(splitPlace(44, [5, 6, 8, 9]), { bets: { place5: 10, place6: 12, place8: 12, place9: 10 }, change: 0 });
  assert.equal(dealerCount({ place6: 30 }, 'on the six'), 'Thirty on the six');
  assert.equal(dealerCount({ place6: 27, place8: 27 }, 'six and eight'), 'Fifty-four, six and eight');
});
test('table layout: hit zones match drawn boxes & slide resolution', () => {
  assert.equal(areaAt(-0.87, 0.49).area.id, 'pass');
  assert.equal(areaAt(-1.40, 0.0).area.id, 'pass', 'pass line wraps the end');
  assert.equal(areaAt(-0.87, 0.34).area.id, 'dontPass');
  assert.equal(areaAt(-0.87, -0.18).area.id, 'come');
  assert.equal(areaAt(-0.87, 0.1).area.id, 'field');
  assert.equal(areaAt(0.15, -0.38).area.id, 'hard10');
  const near = areaAt(-0.87, 0.575); assert.equal(near.area.id, 'pass'); assert.ok(near.inner < 0, 'just outside -> nearest w/ confirm');
  // every drawn rect's center resolves to its own area, and no two rects overlap
  for (const a of AREAS) for (const [x0, x1, z0, z1] of a.rects) assert.equal(areaAt((x0 + x1) / 2, (z0 + z1) / 2).area.id, a.id, 'center of ' + a.id);
  const rs = AREAS.flatMap((a) => a.rects.map((r) => [a.id, r]));
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) { const [, A] = rs[i], [, B] = rs[j];
    const ov = Math.min(A[1], B[1]) - Math.max(A[0], B[0]) > 1e-6 && Math.min(A[3], B[3]) - Math.max(A[2], B[2]) > 1e-6; assert.ok(!ov, `${rs[i][0]} overlaps ${rs[j][0]}`); }
  for (const a of AREAS) { const p = betAnchor(a.id); assert.equal(areaAt(p.x, p.z).area.id, a.id, 'chip anchor inside ' + a.id); }
  for (const k of ['come6', 'comeOdds6', 'dontCome6', 'place6']) assert.equal(areaAt(betAnchor(k).x, betAnchor(k).z).area.id, 'place6', k);
});
