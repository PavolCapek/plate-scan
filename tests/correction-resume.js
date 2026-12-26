async (page) => {
  return page.evaluate(async () => {
    const d = await import("./diary.mjs");
    const { passwordKey, encryptCorrections } = await import("./backup.mjs");
    const { prepareCorrections, correctionSeries, syncCorrections } =
      await import("./corrections.mjs");
    const key = await passwordKey("only synthetic test");
    const device = crypto.randomUUID();
    const values = {
      kcal: 100,
      protein: 10,
      fat: 4,
      carbs: 6,
      sugar: 2,
      fibre: null,
      saturated: 2,
    };
    const food = {
      kind: "library",
      name: "Synthetic",
      basis: 100,
      unit: "g",
      values,
    };
    await d.saveFood(food);
    await d.saveMeal({
      id: "m",
      created: 1,
      when: "2026-01-01T10:00",
      food,
      weights: [100],
      share: 1,
      values,
    });
    await d.saveCloud({ device, key, code: "x".repeat(43) });
    const { data } = await d.snapshot();
    const revised = structuredClone(data);
    revised.meals[0].food.values.fibre = 1;
    revised.meals[0].values.fibre = 1;
    revised.foods[0].food.values.fibre = 0;
    const bytes = await encryptCorrections(
      prepareCorrections(device, data, revised),
      key,
    );
    // An older client recorded this receipt without supporting library changes.
    await d.applyCorrections(
      device,
      { created: 42, applied: 0, skipped: 1 },
      await d.revision(),
      [],
      [],
    );
    const api = {
      list: async () => [{ device: correctionSeries(device), createdTime: 42 }],
      download: async () => bytes,
    };
    const sync = () => syncCorrections(api, device, key, () => true);
    const r = await sync();
    const state = await d.snapshot();
    if (
      r.foodsApplied !== 1 ||
      r.skipped !== 1 ||
      r.applied !== 0 ||
      state.data.meals[0].values.fibre !== null ||
      state.data.foods[0].food.values.fibre !== 0 ||
      (await sync()) ||
      (await d.revision()) !== state.revision
    )
      throw Error("unsafe replay");
    return { passed: true };
  });
};
