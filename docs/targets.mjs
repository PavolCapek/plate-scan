import { shiftDay } from "./diary.mjs";

// Health Canada, Dietary reference intakes, adults 19+ (see README).
// Each activity row gives the intercept and coefficients for years, cm, kg.
// Usual activity already includes workouts.
const equations = {
  male: {
    inactive: [753.07, -10.83, 6.5, 14.1],
    light: [581.47, -10.83, 8.3, 14.94],
    active: [1004.82, -10.83, 6.52, 15.91],
    very: [-517.88, -10.83, 15.61, 19.11],
  },
  female: {
    inactive: [584.9, -7.01, 5.72, 11.71],
    light: [575.77, -7.01, 6.6, 12.14],
    active: [710.25, -7.01, 6.54, 12.34],
    very: [511.83, -7.01, 9.07, 12.56],
  },
};

// App defaults: grams of protein per kg and starting fat share of energy.
const trainingSplits = {
  none: [1, 0.3],
  strength: [1.4, 0.3],
  endurance: [1.2, 0.25],
  mixed: [1.3, 0.275],
};

export function nutrientTargets(kcal, weight, training, muscleGain = false) {
  const split = trainingSplits[training];
  if (!Array.isArray(split)) throw Error("Choose a training type.");
  const [perKg, preferredFat] = split;
  const protein = weight * (muscleGain ? 1.6 : perKg);
  const available = kcal - 4 * protein;
  // Intersect fat's 20–35% range with the energy left after 45–60% carbs.
  const minFat = Math.max(0.2 * kcal, available - 0.6 * kcal);
  const maxFat = Math.min(0.35 * kcal, available - 0.45 * kcal);
  if (minFat > maxFat)
    throw Error(
      "These amounts don’t fit a balanced split. Check your measurements and goal.",
    );
  const fatKcal = Math.max(minFat, Math.min(maxFat, preferredFat * kcal));
  return {
    kcal,
    protein,
    carbs: (available - fatKcal) / 4,
    fat: fatKcal / 9,
    fibre: 25,
    saturated: kcal / 90,
  };
}

export function recommendations(profile, { legacy = false } = {}) {
  const { sex, age, height, weight, activity, training, goal, pace } = profile;
  if (!Number.isInteger(age) || age < 19 || age > 120)
    throw Error("Targets are for adults 19 and over. Check your age.");
  if (!Number.isFinite(height) || height < 80 || height > 260)
    throw Error("Check your height in centimetres.");
  if (!Number.isFinite(weight) || weight < 20 || weight > 500)
    throw Error("Check your weight in kilograms.");
  const row = equations[sex]?.[activity];
  if (!Array.isArray(row)) throw Error("Choose sex and usual activity.");
  if (!["lose", "maintain", "gain"].includes(goal))
    throw Error("Choose a weight goal.");
  if (goal !== "maintain" && !["gradual", "moderate"].includes(pace))
    throw Error("Choose a pace.");
  if (goal === "lose" && weight / (height / 100) ** 2 < 18.5)
    throw Error(
      "Weight loss targets are unavailable at this low weight for your height.",
    );
  const [base, years, cm, kg] = row;
  const maintenance = base + years * age + cm * height + kg * weight;
  const muscleGain = !legacy && training === "strength" && goal === "gain";
  const moderate = pace === "moderate";
  const [fraction, cap] = muscleGain
    ? moderate ? [0.1, 300] : [0.05, 150]
    : moderate ? [0.2, 500] : [0.1, 300];
  const step = Math.min(maintenance * fraction, cap);
  const kcal =
    maintenance + (goal === "maintain" ? 0 : goal === "gain" ? step : -step);
  if (Math.round(kcal) <= 1200)
    throw Error(
      "The estimate is too low for automatic targets. Check your profile or ask a dietitian.",
    );
  return {
    maintenance,
    muscleGain,
    targets: nutrientTargets(kcal, weight, training, muscleGain),
  };
}

export function weekDates(day) {
  const monday = shiftDay(day, -((new Date(day + "T12:00").getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => shiftDay(monday, i));
}

export function targetsFor(record, dates) {
  if (!record) return null;
  const changes = Object.keys(record.changes).sort().reverse();
  const totals = {};
  for (const date of dates) {
    const from = changes.find((day) => day <= date);
    const targets = from ? record.changes[from] : record.baseline;
    for (const [key, n] of Object.entries(targets))
      totals[key] = (totals[key] ?? 0) + n;
  }
  return totals;
}
