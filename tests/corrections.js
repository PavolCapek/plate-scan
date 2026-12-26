async (page) => {
  page.setDefaultTimeout(8000);
  const values = await page.evaluate(async () => {
    const diary = await import("./diary.mjs");
    const { passwordKey, encryptCorrections } = await import("./backup.mjs");
    const { prepareCorrections, correctionSeries } =
      await import("./corrections.mjs");
    const device = crypto.randomUUID(),
      key = await passwordKey("only synthetic test");
    const v = {
      kcal: 100,
      carbs: 20,
      protein: 2,
      fat: 2,
      fibre: 1,
      saturated: null,
      sugar: 2,
    };
    for (const id of ["unchanged", "edited", "removed"])
      await diary.saveMeal({
        id,
        when: "2026-12-24T11:00",
        created: 10,
        weights: [1],
        share: 1,
        values: v,
        food: { kind: "manual", name: id, basis: 1, values: v },
      });
    for (const name of ["same", "changed", "deleted"])
      await diary.saveFood({
        kind: "library",
        name,
        unit: "g",
        basis: 100,
        values: v,
      });
    const { data } = await diary.snapshot(),
      after = structuredClone(data);
    for (const m of after.meals) {
      m.values.saturated = 1;
      m.food.values.saturated = 1;
    }
    for (const row of after.foods) row.food.values.freeSugar = 0;
    const bytes = await encryptCorrections(
      prepareCorrections(device, data, after),
      key,
    );
    const edited = data.meals.find((m) => m.id === "edited");
    await diary.saveMeal({ ...edited, when: "2026-12-24T12:00" });
    await diary.removeMeal("removed");
    await diary.saveMeal({ ...edited, id: "new" });
    await diary.removeFood("deleted");
    const changed = data.foods.find((row) => row.key === "changed").food;
    await diary.saveFood({ ...changed, basis: 125 }, "changed");
    const revision = await diary.revision();
    await diary.saveCloud({ device, key, revision, code: "X".repeat(43) });
    sessionStorage.setItem(
      "fake",
      JSON.stringify({
        device: correctionSeries(device),
        bytes: Array.from(bytes),
      }),
    );
    localStorage.setItem(
      "plate-scan-cloud-v1",
      JSON.stringify({ device, auto: true }),
    );
    return device;
  });
  await page.addInitScript(() => {
    const real = fetch;
    window.fetch = async (url, options) => {
      if (!String(url).includes("workers.dev")) return real(url, options);
      const fake = JSON.parse(sessionStorage.getItem("fake"));
      if (options.method !== "GET") return new Response(null, { status: 503 });
      if (url.endsWith("/copies"))
        return Response.json([
          {
            device: fake.device,
            createdTime: 12,
            id: "test",
            size: fake.bytes.length,
          },
        ]);
      return new Response(new Uint8Array(fake.bytes));
    };
  });
  await page.reload();
  await page.waitForFunction(() =>
    document
      .querySelector("#correctionReport")
      .textContent.includes("1 meal updated"),
  );
  await page.click("#setup");
  await page.click("#openBackup");
  await page.click("#checkCorrections");
  await page
    .locator("#correctionStatus")
    .filter({ hasText: "No new corrections" })
    .waitFor();
  if (
    !(await page.locator("#correctionReport").innerText()).includes(
      "1 saved food updated",
    )
  )
    throw Error("Manual check cleared the last receipt");
  return page.evaluate(async (device) => {
    const d = await import("./diary.mjs");
    const receipt = await d.lastCorrection(device);
    const list = await d.listMeals();
    const foods = await d.listFoods();
    if (
      foods.length !== 2 ||
      foods.find((row) => row.key === "same").food.values.freeSugar !== 0 ||
      foods.find((row) => row.key === "changed").food.values.freeSugar != null
    )
      throw Error("unsafe library merge");
    if (
      receipt.applied !== 1 ||
      receipt.foodsApplied !== 1 ||
      receipt.skipped !== 4 ||
      list.length !== 3 ||
      list.some((m) => m.values.saturated !== (m.id === "unchanged" ? 1 : null))
    )
      throw Error("unsafe merge");
    return { passed: true, receipt };
  }, values);
};
