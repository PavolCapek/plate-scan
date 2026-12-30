import {
  fields,
  keys,
  quantity,
  parseScan,
  portionSummary,
  completeValues,
} from "./nutrition.mjs";

import {
  dayTotals,
  eaten,
  localTime,
  listMeals,
  loadTargets,
  libraryFood,
  listFoods,
  foodKey,
  saveFood,
  removeFood,
  portionTotals,
  removeMeal,
  rescale,
  saveMeal,
  shiftDay,
} from "./diary.mjs";
import { setupShortcut } from "./shortcut.mjs";
import { waitForResult } from "./results.mjs";
import { setupBackups } from "./backup-ui.mjs";
import { setupUpdates } from "./updates.mjs";
import { targetsFor, weekDates } from "./targets.mjs";
import {
  editProfile,
  limitRow,
  progressCard,
  renderWeek,
} from "./progress.mjs";

// WebKit can allow pinch gestures despite the viewport scale limits.
document.addEventListener("gesturestart", (event) => event.preventDefault(), {
  passive: false,
});

const $ = (id) => document.getElementById(id);
const make = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const pretty = (n) => String(Math.round(n * 100) / 100);
const appearance = $("appearance");
const systemDark = matchMedia("(prefers-color-scheme: dark)");
function applyAppearance() {
  const dark =
    appearance.value === "dark" ||
    (appearance.value === "system" && systemDark.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(
    document.documentElement,
  )
    .getPropertyValue("--bg")
    .trim();
}
try {
  const saved = localStorage.getItem("plate-scan-appearance");
  if (["light", "dark"].includes(saved)) appearance.value = saved;
} catch {}
appearance.onchange = () => {
  applyAppearance();
  try {
    localStorage.setItem("plate-scan-appearance", appearance.value);
  } catch {}
};
systemDark.addEventListener("change", applyAppearance);
applyAppearance();

let pending;
let screen = "history";
let returnScreen = "history";
let selectedLogDay = null;
const addSheet = $("start");
const tabs = $("tabs");

function selectLogDay(day) {
  selectedLogDay = day;
  $("logToday").setAttribute("aria-pressed", String(!day));
  $("logSelected").setAttribute("aria-pressed", String(Boolean(day)));
}
function logTime() {
  const now = localTime();
  return selectedLogDay ? selectedLogDay + now.slice(10) : now;
}
function closeAdd() {
  if (!addSheet.open) return;
  $("navigation").append(tabs);
  $("addMeal").setAttribute("aria-label", "Add meal");
  addSheet.close();
}
function openAdd() {
  const day = $("day").value;
  $("addDates").hidden = screen !== "history" || day === today();
  $("logSelected").textContent = dateLabel(day);
  selectLogDay(null);
  $("addMeal").setAttribute("aria-label", "Close menu");
  addSheet.append(tabs);
  addSheet.showModal();
}
$("addMeal").onclick = () => addSheet.open ? closeAdd() : openAdd();
$("logToday").onclick = () => selectLogDay(null);
$("logSelected").onclick = () => selectLogDay($("day").value);
addSheet.oncancel = (event) => {
  event.preventDefault();
  closeAdd();
};
addSheet.onclick = (event) => {
  if (event.target !== addSheet) return;
  const rect = addSheet.getBoundingClientRect();
  if (event.clientY < rect.top || event.clientX < rect.left || event.clientX > rect.right)
    closeAdd();
};

function message(text = "") {
  $("status").textContent = text;
  $("status").hidden = !text;
  if (text) window.scrollTo(0, 0);
}
function show(next) {
  if (screen === "viewfinder") stopCamera();
  message();
  $(screen).hidden = true;
  screen = next;
  closeAdd();
  if (next === "viewfinder") $("shutter").before($("photoNote"));
  else $("noteSlot").append($("photoNote"));
  const home = next === "history";
  const active = home ? ($("weekly").hidden ? "dayView" : "weekView")
    : next === "library" ? "products" : next === "settings" ? "setup" : null;
  $("navigation").hidden = !active;
  $("scanHelp").hidden = next !== "send" && next !== "viewfinder";
  $("periodBar").hidden = !home;
  if (active) {
    returnScreen = next;
    selectLogDay(null);
    for (const button of tabs.children) {
      if (button.id === active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    }
  }
  $(screen).hidden = false;
  window.scrollTo(0, 0);
}
function clearScan() {
  pending?.stopWaiting?.();
  pending = null;
  $("photoNote").value = "";
  $("description").value = "";
  if ($("photo").src) URL.revokeObjectURL($("photo").src);
  $("photo").removeAttribute("src");
  $("paste").value = "";
  $("manual").hidden = true;
}
// Only unfinished manual entries belong in this tab, never in the diary.
const draftKey = "plate-scan-manual-draft";
let draft = null;
try {
  const stored = JSON.parse(sessionStorage.getItem(draftKey));
  if (
    stored?.fields &&
    [
      stored.name,
      stored.day,
      stored.time,
      stored.unit,
      stored.fields.basis,
      ...keys.map((k) => stored.fields[k]),
    ].every((v) => typeof v === "string")
  )
    draft = stored;
} catch {}
function keepDraft(value) {
  draft = value;
  $("draftBadge").hidden = !draft;
  try {
    if (draft) sessionStorage.setItem(draftKey, JSON.stringify(draft));
    else sessionStorage.removeItem(draftKey);
  } catch {} // Keep the in-memory copy when session storage is unavailable.
}
$("draftBadge").hidden = !draft;
let saveOpenDraft;
window.addEventListener("pagehide", () => saveOpenDraft?.());
let writing = false;
function clearReview() {
  if (writing) return;
  saveOpenDraft = null;
  $("discardDraft").onclick = null;
  $("log").onclick = $("deleteMeal").onclick = null;
  $("saveFood").onclick = $("entryName").oninput = null;
  $("entryName").value = "";
  $("discard").onclick = reset;
  clearScan();
  $("portion").replaceChildren();
  $("amounts").replaceChildren();
  $("foodName").textContent = "";
  $("edit").onclick = null;
}
function reset() {
  if (writing) return;
  clearReview();
  if (returnScreen === "library") openLibrary($("search").value);
  else if (returnScreen === "settings") show("settings");
  else openDay($("day").value, !$("weekly").hidden);
}
document.querySelectorAll(".reset").forEach((button) => (button.onclick = reset));
setupShortcut($("instructions"));
$("setup").onclick = () => show("settings");
$("scanSetup").onclick = $("scanHelp").onclick = () => $("instructions").showModal();
$("editProfile").onclick = async () => {
  const ticket = ++loadId;
  try {
    const record = await loadTargets();
    if (ticket === loadId && screen === "settings" && !document.querySelector("dialog[open]"))
      editProfile(record, () => openDay($("day").value, !$("weekly").hidden));
  } catch {
    message("Couldn’t load your profile. Check that site storage is enabled.");
  }
};
document.querySelector(".close").onclick = () => $("instructions").close();
$("instructions").onclose = () => ($("copy").textContent = "Copy instructions");
fetch("prompt.txt")
  .then((r) => {
    if (!r.ok) throw Error();
    return r.text();
  })
  .then((text) => ($("prompt").value = text))
  .catch(
    () => ($("prompt").placeholder = "Reconnect and reload to get the prompt."),
  );
$("copy").onclick = async () => {
  if (!$("prompt").value) return;
  try {
    await navigator.clipboard.writeText($("prompt").value);
    $("copy").textContent = "Copied";
  } catch {
    $("prompt").focus();
    $("prompt").select();
    $("copy").textContent = "Choose Copy in the text menu";
  }
};

function scanId() {
  return String(
    100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000),
  );
}

// Keep the note and scan ID in the same JPEG, even on image-only Shortcuts.
function noteLines(context, note, width) {
  if (!note) return [];
  const lines = [];
  let line = "Meal details:";
  for (const word of note.split(/\s+/)) {
    if (context.measureText(line + " " + word).width <= width) {
      line += " " + word;
      continue;
    }
    lines.push(line);
    line = "";
    for (const char of word) {
      if (context.measureText(line + char).width > width) {
        lines.push(line);
        line = "";
      }
      line += char;
    }
  }
  return [...lines, line];
}

// Add a visible identifier because iOS can discard names and metadata on share.
function prepare(image, width, height) {
  const scale = Math.min(1, 1800 / Math.max(width, height));
  const w = Math.round(width * scale),
    h = Math.round(height * scale);
  if (w < 140 || h < 140) throw Error();
  const id = scanId();
  const canvas = document.createElement("canvas");
  const strip = Math.round(Math.max(42, w * 0.069));
  const note = $("photoNote").value.trim();
  const c = canvas.getContext("2d");
  const widthPx = note ? Math.max(w, 640) : w;
  const lineHeight = Math.round(widthPx * 0.052);
  const font = Math.round(lineHeight * 0.72) + "px sans-serif";
  c.font = font;
  const lines = noteLines(c, note, widthPx - lineHeight);
  const scanTop = h + lines.length * lineHeight;
  canvas.width = widthPx;
  canvas.height = scanTop + strip;
  c.fillStyle = "white";
  c.fillRect(0, 0, widthPx, canvas.height);
  c.drawImage(image, Math.floor((widthPx - w) / 2), 0, w, h);
  c.fillStyle = "black";
  c.font = "bold " + Math.floor(strip * 0.62) + "px monospace";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText("SCAN " + id, widthPx / 2, scanTop + strip / 2, widthPx - 10);
  c.font = font;
  lines.forEach((line, i) =>
    c.fillText(line, widthPx / 2, h + (i + 0.5) * lineHeight),
  );
  // Encode synchronously so Share runs inside the shutter tap, even in Safari.
  const base64 = canvas.toDataURL("image/jpeg", 0.92).split(",")[1];
  if (!base64) throw Error();
  const bytes = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(base64)
    : Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
  return {
    id,
    file: new File([bytes], "plate-scan.jpg", { type: "image/jpeg" }),
  };
}

const live = $("live");
let cameraRequest;
function stopCamera() {
  cameraRequest = null;
  live.srcObject?.getTracks().forEach((track) => track.stop());
  live.srcObject = null;
  $("shutter").disabled = true;
}
function cameraUnavailable() {
  stopCamera();
  $("cameraHint").textContent =
    "Camera preview unavailable. Use the system camera instead.";
}
$("take").onclick = async () => {
  if (!navigator.mediaDevices?.getUserMedia) return $("capture").click();
  show("viewfinder");
  $("cameraHint").textContent = "Starting camera…";
  const request = (cameraRequest = {});
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1920 },
        height: { ideal: 1440 },
      },
    });
    if (cameraRequest !== request) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    live.srcObject = stream;
    stream.getVideoTracks()[0].onended = () => {
      if (cameraRequest === request) cameraUnavailable();
    };
    await live.play();
    if (cameraRequest !== request) return;
    $("cameraHint").textContent =
      "Frame the plate or label, then choose Scan food Auto in Share.";
    $("shutter").disabled = false;
  } catch {
    if (cameraRequest === request) cameraUnavailable();
  }
};
$("nativeCamera").onclick = () => {
  const cameraDay = selectedLogDay;
  show(returnScreen);
  openAdd();
  selectLogDay(cameraDay);
  $("capture").click();
};
function leaveCamera() {
  if (screen === "viewfinder") reset();
}
window.addEventListener("pagehide", leaveCamera);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    saveOpenDraft?.();
    leaveCamera();
  }
});
$("shutter").onclick = () => {
  const started = Date.now();
  try {
    const prepared = prepare(live, live.videoWidth, live.videoHeight);
    readyToShare(prepared, started);
  } catch {
    $("cameraHint").textContent =
      "Couldn’t capture the frame. Try again or use the system camera.";
  }
};

async function picked(event) {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  const started = Date.now();
  $("describe").disabled = $("choose").disabled = $("take").disabled = true;
  $("photoNote").disabled = true;
  const task = (pending = {});
  closeAdd();
  document.querySelector("main").inert = $("navigation").inert = true;
  message("Preparing your photo…");
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
    if (pending !== task) return;
    readyToShare(
      prepare(image, image.naturalWidth, image.naturalHeight),
      started,
      event.target !== $("gallery"),
    );
  } catch {
    if (pending === task)
      message(
        "Choose a larger photo that your browser can open, or try a JPEG.",
      );
  } finally {
    document.querySelector("main").inert = $("navigation").inert = false;
    $("photoNote").disabled = false;
    URL.revokeObjectURL(image.src);
    if (pending === task) pending = null;
    $("describe").disabled = $("choose").disabled = $("take").disabled = false;
  }
}
$("choose").onclick = () => $("gallery").click();
$("capture").onchange = $("gallery").onchange = picked;

const description = $("description");
const picker = $("mealLibrary");
let references = [];
function updateDescription() {
  const hasText = Boolean(description.value.trim());
  $("submitDescription").disabled =
    (!hasText && !references.length) ||
    references.some((r) => !(quantity(r.amount) > 0));
  $("submitDescription").textContent =
    hasText || !references.length ? "Share description" : "Review meal";
  $("descriptionHint").textContent = references.length
    ? "Saved portions are included. Describe only additional foods."
    : "Choose Scan food Auto in Share.";
  picker.disabled = references.length >= 10;
}
function renderReferences() {
  const list = $("mealReferences");
  list.replaceChildren();
  for (const ref of references) {
    const row = make("div", null, "between savedPortion");
    const amount = make("input");
    amount.value = ref.amount;
    amount.inputMode = "decimal";
    amount.setAttribute("aria-label", ref.food.name + " " + ref.food.unit);
    selectNumberOnTap(amount);
    amount.oninput = () => {
      ref.amount = amount.value;
      updateDescription();
    };
    const remove = make("button", "×");
    remove.type = "button";
    remove.setAttribute("aria-label", "Remove " + ref.food.name);
    remove.onclick = () => {
      references = references.filter((item) => item !== ref);
      renderReferences();
    };
    row.append(
      make("span", ref.food.name),
      amount,
      make("span", ref.food.unit),
      remove,
    );
    list.append(row);
  }
  updateDescription();
}
$("describe").onclick = $("editDescription").onclick = () => {
  description.value = pending?.description || "";
  references = structuredClone(pending?.references ?? []);
  renderReferences();
  picker.hidden = true;
  closeAdd();
  $("mealDialog").showModal();
  listFoods()
    .then((foods) => {
      picker.replaceChildren(new Option("+ Add from food library", ""));
      for (const { food } of foods)
        picker.add(new Option(food.name, food.name));
      picker.hidden = !foods.length;
      picker.onchange = () => {
        const food = foods[picker.selectedIndex - 1]?.food;
        if (!food || references.length >= 10) return;
        picker.selectedIndex = 0;
        references.push({ food, amount: pretty(food.usual ?? food.basis) });
        renderReferences();
      };
    })
    .catch(() => {
      $("descriptionHint").textContent = "Couldn’t load the food library.";
    });
};
description.oninput = updateDescription;
$("cancelDescription").onclick = () => $("mealDialog").close();
function includeSaved(plate, refs) {
  if (!refs?.length) return plate;
  const items = refs.map(({ food, amount }) => ({
    name: food.name,
    g: quantity(amount),
    unit: food.unit,
    values: portionTotals(food, [amount], 1),
  }));
  return {
    ...plate,
    name: [...items.map((r) => r.name), plate.name]
      .filter(Boolean)
      .join(" + ")
      .slice(0, 100),
    items: [...items, ...plate.items],
  };
}
$("mealForm").onsubmit = (event) => {
  event.preventDefault();
  if ($("submitDescription").disabled) return;
  const text = description.value.trim();
  $("mealDialog").close();
  clearScan();
  if (!text) {
    review(includeSaved({ kind: "plate", items: [] }, references), { when: logTime() });
    return;
  }
  readyToShare({ id: scanId(), description: text, references }, Date.now());
};

function readyToShare(prepared, started, openShare = true) {
  pending = { ...prepared, started };
  const photo = !!pending.file;
  $("photo").parentElement.hidden = !photo;
  $("editDescription").hidden = photo;
  if (photo) {
    $("photoNote").value = "";
    $("photo").src = URL.createObjectURL(pending.file);
  }
  $("code").textContent = "Scan " + pending.id;
  $("forward").disabled = false;
  shareState("ready");
  show("send");
  if (openShare) shareScan(photo);
}
function shareState(state, detail) {
  const ready = state === "ready";
  const waiting = state === "waiting" || state === "retry";
  const manual = state === "manual";
  const title = ready
    ? "Share your meal"
    : waiting
      ? "Waiting for Scan food Auto…"
      : "Import your result";
  const guide =
    detail ??
    (ready
      ? "Choose Scan food Auto in the share sheet for automatic import."
      : "Review opens automatically when your result arrives.");
  if (
    !ready &&
    $("sendTitle").textContent === title &&
    $("guide").textContent === guide &&
    $("send").dataset.state === state
  )
    return;
  $("send").dataset.state = state;
  $("shareStatus").classList.toggle("waiting", waiting);
  $("sendTitle").textContent = title;
  $("guide").textContent = guide;
  $("shareLabel").textContent = ready
    ? pending.file
      ? "Share photo"
      : "Share description"
    : "Share again";
  $("forward").className = ready ? "primary" : "secondary";
  $("import").className = manual ? "primary" : "secondary";
  if (ready) $("forward").after($("import"));
  else $("forward").before($("import"));
}
$("forward").onclick = () => shareScan(false);
async function shareScan(automatic) {
  const scan = pending;
  if (!scan || scan.sharing) return;
  const payload = scan.file
    ? { files: [scan.file] }
    : { text: `SCAN ${scan.id}\n${scan.description}` };
  message();
  scan.stopWaiting?.();
  scan.stopWaiting = null;
  scan.sharing = true;
  $("forward").disabled = true;
  try {
    if (
      !navigator.share ||
      (navigator.canShare && !navigator.canShare(payload))
    ) {
      message(
        "This browser can’t share this meal. Open Plate Scan in Safari on your iPhone.",
      );
      return;
    }
    // iOS may return to the app before the native share promise settles.
    const sharing = navigator.share(payload);
    watchScan(scan);
    await sharing;
  } catch (error) {
    if (pending !== scan) return;
    // iOS can report AbortError even after Scan food has copied its reply.
    if (error.name !== "AbortError") {
      scan.stopWaiting?.();
      shareState("ready");
      if (automatic && error.name === "NotAllowedError") return;
      message("Couldn’t open Share. Try sharing again.");
      return;
    }
  } finally {
    scan.sharing = false;
    if (pending === scan) $("forward").disabled = false;
  }
  if (pending === scan && !scan.stopWaiting) watchScan(scan);
}
function watchScan(scan) {
  shareState("waiting");
  scan.stopWaiting = waitForResult(
    scan,
    (state, detail) => {
      if (pending === scan) shareState(state, detail);
    },
    (text) => {
      if (pending !== scan) return;
      receive(text, scan);
      if (pending === scan)
        shareState("manual", "Check the copied result or share again.");
    },
  );
}
function receive(text, scan) {
  if (!scan || scan !== pending) return;
  try {
    const data = parseScan(text, scan.id);
    if (scan.description && data.kind !== "plate")
      throw Error("Expected a meal estimate. Share the description again.");
    review(includeSaved(data, scan.references), {
      when: logTime(),
      seconds: Math.round((Date.now() - scan.started) / 1000),
    });
  } catch (error) {
    message(error.message);
  }
}
$("import").onclick = async () => {
  const scan = pending;
  if (!scan || scan.reading) return;
  scan.reading = true;
  try {
    const text = await navigator.clipboard.readText();
    if (!text) throw Error();
    receive(text, scan);
  } catch {
    if (pending !== scan) return;
    $("manual").hidden = false;
    $("paste").focus();
    $("paste").placeholder = "Touch and hold, then select Paste";
  } finally {
    scan.reading = false;
  }
};
// An explicit system paste (e.g. Command-V) already carries user permission.
document.addEventListener("paste", (event) => {
  if (
    screen !== "send" ||
    !pending ||
    document.querySelector("dialog[open]") ||
    event.target === $("paste")
  )
    return;
  const text = event.clipboardData?.getData("text/plain");
  if (!text) return;
  event.preventDefault();
  receive(text, pending);
});
// A manual paste is already an explicit import. Validate its scan ID as usual.
$("paste").oninput = (event) => {
  if (event.inputType === "insertFromPaste") receive($("paste").value, pending);
};
$("read").onclick = () => receive($("paste").value, pending);
function selectNumberOnTap(input) {
  // A tap can position the caret after focus, especially on iOS.
  input.onfocus = input.onclick = () => {
    const text = input.value;
    if (!text) return;
    input.setSelectionRange(0, text.length);
    requestAnimationFrame(() => {
      if (document.activeElement === input && input.value === text)
        input.setSelectionRange(0, text.length);
    });
  };
}
for (const input of document.querySelectorAll("#profileForm input[inputmode]"))
  selectNumberOnTap(input);

let nextNumberId = 0;
function numberRow(name, unit, value, callback, captionText = name) {
  const label = make("div", null, "row numberRow");
  const caption = make("label", captionText);
  const wrap = make("span", null, "unit");
  const suffix = make("span", unit);
  const input = make("input");
  input.id = caption.htmlFor = "number-" + ++nextNumberId;
  caption.id = input.id + "-label";
  suffix.id = input.id + "-unit";
  if (captionText !== name) input.setAttribute("aria-label", name);
  else input.setAttribute("aria-labelledby", caption.id + " " + suffix.id);
  input.inputMode = "decimal";
  input.autocomplete = "off";
  input.placeholder = "—";
  selectNumberOnTap(input);
  const undo = make("button", null, "revert");
  undo.setAttribute("aria-label", "Revert " + name);
  undo.innerHTML = '<svg aria-hidden="true"><use href="#undo"></use></svg>';
  const format = (n) => (n == null ? "" : pretty(n));
  function set(n, baseline = false) {
    if (baseline) value = n;
    input.value = format(n);
    undo.hidden = input.value === format(value);
  }
  set(value);
  input.oninput = () => {
    undo.hidden = input.value === format(value);
    callback(input.value);
  };
  undo.onclick = () => {
    set(value);
    // Keep unrounded weights from proportional adjustments.
    callback(value == null ? "" : String(value));
  };
  wrap.append(input, suffix);
  label.append(caption, undo, wrap);
  return { label, input, set };
}
function displayValue(key, n) {
  if (n == null) return "—";
  return key === "kcal"
    ? Math.round(n) + " kcal"
    : Math.round(n * 10) / 10 + " g";
}
function renderValues(target, values, partial = [], weekly = false) {
  target.replaceChildren();
  for (const key of keys) {
    if (weekly && (key === "saturated" || key === "freeSugar")) {
      limitRow(target, key, values, partial, null, true);
      continue;
    }
    const row = make("div", null, "row");
    row.append(
      make("span", fields[key]),
      make(
        "b",
        displayValue(key, values[key]) + (partial.includes(key) ? " *" : ""),
      ),
    );
    target.append(row);
  }
  if (partial.length)
    target.append(
      make("small", "* Partial total. Only known amounts are included.", "note"),
    );
  if (keys.some((k) => values[k] === null))
    target.append(make("small", "— means a value was unavailable.", "note"));
}

function amountText(n, unit) {
  return (
    pretty(n) + " " + unit + (n !== 1 && !["g", "ml"].includes(unit) ? "s" : "")
  );
}

function referenceRow(food, onChange) {
  const { label, input, set } = numberRow(
    "Nutrition per",
    "",
    food.basis,
    change,
    "Per",
  );
  const unit = make("select");
  unit.setAttribute("aria-label", "Reference unit");
  for (const value of ["g", "ml", "bar", "scoop", "serving"])
    unit.add(new Option(value, value));
  unit.value = food.unit ?? "serving";
  unit.onchange = () => {
    if (
      ["bar", "scoop", "serving"].includes(unit.value) &&
      input.value === "100"
    )
      set(1, true);
    change();
  };
  function change() {
    food.basis = quantity(input.value);
    food.unit = unit.value;
    onChange(food.basis);
  }
  input.dataset.field = "basis";
  label.classList.add("reference");
  const row = make("div", null, "between referenceRow");
  row.append(label, unit);
  return row;
}

const mealDay = $("mealDay");
function displayMealDay() {
  const day = mealDay.value;
  const now = today();
  $("mealDayText").textContent = !day
    ? "Pick date"
    : day === now
      ? "Today"
      : day === shiftDay(now, -1)
        ? "Yesterday"
        : new Date(day + "T12:00").toLocaleDateString("en-GB", {
            day: "numeric",
            month: "short",
            year: day.slice(0, 4) === now.slice(0, 4) ? undefined : "numeric",
          });
  $("mealPrev").disabled = day === mealDay.min;
  $("mealNext").disabled = day === mealDay.max;
}
mealDay.oninput = () => {
  displayMealDay();
  saveOpenDraft?.();
};
$("mealTime").oninput = () => saveOpenDraft?.();
mealDay.onclick = () => mealDay.showPicker?.();
for (const [id, delta] of [
  ["mealPrev", -1],
  ["mealNext", 1],
]) {
  $(id).onclick = () => {
    mealDay.value = shiftDay(mealDay.value || today(), delta);
    mealDay.oninput();
  };
}

function review(
  food,
  {
    seconds,
    entry,
    when = localTime(),
    saved = false,
    editor = false,
    original,
    back,
  } = {},
) {
  clearScan();
  const manualEntry = food.kind === "manual" && !editor && !entry;
  const newLabel = food.kind === "label" && !entry;
  $("review").classList.toggle("manualEntry", manualEntry);
  $("discardDraft").hidden = !manualEntry;
  const reusable = food.kind === "library",
    packaged = food.kind === "label" || reusable,
    plate = food.kind === "plate";
  const portion = $("portion"),
    summary = $("amounts");
  const rows = plate ? food.items : [food];
  const mixedUnits = plate && rows.some((r) => r.unit && r.unit !== "g");
  // Older plates stored the pictured weights and a separate eaten fraction.
  // Edit and save the consumed grams, applying that fraction just once.
  const weights = entry
    ? eaten(food, entry.weights, entry.share)
    : newLabel
      ? [null]
      : rows.map((r) => r.g ?? r.usual ?? r.basis);
  const controls = [],
    presets = [],
    editors = [];
  const id = entry?.id ?? crypto.randomUUID();
  const source =
    reusable || editor
      ? "Food library"
      : packaged
        ? "Nutrition label"
        : plate
          ? "Plate estimate"
          : "Manual entry";
  $("source").textContent = (entry ? "Edit · " : "") + source;
  $("foodName").textContent = editor
    ? original
      ? "Edit food"
      : "Add food"
    : food.name;
  if (food.kind === "manual") $("portion").before($("nameRow"));
  else $("timeRow").before($("nameRow"));
  $("timeRow").hidden = $("log").hidden = editor;
  if (editor || manualEntry) $("reviewBar").append($("saveFood"));
  else $("saveNote").before($("saveFood"));
  $("saveFood").hidden = saved;
  $("saveFood").className = editor ? "primary" : "secondary";
  $("saveFood").textContent = original ? "Save changes" : "Save to library";
  $("saveNote").textContent = "";
  $("deleteMeal").textContent = editor ? "Remove from library" : "Delete entry";
  $("elapsed").textContent = seconds != null ? seconds + " s to review" : "";
  $("entryName").value = manualEntry ? "" : food.name;
  const eatenAt = entry?.when ?? when;
  mealDay.value = eatenAt.slice(0, 10);
  $("mealTime").value = eatenAt.slice(11, 16);
  displayMealDay();
  $("deleteMeal").hidden = !entry && !original;
  $("log").textContent = entry ? "Save changes" : "Log meal";
  const newScan = !entry && !saved && food.kind !== "manual";
  $("discard").textContent = newScan ? "New scan" : "Cancel";
  const leave =
    back ??
    (entry
      ? () => {
          clearReview();
          openDay(entry.when.slice(0, 10));
        }
      : reset);
  $("edit").hidden = food.kind === "manual";
  $("edit").textContent = "Edit values";
  $("edit").setAttribute("aria-expanded", "false");
  $("summary").hidden = food.kind === "manual";
  $("entryName").placeholder = editor ? "e.g. Vanilla whey" : "Meal";
  portion.replaceChildren(
    make(
      "h2",
      packaged
        ? "How much did you have?"
        : plate
          ? "Amount eaten"
          : "Nutrition",
    ),
  );
  if (packaged)
    portion.append(
      make(
        "span",
        (reusable ? "Saved per " : "Label values per ") +
          amountText(food.basis, food.unit) +
          (food.pack ? " · " + food.pack + " " + food.unit + " pack" : ""),
        "note",
      ),
    );
  if (plate)
    portion.append(
      make(
        "span",
        mixedUnits
          ? "Edit the amount of each food."
          : "Edit each food or adjust the total weight.",
        "note",
      ),
    );

  const usual = editor
    ? numberRow("Usual portion", food.unit, original?.food.usual, () =>
        update(),
      )
    : null;
  if (food.kind === "manual") {
    portion.append(
      referenceRow(food, (basis) => {
        weights[0] = basis;
        if (usual) {
          const unit = usual.label.querySelector(".unit span");
          if (unit.textContent !== food.unit) usual.set(null, true);
          unit.textContent = food.unit;
          usual.label.hidden = !["g", "ml"].includes(food.unit);
        }
        update();
      }),
    );
    if (editor)
      portion.append(
        make(
          "span",
          "Enter the values for this amount. Leave unknown values blank.",
          "note",
        ),
      );
  }
  const weightText = make("span");
  let result;
  $("entryName").oninput = manualEntry
    ? update
    : () => ($("saveNote").textContent = "");
  function checkNutrition() {
    const checks = $("nutritionChecks");
    checks.replaceChildren();
    let blocked = false;
    for (const [i, row] of rows.entries()) {
      if (plate && quantity(weights[i]) === 0) continue;
      const { fat, saturated, carbs, sugar, freeSugar } = row.values;
      const issues = [];
      let field;
      if (sugar != null && freeSugar > sugar) {
        issues.push("Free sugar can’t exceed total sugar.");
        field = "freeSugar";
        blocked = true;
      }
      if (fat != null && saturated > fat) {
        issues.push("Saturated fat exceeds total fat.");
        field ??= "saturated";
      }
      if (carbs != null && sugar > carbs) {
        issues.push("Total sugar exceeds carbs.");
        field ??= "sugar";
      }
      // Manual fields are deliberately optional. A missing scan value
      // is different from an explicit zero returned for an unlisted nutrient.
      if (food.kind !== "manual") {
        const missing = keys.filter((key) => row.values[key] == null);
        if (missing.length) {
          const names = missing.map((k) => fields[k].toLowerCase());
          issues.push("Missing " + names.join(", ") + ".");
          field ??= missing[0];
        }
      }
      if (!field) continue;
      const line = make("div");
      if (plate) line.append(make("strong", row.name + " · "));
      line.append(issues.join(" "));
      if (editors.length) {
        const fix = make("button", "Review");
        fix.setAttribute("aria-label", "Review values for " + row.name);
        fix.onclick = () => {
          showEditors(true, i);
          editors[i].querySelector(`[data-field="${field}"]`).focus();
        };
        line.append(fix);
      }
      checks.append(line);
    }
    checks.hidden = !checks.childElementCount;
    return !blocked;
  }
  function update() {
    if (manualEntry) saveOpenDraft?.();
    result = null;
    $("manualHint").hidden = true;
    $("saveNote").textContent = "";
    $("log").disabled = $("saveFood").disabled = true;
    for (const { button, active } of presets)
      button.setAttribute("aria-pressed", String(active()));
    if (!checkNutrition()) {
      summary.replaceChildren();
      return;
    }
    if (newLabel && !(quantity(weights[0]) > 0)) {
      summary.replaceChildren(
        make(
          "p",
          food.pack
            ? "Choose a pack portion or enter the amount you ate."
            : "Enter the amount you ate to see your nutrition.",
        ),
      );
      return;
    }
    const totalWeight = weights.reduce((n, w) => n + quantity(w), 0);
    weightText.textContent = Number.isFinite(totalWeight)
      ? pretty(totalWeight) + " g total"
      : "Check weights";
    let calculated;
    try {
      calculated = portionSummary(food, weights);
      if (keys.every((k) => calculated.values[k] == null)) throw Error();
      result = completeValues(calculated);
    } catch {
      if (manualEntry) {
        $("manualHint").textContent = !(food.basis > 0)
          ? "Enter a positive amount in Per."
          : keys.every((k) => food.values[k] == null)
            ? "Enter at least one nutrient to log a meal."
            : "Check the nutrient values.";
        $("manualHint").hidden = false;
      }
      summary.replaceChildren(
        make(
          "p",
          food.kind === "manual"
            ? "Enter at least one nutrient value."
            : "Check your amounts and nutrient values.",
        ),
      );
      return;
    }
    $("log").disabled = $("saveFood").disabled =
      writing || Boolean(portion.querySelector(".weighed:not([hidden])"));
    if (manualEntry && !$("entryName").value.trim()) {
      $("saveFood").disabled = true;
      $("manualHint").hidden = false;
      $("manualHint").textContent = "Add a name to save to the library.";
    }
    renderValues(summary, calculated.values, calculated.partial);
    if (calculated.partial.length && !$("saveFood").hidden)
      summary.append(
        make("small", "Partial totals stay blank in the food library.", "note"),
      );
  }
  function setWeights(values) {
    values.forEach((v, i) => {
      controls[i].set(v, plate);
      weights[i] = v;
    });
    update();
  }
  if (plate || packaged)
    for (const [i, row] of rows.entries()) {
      const control = numberRow(
        packaged ? "Consumed" : row.name,
        row.unit ?? food.unit ?? "g",
        weights[i],
        (v) => {
          weights[i] = v;
          update();
        },
      );
      controls.push(control);
      portion.append(control.label);
    }
  const group = make("div", null, "pair");
  function preset(text, active, apply) {
    const button = make("button", text);
    button.onclick = apply;
    group.append(button);
    presets.push({ button, active });
  }
  if (packaged && food.pack) {
    for (const [name, ratio] of [
      ["¼ pack", 0.25],
      ["½ pack", 0.5],
      ["Full pack", 1],
    ]) {
      const size = food.pack * ratio;
      preset(
        name,
        () => quantity(weights[0]) === size,
        () => setWeights([size]),
      );
      group.lastElementChild.append(make("span", amountText(size, food.unit)));
    }
    group.classList.add("packSizes");
    portion.append(group);
  }
  if (
    reusable &&
    !food.pack &&
    ["bar", "scoop", "serving"].includes(food.unit)
  ) {
    for (const n of [0.5, 1, 2])
      preset(
        n === 0.5 ? "½ " + food.unit : amountText(n, food.unit),
        () => quantity(weights[0]) === n,
        () => setWeights([n]),
      );
    portion.append(group);
  }
  if (plate && !mixedUnits) {
    const line = make("div", null, "between weightLine");
    const change = make("button", "Adjust total");
    const form = make("div", null, "weighed");
    const input = numberRow("Food only", "g", null, update);
    const apply = make("button", "Apply weight");
    const restore = make("button", "Reset estimates");
    const revertTotal = make("button", "Revert total");
    revertTotal.hidden = true;
    const choices = make("div", null, "between");
    choices.append(apply, restore);
    form.append(
      input.label,
      make(
        "span",
        "Enter the weight you ate, excluding the dish. Each food scales proportionally.",
        "note",
      ),
      choices,
    );
    form.hidden = true;
    let previous;
    function toggle(open) {
      form.hidden = !open;
      change.textContent = open ? "Close" : "Adjust total";
      revertTotal.hidden = open || !previous;
      if (open) {
        const total = weights.reduce((sum, n) => sum + quantity(n), 0);
        input.set(Number.isFinite(total) ? total : null, true);
        input.input.focus();
      }
      message();
      update();
    }
    change.onclick = () => toggle(form.hidden);
    function replace(values) {
      const before = weights.map(quantity);
      previous = before.every(Number.isFinite) ? before : null;
      setWeights(values);
      toggle(false);
    }
    apply.onclick = () => {
      try {
        replace(rescale(weights, input.input.value));
      } catch (error) {
        message(error.message);
      }
    };
    restore.onclick = () => replace(rows.map((r) => r.g));
    revertTotal.onclick = () => {
      setWeights(previous);
      previous = null;
      revertTotal.hidden = true;
      message();
    };
    line.append(weightText, revertTotal, change);
    portion.append(line, form);
  }
  for (const row of rows) {
    const box = make(food.kind === "manual" ? "div" : "details");
    if (food.kind !== "manual") {
      box.hidden = true;
      box.append(
        make(
          "summary",
          packaged
            ? "Values per " + amountText(food.basis, food.unit)
            : row.name + " · values per " + amountText(row.g, row.unit ?? "g"),
        ),
      );
      editors.push(box);
    }
    for (const key of keys) {
      const { label, input } = numberRow(
        fields[key],
        key === "kcal" ? "kcal" : "g",
        row.values[key],
        (v) => {
          row.values[key] = v.trim() === "" ? null : quantity(v);
          update();
        },
      );
      input.dataset.field = key;
      box.append(label);
    }
    portion.append(box);
  }
  if (usual) {
    usual.input.placeholder = "Optional";
    usual.label.hidden = !["g", "ml"].includes(food.unit);
    usual.label.classList.add("usual");
    portion.append(usual.label);
  }
  function showEditors(expand, index = 0) {
    for (const editor of editors) editor.hidden = !expand;
    $("edit").setAttribute("aria-expanded", String(expand));
    $("edit").textContent = expand ? "Done" : "Edit values";
    if (expand) {
      editors[index].open = true;
      editors[index].scrollIntoView({ block: "start" });
    }
  }
  $("edit").onclick = () => showEditors(editors[0].hidden);
  async function storeFood(deleting) {
    if (writing || screen !== "review" || (!deleting && $("saveFood").disabled))
      return;
    if (
      deleting &&
      (!original ||
        !confirm(
          "Remove this food from your library? Logged meals will stay in history.",
        ))
    )
      return;
    const name = $("entryName").value.trim();
    if (!deleting && !name) {
      message("Give this food a name to save it.");
      $("entryName").focus();
      return;
    }
    let item;
    if (!deleting) {
      try {
        item = libraryFood({ food: { ...food, name }, weights, share: 1 });
        if (original && original.food.unit === item.unit) {
          item.pack = original.food.pack;
        }
        if (usual && !usual.label.hidden && usual.input.value.trim()) {
          item.usual = quantity(usual.input.value);
          if (!(item.usual > 0))
            throw Error("Enter a positive usual portion or leave it blank.");
        }
      } catch (error) {
        message(error.message);
        return;
      }
    }
    message();
    writing = true;
    $("review").inert = true;
    try {
      if (deleting) await removeFood(original.key);
      else {
        try {
          await saveFood(item, original?.key);
        } catch (error) {
          if (error.name !== "ConstraintError") throw error;
          if (original) {
            message(
              "This name is already in your library. Choose another name.",
            );
            return;
          }
          if (
            !confirm(
              "Replace “" +
                name +
                "” in your library? Logged meals will stay unchanged.",
            )
          )
            return;
          await saveFood(item, foodKey(name));
        }
      }
    } catch {
      message(
        "Couldn’t update your library. Check available storage and try again.",
      );
      return;
    } finally {
      writing = false;
      $("review").inert = false;
    }
    if (editor) back();
    else {
      if (!entry) baseline = reviewState();
      if (manualEntry) keepDraft(null);
      $("saveNote").textContent = "Saved to library. Your log hasn’t changed.";
    }
  }
  $("saveFood").onclick = () => storeFood(false);
  async function commit(deleting) {
    if (writing || (!deleting && (!result || $("log").disabled))) return;
    if (screen !== "review") return;
    if (
      deleting &&
      (!entry || !confirm("Delete this entry from your history?"))
    )
      return;
    if (
      !deleting &&
      (!mealDay.reportValidity() || !$("mealTime").reportValidity())
    )
      return;
    const date = mealDay.value + "T" + $("mealTime").value;
    const record = {
      id,
      created: entry?.created ?? Date.now(),
      when: date,
      food: { ...food, name: $("entryName").value.trim() || food.name },
      weights: weights.map(quantity),
      share: 1,
      values: result,
    };
    writing = true;
    $("reviewBar").inert = $("logControls").inert = true;
    try {
      if (deleting) await removeMeal(id);
      else await saveMeal(record);
    } catch {
      message(
        "Couldn’t save your changes on this device. Check available storage and try again.",
      );
      return;
    } finally {
      writing = false;
      $("reviewBar").inert = $("logControls").inert = false;
      update();
    }
    if (manualEntry) keepDraft(null);
    clearReview();
    await openDay((deleting ? entry.when : date).slice(0, 10));
  }
  $("log").onclick = () => commit(false);
  $("deleteMeal").onclick = () => (editor ? storeFood(true) : commit(true));
  // Compare the actual controls, including per-field undo and date changes.
  function reviewState() {
    return {
      name: $("entryName").value,
      day: mealDay.value,
      time: $("mealTime").value,
      unit: portion.querySelector("select")?.value,
      fields: Object.fromEntries(
        Array.from(
          portion.querySelectorAll("input:not(.weighed input)"),
          (input, i) => [manualEntry ? input.dataset.field : i, input.value],
        ),
      ),
    };
  }
  let baseline = reviewState();
  const changed = () =>
    JSON.stringify(reviewState()) !== JSON.stringify(baseline);
  if (manualEntry) {
    if (draft) {
      $("entryName").value = draft.name;
      mealDay.value = draft.day;
      $("mealTime").value = draft.time;
      displayMealDay();
      const unit = portion.querySelector("select");
      unit.value = draft.unit;
      unit.dispatchEvent(new Event("change"));
      portion.querySelectorAll("input").forEach((input) => {
        input.value = draft.fields[input.dataset.field];
        input.dispatchEvent(new Event("input"));
      });
    }
    saveOpenDraft = () => keepDraft(changed() ? reviewState() : null);
    $("discardDraft").onclick = () => {
      if (writing || (changed() && !confirm("Discard this manual entry?")))
        return;
      keepDraft(null);
      reset();
    };
  }
  $("discard").onclick = () => {
    if (writing) return;
    if (manualEntry) saveOpenDraft();
    else if (changed() && !confirm("Discard your unsaved changes?")) return;
    leave();
    if (newScan) openAdd();
  };
  update();
  show("review");
}

const today = () => localTime().slice(0, 10);
function dateLabel(day) {
  if (day === today()) return "Today";
  if (day === shiftDay(today(), -1)) return "Yesterday";
  return new Date(day + "T12:00").toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
function listButton(name, detail, end, action) {
  const button = make("button", null, "listItem");
  const label = make("span");
  label.append(make("strong", name), make("small", detail));
  button.append(label, make("span", end, "end"));
  button.onclick = action;
  return button;
}
function calorieText(rows) {
  const { values, partial } = dayTotals(rows);
  return (
    displayValue("kcal", values.kcal) + (partial.includes("kcal") ? " *" : "")
  );
}
function serving(entry) {
  const { food, weights, share } = entry;
  if (food.kind === "manual" && !food.unit) return "Manual entry";
  if (food.kind === "plate" && food.items.some((r) => r.unit && r.unit !== "g"))
    return food.items
      .map((row, i) => amountText(weights[i] * share, row.unit ?? "g"))
      .join(" + ");
  const total = eaten(food, weights, share).reduce((a, b) => a + b, 0);
  return amountText(total, food.unit ?? "g");
}
function manual(when) {
  review(
    {
      kind: "manual",
      name: "Meal",
      basis: 1,
      values: Object.fromEntries(keys.map((k) => [k, null])),
    },
    { when },
  );
}
$("manualAdd").onclick = () => manual(logTime());
$("today").onclick = () => openDay(today());
$("dayView").onclick = () =>
  openDay(screen === "history" && $("weekly").hidden ? today() : $("day").value);
$("weekView").onclick = () => openDay($("day").value, true);
$("thisWeek").onclick = () => openDay(today(), true);
function movePeriod(direction) {
  const week = !$("weekly").hidden;
  const day = shiftDay($("day").value, direction * (week ? 7 : 1));
  if (day.length === 10 && day >= $("day").min && day <= $("day").max)
    openDay(day, week);
}
$("prev").onclick = () => movePeriod(-1);
$("next").onclick = () => movePeriod(1);
$("day").onclick = () => $("day").showPicker?.();
$("day").onchange = () => {
  const day = $("day");
  openDay(day.validity.valid ? day.value : today(), !$("weekly").hidden);
};

// Leave vertical scrolling, pinch gestures and taps on meal rows alone.
let swipe;
$("history").onpointerdown = (event) => {
  swipe = event.isPrimary ? event : null;
};
$("history").onpointercancel = () => (swipe = null);
$("history").onpointerup = (event) => {
  const start = swipe;
  swipe = null;
  if (!start || start.pointerId !== event.pointerId) return;
  const dx = event.clientX - start.clientX;
  const dy = event.clientY - start.clientY;
  if (Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy) * 1.5)
    movePeriod(dx > 0 ? -1 : 1);
};

let loadId = 0;
let lastToday = today();
async function openDay(day, week = false) {
  const ticket = ++loadId;
  lastToday = today();
  const dates = week ? weekDates(day) : [day];
  const short = (date) => new Date(date + "T12:00").toLocaleDateString("en-GB", {
    weekday: week ? undefined : "short", day: "numeric", month: "short",
  });
  $("diaryTitle").textContent = week ? "Trends" : "Diary";
  const years = [...new Set(dates.map((date) => date.slice(0, 4)))];
  $("periodTitle").textContent = week ? years.join(" – ") : dateLabel(day);
  $("periodLabel").textContent = week
    ? short(dates[0]) + " – " + short(dates[6]) : short(day);
  $("dayDetails").hidden = week;
  $("weekly").hidden = !week;
  $("today").hidden = week;
  $("thisWeek").hidden = !week;
  $("today").disabled = day === today();
  $("thisWeek").disabled = dates.includes(today());
  $("prev").setAttribute("aria-label", week ? "Previous week" : "Previous day");
  $("next").setAttribute("aria-label", week ? "Next week" : "Next day");
  $("weekChart").replaceChildren();
  $("day").value = day;
  $("entries").replaceChildren();
  $("daily").replaceChildren();
  $("mealCount").textContent = "";
  show("history");
  try {
    const [all, record] = await Promise.all([listMeals(), loadTargets()]);
    if (ticket !== loadId || screen !== "history") return;
    const groups = new Map();
    for (const entry of all) {
      const date = entry.when.slice(0, 10);
      if (!groups.has(date)) groups.set(date, []);
      groups.get(date).push(entry);
    }
    const rows = dates.flatMap((date) => groups.get(date) ?? []);
    if (week) renderWeek(dates, groups, day, today(), openDay, Boolean(record));
    if (record) {
      $("daily").append(progressCard(rows, targetsFor(record, dates), week));
    } else if (rows.length) {
      const { values, partial } = dayTotals(rows);
      const card = make("div", null, "panel breakdown");
      renderValues(card, values, partial, week);
      $("daily").append(card);
    }
    if (week) return;
    $("mealCount").textContent = rows.length + " logged";
    if (!rows.length) {
      const empty = make("div", null, "emptyDiary");
      const bowl = make("img");
      bowl.src = "bowl.svg";
      bowl.alt = "";
      if (!record) empty.append(bowl, make("strong", "No meals yet"));
      empty.append(make("p", "Tap + to add a meal."));
      $("entries").append(empty);
    } else {
      for (const row of rows) {
        const time = row.when.slice(11, 16);
        const button = listButton(
          row.food.name,
          time + " · " + serving(row),
          calorieText([row]),
          () => review(structuredClone(row.food), { entry: row }),
        );
        const symbol = time < "11" ? "sun" : time < "15" ? "bowl"
          : time < "18" ? "apple" : "moon";
        const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        const use = document.createElementNS(icon.namespaceURI, "use");
        use.setAttribute("href", "#" + symbol);
        icon.setAttribute("aria-hidden", "true");
        icon.classList.add(symbol);
        icon.append(use);
        button.prepend(icon);
        $("entries").append(button);
      }
    }
  } catch {
    if (ticket === loadId && screen === "history")
      message("Couldn’t open your diary. Check that site storage is enabled.");
  }
}
$("products").onclick = () => openLibrary();
async function openLibrary(query = "") {
  const ticket = ++loadId;
  show("library");
  $("search").value = query;
  $("search").oninput = null;
  const list = $("libraryList");
  list.replaceChildren();
  function back(filter) {
    clearReview();
    openLibrary(filter);
  }
  function editFood(original) {
    const item = original?.food;
    review(
      {
        kind: "manual",
        name: item?.name ?? "",
        basis: item?.basis ?? 100,
        unit: item?.unit ?? "g",
        values: item
          ? { ...item.values }
          : Object.fromEntries(keys.map((k) => [k, null])),
      },
      { editor: true, original, back: () => back("") },
    );
  }
  $("addFood").onclick = () => editFood();
  try {
    const products = await listFoods();
    if (ticket !== loadId || screen !== "library") return;
    function render() {
      list.replaceChildren();
      const search = foodKey($("search").value);
      for (const product of products) {
        const { food, key } = product;
        if (!key.includes(search)) continue;
        const row = make("div", null, "libraryRow");
        const edit = make("button", "Edit");
        edit.setAttribute("aria-label", "Edit " + food.name);
        edit.onclick = () => editFood(product);
        row.append(
          listButton(
            food.name,
            "Per " + amountText(food.basis, food.unit),
            displayValue("kcal", food.values.kcal),
            () =>
              review(structuredClone(food), {
                saved: true,
                back: () => back($("search").value),
              }),
          ),
          edit,
        );
        list.append(row);
      }
      if (!list.children.length)
        list.append(
          make(
            "p",
            products.length
              ? "No matching foods."
              : "Use Add food or tap Save to library on a scan or logged meal.",
          ),
        );
    }
    $("search").oninput = render;
    render();
  } catch {
    message("Couldn’t open your food library.");
  }
}
openDay(today());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (screen === "review") displayMealDay();
  if (screen === "history" && !document.querySelector("dialog[open]") && !pending)
    openDay($("day").value === lastToday ? today() : $("day").value, !$("weekly").hidden);
});
const safeToReplace = () =>
  !pending &&
  !writing &&
  !addSheet.open &&
  !$("mealDialog").open &&
  !$("profileDialog").open &&
  screen !== "viewfinder" &&
  screen !== "send" &&
  screen !== "review";
window.addEventListener("plate-corrections", () => {
  if (screen === "history" && !document.querySelector("dialog[open]") && !pending)
    openDay($("day").value, !$("weekly").hidden);
});
const backupBusy = setupBackups(safeToReplace, reset);
setupUpdates(() => safeToReplace() && !backupBusy());
