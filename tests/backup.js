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
    const files = new Map();
    let pending,
      number = 0;
    window.stats = { uploads: 0, deletes: 0, connected: false };
    window.fetch = async (url, options = {}) => {
      if (!String(url).startsWith("https://www.googleapis.com/"))
        return real(url, options);
      if (
        options.headers.Authorization !== "Bearer fake-token" ||
        options.cache !== "no-store"
      )
        throw Error("Drive authorization");
      if (window.expired) return new Response("", { status: 401 });
      const { pathname, searchParams } = new URL(url);
      const id = pathname.split("/").pop();
      const json = (data) => new Response(JSON.stringify(data));
      if (id === "about") {
        window.stats.connected = true;
        return json({
          user: { permissionId: "account", displayName: "Test account" },
        });
      }
      switch (options.method) {
        case "POST": {
          pending = JSON.parse(options.body);
          if (
            pending.parents[0] !== "appDataFolder" ||
            !pending.name.endsWith(".pending")
          )
            throw Error("wrong folder");
          return new Response(null, {
            headers: {
              Location:
                "https://www.googleapis.com/upload/drive/v3/files?upload_id=test",
            },
          });
        }
        case "PUT": {
          const bytes = options.body;
          if (new TextDecoder().decode(bytes).includes("Test lunch"))
            throw Error("plaintext");
          const file = {
            id: String(++number),
            size: String(bytes.length),
            name: pending.name,
            createdTime: new Date().toISOString(),
          };
          files.set(file.id, { file, bytes });
          return json(file);
        }
        case "PATCH":
          files.get(id).file.name = JSON.parse(options.body).name;
          window.stats.uploads++;
          return json({});
        case "DELETE":
          if (!files.delete(id)) throw Error("missing backup");
          window.stats.deletes++;
          return new Response(null, { status: 204 });
        default:
          if (id === "files" && searchParams.get("spaces") === "appDataFolder")
            return json({
              files: Array.from(files.values(), (row) => row.file),
            });
          if (window.corrupt && searchParams.get("alt") === "media")
            return new Response(new Uint8Array(files.get(id).bytes.length));
          if (searchParams.get("alt") === "media")
            return new Response(files.get(id).bytes);
          throw Error("unexpected Drive request");
      }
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
    await page.evaluate(() => !window.google && !stats.connected),
    "Google contacted during file export",
  );
  await page.context().setOffline(false);
  await page.evaluate(() => {
    window.google = {
      accounts: {
        oauth2: {
          initTokenClient(opts) {
            if (
              opts.scope !== "https://www.googleapis.com/auth/drive.appdata" ||
              opts.include_granted_scopes !== false
            )
              throw Error("scope");
            return {
              requestAccessToken() {
                opts.callback({ access_token: "fake-token", expires_in: 3600 });
              },
            };
          },
          hasGrantedAllScopes() {
            return true;
          },
        },
      },
    };
  });
  await click("driveConnect");
  await status("Allow access");
  await click("driveConnect");
  await el("driveActions").waitFor();
  await click("driveAuto");
  await unlock();
  await status("Backup verified");
  await click("backupClose");
  await page.locator(".close").click();
  await page.context().setOffline(true);
  await page.evaluate(() => diary.saveMeal({ ...entry, id: "second" }));
  await page.context().setOffline(false);
  await page.waitForFunction(() => stats.uploads === 2 && stats.deletes === 1);
  await click("setup");
  await click("openBackup");
  await click("driveAuto");
  await page.evaluate(() => diary.removeMeal("meal"));
  await click("driveRestore");
  await click("chooseCopy");
  await unlock(true);
  await el("incomingSummary").filter({ hasText: "2 meals" }).waitFor();
  await click("replaceDiary");
  await status("Diary restored");
  check(
    await page.evaluate(async () => (await diary.listMeals()).length === 2),
    "Drive restore",
  );
  await click("driveSave");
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
  await click("driveReset");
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
  await el("driveAuto").filter({ hasText: "Turn off" }).waitFor();
  await page.evaluate(() => diary.saveMeal({ ...entry, id: "after-reset" }));
  await page.waitForFunction(() => stats.uploads === 4 && stats.deletes === 2);
  await click("driveRestore");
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
  await click("driveRestore");
  await el("backupList").selectOption({ index: 1 });
  await click("chooseCopy");
  await unlock(true);
  await el("incomingSummary").filter({ hasText: "2 meals" }).waitFor();
  await click("backupBack");
  await page.evaluate(() => (window.expired = true));
  await click("driveRestore");
  await status("expired");
  await el("driveConnect").waitFor();
  check(
    await page.evaluate(
      () =>
        !JSON.stringify(localStorage).match(
          /fake-token|only for testing|replacement password|Test lunch/,
        ),
    ),
    "local storage leak",
  );
  check(!errors.length, errors.join(","));
  return {
    passed: true,
    drive: await page.evaluate(() => stats),
    offline: true,
  };
}
