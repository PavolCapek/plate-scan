async (page) => {
  const versions = [];
  for (const version of [1, 2, 3]) {
    const context = await page.context().browser().newContext();
    try {
      const diary = await context.newPage();
      diary.setDefaultTimeout(5000);
      // Seed an isolated origin before any app JS opens the database.
      await diary.goto(page.url() + "prompt.txt");
      const original = await diary.evaluate(async (version) => {
        const values = {
          kcal: 340,
          protein: 24,
          carbs: 2,
          fat: 26,
          fibre: null,
          sugar: 0,
          saturated: 10,
        };
        const food = {
          kind: "label",
          name: "Gouda",
          unit: "g",
          basis: 100,
          values,
        };
        const meal = {
          id: "test",
          when: "2026-01-01T10:00",
          created: 42,
          food,
          weights: [100],
          share: 1,
          values,
        };
        const library = {
          key: "gouda",
          food: { ...food, kind: "library", usual: 35 },
        };
        const targets = {
          profile: { weight: 80 },
          baseline: { kcal: 2672 },
          changes: { "2026-02-01": { kcal: 2400 } },
        };
        await new Promise((resolve, reject) => {
          const open = indexedDB.open("plate-scan-diary", version);
          open.onupgradeneeded = () => {
            open.result.createObjectStore("meals", { keyPath: "id" }).put(meal);
            if (version >= 2) {
              const foods = open.result.createObjectStore("foods", {
                keyPath: "key",
              });
              foods.put(library);
              for (const key of ["bread", "eggs", "milk"])
                foods.put({
                  key,
                  food: { ...library.food, name: key },
                  auto: true,
                });
            }
            if (version === 3)
              open.result.createObjectStore("targets").put(targets, "current");
          };
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            open.result.close();
            resolve();
          };
        });
        return { meal, library, targets };
      }, version);
      await diary.goto(page.url());
      const result = await diary.evaluate(async () => {
        const { listMeals, listFoods, loadTargets, saveTargets } =
          await import("./diary.mjs");
        const { recommendations, targetsFor } = await import("./targets.mjs");
        const previous = await loadTargets();
        const profile = {
          age: 35,
          sex: "male",
          height: 180,
          weight: 80,
          goal: "maintain",
          activity: "inactive",
          training: "none",
        };
        if (!previous)
          await saveTargets(
            profile,
            recommendations(profile).targets,
            "2026-02-01",
          );
        const record = await loadTargets();
        return {
          previous,
          meals: await listMeals(),
          foods: await listFoods(),
          baseline: targetsFor(record, ["2026-01-01"]).kcal,
        };
      });
      if (
        JSON.stringify(result.meals) !== JSON.stringify([original.meal]) ||
        Math.round(result.baseline) !== 2672
      )
        throw Error("changed meal or missing baseline");
      const saved = version === 1 ? [] : [original.library];
      if (JSON.stringify(result.foods) !== JSON.stringify(saved))
        throw Error("migration must keep only explicit library saves");
      if (
        JSON.stringify(result.previous) !==
        JSON.stringify(version === 3 ? original.targets : undefined)
      )
        throw Error("profile or target history changed during upgrade");
      await diary.locator("#openHistory").click();
      await diary.locator("#day").fill("2026-01-01");
      await diary.locator("#day").dispatchEvent("change");
      await diary
        .locator("#daily")
        .filter({ hasText: "340 / 2,672 kcal" })
        .waitFor();
      versions.push(version);
    } finally {
      await context.close();
    }
  }
  return { passed: true, versions };
}
