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
    const { data } = await diary.snapshot(),
      after = structuredClone(data);
    for (const m of after.meals) {
      m.values.saturated = 1;
      m.food.values.saturated = 1;
    }
    const bytes = await encryptCorrections(
      prepareCorrections(device, data, after),
      key,
    );
    const edited = data.meals.find((m) => m.id === "edited");
    await diary.saveMeal({ ...edited, when: "2026-12-24T12:00" });
    await diary.removeMeal("removed");
    await diary.saveMeal({ ...edited, id: "new" });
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
  return page.evaluate(async (device) => {
    const d = await import("./diary.mjs");
    const receipt = await d.lastCorrection(device);
    const list = await d.listMeals();
    if (
      receipt.applied !== 1 ||
      receipt.skipped !== 2 ||
      list.length !== 3 ||
      list.some((m) => m.values.saturated !== (m.id === "unchanged" ? 1 : null))
    )
      throw Error("unsafe merge");
    return { passed: true, receipt };
  }, values);
}
