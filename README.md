# Vision Craps (play money)

A craps table you can play in a browser or in **Apple Vision Pro** Safari (WebXR). Play money only. There's no real-money gambling.

**Play:** https://dhpa69.github.io/vision-craps-play/

- Uses real rules: come-out, point, Pass/Don't Pass, Come/Don't Come (with odds), true odds (3-4-5x) and lay odds, Field (2 pays double, 12 pays triple), Place 4/5/6/8/9/10, Hardways, Any 7, Any Craps, and Big 6/8.
- You start with $1,000 in play money, and your bankroll is saved on this device.
- Click or pinch the chip rack, then slide the chips onto the felt. The dealer counts them aloud and puts them on the right spot. If you drop chips in COME, the dealer asks where they go ("six and eight?").
- **Voice first:** tap 🎤 (or pinch / click the dealer: hold = push-to-talk) and say things like "pass line $10", "odds $20", "place the 6 and 8 for $12 each", "across for $44", "hard 8 for $5", "come bet", "press the 9", "take down my 4", "same bet". The dealer repeats it out loud and on screen, then moves the chips. The bet panel and typing still work.
- **Set the dice:** when the stickman delivers them, tap a die to change its top number, hold it (or right-click) to turn it, or pick a set: Hardway (3-3 on top, 2-2 facing you), 3-V (3-3 on top, 5-1 facing you), 2-V (2-2 on top, 3-1 facing you). Your last set is remembered ("My set") and re-applied each time the dice come back.
- **Throw:** drag both dice and flick them at the far wall (mouse/touch), or pinch them and swing-release (Vision Pro). Release speed and spin come from your hand's last ~0.1 s; the dice keep your set when they leave your hand, and get backspin. The rubber pyramids on the back wall deflect them like a real table. A toss that doesn't get near the back wall is a gentle "No roll" and the dice come back.
- **Stickman:** reaches the dice wherever they stop (even against the back wall), drags them to the middle, then pushes them over to you.
- Crowd sound (synthesized, no downloaded files): cheer on a point made, smaller cheer on a come-out 7/11, groan on seven-out, low casino murmur underneath. Starts after your first tap; 🔊 mutes it.
- Vision Pro: tap **Enter Vision Pro mode**. Safari on visionOS only supports `immersive-vr`, not `immersive-ar` passthrough. Where `immersive-ar` exists (Quest, Android XR), the table is placed on your real floor with hit-test.

Everything is vendored in `vendor/` (three.js r187, cannon-es), so the game works offline.

Tests: `node --test test/rules.test.mjs` (rules + voice parser). Browser loop/stress tests: `test/stress.mjs` and the playwright scripts in the tools folder.
