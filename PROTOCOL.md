# Vision Craps multiplayer protocol (v1)

Transport: WebRTC data channels via PeerJS (free public signaling at `0.peerjs.com`), JSON messages.
The **host's browser is the authority**. Peer id of a table = `vcraps-<CODE>` (CODE = 4 letters from `ABCDEFGHJKMNPQRSTUVWXYZ`).
A client connects with `new Peer().connect('vcraps-CODE', {serialization:'json'})`; a native visionOS app can use any
PeerJS-compatible WebRTC client (or the PeerJS wire format) and send the same JSON. Play money only.
Invite link: `https://dhpa69.github.io/vision-craps-play/?table=CODE`.

## Client → host
| `t` | fields | meaning |
|---|---|---|
| `hello` | `pid`, `name`, `v:1` | join (or rejoin with the same `pid`; seat is held 60 s). `pid` = any stable random string |
| `sit` | `seat` 0-5 | take a seat. Seats are numbered clockwise: 0-2 near long side right→left, 3-5 far long side left→right |
| `stand` | | leave seat (stay as spectator) |
| `st` | `bank`, `onTable`, `bets{key:amount}` | your own chips and bets (each player is the authority for their own play-money bets) |
| `throw` | | shooter only: dice left the hand |
| `dice` | `p:[[x,y,z,qx,qy,qz,qw]×2]` | shooter only: ~20 Hz table-local transforms while rolling |
| `result` | `d1`,`d2`,`p` | shooter only: settled faces + final transforms |
| `noroll` | | shooter only: short throw / off table; nobody is paid |

## Host → clients
| `t` | fields | meaning |
|---|---|---|
| `welcome` | `you`, `code`, `seats[]`, `shooter`, `point`, `phase`, `v` | sent after `hello` |
| `seats` | same view | seat list changed; each seat `{seat,pid,name,connected,bank,onTable,bets}` or `{seat,pid:null}` |
| `throw` | `by` | shooter threw; watchers stop betting |
| `dice` | `p` | relayed transforms; replay them |
| `roll` | `d1,d2,total,by,seq,pointEvent,shooter,p` | **the** result; every client applies it to its own bets. `shooter` = next shooter (rotates clockwise after `sevenOut`) |
| `noroll` | | aborted roll |
| `end` | `reason` | host closed the table |
| `err` | `msg` | e.g. seat taken |

Rules: only the shooter's `throw/dice/result/noroll` are accepted; `result` faces must be 1-6. Host left = table ends (no host migration).
