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
  async function scan(data) {
    await mobile.locator("#gallery").setInputFiles("docs/icon-512.png");
    await mobile.locator("#forward").click();
    await mobile.locator("#import.primary").waitFor();
    const scan = (await mobile.locator("#code").textContent()).split(" ")[1];
    await mobile.evaluate(
      (result) => {
        window.scanResult = JSON.stringify(result);
      },
      { ...data, scan },
    );
    await tap("Import from clipboard");
  }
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
    await mobile.addInitScript(() => {
      Object.defineProperty(navigator, "canShare", { value: () => true });
      Object.defineProperty(navigator, "share", { value: async () => {} });
      Object.defineProperty(navigator, "clipboard", {
        value: { readText: async () => window.scanResult },
      });
    });
    await mobile.goto(page.url());
    await scan({
      kind: "plate",
      items: [
        { name: "Grilled chicken", g: 180, kcal: 297 },
        { name: "Cooked rice", g: 200, kcal: 260 },
        { name: "Vegetables", g: 100, kcal: 45 },
      ],
    });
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
    mobile.once("dialog", (dialog) => dialog.dismiss());
    await tap("Back");
    check(
      (await field("Cooked rice g").inputValue()) === "75",
      "protected edits",
    );
    mobile.once("dialog", (dialog) => dialog.accept());
    await tap("New scan");
    await scan({
      kind: "label",
      basis: 100,
      unit: "g",
      pack: 80,
      kcal: 356,
      protein: 25,
    });
    const log = button("Log meal");
    check(
      (await log.isDisabled()) &&
        (await field("Consumed g").inputValue()) === "",
      "unconfirmed portion",
    );
    await tap("½ pack 40 g");
    check(
      (await field("Consumed g").inputValue()) === "40" &&
        (await log.isEnabled()),
      "half pack",
    );
    await tap("Full pack 80 g");
    check(
      (await field("Consumed g").inputValue()) === "80" &&
        (await mobile.getByText("285 kcal").isVisible()),
      "full pack",
    );
    await tap("Revert Consumed");
    check(
      (await field("Consumed g").inputValue()) === "" &&
        (await log.isDisabled()),
      "revert pack",
    );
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
};
