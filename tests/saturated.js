async (page) => {
  page.setDefaultTimeout(4500);
  await page.setViewportSize({ width: 320, height: 680 });
  await page.clock.setFixedTime(new Date(2026, 11, 17, 12));
  await page.evaluate(async () => {
    const { saveMeal } = await import("./diary.mjs");
    for (const [day, saturated] of [
      [15, 0],
      [16, 17.2],
      [17, null],
    ]) {
      const values = {
        kcal: 1400,
        protein: 82,
        carbs: 162,
        fat: 49,
        fibre: 20,
        sugar: 41,
        saturated,
      };
      await saveMeal({
        id: String(day),
        created: day,
        when: "2026-12-" + day + "T12:00",
        food: { kind: "manual", name: "Legacy", basis: 1, values },
        weights: [1],
        share: 1,
        values,
      });
    }
  });
  const click = (id) => page.click("#" + id);
  const check = (v, msg) => {
    if (!v) throw Error(msg);
  };
  const fat = page
    .locator("#daily .limitGroup")
    .filter({ hasText: "Saturated fat" });
  await click("dayView");
  await click("weekView");
  await fat.filter({ hasText: "17.2* g" }).waitFor();
  check((await fat.innerText()).includes("Share unavailable"), "partial week");
  await page.locator("#weekGuide").filter({ hasText: "10% limit" }).waitFor();
  await page.evaluate(async () => {
    const { saveTargets } = await import("./diary.mjs");
    const targets = {
      kcal: 1800,
      protein: 100,
      carbs: 215,
      fat: 60,
      fibre: 25,
      saturated: 20,
    };
    await saveTargets({}, targets, "2026-12-15");
    await saveTargets(
      {},
      { ...targets, kcal: 2700, saturated: 30 },
      "2026-12-17",
    );
  });
  await click("dayView");
  await page.locator("#daily summary").click();
  await fat.filter({ hasText: "— / 30 g limit" }).waitFor();
  check(await page.locator("#daily .track").count() === 8, "missing nutrient tracks");
  await click("prev");
  await page.locator("#daily summary").click();
  await fat.filter({ hasText: "17.2 / 20 g limit" }).waitFor();
  const width = () =>
    fat.locator(".track div").evaluate((el) => parseFloat(el.style.width));
  check(Math.abs((await width()) - 86) < 0.01, "historical day scale");
  await click("prev");
  await page.locator("#daily summary").click();
  await fat.filter({ hasText: "0 / 20 g limit" }).waitFor();
  await click("weekView");
  await fat.filter({ hasText: "17.2* / 180 g limit" }).waitFor();
  check(
    Math.abs((await width()) - (17.2 / 180) * 100) < 0.01,
    "partial week scale",
  );
  await page.evaluate(async () => {
    const { saveMeal, listMeals } = await import("./diary.mjs");
    const meal = (await listMeals()).find((m) => m.id === "17");
    meal.food.values.saturated = meal.values.saturated = 164;
    await saveMeal(meal);
  });
  await click("dayView");
  await click("weekView");
  await fat.filter({ hasText: "1.2 g over weekly limit" }).waitFor();
  check((await width()) === 100, "weekly limit overflow");
  return { passed: true };
}
