async (page) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForFunction(
    () => !!document.querySelector("#describe").onclick,
  );
  const locked = await page.evaluate(() => {
    const viewport = document.querySelector('meta[name="viewport"]').content;
    return (
      [
        "initial-scale=1",
        "minimum-scale=1",
        "maximum-scale=1",
        "user-scalable=no",
      ].every((rule) => viewport.split(",").includes(rule)) &&
      !document.dispatchEvent(new Event("gesturestart", { cancelable: true }))
    );
  });
  if (!locked) throw Error("Missing viewport or gesture limits");
  for (const button of ["#describe", "#scanSetup"]) {
    await page.click(button === "#describe" ? "#addMeal" : "#setup");
    await page.click(button);
    const dialog = page.locator("dialog[open]");
    const blurred = await dialog.evaluate((el) => {
      const style = getComputedStyle(el, "::backdrop");
      return (style.backdropFilter || style.webkitBackdropFilter)?.includes(
        "blur(",
      );
    });
    if (!blurred) throw Error("Missing backdrop blur for " + button);
    await dialog.evaluate((el) => el.close());
  }
}
