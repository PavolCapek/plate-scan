# Plate Scan

## Scope and next decision

The first milestone is an iPhone PWA and Apple Shortcut for testing a single package or plate with an existing ChatGPT Plus account. No Pi, always-on Mac or paid API fallback. Evaluate the live workflow on an iPhone 18 Pro before building the full tracker. See README for the phone test.

The later app should keep the diary on the phone, remember confirmed packaged products, support Slovak, Czech, English and German labels, and calculate daily targets from a profile. Track calories, protein, carbs, fat, fibre, total sugar and saturated fat. Do not equate total sugar with free sugar. The prototype deliberately discards reviews.

## Code and publication

- Static ES modules in docs/ run without a build. GitHub Pages serves main /docs at https://pavolcapek.github.io/plate-scan/. Keep photos and user data out of this public repository.
- docs/app.mjs handles capture, JPEG preparation, Web Share, explicit paste and review. docs/nutrition.mjs validates the response, checks the six-digit scan reference and scales nutrients. Missing values remain unknown. Update the cache version in docs/sw.js after asset changes.
- docs/prompt.txt is embedded by tools/shortcut.py into docs/Scan food.shortcut. Regenerate on macOS with python3 tools/shortcut.py after changes, then reimport the signed file on iPhone. The two actions use ChatGPT and copy text. The manual setup in the page is a fallback. No personal authentication belongs in the Shortcut.

## Verification

Run node --test tests/*.test.mjs and python3 -m http.server 8726 --bind 127.0.0.1 --directory docs. With Playwright CLI open to that URL, use playwright-cli run-code --filename=tests/browser.js from the repository root in a fresh session. The smoke check substitutes browser share and clipboard functions and uses an icon as an image. Use a fresh session for real sharing.

The calculation tests and simulated Chrome and WebKit workflows passed locally. macOS signed the Shortcut. Physical import, the ChatGPT extension, recognition, permission prompts and return to the installed PWA require an iPhone test. Signing does not prove that the actions will execute as intended.
