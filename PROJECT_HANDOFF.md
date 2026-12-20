# Plate Scan

## Current scope

Version 2.3.1 is an offline iPhone scanner with Day / Week history and an explicit food library. Existing Scan food Shortcut and English iPhone settings remain compatible. Personal data stays local except for photos explicitly shared via Shortcuts. No sync or backup.

Plate controls use consumed grams. Adjust total scales ingredients proportionally and Revert total restores the previous weights. Open legacy plates with eaten(food, weights, share) to fold the stored fraction into the editor exactly once. New saves use share 1. Never silently halve AI estimates. Numeric fields share numberRow selection and per-field undo.

## Implementation and release

- GitHub Pages serves main /docs over HTTPS at https://pavolcapek.github.io/plate-scan/. No build. Keep all personal records out of this public repository.
- docs/app.mjs captures a rear camera frame and encodes the JPEG synchronously inside the shutter tap to preserve Safari user activation for Web Share. Gallery and system camera attempt Share after decoding and retain a manual button if blocked. iPhone can return AbortError after a working Shortcut. Offer Import result and retry. WebKit can require a separate Paste confirmation for Shortcut content. Validate the scan ID on manual paste too.
- docs/diary.mjs stores local calendar meal snapshots in IndexedDB plate-scan-diary v4. Only explicit saves populate the food library. Never seed it from labels or meal history. Upgrading v2/v3 deletes only foods marked auto === true. Explicit edits already removed that flag. Corrected plates become a mix per consumed grams with the eaten fraction already applied.
- docs/targets.mjs calculates maintenance with activity already included. Training adjusts the split only. See README for formula sources and limits. docs/progress.mjs renders profile, bars and chart. Store only the latest profile and dated numeric targets. Keep the first baseline for earlier meals even after a second edit on setup day. Changes always start today. Sum unrounded daily targets Monday through Sunday. Preserve unknown, partial and true zero values. Total sugar has no target.
- docs/updates.mjs and docs/sw.js must have the same new version for every app release. The worker caches the full shell. Activation replacing an old cache writes .updated in the release cache. Only the matching running app consumes it to show success once. Both worker activation and controllerchange can trigger a guarded reload after Update now. Keep these paths idempotent and protect pending scans and edits. Do not remove the Home Screen app to update.
- docs/prompt.txt is embedded by tools/shortcut.py into docs/Scan food.shortcut. Regenerate on macOS only when changing the Shortcut, then reimport it on iPhone. The prompt requests labels in Slovak, Czech, English and German.

## Verification

Run node --test tests/*.test.mjs and python3 -m http.server 8735 --bind 127.0.0.1 --directory docs. From the repository root, run playwright-cli run-code --filename=tests/browser.js and repeat for tests/camera.js, tests/history.js, tests/library.js, tests/editing.js, tests/targets.js, tests/target-upgrade.js and tests/updates.js in fresh isolated browser sessions. Tests use synthetic meals, mock APIs and manipulate local caches. Never run them in a real user session.

Local checks passed in Chrome and WebKit. WebKit upgrade from 2.3.0 removed the automatic copy and preserved the meal, saved food and profile. Offline reopening and v1–v3 migrations used synthetic diaries. Touch tests use emulation. Camera tests use a canvas stream. Physical iPhone camera quality, automatic Share opening, update behaviour and food accuracy remain unverified.
