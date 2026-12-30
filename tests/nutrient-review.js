async (page) => {
  page.setDefaultTimeout(5000);
  await page.setViewportSize({ width: 320, height: 640 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const el = (id) => page.locator("#" + id);
  const check = (v, why) => { if (!v) throw Error(why); };
  const field = (name) => page.getByRole("textbox", { name, exact: true });
  const checkText = (id, hasText) => el(id).filter({ hasText }).waitFor();
  await page.evaluate(async () => {
    const { saveTargets } = await import("./diary.mjs");
    await saveTargets({}, {
      kcal: 2000, protein: 100, carbs: 250, fat: 66, fibre: 25, saturated: 20,
    });
    Object.defineProperty(navigator, "canShare", { value: () => true });
    Object.defineProperty(navigator, "share", {
      value: async ({ text }) => { window.scan = text.slice(5, 11); },
    });
    Object.defineProperty(navigator, "clipboard", {
      value: { readText: async () => JSON.stringify({
        scan: window.scan, kind: "plate", name: "Lunch",
        items: [
          { name: "Rice", g: 100, kcal: 130, protein: 3, fat: 1, carbs: 28,
            fibre: 1, sugar: 0, freeSugar: 0 },
          { name: "Cake", g: 200, kcal: 750, protein: 8, fat: 21, carbs: 51,
            fibre: 0, saturated: 22.5, sugar: 52, freeSugar: 53 },
        ],
      }) },
    });
  });
  await page.click("#addMeal");
  await el("describe").click();
  await el("description").fill("Rice and cake");
  await el("submitDescription").click();
  await page.waitForSelector("#import.primary");
  await el("import").click();
  await checkText("nutritionChecks", "Missing saturated fat");
  await checkText("nutritionChecks", "Saturated fat exceeds total fat");
  await checkText("nutritionChecks", "Total sugar exceeds carbs");
  await checkText("nutritionChecks", "Free sugar can’t exceed total sugar");
  check(await el("log").isDisabled(), "invalid free sugar accepted");
  await page.getByRole("button", { name: "Review values for Cake" }).click();
  const free = field("Free sugar (est.) g");
  check((await free.inputValue()) === "53", "invalid import silently lost");
  await free.fill("51.5");
  check(await el("log").isEnabled(), "advisory checks blocked logging");
  await checkText("amounts", "22.5 g *");
  await field("Rice g").fill("0");
  check(!(await el("amounts").innerText()).includes("*"), "excluded ingredient");
  check(!(await el("nutritionChecks").innerText()).includes("Rice"), "zero portion flagged");
  await field("Rice g").fill("100");
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "overflow");
  await el("log").click();
  await checkText("daily", "22.5* / 20 g limit");
  await checkText("daily", "At least 2.5 g over daily limit");
  await checkText("daily", "1.5 g over daily limit");
  await el("weekView").click();
  await checkText("daily", "22.5* / 140 g limit");
  await checkText("daily", "Share unavailable");
  await checkText("daysLogged", "1 of 7 days logged");
  await el("dayView").click();
  await page.locator("#entries button").first().click();
  await page.getByRole("button", { name: "Review values for Rice" }).click();
  const saturated = field("Saturated fat g");
  check(await saturated.evaluate((input) => document.activeElement === input), "wrong field");
  await saturated.fill("0");
  check(!(await el("amounts").innerText()).includes("*"), "explicit zero treated as missing");
  await el("log").click();
  await checkText("daily", "22.5 / 20 g limit");
  check(!(await el("daily").innerText()).includes("At least"), "partial after correction");
  await page.click("#addMeal");
  await el("manualAdd").click();
  await field("Fat g").fill("0");
  await field("Saturated fat g").fill("2");
  await checkText("nutritionChecks", "Saturated fat exceeds total fat");
  await field("Fat g").fill("2");
  check(await el("nutritionChecks").isHidden(), "stale warning");
  check(!errors.length, JSON.stringify(errors));
  return { passed: true };
}
