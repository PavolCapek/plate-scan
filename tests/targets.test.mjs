import { test } from "node:test";
import assert from "node:assert/strict";
import {
  recommendations,
  nutrientTargets,
  targetsFor,
  weekDates,
} from "../docs/targets.mjs";
import { withTargets } from "../docs/diary.mjs";

const base = {
  age: 35,
  height: 180,
  weight: 80,
  sex: "male",
  goal: "maintain",
  training: "none",
  activity: "inactive",
  pace: null,
};
const estimate = (options) => recommendations({ ...base, ...options });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + " != " + b);

test("adult maintenance uses the eight activity equations and includes exercise once", () => {
  for (const [sex, expected] of Object.entries({
    male: [2672.02, 2891.62, 3072.17, 3441.67],
    female: [2305.95, 2489.62, 2629.3, 2903.88],
  })) {
    ["inactive", "light", "active", "very"].forEach((activity, i) => {
      const { maintenance, targets } = estimate({ sex, activity });
      close(maintenance, expected[i]);
      close(targets.kcal, maintenance);
      close(
        estimate({ sex, activity, training: "strength" }).targets.kcal,
        maintenance,
      );
    });
  }
});
test("pace applies both percentage adjustments and both caps to gain and loss", () => {
  for (const [goal, direction] of [
    ["lose", -1],
    ["gain", 1],
  ]) {
    for (const [pace, pct, cap] of [
      ["gradual", 0.1, 300],
      ["moderate", 0.2, 500],
    ]) {
      close(
        estimate({ goal, pace, sex: "female" }).targets.kcal,
        2305.95 * (1 + direction * pct),
      );
      close(
        estimate({ goal, pace, activity: "very" }).targets.kcal,
        3441.67 + direction * cap,
      );
    }
  }
});
test("training splits keep unrounded calories and distinguish minimum, limit and total sugar", () => {
  for (const [training, protein, carbs, fat] of [
    ["none", 80, 340, 80],
    ["strength", 112, 308, 80],
    ["endurance", 96, 354, 600 / 9],
    ["mixed", 104, 331, 660 / 9],
  ]) {
    const t = nutrientTargets(2400, 80, training);
    close(t.protein, protein);
    close(t.carbs, carbs);
    close(t.fat, fat);
    close(4 * (t.carbs + t.protein) + 9 * t.fat, t.kcal);
    close(t.saturated, 240 / 9);
    assert.equal(t.fibre, 25);
    assert.ok(!("sugar" in t));
  }
});
test("rebalance fat within the agreed ranges or withhold an infeasible split", () => {
  close(nutrientTargets(2000, 100, "strength").carbs, 225);
  close(nutrientTargets(3000, 60, "none").carbs, 450);
  assert.throws(() => nutrientTargets(1500, 120, "strength"), /split/);
});
test("invalid inputs, underweight loss and very low estimates are rejected", () => {
  for (const input of [
    { age: 18 },
    { age: 19.1 },
    { sex: "" },
    { weight: NaN },
    { height: Infinity },
    { training: "" },
    { activity: "invalid" },
    { pace: null, goal: "gain" },
    { goal: "unknown" },
  ])
    assert.throws(() => estimate(input));
  assert.doesNotThrow(() => estimate({ age: 19 }));
  assert.throws(
    () => estimate({ goal: "lose", pace: "moderate", weight: 55 }),
    /low weight/,
  );
  assert.throws(
    () =>
      estimate({
        goal: "lose",
        pace: "moderate",
        sex: "female",
        age: 80,
        height: 150,
        weight: 45,
      }),
    /too low/,
  );
});
test("weeks begin on local Monday including year and DST boundaries", () => {
  const days = weekDates("2026-01-01");
  assert.equal(days[0], "2025-12-29");
  assert.equal(days[6], "2026-01-04");
  assert.deepEqual(weekDates(days[6]), days);
  assert.equal(weekDates("2026-03-29")[0], "2026-03-23");
  assert.equal(weekDates("2026-10-25")[6], "2026-10-25");
});
test("initial targets cover earlier meals, same-day edits keep the baseline, weeks sum dated targets", () => {
  const days = weekDates("2026-01-01");
  assert.equal(targetsFor(undefined, days), null);
  const initial = withTargets(null, base, days[0], {
    kcal: 2300,
    protein: 100,
  });
  const edited = withTargets(initial, { ...base, weight: 79 }, days[0], {
    kcal: 2200,
    protein: 95,
  });
  const latest = withTargets(edited, { ...base, weight: 78 }, days[3], {
    kcal: 2000,
    protein: 90,
  });
  assert.equal(targetsFor(latest, ["2025-01-01"]).kcal, 2300);
  assert.equal(targetsFor(latest, [days[2]]).kcal, 2200);
  assert.deepEqual(targetsFor(latest, days), { kcal: 14600, protein: 645 });
  assert.equal(targetsFor(latest, ["2027-01-01"]).kcal, 2000);
  assert.equal(latest.profile.weight, 78);
  assert.equal(Object.keys(latest.changes).length, 2);
});

test("strength gain adjusts protein and both surplus percentages and caps", () => {
  for (const [pace, pct, cap] of [
    ["gradual", 0.05, 150],
    ["moderate", 0.1, 300],
  ]) {
    for (const activity of ["inactive", "very"]) {
      const { maintenance, targets: t } = estimate({
        training: "strength", goal: "gain", activity, pace,
      });
      close(t.kcal - maintenance, activity === "very" ? cap : maintenance * pct);
      close(t.protein, 128);
      close(4 * (t.protein + t.carbs) + 9 * t.fat, t.kcal);
    }
  }
});
