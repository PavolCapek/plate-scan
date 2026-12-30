async (page) => {
  page.setDefaultTimeout(4500);
  await page.setViewportSize({ width: 320, height: 640 });
  const el = (id) => page.locator("#" + id);
  const click = (id) => el(id).click();
  const field = (name) => page.getByRole("textbox", { name, exact: true });
  const autosaved = () => page.evaluate(() =>
    JSON.parse(sessionStorage.getItem("plate-scan-manual-draft")),
  );
  const check = (v, m) => {
    if (!v) throw Error(m);
  };
  await page.click("#addMeal");
  await click("manualAdd");
  await el("manualHint").filter({ hasText: "one nutrient" }).waitFor();
  check(
    await page.evaluate(
      () => document.documentElement.scrollHeight <= innerHeight,
    ),
    "empty form overflow",
  );
  await click("discard");
  check(await el("draftBadge").evaluate(n => n.hidden), "empty draft retained");
  await page.click("#addMeal");
  await click("manualAdd");
  await el("entryName").fill("Lunch");
  check((await autosaved()).name === "Lunch", "name not saved while typing");
  await page.getByLabel("Reference unit").selectOption("ml");
  await field("Nutrition per").fill("250");
  await field("Calories kcal").fill("430");
  check((await autosaved()).fields.kcal === "430", "calories not autosaved");
  await page.getByRole("button", { name: "Revert Calories" }).click();
  check((await autosaved()).fields.kcal === "", "undo not autosaved");
  await field("Calories kcal").fill("430");
  await field("Saturated fat g").fill("4,2");
  await field("Free sugar (est.) g").fill("0");
  await el("mealTime").fill("11:32");
  check((await autosaved()).time === "11:32", "time not autosaved");
  await click("mealPrev");
  const day = await el("mealDay").inputValue();
  check((await autosaved()).day === day, "date change not autosaved");
  await page.reload();
  await page.click("#addMeal");
  await click("manualAdd");
  check((await field("Saturated fat g").inputValue()) === "4,2", "interrupted draft");
  await click("discard");
  check(await el("draftBadge").evaluate(n => !n.hidden), "missing resume badge");
  await page.reload();
  await page.click("#addMeal");
  await click("manualAdd");
  check(
    (await el("entryName").inputValue()) === "Lunch" &&
      (await page.getByLabel("Reference unit").inputValue()) === "ml" &&
      (await field("Nutrition per").inputValue()) === "250" &&
      (await field("Calories kcal").inputValue()) === "430" &&
      (await field("Saturated fat g").inputValue()) === "4,2" &&
      (await field("Free sugar (est.) g").inputValue()) === "0" &&
      (await el("mealDay").inputValue()) === day &&
      (await el("mealTime").inputValue()) === "11:32",
    "lost draft data",
  );
  check(
    await page.evaluate(async () => {
      const { data } = await (await import("./diary.mjs")).snapshot();
      return !data.meals.length && !data.foods.length;
    }),
    "draft written to diary",
  );
  await page.evaluate(() => {
    window.confirm = () => false;
  });
  await click("discardDraft");
  check(await el("review").isVisible(), "ignored cancelled discard");
  await click("log");
  await page.locator("#entries button").first().waitFor();
  check(await el("draftBadge").evaluate(n => n.hidden), "logged draft kept");
  await page.click("#addMeal");
  await click("manualAdd");
  check((await el("entryName").inputValue()) === "", "old name");
  await field("Calories kcal").fill("170");
  await click("discard");
  await page.click("#addMeal");
  await click("manualAdd");
  await page.evaluate(() => {
    window.confirm = () => true;
  });
  await click("discardDraft");
  await page.click("#addMeal");
  await click("manualAdd");
  check((await field("Calories kcal").inputValue()) === "", "discard failed");
  await el("entryName").fill("Only save");
  await field("Calories kcal").fill("200");
  await click("saveFood");
  await el("saveNote").filter({ hasText: "Saved to library" }).waitFor();
  await click("discard");
  check(await el("draftBadge").evaluate(n => n.hidden), "saved draft kept");
  return { passed: true };
}
