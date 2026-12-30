async (page) => {
  page.setDefaultTimeout(5000);
  const el = (id) => page.locator("#" + id);
  const field = (name) => page.locator('#profileForm [name="' + name + '"]');
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (msg) => {
    if (
      msg.type() === "error" &&
      msg.text().includes("Content Security Policy")
    )
      errors.push(msg.text());
  });
  page.on("request", (r) => {
    if (r.method() !== "GET" || r.url().includes("?")) errors.push(r.url());
  });
  const check = (v, why) => {
    if (!v) throw Error(why);
  };
  const summary = async (text) =>
    el("daily").filter({ hasText: text }).waitFor();
  const fit = async () =>
    check(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          ![
            ...document.querySelectorAll(
              "dialog[open], #weekChart, .progressCard",
            ),
          ].some((el) => el.scrollWidth > el.clientWidth + 1),
      ),
      "mobile overflow",
    );
  const browser = page.context().browser().browserType().name();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 11, 17, 12));
  await page.evaluate(async () => {
    const { saveMeal } = await import("./diary.mjs");
    const rows = [
      [14, 2100, 95, 260, 75, 25, 42, 19],
      [15, 2400, 112, 300, 85, 27, 65, 21],
      [16, 2740, 123, 340, 98, 28, 58, 31],
      [17, 470, 26, 60, 14, 7, 10, 5],
      [17, 720, 39, 95, 20, 10, 14, 6],
      [17, 355, 15, 40, 15, 4, 13, 3],
      [11, null, 18, null, null, null, null, null],
      [10, 0, 0, null, null, null, null, null],
      [10, null, 2, null, null, null, null, null],
    ];
    for (const [
      i,
      [date, kcal, protein, carbs, fat, fibre, sugar, saturated],
    ] of rows.entries()) {
      const values = { kcal, protein, carbs, fat, fibre, sugar, saturated };
      if (date === 17) values.freeSugar = 4;
      const name =
        [
          "Rice bowl",
          "Pasta",
          "Roast chicken",
          "Oats and berries",
          "Chicken and rice",
          "Vegetable wrap",
        ][i] ?? "Snack";
      await saveMeal({
        id: String(i),
        created: i,
        food: { kind: "manual", name, basis: 1, values },
        when: "2026-12-" + date + "T" + (10 + i) + ":00",
        weights: [1],
        share: 1,
        values,
      });
    }
  });
  await el("dayView").click();
  await summary("1545 kcal");
  check(
    (await el("daily").innerText()).includes("Free sugar (est.)"),
    "estimate label",
  );
  await el("weekView").click();
  await summary("8785 kcal");
  await summary("8.7% of logged calories");
  const fat = page
    .locator("#daily .limitGroup")
    .filter({ hasText: "Saturated fat" });
  check(
    await fat.evaluate(
      (group) =>
        group.querySelector("b").getBoundingClientRect().bottom <
        group.querySelector(".track").getBoundingClientRect().top,
    ),
    "weekly bar overlaps grams",
  );
  await el("setup").click();
  await el("editProfile").click();
  await field("sex").selectOption("male");
  await field("age").fill("18");
  await field("height").fill("180");
  await field("weight").fill("80,0");
  await field("activity").selectOption("inactive");
  await field("training").selectOption("strength");
  check(await el("paceField").isHidden(), "maintenance pace");
  await field("goal").selectOption("lose");
  await field("pace").selectOption("gradual");
  check(await el("saveProfile").isDisabled(), "eligibility");
  await field("eligible").check();
  check(
    (await el("targetPreview").innerText()).includes("19 and over"),
    "age limit",
  );
  await field("age").fill("35");
  await field("goal").selectOption("gain");
  await el("targetPreview")
    .filter({ hasText: "Muscle gain · +134 kcal/day" })
    .waitFor();
  await field("pace").selectOption("moderate");
  await el("targetPreview")
    .filter({ hasText: "Muscle gain · +267 kcal/day" })
    .waitFor();
  await field("pace").selectOption("gradual");
  await el("targetPreview").filter({ hasText: "128 g" }).waitFor();
  await fit();
  await field("goal").selectOption("lose");
  await el("targetPreview").filter({ hasText: "2,405 kcal" }).waitFor();
  await fit();
  await el("saveProfile").click();
  await summary("16,834 kcal");
  await summary("630 g reference");
  check(await el("daily").locator(".track").count() === 8, "weekly tracks");
  check(await el("daily").locator(".track.sugar div").count() === 1, "partial free sugar");
  check(await el("weekly").isVisible(), "lost Week");
  check((await el("daysLogged").innerText()) === "4 of 7 days logged", "coverage");
  await el("weekGuide").filter({ hasText: "full-week targets" }).waitFor();
  await el("weekGuide").filter({ hasText: "only logged calories" }).waitFor();
  check((await page.locator("#weekChart button").count()) === 7, "seven days");
  check(
    await page
      .locator("#weekChart .column")
      .first()
      .evaluate((n) => n.offsetHeight > 20),
    "chart bars",
  );
  await page.locator("#weekChart button").nth(3).click();
  await summary("860 left");
  await page.locator("#daily summary").click();
  await summary("90 g reference");
  check(await el("daily").locator(".track").count() === 8, "daily tracks");
  const width = await el("daily").locator(".track.sugar div").evaluate(n => parseFloat(n.style.width));
  check(Math.abs(width - 100 * 12 / 60.1) < 0.01, "free sugar scale");
  await summary("5% ideal · 30.1 g / 10% limit · 60.1 g");
  check(
    (await page.locator(".track.sugar div").count()) === 1,
    "free sugar estimate",
  );
  check(
    (await el("daily").innerText()).includes("80 / 112 g"),
    "training protein",
  );
  check(
    await page
      .locator(".track div")
      .first()
      .evaluate((n) => n.offsetWidth > 50),
    "progress bars",
  );
  await el("setup").click();
  await el("editProfile").click();
  await field("weight").fill("90");
  await el("cancelProfile").click();
  await el("editProfile").click();
  await field("weight").waitFor();
  check((await field("weight").inputValue()) === "80", "cancel");
  await field("goal").selectOption("maintain");
  await field("eligible").check();
  await el("saveProfile").click();
  await summary("2,672 kcal");
  await el("prev").click();
  await summary("335 over");
  await summary("31 / 26.7 g limit");
  await summary("4.3 g over daily limit");
  await page.locator("#entries button").first().click();
  await page.getByRole("textbox", { name: "Calories kcal" }).fill("2500");
  await el("log").click();
  await summary("2,500 / 2,405 kcal");
  await summary("95 over");
  await el("weekView").click();
  await summary("8,545 / 17,903 kcal");
  await summary("85 / 198.9 g limit");
  check(!(await el("daily").locator(".limitExcess").count()), "weekly limit");
  await summary("9% of logged calories");
  await summary("12* / 447.6 g limit");
  await summary("Share unavailable");
  await page.setViewportSize({ width: 320, height: 680 });
  await fit();
  await el("prev").click();
  await summary("0* / 16,834 kcal");
  check(
    (await el("chartKey").innerText()).includes("Unknown calories"),
    "unknown, zero and no entries",
  );
  await page.locator("#weekChart button").first().click();
  await summary("No meals logged");
  await el("weekView").click();
  await el("thisWeek").click();
  await summary("17,903 kcal");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.context().setOffline(true);
  try {
    await page.reload();
    await el("dayView").click();
    await summary("2,672 kcal");
    await el("weekView").click();
    await summary("17,903 kcal");
    await el("setup").click();
    await el("editProfile").click();
    await fit();
    await el("cancelProfile").click();
  } finally {
    await page.context().setOffline(false);
  }
  check(!errors.length, JSON.stringify(errors));
  return { passed: true, browser };
}
