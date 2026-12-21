async (page) => {
  page.setDefaultTimeout(4500);
  const click = (id) => page.locator("#" + id).click();
  const check = (v, why) => {
    if (!v) throw Error(why);
  };
  const theme = () => page.locator("html").getAttribute("data-theme");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.locator('html[data-theme="dark"]').waitFor({ state: "attached" });
  const checkPalette = async (background, accent) => {
    const colors = await page.evaluate(() => [
      getComputedStyle(document.documentElement).backgroundColor,
      getComputedStyle(document.getElementById("take")).backgroundColor,
      document.querySelector('meta[name="theme-color"]').content,
    ]);
    check(colors[0] === background && colors[1] === accent, "Ink colors");
    check(
      colors[2] === ((await theme()) === "dark" ? "#141519" : "#f9fafb"),
      "browser theme",
    );
  };
  await checkPalette("rgb(20, 21, 25)", "rgb(215, 223, 236)");
  await click("manualAdd");
  await page.locator("#entryName").fill("Test meal");
  for (const input of await page
    .locator("#portion .numberRow:not(.reference) input")
    .all())
    await input.fill("120");
  await page.locator("#entryName").blur();
  const sizes = [];
  for (const [width, height] of [
    [390, 844],
    [375, 667],
    [320, 640],
    [393, 720],
  ]) {
    await page.setViewportSize({ width, height });
    const size = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.scrollHeight,
      document.querySelector("#log").getBoundingClientRect().bottom,
    ]);
    sizes.push(size);
    if (width === 375)
      await page.screenshot({
        path:
          "output/playwright/manual-" +
          page.context().browser().browserType().name() +
          ".png",
      });
    check(size[0] <= width && size[1] <= height, JSON.stringify(sizes));
  }
  await click("back");
  await click("openHistory");
  check(
    !(await page
      .locator("#history .actions,#otherDays,#pastLibrary,#pastAdd")
      .count()),
    "removed history actions",
  );
  await click("back");
  await click("setup");
  await page.locator("#appearance").selectOption("light");
  await page.reload();
  check((await theme()) === "light", "override after reload");
  await checkPalette("rgb(249, 250, 251)", "rgb(32, 38, 51)");
  await click("setup");
  await page.locator("#appearance").selectOption("system");
  check((await theme()) === "dark", "follow system");
  await page.emulateMedia({ colorScheme: "light" });
  await page.locator('html[data-theme="light"]').waitFor({ state: "attached" });
  return { passed: true, sizes };
}
