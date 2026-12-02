import test from 'node:test'; import assert from 'node:assert/strict';
import { HostTable, HOLD_MS } from '../js/table.js';
const mk = () => { const out = []; let t = 0; const T = new HostTable({ code: 'ABCD', send: (pid, m) => out.push([pid, m]), now: () => t }); return { T, out, adv: (ms) => (t += ms) }; };
test('seats, shooter, rotation clockwise after seven-out', () => {
  const { T, out } = mk(); ['a', 'b', 'c'].forEach((p) => T.hello(p, p)); T.sit('a', 0); T.sit('b', 1); T.sit('c', 4);
  assert.equal(T.shooter, 'a'); assert.equal(T.sit('b', 0).ok, false); assert.equal(T.sit('b', 9).ok, false);
  assert.equal(T.throwStart('b'), false); assert.ok(T.throwStart('a')); assert.equal(T.result('b', { d1: 3, d2: 3 }), null);
  let r = T.result('a', { d1: 3, d2: 3 }); assert.equal(r.d1 + r.d2, 6); assert.equal(T.point, 6); assert.equal(T.shooter, 'a');
  T.throwStart('a'); r = T.result('a', { d1: 3, d2: 4 }); assert.equal(r.pointEvent, 'sevenOut'); assert.equal(T.shooter, 'b'); assert.equal(r.shooter, 'b');
  T.throwStart('b'); T.result('b', { d1: 1, d2: 6 }); T.throwStart('b'); T.result('b', { d1: 4, d2: 3 }); // come-out 7 keeps shooter; (point none)
  assert.equal(T.shooter, 'b'); T.throwStart('b'); T.result('b', { d1: 4, d2: 4 }); T.throwStart('b'); r = T.result('b', { d1: 3, d2: 4 }); assert.equal(T.shooter, 'c');
  T.throwStart('c'); T.result('c', { d1: 5, d2: 5 }); T.throwStart('c'); T.result('c', { d1: 6, d2: 1 }); assert.equal(T.shooter, 'a', 'wraps around');
  assert.equal(T.throwStart('a') && T.result('a', { d1: 7, d2: 1 }), null, 'bad faces rejected');
});
test('disconnect holds the seat 60 s, reconnect reclaims, expiry frees; shooter drop passes the dice', () => {
  const { T, adv } = mk(); ['a', 'b'].forEach((p) => T.hello(p, p)); T.sit('a', 2); T.sit('b', 3);
  T.disconnect('a'); assert.equal(T.shooter, 'b'); assert.equal(T.seatOwner[2], 'a'); adv(HOLD_MS - 1000); T.tick(); assert.equal(T.seatOwner[2], 'a');
  T.hello('a', 'a'); assert.equal(T.players.get('a').seat, 2); assert.equal(T.players.get('a').connected, true);
  T.disconnect('a'); adv(HOLD_MS + 1); T.tick(); assert.equal(T.seatOwner[2], null);
});
