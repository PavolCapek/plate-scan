async (page) => {
  const context = await page
    .context()
    .browser()
    .newContext({
      hasTouch: true,
      isMobile: true,
      viewport: { width: 375, height: 812 },
    });
  const mobile = await context.newPage();
  const errors = [];
  mobile.on("pageerror", (error) => errors.push(String(error)));
  mobile.setDefaultTimeout(4500);
  const check = (v, why) => {
    if (!v) throw Error(why);
  };
  const button = (name) => mobile.getByRole("button", { name, exact: true });
  const field = (name) => mobile.getByRole("textbox", { name, exact: true });
  const tap = (name) => button(name).tap();
  async function replace(name, before, after) {
    const input = field(name);
    await input.tap();
    await input.evaluate(
      (el) => new Promise((resolve) => requestAnimationFrame(() => resolve())),
    );
    check(
      await input.evaluate(
        (el, v) =>
          el.value === v &&
          el.selectionStart === 0 &&
          el.selectionEnd === v.length,
        before,
      ),
      "select all " + name,
    );
    await mobile.keyboard.type(after);
    check((await input.inputValue()) === after, "replace " + name);
  }
  try {
    await mobile.goto(page.url());
    await tap("Lunch plate");
    await replace("Grilled chicken g", "180", "140");
    await replace("Cooked rice g", "200", "75");
    await tap("Revert Grilled chicken");
    check(
      (await field("Grilled chicken g").inputValue()) === "180" &&
        (await field("Cooked rice g").inputValue()) === "75",
      "independent reverts",
    );
    await tap("Adjust total");
    await replace("Food only g", "355", "300");
    await tap("Apply weight");
    await tap("Revert total");
    check(
      (await field("Cooked rice g").inputValue()) === "75",
      "preserve previous manual weight",
    );
    await tap("New scan");
    await tap("Cheese label");
    await tap("Full pack");
    await tap("Revert Consumed");
    check((await field("Consumed g").inputValue()) === "100", "revert pack");
    await tap("Edit values");
    await replace("Protein g", "25", "19");
    await tap("Revert Protein");
    check((await field("Protein g").inputValue()) === "25", "nutrient revert");
    await tap("New scan");
    await tap("Food library");
    await mobile.locator("#addFood").tap();
    await replace("Nutrition per", "100", "30");
    await tap("Revert Nutrition per");
    check(
      (await field("Nutrition per").inputValue()) === "100",
      "reference revert",
    );
    await field("Calories kcal").fill("100");
    await tap("Revert Calories");
    check(
      (await field("Calories kcal").inputValue()) === "",
      "restore empty value",
    );
    check(!errors.length, JSON.stringify(errors));
    return { passed: true, errors };
  } finally {
    await context.close();
  }
}
