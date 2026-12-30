async (page) => {
  page.setDefaultTimeout(5000);
  await page.setViewportSize({ width: 320, height: 640 });
  const el = (id) => page.locator("#" + id);
  const click = (id) => el(id).click();
  const check = (v, m) => {
    if (!v) throw Error(m);
  };
  await page.evaluate(async () => {
    const diary = await import("./diary.mjs");
    const values = {
      kcal: 100,
      protein: 7,
      carbs: 10,
      fat: 3,
      fibre: 1,
      sugar: 2,
      saturated: 1,
      freeSugar: 0,
    };
    for (const [name, unit] of [
      ["Milk", "ml"],
      ["Cereal", "g"],
    ])
      await diary.saveFood({
        kind: "library",
        name,
        unit,
        basis: 100,
        usual: 50,
        values,
      });
    Object.defineProperty(navigator, "canShare", { value: () => true });
    Object.defineProperty(navigator, "share", {
      value: async ({ text }) => {
        window.sent = text;
      },
    });
    Object.defineProperty(navigator, "clipboard", {
      value: {
        readText: async () =>
          JSON.stringify({
            scan: window.sent.slice(5, 11),
            kind: "plate",
            name: "Banana",
            items: [{ name: "Banana", g: 110, kcal: 105 }],
          }),
      },
    });
  });
  await page.click("#addMeal");
  await click("describe");
  await el("mealLibrary").selectOption("Milk");
  await el("mealLibrary").selectOption("Cereal");
  await page.locator(".savedPortion input").first().fill("150");
  await click("submitDescription");
  await el("amounts").filter({ hasText: "200 kcal" }).waitFor();
  check(!(await page.evaluate(() => window.sent)), "library-only shared");
  check(!(await page.locator(".weightLine").count()), "mixed unit sum");
  await click("log");
  await page.locator("#entries button").first().click();
  await el("amounts").filter({ hasText: "200 kcal" }).waitFor();
  await click("discard");
  await page.click("#addMeal");
  await click("describe");
  await el("mealLibrary").selectOption("Cereal");
  await el("description").fill("A banana");
  await click("submitDescription");
  await page.waitForSelector("#import.primary");
  check(
    /^SCAN \d{6}\nA banana$/.test(await page.evaluate(() => window.sent)),
    "sent library",
  );
  await click("editDescription");
  check(
    (await page.locator(".savedPortion input").inputValue()) === "50",
    "lost portion",
  );
  await click("submitDescription");
  await page.waitForSelector("#import.primary");
  await click("import");
  await el("amounts").filter({ hasText: "155 kcal" }).waitFor();
  await click("log");
  await page.waitForSelector("#entries button");
  await page.evaluate(async () => {
    const { snapshot } = await import("./diary.mjs");
    (await import("./backup.mjs")).validate((await snapshot()).data);
  });
  return { passed: true };
}
