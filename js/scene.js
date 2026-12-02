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
  // ---- inner tub wall: padded dark vinyl on the long sides, rubber pyramid backstop on both ends ----
  const wallH = RAIL_Y - FELT_Y - 0.01;
  const pts = feltShape.getSpacedPoints(320);
  const CX = HALF_X - CORNER_R, CZ = HALF_Z - CORNER_R;
  const inward = (p) => { const cx = Math.max(-CX, Math.min(CX, p.x)), cy = Math.max(-CZ, Math.min(CZ, p.y)); const n = new THREE.Vector2(p.x - cx, p.y - cy); return n.lengthSq() > 1e-9 ? n.normalize() : new THREE.Vector2(Math.abs(p.x) > HALF_X - 1e-3 ? Math.sign(p.x) : 0, Math.abs(p.y) > HALF_Z - 1e-3 ? Math.sign(p.y) : 0); };
  // strip along the tub outline; uScale = metres per texture repeat; returns geometry in table-local space (y up, z = -shape.y)
  const strip = (filter, y0, y1, inset, uScale, vScale) => {
    const pos = [], uv = [], idx = []; let acc = 0, prev = null, k = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]; if (!filter(p)) { prev = null; continue; }
      const n = inward(p); const x = p.x - n.x * inset, z = -(p.y - n.y * inset);
      if (prev) acc += Math.hypot(x - prev[0], z - prev[1]);
      pos.push(x, y0, z, x, y1, z); uv.push(acc / uScale, 0, acc / uScale, (y1 - y0) / vScale);
      if (prev) idx.push(k - 2, k, k - 1, k, k + 1, k - 1);
      prev = [x, z]; k += 2;
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    return geo;
  };
  // side walls: dark padded vinyl with a thin brass pin-stripe under the ledge
  const dc = document.createElement('canvas'); dc.width = 256; dc.height = 256; const dg = dc.getContext('2d');
  { const gr = dg.createLinearGradient(0, 256, 0, 0); gr.addColorStop(0, '#0d0b0a'); gr.addColorStop(0.75, '#1d1a18'); gr.addColorStop(0.9, '#262220'); gr.addColorStop(1, '#141210'); dg.fillStyle = gr; dg.fillRect(0, 0, 256, 256);
    dg.fillStyle = 'rgba(200,160,70,0.85)'; dg.fillRect(0, 14, 256, 3); for (let i = 0; i < 2000; i++) { dg.fillStyle = `rgba(255,255,255,${Math.random() * 0.025})`; dg.fillRect(Math.random() * 256, Math.random() * 256, 1, 1); } }
  const dtex = new THREE.CanvasTexture(dc); dtex.wrapS = THREE.RepeatWrapping; dtex.colorSpace = THREE.SRGBColorSpace; dtex.anisotropy = 8;
  const wall = new THREE.Mesh(strip(() => true, FELT_Y - 0.002, FELT_Y + wallH, 0, 0.5, wallH), new THREE.MeshStandardMaterial({ map: dtex, roughness: 0.62, side: THREE.DoubleSide }));
  wall.receiveShadow = true; g.add(wall);
  // rubber backstop: real diamond pyramids via a baked normal map + AO, 4 mm proud of the wall (no coplanar faces)
  const PYR = 0.025; // one pyramid (diamond pitch) in metres, ~3/4 inch like a real table
  const N = 256, nc = document.createElement('canvas'); nc.width = nc.height = N; const ng = nc.getContext('2d'); const nimg = ng.createImageData(N, N);
  const cc = document.createElement('canvas'); cc.width = cc.height = N; const cg = cc.getContext('2d'); const cimg = cg.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    // diamond lattice: rotate the tile 45°, one pyramid per cell
    const u = x / N, v = y / N; const a = u + v, b = u - v; const fa = a - Math.floor(a) - 0.5, fb = b - Math.floor(b) - 0.5;
    const s = 1.1; let nx = 0, ny = 0;
    if (Math.abs(fa) > Math.abs(fb)) { nx = Math.sign(fa) * s * 0.7071; ny = Math.sign(fa) * s * 0.7071; } else { nx = Math.sign(fb) * s * 0.7071; ny = -Math.sign(fb) * s * 0.7071; }
    const L = Math.hypot(nx, ny, 1); const o = (y * N + x) * 4;
    nimg.data[o] = (nx / L * 0.5 + 0.5) * 255; nimg.data[o + 1] = (ny / L * 0.5 + 0.5) * 255; nimg.data[o + 2] = (1 / L * 0.5 + 0.5) * 255; nimg.data[o + 3] = 255;
    const edge = Math.max(Math.abs(fa), Math.abs(fb)); const ao = 1 - Math.pow(Math.max(0, (edge - 0.36) / 0.14), 2) * 0.55; const ridge = Math.abs(Math.abs(fa) - Math.abs(fb)) < 0.02 ? 1.25 : 1;
    const c = 44 * ao * ridge; cimg.data[o] = c; cimg.data[o + 1] = c; cimg.data[o + 2] = c * 1.04; cimg.data[o + 3] = 255;
  }
  ng.putImageData(nimg, 0, 0); cg.putImageData(cimg, 0, 0);
  const mk = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.flipY = false; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const rubberMat = new THREE.MeshStandardMaterial({ map: mk(cc, true), normalMap: mk(nc, false), normalScale: new THREE.Vector2(2.2, 2.2), roughness: 0.5, metalness: 0, side: THREE.DoubleSide });
  const isEnd = (p) => Math.abs(p.x) > HALF_X - CORNER_R - 0.06;
  const BS_Y0 = FELT_Y + 0.012, BS_Y1 = RAIL_Y - 0.05;
  const backstop = new THREE.Mesh(strip(isEnd, BS_Y0, BS_Y1, 0.004, PYR, PYR), rubberMat); backstop.name = 'backstop'; backstop.receiveShadow = true; g.add(backstop);
  // rubber top + bottom lips so the panel reads as a raised pad, not a decal
  const lipMat = std(0x161616, { roughness: 0.5 });
  for (const [y, h] of [[BS_Y1, 0.008], [BS_Y0 - 0.006, 0.006]]) { const lip = new THREE.Mesh(strip(isEnd, y, y + h, 0.0065, 1, 1), lipMat); lip.receiveShadow = true; g.add(lip);
    const cap = new THREE.Mesh(strip(isEnd, y + h, y + h + 0.0001, 0.0035, 1, 1), lipMat); g.add(cap); }
  // wooden chip-groove ledge right inside the padded rail (flat ring around the tub)
  const GW = 0.11, railW = 0.16, TOPY = RAIL_Y - 0.012;
  const wood = new THREE.MeshPhysicalMaterial({ color: 0x7a4322, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.12 });
  const ledge = new THREE.Mesh(new THREE.ExtrudeGeometry(ring(HALF_X * 2 + GW * 2, HALF_Z * 2 + GW * 2, CORNER_R + GW, HALF_X * 2 - 0.012, HALF_Z * 2 - 0.012, CORNER_R - 0.006), { depth: 0.03, bevelEnabled: false, curveSegments: 24 }), wood);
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
  const rail = new THREE.Mesh(railGeo, new THREE.MeshPhysicalMaterial({ color: 0x121212, roughness: 0.58, clearcoat: 0.22, clearcoatRoughness: 0.55, sheen: 0.35, sheenColor: new THREE.Color(0x444444) }));
  rail.rotation.x = -Math.PI / 2; rail.position.y = RAIL_Y - 0.035; rail.castShadow = true; rail.receiveShadow = true; g.add(rail);
  // wooden trim band under the armrest + tall raised sides
  const outerW = HALF_X * 2 + (GW + railW) * 2 + 0.08, outerH = HALF_Z * 2 + (GW + railW) * 2 + 0.08;
  const trim = new THREE.Mesh(new THREE.ExtrudeGeometry(ring(outerW, outerH, CORNER_R + GW + railW + 0.04, HALF_X * 2 + 0.024, HALF_Z * 2 + 0.024, CORNER_R + 0.012), { depth: 0.07, bevelEnabled: false, curveSegments: 24 }), wood);
  trim.rotation.x = -Math.PI / 2; trim.position.y = RAIL_Y - 0.16; trim.castShadow = true; g.add(trim);
  const sides = new THREE.Mesh(new THREE.ExtrudeGeometry(ring(outerW - 0.06, outerH - 0.06, CORNER_R + GW + railW, HALF_X * 2 + 0.024, HALF_Z * 2 + 0.024, CORNER_R + 0.012), { depth: RAIL_Y - 0.16 - 0.22, bevelEnabled: false, curveSegments: 24 }), std(0x1a1210, { roughness: 0.6 }));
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
