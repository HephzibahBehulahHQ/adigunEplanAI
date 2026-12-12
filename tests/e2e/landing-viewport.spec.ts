import { test, expect } from "@playwright/test";

test("the public learning view keeps native examples and company destinations reachable", async ({
  page,
}) => {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 568],
    [568, 320],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.locator("#studioPreview")).toHaveJSProperty(
      "naturalWidth",
      1600,
    );
    const layout = await page.evaluate(() => {
      const box = (selector: string) =>
        document.querySelector(selector)!.getBoundingClientRect();
      return {
        width: document.documentElement.scrollWidth,
        height: document.documentElement.scrollHeight,
        header: box("#hb-company-header").bottom,
        contentTop: box("#studioOverview").top,
        contentBottom: box("#studioOverview").bottom,
        footerTop: box("#hb-company-footer").top,
        footerBottom: box("#hb-company-footer").bottom,
      };
    });
    expect(layout.width).toBeLessThanOrEqual(width + 1);
    expect(layout.height).toBeLessThanOrEqual(height + 1);
    expect(layout.contentTop).toBeGreaterThanOrEqual(layout.header - 1);
    expect(layout.contentBottom).toBeLessThanOrEqual(layout.footerTop + 1);
    expect(layout.footerBottom).toBeLessThanOrEqual(height + 1);
    for (const key of ["drawing", "wiring", "examples"]) {
      await page.locator(`[data-overview-tab="${key}"]`).click();
      await expect(
        page.locator(`[data-overview-panel="${key}"]`),
      ).toBeVisible();
      const link = page.locator(`[data-overview-panel="${key}"] a`);
      expect(
        await link.evaluate((element) => {
          const r = element.getBoundingClientRect();
          return (
            r.bottom <= innerHeight &&
            element.contains(
              document.elementFromPoint(
                r.left + r.width / 2,
                r.top + r.height / 2,
              ),
            )
          );
        }),
      ).toBe(true);
    }
    for (const link of await page
      .locator("#hb-company-header a,#hb-company-footer a")
      .all()) {
      expect(
        await link.evaluate((element) => {
          const r = element.getBoundingClientRect();
          return (
            r.left >= 0 &&
            r.right <= innerWidth + 1 &&
            r.top >= 0 &&
            r.bottom <= innerHeight + 1 &&
            element.contains(
              document.elementFromPoint(
                r.left + r.width / 2,
                r.top + r.height / 2,
              ),
            )
          );
        }),
      ).toBe(true);
    }
  }
});
