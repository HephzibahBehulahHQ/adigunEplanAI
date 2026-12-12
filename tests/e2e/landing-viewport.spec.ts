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

test("learning keyboard navigation preserves the mounted native project", async ({
  page,
}) => {
  await page.goto("/#studio/indicator");
  await expect(page.locator("#projectTemplate")).toHaveValue("indicator");
  await page.locator("#createProject").click();
  await page.locator("#projectTree [data-sheet]").first().click();
  for (const control of await page.locator('[data-action="fit"]').all()) {
    if (await control.isVisible()) {
      await control.click();
      break;
    }
  }
  await page.locator("#collapseProject").click();
  await page.locator("[data-object]:visible").first().click();
  async function saveObjects() {
    const pending = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Save project locally", exact: true })
      .click();
    const download = await pending;
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
    return JSON.parse(Buffer.concat(chunks).toString()).objects;
  }
  const before = await saveObjects();
  expect(before.length).toBeGreaterThan(0);
  await page.locator(".hb-studio-link").click();
  await page.locator('[data-overview-tab="drawing"]').focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator('[data-overview-tab="wiring"]')).toBeFocused();
  await page.keyboard.press("Delete");
  await page.locator(".hb-studio-link").click();
  expect(await saveObjects()).toEqual(before);
});

test("language, appearance and native account/search controls work across views", async ({
  page,
}) => {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    expect(
      await page
        .locator(".hb-language option")
        .evaluateAll((options) =>
          options.map((option) => (option as HTMLOptionElement).value),
        ),
    ).toEqual(["en", "de", "yo", "pcm"]);
    for (const [locale, drawing] of [
      ["yo", "Yíyà"],
      ["pcm", "Draw am"],
    ]) {
      await page.locator(".hb-language").selectOption(locale);
      await expect(page.locator("#overview-drawing-tab")).toHaveText(drawing);
      await page.reload();
      await expect(page.locator(".hb-language")).toHaveValue(locale);
      await expect(page.locator("#overview-drawing-tab")).toHaveText(drawing);
    }
    await page.locator(".hb-language").selectOption("de");
    await expect(page.locator("#overview-drawing-tab")).toHaveText("Zeichnen");
    await page.locator(".hb-theme").click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-hb-theme",
      "light",
    );
    await expect(page.locator("#studioOverview")).toHaveCSS(
      "background-color",
      "rgb(237, 245, 250)",
    );
    await page.reload();
    await expect(page.locator(".hb-language")).toHaveValue("de");
    await expect(page.locator("html")).toHaveAttribute(
      "data-hb-theme",
      "light",
    );
    await page.locator(".hb-studio-link").click();
    await expect(page.locator("#app")).toHaveJSProperty("inert", false, {
      timeout: 60000,
    });
    if (width <= 650) await page.locator(".hb-preferences-opener").click();
    await page.locator(".hb-language").selectOption("yo");
    await expect(page.locator("#eplan-account-button")).toHaveText("Àkọọ́lẹ̀");
    await page.locator(".hb-language").selectOption("pcm");
    await expect(page.locator("#eplan-account-button")).toHaveText(
      "Your account",
    );
    await page.locator(".hb-language").selectOption("en");
    await expect(page.locator("#eplan-account-button")).toHaveText("Account");
    await page.locator(".hb-language").selectOption("de");
    await page.locator(".hb-theme").click();
    await expect(page.locator("html")).toHaveAttribute("data-hb-theme", "dark");
    await page.locator(".hb-theme").click();
    if (width <= 650) {
      await page.locator(".hb-preferences-close").click();
      await expect(page.locator("#hb-interface-preferences")).not.toBeVisible();
    }
    await page.locator("#eplan-account-button").click();
    await expect(page.locator("dialog[open]")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.locator("#openCommands").click();
    await page.locator("#commandSearch").fill("wire");
    const results = page.locator("#commandList .command-item:visible");
    await expect(results.first()).toBeVisible();
    await expect(results.first()).toContainText(/wire/i);
    await results.first().click();
    await expect(page.locator("#commands")).not.toBeVisible();
    await page.locator(".hb-studio-link").click();
    await expect(page.locator(".hb-language")).toHaveValue("de");
    await expect(page.locator("html")).toHaveAttribute(
      "data-hb-theme",
      "light",
    );
    await page.locator(".hb-language").selectOption("en");
    await page.locator(".hb-theme").click();
  }
});
