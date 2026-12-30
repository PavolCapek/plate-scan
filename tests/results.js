async (page) => {
  page.setDefaultTimeout(6000);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.evaluate(async () => {
    const { saveCloud } = await import("./diary.mjs");
    await saveCloud({ code: "x".repeat(43) });
    window.polls = 0;
    window.reads = 0;
    window.invalid = [];
    Object.defineProperty(navigator, "canShare", { value: () => true });
    Object.defineProperty(navigator, "share", {
      value: async () => {
        if (window.mode === "pending")
          return new Promise((resolve) => (window.finishShare = resolve));
        throw new DOMException("Dismissed", "AbortError");
      },
    });
    Object.defineProperty(navigator, "clipboard", {
      value: {
        readText: async () => {
          window.reads++;
          return "";
        },
      },
    });
    const real = window.fetch;
    window.fetch = async (url, opts) => {
      if (!String(url).endsWith("/take")) return real(url, opts);
      const { scan, started } = JSON.parse(opts.body);
      if (
        !/^Bearer [a-f0-9]{64}$/.test(opts.headers.Authorization) ||
        !Number.isInteger(started) ||
        !/^\d{6}$/.test(scan) ||
        opts.body.includes("Rice")
      )
        window.invalid.push("request");
      window.polls++;
      if (window.mode === "slow") return new Response(null, { status: 204 });
      if (window.mode === "offline") throw Error("offline");
      if (window.polls === 1) return new Response(null, { status: 204 });
      return Response.json({
        kind: "plate",
        scan: window.mode === "stale" ? "000000" : scan,
        name: "Lunch",
        items: [{ name: "Rice", g: 150, kcal: 195 }],
      });
    };
  });
  await page.click("#addMeal");
  await page.click("#describe");
  await page.fill("#description", "Rice");
  await page.click("#submitDescription");
  await page.waitForSelector("#shareStatus.waiting");
  if (
    !(await page.isVisible("#import.secondary")) ||
    !(await page.isVisible("#forward.secondary"))
  )
    throw Error("Manual controls promoted during automatic import");
  await page.waitForSelector("#review");
  await page.click("#discard");
  await page.evaluate(() => (window.mode = "stale"));
  await page.locator("#gallery").setInputFiles("docs/icon-512.png");
  await page.locator("#forward").click();
  await page.locator("#status").filter({ hasText: "match" }).waitFor();
  await page.click("#send .reset");
  await page.evaluate(() => (window.mode = "offline"));
  await page.locator("#gallery").setInputFiles("docs/icon-512.png");
  await page.locator("#forward").click();
  await page.locator("#guide").filter({ hasText: "Retrying" }).waitFor();
  await page.evaluate(() => {
    window.mode = "online";
    window.dispatchEvent(new Event("online"));
  });
  await page.waitForSelector("#review");
  await page.click("#discard");
  await page.evaluate(() => (window.mode = "pending"));
  await page.locator("#gallery").setInputFiles("docs/icon-512.png");
  await page.click("#forward");
  await page.waitForSelector("#review");
  await page.evaluate(() => window.finishShare());
  await page.waitForSelector("#review");
  if (await page.evaluate(() => window.reads || window.invalid.length))
    throw Error("Clipboard access or wrong request");
  await page.click("#discard");
  await page.evaluate(() => (window.mode = "slow"));
  await page.click("#describe");
  await page.fill("#description", "Lunch");
  await page.click("#submitDescription");
  await page.waitForSelector("#shareStatus.waiting");
  await page.evaluate(() => {
    const now = Date.now();
    Date.now = () => now + 301000;
    window.dispatchEvent(new Event("focus"));
  });
  await page.waitForSelector("#import.primary");
  if (!(await page.textContent("#guide")).includes("timed out"))
    throw Error("missing timeout fallback");
  return { passed: true };
}
