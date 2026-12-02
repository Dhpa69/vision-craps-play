// Builds the table, characters, chips and dice meshes.
import * as THREE from 'three';
import { FELT_Y, RAIL_Y, HALF_X, HALF_Z, drawFelt, RACK, CORNER_R } from './layout.js';
import { RoundedBoxGeometry } from 'three/addons/RoundedBoxGeometry.js';

export const CHIP = { r: 0.0195, h: 0.0036 };
export const CHIP_COLORS = { 1: ['#f4f1ea', '#2b5fb8'], 5: ['#c8202c', '#ffffff'], 25: ['#1f8a3c', '#ffffff'], 100: ['#151515', '#ffffff'], 500: ['#6b2a9e', '#f2d36b'] };
export const DENOMS = [500, 100, 25, 5, 1];

function roundedRect(w, h, r) {
  const s = new THREE.Shape(); const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
}
function ring(outerW, outerH, outerR, innerW, innerH, innerR) {
  const s = roundedRect(outerW, outerH, outerR); s.holes.push(roundedRect(innerW, innerH, innerR)); return s;
}
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...o });

export function buildTable() {
  const g = new THREE.Group(); g.name = 'table';
  // felt
  const tex = new THREE.CanvasTexture(drawFelt(document.createElement('canvas')));
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const feltShape = roundedRect(HALF_X * 2, HALF_Z * 2, CORNER_R);
  const feltGeo = new THREE.ShapeGeometry(feltShape, 24);
  { const pos = feltGeo.attributes.position, uv = feltGeo.attributes.uv; for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + HALF_X) / (HALF_X * 2), (pos.getY(i) + HALF_Z) / (HALF_Z * 2)); }
  tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  const felt = new THREE.Mesh(feltGeo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.96, metalness: 0 }));
  felt.rotation.x = -Math.PI / 2; felt.position.y = FELT_Y; felt.receiveShadow = true; felt.name = 'felt';
  g.add(felt);
  const under = new THREE.Mesh(new THREE.ShapeGeometry(feltShape, 24), std(0x1a1210)); under.rotation.x = -Math.PI / 2; under.position.y = 0.22; g.add(under);
  // raised inner wall that follows the rounded tub
  const wallH = RAIL_Y - FELT_Y - 0.01;
  const pts = feltShape.getSpacedPoints(160);
  const wpos = [], wuv = [], widx = []; let acc = 0;
  pts.forEach((p, i) => { if (i) acc += p.distanceTo(pts[i - 1]); wpos.push(p.x, FELT_Y, -p.y, p.x, FELT_Y + wallH, -p.y); wuv.push(acc / 0.1, 0, acc / 0.1, 1); if (i) { const k = i * 2; widx.push(k - 2, k, k - 1, k, k + 1, k - 1); } });
  const wallGeo = new THREE.BufferGeometry(); wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3)); wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wuv, 2)); wallGeo.setIndex(widx); wallGeo.computeVertexNormals();
  const dc = document.createElement('canvas'); dc.width = 128; dc.height = 64; const dg = dc.getContext('2d');
  { const gr = dg.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#2a2a2a'); gr.addColorStop(0.5, '#151515'); gr.addColorStop(1, '#0c0c0c'); dg.fillStyle = gr; dg.fillRect(0, 0, 128, 64);
    dg.strokeStyle = 'rgba(255,255,255,0.07)'; dg.lineWidth = 2; for (let x = 0; x < 128; x += 32) { dg.beginPath(); dg.moveTo(x, 10); dg.lineTo(x, 54); dg.stroke(); }
    dg.fillStyle = '#b08a3a'; dg.fillRect(0, 2, 128, 3); dg.fillStyle = '#3a2410'; dg.fillRect(0, 58, 128, 6); }
  const dtex = new THREE.CanvasTexture(dc); dtex.wrapS = THREE.RepeatWrapping; dtex.colorSpace = THREE.SRGBColorSpace;
  const wall = new THREE.Mesh(wallGeo, new THREE.MeshStandardMaterial({ map: dtex, side: THREE.DoubleSide, roughness: 0.7 })); wall.receiveShadow = true; g.add(wall);
  // raised diamond "pyramid" rubber on both end walls (dice bounce off these)
  const pyrGeo = new THREE.ConeGeometry(0.018, 0.016, 4); pyrGeo.rotateX(Math.PI / 2); pyrGeo.rotateZ(Math.PI / 4);
  const pyrMat = std(0x1f3a2a, { roughness: 0.55 });
  const perRow = 30, rows = 4, pyr = new THREE.InstancedMesh(pyrGeo, pyrMat, perRow * rows * 2);
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(); let n = 0;
  for (const sx of [1, -1]) for (let r = 0; r < rows; r++) for (let k = 0; k < perRow; k++) {
    const z = -HALF_Z + 0.03 + (k + (r % 2) * 0.5) * ((HALF_Z * 2 - 0.06) / perRow); if (Math.abs(z) > HALF_Z - CORNER_R) { mtx.makeScale(0, 0, 0); pyr.setMatrixAt(n++, mtx); continue; }
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), sx > 0 ? -Math.PI / 2 : Math.PI / 2);
    mtx.compose(new THREE.Vector3(sx * (HALF_X - 0.006), FELT_Y + 0.025 + r * 0.03, z), q, new THREE.Vector3(1, 1, 1)); pyr.setMatrixAt(n++, mtx);
  }
  pyr.castShadow = true; pyr.receiveShadow = true; g.add(pyr);
  // wooden chip-groove ledge right inside the padded rail (flat ring around the tub)
  const GW = 0.11, railW = 0.16, TOPY = RAIL_Y - 0.012;
  const wood = new THREE.MeshPhysicalMaterial({ color: 0x7a4322, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.12 });
  const ledge = new THREE.Mesh(new THREE.ExtrudeGeometry(ring(HALF_X * 2 + GW * 2, HALF_Z * 2 + GW * 2, CORNER_R + GW, HALF_X * 2, HALF_Z * 2, CORNER_R), { depth: 0.03, bevelEnabled: false, curveSegments: 24 }), wood);
  ledge.rotation.x = -Math.PI / 2; ledge.position.y = TOPY - 0.03; ledge.receiveShadow = true; ledge.castShadow = true; g.add(ledge);
  // two carved chip grooves along each long side
  const grooveLen = HALF_X * 2 - CORNER_R * 2 + 0.05;
  for (const sz of [1, -1]) for (const k of [0, 1]) {
    const gr = new THREE.Mesh(new THREE.BoxGeometry(grooveLen, 0.004, 0.034), std(0x2e170a, { roughness: 0.55 }));
    gr.position.set(0, TOPY + 0.001, sz * (HALF_Z + 0.03 + k * 0.05)); gr.receiveShadow = true; g.add(gr);
  }
  // deep, curved, padded black leather armrest on the outside
  const railShape = ring(HALF_X * 2 + (GW + railW) * 2, HALF_Z * 2 + (GW + railW) * 2, CORNER_R + GW + railW, HALF_X * 2 + GW * 2, HALF_Z * 2 + GW * 2, CORNER_R + GW);
  const railGeo = new THREE.ExtrudeGeometry(railShape, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.045, bevelSegments: 10, curveSegments: 28 });
  const rail = new THREE.Mesh(railGeo, new THREE.MeshPhysicalMaterial({ color: 0x111111, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.4, sheen: 0.3, sheenColor: new THREE.Color(0x444444) }));
  rail.rotation.x = -Math.PI / 2; rail.position.y = RAIL_Y - 0.035; rail.castShadow = true; rail.receiveShadow = true; g.add(rail);
  // wooden trim band under the armrest + tall raised sides
  const outerW = HALF_X * 2 + (GW + railW) * 2 + 0.08, outerH = HALF_Z * 2 + (GW + railW) * 2 + 0.08;
  const trim = new THREE.Mesh(new THREE.ExtrudeGeometry(ring(outerW, outerH, CORNER_R + GW + railW + 0.04, HALF_X * 2, HALF_Z * 2, CORNER_R), { depth: 0.07, bevelEnabled: false, curveSegments: 24 }), wood);
  trim.rotation.x = -Math.PI / 2; trim.position.y = RAIL_Y - 0.16; trim.castShadow = true; g.add(trim);
  const sides = new THREE.Mesh(new THREE.ExtrudeGeometry(ring(outerW - 0.06, outerH - 0.06, CORNER_R + GW + railW, HALF_X * 2, HALF_Z * 2, CORNER_R), { depth: RAIL_Y - 0.16 - 0.22, bevelEnabled: false, curveSegments: 24 }), std(0x1a1210, { roughness: 0.6 }));
  sides.rotation.x = -Math.PI / 2; sides.position.y = 0.22; sides.castShadow = true; sides.receiveShadow = true; g.add(sides);
  // wooden chip rack in front of the player
  const rack = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.006, 0.07), std(0x3b1f0e, { roughness: 0.5 }));
  rack.position.set(RACK.cx, TOPY + 0.002, RACK.z); g.add(rack);
  // body / base
  for (const sx of [-1, 1]) {
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.22, 1.1), std(0x24160c)); ped.position.set(sx * 0.95, 0.11, 0); ped.castShadow = true; g.add(ped);
  }
  return g;
}

// ---------- chips ----------
const chipCache = {};
function chipMaterials(d) {
  if (chipCache[d]) return chipCache[d];
  const [base, spot] = CHIP_COLORS[d];
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = base; g.beginPath(); g.arc(64, 64, 64, 0, 7); g.fill();
  g.fillStyle = spot; for (let i = 0; i < 6; i++) { g.save(); g.translate(64, 64); g.rotate((i * Math.PI) / 3); g.fillRect(-9, -64, 18, 18); g.restore(); }
  g.strokeStyle = spot; g.lineWidth = 3; g.beginPath(); g.arc(64, 64, 38, 0, 7); g.stroke();
  g.fillStyle = d === 1 ? '#203a7a' : '#fff'; g.font = 'bold 34px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(d), 64, 66);
  const top = new THREE.CanvasTexture(c); top.colorSpace = THREE.SRGBColorSpace;
  const sc = document.createElement('canvas'); sc.width = 128; sc.height = 8; const sg = sc.getContext('2d');
  sg.fillStyle = base; sg.fillRect(0, 0, 128, 8); sg.fillStyle = spot; for (let i = 0; i < 6; i++) sg.fillRect(i * 21.3, 0, 9, 8);
  const side = new THREE.CanvasTexture(sc); side.colorSpace = THREE.SRGBColorSpace;
  chipCache[d] = [std(0xffffff, { map: side, roughness: 0.5 }), std(0xffffff, { map: top, roughness: 0.5 }), std(0xffffff, { map: top, roughness: 0.5 })];
  return chipCache[d];
}
const chipGeo = new THREE.CylinderGeometry(CHIP.r, CHIP.r, CHIP.h, 24);
export function chipBreakdown(amount) {
  let a = Math.floor(amount + 1e-6); const out = [];
  for (const d of DENOMS) while (a >= d && out.length < 60) { out.push(d); a -= d; }
  return out;
}
// A stack (group) whose origin is at the bottom center of the chips.
export function makeStack(amount, opts = {}) {
  const g = new THREE.Group(); g.userData.amount = amount;
  let chips = chipBreakdown(amount);
  if (!chips.length && amount > 0) chips = [1];
  const maxPer = opts.maxPer || 20;
  chips.forEach((d, i) => {
    const col = Math.floor(i / maxPer), row = i % maxPer;
    const m = new THREE.Mesh(chipGeo, chipMaterials(d));
    m.position.set(col * CHIP.r * 2.1, CHIP.h / 2 + row * CHIP.h, 0); m.rotation.y = Math.random() * 6; m.castShadow = true;
    g.add(m);
  });
  return g;
}
export function makeRackStack(d) {
  const g = new THREE.Group(); g.userData.denom = d;
  for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(chipGeo, chipMaterials(d)); m.position.y = CHIP.h / 2 + i * CHIP.h; m.rotation.y = i; m.castShadow = true; g.add(m); }
  // generous invisible hit area for pinching
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.08, 8), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.03; hit.userData.rackDenom = d; g.add(hit);
  return g;
}

// ---------- dice ----------
export const DIE = 0.024;
const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
// BoxGeometry face order: +x, -x, +y, -y, +z, -z
export const FACE_VALUES = [3, 4, 1, 6, 2, 5];
export function makeDie() {
  const body = new THREE.Mesh(new RoundedBoxGeometry(DIE, DIE, DIE, 3, DIE * 0.16), new THREE.MeshPhysicalMaterial({ color: 0xc40f1b, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05, transmission: 0.15, thickness: 0.01 }));
  body.castShadow = true; body.name = 'die';
  const dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  FACE_VALUES.forEach((v, i) => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#fff'; PIPS[v].forEach(([x, y]) => { g.beginPath(); g.arc(64 + x * 30, 64 + y * 30, 11, 0, 7); g.fill(); });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(DIE * 0.84, DIE * 0.84), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 }));
    const d = new THREE.Vector3(...dirs[i]); pl.position.copy(d).multiplyScalar(DIE / 2 + 0.0002);
    pl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d); pl.name = 'die'; body.add(pl);
  });
  return body;
}

// ---------- characters (stylized low-poly) ----------
export function makePerson({ stick = false, skin = 0xc68a5e, hair = 0x2a1a10, phase = 0 } = {}) {
  const root = new THREE.Group(); const body = new THREE.Group(); root.add(body);
  const white = std(0x5e0a10, { roughness: 0.7 }), vest = new THREE.MeshPhysicalMaterial({ color: 0x3c060a, roughness: 0.5, sheen: 0.5, sheenColor: new THREE.Color(0xff6060) });
  const collar = std(0xf6f6f2, { roughness: 0.7 }); // dark red shirt + darker red vest, white collar
  const pants = std(0x141418), skinM = std(skin, { roughness: 0.6 }), hairM = std(hair, { roughness: 0.9 });
  const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
  // legs + shoes
  for (const sx of [-1, 1]) { add(new THREE.CapsuleGeometry(0.06, 0.72, 4, 10), pants, sx * 0.075, 0.44, 0); add(new THREE.BoxGeometry(0.1, 0.06, 0.2), std(0x0a0a0a, { roughness: 0.3 }), sx * 0.075, 0.03, 0.03); }
  // torso: white shirt with a red vest over it (open V at the chest)
  const torso = add(new THREE.CapsuleGeometry(0.16, 0.34, 6, 16), white, 0, 1.1, 0); torso.scale.set(1, 1, 0.72);
  const vestM = add(new THREE.CapsuleGeometry(0.165, 0.27, 6, 16), vest, 0, 1.06, 0); vestM.scale.set(1.02, 1, 0.75);
  const vee = add(new THREE.CircleGeometry(0.075, 3), collar, 0, 1.3, 0.122); vee.rotation.z = -Math.PI / 2; vee.scale.set(1.3, 0.75, 1);
  add(new THREE.BoxGeometry(0.075, 0.03, 0.02), std(0x101010), 0, 1.355, 0.118); // bow tie
  for (let i = 0; i < 3; i++) add(new THREE.SphereGeometry(0.008, 6, 4), std(0xd4af37, { metalness: 0.8, roughness: 0.3 }), 0, 1.2 - i * 0.07, 0.125);
  add(new THREE.CylinderGeometry(0.05, 0.055, 0.08, 10), skinM, 0, 1.42, 0);
  // head with a face
  const head = new THREE.Group(); head.position.y = 1.55; body.add(head);
  const skull = add(new THREE.SphereGeometry(0.105, 20, 16), skinM, 0, 0, 0, head); skull.scale.set(0.92, 1.08, 0.98);
  const hairM2 = add(new THREE.SphereGeometry(0.11, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.45), hairM, 0, 0.012, -0.008, head); hairM2.rotation.x = -0.3;
  for (const sx of [-1, 1]) {
    add(new THREE.SphereGeometry(0.016, 10, 8), std(0xffffff, { roughness: 0.2 }), sx * 0.037, 0.018, 0.088, head);
    add(new THREE.SphereGeometry(0.009, 8, 6), std(0x20140c, { roughness: 0.1 }), sx * 0.037, 0.018, 0.101, head);
    const brow = add(new THREE.BoxGeometry(0.034, 0.007, 0.01), hairM, sx * 0.037, 0.045, 0.094, head); brow.rotation.z = sx * -0.12;
    add(new THREE.SphereGeometry(0.022, 8, 6), skinM, sx * 0.097, 0.0, 0, head).scale.set(0.5, 1, 0.8); // ears
  }
  const nose = add(new THREE.ConeGeometry(0.014, 0.04, 8), skinM, 0, -0.005, 0.105, head); nose.rotation.x = Math.PI / 2;
  const mouth = add(new THREE.TorusGeometry(0.022, 0.004, 6, 12, Math.PI), std(0x7a2a2a), 0, -0.04, 0.094, head); mouth.rotation.z = Math.PI;
  // arms with sleeves and hands
  const mkArm = (sx) => {
    const sh = new THREE.Group(); sh.position.set(sx * 0.2, 1.33, 0); body.add(sh);
    add(new THREE.SphereGeometry(0.055, 10, 8), white, 0, 0, 0, sh);
    add(new THREE.CapsuleGeometry(0.045, 0.22, 4, 10), white, 0, -0.15, 0, sh);
    const elbow = new THREE.Group(); elbow.position.y = -0.3; sh.add(elbow);
    add(new THREE.CapsuleGeometry(0.04, 0.2, 4, 10), white, 0, -0.13, 0, elbow);
    const hand = add(new THREE.SphereGeometry(0.042, 12, 10), skinM, 0, -0.29, 0.005, elbow); hand.scale.set(0.8, 1.15, 0.6);
    add(new THREE.CapsuleGeometry(0.012, 0.03, 3, 6), skinM, sx * -0.03, -0.27, 0.02, elbow).rotation.z = sx * 0.6; // thumb
    sh.rotation.x = -0.35; elbow.rotation.x = -0.9;
    return { sh, elbow, hand };
  };
  const R = mkArm(-1), L = mkArm(1);
  const person = { root, body, head, R, L, phase };
  if (stick) {
    const s = new THREE.Group(); s.position.copy(R.hand.position); R.elbow.add(s);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.007, 1.25, 8), new THREE.MeshPhysicalMaterial({ color: 0x9a6a35, roughness: 0.35, clearcoat: 0.8 }));
    pole.rotation.x = Math.PI / 2; pole.position.z = 0.6; s.add(pole);
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.007, 6, 12, Math.PI), pole.material); hook.position.set(0, 0, 1.22); hook.rotation.x = Math.PI / 2; s.add(hook);
    s.rotation.x = 0.9; person.stick = s;
  }
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  return person;
}
// gentle breathing / swaying so the crew feels alive
export function idlePerson(p, t) {
  const k = t / 1000 + p.phase;
  p.body.scale.y = 1 + Math.sin(k * 1.6) * 0.006;
  p.head.rotation.y = Math.sin(k * 0.45) * 0.25; p.head.rotation.x = Math.sin(k * 0.7) * 0.04;
  p.L.sh.rotation.z = Math.sin(k * 0.9) * 0.03;
}

// ---------- 3D button panel (used in XR, and for prompts in all modes) ----------
export class Panel {
  constructor(w = 0.6, h = 0.3, px = 1024) {
    this.c = document.createElement('canvas'); this.c.width = px; this.c.height = Math.round((px * h) / w);
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false }));
    this.mesh.renderOrder = 10; this.mesh.userData.panel = this; this.buttons = [];
  }
  draw(title, lines = [], buttons = []) {
    const g = this.c.getContext('2d'), W = this.c.width, H = this.c.height;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(15,15,20,0.82)'; g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 36); g.fill();
    g.strokeStyle = 'rgba(243,195,22,0.9)'; g.lineWidth = 5; g.stroke();
    g.fillStyle = '#f3c316'; g.font = 'bold 50px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top';
    g.fillText(title, W / 2, 26);
    g.fillStyle = '#fff'; g.font = '38px system-ui, sans-serif';
    lines.forEach((l, i) => g.fillText(l, W / 2, 92 + i * 46));
    const top = 100 + lines.length * 46;
    const cols = Math.min(buttons.length, buttons.length > 4 ? 4 : buttons.length) || 1;
    const rows = Math.ceil(buttons.length / cols);
    const bh = Math.min(96, (H - top - 20 - (rows - 1) * 14) / rows), bw = (W - 60 - (cols - 1) * 16) / cols;
    this.buttons = buttons.map((b, i) => {
      const r = Math.floor(i / cols), c = i % cols; const x = 30 + c * (bw + 16), y = top + r * (bh + 14);
      g.fillStyle = b.color || '#2d6a3e'; g.beginPath(); g.roundRect(x, y, bw, bh, 22); g.fill();
      g.fillStyle = '#fff'; g.font = `bold ${Math.min(40, bh * 0.45)}px system-ui, sans-serif`; g.textBaseline = 'middle'; g.fillText(b.label, x + bw / 2, y + bh / 2);
      g.textBaseline = 'top';
      return { ...b, x: x / W, y: y / H, w: bw / W, h: bh / H };
    });
    this.tex.needsUpdate = true;
  }
  hit(uv) { const u = uv.x, v = 1 - uv.y; return this.buttons.find((b) => u >= b.x && u <= b.x + b.w && v >= b.y && v <= b.y + b.h); }
}
