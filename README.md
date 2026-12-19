# Plate Scan

[Open Plate Scan](https://pavolcapek.github.io/plate-scan/) in iPhone Safari. This prototype turns one food photo into an editable nutrition review. It does not keep a diary. Try **Cheese label** or **Lunch plate** without connecting anything.

## First scan

1. In Safari, use Share → Add to Home Screen. Open **Setup** in Plate Scan.
2. Connect your ChatGPT account in Apple Intelligence & Siri. Download [Scan food](https://pavolcapek.github.io/plate-scan/Scan%20food.shortcut) and open it from Files. Review the two actions and add the Shortcut. Use Model should use ChatGPT and Copy to Clipboard should have Local Only enabled. Setup also includes manual construction instructions.
3. Photograph a nutrition panel or a plate. Tap **Share photo**, choose **Scan food**, then wait for the Shortcut to finish. Tap **Paste & review** and allow paste if prompted.
4. For packaged food, enter the amount consumed in the displayed unit. For a plate, check the suggested weights. Expand an item to correct its nutrient values. **New scan** clears the current review.

## What to check on the phone

- Compare one clear label against the result. Test decimals, missing fibre, the per-serving and per-100 g columns, and the difference between dry and prepared values. Include Slovak, Czech, English and German examples.
- Compare a plate with known portions against the proposed components and weights. Change one amount and check the totals.
- Record time to review, number of taps, prompts on a second use, readability of the six-digit code and how often the result needs correcting. The displayed time starts when the browser receives the photo and includes time spent in the Share menu.
- Cancel once and check that retry works. An older response must fail the current photo check.

## Data flow

The page resizes the selected image locally and adds a six-digit reference strip to the copy it shares. The Shortcut sends that copy to ChatGPT through Apple Intelligence and replaces the clipboard contents with its reply. Account settings apply to ChatGPT. The page reads the reply when you request it. All displayed sample values are illustrative. No API key, analytics, data server or photo upload to GitHub is used.

See [PROJECT_HANDOFF.md](PROJECT_HANDOFF.md) for development and verification.
