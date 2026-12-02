// Host-side table logic (pure: no DOM, no network). The host's browser is the authority for seats, the shooter,
// the dice result and the point. Wire format is documented in PROTOCOL.md.
import { Craps } from './rules.js?v=2.1';
export const PROTOCOL = 1, SEATS = 6, HOLD_MS = 60000;
const cleanName = (n) => String(n || 'Player').replace(/[^\w .'-]/g, '').trim().slice(0, 14) || 'Player';
export class HostTable {
  constructor({ code, send, now = () => Date.now(), holdMs = HOLD_MS }) {
    Object.assign(this, { code, send, now, holdMs, players: new Map(), seatOwner: Array(SEATS).fill(null), shooter: null, phase: 'idle', seq: 0, tracker: new Craps() });
  }
  get point() { return this.tracker.point; }
  seatsView() { return this.seatOwner.map((pid, seat) => { const p = pid && this.players.get(pid); return p ? { seat, pid, name: p.name, connected: p.connected, bank: p.bank, onTable: p.onTable, bets: p.bets } : { seat, pid: null }; }); }
  view() { return { code: this.code, seats: this.seatsView(), shooter: this.shooter, point: this.point, phase: this.phase, v: PROTOCOL }; }
  all(msg, except = null) { for (const p of this.players.values()) if (p.connected && p.pid !== except) this.send(p.pid, msg); }
  pushSeats() { this.all({ t: 'seats', ...this.view() }); }
  hello(pid, name) {
    let p = this.players.get(pid);
    if (p) { p.connected = true; p.holdUntil = 0; if (name) p.name = cleanName(name); } // reconnect: seat is still ours
    else { p = { pid, name: cleanName(name), seat: null, connected: true, holdUntil: 0, bank: 1000, onTable: 0, bets: {} }; this.players.set(pid, p); }
    this.send(pid, { t: 'welcome', pid, you: pid, ...this.view() });
    this.ensureShooter(); this.pushSeats(); return p;
  }
  sit(pid, seat) {
    const p = this.players.get(pid); if (!p) return { ok: false, err: 'unknown player' };
    if (!Number.isInteger(seat) || seat < 0 || seat >= SEATS) return { ok: false, err: 'bad seat' };
    if (this.seatOwner[seat] && this.seatOwner[seat] !== pid) return { ok: false, err: 'seat taken' };
    if (p.seat !== null) this.seatOwner[p.seat] = null;
    p.seat = seat; this.seatOwner[seat] = pid; this.ensureShooter(); this.pushSeats(); return { ok: true };
  }
  stand(pid) { const p = this.players.get(pid); if (!p) return; if (p.seat !== null) this.seatOwner[p.seat] = null; p.seat = null; this.fixShooter(); this.pushSeats(); }
  state(pid, s) { const p = this.players.get(pid); if (!p) return; p.bank = +s.bank || 0; p.onTable = +s.onTable || 0; p.bets = s.bets && typeof s.bets === 'object' ? s.bets : {}; this.pushSeats(); }
  disconnect(pid) {
    const p = this.players.get(pid); if (!p || !p.connected) return; p.connected = false; p.holdUntil = this.now() + this.holdMs;
    if (p.seat === null) this.players.delete(pid);
    this.fixShooter(); this.pushSeats();
  }
  tick() { // free seats whose 60 s hold ran out
    let changed = false;
    for (const p of [...this.players.values()]) if (!p.connected && this.now() >= p.holdUntil) { if (p.seat !== null) this.seatOwner[p.seat] = null; this.players.delete(p.pid); changed = true; }
    if (changed) { this.fixShooter(); this.pushSeats(); } return changed;
  }
  connectedSeated() { return this.seatOwner.map((pid, seat) => ({ pid, seat })).filter((x) => x.pid && this.players.get(x.pid)?.connected); }
  ensureShooter() { if (!this.shooter || !this.isSeatedConnected(this.shooter)) { const c = this.connectedSeated(); this.shooter = c.length ? c[0].pid : null; } }
  isSeatedConnected(pid) { const p = this.players.get(pid); return !!p && p.connected && p.seat !== null; }
  fixShooter() { // shooter left / dropped: pass the dice clockwise; abort a roll in progress
    if (this.shooter && !this.isSeatedConnected(this.shooter)) { const from = this.players.get(this.shooter)?.seat ?? 0; this.rotate(from); if (this.phase === 'rolling') { this.phase = 'idle'; this.all({ t: 'noroll' }); } }
    this.ensureShooter();
  }
  rotate(fromSeat) { // clockwise = increasing seat index
    for (let k = 1; k <= SEATS; k++) { const pid = this.seatOwner[(fromSeat + k) % SEATS]; if (pid && this.players.get(pid)?.connected) { this.shooter = pid; return; } }
    this.shooter = null;
  }
  throwStart(pid) { if (pid !== this.shooter || this.phase !== 'idle') return false; this.phase = 'rolling'; this.all({ t: 'throw', by: pid }, pid); return true; }
  dice(pid, msg) { if (pid === this.shooter && this.phase === 'rolling') this.all({ t: 'dice', p: msg.p }, pid); }
  noroll(pid) { if (pid !== this.shooter || this.phase !== 'rolling') return false; this.phase = 'idle'; this.all({ t: 'noroll' }, pid); return true; }
  result(pid, { d1, d2, p }) {
    const ok = (d) => Number.isInteger(d) && d >= 1 && d <= 6;
    if (pid !== this.shooter || this.phase !== 'rolling' || !ok(d1) || !ok(d2)) return null;
    const r = this.tracker.roll(d1, d2); this.seq++; this.phase = 'idle';
    const msg = { t: 'roll', d1, d2, total: d1 + d2, by: pid, seq: this.seq, pointEvent: r.pointEvent, p };
    const from = this.players.get(pid).seat; if (r.pointEvent === 'sevenOut') this.rotate(from);
    msg.shooter = this.shooter; this.all(msg); this.pushSeats(); return msg;
  }
}
