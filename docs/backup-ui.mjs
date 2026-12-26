import {
  diaryChanges,
  lastCorrection,
  loadCloud,
  saveCloud,
  snapshot,
  revision,
  replaceDiary,
  localTime,
} from "./diary.mjs";
import {
  decryptBackup,
  encryptBackup,
  maxBytes,
  passwordKey,
} from "./backup.mjs";
import { syncCorrections, isCorrection } from "./corrections.mjs";
import { Cloud } from "./cloud.mjs";

const $ = (id) => document.getElementById(id);
const storageKey = "plate-scan-cloud-v1";
const time = (value) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
const summary = (data) =>
  data.meals.length +
  " meals · " +
  data.foods.length +
  " foods · " +
  (data.targets ? "Profile and targets" : "No profile");

function preferences() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) ?? {};
  } catch {
    return {};
  }
}
function save(settings) {
  localStorage.setItem(storageKey, JSON.stringify(settings));
}

export function setupBackups(safeToReplace, refresh) {
  const dialog = $("backupDialog");
  const password = $("backupPassword"),
    repeat = $("backupRepeat");
  let cloud,
    key,
    keyDevice,
    retry,
    busy = false,
    verifiedRevision,
    prepared,
    preview,
    source;
  let mode,
    dirty = false,
    failed = false;
  const connected = () => Boolean(cloud);
  const automatic = () => {
    const settings = preferences();
    return (
      connected() &&
      key &&
      settings.device === keyDevice &&
      settings.auto === true
    );
  };
  const status = (text) => {
    $("backupStatus").textContent = text;
  };

  function render() {
    const settings = preferences();
    const active = connected(),
      auto = automatic();
    const paused = settings.auto && !auto;
    const hint = paused
      ? "Automatic backup paused. Connect and resume to continue."
      : failed
        ? "Cloudflare backup needs attention."
        : auto && dirty
          ? "Changes waiting for backup."
          : auto
            ? "Automatic backup on"
            : "Automatic backup off";
    $("backupReminder").textContent = hint;
    $("setup").classList.toggle("needsBackup", Boolean(paused || failed));
    $("cloudState").textContent =
      (active ? "Connected" : "Disconnected") + " · " + hint;
    $("cloudLast").textContent = settings.last
      ? "Last verified on this device · " + time(settings.last)
      : "No verified backup on this device yet.";
    $("checkCorrections").textContent = auto
      ? "Check now"
      : !active
        ? "Enter connection code"
        : paused
          ? "Resume automatic backup"
          : "Enable automatic backup";
    $("correctionHint").textContent = auto
      ? "Meals and saved foods are checked automatically."
      : !active
        ? "Connect and enable automatic backup to receive corrections."
        : "Automatic backup must be on to check for corrections.";
    $("manageCloud").hidden = !active;
    if (!active) $("manageCloud").open = false;
    $("cloudActions").hidden = !active;
    $("cloudLogin").hidden = active;

    $("cloudAuto").textContent = auto
      ? "Turn off automatic backup"
      : paused
        ? "Resume automatic backup"
        : "Turn on automatic backup";
    for (const button of dialog.querySelectorAll("button"))
      button.disabled = busy;
    $("backupClose").disabled = busy;
    $("openBackup").disabled = !safeToReplace();
    if ($("openBackup").disabled)
      $("backupReminder").textContent = "Finish your scan or edit first.";
  }

  function show(id = "backupHome") {
    for (const section of dialog.querySelectorAll(":scope > section"))
      section.hidden = section.id !== id;
    $("backupBack").hidden = id === "backupHome";
    $("correctionStatus").textContent = "";
    password.value = repeat.value = "";
    if (id === "backupHome") {
      if (prepared) {
        URL.revokeObjectURL($("downloadCopy").href);
        $("downloadCopy").removeAttribute("href");
      }
      prepared = preview = source = mode = null;
      $("backupList").replaceChildren();
    }
    status("");
    dialog.scrollTop = 0;
    render();
  }

  async function run(
    message,
    operation,
    { report = status, scrollTop = true } = {},
  ) {
    if (busy) return;
    busy = true;
    render();
    report(message);
    try {
      const result = await operation();
      report(result ?? "");
    } catch (error) {
      report(
        error instanceof TypeError || error.name === "TimeoutError"
          ? "Couldn’t complete the operation. Check your connection and try again."
          : error.message || "Couldn’t complete the operation. Try again.",
      );
    } finally {
      busy = false;
      if (!connected()) key = null;
      render();
      if (scrollTop) dialog.scrollTop = 0;
      if (dirty && !failed) schedule();
    }
  }

  const receiptText = ({ applied, foodsApplied, skipped, created }) =>
    applied +
    (applied === 1 ? " meal updated" : " meals updated") +
    (foodsApplied
      ? " · " +
        foodsApplied +
        (foodsApplied === 1 ? " saved food updated" : " saved foods updated")
      : "") +
    " · " +
    skipped +
    " skipped · " +
    time(created);
  let nextCheck = 0;
  async function checkCorrections() {
    const session = cloud,
      device = keyDevice,
      secret = key;
    const safe = () =>
      automatic() &&
      cloud === session &&
      key === secret &&
      device === keyDevice &&
      safeToReplace() &&
      !document.hidden;
    if (!safe())
      return "Finish your current edit and enable automatic backup first.";
    const receipt = await exclusive(() =>
      syncCorrections(session, device, secret, safe),
    );
    nextCheck = Date.now() + 60000;
    $("correctionStatus").textContent = "";
    if (!receipt) return "No new corrections.";
    $("correctionReport").textContent = receiptText(receipt);
    window.dispatchEvent(new Event("plate-corrections"));
  }
  $("checkCorrections").onclick = () => {
    if (!connected()) return $("connectionCode").focus();
    if (!automatic()) return unlock("auto");
    status("");
    run("Checking for corrections…", checkCorrections, {
      scrollTop: false,
      report(text) {
        $("correctionStatus").textContent = text;
        $("corrections").scrollIntoView({ block: "nearest" });
      },
    });
  };

  function schedule(delay = 2500) {
    clearTimeout(retry);
    if (!automatic() || busy || !navigator.onLine || document.hidden) return;
    retry = setTimeout(() => {
      if (
        !automatic() ||
        busy ||
        document.hidden ||
        !navigator.onLine ||
        (dialog.open && $("backupHome").hidden)
      )
        return;
      run(
        "Backing up changes…",
        async () => {
          if (Date.now() >= nextCheck && safeToReplace()) {
            try {
              await checkCorrections();
            } catch {
              $("correctionStatus").textContent =
                "Couldn’t check corrections. Try again.";
              nextCheck = Date.now() + 60000;
            }
          }
          if ((await revision()) === verifiedRevision) {
            dirty = false;
            return;
          }
          return upload(key, true);
        },
        { scrollTop: false },
      );
    }, delay);
  }
  diaryChanges.addEventListener("change", () => {
    dirty = true;
    render();
    schedule();
  });
  setInterval(() => {
    if (Date.now() >= nextCheck && safeToReplace() && !dirty) schedule(100);
  }, 60000);
  for (const event of ["online", "pageshow", "focus"])
    window.addEventListener(event, () => {
      render();
      schedule();
    });
  document.addEventListener("visibilitychange", () => {
    render();
    schedule();
  });
  async function resume() {
    const saved = await loadCloud();
    const settings = preferences();
    const receipt = settings.device
      ? await lastCorrection(settings.device)
      : null;
    $("correctionReport").textContent = receipt ? receiptText(receipt) : "";
    cloud = saved ? new Cloud(saved.code) : null;
    keyDevice = saved?.device;
    key = settings.auto && keyDevice === settings.device ? saved?.key : null;
    verifiedRevision = saved?.revision;
    dirty = automatic() && (await revision()) !== verifiedRevision;
    render();
  }
  window.addEventListener("storage", (event) => {
    if (event.key === storageKey)
      resume()
        .then(() => schedule(200))
        .catch(() => {
          failed = true;
          render();
        });
  });
  // Serialize uploads and restores across tabs, in particular during cleanup.
  function exclusive(action) {
    return navigator.locks
      ? navigator.locks.request(storageKey, action)
      : action();
  }
  function upload(secret, auto, reset = false) {
    const background = secret === key;
    return exclusive(() => {
      if (background && !automatic()) return;
      if (!connected()) throw Error("Reconnect Cloudflare to continue.");
      return writeBackup(secret, auto, reset);
    });
  }
  async function writeBackup(secret, auto, reset) {
    const settings = preferences();
    const session = cloud;
    const connection = await loadCloud();
    if (connection?.code !== session.code)
      throw Error("Reconnect Cloudflare to continue.");
    // A reset starts a separate retention history. Commit the new identifier
    // only after Cloudflare has returned and promoted the verified ciphertext.
    const device = reset
      ? crypto.randomUUID()
      : (settings.device ?? crypto.randomUUID());
    try {
      const current = await snapshot();
      const bytes = await encryptBackup(current.data, secret);
      const previous = reset ? [] : await session.list();
      const latest = previous.find((f) => f.device === device && !f.pending);
      // A typo on reconnect must never replace a recoverable daily copy.
      if (latest && secret !== key)
        await decryptBackup(await session.download(latest), secret);
      const result = await session.upload(bytes, device);
      const fresh = preferences();
      if (fresh.device !== settings.device || fresh.auto !== settings.auto)
        throw Error("Backup settings changed. Reconnect to continue.");
      if ((await loadCloud())?.code !== session.code)
        throw Error("Connection changed.");
      await saveCloud({
        code: session.code,
        device,
        key: auto ? secret : null,
        revision: current.revision,
      });
      save({ device, last: Date.now(), auto });
      verifiedRevision = current.revision;
      key = auto ? secret : null;
      if (reset) $("correctionReport").textContent = "";
      keyDevice = device;
      dirty = (await revision()) !== verifiedRevision;
      failed = false;
      return result;
    } catch (error) {
      if (reset) throw error;
      failed = true;
      if (
        automatic() &&
        (error instanceof TypeError || error.name === "TimeoutError")
      )
        scheduleRetry();
      throw error;
    }
  }

  function scheduleRetry() {
    clearTimeout(retry);
    retry = setTimeout(() => schedule(), 60000);
  }

  $("setup").addEventListener("click", render);
  $("openBackup").onclick = () => {
    if (!safeToReplace()) return;
    show();
    if (busy) status("Backing up changes…");
    dialog.showModal();
  };
  $("backupClose").onclick = () => dialog.close();
  dialog.oncancel = (event) => {
    if (busy) event.preventDefault();
  };
  dialog.onclose = () => {
    $("connectionCode").value = "";
    show();
    schedule();
  };
  $("backupBack").onclick = () => {
    $("connectionCode").value = "";
    show();
    schedule();
  };

  $("cloudConnect").onclick = () =>
    run("Connecting…", async () => {
      const code = $("connectionCode").value.trim();
      if (!/^[a-zA-Z0-9_-]{43}$/.test(code))
        throw Error("Enter the connection code from your setup file.");
      const session = new Cloud(code);
      await session.list();
      await saveCloud({ code });
      cloud = session;
      $("connectionCode").value = "";
      save({ ...preferences(), auto: false });
      show();
      return "Connected. Choose a backup or restore option.";
    });
  async function disable() {
    key = null;
    clearTimeout(retry);
    save({ ...preferences(), auto: false });
    if (cloud) await saveCloud({ code: cloud.code });
  }
  $("cloudDisconnect").onclick = () =>
    run("Disconnecting…", () =>
      exclusive(async () => {
        await saveCloud(null);
        cloud = key = null;
        clearTimeout(retry);
        save({ ...preferences(), auto: false, disconnected: Date.now() });
        failed = false;
        show();
        return "Disconnected. Existing backups are unchanged.";
      }),
    );
  function unlock(action, file) {
    source = file;
    mode = action;
    const restore = action === "restore";
    $("unlockTitle").textContent = restore
      ? "Unlock backup"
      : action === "export"
        ? "Export backup file"
        : action === "auto"
          ? "Automatic backup"
          : "Back up now";
    $("unlockHint").textContent = restore
      ? "Enter the password used to encrypt this backup."
      : "Use at least 12 characters. Keep this password safe. It can’t be recovered. " +
        (action === "export"
          ? ""
          : "Use the same password for each Cloudflare backup from this device.");
    $("repeatLabel").hidden = restore;
    $("unlockCopy").textContent = restore
      ? "Preview backup"
      : action === "export"
        ? "Prepare file"
        : action === "auto"
          ? "Back up and enable"
          : "Encrypt and back up";
    if (action === "reset") {
      $("unlockTitle").textContent = "Reset backup password";
      $("unlockHint").textContent =
        "Choose a new password of at least 12 characters and keep it safe. Plate Scan will back up this diary and restart automatic backup after verification. Older copies stay in Cloudflare and still require their original password.";
      $("unlockCopy").textContent = "Reset and back up";
    }
    show("backupUnlock");
    password.focus();
  }

  $("cloudReset").onclick = () => unlock("reset");
  $("cloudSave").onclick = () =>
    automatic() ? run("Backing up…", () => upload(key, true)) : unlock("save");
  $("cloudAuto").onclick = () => {
    if (!automatic()) return unlock("auto");
    run("Turning off…", () =>
      exclusive(async () => {
        await disable();
        show();
      }),
    );
  };
  $("cloudRestore").onclick = () =>
    run("Finding backups…", async () => {
      const files = (await cloud.list()).filter(
        (f) => !f.pending && !isCorrection(f),
      );
      if (!files.length) return "No Plate Scan backups found in this account.";
      const list = $("backupList");
      list.replaceChildren(
        ...files.map(
          (f, i) =>
            new Option(
              time(f.createdTime) +
                " · " +
                (f.device === preferences().device
                  ? "This device"
                  : f.device.slice(0, 6)),
              i,
            ),
        ),
      );
      $("chooseCopy").onclick = () =>
        unlock("restore", files[list.selectedIndex]);
      show("backupChoose");
    });

  $("fileExport").onclick = () => unlock("export");
  $("fileRestore").onclick = () => $("backupFile").click();
  $("backupFile").onchange = (event) => {
    const file = event.target.files[0];
    event.target.value = "";
    if (file) unlock("restore", file);
  };
  $("shareCopy").onclick = () =>
    run("Opening share sheet…", async () => {
      try {
        await navigator.share({ files: [prepared] });
      } catch (error) {
        if (error.name !== "AbortError")
          return "Use Download file to save your backup.";
      }
    });

  $("unlockCopy").onclick = () =>
    run("Processing backup…", async () => {
      if (mode !== "restore" && password.value !== repeat.value)
        throw Error("The passwords don’t match.");
      const pending = passwordKey(password.value);
      password.value = repeat.value = "";
      const secret = await pending;
      if (mode === "restore") {
        if (source.size > maxBytes)
          throw Error("Backup exceeds the 32 MB limit.");
        const bytes =
          source instanceof File
            ? new Uint8Array(await source.arrayBuffer())
            : await cloud.download(source);
        const incoming = await decryptBackup(bytes, secret);
        const local = await snapshot();
        preview = { data: incoming.data, revision: local.revision };
        $("incomingSummary").textContent =
          "Backup · " + time(incoming.created) + " · " + summary(incoming.data);
        $("localSummary").textContent =
          "Current diary · " + summary(local.data);
        show("backupPreview");
        return;
      }
      if (mode === "export") {
        const bytes = await encryptBackup((await snapshot()).data, secret);
        prepared = new File(
          [bytes],
          "Plate-Scan-" + localTime().replace(":", "-") + ".platescan",
          { type: "application/octet-stream" },
        );
        $("downloadCopy").download = prepared.name;
        $("downloadCopy").href = URL.createObjectURL(prepared);
        $("shareCopy").hidden = !navigator.canShare?.({ files: [prepared] });
        show("backupReady");
        return;
      }
      const reset = mode === "reset";
      const message = await upload(secret, reset || mode === "auto", reset);
      show();
      return reset
        ? "Password reset. Backup verified on Cloudflare. Automatic backup is on."
        : message;
    });
  $("replaceDiary").onclick = () =>
    run("Restoring diary…", async () => {
      if (!safeToReplace()) throw Error("Finish your scan or edit first.");
      await exclusive(async () => {
        await replaceDiary(preview.data, preview.revision);
        await disable();
      });
      failed = false;
      refresh();
      show();
      return "Diary restored. Automatic backup is off.";
    });
  render();
  // Check for corrections after run releases the busy flag, even with no local edits.
  run("Checking connection…", resume).then(() => schedule(200));
  return () => busy || dialog.open;
}
