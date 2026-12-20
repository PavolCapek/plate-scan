import {
  diaryChanges,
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
import { connectDrive, loadGoogle } from "./drive.mjs";

const $ = (id) => document.getElementById(id);
const storageKey = "plate-scan-backup-v1";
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
  let drive,
    key,
    keyDevice,
    retry,
    expiry,
    signin,
    busy = false,
    verifiedRevision,
    prepared,
    preview,
    source;
  let mode,
    googleReady = false,
    dirty = false,
    failed = false;
  const connected = () => drive?.active;
  const automatic = () => {
    const settings = preferences();
    return (
      connected() &&
      key &&
      settings.device === keyDevice &&
      settings.auto === drive.user.permissionId
    );
  };
  const status = (text) => {
    $("backupStatus").textContent = text;
  };

  function render() {
    if (drive && !drive.active) {
      key = drive = null;
      clearTimeout(expiry);
    }
    const settings = preferences();
    const active = connected(),
      auto = automatic();
    const paused = settings.auto && !auto;
    const hint = paused
      ? "Automatic backup paused. Reconnect and unlock to resume."
      : failed
        ? "Drive backup needs attention."
        : auto && dirty
          ? "Changes waiting for backup."
          : auto
            ? "Automatic backup on"
            : "Automatic backup off";
    $("backupReminder").textContent = hint;
    $("setup").classList.toggle("needsBackup", Boolean(paused || failed));
    $("driveState").textContent =
      (active
        ? "Connected · " + (drive.user.displayName || "Google Drive")
        : "Disconnected") +
      " · " +
      hint;
    $("driveLast").textContent =
      settings.last && (!active || drive.user.permissionId === settings.account)
        ? "Last verified on this device · " + time(settings.last)
        : "No verified backup on this device yet.";
    $("driveActions").hidden = !active;
    $("driveConnect").hidden = active;
    $("driveDisconnect").hidden = !active && !paused;
    $("driveDisconnect").textContent = active
      ? "Disconnect"
      : "Turn off automatic backup";
    $("driveConnect").textContent = googleReady
      ? "Continue with Google"
      : "Connect Google Drive";
    $("driveAuto").textContent = auto
      ? "Turn off automatic backup"
      : paused
        ? "Resume automatic backup"
        : "Turn on automatic backup";
    for (const button of dialog.querySelectorAll("button"))
      button.disabled = busy;
    $("backupClose").disabled = busy && !signin;
    $("openBackup").disabled = !safeToReplace();
    if ($("openBackup").disabled)
      $("backupReminder").textContent = "Finish your scan or edit first.";
  }

  function show(id = "backupHome") {
    for (const section of dialog.querySelectorAll(":scope > section"))
      section.hidden = section.id !== id;
    $("backupBack").hidden = id === "backupHome";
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

  async function run(message, operation) {
    if (busy) return;
    busy = true;
    render();
    status(message);
    try {
      const result = await operation();
      status(result ?? "");
    } catch (error) {
      status(
        error instanceof TypeError || error.name === "TimeoutError"
          ? "Couldn’t complete the operation. Check your connection and try again."
          : error.message || "Couldn’t complete the operation. Try again.",
      );
    } finally {
      busy = false;
      if (!connected()) key = null;
      render();
      dialog.scrollTop = 0;
      if (dirty && !failed) schedule();
    }
  }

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
      run("Backing up changes…", async () => {
        if ((await revision()) === verifiedRevision) {
          dirty = false;
          return;
        }
        return upload(key, true);
      });
    }, delay);
  }
  diaryChanges.addEventListener("change", () => {
    dirty = true;
    render();
    schedule();
  });
  for (const event of ["online", "pageshow", "focus"])
    window.addEventListener(event, () => {
      render();
      schedule();
    });
  document.addEventListener("visibilitychange", () => {
    render();
    schedule();
  });
  window.addEventListener("storage", (event) => {
    if (event.key === storageKey && !automatic()) key = null;
    render();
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
      if (!connected()) throw Error("Reconnect Google Drive to continue.");
      return writeBackup(secret, auto, reset);
    });
  }
  async function writeBackup(secret, auto, reset) {
    const settings = preferences();
    const session = drive;
    const account = session.user.permissionId;
    if (settings.auto && settings.auto !== account)
      throw Error(
        "A different account has automatic backup enabled. Disconnect and use the original account.",
      );
    // A reset starts a separate retention history. Commit the new identifier
    // only after Drive has returned and promoted the verified ciphertext.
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
      const result = await session.upload(bytes, device, previous);
      const fresh = preferences();
      if (fresh.device !== settings.device || fresh.auto !== settings.auto)
        throw Error("Backup settings changed. Reconnect to continue.");
      save({ device, account, last: Date.now(), auto: auto ? account : null });
      verifiedRevision = current.revision;
      key = auto ? secret : null;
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
    if (busy && !signin) event.preventDefault();
  };
  dialog.onclose = () => {
    signin?.abort();
    show();
    schedule();
  };
  $("backupBack").onclick = () => {
    show();
    schedule();
  };

  $("driveConnect").onclick = () =>
    run(
      googleReady ? "Waiting for Google…" : "Loading Google sign-in…",
      async () => {
        if (!googleReady) {
          await loadGoogle();
          googleReady = true;
          return "Continue to allow access only to Plate Scan’s private Drive folder.";
        }
        signin = new AbortController();
        render();
        try {
          const session = await connectDrive(signin.signal);
          if (signin.signal.aborted || !dialog.open) return;
          drive = session;
        } finally {
          signin = null;
        }
        clearTimeout(expiry);
        expiry = setTimeout(
          render,
          Math.max(0, drive.expires - Date.now()) + 100,
        );
        return "Connected. Choose a backup or restore option.";
      },
    );

  function disable() {
    key = null;
    clearTimeout(retry);
    if (preferences().auto) save({ ...preferences(), auto: null });
  }
  $("driveDisconnect").onclick = () => {
    disable();
    drive = null;
    clearTimeout(expiry);
    failed = false;
    show();
    status(
      "Disconnected on this device. Existing Drive backups are unchanged.",
    );
  };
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
          : "Use the same password for each Drive backup from this device.");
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
        "Choose a new password of at least 12 characters and keep it safe. Plate Scan will back up this diary and restart automatic backup after verification. Older copies stay in Drive and still require their original password.";
      $("unlockCopy").textContent = "Reset and back up";
    }
    show("backupUnlock");
    password.focus();
  }

  $("driveReset").onclick = () => unlock("reset");
  $("driveSave").onclick = () =>
    automatic() ? run("Backing up…", () => upload(key, true)) : unlock("save");
  $("driveAuto").onclick = () => {
    if (!automatic()) return unlock("auto");
    disable();
    show();
  };
  $("driveRestore").onclick = () =>
    run("Finding backups…", async () => {
      const files = (await drive.list()).filter((f) => !f.pending);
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
            : await drive.download(source);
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
        ? "Password reset. Backup verified on Google Drive. Automatic backup is on."
        : message;
    });
  $("replaceDiary").onclick = () =>
    run("Restoring diary…", async () => {
      if (!safeToReplace()) throw Error("Finish your scan or edit first.");
      await exclusive(async () => {
        await replaceDiary(preview.data, preview.revision);
        disable();
      });
      failed = false;
      refresh();
      show();
      return "Diary restored. Automatic backup is off.";
    });
  render();
  return () => busy || dialog.open;
}
