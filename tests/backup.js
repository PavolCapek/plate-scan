async (page) => {
  page.setDefaultTimeout(11000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.setViewportSize({ width: 320, height: 645 });
  const el = (id) => page.locator("#" + id);
  const click = (id) => el(id).click();
  const check = (v, why) => {
    if (!v) throw Error(why);
  };
  const pass = "only for testing";
  async function unlock(restore = false, value = pass) {
    await el("backupPassword").fill(value);
    if (!restore) await el("backupRepeat").fill(value);
    await click("unlockCopy");
  }
  const status = (text) =>
    el("backupStatus").filter({ hasText: text }).waitFor();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", { value: () => true });
    Object.defineProperty(navigator, "share", {
      value: async ({ files }) => {
        window.bytes = await files[0].arrayBuffer();
      },
    });
    const real = window.fetch;
    const files = JSON.parse(sessionStorage.getItem("mock") || "[]");
    window.stats = JSON.parse(
      sessionStorage.getItem("stats") ||
        '{"uploads":0,"deletes":0,"connected":false}',
    );
    const save = () => {
      sessionStorage.setItem("mock", JSON.stringify(files));
      sessionStorage.setItem("stats", JSON.stringify(window.stats));
    };
    window.fetch = async (url, options = {}) => {
      if (
        !String(url).startsWith(
          "https://plate-scan-backup.platescan-pc-518317.workers.dev/",
        )
      )
        return real(url, options);
      if (options.headers.Authorization !== "Bearer " + "X".repeat(43))
        return new Response(null, { status: 401 });
      if (!navigator.onLine) throw TypeError("Offline");
      window.stats.connected = true;
      const [, , id, part] = new URL(url).pathname.split("/");
      const file = files.find((f) => f.id === id);
      const json = (data) => new Response(JSON.stringify(data));
      if (!id && options.method === "GET")
        return json(files.filter((f) => f.ready).reverse());
      if (!id) {
        const copy = {
          ...JSON.parse(options.body),
          id: crypto.randomUUID(),
          createdTime: Date.now(),
        };
        files.push(copy);
        return json(copy);
      }
      if (part === "verify") {
        file.ready = true;
        stats.uploads++;
        const previous = files.find(
          (f) =>
            f !== file &&
            f.ready &&
            f.day === file.day &&
            f.device === file.device,
        );
        if (previous) {
          files.splice(files.indexOf(previous), 1);
          stats.deletes++;
        }
        save();
        return new Response(null, { status: 204 });
      }
      if (options.method === "PUT") {
        if (new TextDecoder().decode(options.body).includes("Test lunch"))
          throw Error("plaintext");
        file.bytes = Array.from(options.body);
        return new Response(null, { status: 204 });
      }
      return new Response(
        window.corrupt ? new Uint8Array(file.size) : new Uint8Array(file.bytes),
      );
    };
  });
  await page.reload();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const diary = (window.diary = await import("./diary.mjs"));
    const { recommendations } = await import("./targets.mjs");
    const profile = {
      age: 35,
      sex: "male",
      height: 180,
      weight: 80,
      goal: "maintain",
      activity: "inactive",
      training: "none",
      pace: null,
    };
    const values = {
      kcal: 340,
      protein: 24,
      carbs: 2,
      fat: 26,
      fibre: null,
      sugar: 0,
      saturated: 10,
    };
    const entry = (window.entry = {
      id: "meal",
      when: "2026-03-15T12:09",
      created: 1,
      weights: [1],
      share: 1,
      food: { kind: "manual", name: "Test lunch", basis: 1, values },
      values,
    });
    await diary.saveMeal(entry);
    await diary.saveFood(diary.libraryFood(entry));
    await diary.saveTargets(
      profile,
      recommendations(profile).targets,
      "2026-03-01",
    );
    await diary.saveTargets(
      { ...profile, weight: 75 },
      recommendations({ ...profile, weight: 75 }).targets,
      "2026-03-10",
    );
    window.original = (await diary.snapshot()).data;
  });
  await click("setup");
  await click("openBackup");
  check(
    await el("backupDialog").evaluate((d) => d.scrollWidth <= d.clientWidth),
    "mobile overflow",
  );
  await page.context().setOffline(true);
  await click("fileExport");
  await unlock();
  await el("backupReady").waitFor();
  await click("shareCopy");
  await page.evaluate(async () => {
    await diary.removeMeal("meal");
    await diary.removeFood("test lunch");
  });
  await click("backupBack");
  const file = async () =>
    page.evaluate(() => {
      const input = document.getElementById("backupFile");
      const dt = new DataTransfer();
      dt.items.add(new File([window.bytes], "test.platescan"));
      input.files = dt.files;
      input.dispatchEvent(new Event("change"));
    });
  await file();
  await unlock(true, "incorrect password");
  await status("Wrong password");
  check(
    await page.evaluate(async () => !(await diary.listMeals()).length),
    "wrong password modified diary",
  );
  await unlock(true);
  await el("backupPreview").waitFor();
  await page.evaluate(() => diary.saveMeal({ ...entry, id: "concurrent" }));
  await click("replaceDiary");
  await status("Diary changed");
  check(
    await page.evaluate(
      async () => (await diary.listMeals())[0].id === "concurrent",
    ),
    "concurrent edit lost",
  );
  await click("backupBack");
  await file();
  await unlock(true);
  await click("replaceDiary");
  await status("Diary restored");
  check(
    await page.evaluate(
      async () =>
        JSON.stringify((await diary.snapshot()).data) ===
        JSON.stringify(original),
    ),
    "file round trip",
  );
  check(
    await page.evaluate(() => !stats.connected),
    "Cloudflare contacted during file export",
  );
  await page.context().setOffline(false);
  await click("checkCorrections");
  check(
    await el("connectionCode").evaluate((el) => el === document.activeElement),
    "connect from corrections",
  );
  await el("connectionCode").fill("Y".repeat(43));
  await click("cloudConnect");
  await status("Check your connection code");
  await el("connectionCode").fill("X".repeat(43));
  await click("cloudConnect");
  await el("cloudActions").waitFor();
  await click("checkCorrections");
  await el("unlockTitle").filter({ hasText: "Automatic backup" }).waitFor();
  await click("backupBack");
  await click("cloudAuto");
  await unlock();
  await status("Backup verified");
  await click("checkCorrections");
  await el("correctionStatus")
    .filter({ hasText: "No new corrections" })
    .waitFor();
  await click("backupClose");
  await page.locator("#dayView").click();
  await page.context().setOffline(true);
  await page.evaluate(() => diary.saveMeal({ ...entry, id: "second" }));
  await page.context().setOffline(false);
  await page.reload();
  await page.evaluate(async () => {
    window.diary = await import("./diary.mjs");
    window.entry = (await diary.listMeals()).find((m) => m.id === "meal");
  });
  await page.waitForFunction(() => stats.uploads === 2 && stats.deletes === 1);
  await click("setup");
  await click("openBackup");
  await click("cloudAuto");
  await page.evaluate(() => diary.removeMeal("meal"));
  await click("cloudRestore");
  await click("chooseCopy");
  await unlock(true);
  await el("incomingSummary").filter({ hasText: "2 meals" }).waitFor();
  await click("replaceDiary");
  await status("Diary restored");
  check(
    await page.evaluate(async () => (await diary.listMeals()).length === 2),
    "Cloudflare restore",
  );
  await click("cloudSave");
  await unlock(false, "another password");
  await status("Wrong password");
  check(
    await page.evaluate(() => stats.uploads === 2 && stats.deletes === 1),
    "overwrote backup with wrong password",
  );
  await click("backupBack");
  const newPassword = "replacement password";
  const before = await page.evaluate(async () => ({
    settings: JSON.stringify(localStorage),
    diary: JSON.stringify(await diary.snapshot()),
  }));
  await page.click("#manageCloud summary");
  await click("cloudReset");
  await page.evaluate(() => (window.corrupt = true));
  await unlock(false, newPassword);
  await status("verification failed");
  check(
    (await page.evaluate(() => JSON.stringify(localStorage))) ===
      before.settings,
    "failed reset changed settings",
  );
  await page.evaluate(() => (window.corrupt = false));
  await unlock(false, newPassword);
  await status("Password reset");
  check(
    (await page.evaluate(async () =>
      JSON.stringify(await diary.snapshot()),
    )) === before.diary,
    "reset changed local records",
  );
  await el("cloudAuto").filter({ hasText: "Turn off" }).waitFor();
  await page.evaluate(() => diary.saveMeal({ ...entry, id: "after-reset" }));
  await page.waitForFunction(() => stats.uploads === 4 && stats.deletes === 2);
  await click("cloudRestore");
  await el("backupChoose").waitFor();
  check(
    (await el("backupList").locator("option").count()) === 2,
    "lost prior backup",
  );
  await click("chooseCopy");
  await unlock(true);
  await status("Wrong password");
  await unlock(true, newPassword);
  await el("incomingSummary").filter({ hasText: "3 meals" }).waitFor();
  await click("backupBack");
  await click("cloudRestore");
  await el("backupList").selectOption({ index: 1 });
  await click("chooseCopy");
  await unlock(true);
  await el("incomingSummary").filter({ hasText: "2 meals" }).waitFor();
  await click("backupBack");
  await click("cloudDisconnect");
  await status("Disconnected");
  await page.reload();
  check(
    await page.evaluate(
      async () => !(await (await import("./diary.mjs")).loadCloud()),
    ),
    "forgotten credentials persisted",
  );
  check(
    await page.evaluate(
      () =>
        !JSON.stringify(localStorage).match(
          /X{43}|only for testing|replacement password|Test lunch/,
        ),
    ),
    "local storage leak",
  );
  check(!errors.length, errors.join(","));
  return {
    passed: true,
    cloud: await page.evaluate(() => stats),
    offline: true,
  };
}
