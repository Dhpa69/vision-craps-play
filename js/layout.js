// Table geometry (meters, table-local; origin on the floor under the table center, player stands at +z).
export const FELT_Y = 0.74, RAIL_Y = 0.98, HALF_X = 1.5, HALF_Z = 0.72;
export const DICE_SPOT = { x: -0.45, z: 0.6 };
export const PILE_SPOT = { x: -0.9, z: 0.6 };
export const PLAYER_SPOT = { x: -0.62, z: 1.22 };
export const DEALER_POS = { x: -0.92, z: -1.02 };
export const STICK_POS = { x: 0.05, z: -1.02 };
export const DEALER2_POS = { x: 0.98, z: -1.02 };
export const RACK = { z: 0.795, xs: [-1.34, -1.21, -1.08, -0.95, -0.82], cx: -1.08, denoms: [1, 5, 25, 100, 500] };

const PX0 = -1.22, PX1 = -0.40, PW = (PX1 - PX0) / 6;
export const CORNER_R = 0.26; // rounded "tub" ends
// Each area is one or more rects [x0,x1,z0,z1]; drawing and hit-testing both use these exact rects.
const A_ = (id, rects, extra = {}) => { const r0 = rects[0]; return { id, rects, x0: r0[0], x1: r0[1], z0: r0[2], z1: r0[3], ...extra }; };
export const PLACE_NUMS = [4, 5, 6, 8, 9, 10];
export const AREAS = [
  A_('dontComeBar', [[-1.46, PX0, -0.70, -0.36]]),
  ...PLACE_NUMS.map((n, i) => A_('place' + n, [[PX0 + i * PW, PX0 + (i + 1) * PW, -0.70, -0.36]], { num: n })),
  A_('come', [[-1.34, PX1, -0.36, -0.01]]),
  A_('field', [[-1.34, PX1, -0.01, 0.26]]),
  A_('big6', [[-1.34, -1.26, 0.26, 0.42]]), A_('big8', [[-1.26, -1.18, 0.26, 0.42]]),
  A_('dontPass', [[-1.18, PX1, 0.26, 0.42]]),
  A_('pass', [[-1.34, PX1, 0.42, 0.56], [-1.46, -1.34, -0.36, 0.56]]),
  A_('any7', [[-0.36, 0.36, -0.60, -0.48]]),
  A_('hard6', [[-0.36, 0, -0.48, -0.28]]), A_('hard10', [[0, 0.36, -0.48, -0.28]]),
  A_('hard8', [[-0.36, 0, -0.28, -0.08]]), A_('hard4', [[0, 0.36, -0.28, -0.08]]),
  A_('anyCraps', [[-0.36, 0.36, 0.12, 0.24]]),
];
export const areaById = Object.fromEntries(AREAS.map((a) => [a.id, a]));
const cx = (a) => (a.x0 + a.x1) / 2, cz = (a) => (a.z0 + a.z1) / 2;

// best area for a point: inner > 0 means inside by that margin, < 0 means outside by that distance
export function areaAt(x, z) {
  let best = null;
  for (const a of AREAS) for (const [x0, x1, z0, z1] of a.rects) {
    const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1);
    const d = Math.hypot(dx, dz);
    const inner = d === 0 ? Math.min(x - x0, x1 - x, z - z0, z1 - z) : -d;
    if (!best || inner > best.inner) best = { area: a, inner, dist: d };
  }
  return best;
}
export const onFelt = (x, z) => {
  const ax = Math.abs(x), az = Math.abs(z); if (ax > HALF_X || az > HALF_Z) return false;
  const cxr = HALF_X - CORNER_R, czr = HALF_Z - CORNER_R;
  return !(ax > cxr && az > czr && Math.hypot(ax - cxr, az - czr) > CORNER_R);
};

// Where chips for a bet key sit.
export function betAnchor(key) {
  let m;
  const box = (n) => areaById['place' + n];
  if ((m = key.match(/^place(\d+)$/))) return { x: cx(box(+m[1])), z: -0.43 };
  if ((m = key.match(/^come(\d+)$/))) return { x: cx(box(+m[1])) - 0.025, z: -0.55 };
  if ((m = key.match(/^comeOdds(\d+)$/))) return { x: cx(box(+m[1])) + 0.025, z: -0.55 };
  if ((m = key.match(/^dontCome(\d+)$/))) return { x: cx(box(+m[1])) - 0.03, z: -0.665 };
  if ((m = key.match(/^dontComeOdds(\d+)$/))) return { x: cx(box(+m[1])) + 0.03, z: -0.665 };
  const fixed = { pass: { x: -0.70, z: 0.49 }, passOdds: { x: -0.70, z: 0.60 }, dontPass: { x: -0.62, z: 0.34 }, dontPassOdds: { x: -0.55, z: 0.34 },
    come: { x: -0.62, z: -0.12 }, dontCome: { x: -1.34, z: -0.44 }, field: { x: -0.87, z: 0.2 } };
  if (fixed[key]) return fixed[key];
  const a = areaById[key];
  return a ? { x: cx(a), z: cz(a) } : { x: -0.9, z: 0 };
}
export function puckSpot(point) {
  if (!point) return { x: -1.34, z: -0.62, on: false };
  return { x: cx(areaById['place' + point]), z: -0.665, on: true };
}

// ---------- felt texture ----------
export const PPM = 1600; // 4800 x 2304 px texture
export function drawFelt(canvas) {
  const W = Math.round(HALF_X * 2 * PPM), H = Math.round(HALF_Z * 2 * PPM);
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const FELT = '#5f6b63', LINE = '#ffffff', RED = '#d8141f', YEL = '#ffd21a', INK = '#2a170a', GOLD = '#f2c230';
  const LW = 0.0065; // line width in meters (~10px), same everywhere
  // warm tan felt: base, soft center glow from the overhead light, fine fibre noise
  g.fillStyle = FELT; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W * 0.5, H * 0.5, H * 0.1, W * 0.5, H * 0.5, W * 0.62);
  glow.addColorStop(0, 'rgba(255,240,210,0.16)'); glow.addColorStop(1, 'rgba(10,20,15,0.32)'); g.fillStyle = glow; g.fillRect(0, 0, W, H);
  const img = g.getImageData(0, 0, W, H), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n * 0.8; }
  g.putImageData(img, 0, 0);

  const M = (fn, side = 1) => { g.save(); g.setTransform(side * PPM, 0, 0, PPM, HALF_X * PPM, HALF_Z * PPM); fn(); g.restore(); };
  // text in meters, never mirrored
  const text = (side, s, x, z, size, fill, o = {}) => {
    g.save(); g.setTransform(1, 0, 0, 1, (side * x + HALF_X) * PPM, (z + HALF_Z) * PPM); if (o.rot) g.rotate(side * o.rot);
    g.font = `${o.italic ? 'italic ' : ''}${o.weight || 900} ${Math.round(size * PPM)}px ${o.font || 'Georgia, "Times New Roman", "DejaVu Serif", serif'}`;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if (o.sx) g.scale(o.sx, 1);
    if (o.outline) { g.lineWidth = o.outlineW * PPM; g.strokeStyle = o.outline; g.strokeText(s, 0, 0); }
    g.fillStyle = fill; g.fillText(s, 0, 0); g.restore();
  };
  const strokeRect = ([x0, x1, z0, z1]) => { g.lineWidth = LW; g.strokeStyle = LINE; g.strokeRect(x0, z0, x1 - x0, z1 - z0); };
  const fillRect = ([x0, x1, z0, z1], c) => { g.fillStyle = c; g.fillRect(x0, z0, x1 - x0, z1 - z0); };
  const A = areaById;
  for (const side of [1, -1]) {
    M(() => {
      // pass line band (L-shape with a rounded outer corner like the real layout)
      const [px0, , pz0, pz1] = A.pass.rects[1];
      g.lineWidth = LW; g.strokeStyle = LINE;
      g.beginPath(); g.moveTo(px0, pz0); g.lineTo(px0, pz1 - 0.12); g.quadraticCurveTo(px0, pz1, px0 + 0.12, pz1); g.lineTo(PX1, pz1); g.stroke();
      g.beginPath(); g.moveTo(-1.34, pz0); g.lineTo(-1.34, 0.42); g.lineTo(PX1, 0.42); g.stroke();
      g.beginPath(); g.moveTo(PX1, pz0); g.lineTo(PX1, pz1); g.stroke();
      // don't come bar, place boxes
      strokeRect(A.dontComeBar.rects[0]);
      for (const n of PLACE_NUMS) { const r = A['place' + n].rects[0]; strokeRect(r); g.beginPath(); g.moveTo(r[0], -0.635); g.lineTo(r[1], -0.635); g.lineWidth = LW * 0.6; g.stroke();
        const c = (r[0] + r[1]) / 2; g.lineWidth = LW * 0.5; for (const dx of [-0.035, 0.035]) { g.beginPath(); g.arc(c + dx, -0.6, 0.017, 0, 7); g.stroke(); } }
      // row of come-odds markers along the come box edge
      g.lineWidth = LW * 0.5; for (const n of PLACE_NUMS) { const r = A['place' + n].rects[0]; g.beginPath(); g.arc((r[0] + r[1]) / 2, -0.335, 0.014, 0, 7); g.stroke(); }
      // come, field (curved left end), don't pass, big 6/8
      strokeRect(A.come.rects[0]);
      const [fx0, fx1, fz0, fz1] = A.field.rects[0];
      g.lineWidth = LW; g.beginPath(); g.moveTo(fx1, fz0); g.lineTo(fx0 + 0.1, fz0); g.quadraticCurveTo(fx0, fz0, fx0, fz0 + 0.1); g.lineTo(fx0, fz1); g.lineTo(fx1, fz1); g.lineTo(fx1, fz0); g.stroke();
      strokeRect(A.dontPass.rects[0]);
      fillRect(A.big6.rects[0], 'rgba(255,255,255,0.10)'); fillRect(A.big8.rects[0], 'rgba(255,255,255,0.10)');
      strokeRect(A.big6.rects[0]); strokeRect(A.big8.rects[0]);
      // field number circles for 2 and 12
      g.strokeStyle = RED; g.lineWidth = LW * 0.9;
      for (const x of [-1.24, -0.50]) { g.beginPath(); g.arc(x, 0.1, 0.052, 0, Math.PI * 2); g.stroke(); }
      // dice icon in the bar spots
      g.fillStyle = '#111'; g.beginPath(); g.arc(-1.34, -0.44, 0.03, 0, 7); g.fill();
      g.beginPath(); g.arc(-0.48, 0.34, 0.03, 0, 7); g.fill();
    }, side);
    // ---- text ----
    text(side, "Don't", -1.34, -0.625, 0.036, LINE, { italic: true, weight: 700 }); text(side, 'Come', -1.34, -0.58, 0.036, LINE, { italic: true, weight: 700 }); text(side, 'Bar', -1.34, -0.535, 0.036, LINE, { italic: true, weight: 700 });
    text(side, '⚀ ⚀', -1.34, -0.44, 0.026, '#fff', { font: 'sans-serif', weight: 400 });
    
    const names = { 4: '4', 5: '5', 6: 'SIX', 8: '8', 9: 'NINE', 10: '10' };
    for (const n of PLACE_NUMS) {
      const r = A['place' + n].rects[0]; const c = (r[0] + r[1]) / 2; const word = n === 6 || n === 9;
      text(side, names[n], c, -0.5, word ? 0.058 : 0.105, n === 8 ? RED : GOLD, { outline: n === 8 ? '#fff' : '#3a2a00', outlineW: 0.005, sx: word ? 0.82 : 1 });
      text(side, '', c, -0.66, 0.016, LINE); text(side, n === 4 || n === 10 ? 'PAYS 9 TO 5' : n === 5 || n === 9 ? 'PAYS 7 TO 5' : 'PAYS 7 TO 6', c, -0.66, 0.016, LINE, { weight: 700 });
    }
    text(side, 'COME', -0.87, -0.17, 0.24, RED, { outline: '#fff', outlineW: 0.012, sx: 1.3, weight: 900 });
    ['2', '3', '4', '9', '10', '11', '12'].forEach((s, i) => {
      const x = -1.24 + i * ((-0.50 + 1.24) / 6);
      text(side, s, x, 0.1, 0.08, YEL, { outline: '#7a0c0c', outlineW: 0.008, weight: 900 });
    });
    text(side, 'FIELD', -0.87, 0.21, 0.075, RED, { outline: '#fff', outlineW: 0.007, sx: 1.35, weight: 900 });
    text(side, 'PAYS DOUBLE', -1.24, 0.185, 0.016, LINE, { weight: 700 }); text(side, 'PAYS TRIPLE', -0.50, 0.185, 0.016, LINE, { weight: 700 });
    text(side, '6', -1.30, 0.345, 0.095, RED, { outline: '#fff', outlineW: 0.006, weight: 900 }); text(side, '8', -1.22, 0.345, 0.095, RED, { outline: '#fff', outlineW: 0.006, weight: 900 }); text(side, 'BIG', -1.26, 0.283, 0.018, LINE, { weight: 700 });
    text(side, "Don't Pass Bar", -0.83, 0.34, 0.058, LINE, { italic: true, weight: 800, font: 'Georgia, "Times New Roman", serif' });
    text(side, '⚅ ⚅', -0.48, 0.34, 0.026, '#fff', { font: 'sans-serif', weight: 400 });
    text(side, 'PASS LINE', -0.86, 0.492, 0.11, RED, { outline: '#fff', outlineW: 0.01, sx: 1.4, weight: 900 });
    text(side, 'PASS LINE', -1.40, 0.08, 0.075, RED, { outline: '#fff', outlineW: 0.007, rot: -Math.PI / 2, sx: 1.2, weight: 900 });
  }
  // ---- center proposition box (dense, with dice icons) ----
  M(() => {
    g.fillStyle = 'rgba(0,0,0,0.10)'; g.fillRect(-0.36, -0.60, 0.72, 1.0);
    g.fillStyle = 'rgba(255,210,26,0.85)'; g.fillRect(-0.36, -0.60, 0.72, 0.12); g.fillRect(-0.36, 0.12, 0.72, 0.12); // yellow-highlighted one-roll bets
    g.lineWidth = LW; g.strokeStyle = LINE; g.strokeRect(-0.36, -0.60, 0.72, 1.0);
    for (const id of ['any7', 'hard6', 'hard10', 'hard8', 'hard4', 'anyCraps']) strokeRect(A[id].rects[0]);
    // horn row & C/E row (decorative)
    g.strokeRect(-0.36, -0.08, 0.18, 0.2); g.strokeRect(-0.18, -0.08, 0.18, 0.2); g.strokeRect(0, -0.08, 0.18, 0.2); g.strokeRect(0.18, -0.08, 0.18, 0.2);
    g.strokeRect(-0.36, 0.24, 0.72, 0.16);
  });
  const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
  const die = (x, z, v, s = 0.045) => M(() => {
    g.fillStyle = '#fff'; g.strokeStyle = '#333'; g.lineWidth = 0.0015;
    g.beginPath(); g.roundRect(x - s / 2, z - s / 2, s, s, s * 0.18); g.fill(); g.stroke();
    g.fillStyle = RED; PIPS[v].forEach(([px, pz]) => { g.beginPath(); g.arc(x + px * s * 0.26, z + pz * s * 0.26, s * 0.09, 0, 7); g.fill(); });
  });
  const pair = (cxm, czm, a, b, s) => { die(cxm - s * 0.58, czm, a, s); die(cxm + s * 0.58, czm, b, s); };
  text(1, 'SEVEN', 0, -0.553, 0.054, RED, { sx: 1.25, weight: 900 }); text(1, '4 TO 1', 0, -0.505, 0.02, INK, { weight: 800 });
  for (const [id, v, pay] of [['hard6', 3, '9 TO 1'], ['hard10', 5, '7 TO 1'], ['hard8', 4, '9 TO 1'], ['hard4', 2, '7 TO 1']]) {
    const r = A[id].rects[0], c = (r[0] + r[1]) / 2, z = (r[2] + r[3]) / 2; pair(c, z - 0.02, v, v, 0.06);
    text(1, pay, c, z + 0.065, 0.022, LINE, { weight: 800 });
  }
  [[-0.27, 1, 1, '30 TO 1'], [-0.09, 1, 2, '15 TO 1'], [0.09, 6, 6, '30 TO 1'], [0.27, 5, 6, '15 TO 1']].forEach(([x, a, b, p]) => { pair(x, 0.0, a, b, 0.045); text(1, p, x, 0.07, 0.018, LINE, { weight: 800 }); });
  text(1, 'ANY CRAPS', 0, 0.165, 0.046, RED, { sx: 1.2, weight: 900 }); text(1, '7 TO 1', 0, 0.213, 0.018, INK, { weight: 800 });
  M(() => { g.strokeStyle = LINE; g.lineWidth = LW * 0.8; [-0.24, -0.08, 0.08, 0.24].forEach((x) => { g.beginPath(); g.arc(x, 0.32, 0.045, 0, 7); g.stroke(); }); });
  text(1, 'ONE ROLL BETS', 0, 0.383, 0.02, LINE, { weight: 700 });
  ['C', 'E', 'C', 'E'].forEach((s, i) => text(1, s, [-0.24, -0.08, 0.08, 0.24][i], 0.322, 0.05, i % 2 ? RED : YEL, { outline: '#fff', outlineW: 0.004 }));
  // soft ambient-occlusion darkening along the walls
  const ao = (x0, y0, x1, y1) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, 'rgba(30,15,0,0.5)'); gr.addColorStop(1, 'rgba(30,15,0,0)'); return gr; };
  const e = 0.06 * PPM;
  g.fillStyle = ao(0, 0, 0, e); g.fillRect(0, 0, W, e); g.fillStyle = ao(0, H, 0, H - e); g.fillRect(0, H - e, W, e);
  g.fillStyle = ao(0, 0, e, 0); g.fillRect(0, 0, e, H); g.fillStyle = ao(W, 0, W - e, 0); g.fillRect(W - e, 0, e, H);
  return canvas;
}
