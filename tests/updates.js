async (page) => {
  page.setDefaultTimeout(5000);
  const el = (id) => page.locator("#" + id);
  const check = (v, why) => {
    if (!v) throw Error(why);
  };
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  check(await el("updateDialog").isHidden(), "first install is not an update");
  const version = (await el("version").textContent()).split(" ")[1];
  // Simulate the receipt that a replacing worker leaves during activation.
  await page.evaluate(async (version) => {
    const cache = await caches.open("plate-scan-release-" + version);
    await cache.put("./.updated", new Response(version));
  }, version);
  await page.reload();
  await el("updateDialog").filter({ hasText: "Update successful" }).waitFor();
  check(
    (await el("updateDetail").textContent()).includes(version),
    "wrong version",
  );
  await el("dismissUpdate").click();

  // An unresponsive worker must not leave the UI locked or claim success.
  await page.addInitScript(() => {
    const service = new EventTarget();
    const waiting = new EventTarget();
    waiting.state = "installed";
    waiting.postMessage = (msg) => {
      window.sent = msg;
    };
    const registration = new EventTarget();
    registration.waiting = waiting;
    service.controller = {};
    service.register = async () => registration;
    Object.defineProperty(navigator, "serviceWorker", { value: service });
    const schedule = window.setTimeout;
    window.setTimeout = (fn, delay, ...args) => {
      if (delay === 12000) window.expire = fn;
      return schedule(fn, delay, ...args);
    };
  });
  await page.reload();
  await el("installUpdate").waitFor();
  check(await el("updateDialog").isHidden(), "repeated success on restart");
  await page.click("#addMeal");
  await el("manualAdd").click();
  await el("entryName").fill("Unsaved");
  await el("installUpdate").click();
  await el("updateDialog")
    .filter({ hasText: "Finish your scan or edit" })
    .waitFor();
  await el("dismissUpdate").click();
  check(
    (await el("entryName").inputValue()) === "Unsaved" &&
      !(await page.evaluate(() => window.sent)),
    "lost edit",
  );
  await el("discard").click();
  await el("setup").click();
  await el("checkUpdate").click();
  await el("updateDialog").filter({ hasText: "Installing update" }).waitFor();
  check(await page.evaluate(() => window.sent === "INSTALL"), "no install");
  await page.keyboard.press("Escape");
  check(
    (await el("updateDialog").isVisible()) &&
      (await el("checkUpdate").isDisabled()),
    "update interrupted",
  );
  await page.evaluate(() => window.expire());
  await el("updateDialog")
    .filter({ hasText: "Update not confirmed" })
    .waitFor();
  check(
    (await el("updateDetail").isVisible()) &&
      (await el("checkUpdate").isEnabled()),
    "no recovery",
  );
  await el("dismissUpdate").click();
  await page.locator("#dayView").click();
  await el("installUpdate").click();
  await el("updateDialog").filter({ hasText: "Installing update" }).waitFor();
  check(!errors.length, JSON.stringify(errors));
  return { passed: true, version, errors };
}
