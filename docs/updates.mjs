export const version = "2.0.0";

export function setupUpdates(canReload) {
  const byId = (id) => document.getElementById(id);
  const check = byId("checkUpdate");
  const install = byId("installUpdate");
  const notice = byId("updateNotice");
  const status = byId("updateStatus");
  const info = byId("updateInfo");
  byId("version").textContent = "Version " + version;
  const service = navigator.serviceWorker;
  if (!service) {
    check.disabled = true;
    status.textContent = "Open in Safari over HTTPS to check for updates.";
    return;
  }
  let registration,
    ready = false,
    changed = false,
    requested = false;
  let hadController = !!service.controller;
  function offer() {
    ready = true;
    notice.hidden = false;
    info.textContent = "Update available";
    check.textContent = install.textContent = "Update now";
    status.textContent = "Saved meals stay on this device.";
  }
  function apply() {
    if (!canReload()) {
      status.textContent = info.textContent = "Finish your scan or edit first.";
      return;
    }
    if (changed) {
      location.reload();
      return;
    }
    const waiting = registration?.waiting;
    if (!waiting) {
      status.textContent = "Finishing download. Try again shortly.";
      return;
    }
    requested = true;
    install.disabled = check.disabled = true;
    status.textContent = info.textContent = "Updating…";
    waiting.postMessage("INSTALL");
    setTimeout(() => {
      if (requested) {
        requested = false;
        install.disabled = check.disabled = false;
        status.textContent = info.textContent =
          "Reopen Plate Scan to finish the update.";
      }
    }, 12000);
  }
  service.addEventListener("controllerchange", () => {
    if (!hadController && !requested) {
      hadController = true;
      return;
    }
    changed = true;
    if (requested && canReload()) location.reload();
    else {
      requested = false;
      install.disabled = check.disabled = false;
      offer();
    }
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
