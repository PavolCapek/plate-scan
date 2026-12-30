async (page) => {
  page.setDefaultTimeout(6000);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.click("#setup");
  await page.click("#scanSetup");
  await page.click("#autoShortcut");
  await page.locator("#shortcutStatus").filter({ hasText: "Connect Cloudflare" }).waitFor();
  await page.evaluate(async () => {
    const { saveCloud } = await import("./diary.mjs");
    const code = "x".repeat(43);
    await saveCloud({ code });
    const real = window.fetch;
    window.fetch = async (url, opts) => {
      if (!String(url).endsWith("/download")) return real(url, opts);
      if (!/^Bearer [a-f0-9]{64}$/.test(opts.headers.Authorization)) throw Error();
      const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("plate-scan/shortcut/file/" + code));
      const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const bytes = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new Uint8Array([1,2,3]));
      return new Response(new Blob([iv, bytes]));
    };
  });
  for (const id of ["autoShortcut", "saveShortcut"]) {
    const download = page.waitForEvent("download");
    await page.click("#" + id);
    const file = await download;
    if (file.suggestedFilename() !== "Scan food Auto.shortcut" || await file.failure())
      throw Error("Download failed");
  }
  await page.click("#instructions .close");
  await page.waitForFunction(() => !document.getElementById("saveShortcut").hasAttribute("href"));
  return { passed: true };
}
