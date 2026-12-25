# Plate Scan

GitHub Pages serves main /docs over HTTPS at https://pavolcapek.github.io/plate-scan/. No build. Keep personal records and credentials out of this public repository. Ink follows system appearance unless overridden. Photo notes render above the JPEG scan ID. See README for the separate plate-scan-results Worker, DB and keys. Only tools/shortcut.py --automatic signs the private ~/.plate-scan/Scan food.shortcut. Never publish it. Public download stays clipboard-only.

Free sugar is optional in old nutrient records. Derive limits from kcal, never store sugar targets.

## Architecture and constraints

- docs/app.mjs captures the rear camera frame and encodes JPEG synchronously inside the shutter tap to preserve Safari user activation for Web Share. Gallery and system camera attempt Share after decoding and retain a manual button if blocked. iPhone can return AbortError after a working Shortcut. Offer Import result and retry. WebKit can require a second Paste confirmation. Validate the scan ID on manual paste too.
- Plate controls use consumed grams. Apply eaten(food, weights, share) to legacy plates exactly once. New saves use share 1. Never silently halve AI estimates. Numeric fields share numberRow selection and per-field undo.
- docs/diary.mjs stores local calendar snapshots in IndexedDB plate-scan-diary v5. Only explicit saves populate the library. Upgrading v2/v3 deletes only foods marked auto === true. Store latest profile and dated numeric targets. Keep the first baseline for earlier meals even after a second edit on setup day. docs/targets.mjs and progress.mjs sum unrounded daily values Monday through Sunday. Preserve unknown, partial and true zero values.
- v5 adds a revision updated inside every diary write. Backup reads all stores consistently and restore compares the preview revision before clearing and adding in one transaction. Update the strict docs/backup.mjs schema and round-trip tests whenever persisted shapes change. Retain the v1 decoder for earlier files. Web Crypto PBKDF2/SHA-256 and AES-GCM run locally.
- docs/cloud.mjs targets Worker plate-scan-backup (worker/backup.mjs, separate deployment from Pages) with DB binding to D1 plate-scan-backups, worker/schema.sql. Free plan, 500 MB per DB. CODE_HASH secret is the lowercase SHA-256 hex of the owner’s random 43-character connection code without newline. Original in ~/.plate-scan/connection.txt on setup Mac. Never print or commit it. The Worker accepts only Pages origin and authenticated requests. 512 KiB chunks, verified readback before transactional promotion and retention per series. Run python3 tests/cloud-retention.py.
- docs/backup-ui.mjs stores the connection code and automatic non-extractable key in IndexedDB meta outside snapshots and revision changes. Compare revisions on launch. Never upload on connect or restore. Reset creates a fresh series only after verification. Drive integration removed, old copies left in the original Google project. No migration.
- Bump docs/updates.mjs and docs/sw.js together. Cache all local modules. Only the matching app consumes the .updated receipt for one-time confirmation. Keep guarded reload idempotent across activation and controllerchange. docs/prompt.txt is embedded by tools/shortcut.py into docs/Scan food.shortcut. Regenerate on macOS only when changing the Shortcut, then reimport on iPhone.

## Verification

Run node --test tests/*.test.mjs and serve docs via python3 -m http.server 8735 --bind 127.0.0.1 --directory docs. From repo root run playwright-cli run-code --filename=tests/backup.js and repeat for each tests/*.js in fresh isolated Chrome and WebKit sessions at that origin. Tests use synthetic diaries, mock APIs and manipulate local caches. Never run in a real user session.

Live Worker recovered single and multi-part synthetic diaries. Chrome and WebKit reload tests use simulated storage. Physical iPhone Files, camera, Share, update and automatic backup still need device verification.
