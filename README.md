# Plate Scan

[Open Plate Scan](https://pavolcapek.github.io/plate-scan/) in iPhone Safari. Scan a plate or product label, correct the portion and tap **Log meal**. Try **Cheese label** or **Lunch plate** without connecting anything. Samples stay out of history.

## First scan

1. In Safari, use Share → Add to Home Screen. Open **Setup** in Plate Scan.
2. Connect your ChatGPT account in Apple Intelligence & Siri. Download [Scan food](https://pavolcapek.github.io/plate-scan/Scan%20food.shortcut) and open it from Files. Review the two actions and add the Shortcut. Use Model should use ChatGPT and Copy to Clipboard should have Local Only enabled. Setup also includes manual construction instructions.
3. Tap **Take photo**, allow camera access and frame the label or plate. Tap **Capture & share** and choose **Scan food** in the Share menu. You can also use the system camera or choose an existing photo. If the menu doesn’t open automatically, tap **Share photo**. Wait for the Shortcut to finish. Tap **Import result**, then tap **Paste** if iOS asks to confirm clipboard access. A valid manual paste opens the review immediately.
4. For packaged food, enter the amount consumed in the displayed unit. For a plate, enter the grams you ate for each food or use **Adjust total** to scale the ingredients proportionally. **Revert total** restores the weights before the last adjustment. Tap a number to select it, type a replacement and use the curved arrow beside a changed field to undo its edit. Use **Edit values** to correct nutrition at the original reference weight.
5. Check the name and date, then tap **Log meal**. **New scan** discards the review.

## Food library

- Open **Food library → + Add food** to create a food without a photo. Enter the nutrition per gram amount, millilitre amount, bar, scoop or serving. For a powder you can enter values per 100 g and set **Usual portion** to 30 g. Leave unknown nutrients blank. **Save to library** alone does not log anything.
- On a scan, manual entry or meal opened from **History**, tap **Save to library** to keep a reusable copy. A plate becomes one food with the same ingredient proportions and the corrected weight you ate. Logged product labels are also remembered automatically.
- Open **Food library** from home or a day in **History**, tap a food, enter the amount consumed and tap **Log meal**. Decimals work, including half a bar. This works offline after the app has loaded. Use **Edit** beside a food to change or remove it without changing historical meals.

## Diary and updates

- Tap **History** on the home screen. Pick a date, move between days or select an earlier day from the list. Tap a meal to edit its amounts, change its date or delete it. Missing nutrients appear as a dash. An asterisk marks a partial sum.
- Use **Manual entry** to backfill a meal.
- Use **Setup → Check for updates** or tap **Update now** when offered. Finish any scan or edit first. Starting with 2.2.1, the app shows installation progress and reloads. **Update successful** appears once with the version now running, even if you had to reopen the app. If the update stalls, close and reopen Plate Scan and check the version in Setup. Keep the existing Home Screen app and Shortcut.
- Meals and library foods are stored in IndexedDB in the installed app or browser on this device. Use the same Home Screen app consistently. Removing the app or clearing site data can erase the log. There is no account sync. Reviews from the original prototype were never stored.

## What to check on the phone

- Compare one clear label against the result. Test decimals, missing fibre, the per-serving and per-100 g columns, and the difference between dry and prepared values. Include Slovak, Czech, English and German examples.
- Compare a plate with known portions against the proposed components and weights. Change one amount and check the totals.
- Record time to review, number of taps, prompts on a second use, readability of the six-digit code and how often the result needs correcting. The displayed time starts when the browser receives the photo and includes time spent in the Share menu.
- Check that **Capture & share** opens Share in one tap and the camera stops. After running the Shortcut, **Import result** should appear first without a cancellation warning. Close Share once without running the Shortcut and check that **Share photo** reopens it. An older response must fail the current photo check.

## Data flow

The page resizes the selected image locally and adds a six-digit reference strip to the copy it shares. The Shortcut sends that copy to ChatGPT through Apple Intelligence and replaces the clipboard contents with its reply. Account settings apply to ChatGPT. The page reads the reply when you request it. All displayed sample values are illustrative. No API key, analytics, data server or photo upload to GitHub is used.

See [PROJECT_HANDOFF.md](PROJECT_HANDOFF.md) for development and verification.
