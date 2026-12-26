async (page) => {
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const check = (v, why) => {
    if (!v) throw Error(why);
  };
  const button = (n) => page.getByRole("button", { name: n, exact: true });
  const el = (id) => page.locator("#" + id);
  const click = async (n) => button(n).click({ timeout: 3000 });
  const wait = async (s) => page.locator(s).first().waitFor({ timeout: 3500 });
  const meals = () => page.locator("#entries button");
  const summary = async () => el("daily").innerText();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: () => true,
    });
    let first = true;
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async () => {
        if (first) {
          first = false;
          throw new DOMException("Dismissed", "AbortError");
        }
      },
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { readText: async () => window.testResult },
    });
  });
  await page.reload();
  const scan = async (data) => {
    await el("gallery").setInputFiles("docs/icon-512.png");
    await page.locator("#forward").click();
    await wait("#import.primary");
    check(await el("status").isHidden(), "unexpected share warning");
    const code = (await el("code").textContent()).split(" ")[1];
    await page.evaluate((x) => (window.testResult = JSON.stringify(x)), {
      ...data,
      scan: code,
    });
    await click("Import from clipboard");
  };
  check(
    !(await el("start").innerText()).match(
      /Try a sample|Lunch plate|Cheese label/,
    ),
    "sample section still present",
  );
  await scan({
    kind: "plate",
    name: "Test plate",
    items: [
      { name: "Chicken", g: 180, kcal: 297, protein: 56 },
      { name: "Rice", g: 200, kcal: 260, protein: 5.4 },
      { name: "Veg", g: 100, kcal: 45, protein: 2 },
    ],
  });
  const adjust = async (grams) => {
    await click("Adjust total");
    await page.getByRole("textbox", { name: "Food only g" }).fill(grams);
    await click("Apply weight");
  };
  await adjust("240");
  await adjust("120");
  check(
    (await el("amounts").innerText()).includes("151 kcal"),
    "corrected half",
  );
  await click("Save to library");
  await el("saveNote")
    .getByText(/Saved to library/)
    .waitFor();
  await click("Revert total");
  await click("Log meal");
  await wait("#entries button");
  check((await summary()).includes("301 kcal"), "logged adjusted full meal");
  await page.reload();
  await el("openHistory").click();
  await wait("#entries button");
  check((await meals().count()) === 1, "one saved after reload");
  await meals().first().click();
  await adjust("120");
  await click("Save changes");
  await wait("#entries button");
  check(
    (await meals().count()) === 1 && (await summary()).includes("151 kcal"),
    "edit in place",
  );
  await click("Back");
  await scan({
    kind: "label",
    name: "Test whey",
    basis: 100,
    unit: "g",
    kcal: 390,
    protein: 80,
    sugar: 0,
  });
  check(await el("log").isDisabled(), "label without pack needs amount");
  await page.getByRole("textbox", { name: "Consumed g" }).fill("30");
  await click("Log meal");
  await wait("#entries button");
  check(
    (await meals().count()) === 2 && (await summary()).includes("268 kcal"),
    "two entries",
  );
  await el("entries").getByText("Test whey").click();
  check(
    (await page.getByRole("textbox", { name: "Consumed g" }).inputValue()) ===
      "30",
    "logged amount restored",
  );
  await click("Save changes");
  await wait("#entries button");
  await click("Back");
  await click("Food library");
  await wait("#libraryList button");
  check(
    (await page.locator("#libraryList .listItem").count()) === 1 &&
      !(await el("libraryList").innerText()).includes("Test whey"),
    "logging or editing a label added it to the library",
  );
  await click("Back");
  await el("openHistory").click();
  await el("entries").getByText("Test whey").click();
  await click("Save to library");
  await el("saveNote")
    .getByText(/Saved to library/)
    .waitFor();
  await click("Cancel");
  await wait("#entries button");
  await click("Back");
  await click("Food library");
  await wait("#libraryList button");
  await el("libraryList").getByText("Test plate").click();
  check(
    (await page.getByRole("textbox", { name: "Consumed g" }).inputValue()) ===
      "120",
    "plate basis uses amount eaten",
  );
  await page.getByRole("textbox", { name: "Consumed g" }).fill("240");
  check(
    (await el("amounts").innerText()).includes("301 kcal"),
    "reusing corrected plate",
  );
  await page.evaluate(() => {
    window.confirm = () => true;
  });
  await click("Cancel");
  await el("libraryList").getByText("Test whey").click();
  await page.getByRole("textbox", { name: "Consumed g" }).fill("40");
  await el("mealDay").fill("2025-11-30");
  await el("mealTime").fill("23:15");
  await click("Log meal");
  await wait("#entries button");
  check((await summary()).includes("156 kcal"), "reuse recalculates");
  await click("Next day");
  await wait("#entries p");
  check((await el("day").inputValue()) === "2025-12-01", "month boundary");
  await click("Previous day");
  await wait("#entries button");
  check((await summary()).includes("32 g"), "earlier protein");
  await meals().first().click();
  await el("mealNext").click();
  await el("log").click();
  await wait("#entries button");
  check((await el("day").inputValue()) === "2025-12-01", "moved to Monday");
  check(
    (await meals().first().innerText()).includes("23:15"),
    "kept meal time",
  );
  await el("weekView").click();
  await el("daily").filter({ hasText: "156 kcal" }).waitFor();
  await click("Previous week");
  await el("daysLogged").filter({ hasText: "0 of 7 days logged" }).waitFor();
  check(await el("weekGuide").isHidden(), "stale week explanation");
  check(!(await summary()).trim(), "previous week still includes meal");
  await click("Next week");
  await el("daily").filter({ hasText: "156 kcal" }).waitFor();
  await el("dayView").click();
  await wait("#entries button");
  await click("Previous day");
  await wait("#entries p");
  await click("Next day");
  await wait("#entries button");
  await meals().first().click();
  await page.evaluate(() => {
    window.confirm = () => true;
  });
  await click("Delete entry");
  await wait("#entries p");
  await click("Today");
  await wait("#entries button");
  check((await summary()).includes("268 kcal"), "other day not changed");
  await click("Back");
  await click("Manual entry");
  await el("entryName").fill("Milk");
  await page.getByRole("textbox", { name: "Calories kcal" }).fill("120");
  await click("Log meal");
  await wait("#entries button");
  check(
    (await meals().count()) === 3 && (await summary()).includes("388 kcal"),
    "manual log",
  );
  await page.setViewportSize({ width: 320, height: 680 });
  check(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "history overflow",
  );
  check(!errors.length, JSON.stringify(errors));
  return { passed: true, errors, summary: await summary() };
};
