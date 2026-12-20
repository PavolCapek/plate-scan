# Plate Scan

GitHub Pages serves main /docs over HTTPS at https://pavolcapek.github.io/plate-scan/. No build. Keep personal records and credentials out of this public repository. Version 2.4.1 includes optional encrypted backup to the offline iPhone scanner. Existing Scan food Shortcut remains compatible.

## Architecture and constraints

- docs/app.mjs captures the rear camera frame and encodes JPEG synchronously inside the shutter tap to preserve Safari user activation for Web Share. Gallery and system camera attempt Share after decoding and retain a manual button if blocked. iPhone can return AbortError after a working Shortcut. Offer Import result and retry. WebKit can require a second Paste confirmation. Validate the scan ID on manual paste too.
- Plate controls use consumed grams. Apply eaten(food, weights, share) to legacy plates exactly once. New saves use share 1. Never silently halve AI estimates. Numeric fields share numberRow selection and per-field undo.
- docs/diary.mjs stores local calendar snapshots in IndexedDB plate-scan-diary v5. Only explicit saves populate the library. Upgrading v2/v3 deletes only foods marked auto === true. Store latest profile and dated numeric targets. Keep the first baseline for earlier meals even after a second edit on setup day. docs/targets.mjs and progress.mjs sum unrounded daily values Monday through Sunday. Preserve unknown, partial and true zero values.
- v5 adds a revision updated inside every write. Backup reads all stores consistently and restore compares the preview revision before clearing and adding in one transaction. Update the strict docs/backup.mjs schema and round-trip tests whenever persisted shapes change. Retain the v1 decoder for earlier files. Web Crypto PBKDF2/SHA-256 and AES-GCM run locally.
- docs/drive.mjs uses the public web client of Google Cloud project plate-scan-518317, Drive API enabled, OAuth Testing with one owner, only drive.appdata, origin https://pavolcapek.github.io. Preserve this project for access to prior backups. No billing or backend. Never embed a secret. docs/backup-ui.mjs keeps the token and key in memory. See README for reconnect, retention and restore behaviour. Verify encrypted bytes before promotion and prune only this installation’s copies. Never auto-upload on connect or restore. Password reset creates a new random backup series from local data. Switch settings and resume automatic backup only after verification. Bind the in-memory key to the series so older tabs cannot overwrite new copies. Preserve older series outside retention.
- Bump docs/updates.mjs and docs/sw.js together. Cache all local modules. Only the matching app consumes the .updated receipt for one-time confirmation. Keep guarded reload idempotent across activation and controllerchange. docs/prompt.txt is embedded by tools/shortcut.py into docs/Scan food.shortcut. Regenerate on macOS only when changing the Shortcut, then reimport on iPhone.

## Verification

Run node --test tests/*.test.mjs and serve docs via python3 -m http.server 8735 --bind 127.0.0.1 --directory docs. From repo root run playwright-cli run-code --filename=tests/backup.js and repeat for each tests/*.js in fresh isolated Chrome and WebKit sessions at that origin. Tests use synthetic diaries, mock APIs and manipulate local caches. Never run in a real user session.

WebKit 2.3.1 upgrade retained a synthetic meal and saved food. Authenticated Drive round trip and physical iPhone sign-in, Files, camera, Share and update behaviour still need device verification.
