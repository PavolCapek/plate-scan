import { fields, keys, quantity, parseScan, totals } from "./nutrition.mjs";

const $ = (id) => document.getElementById(id);
const make = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const pretty = (n) => String(Math.round(n * 100) / 100);
const samples = {
  cheese: {
    kind: "label",
    name: "Gouda cheese",
    basis: 100,
    unit: "g",
    pack: 200,
    kcal: 356,
    protein: 25,
    carbs: 2.2,
    fat: 27,
    fibre: 0,
    sugar: 2.2,
    saturated: 17.6,
  },
  meal: {
    kind: "plate",
    name: "Chicken & rice",
    items: [
      {
        name: "Grilled chicken",
        g: 180,
        kcal: 297,
        protein: 56,
        carbs: 0,
        fat: 6.5,
        fibre: 0,
        sugar: 0,
        saturated: 1.8,
      },
      {
        name: "Cooked rice",
        g: 200,
        kcal: 260,
        protein: 5.4,
        carbs: 56.4,
        fat: 0.6,
        fibre: 0.8,
        sugar: 0.1,
        saturated: 0.2,
      },
      {
        name: "Vegetables",
        g: 100,
        kcal: 45,
        protein: 2,
        carbs: 9,
        fat: 0.4,
        fibre: 3,
        sugar: 3,
        saturated: 0.1,
      },
    ],
  },
};
let pending,
  screen = "start";
function message(text = "") {
  $("status").textContent = text;
  $("status").hidden = !text;
  if (text) window.scrollTo(0, 0);
}
function show(next) {
  message();
  $(screen).hidden = true;
  screen = next;
  $(screen).hidden = false;
  window.scrollTo(0, 0);
}
function clearPhoto() {
  pending = null;
  if ($("photo").src) URL.revokeObjectURL($("photo").src);
  $("photo").removeAttribute("src");
  $("paste").value = "";
  $("manual").hidden = true;
}
function reset() {
  clearPhoto();
  $("portion").replaceChildren();
  $("amounts").replaceChildren();
  $("foodName").textContent = "";
  $("edit").onclick = null;
  show("start");
}
document
  .querySelectorAll(".reset,#home")
  .forEach((button) => (button.onclick = reset));
$("setup").onclick = () => $("instructions").showModal();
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

// Add a visible identifier because iOS can discard names and metadata on share.
async function prepare(file) {
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
    const scale = Math.min(
      1,
      1800 / Math.max(image.naturalWidth, image.naturalHeight),
    );
    const w = Math.round(image.naturalWidth * scale),
      h = Math.round(image.naturalHeight * scale);
    if (w < 140 || h < 140) throw Error();
    const id = String(
      100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000),
    );
    const canvas = document.createElement("canvas");
    const strip = Math.round(Math.max(42, w * 0.069));
    canvas.width = w;
    canvas.height = h + strip;
    const c = canvas.getContext("2d");
    c.fillStyle = "white";
    c.fillRect(0, 0, w, h + strip);
    c.drawImage(image, 0, 0, w, h);
    c.fillStyle = "black";
    c.font = "bold " + Math.floor(strip * 0.62) + "px monospace";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("SCAN " + id, w / 2, h + strip / 2, w - 10);
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.92),
    );
    if (!blob) throw Error();
    return {
      id,
      file: new File([blob], "plate-scan.jpg", { type: blob.type }),
    };
  } finally {
    URL.revokeObjectURL(image.src);
  }
}
async function picked(event) {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  const started = Date.now();
  $("choose").disabled = $("take").disabled = true;
  const task = (pending = {});
  message("Preparing your photo…");
  try {
    const prepared = await prepare(file);
    if (pending !== task) return;
    pending = { ...prepared, started };
    $("photo").src = URL.createObjectURL(pending.file);
    $("code").textContent = "Scan " + pending.id;
    $("sendTitle").textContent = "Send to Scan food";
    $("guide").textContent =
      "Choose Scan food in the Share menu. It sends this photo to ChatGPT and copies the result to your clipboard.";
    $("forward").className = "primary";
    $("import").className = "secondary";
    $("send").insertBefore($("forward"), $("import"));
    show("send");
  } catch {
    if (pending === task) {
      clearPhoto();
      message(
        "Choose a larger photo that your browser can open, or try a JPEG.",
      );
    }
  } finally {
    $("choose").disabled = $("take").disabled = false;
  }
}
$("take").onclick = () => $("capture").click();
$("choose").onclick = () => $("gallery").click();
$("capture").onchange = $("gallery").onchange = picked;
$("forward").onclick = async () => {
  const scan = pending;
  if (!scan) return;
  const payload = { files: [scan.file] };
  if (
    !navigator.share ||
    (navigator.canShare && !navigator.canShare(payload))
  ) {
    message(
      "This browser can’t share photos. Open Plate Scan in Safari on your iPhone. You can try both samples on this device.",
    );
    return;
  }
  message();
  $("forward").disabled = true;
  try {
    await navigator.share(payload);
    if (pending !== scan) return;
    $("sendTitle").textContent = "Review the response";
    $("guide").textContent =
      "When Scan food finishes, paste its result below. Allow paste if your iPhone asks.";
    $("forward").className = "secondary";
    $("import").className = "primary";
    $("send").insertBefore($("import"), $("forward"));
  } catch (error) {
    if (pending === scan)
      message(
        error.name === "AbortError"
          ? "Sharing cancelled. Your photo is ready to retry."
          : "Sharing failed. Check Setup and try again.",
      );
  } finally {
    $("forward").disabled = false;
  }
};
function receive(text, scan) {
  if (!scan || scan !== pending) return;
  try {
    const data = parseScan(text, scan.id);
    review(data, Math.round((Date.now() - scan.started) / 1000));
  } catch (error) {
    message(error.message);
  }
}
$("import").onclick = async () => {
  const scan = pending;
  try {
    const text = await navigator.clipboard.readText();
    if (!text) throw Error();
    receive(text, scan);
  } catch {
    if (pending !== scan) return;
    $("manual").hidden = false;
    $("paste").focus();
    $("paste").placeholder = "Touch and hold, then select Paste";
  }
};
$("read").onclick = () => receive($("paste").value, pending);
for (const name of Object.keys(samples)) {
  $(name).onclick = () =>
    review(
      parseScan(JSON.stringify({ ...samples[name], scan: "sample" }), "sample"),
    );
}

function numberRow(name, unit, value, callback) {
  const label = make("label", null, "row");
  const wrap = make("span", null, "unit");
  const input = make("input");
  input.inputMode = "decimal";
  input.autocomplete = "off";
  input.value = value == null ? "" : pretty(value);
  input.placeholder = "—";
  input.oninput = () => callback(input.value);
  wrap.append(input, make("span", unit));
  label.append(make("span", name), wrap);
  return { label, input };
}
function review(food, seconds) {
  clearPhoto();
  const packaged = food.kind === "label";
  const portion = $("portion");
  const summary = $("amounts");
  const rows = packaged ? [food] : food.items;
  const amounts = rows.map((row) => row.g ?? row.basis);
  const controls = [];
  const presets = [];
  const editors = [];
  $("source").textContent =
    (seconds == null ? "Sample · " : "") +
    (packaged ? "Nutrition label" : "Plate estimate");
  $("foodName").textContent = food.name;
  $("elapsed").textContent =
    seconds == null
      ? "Example values · No AI request"
      : seconds + " s from photo selection to review";
  portion.replaceChildren(
    make("h2", packaged ? "How much did you have?" : "Whole plate"),
  );
  portion.append(
    make(
      "span",
      packaged
        ? "Label values per " +
            food.basis +
            " " +
            food.unit +
            (food.pack ? " · " + food.pack + " " + food.unit + " pack" : "")
        : "Adjust any estimated serving below.",
      "note",
    ),
  );
  function update() {
    summary.replaceChildren();
    for (const { button, values } of presets) {
      button.setAttribute(
        "aria-pressed",
        String(
          values.every((v, i) => pretty(v) === pretty(quantity(amounts[i]))),
        ),
      );
    }
    let result;
    try {
      result = totals(food, amounts);
      if (keys.some((k) => result[k] !== null && !Number.isFinite(result[k])))
        throw Error();
    } catch {
      summary.append(
        make(
          "p",
          "Check the amounts and nutrient values. Portions must be greater than zero.",
        ),
      );
      return;
    }
    for (const key of keys) {
      const row = make("div", null, "row");
      const n = result[key];
      const unit = key === "kcal" ? " kcal" : " g";
      const value =
        n === null
          ? "—"
          : (key === "kcal" ? Math.round(n) : Math.round(n * 10) / 10) + unit;
      row.append(make("span", fields[key]), make("b", value));
      summary.append(row);
    }
    if (keys.some((k) => result[k] === null))
      summary.append(make("small", "— means at least one value was missing."));
  }
  for (const [i, row] of rows.entries()) {
    const control = numberRow(
      packaged ? "Consumed" : row.name,
      food.unit ?? "g",
      amounts[i],
      (v) => {
        amounts[i] = v;
        update();
      },
    );
    controls.push(control.input);
    portion.append(control.label);
  }
  const group = make("div", null, "pair");
  function preset(text, values) {
    const button = make("button", text);
    button.onclick = () => {
      values.forEach((v, i) => {
        controls[i].value = pretty(v);
        amounts[i] = v;
      });
      update();
    };
    group.append(button);
    presets.push({ button, values });
  }
  if (packaged && food.pack) {
    preset("¼ pack", [food.pack / 4]);
    preset("½ pack", [food.pack / 2]);
    preset("Full pack", [food.pack]);
  } else if (!packaged) {
    preset(
      "Half plate",
      rows.map((r) => r.g / 2),
    );
    preset(
      "Full plate",
      rows.map((r) => r.g),
    );
  }
  if (presets.length) portion.append(group);
  for (const row of rows) {
    const details = make("details");
    details.append(
      make(
        "summary",
        packaged
          ? "Values per " + food.basis + " " + food.unit
          : row.name + " · per " + row.g + " g",
      ),
    );
    for (const key of keys) {
      const { label } = numberRow(
        fields[key],
        key === "kcal" ? "kcal" : "g",
        row.values[key],
        (v) => {
          row.values[key] = v.trim() === "" ? null : quantity(v);
          update();
        },
      );
      details.append(label);
    }
    portion.append(details);
    editors.push(details);
  }
  $("edit").onclick = () => {
    editors[0].open = true;
    editors[0].scrollIntoView({ block: "start" });
  };
  update();
  show("review");
}
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("./sw.js").catch(() => {
    message("Offline setup failed. You can keep testing online.");
  });
