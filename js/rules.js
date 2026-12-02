// City-style craps rules engine. Play money only. Pure JS, no DOM.
export const PLACE_PAY = { 4: [9, 5], 5: [7, 5], 6: [7, 6], 8: [7, 6], 9: [7, 5], 10: [9, 5] };
export const ODDS_PAY = { 4: [2, 1], 5: [3, 2], 6: [6, 5], 8: [6, 5], 9: [3, 2], 10: [2, 1] };
export const LAY_PAY = { 4: [1, 2], 5: [2, 3], 6: [5, 6], 8: [5, 6], 9: [2, 3], 10: [1, 2] };
export const HARD_PAY = { 4: [7, 1], 6: [9, 1], 8: [9, 1], 10: [7, 1] };
export const ODDS_MAX = { 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3 }; // 3-4-5x
export const POINTS = [4, 5, 6, 8, 9, 10];
export const START_BANK = 1000;

const cents = (x) => Math.floor(x * 100 + 1e-6) / 100;
const pay = (stake, [n, d]) => cents((stake * n) / d);

export const BET_LABEL = (k) => {
  const m = k.match(/^(place|hard|big|come|dontCome|comeOdds|dontComeOdds)(\d+)$/);
  const names = { pass: 'Pass Line', dontPass: "Don't Pass", passOdds: 'Pass Odds', dontPassOdds: "Don't Pass Odds",
    come: 'Come', dontCome: "Don't Come", field: 'Field', any7: 'Any Seven', anyCraps: 'Any Craps' };
  if (names[k]) return names[k];
  if (!m) return k;
  const n = m[2];
  return { place: `Place ${n}`, hard: `Hard ${n}`, big: `Big ${n}`, come: `Come ${n}`, dontCome: `Don't Come ${n}`,
    comeOdds: `Come ${n} Odds`, dontComeOdds: `Don't Come ${n} Odds` }[m[1]];
};

export class Craps {
  constructor(saved) {
    this.bank = START_BANK; this.point = null; this.bets = {}; this.rolls = 0;
    if (saved) Object.assign(this, { bank: saved.bank, point: saved.point ?? null, bets: { ...(saved.bets || {}) }, rolls: saved.rolls || 0 });
  }
  toJSON() { return { bank: this.bank, point: this.point, bets: this.bets, rolls: this.rolls }; }
  get onTable() { return Object.values(this.bets).reduce((a, b) => a + b, 0); }

  canBet(key, amt) {
    if (!(amt > 0) || !Number.isFinite(amt)) return { ok: false, reason: 'Bet must be more than $0' };
    if (amt > this.bank + 1e-9) return { ok: false, reason: 'Not enough chips' };
    const p = this.point, b = this.bets;
    let m;
    if (key === 'pass' || key === 'dontPass') { if (p) return { ok: false, reason: 'Line bets only on the come-out roll' }; return { ok: true }; }
    if (key === 'come' || key === 'dontCome') { if (!p) return { ok: false, reason: 'Come bets need a point. Use the Pass Line' }; return { ok: true }; }
    if (key === 'passOdds') {
      if (!p || !b.pass) return { ok: false, reason: 'Odds need a Pass Line bet and a point' };
      if ((b.passOdds || 0) + amt > b.pass * ODDS_MAX[p]) return { ok: false, reason: `Max odds is ${ODDS_MAX[p]}x` };
      return { ok: true };
    }
    if (key === 'dontPassOdds') {
      if (!p || !b.dontPass) return { ok: false, reason: "Lay odds need a Don't Pass bet and a point" };
      if ((b.dontPassOdds || 0) + amt > b.dontPass * 6) return { ok: false, reason: 'Max lay is 6x' };
      return { ok: true };
    }
    if ((m = key.match(/^comeOdds(\d+)$/))) {
      const n = +m[1]; const flat = b['come' + n];
      if (!flat) return { ok: false, reason: `No Come bet on ${n}` };
      if ((b[key] || 0) + amt > flat * ODDS_MAX[n]) return { ok: false, reason: `Max odds is ${ODDS_MAX[n]}x` };
      return { ok: true };
    }
    if ((m = key.match(/^dontComeOdds(\d+)$/))) {
      const n = +m[1]; const flat = b['dontCome' + n];
      if (!flat) return { ok: false, reason: `No Don't Come bet on ${n}` };
      if ((b[key] || 0) + amt > flat * 6) return { ok: false, reason: 'Max lay is 6x' };
      return { ok: true };
    }
    if ((m = key.match(/^place(\d+)$/)) && POINTS.includes(+m[1])) return { ok: true };
    if ((m = key.match(/^hard(\d+)$/)) && HARD_PAY[+m[1]]) return { ok: true };
    if (key === 'big6' || key === 'big8' || key === 'field' || key === 'any7' || key === 'anyCraps') return { ok: true };
    return { ok: false, reason: 'Unknown bet' };
  }

  placeBet(key, amt) {
    amt = cents(amt);
    const c = this.canBet(key, amt);
    if (!c.ok) return c;
    this.bank = cents(this.bank - amt);
    this.bets[key] = cents((this.bets[key] || 0) + amt);
    return { ok: true };
  }

  // Contract bets (pass / come once moved) can't be taken down.
  canTakeDown(key) {
    if (!this.bets[key]) return false;
    if (key === 'pass' && this.point) return false;
    if (/^come\d+$/.test(key)) return false;
    return true;
  }
  takeDown(key) {
    if (!this.canTakeDown(key)) return 0;
    const a = this.bets[key]; delete this.bets[key];
    this.bank = cents(this.bank + a);
    // taking down a flat bet takes its odds too
    const m = key.match(/^dontCome(\d+)$/);
    const odds = key === 'dontPass' ? 'dontPassOdds' : key === 'pass' ? 'passOdds' : m ? 'dontComeOdds' + m[1] : null;
    if (odds && this.bets[odds]) return cents(a + this.takeDown(odds));
    return a;
  }

  roll(d1, d2) {
    if (![d1, d2].every((d) => Number.isInteger(d) && d >= 1 && d <= 6)) throw new Error('bad dice');
    const t = d1 + d2, hard = d1 === d2, p = this.point, b = this.bets, ev = [];
    const startBank = this.bank;
    const win = (key, profit, stays = false) => {
      const stake = b[key];
      ev.push({ key, type: 'win', stake, profit, stays });
      this.bank = cents(this.bank + profit + (stays ? 0 : stake));
      if (!stays) delete b[key];
    };
    const lose = (key) => { ev.push({ key, type: 'lose', stake: b[key] }); delete b[key]; };
    const ret = (key) => { ev.push({ key, type: 'return', stake: b[key] }); this.bank = cents(this.bank + b[key]); delete b[key]; };
    const move = (from, to) => { ev.push({ key: from, type: 'move', stake: b[from], to }); b[to] = cents((b[to] || 0) + b[from]); delete b[from]; };

    // 1. one-roll bets
    if (b.field) {
      if (t === 2) win('field', b.field * 2); else if (t === 12) win('field', b.field * 3);
      else if ([3, 4, 9, 10, 11].includes(t)) win('field', b.field); else lose('field');
    }
    if (b.any7) { t === 7 ? win('any7', b.any7 * 4) : lose('any7'); }
    if (b.anyCraps) { [2, 3, 12].includes(t) ? win('anyCraps', b.anyCraps * 7) : lose('anyCraps'); }
    // 2. hardways (off on come-out)
    for (const n of [4, 6, 8, 10]) {
      const k = 'hard' + n; if (!b[k] || !p) continue;
      if (t === n && hard) win(k, pay(b[k], HARD_PAY[n]), true);
      else if (t === 7 || t === n) lose(k);
    }
    // 3. place (off on come-out), big 6/8 (always on)
    for (const n of POINTS) {
      const k = 'place' + n; if (!b[k] || !p) continue;
      if (t === n) win(k, Math.floor(pay(b[k], PLACE_PAY[n]) + 1e-6), true); else if (t === 7) lose(k); // casinos pay place bets in whole dollars
    }
    for (const n of [6, 8]) {
      const k = 'big' + n; if (!b[k]) continue;
      if (t === n) win(k, b[k], true); else if (t === 7) lose(k);
    }
    // 4. established come / don't come bets (come odds off on come-out)
    for (const n of POINTS) {
      const c = 'come' + n, co = 'comeOdds' + n, dc = 'dontCome' + n, dco = 'dontComeOdds' + n;
      if (b[c] && t === n) { win(c, b[c]); if (b[co]) p ? win(co, pay(b[co], ODDS_PAY[n])) : ret(co); }
      else if (b[c] && t === 7) { lose(c); if (b[co]) p ? lose(co) : ret(co); }
      else if (!b[c] && b[co]) ret(co);
      if (b[dc] && t === 7) { win(dc, b[dc]); if (b[dco]) win(dco, pay(b[dco], LAY_PAY[n])); }
      else if (b[dc] && t === n) { lose(dc); if (b[dco]) lose(dco); }
    }
    // 5. pending come / don't come
    if (b.come) {
      if (t === 7 || t === 11) win('come', b.come);
      else if ([2, 3, 12].includes(t)) lose('come');
      else move('come', 'come' + t);
    }
    if (b.dontCome) {
      if (t === 2 || t === 3) win('dontCome', b.dontCome);
      else if (t === 12) ev.push({ key: 'dontCome', type: 'push', stake: b.dontCome });
      else if (t === 7 || t === 11) lose('dontCome');
      else move('dontCome', 'dontCome' + t);
    }
    // 6. line bets
    let callout, pointEvent = null;
    if (!p) {
      if (b.pass) { if (t === 7 || t === 11) win('pass', b.pass); else if ([2, 3, 12].includes(t)) lose('pass'); }
      if (b.dontPass) {
        if (t === 2 || t === 3) win('dontPass', b.dontPass);
        else if (t === 12) ev.push({ key: 'dontPass', type: 'push', stake: b.dontPass });
        else if (t === 7 || t === 11) lose('dontPass');
      }
      if (POINTS.includes(t)) { this.point = t; pointEvent = 'on'; }
    } else if (t === p) {
      if (b.pass) win('pass', b.pass);
      if (b.passOdds) win('passOdds', pay(b.passOdds, ODDS_PAY[p]));
      if (b.dontPass) lose('dontPass');
      if (b.dontPassOdds) lose('dontPassOdds');
      this.point = null; pointEvent = 'hit';
    } else if (t === 7) {
      if (b.pass) lose('pass');
      if (b.passOdds) lose('passOdds');
      if (b.dontPass) win('dontPass', b.dontPass);
      if (b.dontPassOdds) win('dontPassOdds', pay(b.dontPassOdds, LAY_PAY[p]));
      this.point = null; pointEvent = 'sevenOut';
    }
    // orphan odds safety
    if (!b.pass && b.passOdds) ret('passOdds');
    if (!b.dontPass && b.dontPassOdds) ret('dontPassOdds');

    callout = calloutFor(d1, d2, p, pointEvent);
    this.rolls++;
    return { d1, d2, total: t, hard, prevPoint: p, point: this.point, pointEvent, events: ev, callout, net: cents(this.bank - startBank) };
  }
}

const NUMW = { 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten', 11: 'eleven', 12: 'twelve' };
export function calloutFor(d1, d2, prevPoint, pointEvent) {
  const t = d1 + d2, hard = d1 === d2 && [4, 6, 8, 10].includes(t);
  const hw = hard ? `${cap(NUMW[t])} the hard way!` : '';
  if (pointEvent === 'sevenOut') return 'Seven out! Line away.';
  if (pointEvent === 'hit') return `Winner! ${hard ? hw : cap(NUMW[t]) + '!'} Pay the line.`;
  if (pointEvent === 'on') return `${hard ? hw : cap(NUMW[t]) + '.'} The point is ${NUMW[t]}. Mark it.`;
  if (t === 11) return 'Yo eleven!';
  if (t === 2) return 'Craps! Aces.';
  if (t === 3) return 'Craps three! Ace deuce.';
  if (t === 12) return 'Twelve craps! Boxcars.';
  if (t === 7) return 'Seven! Winner on the come-out. Pay the line.';
  if (hard) return hw;
  if ([3, 4, 9, 10, 11].includes(t)) return `${cap(NUMW[t])}, field roll.`;
  return `${cap(NUMW[t])}${[6, 8].includes(t) ? ' easy' : ''}, no field.`;
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);
