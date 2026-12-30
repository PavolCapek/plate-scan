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
  await page.locator("#forward.primary").waitFor();
  check(
    await page.evaluate(() => window.attempts === 0),
    "gallery must wait for tap",
  );
  await button("Share photo").click();
  check(await page.locator("#forward").isEnabled(), "manual retry");
  check(await page.evaluate(() => visualViewport.scale === 1), "gallery scale");
  await button("Share photo").click();
  check(
    (await page.getByRole("status").textContent()).includes("Couldn’t open"),
    "real error",
  );
  await button("Share photo").click();
  await page.locator("#import.primary").waitFor({ timeout: 2500 });
  check(
    (await page.locator("#status").isHidden()) &&
      (await button("Share again").isEnabled()),
    "dismissal without warning",
  );
  await button("Share again").click();
  await page.getByText("Import your result").waitFor({ timeout: 2500 });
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
  await button("Import from clipboard").click();
  check(
    (await page.getByRole("status").textContent()).includes("match"),
    "stale result",
  );
  await page.evaluate((x) => (window.mockResult = JSON.stringify(x)), {
    ...data,
    scan: code,
  });
  await button("Import from clipboard").click();
  await page.getByRole("textbox", { name: "Consumed g" }).fill("30");
  check(await page.getByText("117 kcal").isVisible(), "label kcal");
  check(
    await page.getByText("24 g", { exact: true }).isVisible(),
    "label protein",
  );
  check((await button("Import from clipboard").count()) === 0, "second paste");
  await page.evaluate(() => {
    window.confirm = () => true;
  });
  await button("New scan").click();
  await page.locator("#gallery").setInputFiles("docs/icon-512.png");
  await page.locator("#forward").click();
  await page.locator("#import.primary").waitFor();
  await page.evaluate((x) => (window.mockResult = JSON.stringify(x)), {
    scan: (await page.locator("#code").textContent()).split(" ")[1],
    kind: "plate",
    name: "Test plate",
    items: [
      { name: "Chicken", g: 180, kcal: 297 },
      { name: "Rice", g: 200, kcal: 260 },
      { name: "Veg", g: 100, kcal: 45 },
    ],
  });
  await button("Import from clipboard").click();
  check(await page.getByText("602 kcal").isVisible(), "full plate");
  check(
    (await page.getByRole("button", { name: /^I ate/ }).count()) === 0,
    "no plate fractions",
  );
  await button("Adjust total").click();
  await page.getByRole("textbox", { name: "Food only g" }).fill("240");
  await button("Apply weight").click();
  check(await page.getByText("301 kcal").isVisible(), "adjusted plate");
  await button("Revert total").click();
  check(await page.getByText("602 kcal").isVisible(), "reverted plate");
  await page.setViewportSize({ width: 320, height: 680 });
  check(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "overflow",
  );
  await button("New scan").click();
  await page.locator("#gallery").setInputFiles("docs/icon-512.png");
  await page.locator("#forward").click();
  await page.locator("#import.primary").waitFor({ timeout: 2500 });
  await page.evaluate(() => (window.mockResult = ""));
  await button("Import from clipboard").click();
  await page.locator("#paste").waitFor();
  const paste = async (scan) =>
    page.locator("#paste").evaluate(
      (input, data) => {
        input.value = JSON.stringify(data);
        input.dispatchEvent(
          new InputEvent("input", {
            inputType: "insertFromPaste",
            bubbles: true,
          }),
        );
      },
      { ...data, scan },
    );
  await paste("000000");
  check(
    (await page.locator("#status").textContent()).includes("match"),
    "manual paste rejects stale scan",
  );
  await paste((await page.locator("#code").textContent()).split(" ")[1]);
  await page.locator("#review").waitFor();
  check(
    await page.getByText("Test powder", { exact: true }).isVisible(),
    "manual paste auto review",
  );
  await button("New scan").click();
  await page.locator("#gallery").setInputFiles("docs/icon-512.png");
  await page.locator("#forward").click();
  await page.locator("#import.primary").waitFor({ timeout: 3500 });
  await page.evaluate((data) => {
    const scan = document.querySelector("#code").textContent.split(" ")[1];
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", {
      value: { getData: () => JSON.stringify({ ...data, scan }) },
    });
    document.dispatchEvent(event);
  }, data);
  await page.locator("#review").waitFor();
  const jpeg = await page.evaluate(() => window.sharedBytes);
  check(jpeg > 1000, "shared jpeg");
  check(
    !sent.length && !errors.length,
    "unexpected network requests/errors: " + JSON.stringify([sent, errors]),
  );
  return { jpeg, errors, sent, passed: true };
}
