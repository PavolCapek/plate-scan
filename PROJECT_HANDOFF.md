# Plate Scan

GitHub Pages serves main /docs at https://pavolcapek.github.io/plate-scan/ without a build. No personal data or secrets in Git. Photo notes go above the JPEG scan ID. See README for plate-scan-results and Scan food Auto packaging. Never commit the private Shortcut or download module.

Free sugar and plate item unit are optional on old records. Library references merge locally. See README for tools/corrections.mjs and Mac Keychain access. Publish corrections only on request. The separate encrypted series uses UUID nibble a. Match unchanged meals and foods. Only fill library gaps. Older receipts lack foodsApplied. Resume library only.

## Architecture and constraints

- Diary and Trends share the selected date. Add defaults to today unless a date is explicitly selected. Drafts retain their original date. Tabs move inside the Add dialog to stay interactive.
- docs/app.mjs shares synchronously on shutter. Gallery waits for Share photo. System camera tries after decoding. Poll even on iOS AbortError. Promote clipboard fallback on timeout or disconnection. Always validate scan ID.
- Manual drafts autosave to sessionStorage outside backups. New labels require explicit consumed amounts. Preserve saved portions. Apply eaten(food, weights, share) to legacy plates exactly once. New saves use share 1. Numeric fields share numberRow selection and per-field undo.
- docs/diary.mjs stores local calendar snapshots in IndexedDB plate-scan-diary v5. Only explicit saves populate the library. Upgrading v2/v3 deletes only foods marked auto === true. Store latest profile and dated numeric targets. Keep the first baseline for earlier meals even after a second edit on setup day. docs/targets.mjs and progress.mjs sum unrounded daily values Monday through Sunday. Display partial sums from ingredients via portionSummary and mealSummary. Keep incomplete totals null in snapshots and library foods. Unlisted label nutrients default to zero in the Shortcut.
- v5 adds a revision updated inside every diary write. Restore compares the preview revision before transactional replacement. Update the strict docs/backup.mjs schema and round-trip tests whenever persisted shapes change. Retain the v1 decoder for earlier files. Web Crypto PBKDF2/SHA-256 and AES-GCM run locally.
- docs/cloud.mjs targets Worker plate-scan-backup (worker/backup.mjs, separate deployment from Pages) with DB binding to D1 plate-scan-backups, worker/schema.sql. CODE_HASH secret is the lowercase SHA-256 hex of the owner’s random 43-character connection code without newline. Original in ~/.plate-scan/connection.txt on setup Mac. Never print or commit it. The Worker accepts only Pages origin and authenticated requests. 512 KiB chunks, verified readback before transactional promotion and retention per series. Run python3 tests/cloud-retention.py.
- docs/backup-ui.mjs stores the connection code and automatic non-extractable key in IndexedDB meta outside snapshots and revision changes. Compare revisions on launch. Never upload on connect or restore. Reset creates a fresh series only after verification.
- Bump docs/updates.mjs and docs/sw.js together. Cache all local modules. Only the matching app consumes the .updated receipt for one-time confirmation. Keep guarded reload idempotent across activation and controllerchange. After docs/prompt.txt changes, sign both Shortcuts on macOS, redeploy downloads and reimport on iPhone.

## Verification

Run node --test tests/*.test.mjs and serve docs via python3 -m http.server 8735 --bind 127.0.0.1 --directory docs. From repo root run playwright-cli run-code --filename=tests/backup.js and repeat for each tests/*.js in fresh isolated Chrome and WebKit sessions at that origin. Tests use synthetic diaries, mock APIs and manipulate local caches. Never run in a real user session.

Physical iPhone navigation, Files, camera, Share, update and automatic backup still need device verification.
