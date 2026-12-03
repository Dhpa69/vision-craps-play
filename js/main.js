import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { Craps, BET_LABEL, START_BANK } from './rules.js?v=2.1';
import { parseCommand, dealerCount, sayMoney, numWords } from './voice.js?v=2.1';
import * as L from './layout.js?v=2.1';
import { initMP } from './mp.js?v=2.1';
import * as Crowd from './crowd.js?v=2.1';
import { buildTable, makeStack, makeRackStack, makeDie, makePerson, idlePerson, Panel, DIE, FACE_VALUES, CHIP } from './scene.js?v=2.1';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';

export const VERSION = 'v2.1 · Dec 2 2026';
const SAVE_KEY = 'visionCraps.v1';
const $ = (s) => document.querySelector(s);
const log = (...a) => console.log('[craps]', ...a);

// ---------------- state ----------------
let saved = null; try { saved = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch {}
const game = new Craps(saved && saved.bets ? saved : null);
const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(game)); } catch {} };
let mp = null; const isShooter = () => !mp || mp.isShooter();
let watchTarget = null, lastSeq = 0, lastStreamT = 0, lastSig = '';
let phase = 'betting'; // betting | holding | rolling | resolving
let pile = 0;          // chips "in hand" (taken from bank but not yet bet)
let speed = 1;
let mode = 'desktop';  // desktop | vr | ar
const available = () => Math.round((game.bank - pile) * 100) / 100;

// ---------------- renderer / scene ----------------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.8;
renderer.xr.enabled = true;
const LITE = new URLSearchParams(location.search).has('lite'); // ?lite=1: cheap rendering (tests / slow devices)
if (LITE) { renderer.setPixelRatio(0.4); renderer.shadowMap.enabled = false; }
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const BG = new THREE.Color(0x120d0b);
scene.background = BG;
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.02, 60);
// image-based lighting for glossy PBR materials (rail, wood, dice, chips)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;
scene.add(new THREE.HemisphereLight(0xffe2b8, 0x2a2018, 0.45));
const spot = new THREE.SpotLight(0xffd29a, 5, 8, 0.8, 0.75, 1.5); spot.position.set(-0.2, 3.2, 0.3);
const spot2 = new THREE.SpotLight(0xffd29a, 3, 8, 0.7, 0.8, 1.5); spot2.position.set(1.0, 3.2, 0.2);
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 10; sun.shadow.blurSamples = 16; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
Object.assign(sun.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.4, near: 0.5, far: 8 });
scene.add(sun);

// The whole table setup lives in tableRoot so it can be placed / moved / rotated in the room.
const tableRoot = new THREE.Group(); scene.add(tableRoot);
sun.target = tableRoot; sun.position.set(1.2, 4, 2); sun.intensity = 0.9;
tableRoot.add(spot); spot.target.position.set(-0.4, 0.8, 0); tableRoot.add(spot.target);
tableRoot.add(spot2); spot2.target.position.set(0.9, 0.8, 0); tableRoot.add(spot2.target);
const table = buildTable(); tableRoot.add(table);
// soft fill from the shooter's side so the rubber pyramids on the back wall read in 3-D (no shadows, no hotspot)
const wallFill = new THREE.SpotLight(0xfff0d8, 2.2, 5, 0.5, 0.9, 1.2); wallFill.position.set(-0.6, 1.6, 0.9); wallFill.target.position.set(1.5, 0.85, 0); tableRoot.add(wallFill, wallFill.target);
const wallFill2 = new THREE.SpotLight(0xfff0d8, 1.2, 5, 0.5, 0.9, 1.2); wallFill2.position.set(0.6, 1.6, 0.9); wallFill2.target.position.set(-1.5, 0.85, 0); tableRoot.add(wallFill2, wallFill2.target);
const felt = table.getObjectByName('felt');
felt.material.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
// other players' chips (decor only) so the table feels busy
const decor = new THREE.Group(); tableRoot.add(decor);
[[ 'place5', 10, 0.03, -0.60 ], [ 'place9', 25, -0.03, -0.60 ], [ 'place6', 12, 0.03, -0.60 ], [ 'place10', 5, 0, -0.60 ], [ 'place8', 30, -0.03, -0.60 ]].forEach(([k, amt, dx, z]) => { const a = L.betAnchor(k); const st = makeStack(amt); st.position.set(a.x + dx, L.FELT_Y, z); decor.add(st); });
[[0.62, 0.49, 25], [0.95, 0.49, 10], [1.15, 0.12, 5], [0.7, 0.34, 15], [0.9, -0.43, 12], [1.05, -0.43, 6], [0.62, 0.60, 50]].forEach(([x, z, amt]) => { const st = makeStack(amt); st.position.set(x, L.FELT_Y, z); decor.add(st); });
[0.7, 0.9, 1.1].forEach((x, i) => { const st = makeStack([300, 160, 520][i], { maxPer: 12 }); st.position.set(x, L.RAIL_Y - 0.008, L.RACK.z); decor.add(st); });

// floor: shadow catcher for AR, subtle dark floor otherwise. No casino walls.
const floorVis = new THREE.Mesh(new THREE.CircleGeometry(4.5, 48), new THREE.MeshStandardMaterial({ color: 0x2a1c18, roughness: 0.95 }));
floorVis.rotation.x = -Math.PI / 2; floorVis.receiveShadow = true; tableRoot.add(floorVis);
const shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ opacity: 0.35 }));
// soft contact shadow blob under the table (grounds it on a real or virtual floor)
const blobC = document.createElement('canvas'); blobC.width = blobC.height = 128; { const g = blobC.getContext('2d'); const gr = g.createRadialGradient(64, 64, 10, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
const blob = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(blobC), transparent: true, depthWrite: false }));
blob.rotation.x = -Math.PI / 2; blob.position.y = 0.004; tableRoot.add(blob);
shadowCatcher.rotation.x = -Math.PI / 2; shadowCatcher.position.y = 0.002; shadowCatcher.receiveShadow = true; shadowCatcher.visible = false; tableRoot.add(shadowCatcher);

// characters
const dealer = makePerson({ skin: 0xc68a5e, hair: 0x1d140c, phase: 0 });
dealer.root.position.set(L.DEALER_POS.x, 0, L.DEALER_POS.z); tableRoot.add(dealer.root);
const stickman = makePerson({ stick: true, skin: 0x8d5a3b, hair: 0x0e0a08, phase: 2.1 });
stickman.root.position.set(L.STICK_POS.x, 0, L.STICK_POS.z); tableRoot.add(stickman.root);
const dealer2 = makePerson({ skin: 0xe0b08a, hair: 0x6b4a2a, phase: 4.2 });
dealer2.root.position.set(L.DEALER2_POS.x, 0, L.DEALER2_POS.z); tableRoot.add(dealer2.root);
stickman.stick.rotation.x = 1.42;

// puck
const puckMat = (on) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = on ? '#fff' : '#111'; g.beginPath(); g.arc(64, 64, 64, 0, 7); g.fill(); g.fillStyle = on ? '#111' : '#fff';
  g.font = 'bold 44px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(on ? 'ON' : 'OFF', 64, 66);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshStandardMaterial({ map: t }); };
const puckOn = puckMat(true), puckOff = puckMat(false), puckSide = new THREE.MeshStandardMaterial({ color: 0x222222 });
const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.012, 24), [puckSide, puckOff, puckOff]);
puck.castShadow = true; tableRoot.add(puck);
function placePuck(animate) {
  const s = L.puckSpot(game.point); puck.material = [puckSide, s.on ? puckOn : puckOff, puckSide];
  const to = new THREE.Vector3(s.x, L.FELT_Y + 0.006, s.z);
  if (!animate) { puck.position.copy(to); return Promise.resolve(); }
  const from = puck.position.clone();
  return anim(0.6, (t) => { puck.position.lerpVectors(from, to, t); puck.position.y += Math.sin(t * Math.PI) * 0.06; });
}

// chip rack
const rackStacks = L.RACK.denoms.map((d, i) => { const s = makeRackStack(d); s.position.set(L.RACK.xs[i], L.RAIL_Y - 0.008, L.RACK.z); tableRoot.add(s); return s; });

// bet chip stacks
const betGroup = new THREE.Group(); tableRoot.add(betGroup);
function syncBets() {
  betGroup.clear();
  for (const [k, v] of Object.entries(game.bets)) {
    const a = L.betAnchor(k); const s = makeStack(v); s.position.set(a.x, L.FELT_Y, a.z); s.userData.betKey = k; betGroup.add(s);
  }
  placePuck(false); updateHud(); save();
}
// pile (chips in hand)
let pileMesh = null; const pilePos = new THREE.Vector3(L.PILE_SPOT.x, L.FELT_Y, L.PILE_SPOT.z);
function rebuildPile() {
  if (pileMesh) tableRoot.remove(pileMesh);
  pileMesh = null;
  if (pile > 0) { pileMesh = makeStack(pile); pileMesh.position.copy(pilePos); pileMesh.userData.isPile = true; tableRoot.add(pileMesh);
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 8), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 0.02; hit.userData.isPile = true; pileMesh.add(hit); }
  updateHud();
}
function addToPile(d) {
  if (phase === 'rolling' || phase === 'resolving') return toast('Wait for the dice to stop');
  if (available() < d) return toast('Not enough chips');
  if (!pileMesh) pilePos.set(L.PILE_SPOT.x, L.FELT_Y, L.PILE_SPOT.z);
  pile += d; rebuildPile(); sfx('chip');
}
function returnPile() { if (!pile) return; pile = 0; rebuildPile(); }

// ---------------- dice + physics (table-local frame) ----------------
const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
world.allowSleep = true; world.defaultContactMaterial.friction = 0.3;
const mFelt = new CANNON.Material('felt'), mWall = new CANNON.Material('wall'), mDie = new CANNON.Material('die');
world.addContactMaterial(new CANNON.ContactMaterial(mFelt, mDie, { friction: 0.35, restitution: 0.25 }));
world.addContactMaterial(new CANNON.ContactMaterial(mWall, mDie, { friction: 0.1, restitution: 0.55 }));
world.addContactMaterial(new CANNON.ContactMaterial(mDie, mDie, { friction: 0.2, restitution: 0.4 }));
const feltBody = new CANNON.Body({ mass: 0, material: mFelt, shape: new CANNON.Box(new CANNON.Vec3(L.HALF_X, 0.05, L.HALF_Z)) });
feltBody.position.set(0, L.FELT_Y - 0.05, 0); world.addBody(feltBody);
const wallBodies = [];
const addWall = (hx, hz, x, z) => { const b = new CANNON.Body({ mass: 0, material: mWall, shape: new CANNON.Box(new CANNON.Vec3(hx, 0.4, hz)) }); b.position.set(x, L.FELT_Y + 0.4, z); world.addBody(b); wallBodies.push(b); return b; };
// Every wall except the shooter's own (near) side counts as "hitting the wall".
const farWalls = new Set();
farWalls.add(addWall(L.HALF_X + 0.1, 0.05, 0, -L.HALF_Z - 0.05)); const nearWall = addWall(L.HALF_X + 0.1, 0.05, 0, L.HALF_Z + 0.05);
const backWall = addWall(0.05, L.HALF_Z, L.HALF_X + 0.05, 0); farWalls.add(backWall); farWalls.add(addWall(0.05, L.HALF_Z, -L.HALF_X - 0.05, 0));
for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const b = new CANNON.Body({ mass: 0, material: mWall, shape: new CANNON.Box(new CANNON.Vec3(0.2, 0.4, 0.05)) });
  b.position.set(sx * (L.HALF_X - 0.075), L.FELT_Y + 0.4, sz * (L.HALF_Z - 0.075)); b.quaternion.setFromEuler(0, sx * sz > 0 ? Math.PI / 4 : -Math.PI / 4, 0); world.addBody(b); farWalls.add(b); }
const lid = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(L.HALF_X, 0.05, L.HALF_Z)) }); lid.position.set(0, L.FELT_Y + 0.85, 0); world.addBody(lid);
// End walls carry the rubber pyramids: a hit there gets a random deflection, like a real backstop.
const endWalls = new Set([...farWalls].filter((b) => Math.abs(b.position.x) > L.HALF_X - 0.3));
let simSteps = 0;
const dice = [0, 1].map((i) => {
  const mesh = makeDie(); tableRoot.add(mesh);
  const body = new CANNON.Body({ mass: 0.012, material: mDie, shape: new CANNON.Box(new CANNON.Vec3(DIE / 2, DIE / 2, DIE / 2)), linearDamping: 0.08, angularDamping: 0.08 });
  body.sleepSpeedLimit = 0.02; body.allowSleep = true; world.addBody(body);
  body.addEventListener('collide', (e) => {
    if (farWalls.has(e.body) && (phase === 'rolling' || tracking)) { track.wall = true; if (e.body === backWall) track.back = true; }
    if ((phase === 'rolling' || tracking) && endWalls.has(e.body) && simSteps - (body._kickAt ?? -99) > 12) { body._kick = Math.abs(e.contact.getImpactVelocityAlongNormal()); body._kickAt = simSteps; }
    if (phase === 'rolling' && Math.abs(e.contact.getImpactVelocityAlongNormal()) > 0.6) sfx('dice');
  });
  return { mesh, body };
});
function applyKicks() {
  for (const { body } of dice) { if (!body._kick) continue; const imp = body._kick; body._kick = 0; const v = body.velocity, sp = Math.max(imp, 0.5 * v.length()); if (sp < 0.15) continue; // harder hit = wilder pyramid bounce
    v.z += (Math.random() - 0.5) * 0.55 * sp; v.y += Math.random() * 0.18 * sp; v.x *= 0.92;
    const w = body.angularVelocity, k = 3 + sp * 4; w.x += (Math.random() - 0.5) * k; w.y += (Math.random() - 0.5) * k; w.z += (Math.random() - 0.5) * k; }
}
function physStep() { world.step(1 / 120); simSteps++; applyKicks(); }
// Roll tracking (table-local coordinates, same frame as the physics walls, so moving/rotating the table can't break it)
let tracking = false;
const track = { wall: false, back: false, maxX: -9, minX: 9, minZ: 9, maxTravel: 0, sx: 0, sz: 0 };
const NEAR = DIE * 1.5; const FAR_X = -L.HALF_X + 0.75 * (2 * L.HALF_X); // 75% of the table length
const CLEAR_SHORT_X = -L.HALF_X + 0.6 * (2 * L.HALF_X); // under ~60% with no wall = clearly short
function resetTrack() { Object.assign(track, { wall: false, back: false, maxX: -9, minX: 9, minZ: 9, maxTravel: 0, sx: dice[0].body.position.x, sz: dice[0].body.position.z }); }
function trackDice() {
  for (const { body } of dice) { const p = body.position;
    track.maxX = Math.max(track.maxX, p.x); track.minX = Math.min(track.minX, p.x); track.minZ = Math.min(track.minZ, p.z);
    track.maxTravel = Math.max(track.maxTravel, Math.hypot(p.x - track.sx, p.z - track.sz));
    if (p.x > L.HALF_X - NEAR) { track.wall = true; track.back = true; }
    if (p.x < -L.HALF_X + NEAR || p.z < -L.HALF_Z + NEAR) track.wall = true; }
}
// Only clearly short throws are "short"; they still count (casinos warn, they don't void).
function classifyRoll() {
  const onTable = dice.every(({ body }) => Math.abs(body.position.x) < L.HALF_X + 0.02 && Math.abs(body.position.z) < L.HALF_Z + 0.02 && body.position.y > L.FELT_Y - 0.05 && body.position.y < L.FELT_Y + 0.12);
  // lenient: wall/rail proximity, past ~60% of the length, or a long travel (e.g. toward the dealers) all count
  const far = track.wall || track.maxX > FAR_X || track.maxX > CLEAR_SHORT_X || track.maxTravel > 1.1;
  return { onTable, short: !far, ...track };
}
const diceProxy = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ visible: false })); diceProxy.name = 'die';
diceProxy.position.set(L.DICE_SPOT.x, L.FELT_Y + 0.02, L.DICE_SPOT.z); tableRoot.add(diceProxy);

// ---------------- dice setting ----------------
// A die's "set" = [top face, front face]. Front = the face pointing back at the shooter (opposite the throw, -x),
// so a straight throw with backspin rotates the dice around the side axis and the set matters.
const UP = new THREE.Vector3(0, 1, 0);
const AX = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((a) => new THREE.Vector3(...a));
const faceAxis = (v) => AX[FACE_VALUES.indexOf(v)];
const validFront = (t, f) => f >= 1 && f <= 6 && f !== t && f !== 7 - t;
function quatForSet(top, front) {
  const at = faceAxis(top), af = faceAxis(front), c = new THREE.Vector3().crossVectors(at, af);
  const m1 = new THREE.Matrix4().makeBasis(at, af, c), m2 = new THREE.Matrix4().makeBasis(UP, new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1));
  return new THREE.Quaternion().setFromRotationMatrix(m2.multiply(m1.transpose()));
}
const bodyQ = (b) => new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
function faceToward(q, dir, exclude = []) { const local = dir.clone().applyQuaternion(q.clone().invert()); let best = 0, bd = -2;
  FACE_VALUES.forEach((v, i) => { if (exclude.includes(v)) return; const d = local.dot(AX[i]); if (d > bd) { bd = d; best = v; } }); return best; }
function readDie(body) { return faceToward(bodyQ(body), UP); }
function readSet(body) { const q = bodyQ(body); const t = faceToward(q, UP); return [t, faceToward(q, new THREE.Vector3(-1, 0, 0), [t, 7 - t])]; }
function quatForTop(v, yaw) { // used by the forced-roll test hook
  const q = new THREE.Quaternion().setFromUnitVectors(faceAxis(v), UP);
  return new THREE.Quaternion().setFromAxisAngle(UP, yaw).multiply(q);
}
const SETS = {
  hardway: { name: 'Hardway', d: [[3, 2], [3, 2]], tip: 'Hard 6 on top, hard 4 facing you' },
  threeV: { name: '3-V', d: [[3, 5], [3, 1]], tip: '3-3 on top, 5-1 facing you (sixes and eights)' },
  twoV: { name: '2-V', d: [[2, 3], [2, 1]], tip: '2-2 on top, 3-1 facing you (fours and tens)' },
};
let mySet = null; try { mySet = JSON.parse(localStorage.getItem('visionCraps.diceSet')); } catch {}
if (!Array.isArray(mySet) || mySet.length !== 2 || !mySet.every((d) => validFront(d[0], d[1]))) mySet = null;
const curSet = (mySet || SETS.hardway.d).map((d) => d.slice());
let diceAtSpot = true;
const spotPos = (i) => new THREE.Vector3(L.DICE_SPOT.x, L.FELT_Y + DIE / 2, L.DICE_SPOT.z + (i ? 0.0135 : -0.0135));
const canSet = () => phase === 'betting' && diceAtSpot && isShooter();
function setDiceAtSpot() {
  dice.forEach(({ body, mesh }, i) => {
    body.type = CANNON.Body.KINEMATIC; body.velocity.setZero(); body.angularVelocity.setZero();
    const p = spotPos(i), q = quatForSet(...curSet[i]); body.position.set(p.x, p.y, p.z); body.quaternion.set(q.x, q.y, q.z, q.w);
    mesh.position.copy(p); mesh.quaternion.copy(q);
  });
  diceAtSpot = true; updateSetUI();
}
function rememberSet() { mySet = curSet.map((d) => d.slice()); try { localStorage.setItem('visionCraps.diceSet', JSON.stringify(mySet)); } catch {} }
async function setDie(i, top, front, remember = true) {
  if (!validFront(top, front)) front = [1, 2, 3, 4, 5, 6].find((f) => validFront(top, f));
  curSet[i] = [top, front]; if (remember) rememberSet(); updateSetUI(); sfx('dice');
  const b = dice[i].body, q0 = bodyQ(b), q1 = quatForSet(top, front), p = spotPos(i);
  await anim(0.18, (t) => { const q = q0.clone().slerp(q1, t); b.quaternion.set(q.x, q.y, q.z, q.w); b.position.set(p.x, p.y + Math.sin(t * Math.PI) * 0.012, p.z); });
  log('set', i, curSet[i].join('/'));
}
function cycleTop(i) { if (!canSet()) return; const [t, f] = curSet[i]; const nt = (t % 6) + 1; setDie(i, nt, validFront(nt, f) ? f : validFront(nt, t) ? t : 0); }
function turnDie(i) { if (!canSet()) return; const [t, f] = curSet[i]; const q = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2).multiply(quatForSet(t, f));
  setDie(i, t, faceToward(q, new THREE.Vector3(-1, 0, 0), [t, 7 - t])); }
function applyPreset(key) { if (!canSet()) return toast('Wait for the dice'); const d = key === 'mine' ? mySet : SETS[key]?.d; if (!d) return toast('Set the dice once and it becomes “My set”');
  d.forEach(([t, f], i) => setDie(i, t, f)); if (SETS[key]) toast(`${SETS[key].name} set: ${SETS[key].tip}`); }
// square up the dice after the stickman delivers them (nearest flat orientation, faces kept), then apply "My set" if he has one
async function squareUpDice() {
  const q0 = dice.map(({ body }) => bodyQ(body)), p0 = dice.map(({ body }) => new THREE.Vector3().copy(body.position));
  dice.forEach(({ body }, i) => { curSet[i] = readSet(body); });
  const target = (mySet || curSet).map((d) => d.slice());
  await anim(0.3, (t) => dice.forEach(({ body }, i) => { const q = q0[i].clone().slerp(quatForSet(...target[i]), t); body.quaternion.set(q.x, q.y, q.z, q.w);
    const p = p0[i].clone().lerp(spotPos(i), t); body.position.set(p.x, p.y + Math.sin(t * Math.PI) * 0.01, p.z); }));
  target.forEach((d, i) => (curSet[i] = d)); setDiceAtSpot();
}
async function returnDiceToSpot() {
  phase = 'resolving'; const p0 = dice.map(({ body }) => new THREE.Vector3().copy(body.position));
  await anim(0.25, (t) => dice.forEach(({ body }, i) => { const p = p0[i].clone().lerp(spotPos(i), t); body.position.set(p.x, p.y, p.z); }));
  phase = 'betting'; setDiceAtSpot(); updateHud();
}

let settleT = 0, rollT = 0;
// vel = launch velocity (table-local); angular = spin from the hand. Orientation is NOT touched, so the set carries into the roll.
function throwDice(vel, angular, from) {
  if (phase !== 'betting' && phase !== 'holding') return false;
  if (pile) returnPile();
  phase = 'rolling'; settleT = 0; rollT = 0; diceAtSpot = false; updateSetUI();
  const dir = new THREE.Vector3(vel.x, 0, vel.z); if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0); dir.normalize();
  const w = angular || new THREE.Vector3().crossVectors(dir, UP).multiplyScalar(3.2 * vel.length()); // backspin, like a dice setter's throw
  dice.forEach(({ body }, i) => {
    body.type = CANNON.Body.DYNAMIC; body.wakeUp();
    if (from) { const off = i ? 0.0135 : -0.0135; body.position.set(from.x - dir.z * off, Math.max(from.y, L.FELT_Y + 0.03), from.z + dir.x * off); }
    const j = 1 + (i ? 0.02 : -0.02); body.velocity.set(vel.x * j, vel.y, vel.z * j);
    const n = () => (Math.random() - 0.5) * 2.4; body.angularVelocity.set(w.x + n(), w.y + n(), w.z + n());
  });
  resetTrack(); if (mp?.active) mp.sendThrow(); log('throw', JSON.stringify({ v: [vel.x, vel.y, vel.z].map((x) => +x.toFixed(2)), w: [w.x, w.y, w.z].map((x) => +x.toFixed(1)), set: curSet.map((d) => d.join('/')) }));
  updateHud(); return true;
}
function autoRoll() {
  if (phase !== 'betting' || !diceAtSpot) return toast('Wait for the dice');
  if (!isShooter()) return toast(mp.mySeat() === null ? 'Pick a seat to play' : 'Not your roll — the shooter has the dice');
  throwDice(new THREE.Vector3(3.1 + Math.random() * 0.9, 1.0 + Math.random() * 0.5, (Math.random() - 0.5) * 0.6), null,
    new THREE.Vector3(L.DICE_SPOT.x, L.FELT_Y + 0.12, L.DICE_SPOT.z));
}
function stepDice(dt) {
  const n = Math.min(16, Math.max(1, Math.round(dt * 120)));
  for (let k = 0; k < n; k++) { physStep(); if (phase === 'rolling') trackDice(); }
  if (phase === 'watching' && watchTarget) dice.forEach(({ body }, i) => { const t = watchTarget[i]; body.position.x += (t[0] - body.position.x) * 0.45; body.position.y += (t[1] - body.position.y) * 0.45; body.position.z += (t[2] - body.position.z) * 0.45;
    const q = new THREE.Quaternion(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w).slerp(new THREE.Quaternion(t[3], t[4], t[5], t[6]), 0.45); body.quaternion.set(q.x, q.y, q.z, q.w); });
  dice.forEach(({ mesh, body }) => { mesh.position.copy(body.position); mesh.quaternion.copy(body.quaternion); });
  if (phase === 'rolling' && mp?.active && performance.now() - lastStreamT > 50) { lastStreamT = performance.now(); mp.sendDice(diceFrame()); }
  if (phase !== 'rolling') return;
  rollT += dt;
  const still = dice.every(({ body }) => body.velocity.length() < 0.03 && body.angularVelocity.length() < 0.3);
  settleT = still ? settleT + dt : 0;
  if ((settleT > 0.4 && rollT > 0.5) || rollT > 8) onDiceSettled();
}
const diceFrame = () => dice.map(({ body }) => [body.position.x, body.position.y, body.position.z, body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w].map((v) => Math.round(v * 1e4) / 1e4));
async function onDiceSettled() {
  phase = 'resolving';
  const c = classifyRoll(); log('roll check', JSON.stringify({ short: c.short, wall: c.wall, back: c.back, maxX: +c.maxX.toFixed(2), travel: +c.maxTravel.toFixed(2), onTable: c.onTable }));
  // No nagging: a throw that never gets near the back wall (or leaves the table) is just "no roll" and the stickman brings the dice back.
  if (mp?.active && (!c.onTable || c.short)) mp.sendNoroll();
  if (!c.onTable || c.short) { say(c.onTable ? 'No roll. Give it a little more next time.' : 'No roll. Dice off the table.', 'stick'); await stickReturnDice(); phase = 'betting'; updateHud(); updateSetUI(); return; }
  if (mp?.active) { mp.sendResult(readDie(dice[0].body), readDie(dice[1].body), diceFrame()); return; } // host decides; everyone (incl. us) resolves on its 'roll' message
  await resolveRoll(readDie(dice[0].body), readDie(dice[1].body));
}

// ---------------- roll resolution with dealer animations ----------------
let lastRoll = null; const history = [];
async function resolveRoll(d1, d2) {
  phase = 'resolving';
  const r = game.roll(d1, d2); lastRoll = r; history.unshift(`${d1}+${d2}=${r.total}`); history.length = Math.min(history.length, 8);
  log('roll', d1, d2, r.callout, r.events.map((e) => `${e.key}:${e.type}`).join(','), 'bank', game.bank);
  say(r.callout, 'stick'); updateHud(); showRollBanner(r);
  if (r.pointEvent === 'hit') Crowd.cheer('big'); else if (!r.prevPoint && (r.total === 7 || r.total === 11)) Crowd.cheer('small'); else if (r.pointEvent === 'sevenOut') Crowd.groan();
  if (r.pointEvent) await placePuck(true);
  // losing bets: dealer sweeps them
  const losers = r.events.filter((e) => e.type === 'lose');
  const winners = r.events.filter((e) => e.type === 'win');
  const moves = r.events.filter((e) => e.type === 'move'), returns = r.events.filter((e) => e.type === 'return');
  const stackFor = (key) => betGroup.children.find((s) => s.userData.betKey === key);
  const dealerHand = new THREE.Vector3(L.DEALER_POS.x, L.FELT_Y + 0.01, L.DEALER_POS.z + 0.32);
  const rackSpot = new THREE.Vector3(L.RACK.cx, L.RAIL_Y, L.RACK.z);
  const fly = (obj, to, dur = 0.55, lift = 0.04) => { const from = obj.position.clone(); return anim(dur, (t) => { obj.position.lerpVectors(from, to, t); obj.position.y += Math.sin(t * Math.PI) * lift; }); };
  for (const e of losers) { const a = L.betAnchor(e.key); floatText(`−${money(e.stake)}`, a.x, a.z, '#ff6b6b'); }
  for (const e of winners) { const a = L.betAnchor(e.key); floatText(`+${money(e.profit)}`, a.x, a.z, '#7dffb0'); }
  if (r.net) showNet(r.net);
  if (losers.length) {
    reach(dealer, 1);
    await Promise.all(losers.map((e) => { const s = stackFor(e.key); return s ? fly(s, dealerHand).then(() => betGroup.remove(s)) : null; }));
    reach(dealer, 0);
  }
  if (moves.length) await Promise.all(moves.map((e) => { const s = stackFor(e.key); if (!s) return; s.userData.betKey = e.to; const a = L.betAnchor(e.to); return fly(s, new THREE.Vector3(a.x, L.FELT_Y, a.z), 0.6); }));
  if (winners.length) {
    reach(dealer, 1);
    const pays = winners.map((e) => {
      const a = L.betAnchor(e.key); const p = makeStack(e.profit); p.position.copy(dealerHand); tableRoot.add(p);
      return fly(p, new THREE.Vector3(a.x + CHIP.r * 2.3, L.FELT_Y, a.z), 0.6).then(() => p);
    });
    const payStacks = await Promise.all(pays);
    reach(dealer, 0);
    if (winners.length) say(winners.length === 1 ? `Pay ${BET_LABEL(winners[0].key).toLowerCase()}. ${sayMoney(winners[0].profit)}.` : `Paying ${winners.length} bets. ${sayMoney(winners.reduce((a, e) => a + e.profit, 0))} total.`, 'dealer');
    await wait(0.35);
    await Promise.all(payStacks.map((p, i) => {
      const e = winners[i]; const s = !e.stays ? stackFor(e.key) : null;
      return Promise.all([fly(p, rackSpot, 0.6, 0.12).then(() => tableRoot.remove(p)), s ? fly(s, rackSpot, 0.6, 0.12).then(() => betGroup.remove(s)) : null]);
    }));
  }
  if (returns.length) await Promise.all(returns.map((e) => { const s = stackFor(e.key); return s ? fly(s, rackSpot, 0.5, 0.1).then(() => betGroup.remove(s)) : null; }));
  sfx('chip');
  await stickReturnDice();
  syncBets(); phase = 'betting'; updateHud(); updateSetUI();
  if (game.bank + game.onTable < 1) toast('Out of chips. Tap “New $1,000” to rebuy.');
}
function reach(p, amt) { const sh0 = p.R.sh.rotation.x, el0 = p.R.elbow.rotation.x; const sh1 = amt ? -1.2 : -0.35, el1 = amt ? -0.25 : -0.9;
  return anim(0.35, (t) => { p.R.sh.rotation.x = sh0 + (sh1 - sh0) * t; p.R.elbow.rotation.x = el0 + (el1 - el0) * t; }); }
// ---- the stickman's stick: a free rig (pole + hook) posed from its tip, with his arm following the grip ----
const STICK_LEN = 1.55;
const stickRig = new THREE.Group(); stickRig.name = 'stickRig'; tableRoot.add(stickRig);
{ const wood = new THREE.MeshPhysicalMaterial({ color: 0x9a6a35, roughness: 0.35, clearcoat: 0.8 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0075, STICK_LEN, 10).translate(0, STICK_LEN / 2, 0), wood); pole.castShadow = true; stickRig.add(pole);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.0055, 0.03, 8).translate(0, 0.015, 0), wood); stickRig.add(neck);
  const hook = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.018, 0.006), wood); hook.castShadow = true; stickRig.add(hook); stickRig.userData.hook = hook; }
if (stickman.stick) stickman.stick.visible = false;
const STICK_REST = new THREE.Vector3(L.STICK_POS.x + 0.12, L.FELT_Y + 0.07, -0.4);
const stickTip = STICK_REST.clone();
const shoulderLocal = new THREE.Vector3(-0.2, 1.33, 0);
function poseStick(T) {
  stickTip.copy(T);
  stickman.root.updateMatrix(); const Sl = shoulderLocal.clone().applyMatrix4(stickman.root.matrix); // shoulder, table-local
  const u = Sl.clone().sub(T).normalize();
  const x = new THREE.Vector3().crossVectors(UP, u); if (x.lengthSq() < 1e-6) x.set(1, 0, 0); x.normalize();
  const z = new THREE.Vector3().crossVectors(x, u).normalize();
  stickRig.position.copy(T); stickRig.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, u, z));
  // aim his right arm at the grip point on the stick
  const reachLen = Math.min(0.55, Math.max(0.2, Sl.distanceTo(T) - 0.25));
  const G = T.clone().addScaledVector(u, Sl.distanceTo(T) - reachLen); // where his hand holds the stick
  const gl = G.clone().applyMatrix4(stickman.root.matrix.clone().invert()).sub(shoulderLocal);
  const sh = stickman.R.sh; sh.rotation.x = -Math.atan2(gl.z, -gl.y); sh.rotation.z = Math.atan2(gl.x, Math.hypot(gl.y, gl.z)) * 0.9; stickman.R.elbow.rotation.x = -0.12;
  stickman.root.rotation.y = THREE.MathUtils.clamp(Math.atan2(T.x - L.STICK_POS.x, T.z - L.STICK_POS.z) * 0.35, -0.5, 0.5);
}
const ease = (t) => t * t * (3 - 2 * t);
// move the tip to `to`; lift > 0 arcs it over the felt; carry(t, tip) moves whatever the stick is pushing
function stickMove(to, dur, lift = 0, carry = null) {
  const from = stickTip.clone();
  return anim(dur, (k) => { /* anim() already eases in/out */ const p = from.clone().lerp(to, k); p.y += Math.sin(Math.PI * k) * lift; poseStick(p); if (carry) carry(k, p); });
}
const flat = (v) => new THREE.Vector3(v.x, 0, v.z);
const DIE_Y = L.FELT_Y + DIE / 2, TIP_Y = L.FELT_Y + 0.009;
// Stickman fetches the dice wherever they stopped, drags them to the middle, then pushes them over to the shooter.
async function stickReturnDice() {
  dice.forEach(({ body }) => { body.type = CANNON.Body.KINEMATIC; body.velocity.setZero(); body.angularVelocity.setZero(); });
  // dice that left the table come back near the middle first (he can't reach the floor)
  dice.forEach(({ body }, i) => { const p = body.position; if (!(Math.abs(p.x) < L.HALF_X + 0.01 && Math.abs(p.z) < L.HALF_Z + 0.01 && p.y < L.FELT_Y + 0.1 && p.y > L.FELT_Y - 0.05)) body.position.set(0.3 + i * 0.03, DIE_Y, 0.1); });
  const P = dice.map(({ body }) => new THREE.Vector3(body.position.x, DIE_Y, body.position.z));
  const C = new THREE.Vector3(0.05, DIE_Y, -0.2); // center of the table, in front of the stickman
  const M = P[0].clone().add(P[1]).multiplyScalar(0.5);
  const setPos = (arr) => dice.forEach(({ body }, i) => body.position.set(arr[i].x, arr[i].y, arr[i].z));
  // The hook sweeps along a line; each die starts moving when the hook reaches it, then eases in beside the other one.
  async function sweep(A, B, dur) {
    const dir = flat(B.clone().sub(A)); const len = dir.length(); dir.normalize(); const perp = new THREE.Vector3(-dir.z, 0, dir.x);
    const P0 = dice.map(({ body }) => new THREE.Vector3(body.position.x, DIE_Y, body.position.z));
    const along = P0.map((p) => p.clone().sub(A).dot(dir)), side = P0.map((p) => p.clone().sub(A).dot(perp));
    const slot = [-0.0135, 0.0135]; if (side[0] > side[1]) slot.reverse();
    await stickMove(B.clone().setY(TIP_Y), dur, 0, (k, tip) => {
      const st = tip.clone().sub(A).dot(dir) + 0.032; // front edge of the hook
      setPos(P0.map((p, i) => { if (st <= along[i]) return p; const pushed = st - along[i]; const conv = Math.max(0.2, Math.abs(side[i] - slot[i]) * 1.5);
        const g = k >= 1 ? 1 : ease(Math.min(1, pushed / conv)); const l = side[i] + (slot[i] - side[i]) * g;
        return A.clone().addScaledVector(dir, st).addScaledVector(perp, l).setY(DIE_Y); }));
    });
  }
  // 0. dice far apart: hook the outer one and bring it next to the other first
  if (P[0].distanceTo(P[1]) > 0.2) {
    const ia = P[0].distanceTo(C) >= P[1].distanceTo(C) ? 0 : 1, a = P[ia], bb = P[1 - ia];
    const dd = flat(bb.clone().sub(a)).normalize(); const A0 = a.clone().addScaledVector(dd, -0.05).setY(TIP_Y);
    await stickMove(A0, 0.45 + a.distanceTo(stickTip) * 0.3, 0.08);
    await sweep(A0, bb.clone().addScaledVector(dd, -0.068), 0.5 + a.distanceTo(bb) * 0.8);
    P[0].copy(dice[0].body.position).setY(DIE_Y); P[1].copy(dice[1].body.position).setY(DIE_Y); M.copy(P[0]).add(P[1]).multiplyScalar(0.5);
  }
  // 1. reach out past the dice and 2. drag them in to the middle
  let d1 = flat(C.clone().sub(M)); const far = d1.length();
  if (far > 0.06) {
    d1.normalize();
    const back = Math.max(...P.map((p) => -p.clone().sub(M).dot(d1))); // start behind the farther die
    const A = M.clone().addScaledVector(d1, -back - 0.05).setY(TIP_Y);
    await stickMove(A, 0.45 + far * 0.3, 0.08);
    await sweep(A, C.clone().addScaledVector(d1, -0.035), 0.6 + far * 0.8);
  }
  await wait(0.2);
  // 3. come around behind them and 4. push them over to the shooter
  const P2 = dice.map(({ body }) => new THREE.Vector3(body.position.x, DIE_Y, body.position.z));
  const M2 = P2[0].clone().add(P2[1]).multiplyScalar(0.5);
  const S0 = new THREE.Vector3(L.DICE_SPOT.x, DIE_Y, L.DICE_SPOT.z);
  const d2 = flat(S0.clone().sub(M2)); const dist2 = d2.length(); d2.normalize();
  const B0 = M2.clone().addScaledVector(d2, -0.05).setY(TIP_Y);
  await stickMove(B0, 0.45, 0.05);
  await sweep(B0, S0.clone().addScaledVector(d2, -0.032), 0.6 + dist2 * 0.8);
  // 5. lift the stick away and let the shooter set the dice
  const back = stickMove(STICK_REST, 0.55, 0.06);
  await squareUpDice(); await back;
  say(game.point ? '' : 'New shooter, coming out!', 'stick', true);
}
poseStick(STICK_REST);

// ---------------- betting via dealer ----------------
// Turn an area the chips landed on into a bet key.
function keyForArea(id) {
  const p = game.point, b = game.bets;
  if (id === 'pass') return !p ? 'pass' : b.pass ? 'passOdds' : { err: 'Pass Line bets go down on the come-out roll' };
  if (id === 'dontPass') return !p ? 'dontPass' : b.dontPass ? 'dontPassOdds' : { err: "Don't Pass bets go down on the come-out roll" };
  if (id === 'dontComeBar') return p ? 'dontCome' : { err: "Don't Come needs a point. Use Don't Pass" };
  return id;
}
// The dealer counts the chips aloud and moves them to the bet spots.
async function dealerPlace(bets, label, opts = {}) {
  if (mp?.active && mp.mySeat() === null) { toast('Pick a seat first (👥 Table)'); return false; }
  const total = Object.values(bets).reduce((a, b) => a + b, 0);
  for (const [k, v] of Object.entries(bets)) { const c = game.canBet(k, v); if (!c.ok) { say(c.reason, 'dealer'); toast(c.reason); return false; } }
  if (total > game.bank + 1e-9) { toast('Not enough chips'); return false; }
  const count = opts.line || (dealerCount(bets, label) + (opts.change ? `, ${sayMoney(opts.change)} back` : ''));
  say(count + '.', 'dealer'); toast('Dealer: ' + count);
  const busy = phase; phase = 'resolving';
  // chips travel from pile (or the rack) to the dealer, then out to each spot
  const start = pileMesh ? pileMesh.position.clone() : new THREE.Vector3(L.RACK.cx, L.RAIL_Y, L.RACK.z);
  const used = Math.min(pile, total); pile = Math.round((pile - used) * 100) / 100; rebuildPile();
  const temp = makeStack(total); temp.position.copy(start); tableRoot.add(temp);
  const dealerHand = new THREE.Vector3(L.DEALER_POS.x, L.FELT_Y, L.DEALER_POS.z + 0.36);
  reach(dealer, 1);
  await anim(0.55, (t) => { temp.position.lerpVectors(start, dealerHand, t); temp.position.y = L.FELT_Y + Math.sin(t * Math.PI) * 0.03; });
  tableRoot.remove(temp);
  const parts = Object.entries(bets).map(([k, v]) => { const s = makeStack(v); s.position.copy(dealerHand); tableRoot.add(s); const a = L.betAnchor(k);
    return anim(0.55, (t) => { s.position.lerpVectors(dealerHand, new THREE.Vector3(a.x, L.FELT_Y, a.z), t); }).then(() => tableRoot.remove(s)); });
  await Promise.all(parts);
  reach(dealer, 0);
  for (const [k, v] of Object.entries(bets)) game.placeBet(k, v);
  if (!opts.noRemember) lastPlaced = { bets: { ...bets }, label };
  phase = busy === 'resolving' ? 'betting' : busy; syncBets(); sfx('chip');
  return true;
}
// Chips released on the felt at (x,z) table-local.
let pendingVoice = null; // a voice bet waiting to be matched with slid chips
async function onPileReleased(x, z) {
  const amt = pile;
  if (!L.onFelt(x, z)) { returnPile(); toast('Chips back in your rack'); return; }
  const hit = L.areaAt(x, z);
  if (hit.area.id === 'come' && hit.inner >= 0) return dropZone(amt);
  const ambiguous = hit.inner < 0.012;
  const key = keyForArea(hit.area.id);
  if (key.err) { toast(key.err); say(key.err, 'dealer'); return; }
  const label = BET_LABEL(key);
  if (ambiguous) {
    const ok = await ask(`${sayMoney(amt)[0].toUpperCase() + sayMoney(amt).slice(1)} on ${label}?`, [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No', color: '#7a2a2a' }], `$${amt} — closest spot is ${label}`);
    if (ok !== 'yes') { toast('OK, chips stay put'); return; }
  }
  await dealerPlace({ [key]: amt }, 'on the ' + label.toLowerCase().replace(/^place /, ''));
}
async function dropZone(amt) {
  // "Come / place" drop zone: use a voice call if he said one, else the dealer asks.
  if (pendingVoice && performance.now() - pendingVoice.t < 6000) { const v = pendingVoice; pendingVoice = null; return handleVoice(v.text); }
  const p = game.point;
  const opts = [];
  if (p) opts.push({ id: 'come', label: 'Come' });
  opts.push({ id: '6and8', label: '6 & 8' }, { id: 'across', label: 'Across' }, { id: 'inside', label: 'Inside' });
  [4, 5, 6, 8, 9, 10].forEach((n) => opts.push({ id: 'p' + n, label: 'Place ' + n }));
  if (!p) opts.push({ id: 'pass', label: 'Pass Line' });
  opts.push({ id: 'no', label: 'Cancel', color: '#7a2a2a' });
  say(`${sayMoney(amt)}. Where would you like it?`, 'dealer');
  const c = await ask(`$${amt} — where to?`, opts, 'Say it, or tap: e.g. “six and eight”');
  if (!c || c === 'no') { toast('Chips stay put'); return; }
  const text = { come: `${amt} on the come`, '6and8': `${amt} six and eight`, across: `${amt} across`, inside: `${amt} inside`, pass: `${amt} on the pass line` }[c] || `${amt} on the ${c.slice(1)}`;
  return handleVoice(text);
}
let confirmResolver = null; let lastPlaced = null;
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const keyName = (k) => { const m = k.match(/^(place|hard|big)(\d+)$/); if (m) return (m[1] === 'place' ? 'the ' : `the ${m[1]} `) + numWords(+m[2]); return 'the ' + BET_LABEL(k).toLowerCase(); };
// Fallback to voice: tap a bet box, pick an amount right there.
function amountChoices(key) {
  if (/^place(6|8)$/.test(key) || /^big/.test(key)) return [6, 12, 18, 30, 60];
  if (/^place/.test(key)) return [5, 10, 15, 25, 50];
  if (/^hard|^any/.test(key)) return [1, 2, 5, 10, 25];
  if (/Odds/.test(key)) { const base = game.bets.pass || game.bets.dontPass || 5; return [base, base * 2, base * 3, base * 4, base * 5]; }
  return [5, 10, 25, 50, 100];
}
async function amountPicker(areaId, sx, sy) {
  const key = keyForArea(areaId); if (key.err) { toast(key.err); return; }
  const opts = amountChoices(key).filter((a) => game.canBet(key, a).ok && a <= available());
  if (!opts.length) { const r = game.canBet(key, amountChoices(key)[0]); toast(r.reason || 'Not enough chips'); return; }
  const label = BET_LABEL(key);
  let amt;
  if (mode === 'desktop' && sx != null) {
    const el = $('#picker'); el.hidden = false; el.querySelector('.ttl').textContent = label;
    const box = el.querySelector('.amts'); box.innerHTML = '';
    amt = await new Promise((res) => { opts.forEach((a) => { const b = document.createElement('button'); b.textContent = money(a); b.dataset.amt = a; b.onclick = () => res(a); box.appendChild(b); });
      const x = document.createElement('button'); x.textContent = '✕'; x.className = 'ghost'; x.onclick = () => res(null); box.appendChild(x);
      el.style.left = Math.min(innerWidth - 300, Math.max(8, sx - 140)) + 'px'; el.style.top = Math.max(60, sy - 110) + 'px'; amountPicker.close = () => res(null); });
    el.hidden = true; amountPicker.close = null;
  } else {
    const c = await ask(label, [...opts.map((a) => ({ id: String(a), label: money(a) })), { id: 'no', label: 'Cancel', color: '#7a2a2a' }], 'How much?');
    amt = c && c !== 'no' ? +c : null;
  }
  if (!amt) return;
  await dealerPlace({ [key]: amt }, key === 'come' ? 'on the come' : 'on the ' + label.toLowerCase().replace(/^place /, ''));
}
async function handleVoice(text) {
  const cmd = parseCommand(text, { point: game.point, bets: game.bets, unit: 5 });
  log('voice', JSON.stringify(text), '->', JSON.stringify(cmd));
  $('#heard').textContent = `“${text}”`;
  if (cmd.kind === 'confirm') { if (confirmResolver) confirmResolver(cmd.yes ? 'yes' : 'no'); return cmd; }
  if (cmd.kind === 'roll') { autoRoll(); return cmd; }
  if (['same', 'press', 'down'].includes(cmd.kind) && phase !== 'betting') { toast('Wait for the dice'); return cmd; }
  if (cmd.kind === 'same') {
    if (!lastPlaced) { say("I don't have a last bet yet. Tell me a bet.", 'dealer'); return cmd; }
    const ok = Object.entries(lastPlaced.bets).every(([k, v]) => game.canBet(k, v).ok);
    if (!ok) { say('That bet is not available right now.', 'dealer'); return cmd; }
    await dealerPlace(lastPlaced.bets, lastPlaced.label, { line: 'Same bet. ' + dealerCount(lastPlaced.bets, lastPlaced.label) }); return cmd;
  }
  if (cmd.kind === 'press') {
    const keys = cmd.keys.filter((k) => game.bets[k] > 0);
    if (!keys.length) { say(cmd.keys.length ? `You don't have a bet ${cmd.keys.map((k) => BET_LABEL(k).toLowerCase()).join(' or ')} to press.` : 'Press which bet?', 'dealer'); return cmd; }
    const bets = {}; keys.forEach((k) => (bets[k] = cmd.amount || game.bets[k]));
    const names = keys.map(keyName).join(' and ');
    await dealerPlace(bets, 'press', { line: `Press ${names}, ${sayMoney(Object.values(bets).reduce((a, b) => a + b, 0))} more`, noRemember: true }); return cmd;
  }
  if (cmd.kind === 'down') {
    const keys = cmd.keys.filter((k) => game.bets[k] > 0 && game.canTakeDown(k));
    if (!keys.length) { say(cmd.keys.some((k) => game.bets[k] > 0) ? "That bet can't come down." : "Nothing to take down there.", 'dealer'); return cmd; }
    let back = 0; const flying = [];
    for (const k of keys) { const st = betGroup.children.find((c) => c.userData.betKey === k); const amt = game.takeDown(k); back += amt;
      if (st) { const from = st.position.clone(), to = new THREE.Vector3(L.RACK.cx, L.RAIL_Y, L.RACK.z); betGroup.remove(st); const fly = makeStack(amt); fly.position.copy(from); tableRoot.add(fly);
        flying.push(anim(0.6, (t) => { fly.position.lerpVectors(from, to, t); fly.position.y += Math.sin(t * Math.PI) * 0.1; }).then(() => tableRoot.remove(fly))); } }
    const names = keys.map(keyName).join(' and ');
    say(`Taking down ${names}. ${cap(sayMoney(back))} back to you.`, 'dealer'); toast(`Dealer: ${names} down, ${money(back)} back`);
    reach(dealer, 1); await Promise.all(flying); reach(dealer, 0); syncBets(); updateHud(); save(); sfx('chip'); return cmd;
  }
  if (cmd.kind !== 'bet') { toast(`Didn't catch a bet in “${text}”`); return cmd; }
  if (phase !== 'betting') { toast('Wait for the dice'); return cmd; }
  const total = Object.values(cmd.bets).reduce((a, b) => a + b, 0);
  if (!total) { toast('Not enough for that bet'); return cmd; }
  await dealerPlace(cmd.bets, cmd.label, { change: cmd.change });
  if (cmd.assumed) hintOnce('assumed', 'No amount heard, so the dealer used the $5 minimum. Say an amount to change it.');
  return cmd;
}

// ---------------- prompts (DOM + 3D panel) ----------------
const promptPanel = new Panel(0.7, 0.42); promptPanel.mesh.visible = false;
promptPanel.mesh.position.set(-0.9, 1.42, -0.55); promptPanel.mesh.rotation.x = -0.25; tableRoot.add(promptPanel.mesh);
function ask(title, options, sub = '') {
  if (confirmResolver) confirmResolver(null);
  return new Promise((res) => {
    const done = (v) => { confirmResolver = null; promptPanel.mesh.visible = false; $('#prompt').hidden = true; res(v); };
    confirmResolver = done;
    promptPanel.draw(title, sub ? [sub] : [], options.map((o) => ({ ...o, onClick: () => done(o.id) })));
    promptPanel.mesh.visible = mode !== 'desktop'; // 3D prompt only in Vision Pro; the page shows its own
    const el = $('#prompt'); el.hidden = false; el.querySelector('h3').textContent = title; el.querySelector('p').textContent = sub;
    const box = el.querySelector('.opts'); box.innerHTML = '';
    options.forEach((o) => { const b = document.createElement('button'); b.textContent = o.label; if (o.color) b.style.background = o.color; b.onclick = () => done(o.id); b.dataset.id = o.id; box.appendChild(b); });
  });
}

// ---------------- speech ----------------
let speaking = 0, lastSpokeEnd = 0, voicePick = null;
function say(text, who = 'dealer', quiet = false) {
  if (!text) return;
  if (!quiet) { const c = $('#callout'); c.textContent = text; c.classList.add('show'); clearTimeout(say.t); say.t = setTimeout(() => c.classList.remove('show'), 4500); }
  const synth = window.speechSynthesis; if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;
  const u = new SpeechSynthesisUtterance(text);
  if (!voicePick) { const vs = synth.getVoices().filter((v) => /^en/i.test(v.lang)); voicePick = { stick: vs[0], dealer: vs[1] || vs[0] }; }
  if (voicePick[who]) u.voice = voicePick[who];
  u.rate = who === 'stick' ? 1.08 : 1.0; u.pitch = who === 'stick' ? 0.9 : 1.05;
  speaking++; u.onend = u.onerror = () => { speaking = Math.max(0, speaking - 1); lastSpokeEnd = performance.now(); };
  try { synth.speak(u); } catch { speaking = Math.max(0, speaking - 1); }
}
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, listening = false;
function toggleMic() { if (listening) stopMic(); else startMic(); }
function stopMic() { if (!listening) return; listening = false; try { rec.stop(); } catch {} updateHud(); }
function startMic() {
  unlockAudio();
  if (!SR) { toast('Voice betting is not available in this browser. Use the bet panel or type a bet.'); $('#betpanel').hidden = false; return; }
  if (listening) return;
  rec = new SR(); rec.lang = 'en-US'; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 1;
  rec.onresult = (e) => {
    const res = e.results[e.results.length - 1]; const text = res[0].transcript.trim();
    if (!res.isFinal) { $('#heard').textContent = `“${text}…”`; return; }
    if (speaking || performance.now() - lastSpokeEnd < 700) { log('ignored (dealer speaking)', text); return; } // don't hear our own callouts
    if (pile > 0 && /\b(come|six|eight|across|inside|place|four|five|nine|ten)\b/i.test(text) && !/\d|hundred|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|one|two|three/i.test(text.replace(/\b(six|eight|four|five|nine|ten)\b/gi, ''))) {
      handleVoice(`${pile} ${text}`); return; // "six and eight" with chips already slid: use the pile amount
    }
    handleVoice(text);
  };
  rec.onerror = (e) => { log('speech error', e.error); if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { listening = false; toast('Microphone blocked. Use the bet panel.'); $('#betpanel').hidden = false; updateHud(); } };
  rec.onend = () => { if (listening) { try { rec.start(); } catch {} } };
  try { rec.start(); listening = true; say('Go ahead, tell me your bet.', 'dealer'); } catch (e) { toast('Could not start voice: ' + e.message); }
  updateHud();
}

// ---------------- dice-setter UI ----------------
const FACE_GLYPH = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
const setPanel = new Panel(0.5, 0.2); setPanel.mesh.visible = false; tableRoot.add(setPanel.mesh);
setPanel.mesh.position.set(L.DICE_SPOT.x, L.FELT_Y + 0.16, L.DICE_SPOT.z - 0.24); setPanel.mesh.rotation.x = -0.45;
const topTags = [null, null];
function updateSetUI() {
  if (typeof document === 'undefined' || !setPanel) return;
  const on = canSet();
  const bar = $('#setbar');
  if (bar) {
    bar.hidden = !(on && mode === 'desktop' && !guideOpen);
    curSet.forEach(([t, f], i) => { const bt = bar.querySelector(`[data-die="${i}"][data-act="top"]`); if (bt) bt.innerHTML = `<b>${FACE_GLYPH[t]}</b> ${t}`; const bf = bar.querySelector(`[data-die="${i}"][data-act="turn"]`); if (bf) bf.title = `Turn (facing you: ${f})`; });
    const sum = $('#setsum'); if (sum) sum.textContent = `On top: ${curSet[0][0]} + ${curSet[1][0]} = ${curSet[0][0] + curSet[1][0]} · facing you: ${curSet[0][1]}-${curSet[1][1]}`;
    const mine = bar.querySelector('[data-set="mine"]'); if (mine) mine.disabled = !mySet;
  }
  dice.forEach(({ mesh }, i) => {
    const want = `${curSet[i][0]}`;
    if (!topTags[i] || topTags[i].userData.t !== want) { if (topTags[i]) tableRoot.remove(topTags[i]); topTags[i] = textSprite(want, '#1a1200', 'rgba(255,224,102,0.95)', 0.026); topTags[i].userData.t = want; tableRoot.add(topTags[i]); }
    topTags[i].visible = on; const p = spotPos(i); topTags[i].position.set(p.x, L.FELT_Y + 0.055, p.z);
  });
  setPanel.mesh.visible = on && mode !== 'desktop';
  if (setPanel.mesh.visible) setPanel.draw('Set your dice — pinch a die to change its top', [], [
    { id: 't0', label: `Die 1: ${curSet[0][0]} ▲`, onClick: () => cycleTop(0) }, { id: 'r0', label: 'Die 1 ⟳', color: '#3a3a6a', onClick: () => turnDie(0) },
    { id: 't1', label: `Die 2: ${curSet[1][0]} ▲`, onClick: () => cycleTop(1) }, { id: 'r1', label: 'Die 2 ⟳', color: '#3a3a6a', onClick: () => turnDie(1) },
    { id: 'hw', label: 'Hardway', color: '#6a3a1a', onClick: () => applyPreset('hardway') }, { id: '3v', label: '3-V', color: '#6a3a1a', onClick: () => applyPreset('threeV') },
    { id: '2v', label: '2-V', color: '#6a3a1a', onClick: () => applyPreset('twoV') }, { id: 'my', label: 'My set', color: mySet ? '#6a3a1a' : '#444', onClick: () => applyPreset('mine') },
  ]);
}

// ---------------- simple tween + sfx ----------------
const tweens = [];
function anim(dur, fn) { return new Promise((r) => { const tw = { t: 0, dur: Math.max(0.01, dur), fn, r }; tweens.push(tw); fn(0); }); }
const wait = (s) => anim(s, () => {});
function stepTweens(dt) {
  for (let i = tweens.length - 1; i >= 0; i--) { const tw = tweens[i]; tw.t += dt * speed; const k = Math.min(1, tw.t / tw.dur); const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; tw.fn(e); if (k >= 1) { tweens.splice(i, 1); tw.r(); } }
}
let actx = null;
function unlockAudio() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state !== 'running') actx.resume(); Crowd.start(actx); } catch {} }
addEventListener('pointerdown', unlockAudio, { capture: true }); addEventListener('keydown', unlockAudio);
function sfx(kind) {
  if (Crowd.isMuted()) return;
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') return;
    const n = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
    o.type = kind === 'dice' ? 'square' : 'triangle'; o.frequency.value = kind === 'dice' ? 180 + Math.random() * 120 : 2400 + Math.random() * 600;
    g.gain.setValueAtTime(0.05, n); g.gain.exponentialRampToValueAtTime(0.0001, n + (kind === 'dice' ? 0.05 : 0.07));
    o.connect(g).connect(actx.destination); o.start(n); o.stop(n + 0.1);
  } catch {}
}

// ---------------- HUD ----------------
const money = (v) => '$' + (Math.round(v * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
let toastT = 0;
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 3200); log('toast', msg); }
function showNet(n) { const el = $('#net'); el.textContent = (n > 0 ? '+' : '−') + money(Math.abs(n)) + (n > 0 ? ' won' : ' lost'); el.className = n > 0 ? 'win show' : 'lose show'; clearTimeout(showNet.t); showNet.t = setTimeout(() => (el.className = ''), 2600); }
function showRollBanner(r) { const el = $('#roll'); el.textContent = `${r.d1} + ${r.d2} = ${r.total}`; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
const hudPanel = new Panel(0.56, 0.36); hudPanel.mesh.visible = false; tableRoot.add(hudPanel.mesh);
hudPanel.mesh.position.set(-1.62, 1.25, 0.95); hudPanel.mesh.rotation.set(-0.3, 0.75, 0.15);
let placing = false;
function mpPush() { if (!mp?.active) return; const sig = `${game.bank}|${JSON.stringify(game.bets)}`; if (sig === lastSig) return; lastSig = sig; mp.sendState({ bank: game.bank, onTable: game.onTable, bets: { ...game.bets } }); }
function updateHud() {
  mpPush();
  $('#bank').textContent = money(available());
  $('#ontable').textContent = money(game.onTable);
  $('#point').textContent = game.point ? game.point : 'OFF';
  $('#pile').textContent = pile ? `In hand: ${money(pile)} — drag it onto the table` : '';
  $('#btnRoll').disabled = phase !== 'betting';
  $('#btnMic').textContent = listening ? '🎙️ Listening…' : '🎤 Talk to dealer';
  $('#btnMic').classList.toggle('on', listening);
  if (mode !== 'desktop') {
    hudPanel.draw(`Bank ${money(available())}`, [`Point ${game.point || 'OFF'} · On table ${money(game.onTable)}${pile ? ' · Hand ' + money(pile) : ''}`], [
      { id: 'roll', label: '🎲 Roll', onClick: () => autoRoll() },
      { id: 'mic', label: listening ? '🎙️ On' : '🎤 Voice', color: listening ? '#8a6a00' : '#2d4a6a', onClick: toggleMic },
      { id: 'back', label: '↩ Chips back', color: '#555', onClick: returnPile },
      { id: 'move', label: placing ? '✓ Done' : '✥ Move table', color: '#3a3a6a', onClick: () => setPlacing(!placing) },
      { id: 'rotl', label: '⟲ Rotate', color: '#3a3a6a', onClick: () => rotateTable(Math.PI / 12) },
      { id: 'rotr', label: '⟳ Rotate', color: '#3a3a6a', onClick: () => rotateTable(-Math.PI / 12) },
      { id: 'exit', label: 'Exit', color: '#7a2a2a', onClick: () => renderer.xr.getSession()?.end() },
    ]);
  }
}

// ---------------- table placement (XR) ----------------
const reticle = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.16, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf3c316 }));
reticle.visible = false; scene.add(reticle);
let hitTestSource = null, hitPose = null;
function setPlacing(v) { placing = v; reticle.visible = v; toast(v ? 'Look at the floor where the table should go, then pinch' : 'Table placed'); updateHud(); }
function rotateTable(a) { // rotate around the player's standing spot so he stays at the rail
  const pivot = tableRoot.localToWorld(new THREE.Vector3(L.PLAYER_SPOT.x, 0, L.PLAYER_SPOT.z));
  tableRoot.rotation.y += a; tableRoot.updateMatrixWorld();
  const after = tableRoot.localToWorld(new THREE.Vector3(L.PLAYER_SPOT.x, 0, L.PLAYER_SPOT.z));
  tableRoot.position.add(pivot.sub(after)); tableRoot.updateMatrixWorld();
}
// Put the table so the viewer stands at the player spot (VR) or centered on a floor point (AR).
function placeTableForViewer(floorPoint) {
  const xrCam = renderer.xr.getCamera(); const pos = new THREE.Vector3(), dir = new THREE.Vector3();
  xrCam.getWorldPosition(pos); xrCam.getWorldDirection(dir); dir.y = 0; if (dir.lengthSq() < 1e-4) dir.set(0, 0, -1); dir.normalize();
  const yaw = Math.atan2(-dir.x, -dir.z); // table "-z" (far side) points where he looks
  tableRoot.rotation.set(0, yaw, 0);
  if (floorPoint) { tableRoot.position.set(floorPoint.x, floorPoint.y, floorPoint.z); }
  else { const off = new THREE.Vector3(L.PLAYER_SPOT.x, 0, L.PLAYER_SPOT.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw); tableRoot.position.set(pos.x - off.x, 0, pos.z - off.z); }
  tableRoot.updateMatrixWorld();
}

// ---------------- XR session ----------------
async function enterXR() {
  if (!navigator.xr) return toast('WebXR not available here');
  let session = null; mode = 'vr';
  const common = ['local-floor', 'hand-tracking'];
  try {
    if (await navigator.xr.isSessionSupported('immersive-ar')) {
      session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['local-floor'], optionalFeatures: ['hit-test', 'hand-tracking', 'plane-detection', 'anchors', 'dom-overlay'], domOverlay: { root: $('#xrOverlay') } });
      mode = 'ar';
    }
  } catch (e) { log('immersive-ar refused, falling back to VR:', e.message); session = null; }
  if (!session) {
    try { session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: [...common, 'bounded-floor'] }); mode = 'vr'; }
    catch (e) { mode = 'desktop'; return toast('Could not start immersive mode: ' + e.message); }
  }
  renderer.xr.setReferenceSpaceType('local-floor');
  await renderer.xr.setSession(session);
  orbit.enabled = false;
  scene.background = mode === 'ar' ? null : new THREE.Color(0x0e0f12);
  floorVis.visible = mode !== 'ar'; shadowCatcher.visible = mode === 'ar';
  hudPanel.mesh.visible = true; updateHud(); updateSetUI();
  if (mode === 'ar' && session.requestHitTestSource) {
    try { const vs = await session.requestReferenceSpace('viewer'); hitTestSource = await session.requestHitTestSource({ space: vs }); } catch { hitTestSource = null; }
  }
  setTimeout(() => { if (mode === 'ar' && hitTestSource) setPlacing(true); else placeTableForViewer(null); }, 300);
  say('Welcome to the table. Grab the dice when you are ready.', 'stick');
  session.addEventListener('end', () => {
    mode = 'desktop'; hitTestSource = null; placing = false; reticle.visible = false; hudPanel.mesh.visible = false;
    scene.background = BG; floorVis.visible = true; shadowCatcher.visible = false; tableRoot.position.set(0, 0, 0); tableRoot.rotation.set(0, 0, 0); orbit.enabled = true; updateHud(); updateSetUI();
  });
}

// ---------------- input: shared grab logic ----------------
const raycaster = new THREE.Raycaster();
const tmpV = new THREE.Vector3();
const toLocal = (w) => tableRoot.worldToLocal(w.clone());
const pickables = () => [promptPanel.mesh, hudPanel.mesh, ...dice.map((d) => d.mesh), ...(canSet() ? [diceProxy] : []), dealer.root, dealer2.root, ...(pileMesh ? [pileMesh] : []), ...rackStacks, betGroup, felt].filter((o) => o.visible !== false);
// A grab session follows one hand / pointer from press to release.
// which die did the pointer mean? the one whose centre is closest to the ray (robust when one die partly hides the other)
const dieIndexOf = (ray) => { const r = new THREE.Ray(ray.origin, ray.dir); const d = dice.map(({ mesh }) => r.distanceSqToPoint(mesh.getWorldPosition(new THREE.Vector3()))); return d[0] <= d[1] ? 0 : 1; };
const isCrew = (o) => { for (let x = o; x; x = x.parent) if (x === dealer.root || x === dealer2.root) return true; return false; };
// A grab session follows one hand / pointer from press to release.
class Grab {
  constructor(src) { this.src = src; this.kind = null; this.hist = []; }
  begin({ point, ray }) {
    this.touched = false; this.p0m = null;
    if (placing) { if (hitPose) placeTableForViewer(hitPose); else if (ray) { const p = rayFloor(ray); if (p) placeTableForViewer(p); } setPlacing(false); return; }
    // 0. a hand right at the dice wins over any panel behind them
    if (point && canSet()) { const lp = toLocal(point); const ds = dice.map((d) => d.mesh.position.distanceTo(lp)); if (Math.min(...ds) < 0.07) return this.pend(ds[0] <= ds[1] ? 0 : 1, lp, false); }
    // 1. buttons on panels (ray)
    if (ray) { raycaster.set(ray.origin, ray.dir); const hits = raycaster.intersectObjects([promptPanel.mesh, hudPanel.mesh, setPanel.mesh].filter((m) => m.visible));
      if (hits.length) { const b = hits[0].object.userData.panel.hit(hits[0].uv); if (b) { b.onClick(); sfx('chip'); } this.touched = true; return; } }
    // 2. near-hand grabs (hand tracking / grip)
    if (point) { const lp = toLocal(point);
      if (pileMesh && lp.distanceTo(pileMesh.position) < 0.07) return this.start('pile', lp);
      for (const s of rackStacks) if (lp.distanceTo(s.position) < 0.055) { addToPile(s.userData.denom); this.kind = 'rack'; this.rackStack = s; return; }
      const near = betGroup.children.find((s) => lp.distanceTo(s.position) < 0.035 && game.canTakeDown(s.userData.betKey));
      if (near && phase === 'betting') { const amt = game.takeDown(near.userData.betKey); pile += amt; pilePos.copy(near.position); rebuildPile(); syncBets(); toast(`Picked up ${money(amt)}`); return this.start('pile', lp); }
    }
    // 3. ray grabs
    if (ray) { raycaster.set(ray.origin, ray.dir); const hits = raycaster.intersectObjects(pickables(), true);
      for (const h of hits) { let o = h.object;
        if (o.name === 'die') { if (canSet()) return this.pend(dieIndexOf(ray), toLocal(h.point), true); continue; }
        if (isCrew(o)) { this.kind = 'ptt'; this.t0 = performance.now(); if (listening) { stopMic(); this.kind = null; this.touched = true; } else startMic(); return; }
        while (o && !o.userData.isPile && o.userData.denom === undefined && o.userData.rackDenom === undefined && !o.userData.betKey && o !== felt) o = o.parent;
        if (!o) continue;
        if (o.userData.isPile) return this.start('pile', toLocal(h.point), true);
        if (o.userData.rackDenom !== undefined || o.userData.denom !== undefined) { addToPile(o.userData.rackDenom ?? o.userData.denom); this.touched = true; return; }
        if (o.userData.betKey && phase === 'betting' && game.canTakeDown(o.userData.betKey)) { const amt = game.takeDown(o.userData.betKey); pile += amt; pilePos.copy(o.position); rebuildPile(); syncBets(); return this.start('pile', toLocal(h.point), true); }
        if (o === felt) { const lp = toLocal(h.point); if (pile) { pilePos.set(lp.x, L.FELT_Y, lp.z); rebuildPile(); onPileReleased(lp.x, lp.z); } else if (phase === 'betting' && L.onFelt(lp.x, lp.z)) { this.touched = true; amountPicker(L.areaAt(lp.x, lp.z).area.id, this.sx0, this.sy0); } return; }
      } }
  }
  // finger/pointer is down on a die: a tap changes its top face, a hold turns it, moving picks both dice up
  pend(i, lp, byRay) { this.kind = 'diceDown'; this.dieIdx = i; this.byRay = byRay; this.t0 = performance.now(); this.p0 = lp.clone(); this.p0m = byRay ? null : lp.clone(); this.hist = [{ t: this.t0, p: lp.clone() }]; }
  start(kind, lp, byRay = false) { this.kind = kind; this.byRay = byRay; this.offset = null; this.hist = [{ t: performance.now(), p: lp.clone() }];
    if (kind === 'dice') {
      phase = 'holding'; diceAtSpot = false; updateSetUI();
      const c = dice[0].body.position.clone().vadd(dice[1].body.position).scale(0.5);
      this.offs = dice.map(({ body }) => new THREE.Vector3(body.position.x - c.x, 0, body.position.z - c.z));
      dice.forEach(({ body }) => { body.type = CANNON.Body.KINEMATIC; body.velocity.setZero(); body.angularVelocity.setZero(); });
      this.move(lp); log('pickup', this.src);
    }
    this.lastLocal = lp.clone(); sfx('chip'); }
  // lp = current table-local point of the hand / pointer
  move(lp) {
    if (!this.kind || this.kind === 'rack' || this.kind === 'ptt' || !lp) return;
    if (this.kind === 'diceDown') { // hands / rays: pick up once it moves ~2 cm (3 cm on a ray)
      if (this.src === 'mouse') return;
      if (!this.p0m) { this.p0m = lp.clone(); return; }
      if (Math.hypot(lp.x - this.p0m.x, lp.z - this.p0m.z) + Math.abs(lp.y - this.p0m.y) * 0.5 > (this.byRay ? 0.03 : 0.02)) this.start('dice', lp, this.byRay);
      return;
    }
    const now = performance.now(); this.hist.push({ t: now, p: lp.clone() }); while (this.hist.length > 3 && now - this.hist[0].t > 160) this.hist.shift();
    if (this.kind === 'dice') dice.forEach(({ body }, i) => { const o = this.offs[i]; body.position.set(lp.x + o.x, Math.max(lp.y, L.FELT_Y + DIE / 2 + 0.002), lp.z + o.z); });
    if (this.kind === 'pile' && pileMesh) {
      const y = lp.y - L.FELT_Y < 0.06 ? L.FELT_Y : lp.y; // slide along felt when near it, lift otherwise
      pileMesh.position.set(lp.x, Math.max(L.FELT_Y, Math.min(y, L.FELT_Y + 0.6)), lp.z); pilePos.copy(pileMesh.position);
      showGlow(lp.x, lp.z);
    }
  }
  // Release velocity: least-squares slope over the last ~110 ms of hand samples (smooths jitter); falls back to first/last.
  velocity() {
    const h = this.hist; if (h.length < 2) return new THREE.Vector3();
    const tEnd = h[h.length - 1].t; let sm = h.filter((e) => tEnd - e.t <= 110); if (sm.length < 3) sm = h.slice(-2);
    const span = (sm[sm.length - 1].t - sm[0].t) / 1000;
    if (sm.length < 3 || span < 0.03) { const a = sm[0], b = sm[sm.length - 1]; const dt = THREE.MathUtils.clamp((b.t - a.t) / 1000, 0.016, 0.06); return b.p.clone().sub(a.p).divideScalar(dt); } // clamp dt so slow frames don't kill a flick
    let mt = 0; const mp = new THREE.Vector3(); sm.forEach((e) => { mt += e.t; mp.add(e.p); }); mt /= sm.length; mp.divideScalar(sm.length);
    let den = 0; const num = new THREE.Vector3(); sm.forEach((e) => { const dt = (e.t - mt) / 1000; den += dt * dt; num.addScaledVector(e.p.clone().sub(mp), dt); });
    return num.divideScalar(den);
  }
  // side spin from how the hand curved during the swing (radians/s around vertical)
  sideSpin() {
    const h = this.hist; if (h.length < 4) return new THREE.Vector3();
    const m = Math.floor(h.length / 2), a = h[0], b = h[m], c = h[h.length - 1];
    const h1 = Math.atan2(b.p.z - a.p.z, b.p.x - a.p.x), h2 = Math.atan2(c.p.z - b.p.z, c.p.x - b.p.x);
    let d = h2 - h1; d = Math.atan2(Math.sin(d), Math.cos(d)); const T = Math.max(0.03, (c.t - a.t) / 2000);
    return new THREE.Vector3(0, THREE.MathUtils.clamp(-d / T * 0.5, -8, 8), 0);
  }
  end(assist = 1, vOverride = null) {
    const k = this.kind; this.kind = null;
    if (k === 'ptt') { if (performance.now() - this.t0 > 600) setTimeout(stopMic, 700); return; } // held = push-to-talk; a quick tap leaves the mic on
    if (k === 'diceDown') { if (performance.now() - this.t0 < 450) cycleTop(this.dieIdx); else turnDie(this.dieIdx); return; }
    if (k === 'dice') {
      const v = vOverride ? vOverride.clone() : this.velocity().multiplyScalar(assist);
      if (v.length() < 0.5) { returnDiceToSpot(); hintOnce('drop', 'Swing toward the far wall and let go to throw'); return; }
      if (v.length() > 7) v.setLength(7);
      if (!vOverride) v.y = Math.max(v.y, 0.3 * Math.hypot(v.x, v.z)); // a flat hand swing still gets a little arc, like a real toss
      const dir = new THREE.Vector3(v.x, 0, v.z); if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0); dir.normalize();
      const w = new THREE.Vector3().crossVectors(dir, UP).multiplyScalar(3.2 * v.length()).add(this.sideSpin());
      throwDice(v, w, null);
    }
    if (k === 'pile' && pileMesh) { showGlow(null); pileMesh.position.y = L.FELT_Y; pilePos.copy(pileMesh.position); onPileReleased(pilePos.x, pilePos.z); }
  }
}
const hinted = new Set(); function hintOnce(id, msg) { if (hinted.has(id)) return; hinted.add(id); toast(msg); }
const hl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff3a0, transparent: true, opacity: 0.28, depthWrite: false }));
hl.visible = false; tableRoot.add(hl);
function highlightArea(x, z) {
  if (x == null || !L.onFelt(x, z)) { hl.visible = false; return; }
  const a = L.areaAt(x, z).area; hl.visible = false; return; hl.scale.set(a.x1 - a.x0, 1, a.z1 - a.z0); hl.position.set((a.x0 + a.x1) / 2, L.FELT_Y + 0.001, (a.z0 + a.z1) / 2);
}
function rayFloor(ray) { if (Math.abs(ray.dir.y) < 1e-3) return null; const t = -ray.origin.y / ray.dir.y; return t > 0 ? ray.origin.clone().addScaledVector(ray.dir, t) : null; }
function rayPlaneLocal(ray, y) { // intersect world ray with table-local horizontal plane
  const o = toLocal(ray.origin), d = toLocal(ray.origin.clone().add(ray.dir)).sub(o);
  if (Math.abs(d.y) < 1e-4) return null; const t = (y - o.y) / d.y; return t > 0 ? o.addScaledVector(d, t) : null;
}

// ---------------- XR controllers & hands ----------------
const xrInputs = [0, 1].map((i) => {
  const ctrl = renderer.xr.getController(i), grip = renderer.xr.getControllerGrip(i), hand = renderer.xr.getHand(i);
  scene.add(ctrl, grip, hand);
  const st = { i, ctrl, grip, hand, source: null, grab: new Grab(i), pinching: false, tips: [] };
  ctrl.addEventListener('connected', (e) => { st.source = e.data; });
  ctrl.addEventListener('disconnected', () => { if (st.grab.kind) st.grab.end(); st.source = null; });
  const rayOf = () => { const o = new THREE.Vector3(), q = new THREE.Quaternion(); ctrl.getWorldPosition(o); ctrl.getWorldQuaternion(q); return { origin: o, dir: new THREE.Vector3(0, 0, -1).applyQuaternion(q) }; };
  const gripPoint = () => (grip.visible ? grip.getWorldPosition(new THREE.Vector3()) : null);
  st.rayOf = rayOf; st.gripPoint = gripPoint;
  ctrl.addEventListener('selectstart', () => { if (st.source?.hand) return; st.grab.begin({ point: gripPoint(), ray: rayOf() }); st.selecting = true; });
  ctrl.addEventListener('selectend', () => { if (st.source?.hand) return; st.selecting = false; st.grab.end(st.grab.byRay ? 1.6 : 1.15); });
  // fingertip markers so you can see the pinch point
  for (let k = 0; k < 2; k++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), new THREE.MeshBasicMaterial({ color: 0xf3c316 })); m.visible = false; scene.add(m); st.tips.push(m); }
  return st;
});
function stepXRInput(frame) {
  for (const st of xrInputs) {
    const src = st.source;
    if (src?.hand && st.hand.joints['index-finger-tip'] && st.hand.joints['thumb-tip']) {
      const it = st.hand.joints['index-finger-tip'].getWorldPosition(new THREE.Vector3()), tt = st.hand.joints['thumb-tip'].getWorldPosition(new THREE.Vector3());
      st.tips[0].position.copy(it); st.tips[1].position.copy(tt); st.tips.forEach((m) => (m.visible = true));
      const d = it.distanceTo(tt), mid = it.clone().add(tt).multiplyScalar(0.5);
      if (!st.pinching && d < 0.018) { st.pinching = true; st.grab.begin({ point: mid, ray: st.rayOf() }); }
      else if (st.pinching && d > 0.035) { st.pinching = false; st.grab.end(1.15); }
      else if (st.pinching) st.grab.move(toLocal(mid));
    } else {
      st.tips.forEach((m) => (m.visible = false));
      if (st.selecting && st.grab.kind) {
        const gp = st.gripPoint();
        if (gp && !st.grab.byRay) st.grab.move(toLocal(gp));
        else { const p = rayPlaneLocal(st.rayOf(), st.grab.kind === 'dice' ? L.FELT_Y + 0.1 : L.FELT_Y); if (p) st.grab.move(p); }
      }
    }
  }
  // placement reticle
  if (placing) {
    hitPose = null;
    if (hitTestSource && frame) { const r = frame.getHitTestResults(hitTestSource); if (r.length) { const p = r[0].getPose(renderer.xr.getReferenceSpace()); if (p) hitPose = new THREE.Vector3(p.transform.position.x, p.transform.position.y, p.transform.position.z); } }
    if (!hitPose) { const xrCam = renderer.xr.getCamera(); const o = xrCam.getWorldPosition(new THREE.Vector3()), d = xrCam.getWorldDirection(new THREE.Vector3()); hitPose = rayFloor({ origin: o, dir: d }); }
    if (hitPose) { reticle.position.copy(hitPose); reticle.visible = true; }
  }
}

// ---------------- desktop / touch input ----------------
const orbit = new OrbitControls(camera, renderer.domElement);
camera.position.set(-0.62, 1.72, 1.08);
orbit.target.set(-0.55, L.FELT_Y, 0.2); orbit.maxPolarAngle = Math.PI * 0.47; orbit.minDistance = 0.6; orbit.maxDistance = 4.5; orbit.update();
const mouseGrab = new Grab('mouse');
const ndc = new THREE.Vector2();
function pointerRay(e) { const r = renderer.domElement.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); raycaster.setFromCamera(ndc, camera); return { origin: raycaster.ray.origin.clone(), dir: raycaster.ray.direction.clone() }; }
renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (renderer.xr.isPresenting) return;
  unlockAudio();
  const ray = pointerRay(e);
  mouseGrab.sx0 = e.clientX; mouseGrab.sy0 = e.clientY;
  mouseGrab.begin({ ray });
  if (e.button === 2 && mouseGrab.kind === 'diceDown') { turnDie(mouseGrab.dieIdx); mouseGrab.kind = null; mouseGrab.touched = true; } // right-click = turn
  if (mouseGrab.kind || mouseGrab.touched) { orbit.enabled = false; if (mouseGrab.kind) renderer.domElement.setPointerCapture(e.pointerId); }
}, { capture: true });
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!mouseGrab.kind) return;
  if (mouseGrab.kind === 'diceDown') { // drag starts after 8 px so a tap stays a tap
    if (Math.hypot(e.clientX - mouseGrab.sx0, e.clientY - mouseGrab.sy0) > 8) { const p = rayPlaneLocal(pointerRay(e), L.FELT_Y + 0.08); if (p) mouseGrab.start('dice', p, true); }
    return;
  }
  const p = rayPlaneLocal(pointerRay(e), mouseGrab.kind === 'dice' ? L.FELT_Y + 0.08 : L.FELT_Y); if (p) mouseGrab.move(p);
});
renderer.domElement.addEventListener('pointerup', () => {
  if (mouseGrab.touched && !mouseGrab.kind) { mouseGrab.touched = false; orbit.enabled = true; return; }
  if (!mouseGrab.kind) return;
  orbit.enabled = true;
  if (mouseGrab.kind === 'dice') {
    // mouse/touch flicks are slow in table units: aim the toss along the flick and give it casino speed
    const lv = flickVelocity(mouseGrab.velocity());
    if (!lv) { mouseGrab.kind = null; returnDiceToSpot(); return hintOnce('flick', 'Drag the dice and flick toward the far wall (or tap Roll)'); }
    return mouseGrab.end(1, lv);
  }
  mouseGrab.end(1);
});

// ---------------- DOM wiring ----------------
$('#btnRoll').onclick = autoRoll;
document.querySelectorAll('#setbar [data-act]').forEach((b) => b.addEventListener('click', () => (b.dataset.act === 'top' ? cycleTop(+b.dataset.die) : turnDie(+b.dataset.die))));
document.querySelectorAll('#setbar [data-set]').forEach((b) => b.addEventListener('click', () => applyPreset(b.dataset.set)));
$('#btnSound').onclick = () => { unlockAudio(); Crowd.setMuted(!Crowd.isMuted()); $('#btnSound').textContent = Crowd.isMuted() ? '🔇' : '🔊'; };
$('#ver').textContent = VERSION;
$('#btnMic').onclick = toggleMic;
$('#btnXR').onclick = enterXR;
$('#btnPanel').onclick = () => { $('#betpanel').hidden = !$('#betpanel').hidden; };
$('#btnReset').onclick = () => { if (!confirm('Start over with $1,000 play money? This clears your bets.')) return; Object.assign(game, new Craps()); pile = 0; rebuildPile(); syncBets(); toast('Fresh $1,000 in play money'); };
let chipSel = 25;
document.querySelectorAll('[data-chip]').forEach((b) => b.addEventListener('click', () => { chipSel = +b.dataset.chip; document.querySelectorAll('[data-chip]').forEach((x) => x.classList.toggle('sel', x === b)); }));
document.querySelectorAll('[data-bet]').forEach((b) => b.addEventListener('click', () => {
  if (phase !== 'betting') return toast('Wait for the dice');
  const key = keyForArea(b.dataset.bet); if (key.err) return toast(key.err);
  dealerPlace({ [key]: chipSel }, 'on the ' + BET_LABEL(key).toLowerCase().replace(/^place /, ''));
}));
$('#typeForm').addEventListener('submit', (e) => { e.preventDefault(); const t = $('#typeBet').value.trim(); if (t) handleVoice(t); $('#typeBet').value = ''; });
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
(async () => {
  let xrVR = false, xrAR = false;
  if (navigator.xr) { try { xrVR = await navigator.xr.isSessionSupported('immersive-vr'); } catch {} try { xrAR = await navigator.xr.isSessionSupported('immersive-ar'); } catch {} }
  $('#btnXR').hidden = !(xrVR || xrAR);
  $('#btnXR').textContent = xrAR ? '🥽 Put table in my room (AR)' : '🥽 Enter Vision Pro mode';
  $('#voiceNote').textContent = SR ? 'Voice betting available — tap 🎤 and say “twenty-five on the pass line”.' : 'Voice betting isn’t available in this browser — use the bet panel or type a bet.';
  if (!SR) $('#betpanel').hidden = false;
})();

// ---------------- intuitive helpers: glow areas, snap label, aim arc, turn marker, floating $ ----------------
const par = { x: 0, y: 0, tx: 0, ty: 0 };
addEventListener('pointermove', (e) => { if (mouseGrab.kind) return; par.tx = (e.clientX / innerWidth - 0.5) * 2; par.ty = -(e.clientY / innerHeight - 0.5) * 2; });
function textSprite(text, color = '#fff', bg = 'rgba(0,0,0,0.65)', h = 0.05) {
  const c = document.createElement('canvas'); const g = c.getContext('2d'); g.font = 'bold 64px system-ui, sans-serif';
  const w = Math.ceil(g.measureText(text).width) + 48; c.width = w; c.height = 96; g.font = 'bold 64px system-ui, sans-serif';
  if (bg) { g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, 96, 30); g.fill(); }
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,0.6)'; if (!bg) g.strokeText(text, w / 2, 50); g.fillText(text, w / 2, 50);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); sp.scale.set(h * w / 96, h, 1); sp.renderOrder = 20; return sp;
}
const floaters = [];
function floatText(text, x, z, color) { const sp = textSprite(text, color, null, 0.06); sp.position.set(x, L.FELT_Y + 0.06, z); tableRoot.add(sp); floaters.push({ sp, t: 0 }); }
// glowing bet areas while dragging chips
const glowGroup = new THREE.Group(); glowGroup.visible = false; tableRoot.add(glowGroup);
const glowMats = { on: new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }), ok: new THREE.MeshBasicMaterial({ color: 0x7dffb0, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }) };
const glowTiles = L.AREAS.flatMap((a) => a.rects.map(([x0, x1, z0, z1]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 - 0.008, z1 - z0 - 0.008).rotateX(-Math.PI / 2), glowMats.ok); m.position.set((x0 + x1) / 2, L.FELT_Y + 0.0015, (z0 + z1) / 2); m.userData.id = a.id; glowGroup.add(m); return m; }));
let snapLabel = null, snapId = null;
function validArea(id) { if (id === 'come') return true; const k = keyForArea(id); return !k.err; }
function showGlow(x, z) {
  if (x == null) { glowGroup.visible = false; if (snapLabel) { tableRoot.remove(snapLabel); snapLabel = null; snapId = null; } return; }
  glowGroup.visible = true; const hit = L.onFelt(x, z) ? L.areaAt(x, z) : null; const id = hit ? hit.area.id : null;
  glowTiles.forEach((m) => { const v = validArea(m.userData.id); m.visible = v; m.material = m.userData.id === id ? glowMats.on : glowMats.ok; m.scale.setScalar(m.userData.id === id ? 1 + Math.sin(performance.now() / 120) * 0.01 : 1); });
  const label = id ? (id === 'come' ? `${money(pile)} → Come / Place (dealer asks)` : (keyForArea(id).err ? `Not now: ${BET_LABEL(id)}` : `${money(pile)} → ${BET_LABEL(keyForArea(id))}`)) : `${money(pile)} → back to rack`;
  if (snapId !== label) { if (snapLabel) tableRoot.remove(snapLabel); snapLabel = textSprite(label, '#ffe066'); tableRoot.add(snapLabel); snapId = label; }
  snapLabel.position.set(x, L.FELT_Y + 0.12, z - 0.05);
}
// aim arc while holding the dice
const ARC_N = 40; const arcGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC_N * 3), 3));
const arc = new THREE.Line(arcGeo, new THREE.LineDashedMaterial({ color: 0xffe066, dashSize: 0.03, gapSize: 0.02, transparent: true, opacity: 0.9, depthTest: false }));
arc.visible = false; arc.renderOrder = 15; arc.frustumCulled = false; tableRoot.add(arc);
const aimDot = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.045, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.8, depthTest: false })); aimDot.visible = false; tableRoot.add(aimDot);
function showArc(p0, v) {
  if (!p0) { arc.visible = aimDot.visible = false; return; }
  const pos = arcGeo.attributes.position.array; let p = p0.clone(), vel = v.clone(); const dt = 0.03; let land = null;
  for (let i = 0; i < ARC_N; i++) { pos.set([p.x, p.y, p.z], i * 3);
    if (!land) { vel.y -= 9.82 * dt; p = p.addScaledVector(vel, dt); if (p.y <= L.FELT_Y + 0.01) { p.y = L.FELT_Y + 0.01; land = p.clone(); vel.y = Math.abs(vel.y) * 0.3; vel.multiplyScalar(0.7); }
      if (p.x > L.HALF_X - 0.02) { p.x = L.HALF_X - 0.02; vel.x = -vel.x * 0.5; } } }
  arcGeo.attributes.position.needsUpdate = true; arc.computeLineDistances(); arc.visible = true;
  if (land) { aimDot.position.copy(land); aimDot.visible = true; }
}
// desktop flick -> launch velocity (shared by the aim arc and the real throw)
function flickVelocity(v) { const flat = new THREE.Vector3(v.x, 0, v.z); if (flat.length() < 0.25) return null; flat.normalize(); if (flat.x < 0.3) flat.set(0.3, 0, flat.z).normalize();
  const spd = THREE.MathUtils.clamp(v.length() * 1.1, 2.2, 5.5); return new THREE.Vector3(flat.x * spd, 0.45 + spd * 0.2, flat.z * spd); }
// pulsing "your turn" ring over the dice
const turnRing = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.004, 8, 32).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe066 })); tableRoot.add(turnRing);
const turnArrow = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.04, 12), new THREE.MeshBasicMaterial({ color: 0xffe066 })); turnArrow.rotation.x = Math.PI; tableRoot.add(turnArrow);
function stepFx(dt, t) {
  for (const g of [mouseGrab, ...xrInputs.map((x) => x.grab)]) if (g.kind === 'diceDown' && performance.now() - g.t0 > 520) { turnDie(g.dieIdx); g.kind = null; g.touched = true; }
  for (let i = floaters.length - 1; i >= 0; i--) { const f = floaters[i]; f.t += dt; f.sp.position.y += dt * 0.09; f.sp.material.opacity = Math.max(0, 1 - f.t / 1.8); if (f.t > 1.8) { tableRoot.remove(f.sp); floaters.splice(i, 1); } }
  const myTurn = canSet() && !pile && !confirmResolver;
  turnRing.visible = turnArrow.visible = myTurn; $('#turn').classList.toggle('show', myTurn && mode === 'desktop' && !guideOpen && $('#betpanel').hidden);
  if (myTurn) { const k = 1 + Math.sin(t / 220) * 0.15; turnRing.scale.set(k, 1, k); turnRing.position.set(L.DICE_SPOT.x, L.FELT_Y + 0.004, L.DICE_SPOT.z); turnArrow.position.set(L.DICE_SPOT.x, L.FELT_Y + 0.09 + Math.sin(t / 200) * 0.015, L.DICE_SPOT.z); }
  // aim arc preview while dice are held
  const g = activeDiceGrab(); if (g) { const v = g.velocity(); const lv = g === mouseGrab ? flickVelocity(v) : (v.length() > 0.5 ? v.clone().multiplyScalar(1.15) : null); const p0 = dice[0].mesh.position.clone(); showArc(lv ? p0 : null, lv || new THREE.Vector3()); } else showArc(null);
}
function activeDiceGrab() { if (mouseGrab.kind === 'dice') return mouseGrab; for (const st of xrInputs) if (st.grab.kind === 'dice') return st.grab; return null; }
// first-time 3-step guide
let guideOpen = false;
const GUIDE = [
  ['1 · Grab chips', 'Click a chip stack in the wooden rack in front of you (or pinch it in Vision Pro). Each tap adds a chip to your hand.'],
  ['2 · Slide them to a bet', 'Drag the chips across the felt — spots light up and snap. Drop them in COME and the dealer asks “six and eight?”. Or just say “twenty-five on the pass line”.'],
  ['3 · Set and throw the dice', 'Tap a die to change its top number (hold or right-click to turn it), or pick a set like Hardway. Then drag the dice and flick them at the far wall — the arc shows where they’ll land. The stickman brings them back.'],
];
function openGuide(i = 0) {
  guideOpen = true; const el = $('#guide'); el.hidden = false; el.querySelector('h3').textContent = GUIDE[i][0]; el.querySelector('p').textContent = GUIDE[i][1];
  el.querySelector('.dots').textContent = GUIDE.map((_, k) => (k === i ? '●' : '○')).join(' ');
  const next = el.querySelector('#guideNext'); next.textContent = i < GUIDE.length - 1 ? 'Next' : 'Let’s play';
  next.onclick = () => (i < GUIDE.length - 1 ? openGuide(i + 1) : closeGuide());
  el.querySelector('#guideSkip').onclick = closeGuide;
}
function closeGuide() { guideOpen = false; $('#guide').hidden = true; updateSetUI(); try { localStorage.setItem('visionCraps.guide', '1'); } catch {} }
$('#btnHelp').onclick = () => openGuide(0);
if (!localStorage.getItem('visionCraps.guide')) openGuide(0);

// ---------------- main loop ----------------
let lastT = performance.now();
renderer.setAnimationLoop((t, frame) => {
  const nowT = performance.now(); const dt = Math.min(0.05, (nowT - lastT) / 1000); lastT = nowT;
  if (renderer.xr.isPresenting) stepXRInput(frame);
  stepDice(dt * speed); stepTweens(dt);
  // idle breathing for the crew
  idlePerson(dealer, t); idlePerson(dealer2, t); idlePerson(stickman, t);
  stepFx(dt, t);
  if (!renderer.xr.isPresenting) { // subtle parallax tilt that follows the mouse / device
    par.x += (par.tx - par.x) * 0.06; par.y += (par.ty - par.y) * 0.06;
    const base = camera.position.clone(); const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    camera.position.addScaledVector(right, par.x * 0.06).addScaledVector(up, par.y * 0.035); camera.lookAt(orbit.target);
    renderer.render(scene, camera); camera.position.copy(base); camera.lookAt(orbit.target); return;
  }
  renderer.render(scene, camera);
});
function clearBets() { for (const k of Object.keys(game.bets)) { game.bank = Math.round((game.bank + game.bets[k]) * 100) / 100; delete game.bets[k]; } returnPile(); syncBets(); }
mp = initMP({ THREE, tableRoot, $, textSprite, money: (v) => money(v), BET_LABEL, toast: (m) => toast(m), railY: L.RAIL_Y, hooks: {
  joined() { clearBets(); lastSig = ''; phase = 'betting'; setDiceAtSpot(); updateHud(); },
  welcome(m) { try { sessionStorage.setItem('vc.table', JSON.stringify({ code: m.code, name: mp.name || $('#mpName').value || 'Player', host: mp.isHost })); } catch {} game.point = m.point || null; lastSig = ''; syncBets(); updateHud(); toast(`Joined table ${m.code}. Pick a seat in 👥 Table.`); },
  seats() { updateSetUI(); updateHud(); },
  throwStart() { if (isShooter()) return; phase = 'watching'; watchTarget = null; diceAtSpot = false; dice.forEach(({ body }) => { body.type = CANNON.Body.KINEMATIC; body.velocity.setZero(); body.angularVelocity.setZero(); }); updateSetUI(); updateHud(); },
  dice(p) { watchTarget = p; },
  async noroll() { if (phase !== 'watching') return; say('No roll.', 'stick'); await stickReturnDice(); phase = 'betting'; updateHud(); updateSetUI(); },
  async roll(m) {
    if (m.seq <= lastSeq) return; lastSeq = m.seq;
    if (m.p) dice.forEach(({ body, mesh }, i) => { const t = m.p[i]; body.type = CANNON.Body.KINEMATIC; body.position.set(t[0], t[1], t[2]); body.quaternion.set(t[3], t[4], t[5], t[6]); mesh.position.copy(body.position); mesh.quaternion.copy(body.quaternion); });
    watchTarget = null; await resolveRoll(m.d1, m.d2); const who = mp.seats.find((x) => x.pid === m.shooter); if (m.pointEvent === 'sevenOut' && who) toast(`${m.shooter === mp.pid ? 'You have' : who.name + ' has'} the dice`);
  },
  left() { try { sessionStorage.removeItem('vc.table'); } catch {} clearBets(); game.point = null; phase = 'betting'; watchTarget = null; setDiceAtSpot(); updateHud(); },
} });
setDiceAtSpot(); syncBets(); rebuildPile(); updateHud();
// ---- multiplayer dialog
{ const nm = $('#mpName'); try { nm.value = localStorage.getItem('visionCraps.name') || ''; } catch {}
  const name = () => { const v = nm.value.trim() || 'Player'; try { localStorage.setItem('visionCraps.name', v); } catch {} return v; };
  const err = (e) => { $('#mpStatus').textContent = e.message || String(e); toast(e.message || String(e)); };
  $('#btnTable').onclick = () => { $('#mp').hidden = !$('#mp').hidden; mp.show(); };
  $('#mpClose').onclick = () => { $('#mp').hidden = true; };
  $('#mpCreate').onclick = () => { $('#mpStatus').textContent = 'Creating table…'; mp.create(name()).catch(err); };
  $('#mpJoin').onclick = () => { $('#mpStatus').textContent = 'Joining…'; mp.join($('#mpCodeIn').value, name()).catch(err); };
  $('#mpLeave').onclick = () => mp.leave();
  $('#mpCopy').onclick = () => { $('#mpLink').select(); try { navigator.clipboard.writeText($('#mpLink').value); } catch {} toast('Invite link copied'); };
  mp.hooks = null; const saved = (() => { try { return JSON.parse(sessionStorage.getItem('vc.table')); } catch { return null; } })();
  const q0 = new URLSearchParams(location.search).get('table');
  if (saved && !q0 && saved.code && !saved.host) setTimeout(() => mp.join(saved.code, saved.name).catch(() => { try { sessionStorage.removeItem('vc.table'); } catch {} }), 500); // reload = reconnect, seat held 60 s
  const q = new URLSearchParams(location.search).get('table'); if (q) { $('#mp').hidden = false; $('#mpCodeIn').value = q.toUpperCase(); $('#mpStatus').textContent = 'Enter your name and tap Join.'; }
}
say('', 'stick');

// test hooks (used by the headless test; harmless otherwise)
window.__craps = {
  get mp() { return mp; }, forceMP: (d1, d2) => { if (!isShooter() || phase !== 'betting') return false; phase = 'rolling'; diceAtSpot = false; mp.sendThrow(); mp.sendResult(d1, d2, diceFrame()); phase = 'resolving'; return true; }, get lastSeq() { return lastSeq; },
  game, get phase() { return phase; }, get pile() { return pile; }, get mode() { return mode; }, set speed(v) { speed = v; }, get history() { return history; }, get lastRoll() { return lastRoll; },
  addToPile, handleVoice, autoRoll, toggleMic,
  rollWith: async (d1, d2) => { if (phase !== 'betting') return false; phase = 'forced'; dice.forEach(({ body }, i) => { body.type = CANNON.Body.KINEMATIC; body.position.set(1.15 + i * 0.05, L.FELT_Y + DIE / 2, 0.05 * i); const q = quatForTop(i ? d2 : d1, i); body.quaternion.set(q.x, q.y, q.z, q.w); });
    await wait(0.1); if (readDie(dice[0].body) !== d1 || readDie(dice[1].body) !== d2) throw new Error('face mapping bad'); await resolveRoll(d1, d2); return true; },
  // Throw like a hand would (world-space position + velocity through the same Grab code), simulate synchronously, classify.
  stressThrows: (cases) => {
    const out = [];
    for (const cs of cases) {
      phase = 'betting'; setDiceAtSpot();
      const g = new Grab('stress');
      const p0 = tableRoot.localToWorld(new THREE.Vector3(L.DICE_SPOT.x, L.FELT_Y + 0.12, L.DICE_SPOT.z));
      const vw = new THREE.Vector3(...cs.localVel).applyQuaternion(tableRoot.getWorldQuaternion(new THREE.Quaternion())); // what a hand would do in the room
      const p1 = p0.clone().addScaledVector(vw, 0.08);
      g.start('dice', toLocal(p0)); g.move(toLocal(p1)); g.hist = [{ t: 0, p: toLocal(p0) }, { t: 80, p: toLocal(p1) }];
      g.end(1.0);
      if (phase !== 'rolling') { out.push({ ...cs, thrown: false }); continue; }
      let st = 0, t = 0;
      while (t < 10) { physStep(); trackDice(); t += 1 / 120;
        const still = dice.every(({ body }) => body.velocity.length() < 0.03 && body.angularVelocity.length() < 0.3); st = still ? st + 1 / 120 : 0; if (st > 0.4 && t > 0.5) break; }
      const c = classifyRoll();
      out.push({ ...cs, thrown: true, short: c.short, wall: c.wall, back: c.back, onTable: c.onTable, maxX: +c.maxX.toFixed(2), travel: +c.maxTravel.toFixed(2), faces: [readDie(dice[0].body), readDie(dice[1].body)], t: +t.toFixed(2) });
    }
    phase = 'betting'; setDiceAtSpot(); return out;
  },
  get diceAtSpot() { return diceAtSpot; }, get curSet() { return curSet.map((d) => d.slice()); }, get stickTip() { return stickTip.clone(); },
  handThrow: (lv) => { if (!canSet()) return false; const g = new Grab('test'); const p0 = new THREE.Vector3(L.DICE_SPOT.x, L.FELT_Y + 0.12, L.DICE_SPOT.z); const p1 = p0.clone().addScaledVector(new THREE.Vector3(...lv), 0.08);
    g.start('dice', p0); g.move(p1); g.hist = [{ t: 0, p: p0 }, { t: 80, p: p1 }]; g.end(1.0); return phase; },
  newGrab: (src) => new Grab(src), toWorld: (x, y, z) => tableRoot.localToWorld(new THREE.Vector3(x, y, z)), toLocal: (v) => toLocal(v),
  dieWorld: (i) => dice[i].mesh.getWorldPosition(new THREE.Vector3()),
  setCur: (arr) => arr.forEach((d, i) => (curSet[i] = d.slice())),
  readSets: () => dice.map(({ body }) => readSet(body)), cycleTop, turnDie, applyPreset, stickReturnDice: async () => { await stickReturnDice(); phase = 'betting'; updateHud(); updateSetUI(); }, crowd: Crowd,
  screenOfDie: (i) => { const v = dice[i].mesh.getWorldPosition(new THREE.Vector3()).project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; },
  scatterDice: (pts) => { dice.forEach(({ body }, i) => { body.type = CANNON.Body.KINEMATIC; body.position.set(pts[i][0], L.FELT_Y + DIE / 2, pts[i][1]); }); diceAtSpot = false; phase = 'resolving'; updateSetUI(); },
  placeTable: (x, z, yawDeg) => { tableRoot.position.set(x, 0, z); tableRoot.rotation.set(0, 0, 0); tableRoot.updateMatrixWorld(); if (yawDeg) rotateTable(THREE.MathUtils.degToRad(yawDeg)); tableRoot.updateMatrixWorld(); return { x: tableRoot.position.x, z: tableRoot.position.z, yaw: tableRoot.rotation.y }; },
  slidePileTo: async (x, z) => { if (!pileMesh) return false; pilePos.set(x, L.FELT_Y, z); pileMesh.position.copy(pilePos); await onPileReleased(x, z); return true; },
  answer: (id) => { const b = document.querySelector(`#prompt .opts button[data-id="${id}"]`); if (b) b.click(); return !!b; },
  dragScreen: (sx, sy) => ({ sx, sy }),
  worldToScreen: (x, y, z) => { const v = tableRoot.localToWorld(new THREE.Vector3(x, y, z)).project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; },
  dicePos: () => dice.map(({ body }) => ({ x: body.position.x, y: body.position.y, z: body.position.z })),
  setCamera: (x, y, z, tx, ty, tz) => { camera.position.set(x, y, z); orbit.target.set(tx, ty, tz); orbit.update(); },
  START_BANK,
};
