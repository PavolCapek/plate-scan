# Plate Scan

## Current scope

Version 2.2.2 is an iPhone photo scanner with local meal history and a reusable food library. The existing Scan food Shortcut, ChatGPT Plus integration and English iPhone settings remain compatible. The PWA has no server for meals or photos. No Pi or paid API is needed. See README for the user flow.

Plate controls use consumed grams. Adjust total scales ingredients proportionally and Revert total restores the previous weights. Open legacy plates with eaten(food, weights, share) to fold the stored fraction into the editor exactly once. New saves use share 1. Never silently halve AI estimates. Numeric fields share numberRow selection and per-field undo.

## Implementation and release

- GitHub Pages serves main /docs over HTTPS at https://pavolcapek.github.io/plate-scan/. No build. Keep all personal records out of this public repository.
- docs/app.mjs captures a rear camera frame and encodes the JPEG synchronously inside the shutter tap to preserve Safari user activation for Web Share. Gallery and system camera attempt Share after decoding and retain a manual button if blocked. iPhone can return AbortError after a working Shortcut. Offer Import result and retry. WebKit can require a separate Paste confirmation for Shortcut content. Validate the scan ID on manual paste too.
- docs/app.mjs manages review, logging and browsing. docs/nutrition.mjs validates the six-digit scan reference and scales original nutrient values. Unknown nutrients stay unknown. docs/diary.mjs stores meal snapshots in IndexedDB plate-scan-diary v2 using local calendar dates. The v1 upgrade preserves meals and seeds foods from the latest label per normalized name. Label logging updates automatic foods only. Explicit saves, edits and removals are separate from log entries. Library records use a single nutrient basis and optional usual amount. Corrected plates become a mix per consumed grams with the eaten fraction already applied. Manual reference units include g, ml, bar, scoop and serving. There is no photo storage, sync or backup.
- docs/updates.mjs and docs/sw.js must have the same new version for every app release. The worker caches the full shell. Activation replacing an old cache writes .updated in the release cache. Only the matching running app consumes it to show success once. Both worker activation and controllerchange can trigger a guarded reload after Update now. Keep these paths idempotent and protect pending scans and edits. Do not remove the Home Screen app to update.
- docs/prompt.txt is embedded by tools/shortcut.py into docs/Scan food.shortcut. Regenerate on macOS only when changing the Shortcut, then reimport it on iPhone. The prompt requests labels in Slovak, Czech, English and German.
- Profile-based targets remain future scope. Track kcal, protein, carbs, fat, fibre, total sugar and saturated fat. Do not equate total and free sugars.

## Verification

Run node --test tests/*.test.mjs and python3 -m http.server 8735 --bind 127.0.0.1 --directory docs. From the repository root, run playwright-cli run-code --filename=tests/browser.js and repeat for tests/camera.js, tests/history.js, tests/library.js, tests/editing.js and tests/updates.js in fresh isolated browser sessions. Tests use synthetic meals, mock APIs and manipulate local caches. Never run them in a real user session.

Local checks passed in Chrome and WebKit. WebKit upgrade from 2.2.1 preserved a legacy half plate after editing and saving. Touch tests use emulation. Camera tests use a canvas stream. Physical iPhone camera quality, automatic Share opening, update behaviour and food accuracy remain unverified.
