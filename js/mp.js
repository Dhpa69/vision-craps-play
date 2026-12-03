// Multiplayer glue: PeerJS (WebRTC, free public signaling) + seat avatars + dialog. See PROTOCOL.md.
import { HostTable, PROTOCOL, SEATS } from './table.js?v=2.1';
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const SEAT_POS = [[1.0, 1.28], [0.2, 1.28], [-0.62, 1.28], [-1.4, -1.3], [-0.43, -1.3], [0.52, -1.3]]; // table-local x,z; index = clockwise order
const COLORS = [0x2f6fb3, 0x2f9e5b, 0xb36f2f, 0x8a3fb3, 0xb33f6f, 0x3fb3b0];
// Signaling server: PeerJS public cloud by default; ?peer=host:port picks another PeerJS server (tests / self-hosting)
const pq = new URLSearchParams(location.search).get('peer'); const PEER_OPTS = pq ? { host: pq.split(':')[0], port: +pq.split(':')[1] || 9000, path: '/', secure: false, config: { iceServers: [] } } : {};
const rid = () => Math.random().toString(36).slice(2, 10);
export function initMP(api) {
  const { THREE, tableRoot, $, textSprite, money, BET_LABEL, toast, railY } = api;
  const mp = { active: false, isHost: false, pid: null, code: null, shooter: null, seats: [], point: null, status: '', hook: api.hooks || {} };
  let peer = null, hostConn = null, table = null, byPid = new Map(), left = false, tickT = 0, retryT = 0, dcSince = 0;
  const myPid = () => { try { let p = sessionStorage.getItem('vc.pid'); if (!p) sessionStorage.setItem('vc.pid', (p = rid() + rid())); return p; } catch { return mp._pid || (mp._pid = rid() + rid()); } };
  mp.mySeat = () => mp.seats.find((s) => s.pid === mp.pid)?.seat ?? null;
  mp.isShooter = () => !mp.active || (mp.shooter === mp.pid && mp.mySeat() !== null);
  const setStatus = (s) => { mp.status = s; const el = $('#mpStatus'); if (el) el.textContent = s; };
  // ---- sending
  const toHost = (msg) => { if (!mp.active) return; if (mp.isHost) onHostMsg(mp.pid, msg); else if (hostConn?.open) hostConn.send(msg); };
  const sendTo = (pid, msg) => { if (pid === mp.pid) setTimeout(() => onMsg(msg), 0); else { const c = byPid.get(pid); if (c?.open) c.send(msg); } };
  // ---- host side
  function onHostMsg(pid, m) {
    if (!table || !m) return;
    switch (m.t) {
      case 'sit': { const r = table.sit(pid, m.seat); if (!r.ok) sendTo(pid, { t: 'err', msg: r.err }); break; }
      case 'stand': table.stand(pid); break;
      case 'st': table.state(pid, m); break;
      case 'throw': table.throwStart(pid); break;
      case 'dice': table.dice(pid, m); break;
      case 'noroll': table.noroll(pid); break;
      case 'result': table.result(pid, m); break;
    }
  }
  function startTable(code, name) {
    return new Promise((resolve, reject) => {
      peer = new window.Peer('vcraps-' + code, { debug: pq ? 2 : 0, ...PEER_OPTS });
      peer.on('open', () => {
        table = new HostTable({ code, send: sendTo }); mp.active = mp.isHost = true; mp.pid = myPid(); mp.code = code; left = false;
        peer.on('connection', (conn) => {
          conn.on('data', (m) => { if (m?.t === 'hello' && m.pid) { conn.pid = m.pid; const old = byPid.get(m.pid); byPid.set(m.pid, conn); if (old && old !== conn) try { old.close(); } catch {} table.hello(m.pid, m.name); } else if (conn.pid) onHostMsg(conn.pid, m); });
          conn.on('close', () => { if (conn.pid && byPid.get(conn.pid) === conn) { byPid.delete(conn.pid); table.disconnect(conn.pid); } });
        });
        peer.on('disconnected', () => { try { peer.reconnect(); } catch {} });
        tickT = setInterval(() => table.tick(), 2000);
        table.hello(mp.pid, name); setStatus('Hosting table ' + code); resolve(code);
      });
      peer.on('error', (e) => { if (e.type === 'unavailable-id') { try { peer.destroy(); } catch {} reject(Object.assign(new Error('taken'), { retry: true })); } else if (!mp.active) reject(e); });
    });
  }
  mp.create = async (name) => {
    mp.leave(true);
    for (let i = 0; i < 6; i++) { const code = Array.from({ length: 4 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join(''); try { await startTable(code, name); api.hooks.joined(); show(); return code; } catch (e) { if (!e.retry) throw e; } }
    throw new Error('could not reserve a table code');
  };
  // ---- client side
  function connect(code, name, resolve, reject) {
    hostConn = peer.connect('vcraps-' + code, { reliable: true, serialization: 'json' });
    let opened = false;
    hostConn.on('open', () => { opened = true; dcSince = 0; hostConn.send({ t: 'hello', pid: mp.pid, name, v: PROTOCOL }); resolve && resolve(); });
    hostConn.on('data', (m) => onMsg(m));
    hostConn.on('close', () => { if (left) return; setStatus('Connection lost, reconnecting…'); scheduleRetry(code, name); });
    hostConn.on('error', () => {});
    setTimeout(() => { if (!opened && reject) reject(new Error('Could not reach table ' + code + ' (is the host still open?)')); }, 12000);
  }
  function scheduleRetry(code, name) {
    if (!dcSince) dcSince = Date.now();
    clearTimeout(retryT);
    retryT = setTimeout(() => {
      if (left) return;
      if (Date.now() - dcSince > 60000) return endTable('Host not reachable. Table ended.');
      try { if (peer.disconnected) peer.reconnect(); } catch {}
      connect(code, name, () => setStatus('Reconnected'), null); scheduleRetry(code, name);
    }, 3000);
  }
  mp.join = (code, name) => new Promise((resolve, reject) => {
    mp.leave(true); code = String(code || '').trim().toUpperCase(); mp.pid = myPid(); mp.code = code; left = false; mp.name = name;
    peer = new window.Peer({ debug: pq ? 2 : 0, ...PEER_OPTS });
    peer.on('open', () => { mp.active = true; mp.isHost = false; connect(code, name, () => { api.hooks.joined(); show(); resolve(); }, (e) => { mp.leave(true); reject(e); }); });
    peer.on('error', (e) => { if (e.type === 'peer-unavailable') { if (!mp.active || !hostConn?.open) { mp.leave(true); reject(new Error('No table with code ' + code)); } } else if (!mp.active) reject(e); });
    peer.on('disconnected', () => { try { peer.reconnect(); } catch {} });
  });
  function endTable(reason) { const wasActive = mp.active; mp.leave(true); if (wasActive) { toast(reason); setStatus(reason); api.hooks.left(); show(); } }
  // ---- messages every client handles (including the host's own, looped back)
  function onMsg(m) {
    if (!m || !mp.active) return;
    if (m.t === 'welcome' || m.t === 'seats') { mp.seats = m.seats; mp.shooter = m.shooter; mp.point = m.point; if (m.t === 'welcome') { mp.code = m.code; clearTimeout(retryT); dcSince = 0; api.hooks.welcome(m); } updateAvatars(); show(); api.hooks.seats(); }
    else if (m.t === 'throw') api.hooks.throwStart(m);
    else if (m.t === 'dice') api.hooks.dice(m.p);
    else if (m.t === 'noroll') api.hooks.noroll();
    else if (m.t === 'roll') { mp.shooter = m.shooter; api.hooks.roll(m); }
    else if (m.t === 'end') endTable(m.reason || 'Host closed the table.');
    else if (m.t === 'err') toast(m.msg === 'seat taken' ? 'That seat is taken' : m.msg);
  }
  mp.sit = (seat) => toHost({ t: 'sit', seat }); mp.stand = () => toHost({ t: 'stand' });
  mp.sendState = (s) => toHost({ t: 'st', ...s }); mp.sendThrow = () => toHost({ t: 'throw' });
  mp.sendDice = (p) => toHost({ t: 'dice', p }); mp.sendResult = (d1, d2, p) => toHost({ t: 'result', d1, d2, p }); mp.sendNoroll = () => toHost({ t: 'noroll' });
  mp.leave = (quiet) => {
    const was = mp.active; left = true; clearInterval(tickT); clearTimeout(retryT);
    if (was && mp.isHost) for (const c of byPid.values()) try { c.send({ t: 'end', reason: 'Host closed the table.' }); } catch {}
    const old = peer; peer = null; setTimeout(() => { try { old?.destroy(); } catch {} }, was && mp.isHost ? 300 : 0); // let the "end" message flush
    mp.active = mp.isHost = false; mp.seats = []; mp.shooter = null; table = null; byPid = new Map(); hostConn = null;
    clearAvatars(); if (was && !quiet) { api.hooks.left(); show(); }
  };
  // ---- avatars + name tags
  const group = new THREE.Group(); tableRoot.add(group); let tags = [];
  function clearAvatars() { for (const o of [...group.children]) group.remove(o); tags = []; }
  const betLine = (b) => Object.entries(b || {}).slice(0, 4).map(([k, v]) => `${BET_LABEL(k).replace(/^Place /, '')} ${v}`).join(' · ');
  function updateAvatars() {
    clearAvatars(); const me = mp.mySeat();
    for (const s of mp.seats) {
      if (!s.pid) continue; const [x, z] = SEAT_POS[s.seat]; const mine = s.pid === mp.pid; const away = !s.connected;
      if (!mine) { // simple avatar: body + head, standing behind the rail
        const col = new THREE.Color(COLORS[s.seat]); if (away) col.multiplyScalar(0.35);
        const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.5, 4, 12), new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 })); body.position.set(x, 0.95, z * 1.12); body.scale.z = 0.7; body.castShadow = true;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), new THREE.MeshStandardMaterial({ color: away ? 0x6a5a50 : 0xd9a77c, roughness: 0.6 })); head.position.set(x, 1.5, z * 1.12);
        group.add(body, head);
      }
      const t1 = textSprite(`${s.pid === mp.shooter ? '🎲 ' : ''}${mine ? 'You' : s.name}${away ? ' (away)' : ''} · ${money(s.bank)}`, s.pid === mp.shooter ? '#ffe066' : '#fff', 'rgba(0,0,0,0.7)', 0.05);
      t1.position.set(x, 1.72, z * (mine ? 0.95 : 1.12)); group.add(t1);
      if (s.onTable > 0) { const t2 = textSprite(`on table ${money(s.onTable)}: ${betLine(s.bets)}`, '#9fe8b8', 'rgba(0,0,0,0.6)', 0.035); t2.position.set(x, 1.65, z * (mine ? 0.95 : 1.12)); group.add(t2); }
    }
    for (let i = 0; i < SEATS; i++) if (!mp.seats[i]?.pid && mp.active) { const [x, z] = SEAT_POS[i]; const t = textSprite(`Seat ${i + 1}`, '#ccc', 'rgba(0,0,0,0.35)', 0.035); t.position.set(x, railY + 0.12, z * 0.95); group.add(t); }
  }
  // ---- dialog
  function show() {
    const box = $('#mpSeats'); if (!box) return;
    $('#mpLobby').hidden = mp.active; $('#mpTable').hidden = !mp.active;
    $('#btnTable').textContent = mp.active ? `👥 ${mp.code}` : '👥 Table';
    if (!mp.active) return;
    $('#mpCode').textContent = mp.code; const link = `${location.origin}${location.pathname}?table=${mp.code}${pq ? "&peer=" + pq : ""}`; $('#mpLink').value = link;
    box.innerHTML = '';
    for (let i = 0; i < SEATS; i++) { const s = mp.seats[i]; const b = document.createElement('button'); const mine = s?.pid === mp.pid;
      b.textContent = s?.pid ? `${i + 1}: ${mine ? 'You' : s.name}${s.connected ? '' : ' (away)'}${s.pid === mp.shooter ? ' 🎲' : ''}` : `${i + 1}: open`; b.disabled = !!s?.pid && !mine; b.className = mine ? 'me' : ''; b.dataset.seat = i;
      b.onclick = () => (mine ? mp.stand() : mp.sit(i)); box.appendChild(b); }
  }
  mp.show = show;
  return mp;
}
