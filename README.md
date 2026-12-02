# Vision Craps (play money)

A craps table you can play in a browser or in **Apple Vision Pro** Safari (WebXR). Play money only. There's no real-money gambling.

**Play:** https://dhpa69.github.io/vision-craps-play/

- Uses real rules: come-out, point, Pass/Don't Pass, Come/Don't Come (with odds), true odds (3-4-5x) and lay odds, Field (2 pays double, 12 pays triple), Place 4/5/6/8/9/10, Hardways, Any 7, Any Craps, and Big 6/8.
- You start with $1,000 in play money, and your bankroll is saved on this device.
- Click or pinch the chip rack, then slide the chips onto the felt. The dealer counts them aloud and puts them on the right spot. If you drop chips in COME, the dealer asks where they go ("six and eight?").
- Voice betting works where Web Speech is available: say "twenty-five on the pass line", "hundred on the six", "odds fifty", or "thirty-two across".
- Throw the dice by dragging and flicking them, or pinch and throw them in XR. They're physics dice that bounce off the diamond back wall, and the result is read from the top faces.
- Vision Pro: tap **Enter Vision Pro mode**. Safari on visionOS only supports `immersive-vr`, not `immersive-ar` passthrough. Where `immersive-ar` exists (Quest, Android XR), the table is placed on your real floor with hit-test.

Everything is vendored in `vendor/` (three.js r187, cannon-es), so the game works offline.

Tests: `node --test test/rules.test.mjs`
