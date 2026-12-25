async (page) => {
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const check = (v, why) => {
    if (!v) throw Error(why);
  };
  const el = (id) => page.locator("#" + id);
  const click = (id) => el(id).click();
  const field = (name) => page.getByRole("textbox", { name, exact: true });
  const shown = async (id, text) =>
    el(id).getByText(text, { exact: true }).first().waitFor();
  const noOverflow = async () =>
    check(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "horizontal overflow",
    );
  const count = async (n) =>
    check(
      (await el("entries").locator("button").count()) === n,
      "unexpected diary count",
    );
  const choose = async (name) =>
    el("libraryList").getByText(name, { exact: true }).click();
  await page.setViewportSize({ width: 320, height: 680 });
  await click("products");
  await click("addFood");
  await el("entryName").fill("Vanilla whey");
  await field("Calories kcal").fill("390");
  await field("Protein g").fill("80");
  await field("Total sugar g").fill("0");
  await field("Free sugar (est.) g").fill("1");
  check(await el("saveFood").isDisabled(), "free sugar exceeds total");
  await field("Free sugar (est.) g").fill("0");
  await field("Nutrition per").fill("0");
  check(await el("saveFood").isDisabled(), "zero basis");
  await field("Nutrition per").fill("100");
  await field("Usual portion g").fill("30");
  await noOverflow();
  await click("saveFood");
  await shown("libraryList", "Vanilla whey");
  await click("back");
  await page.getByText("No meals yet").waitFor();
  await page.reload();
  await click("products");
  await choose("Vanilla whey");
  check((await field("Consumed g").inputValue()) === "30", "usual scoop size");
  await shown("amounts", "117 kcal");
  await shown("amounts", "24 g");
  await click("log");
  await shown("daily", "117 kcal");
  await count(1);
  await click("back");
  await click("products");
  await click("addFood");
  await el("entryName").fill("Cocoa bar");
  await page.getByLabel("Reference unit").selectOption("bar");
  check((await field("Nutrition per").inputValue()) === "1", "default bar");
  await field("Calories kcal").fill("212");
  await field("Protein g").fill("20");
  await click("saveFood");
  await shown("libraryList", "Cocoa bar");
  await noOverflow();
  await el("search").fill("COCO");
  check((await el("libraryList").locator(".listItem").count()) === 1, "search");
  await choose("Cocoa bar");
  await page.getByRole("button", { name: "½ bar", exact: true }).click();
  await shown("amounts", "106 kcal");
  await field("Consumed bar").fill("1,5");
  await shown("amounts", "318 kcal");
  await click("log");
  await shown("daily", "435 kcal");
  await count(2);
  await click("back");
  await click("products");
  await page.getByRole("button", { name: "Edit Cocoa bar" }).click();
  await el("entryName").fill("  VANILLA   whey ");
  await click("saveFood");
  await page.getByText(/already in your library/).waitFor();
  await el("entryName").fill("Mint bar");
  await field("Calories kcal").fill("200");
  await click("saveFood");
  await shown("libraryList", "Mint bar");
  await choose("Mint bar");
  await shown("amounts", "200 kcal");
  await click("discard");
  await page.getByRole("button", { name: "Edit Mint bar" }).click();
  await page.evaluate(() => {
    window.confirm = () => true;
  });
  await click("deleteMeal");
  await shown("libraryList", "Vanilla whey");
  check(
    (await el("libraryList").locator(".listItem").count()) === 1,
    "removed from library",
  );
  await click("back");
  await click("openHistory");
  await shown("daily", "435 kcal");
  await shown("entries", "Cocoa bar");
  await click("back");
  await click("manualAdd");
  await el("entryName").fill("Milk");
  await page.getByLabel("Reference unit").selectOption("ml");
  await field("Nutrition per").fill("250");
  await field("Calories kcal").fill("120");
  await click("saveFood");
  await el("saveNote")
    .getByText(/Saved to library/)
    .waitFor();
  await click("log");
  await shown("daily", "555 kcal");
  await count(3);
  await el("entries").getByText("Milk", { exact: true }).click();
  await click("deleteMeal");
  await shown("daily", "435 kcal");
  await click("prev");
  await el("entries")
    .getByText(/No meals/)
    .waitFor();
  const day = await el("day").inputValue();
  await click("back");
  await click("products");
  await choose("Milk");
  await field("Consumed ml").fill("125");
  await el("mealTime").fill("12:00");
  await click("mealPrev");
  check((await el("mealDay").inputValue()) === day, "one tap yesterday");
  check((await el("mealTime").inputValue()) === "12:00", "time preserved");
  await shown("amounts", "60 kcal");
  await click("log");
  await shown("daily", "60 kcal");
  check((await el("day").inputValue()) === day, "backdated library entry");
  await noOverflow();
  await click("today");
  await shown("daily", "435 kcal");
  check(!errors.length, JSON.stringify(errors));
  return { passed: true, errors };
}
