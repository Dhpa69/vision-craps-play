// Voice bet parser: "twenty-five on the pass line", "hundred on the six", "odds fifty", "sixty-four across".
const ONES = { zero: 0, oh: 0, one: 1, a: 1, two: 2, to: 2, too: 2, three: 3, four: 4, for: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const NUMWORD = { 4: 'four', 5: 'five', 6: 'six', 8: 'eight', 9: 'nine', 10: 'ten' };
const PLACE_WORDS = { four: 4, '4': 4, five: 5, '5': 5, six: 6, '6': 6, sex: 6, eight: 8, '8': 8, ate: 8, nine: 9, '9': 9, ten: 10, '10': 10 };

export function normalize(text) {
  return (' ' + String(text).toLowerCase() + ' ')
    .replace(/don'?t|do not/g, 'dont')
    .replace(/\$\s*/g, ' ')
    .replace(/(\d),(\d{3})/g, '$1$2')
    .replace(/(\d+)\s*(?:bucks|dollars?)/g, '$1')
    .replace(/[-,.!?]/g, ' ')
    .replace(/\b(bucks|dollars?|please|on|the|my|put|bet|let|me|have|get|i|want|wanna|like|gimme|give|lets|of|to the)\b/g, (w) => ` ${w} `)
    .replace(/\s+/g, ' ').trim();
}

// Read a spoken number starting at tokens[i]. Returns {value, next} or null.
export function readNumber(tok, i) {
  const t0 = tok[i];
  if (t0 === undefined) return null;
  if (/^\d+(\.\d+)?$/.test(t0)) {
    let v = parseFloat(t0), j = i + 1;
    if (tok[j] === 'hundred') { v *= 100; j++; }
    if (tok[j] === 'thousand') { v *= 1000; j++; }
    return { value: v, next: j };
  }
  const NUM_EXCL = ['a', 'oh', 'to', 'too', 'for'];
  const isNumWord = (w) => w in TENS || (w in ONES && !NUM_EXCL.includes(w)) || w === 'hundred';
  let value = 0, group = 0, any = false, last = null, j = i;
  while (j < tok.length) {
    const w = tok[j];
    if (w === 'a' && !any && (tok[j + 1] === 'hundred' || tok[j + 1] === 'thousand')) { group = 1; any = true; last = 'unit'; j++; continue; }
    if (w === 'and' && last === 'hundred' && isNumWord(tok[j + 1] || '')) { j++; continue; }
    if (w in TENS && (last === null || last === 'hundred' || last === 'thousand')) { group += TENS[w]; last = 'tens'; any = true; j++; continue; }
    if (w in ONES && !NUM_EXCL.includes(w) && (last === null || last === 'hundred' || last === 'thousand' || (last === 'tens' && ONES[w] > 0 && ONES[w] < 10))) { group += ONES[w]; last = 'unit'; any = true; j++; continue; }
    if (w === 'hundred' && (last === null || (last === 'unit' && group < 10))) { group = (any ? group : 1) * 100; last = 'hundred'; any = true; j++; continue; }
    if (w === 'thousand' && any) { value += group * 1000; group = 0; last = 'thousand'; j++; continue; }
    break;
  }
  if (!any) return null;
  return { value: value + group, next: j };
}

const UNIT = (n) => (n === 6 || n === 8 ? 6 : 5);
// Split an amount across place numbers the way a dealer would: $32 across = 5/5/6/6/5/5,
// $44 across = 5/5/12/12/5/5, $44 inside = 10/12/12/10. Leftover comes back as change.
export function splitPlace(amount, nums) {
  const w = nums.reduce((a, n) => a + UNIT(n), 0);
  const out = {};
  const k = Math.floor(amount / w);
  const sameUnit = nums.every((n) => UNIT(n) === UNIT(nums[0]));
  if (sameUnit || k < 1) { const each = Math.floor(amount / nums.length); if (each < 1) return { bets: {}, change: amount }; nums.forEach((n) => (out['place' + n] = each)); }
  else {
    nums.forEach((n) => (out['place' + n] = k * UNIT(n)));
    let rem = amount - k * w;
    // upgrade in pairs the way dealers do: 6/8 first, then 5/9, then 4/10
    for (const pair of [[6, 8], [5, 9], [4, 10]]) { const ps = pair.filter((n) => nums.includes(n)); if (!ps.length) continue; const cost = ps.reduce((a, n) => a + UNIT(n), 0); while (rem >= cost) { ps.forEach((n) => (out['place' + n] += UNIT(n))); rem -= cost; } }
  }
  const used = Object.values(out).reduce((a, b) => a + b, 0);
  return { bets: out, change: Math.round((amount - used) * 100) / 100 };
}

const TARGET_RE = /\b(pass|line|come|field|odds|hard|big|any|craps|across|inside|outside|place|seven|yo|eleven)\b/;
// Find a bet key for a spoken target number among the player's current bets ("take down my 4", "press the 9").
function keysFor(s, tok, b) {
  const keys = [];
  if (/\b(everything|all( my)?( bets)?|all of (it|them))\b/.test(s)) return Object.keys(b).filter((k) => b[k] > 0);
  const hard = s.match(/\bhard (four|4|six|6|eight|8|ten|10)\b/g) || [];
  for (const h of hard) keys.push('hard' + PLACE_WORDS[h.split(' ')[1]]);
  const s2 = s.replace(/\bhard (four|4|six|6|eight|8|ten|10)\b/g, ' ').replace(/\bbig (six|6|eight|8)\b/g, (m) => { keys.push('big' + PLACE_WORDS[m.split(' ')[1]]); return ' '; });
  if (/\bfield\b/.test(s2)) keys.push('field');
  if (/\bodds\b/.test(s2) && !/\bcome\b/.test(s2)) keys.push(b.dontPassOdds && !b.passOdds ? 'dontPassOdds' : 'passOdds');
  if (/\b(inside)\b/.test(s2)) [5, 6, 8, 9].forEach((n) => keys.push('place' + n));
  if (/\b(across|place bets|my places)\b/.test(s2)) [4, 5, 6, 8, 9, 10].forEach((n) => keys.push('place' + n));
  for (const w of s2.split(' ')) if (w in PLACE_WORDS) { const n = PLACE_WORDS[w]; keys.push(b['place' + n] ? 'place' + n : b['comeOdds' + n] ? 'comeOdds' + n : 'place' + n); }
  return [...new Set(keys)];
}

// ctx: { point, bets, unit, lastBets }
export function parseCommand(text, ctx = {}) {
  const raw = String(text).toLowerCase();
  const s = normalize(text);
  const tok = s.split(' ');
  const b = ctx.bets || {};
  if (/^(yes|yeah|yep|yup|correct|right|do it|sure|ok|okay|that's right|thats right)\b/.test(s)) return { kind: 'confirm', yes: true };
  if (/^(no|nope|cancel|never mind|nevermind|wrong)\b/.test(s)) return { kind: 'confirm', yes: false };
  if (/\b(same bets?|same again|same as (last|before)|repeat (my |the |that )?bets?|rebet|do it again)\b/.test(s)) return { kind: 'same' };
  if (/\b(take\b.*\b(down|off)|turn off|pull (down|off)|remove|cancel my)\b/.test(s)) return { kind: 'down', keys: keysFor(s.replace(/\b(take|down|off|turn|pull|remove|cancel)\b/g, ' '), tok, b) };
  if (/\b(roll|shoot|dice)\b/.test(s) && !/\bon\b/.test(s)) return { kind: 'roll' };

  // ---- amount: "$12", "for twelve", "twelve each", else the first number phrase that isn't a target number
  let amount = null, before = -1, after = -1;
  const m$ = raw.match(/\$\s*(\d[\d,]*(?:\.\d+)?)/);
  if (m$) { const v = m$[1].replace(/,/g, ''); const i = tok.indexOf(v); if (i >= 0) { const r = readNumber(tok, i); amount = r.value; before = i; after = r.next; } }
  if (amount == null) for (let i = 0; i < tok.length - 1; i++) if (tok[i] === 'for') { const r = readNumber(tok, i + 1); if (r && r.value > 0) { amount = r.value; before = i + 1; after = r.next; break; } }
  if (amount == null) for (let i = 0; i < tok.length; i++) {
    // skip number words that are clearly a target ("hard six", "the six", "big eight", "6 and 8")
    if (['hard', 'the', 'big', 'come', 'place', 'my', 'press', 'and'].includes(tok[i - 1]) && tok[i] in PLACE_WORDS) continue;
    const r = readNumber(tok, i);
    if (r && r.value > 0) { amount = r.value; before = i; after = r.next; break; }
  }
  const each = /\b(each|apiece|a piece|per number)\b/.test(s);
  const rest = tok.filter((_, i) => i < before || i >= after);
  const all = ' ' + rest.join(' ') + ' ';
  const has = (re) => re.test(all);
  const nums = [];
  for (const w of rest) if (w in PLACE_WORDS && !nums.includes(PLACE_WORDS[w])) nums.push(PLACE_WORDS[w]);

  if (/\bpress\b/.test(s)) { const keys = keysFor(rest.join(' ').replace(/\bpress\b/g, ' '), rest, b); return { kind: 'press', keys, amount }; }

  let assumed = false;
  if (amount == null) {
    if (!TARGET_RE.test(s) && !nums.length) return { kind: 'unknown', text: s };
    assumed = true;
    if (has(/\bodds\b/)) amount = (has(/\bdont\b/) ? b.dontPass : b.pass) || b.pass || b.dontPass || ctx.unit || 5;
    else amount = ctx.unit || 5;
  }
  const out = (bets, label, change = 0) => ({ kind: 'bet', amount, bets, label, change, assumed });

  if (has(/\bodds\b/)) {
    if (has(/\bcome\b/) && nums.length) {
      const n = nums[0];
      if (b['dontCome' + n] && !b['come' + n]) return out({ ['dontComeOdds' + n]: amount }, `odds on the don't come ${NUMWORD[n]}`);
      return out({ ['comeOdds' + n]: amount }, `odds on the come ${NUMWORD[n]}`);
    }
    if (has(/\bdont\b/) || (b.dontPass && !b.pass)) return out({ dontPassOdds: amount }, "lay odds on the don't pass");
    return out({ passOdds: amount }, 'odds on the pass line');
  }
  if (has(/\bdont (pass|bar)\b|\bdont\b(?! come)/) && !has(/\bdont come\b/)) return out({ dontPass: amount }, "on the don't pass");
  if (has(/\bdont come\b/)) return out({ dontCome: amount }, "on the don't come");
  if (has(/\bpass\b|\bline\b/)) return out({ pass: amount }, 'on the pass line');
  if (has(/\bfield\b/)) return out({ field: amount }, 'on the field');
  if (has(/\bany (seven|7)\b|\bbig red\b/)) return out({ any7: amount }, 'any seven');
  if (has(/\b(any )?craps\b/)) return out({ anyCraps: amount }, 'any craps');
  if (has(/\bhard ?ways\b/)) { const e = each ? amount : Math.floor(amount / 4); return out({ hard4: e, hard6: e, hard8: e, hard10: e }, 'all the hardways', each ? 0 : amount - e * 4); }
  const hm = s.match(/\bhard (four|4|six|6|eight|8|ten|10)\b/);
  if (hm) { const n = PLACE_WORDS[hm[1]]; return out({ ['hard' + n]: amount }, `on the hard ${NUMWORD[n]}`); }
  if (has(/\bbig (six|6)\b/)) return out({ big6: amount }, 'on the big six');
  if (has(/\bbig (eight|8)\b/)) return out({ big8: amount }, 'on the big eight');
  if (has(/\bcome\b/)) return out({ come: amount }, 'on the come');
  let set = null, name = '';
  if (has(/\bacross\b/)) { set = [4, 5, 6, 8, 9, 10]; name = 'across'; }
  else if (has(/\binside\b/)) { set = [5, 6, 8, 9]; name = 'inside'; }
  else if (has(/\boutside\b/)) { set = [4, 5, 9, 10]; name = 'outside'; }
  else if (nums.length) { set = nums; name = nums.length === 1 ? `on the ${NUMWORD[nums[0]]}` : nums.map((n) => NUMWORD[n]).join(' and ').replace(/ and (?=.* and )/g, ', '); }
  if (set) {
    if (assumed && set.length > 1) { const bets = {}; set.forEach((n) => (bets['place' + n] = UNIT(n))); return out(bets, name); } // "place the six and eight" -> one unit each
    if (each || set.length === 1) { const bets = {}; set.forEach((n) => (bets['place' + n] = amount)); return out(bets, set.length > 1 ? `${numWords(amount)} each, ${name}` : name); }
    const sp = splitPlace(amount, set);
    return out(sp.bets, name, sp.change);
  }
  return { kind: 'unknown', amount, text: s };
}

// "55" -> "fifty-five", used by the dealer count.
export function sayMoney(v) {
  v = Math.round(v * 100) / 100;
  const whole = Math.floor(v), c = Math.round((v - whole) * 100);
  const w = numWords(whole);
  return c ? `${w} dollars and ${numWords(c)} cents` : w;
}
export function numWords(n) {
  const o = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const t = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  if (n < 20) return o[n];
  if (n < 100) return t[Math.floor(n / 10)] + (n % 10 ? '-' + o[n % 10] : '');
  if (n < 1000) return o[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' ' + numWords(n % 100) : '');
  return numWords(Math.floor(n / 1000)) + ' thousand' + (n % 1000 ? ' ' + numWords(n % 1000) : '');
}
// Dealer count line: { place6: 30 } -> "Thirty on the six"; {place6:24, place8:24} -> "Forty-eight, six and eight"
export function dealerCount(bets, label) {
  const total = Object.values(bets).reduce((a, b) => a + b, 0);
  const keys = Object.keys(bets);
  const placeOnly = keys.every((k) => /^place\d+$/.test(k));
  const s = placeOnly && keys.length > 1 && / and /.test(label) ? `${sayMoney(total)}, ${label}` : `${sayMoney(total)} ${label}`;
  return s[0].toUpperCase() + s.slice(1);
}
