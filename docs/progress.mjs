import { fields, quantity } from "./nutrition.mjs";
import { dayTotals, saveTargets } from "./diary.mjs";
import { recommendations } from "./targets.mjs";

// EU adult food-label reference intake, separate from the free sugar limit.
const dailySugarReference = 90;
const $ = (id) => document.getElementById(id);
function element(tag, text, cls) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
const number = (n, decimals = 0) =>
  n.toLocaleString("en-GB", { maximumFractionDigits: decimals });

// Use complete logged energy for weekly shares, even in a short week.
export function energyShare(values, partial, key) {
  if (
    !(values.kcal > 0) ||
    values[key] == null ||
    partial.includes("kcal") ||
    partial.includes(key)
  )
    return null;
  return (values[key] * (key === "saturated" ? 9 : 4) * 100) / values.kcal;
}

export function limitRow(card, key, values, partial, targets, weekly) {
  const sugar = key === "freeSugar";
  const grams = values[key];
  const known = grams != null && !partial.includes(key);
  const share = energyShare(values, partial, key);
  // Dated saturated-fat targets are already summed for the selected period.
  const limit = sugar ? targets?.kcal / 40 : targets?.saturated;
  const group = element("div", null, "limitGroup");
  const row = element("div", null, "between");
  const amount = element("span");
  const text = grams == null ? "—" : number(grams, 1) + (known ? "" : "*");
  amount.append(element("b", text));
  if (limit > 0) amount.append(" / " + number(limit, 1) + " g limit");
  else if (grams != null) amount.append(" g");
  row.append(element("span", fields[key]), amount);
  group.append(row);

  // Keep the track visible for missing data and show known subtotals for partial logs.
  const fraction = limit > 0
    ? grams == null ? null : grams / limit
    : share == null ? null : share / 10;
  const track = element("div", null, "track limit" + (sugar ? " sugar" : ""));
  track.setAttribute("aria-hidden", "true");
  if (fraction != null) {
    const fill = element("div");
    fill.style.width = Math.min(100, fraction * 100) + "%";
    track.append(fill);
  }
  group.append(track);
  if (limit > 0 && grams - limit > 1e-9) {
    const excess = grams - limit;
    const over = excess < 0.05
      ? known ? "<0.1 g over" : "Over"
      : (known ? "" : "At least ") + number(excess, 1) + " g over";
    group.append(
      element(
        "small",
        over + (weekly ? " weekly limit" : " daily limit"),
        "limitExcess",
      ),
    );
  }
  if (weekly) {
    const detail =
      share == null
        ? "Share unavailable"
        : number(share, 1) + "% of logged calories";
    group.append(
      element(
        "small",
        detail + (sugar ? " · 5% ideal, <10% limit" : " · 10% limit"),
        "limitGuide",
      ),
    );
  } else if (sugar) {
    group.append(
      element(
        "small",
        "5% ideal · " +
          number(limit / 2, 1) +
          " g / 10% limit · " +
          number(limit, 1) +
          " g",
        "limitGuide",
      ),
    );
  }
  card.append(group);
}

export function progressCard(rows, targets, weekly) {
  const { values, partial } = dayTotals(rows);
  const card = element("div", null, "panel progressCard");
  const macros = element("div", null, "macros");
  const extra = element("details");
  extra.append(element("summary", "Fibre, sugars & saturated fat"));
  if (!weekly) card.classList.add("dayProgress");
  let section = card;
  for (const key of [
    "kcal",
    "protein",
    "carbs",
    "fat",
    "fibre",
    "saturated",
    "freeSugar",
    "sugar",
  ]) {
    if (!weekly && key === "protein") {
      card.append(macros);
      section = macros;
    }
    if (!weekly && key === "fibre") {
      card.append(extra);
      section = extra;
    }
    if (key === "saturated" || key === "freeSugar") {
      limitRow(section, key, values, partial, targets, weekly);
      continue;
    }
    const n = values[key],
      goal = key === "sugar" ? dailySugarReference * (weekly ? 7 : 1) : targets[key];
    const energy = key === "kcal";
    const label = fields[key];
    const line = element("div", null, "between");
    const amount = element("span");
    const decimals = energy ? 0 : 1;
    const value =
      n === null
        ? "—"
        : number(n, decimals) + (partial.includes(key) ? "*" : "");
    amount.append(element("b", value));
    if (goal != null) amount.append(" / " + number(goal, decimals));
    amount.append(energy ? " kcal" : " g");
    if (key === "sugar") amount.append(" reference");
    if (energy) {
      line.append(amount);
      if (!weekly && n !== null && !partial.includes(key)) {
        const left = Math.round(goal) - Math.round(n);
        line.append(
          element(
            "small",
            left === 0
              ? "On target"
              : number(Math.abs(left)) + (left < 0 ? " over" : " left"),
          ),
        );
      }
    } else line.append(element("span", label), amount);
    const parent = section === macros ? element("div") : section;
    if (section === macros) macros.append(parent);
    parent.append(line);
    if (goal == null) continue;
    const track = element("div", null, "track");
    track.setAttribute("aria-hidden", "true");
    if (n !== null) {
      const fill = element("div");
      fill.style.width = Math.min(100, (n / goal) * 100) + "%";
      track.append(fill);
    }
    parent.append(track);
  }
  if (extra.querySelector(".limitExcess")) extra.open = true;
  if (partial.length)
    card.append(
      element("small", "* Partial total. Only known amounts are included."),
    );
  if (!rows.length)
    card.append(
      element(
        "small",
        weekly ? "No meals logged this week." : "No meals logged.",
      ),
    );
  else if (Object.values(values).includes(null))
    card.append(element("small", "— Value unavailable."));
  return card;
}

const shortDate = (date, year) =>
  new Date(date + "T12:00").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: year ? "numeric" : undefined,
  });

export function renderWeek(dates, groups, selected, today, openDay, hasTargets) {
  const days = dates.map((date) => {
    const rows = groups.get(date) ?? [];
    const { values, partial } = dayTotals(rows);
    return {
      date,
      logged: rows.length > 0,
      kcal: values.kcal,
      partial: partial.includes("kcal"),
    };
  });
  const count = days.filter((d) => d.logged).length;
  $("daysLogged").textContent = count + " of 7 days logged";
  $("weekGuide").hidden = !count;
  $("weekGuide").textContent = hasTargets
    ? "Nutrient bars use full-week targets. Percentages use only logged calories."
    : "Saturated fat and free sugar bars show their share of logged calories against a 10% limit.";
  const peak = Math.max(1, ...days.map((d) => d.kcal ?? 0));
  const chart = $("weekChart");
  chart.replaceChildren();
  const notes = new Set(["Daily kcal"]);
  days.forEach(({ date, logged, kcal, partial }, i) => {
    const label = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i];
    let text, description;
    if (!logged && date > today) {
      text = "·";
      description = "Upcoming";
      notes.add("· Upcoming");
    } else if (!logged) {
      text = "—";
      description = "No entries";
      notes.add("— No entries");
    } else if (kcal == null) {
      text = "?";
      description = "Unknown calories";
      notes.add("? Unknown calories");
    } else {
      text = Math.round(kcal) + (partial ? "*" : "");
      description =
        number(kcal) + " kcal" + (partial ? " recorded, partial" : "");
      if (partial) notes.add("* Partial");
    }
    const button = element("button");
    button.setAttribute(
      "aria-label",
      label + " " + shortDate(date, true) + ", " + description,
    );
    if (date === selected) button.setAttribute("aria-current", "date");
    const bar = element("span", null, "column");
    bar.style.height = (kcal > 0 ? Math.max(2, (kcal / peak) * 72) : 0) + "px";
    button.append(element("span", text), bar, element("strong", label));
    button.onclick = () => openDay(date);
    chart.append(button);
  });
  $("chartKey").textContent = [...notes].join("   ");
}

const hints = {
  inactive: "Everyday tasks and short walks, mostly sitting.",
  light: "Everyday tasks plus regular brisk walking.",
  active: "A physical job or substantial daily exercise.",
  very: "Sustained hard physical work or intensive daily training.",
};

export function editProfile(record, onSaved) {
  const dialog = $("profileDialog"),
    form = $("profileForm"),
    controls = form.elements;
  const preview = $("targetPreview");
  const save = $("saveProfile"),
    cancel = $("cancelProfile");
  form.reset();
  for (const [key, value] of Object.entries(record?.profile ?? {}))
    if (value != null) controls.namedItem(key).value = value;
  $("profileTitle").textContent = record ? "Edit profile" : "Set up targets";
  $("effectiveDate").textContent = record
    ? "Changes apply from today. Earlier targets stay the same."
    : "Your first targets will also apply to past meals.";
  function refresh() {
    save.disabled = true;
    const maintain = controls.goal.value === "maintain";
    $("paceField").hidden = maintain;
    controls.pace.disabled = maintain;
    const hint =
      hints[controls.activity.value] ??
      "Include work, travel and workouts in your usual activity.";
    $("activityHint").textContent =
      hint + " Choose None for occasional exercise.";
    preview.replaceChildren();
    if (!form.checkValidity()) return;
    const profile = {
      age: quantity(controls.age.value),
      sex: controls.sex.value,
      height: quantity(controls.height.value),
      weight: quantity(controls.weight.value),
      activity: controls.activity.value,
      training: controls.training.value,
      goal: controls.goal.value,
      pace: maintain ? null : controls.pace.value,
    };
    try {
      const { maintenance, targets, muscleGain } = recommendations(profile);
      preview.append(
        element("h2", "Daily targets"),
        element(
          "small",
          "Estimated maintenance · " + number(maintenance) + " kcal",
        ),
      );
      if (muscleGain)
        preview.append(
          element(
            "small",
            "Muscle gain · +" +
              number(targets.kcal - maintenance) +
              " kcal/day · 1.6 g protein/kg",
          ),
        );
      for (const [key, value] of Object.entries(targets)) {
        const row = element("div", null, "between");
        const amount =
          key === "kcal" ? number(value) + " kcal" : number(value, 1) + " g";
        row.append(
          element("span", fields[key]),
          element(
            "b",
            amount +
              (key === "saturated"
                ? " limit"
                : key === "fibre"
                  ? " minimum"
                  : ""),
          ),
        );
        preview.append(row);
      }
      preview.append(
        element(
          "small",
          "Free sugar · 5% ideal (" +
            number(targets.kcal / 80, 1) +
            " g), below 10% (" +
            number(targets.kcal / 40, 1) +
            " g). Total sugar · " + dailySugarReference + " g EU reference.",
        ),
      );
      save.disabled = false;
      return { profile, targets };
    } catch (error) {
      preview.append(element("p", error.message));
    }
  }
  let saving = false;
  form.oninput = form.onchange = refresh;
  cancel.onclick = () => dialog.close();
  dialog.oncancel = (event) => {
    if (saving) event.preventDefault();
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const result = refresh();
    if (!result) return;
    saving = true;
    form.inert = true;
    try {
      await saveTargets(result.profile, result.targets);
      dialog.close();
      onSaved();
    } catch {
      preview.replaceChildren(
        element(
          "p",
          "Couldn’t save targets. Check device storage and try again.",
        ),
      );
    } finally {
      saving = false;
      form.inert = false;
    }
  };
  refresh();
  dialog.showModal();
  dialog.scrollTop = 0;
}
