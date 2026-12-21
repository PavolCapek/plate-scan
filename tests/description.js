async (page) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", {
      value: ({ text }) => !!text,
    });
    Object.defineProperty(navigator, "share", {
      value: async ({ text }) => {
        window.sent = text;
        throw new DOMException("Dismissed", "AbortError");
      },
    });
    Object.defineProperty(navigator, "clipboard", {
      value: { readText: async () => window.reply },
    });
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await page.click("#describe");
  if (
    !(await page
      .locator("#mealTitle")
      .evaluate((el) => el === document.activeElement))
  )
    throw Error(
      "Opening the dialog should focus its heading, not the keyboard",
    );
  await page.click("#description");
  if (
    !(await page
      .locator("#description")
      .evaluate(
        (el) =>
          el === document.activeElement &&
          parseFloat(getComputedStyle(el).fontSize) >= 16,
      ))
  )
    throw Error("Description must accept focus at a readable size");
  await page.fill("#description", "   ");
  if (await page.isEnabled("#submitDescription")) throw Error("Blank meal");
  await page.click("#cancelDescription");
  await page.click("#describe");
  const meals = [
    "Rice and chicken",
    "150 g rice and chicken",
    "150 g rice and 100 g chicken",
  ];
  for (const meal of meals) {
    await page.fill("#description", meal);
    await page.click("#submitDescription");
    await page.waitForSelector("#import.primary");
    const text = await page.evaluate(() => window.sent);
    if (!/^SCAN \d{6}\n/.test(text) || text.slice(12) !== meal)
      throw Error(text);
    if (meal !== meals.at(-1)) {
      await page.click("#editDescription");
      if ((await page.inputValue("#description")) !== meal)
        throw Error("Lost draft");
    }
  }
  for (const stale of [true, false]) {
    await page.evaluate((stale) => {
      window.reply = JSON.stringify({
        scan: stale ? "000000" : window.sent.slice(5, 11),
        kind: "plate",
        name: "Lunch",
        items: [
          { name: "Rice", g: 150, kcal: 195 },
          { name: "Chicken", g: 100, kcal: 165 },
        ],
      });
    }, stale);
    await page.click("#import");
    if (stale && !(await page.textContent("#status")).includes("match"))
      throw Error("Stale result");
  }
  await page.waitForSelector("#review");
  const rice = page.locator("#portion input").first();
  if ((await rice.inputValue()) !== "150") throw Error("Wrong weight");
  const before = await page.textContent("#amounts");
  await rice.fill("75");
  if (before === (await page.textContent("#amounts")))
    throw Error("Totals unchanged");
  await page.click("#log");
  await page
    .getByText("Lunch", { exact: true })
    .filter({ visible: true })
    .waitFor();
  await page.getByText(/175 g/).first().waitFor();
};
