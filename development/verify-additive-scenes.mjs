/* global document */
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
const base = process.env.EPLAN_PREVIEW_BASE || "http://127.0.0.1:4330";
const b = await chromium.launch({
  ...(process.env.CI ? {} : { executablePath: "/usr/bin/chromium" }),
  args: ["--no-sandbox"],
});
const c = await b.newContext({ reducedMotion: "reduce" });
await c.route("**/*", (r) =>
  new URL(r.request().url()).origin === new URL(base).origin &&
  !new URL(r.request().url()).pathname.startsWith("/api/")
    ? r.continue()
    : r.abort(),
);
const p = await c.newPage(),
  errors = [];
p.on("pageerror", (e) => errors.push(e.message));
const evidence = [];
try {
  await p.goto(base + "/?cinema=1");
  await p.locator("#cinema-stage").waitFor({ state: "visible" });
  assert.match(
    await p.locator("#cinema-background").getAttribute("poster"),
    /chicago-aerial.jpg$/,
  );
  for (const scene of ["city", "automation", "carving"]) {
    await p.locator("#cinema-actions-open").click();
    assert.equal(await p.locator("#cinema-scene option").count(), 3);
    if (scene === "city")
      assert.equal(await p.locator("#cinema-scene").inputValue(), "city");
    await p.locator("#cinema-scene").selectOption(scene);
    await p.keyboard.press("Escape");
    await p.waitForFunction(
      () => document.querySelector("#cinema-background").readyState >= 1,
    );
    for (const [w, h] of [
      [1440, 900],
      [320, 568],
    ]) {
      await p.setViewportSize({ width: w, height: h });
      await p.screenshot({
        path: "/tmp/eplan-additive-" + scene + "-" + w + "-" + h + ".png",
      });
    }
    await p.locator("[data-cinema-action=motion]").click();
    await p.waitForFunction(() => {
      const v = document.querySelector("#cinema-background");
      return (
        !v.paused &&
        v.videoWidth > 0 &&
        v.readyState >= 2 &&
        v.currentTime > 0.1
      );
    });
    const metadata = await p
      .locator("#cinema-background")
      .evaluate((v) => ({
        source: v.currentSrc,
        width: v.videoWidth,
        height: v.videoHeight,
        currentTime: v.currentTime,
        muted: v.muted,
      }));
    assert(metadata.muted);
    await p.locator("[data-cinema-action=motion]").click();
    assert(await p.locator("#cinema-background").evaluate((v) => v.paused));
    evidence.push({
      scene,
      metadata,
      status: "decoded playback+pause and preserved frame passed",
    });
  }
  await p.locator("[data-cinema-action=credits]").click();
  assert.match(
    await p.locator("#cinema-dialog").textContent(),
    /no_kids_for_dads/,
  );
  assert.match(await p.locator("#cinema-dialog").textContent(), /designboom/);
  assert.match(
    await p.locator("#cinema-dialog").textContent(),
    /Life with Neil/,
  );
  await p.keyboard.press("Escape");
  assert.deepEqual(errors, []);
  await writeFile(
    "development/additive-scenes-evidence.json",
    JSON.stringify(
      {
        status: "passed",
        defaultPreserved:
          "Original Chicago MP4/poster remains default, additional scenes optional",
        evidence,
        errors,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(JSON.stringify({ status: "passed", scenes: evidence }));
} finally {
  await b.close();
}
