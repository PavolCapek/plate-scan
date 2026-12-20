async (page) => {
  const errors = [],
    sent = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("request", (r) => {
    if (r.method() !== "GET" || r.url().includes("?")) sent.push(r.url());
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const check = (v, why) => {
    if (!v) throw Error(why);
  };
  await page.addInitScript(() => {
    window.attempts = 0;
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: ({ files }) =>
        files.length === 1 && files[0].type === "image/jpeg",
    });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async ({ files }) => {
        window.attempts++;
        if (window.attempts === 1)
          throw new DOMException("Requires tap", "NotAllowedError");
        if (window.attempts === 2) throw new DOMException("Error", "DataError");
        if (window.attempts === 3)
          throw new DOMException("Dismissed", "AbortError");
        window.sharedBytes = files[0].size;
      },
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { readText: async () => window.mockResult },
    });
  });
  await page.reload();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.locator("#gallery").setInputFiles("docs/icon-512.png");
  await page.waitForFunction(() => window.attempts === 1, null, {
    timeout: 4500,
  });
  check(
    (await page.locator("#status").isHidden()) &&
      (await page.locator("#forward.primary").isEnabled()),
    "silent manual fallback",
  );
  await button("Share photo").click();
  check(
    (await page.getByRole("status").textContent()).includes("Couldn’t open"),
    "real error",
  );
  await button("Share photo").click();
  await page.locator("#import.primary").waitFor({ timeout: 2500 });
  check(
    (await page.locator("#status").isHidden()) &&
      (await button("Share photo").isEnabled()),
    "dismissal without warning",
  );
  await button("Share photo").click();
  await page.getByText("Review the response").waitFor({ timeout: 2500 });
  check(
    await page.evaluate(() => window.attempts === 4),
    "single share per tap",
  );
  const code = (await page.getByText(/^Scan [0-9]{6}$/).textContent()).split(
    " ",
  )[1];
  const data = {
    scan: "000000",
    kind: "label",
    name: "Test powder",
    basis: 100,
    unit: "g",
    kcal: 390,
    protein: 80,
    carbs: "8,0",
    fat: 4,
  };
  await page.evaluate((x) => (window.mockResult = JSON.stringify(x)), data);
  await button("Paste & review").click();
  check(
    (await page.getByRole("status").textContent()).includes("match"),
    "stale result",
  );
  await page.evaluate((x) => (window.mockResult = JSON.stringify(x)), {
    ...data,
    scan: code,
  });
  await button("Paste & review").click();
  await page.getByRole("textbox", { name: "Consumed g" }).fill("30");
  check(await page.getByText("117 kcal").isVisible(), "label kcal");
  check(
    await page.getByText("24 g", { exact: true }).isVisible(),
    "label protein",
  );
  check((await button("Paste & review").count()) === 0, "second paste");
  await button("New scan").click();
  await button("Lunch plate").click();
  check(await page.getByText("602 kcal").isVisible(), "full plate");
  await button("I ate half").click();
  check(await page.getByText("301 kcal").isVisible(), "half plate");
  await page.setViewportSize({ width: 320, height: 680 });
  check(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "overflow",
  );
  const jpeg = await page.evaluate(() => window.sharedBytes);
  check(jpeg > 1000, "shared jpeg");
  check(
    !sent.length && !errors.length,
    "unexpected network requests/errors: " + JSON.stringify([sent, errors]),
  );
  return { jpeg, errors, sent, passed: true };
}
