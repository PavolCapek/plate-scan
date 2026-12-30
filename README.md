# Plate Scan

[Open Plate Scan](https://pavolcapek.github.io/plate-scan/) in iPhone Safari. Describe a meal or scan a plate or product label, correct the portion and tap **Log meal**.

## Automatic import

Connect Cloudflare once in Settings → Backup & restore. Tap **Settings → Set up scanning → Download automatic Shortcut**. Open **Scan food Auto** in Files and add it to Shortcuts. Choose **Scan food Auto** when sharing. Approve access to the results Worker if prompted. Return to the app after sharing a photo or description. Keep the current scan open until review appears. The Shortcut also copies the response locally, so **Import from clipboard** still works if delivery fails. The public download is clipboard-only.

The private Shortcut posts the model response over HTTPS to a separate Worker. The app polls while visible for up to five minutes after sharing. The Worker consumes the matching response in one read and refuses results five minutes after receipt. A minute timer removes expired rows. This is temporary plaintext processing separate from encrypted backups. D1 recovery history may retain deleted rows.

### Private download

After signing or rotating the connection code, run `umask 077` then `node tools/package-shortcut.mjs > ~/.plate-scan/download.mjs`. Deploy that private module as plate-scan-shortcut on workers.dev. It combines worker/shortcut.mjs with the encrypted signed file and a download token digest. Never commit the generated module or personal Shortcut. The app derives separate download and decryption keys from the stored random connection code. The download Worker does not access the diary or backup database.

### Relay maintenance

Deploy worker/results.mjs as plate-scan-results with its own D1 database plate-scan-results bound as DB, initialized from worker/results.sql. Set a once-per-minute cron. For each role (read, write), derive the key as lowercase SHA-256 hex of the UTF-8 string `plate-scan/results/<role>/<connection code>`. Set READ_HASH and WRITE_HASH to the SHA-256 hex of each corresponding key string. Rotate both when changing the connection code. On macOS, `python3 tools/shortcut.py --automatic` signs the personal Shortcut in ~/.plate-scan with write access only. Keep it private. Running without the flag generates the public clipboard version.

## Requested corrections

With automatic backup enabled, Plate Scan checks for encrypted corrections on launch and periodically while open. Use **Settings → Backup & restore → Corrections → Check now** to check immediately. Only unchanged meals and saved foods matching the source backup are updated. Library corrections only fill missing nutrients. Newer edits and targets are preserved and deleted entries stay deleted. Version 2.9.6 can finish library corrections after an older client has processed the meals. The next automatic backup records the result.

For an explicitly requested recalculation on the setup Mac, use `node tools/corrections.mjs` with these commands. The tool reads the backup password from macOS Keychain (service Plate Scan backup, account PlateScan). Keep all working files private and outside Git. Set PLATE_DEVICE to the intended backup series if there are several.

1. `pull SOURCE` downloads and verifies the latest encrypted copy. Keep it for recovery.
2. `inspect SOURCE` emits private meal records. `edit SOURCE REVISED` takes a JSON array on stdin with meal id, zero-based ingredient index and a values object of corrected nutrients at the original reference portion. For a saved food, use its exact `foodKey` instead of a meal id and index. Only request values for missing fields. The tool recomputes totals and writes an encrypted file.
3. `check SOURCE REVISED` tests matching and encryption without uploading. Only on a request to apply changes, `publish SOURCE REVISED` sends the verified changes through a separate Cloudflare series. Check a subsequent device backup before claiming the phone applied them.

## Describe a meal

Choose **Add from food library** for any saved items and adjust their quantities. Type only the other foods. The app adds saved values locally after import, or opens review directly if no description is needed. Meals with mixed units save to the library as one serving.


For manual import, replace the older image-only **Scan food** Shortcut using **Settings → Set up scanning → Download Scan food**. Tap **+ → Describe**. Enter the foods and any known amounts, then tap **Share description → Scan food**. The prompt asks ChatGPT to use stated amounts and estimate missing portions. Tap **Import from clipboard**, check the weights and nutrition, then **Log meal**.

## Photo notes

Before taking or choosing a photo, optionally enter up to 180 characters of context such as “150 g cooked rice, chicken cooked in olive oil”. You can edit the note in the live camera preview. The shared JPEG includes the note below the image, above the scan code. The original stays unchanged. Check the estimate after import. Enter consumed amounts during review as usual.

## First scan

1. In Safari, use Share → Add to Home Screen. Open **Settings → Set up scanning** in Plate Scan.
2. Connect your ChatGPT account in Apple Intelligence & Siri. Download [Scan food](https://pavolcapek.github.io/plate-scan/Scan%20food.shortcut) and open it from Files. Review the two actions and add the Shortcut. Use Model should use ChatGPT and Copy to Clipboard should have Local Only enabled. Set up scanning also includes manual construction instructions.
3. Tap **+ → Scan**, allow camera access and frame the label or plate. Tap **Capture & share** and choose **Scan food** in the Share menu. You can also use the system camera or choose an existing photo. If the menu doesn’t open automatically, tap **Share photo**. Wait for the Shortcut to finish. Tap **Import from clipboard**, then tap **Paste** if iOS asks to confirm clipboard access. A valid manual paste opens the review immediately. With a keyboard you can paste directly on the response screen using Command-V. [WebKit](https://webkit.org/blog/10855/async-clipboard-api/) requires confirmation when the app reads clipboard content copied by another app.
4. A new label scan starts with a blank consumed amount. Tap a pack portion or enter the amount you ate. Saved foods and Diary keep their portions. For a plate, enter the grams you ate for each food or use **Adjust total** to scale the ingredients proportionally. **Revert total** restores the weights before the last adjustment. Tap a number to select it, type a replacement and use the curved arrow beside a changed field to undo its edit. Use **Edit values** to correct nutrition at the original reference weight.
5. Check the name and date, then tap **Log meal**. **New scan** discards the review.

## Manual entry

The app saves unfinished manual entries in this tab as you type, when you switch apps and when you tap Cancel. Closing the tab can clear the draft. Choose **+ → Manual** again to resume, including the original date and time. **Discard draft**, **Log meal** or a successful **Save to library** clears the draft. Drafts are excluded from backups.

## Food library

- Open **Library → + Add food** to create a food without a photo. Enter the nutrition per gram amount, millilitre amount, bar, scoop or serving. For a powder you can enter values per 100 g and set **Usual portion** to 30 g. Leave unknown nutrients blank. **Save to library** alone does not log anything.
- On a scan, manual entry or meal opened from **Diary**, tap **Save to library** to keep a reusable copy. A plate becomes one food with the same ingredient proportions and the corrected weight you ate. Logging or editing a meal only changes Diary. The 2.3.1 update removes library copies created automatically by older versions. It keeps explicitly saved or edited foods and all meal history.
- Open **Library**, tap a food, enter the amount consumed and tap **Log meal**. Decimals work, including half a bar. This works offline after the app has loaded. Use **Edit** beside a food to change or remove it without changing historical meals.

## Daily targets and weekly progress

Open **Settings → Profile & targets** to preview a personal plan. Enter age in years, sex for the equation, height in cm and weight in kg. Include workouts in your usual activity. Training type changes the nutrient split without counting exercise twice. You can keep logging meals without a profile.

- **Diary** shows the amount logged against each target. Tap **Fibre, sugars & saturated fat** to see those details. They open automatically when a limit is exceeded. The calorie balance appears when all logged meals have calories. Saturated fat shows logged grams against the saved limit for the selected day or week. Its bar fills at that limit. When you exceed the saturated fat or free sugar limit, Diary also shows the excess in grams. Estimated free sugar has a marker at 5% of target calories and fills at 10%. Total sugar uses the [EU adult label reference](https://knowledge4policy.ec.europa.eu/node/11282_en) of 90 g per day (630 g per week). Free sugars include added sugars, honey, syrups and fruit juice, excluding sugars naturally in whole fruit and plain milk. Replace your installed Shortcut after downloading an update. It asks for all eight nutrients per meal item. On packaging, omitted nutrients count as zero by assumption, including unlisted free sugar. An obscured printed value calls for a clearer photo. Older entries and manual records can still contain blanks.
- **Trends** totals Monday through Sunday. Tap a day in the calorie chart to see its meals. Weekly saturated fat and free sugar percentages use their total calories divided by all logged calories. Missing nutrient or calorie values suppress the corresponding percentage. All progress bars use full-week targets when a profile is saved. A day counts as logged when it has at least one entry.
- Your first profile provides a comparison for all existing meals. **Profile & targets** changes targets from today, even when viewing an earlier date. The weekly target adds the seven applicable daily targets before rounding. Update age and weight as they change.

### Calculation

[Health Canada's equations](https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables/equations-estimate-energy-requirement.html) estimate maintenance for adults aged 19 and over. Except for strength training with weight gain, gradual changes adjust this by 10% up to 300 kcal/day. Moderate changes use 20% up to 500 kcal/day. These are app defaults for weight loss or gain. They do not predict a particular rate of weight change.

**Strength + Gain weight** uses 1.6 g protein/kg/day, based on a [meta-analysis of resistance training studies](https://pubmed.ncbi.nlm.nih.gov/28698222/). Gradual adds 5% up to 150 kcal/day and Moderate adds 10% up to 300 kcal/day. These conservative app defaults reflect [evidence on surplus size and fat gain](https://pmc.ncbi.nlm.nih.gov/articles/PMC10620361/). Existing users can review and save their profile to apply the new calculation from today.

The training presets in [targets.mjs](docs/targets.mjs) set protein by weight and divide remaining energy between fat and carbs within [EFSA reference ranges](https://www.efsa.europa.eu/sites/default/files/2017_09_DRVs_summary_report.pdf). The presets are estimates for general fitness. The fibre goal (at least 25 g/day) and saturated fat limit (10% of target energy) follow [WHO guidance](https://www.who.int/news-room/fact-sheets/detail/healthy-diet).

Use ordinary logging during pregnancy or breastfeeding, with a prescribed diet or with eating disorder concerns. Automatic weight loss is unavailable below a BMI of 18.5. The app also withholds very low estimates and infeasible nutrient splits. [NICE guidance](https://www.nice.org.uk/guidance/ng246/chapter/Physical-activity-and-diet) calls for specialist support for low energy diets.

## Diary and updates

- Plate Scan opens on today’s **Diary**. Swipe sideways, tap the arrows or tap the date to open the calendar. In **Trends** these controls move between weeks. Tap a chart bar to open that day. Tap the active **Diary** tab to return to today. Tap a meal to edit its amounts, change its date or delete it. Missing nutrients appear as a dash. An asterisk marks a partial sum. Known ingredient amounts still count when a different ingredient is missing a value. In meal review, use **Review** beside a warning to open the affected ingredient. A zero portion excludes that ingredient. A saved library food has no ingredient breakdown, so partial nutrients stay blank there.
- Review flags saturated fat above total fat and total sugar above carbs. Check the original label or estimate before logging. Free sugar above total sugar must be corrected before saving.
- Tap **+** on any tab for **Scan**, **Photos**, **Describe** or **Manual**. When browsing another date, new meals default to today. Select the other date in the menu to use it instead. A resumed manual draft keeps its date. Before logging any meal, use the left arrow beside **Today** for yesterday or tap the date to choose a day. Adjust the time separately. To move a logged meal, open it in Diary, change the day and tap **Save changes**.
- **Settings → Appearance** follows the system by default. Choose **Light** or **Dark** to override it on this device.
- Use **Settings → Check for updates** or tap **Update now** when offered. Finish any scan or edit first. Starting with 2.2.1, the app shows installation progress and reloads. **Update successful** appears once with the version now running, even if you had to reopen the app. If the update stalls, close and reopen Plate Scan and check the version in Settings. Keep the existing Home Screen app.
- Meals, library foods, your current profile and dated targets are stored in IndexedDB in the installed app or browser on this device. The profile stays out of the scan Shortcut. Use the same Home Screen app consistently. Removing the app or clearing site data can erase the log. There is no account sync. Reviews from the original prototype were never stored.

## Backup and restore

Open **Settings → Backup & restore** in the Home Screen app where you log meals. Both options include meal history, explicitly saved library foods, your current profile and historical targets. Photos, credentials and connection settings stay out of the backup. Plate Scan encrypts each copy on your device. **Save your backup password separately. A lost password cannot be recovered.** Use at least 12 characters. Backups have a 32 MiB limit.

- **Connect Cloudflare** once per trusted installation using the private connection code. Save the code in Apple Passwords for use on another phone. Anyone with the code can access the encrypted files. Keep the backup password separate. Connecting alone uploads nothing.
- Tap **Turn on automatic backup** and enter a backup password twice. Wait for verification. The app remembers the connection code and a non-extractable encryption key in IndexedDB and resumes after reopening. Offline edits are backed up when the app is open and online again. **Back up now** makes an immediate copy. **Manage connection → Disconnect** forgets this installation’s code and key and leaves remote copies intact.
- Each verified copy contains the entire diary. Cloudflare keeps the latest verified copy for each of the last 30 days with backups per installation and password history, subject to database space. Empty diaries cannot replace a backup. An amber dot on Settings indicates a pause or error.
- **Manage connection → Reset backup password** starts a separate history from local data. Check your diary is complete first. Previous copies remain encrypted with the original password.
- **Export backup file** works offline. Tap **Prepare file** and save the encrypted `.platescan` file to Files or iCloud Drive. Keep an independent copy before clearing site data or removing the app.
- On a new phone, connect with the same code and choose **Restore from Cloudflare** before enabling automatic backup. Alternatively choose **Restore from file**. Enter the original backup password, review the date and counts, then choose **Replace this diary**. This replaces all local records together and turns automatic backup off. Export your current diary first if you need both copies.
- Version 2.5 removes Google Drive access. Older Drive copies remain in Google’s app folder and are not migrated. Make a fresh Cloudflare backup from the installation containing your history. Existing encrypted file exports still work.

## What to check on the phone

- Compare one clear label against the result. Test decimals, missing fibre, the per-serving and per-100 g columns, and the difference between dry and prepared values. Include Slovak, Czech, English and German examples.
- Compare a plate with known portions against the proposed components and weights. Change one amount and check the totals.
- Record time to review, number of taps, prompts on a second use, readability of the six-digit code and how often the result needs correcting. The displayed time starts when the browser receives the photo and includes time spent in the Share menu.
- Check that **Capture & share** opens Share in one tap and the camera stops. Automatic import shows a waiting indicator until review opens. A disconnected device or timed-out scan promotes **Import from clipboard**. Close Share once without running the Shortcut and check that **Share again** reopens it. An older response must fail the current photo check.

## Data flow

The page resizes the selected image locally and adds a six-digit reference strip to the copy it shares. The Shortcut sends that copy or your typed description with its six-digit code to ChatGPT through Apple Intelligence and replaces the clipboard contents with its reply. Account settings apply to ChatGPT. The page checks Cloudflare automatically when connected and reads the clipboard only on request. Optional backups send encrypted data and backup metadata to a private Cloudflare Worker. Photos are excluded.

See [PROJECT_HANDOFF.md](PROJECT_HANDOFF.md) for development and verification.
