# Plate Scan

## Current scope

Version 2.1.0 is an iPhone photo scanner with local meal history. The existing Scan food Shortcut, ChatGPT Plus integration and English iPhone settings remain compatible. The PWA has no server for meals or photos. No Pi or paid API is needed. See README for the user flow.

The original prototype discarded all reviews. The user reports that half was closer on several meals. There are no historical scans to diagnose. The app preserves the AI estimate and lets users correct item weights or scale the whole meal to a known weight before separately selecting how much they ate. Never apply a blanket correction without measured evidence.

## Implementation and release

- GitHub Pages serves main /docs over HTTPS at https://pavolcapek.github.io/plate-scan/. No build. Keep all personal records out of this public repository.
- docs/app.mjs captures a rear camera frame and encodes the JPEG synchronously inside the shutter tap to preserve Safari user activation for Web Share. Gallery and system camera attempt Share after decoding and retain a manual button if blocked. iPhone can return AbortError after a working Shortcut. Treat it as ambiguous, offer Paste and retry, and only read the clipboard on request.
- docs/app.mjs manages review, logging and browsing. docs/nutrition.mjs validates the six-digit scan reference and scales original nutrient values. Unknown nutrients stay unknown. docs/diary.mjs stores meal snapshots in IndexedDB plate-scan-diary v1 using local calendar dates. Saved products come from the most recent logged label per name. There is no photo storage, sync or backup.
- docs/updates.mjs and docs/sw.js must have the same new version for every app release. The worker installs a complete new cache, offers activation in Setup or the update banner, and keeps IndexedDB separate. The original plate-scan-v2 cache gets a one-time automatic migration. Do not remove the Home Screen app to update.
- docs/prompt.txt is embedded by tools/shortcut.py into docs/Scan food.shortcut. Regenerate on macOS only when changing the Shortcut, then reimport it on iPhone. The prompt requests labels in Slovak, Czech, English and German.
- Profile-based targets remain future scope. Track kcal, protein, carbs, fat, fibre, total sugar and saturated fat. Do not equate total and free sugars.

## Verification

Run node --test tests/*.test.mjs and python3 -m http.server 8735 --bind 127.0.0.1 --directory docs. From the repository root, run playwright-cli run-code --filename=tests/browser.js as well as tests/camera.js and tests/history.js separately in fresh isolated browser sessions. These tests substitute the share and clipboard functions and use synthetic meals. Never run the history test in a real user session.

Local checks passed in Chrome and WebKit. Simulated WebKit upgrades from the prototype and between two diary releases preserved logged data and protected a pending edit. Camera tests use a canvas stream. Physical iPhone camera quality, automatic Share opening, update behaviour and food accuracy remain unverified.
