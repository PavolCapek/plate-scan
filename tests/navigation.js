async (page) => {
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const el = (id) => page.locator("#" + id);
  const click = (id) => el(id).click();
  const check = (v, why) => {
    if (!v) throw Error(why);
  };
  const date = () => el("day").inputValue();
  const active = (id) => page.locator("#" + id + '[aria-current="page"]').waitFor();
  const swipe = async (x1, x2) => {
    await page.mouse.move(x1, 200);
    await page.mouse.down();
    await page.mouse.move(x2, 200, { steps: 6 });
    await page.mouse.up();
  };
  const fits = async () => check(await page.evaluate(() => {
    const dock = document.querySelector("#tabs").getBoundingClientRect();
    return document.documentElement.scrollWidth <= innerWidth &&
      dock.bottom <= innerHeight && dock.bottom > innerHeight - 55 &&
      [...document.querySelectorAll("#tabs button, #periodBar button:not([hidden])")]
        .every((b) => b.offsetWidth >= 44 && b.offsetHeight >= 44);
  }), "dock overflow or small tap targets");
  await page.setViewportSize({ width: 320, height: 640 });
  await page.clock.setFixedTime(new Date(2027, 0, 1, 13));
  await page.reload();
  await active("dayView");
  check(await date() === "2027-01-01", "home must be today");
  await fits();
  await swipe(75, 235);
  check(await date() === "2026-12-31", "day swipe");
  await click("weekView");
  await active("weekView");
  await fits();
  await swipe(75, 235);
  check(await date() === "2026-12-24", "week swipe");
  await swipe(235, 75);
  await page.locator("#weekChart button").nth(3).click();
  check(await date() === "2026-12-31", "chart date");
  await active("dayView");
  await click("addMeal");
  check(await el("logToday").getAttribute("aria-pressed") === "true", "default date");
  await click("logSelected");
  await click("manualAdd");
  check(await el("mealDay").inputValue() === "2026-12-31", "historical entry");
  check(await el("navigation").isHidden(), "tabs still active in editor");
  await el("entryName").fill("Test meal");
  await page.getByRole("textbox", { name: "Calories kcal" }).fill("180");
  await click("log");
  await page.locator("#entries button").click();
  await click("discard");
  check(await date() === "2026-12-31", "lost date on cancel");
  await click("addMeal");
  await click("manualAdd");
  check(await el("mealDay").inputValue() === "2027-01-01", "historical selection leaked");
  await click("discard");
  await click("dayView");
  check(await date() === "2027-01-01", "reselect Diary");
  for (const id of ["dayView", "weekView", "products", "setup"]) {
    await click(id);
    await click("addMeal");
    await el("start").waitFor();
    await click("addMeal");
    await active(id);
  }
  await click("addMeal");
  await click("products");
  await active("products");
  await click("addMeal");
  await page.keyboard.press("Escape");
  await active("products");
  await click("dayView");
  await click("prev");
  await click("addMeal");
  await click("logSelected");
  await el("gallery").evaluate((input) => {
    input.addEventListener("click", (e) => {
      e.preventDefault();
      input.dataset.requested = "true";
    });
  });
  await click("choose");
  check(await el("gallery").getAttribute("data-requested") === "true", "gallery activation");
  await el("gallery").setInputFiles("docs/icon-512.png");
  await el("send").waitFor();
  await page.locator("#send .reset").click();
  await active("dayView");
  check(await date() === "2026-12-31", "lost date after gallery");
  check(!errors.length, errors.join(", "));
  return { passed: true };
}
