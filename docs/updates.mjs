export const version = "2.12.0";

export function setupUpdates(canReload) {
  const byId = (id) => document.getElementById(id);
  const check = byId("checkUpdate");
  const install = byId("installUpdate");
  const notice = byId("updateNotice");
  const status = byId("updateStatus");
  const info = byId("updateInfo");
  byId("version").textContent = "Version " + version;
  const dialog = byId("updateDialog");
  const dismiss = byId("dismissUpdate");
  function feedback(state, title, detail) {
    dialog.dataset.state = state;
    byId("updateIcon").hidden = state === "problem";
    byId("updateTitle").textContent = title;
    byId("updateDetail").textContent = detail;
    dismiss.hidden = state === "busy";
    if (!dialog.open) dialog.showModal();
  }
  dismiss.onclick = () => dialog.close();
  dialog.oncancel = (event) => {
    if (dialog.dataset.state === "busy") event.preventDefault();
  };
  // Only the running release can acknowledge its activation. Cache.delete
  // returns true once, so an ordinary launch never repeats the popup.
  async function confirmUpgrade() {
    const name = "plate-scan-release-" + version;
    try {
      if (!(await caches.has(name))) return;
      const cache = await caches.open(name);
      if (await cache.delete("./.updated"))
        feedback(
          "success",
          "Update successful",
          "Plate Scan " + version + " is now running.",
        );
    } catch {
      // The version is still visible in Settings if Cache Storage is unavailable.
    }
  }
  confirmUpgrade();
  const service = navigator.serviceWorker;
  if (!service) {
    check.disabled = true;
    status.textContent = "Open in Safari over HTTPS to check for updates.";
    return;
  }
  let registration,
    ready = false,
    changed = false,
    requested = false,
    reloading = false,
    timeout;
  let hadController = !!service.controller;
  function offer() {
    if (requested) return;
    ready = true;
    notice.hidden = false;
    info.textContent = changed ? "Ready to reopen" : "Update available";
    check.textContent = install.textContent = changed
      ? "Reload app"
      : "Update now";
    status.textContent = changed
      ? "Reload to use the new version."
      : "Saved meals stay on this device.";
  }
  function stopAttempt(detail) {
    clearTimeout(timeout);
    requested = reloading = false;
    install.disabled = check.disabled = false;
    if (changed || registration?.waiting) offer();
    else {
      ready = false;
      notice.hidden = true;
      check.textContent = "Check for updates";
    }
    info.textContent = status.textContent = detail;
    feedback("problem", "Update not confirmed", detail);
  }
  function reload() {
    if (reloading) return;
    if (!canReload()) {
      stopAttempt("Finish your scan or edit, then reload the app.");
      return;
    }
    reloading = true;
    feedback("busy", "Opening Plate Scan…", "Loading the new version.");
    location.reload();
  }
  function activated() {
    changed = true;
    if (requested) reload();
    else offer();
  }
  function apply() {
    if (requested) return;
    if (!canReload()) {
      feedback(
        "problem",
        "Finish your scan or edit",
        "Save or cancel it before updating Plate Scan.",
      );
      return;
    }
    requested = true;
    status.textContent = info.textContent = "Updating…";
    install.disabled = check.disabled = true;
    feedback(
      "busy",
      "Installing update…",
      "Plate Scan will reopen automatically.",
    );
    timeout = setTimeout(() => {
      stopAttempt("Close and reopen Plate Scan to finish the update.");
    }, 12000);
    if (changed) return reload();
    const waiting = registration?.waiting;
    if (!waiting) {
      stopAttempt(
        "The update isn’t ready. Close and reopen Plate Scan to check again.",
      );
      return;
    }
    // Some browsers deliver the worker state change before controllerchange.
    // Either signal can finish the request, but only reload once.
    function inspect() {
      if (waiting.state === "activated") activated();
      else if (waiting.state === "redundant" && requested && !reloading)
        stopAttempt(
          "The update stopped. Close and reopen Plate Scan to check again.",
        );
    }
    waiting.addEventListener("statechange", inspect);
    try {
      waiting.postMessage("INSTALL");
      inspect();
    } catch {
      stopAttempt(
        "Couldn’t start the update. Close and reopen Plate Scan to try again.",
      );
    }
  }
  service.addEventListener("controllerchange", () => {
    if (!hadController && !requested) {
      hadController = true;
      return;
    }
    activated();
  });
  function watch(worker) {
    if (!worker) return;
    function inspect() {
      if (worker.state === "installed" && service.controller) offer();
      else if (worker.state === "redundant" && !ready)
        status.textContent = "Download failed. Try again when online.";
      else if (worker.state === "installing")
        status.textContent = "Downloading…";
      else if (worker.state === "activated" && !ready)
        status.textContent = "Up to date.";
    }
    worker.addEventListener("statechange", inspect);
    inspect();
  }
  async function checkNow(manual = false) {
    if (ready || check.disabled) return;
    if (!navigator.onLine) {
      status.textContent = "Connect to the internet to check for updates.";
      return;
    }
    check.disabled = true;
    if (manual) status.textContent = "Checking…";
    try {
      if (!registration) {
        registration = await service.register("./sw.js", {
          updateViaCache: "none",
        });
        registration.addEventListener("updatefound", () =>
          watch(registration.installing),
        );
        watch(registration.installing);
      }
      if (!registration.installing && !registration.waiting)
        await registration.update();
      if (registration.waiting) offer();
      else if (!ready && !registration.installing)
        status.textContent = "Up to date.";
    } catch {
      if (!ready)
        status.textContent =
          "Couldn’t check for updates. Try again when online.";
    } finally {
      if (!requested) check.disabled = false;
    }
  }
  check.onclick = () => (ready ? apply() : checkNow(true));
  install.onclick = apply;
  let lastCheck = Date.now();
  function resume() {
    if (
      document.visibilityState === "visible" &&
      Date.now() - lastCheck > 60000
    ) {
      lastCheck = Date.now();
      checkNow();
    }
  }
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("online", () => checkNow());
  checkNow();
}
