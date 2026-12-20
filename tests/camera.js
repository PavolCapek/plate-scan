async (page) => {
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const check = (v, why) => {
    if (!v) throw Error(why);
  };
  const button = (n) => page.getByRole("button", { name: n, exact: true });
  const click = (name) => button(name).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    window.shares = [];
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async ({ video, audio }) => {
          if (
            window.deny ||
            audio !== false ||
            video.facingMode.ideal !== "environment"
          )
            throw new DOMException("Denied", "NotAllowedError");
          const canvas = document.createElement("canvas");
          canvas.width = 1080;
          canvas.height = 1920;
          const ctx = canvas.getContext("2d");
          const stream = canvas.captureStream(10);
          const track = (window.track = stream.getVideoTracks()[0]);
          const draw = () => {
            if (track.readyState === "ended") return;
            ctx.fillStyle = "#397a64";
            ctx.fillRect(0, 0, 1080, 1920);
            ctx.fillStyle = "white";
            ctx.font = "90px sans-serif";
            ctx.fillText("Test label", 100, 800);
            requestAnimationFrame(draw);
          };
          draw();
          return stream;
        },
      },
    });
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: () => true,
    });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async ({ files }) => {
        window.shares.push([
          files[0].type,
          navigator.userActivation.isActive,
          window.track.readyState,
        ]);
        throw new DOMException("Dismissed", "AbortError");
      },
    });
  });
  await page.reload();
  await click("Take photo");
  await click("Cancel");
  await page.waitForFunction(() => window.track?.readyState === "ended");
  await click("Take photo");
  await click("Capture & share");
  await page.locator("#import.primary").waitFor();
  const shares = await page.evaluate(() => window.shares);
  check(
    JSON.stringify(shares) === JSON.stringify([["image/jpeg", true, "ended"]]),
    "shutter activation or cleanup: " + JSON.stringify(shares),
  );
  const size = await page.locator("#photo").evaluate(async (img) => {
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  });
  check(
    size[0] === 1013 && size[1] > 1800,
    "resized with reference strip: " + size,
  );
  check(await page.locator("#status").isHidden(), "dismissal warning");
  await click("Start over");
  await page.evaluate(() => (window.deny = true));
  await click("Take photo");
  await page.getByText(/Camera preview unavailable/).waitFor();
  await page.locator("#capture").evaluate((input) => {
    input.addEventListener("click", (event) => {
      event.preventDefault();
      window.nativeRequested = true;
    });
  });
  await click("Use system camera");
  check(
    await page.evaluate(() => window.nativeRequested),
    "system camera fallback",
  );
  await page.locator("#capture").setInputFiles("docs/icon-512.png");
  await page.locator("#import.primary").waitFor();
  check(
    await page.evaluate(() => window.shares.length === 2),
    "native camera handoff",
  );
  check(!errors.length, JSON.stringify(errors));
  return { passed: true, shares, size, errors };
}
