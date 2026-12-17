/* global document, window */
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
const base = process.env.EPLAN_PREVIEW_BASE || "http://127.0.0.1:4330";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const report = {
  scope:
    "Own approved cinematic shell, bounded actual CAD engine+renderer lesson; native account not injected, Studio guards/empty startup retained. No circuit physics/manufacturer certification.",
  checks: [],
  errors: [],
};
try {
  const c = await b.newContext({
    reducedMotion: "reduce",
    acceptDownloads: true,
  });
  await c.route("**/*", (r) =>
    new URL(r.request().url()).origin === new URL(base).origin &&
    !new URL(r.request().url()).pathname.startsWith("/api/")
      ? r.continue()
      : r.abort(),
  );
  const p = await c.newPage();
  p.on("pageerror", (e) => report.errors.push(e.message));
  await p.goto(base + "/?cinema=1");
  await p.locator("#cinema-stage").waitFor({ state: "visible" });
  assert.equal(await p.locator(".cinema-reference-brands a").count(), 5);
  assert.equal(await p.locator(".cinema-reference-footer a").count(), 9);
  for (const [w, h] of [
    [1440, 900],
    [320, 568],
    [568, 320],
  ]) {
    await p.setViewportSize({ width: w, height: h });
    for (const e of await p
      .locator(
        "#cinema-top-entry,.cinema-enter,#cinema-dock button,.cinema-reference-brands a,.cinema-reference-footer a",
      )
      .all()) {
      const r = await e.boundingBox();
      assert(
        r &&
          r.x >= -1 &&
          r.y >= -1 &&
          r.x + r.width <= w + 1 &&
          r.y + r.height <= h + 1,
      );
      assert(
        await e.evaluate((e) => {
          const r = e.getBoundingClientRect(),
            h = document.elementFromPoint(
              r.x + r.width / 2,
              r.y + r.height / 2,
            );
          return h === e || e.contains(h);
        }),
      );
    }
    await p.screenshot({
      path: "/tmp/eplan-sps-reference-" + w + "-" + h + ".png",
    });
  }
  report.checks.push(
    "Approved identity/five brands/centre entry/top entry/bottom dock/slim footer at3viewports and actual hit targets",
  );
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.locator("[data-cinema-action=motion]").click();
  await p.waitForFunction(
    () => !document.querySelector("#cinema-background").paused,
  );
  await p.locator("[data-cinema-action=motion]").click();
  assert(await p.locator("#cinema-background").evaluate((v) => v.paused));
  for (const l of ["en", "de", "yo", "pcm"]) {
    await p.locator("#cinema-actions-open").click();
    await p.locator("#cinema-language").selectOption(l);
    await p.keyboard.press("Escape");
    await p.locator("[data-cinema-action=learn]").click();
    await p.locator("#native-lesson-drawing").waitFor({ state: "visible" });
    assert.equal(
      await p.locator("#native-lesson-result").getAttribute("data-connected"),
      "true",
    );
    const before = await p.locator("#native-lesson-result").textContent();
    await p.locator("[data-lesson-action=move]").click();
    assert.notEqual(
      await p.locator("#native-lesson-result").textContent(),
      before,
    );
    assert.equal(
      await p.locator("#native-lesson-result").getAttribute("data-connected"),
      "true",
    );
    await p.locator("[data-lesson-action=rotate]").click();
    assert.equal(
      await p.locator("#native-lesson-result").getAttribute("data-connected"),
      "true",
    );
    const download = p.waitForEvent("download");
    await p.locator("[data-lesson-action=save]").click();
    const stream = await (await download).createReadStream();
    let raw = "";
    for await (const chunk of stream) raw += chunk;
    assert(
      await p.evaluate(
        (raw) =>
          (() => {
            const parsed = window.AdigunCADEngine.parseProject(raw);
            return parsed.valid && parsed.project.objects.length === 3;
          })(),
        raw,
      ),
    );
    await p.locator("[data-lesson-action=reset]").click();
    assert.equal(
      await p.locator("#native-lesson-result").textContent(),
      before,
    );
    await p.keyboard.press("Escape");
  }
  report.checks.push(
    "Four written native lessons: actual engine movement/rotation follows terminal attachment; real renderer; native JSON parse3objects and reset",
  );
  await p.locator("[data-cinema-action=search]").click();
  await p.locator("#cinema-dialog input").fill("");
  assert((await p.locator("#cinema-dialog div button").count()) >= 3);
  await p.keyboard.press("Escape");
  await p.locator("[data-cinema-action=guide]").click();
  assert.equal(await p.locator("#cinema-dialog a").count(), 3);
  await p.keyboard.press("Escape");
  await p.locator("[data-cinema-action=credits]").click();
  assert.match(await p.locator("#cinema-dialog").textContent(), /CC BY3.0/);
  await p.keyboard.press("Escape");
  await p.locator("#cinema-top-entry").click();
  await p.waitForFunction(() =>
    document.documentElement.hasAttribute("data-studio"),
  );
  assert.equal(await p.locator("#drawing").count(), 1);
  await p.locator("#eplan-workspace-gate").waitFor({ state: "visible" });
  assert(await p.locator("#app").evaluate((e) => e.inert));
  assert.equal(await p.locator("#projectTree [data-sheet]").count(), 0);
  assert.equal(await p.locator("#sheetTabs [data-sheet]").count(), 0);
  report.checks.push(
    "Search/guide/media credits and real guarded Studio route retained; no authenticated edit/save claim",
  );
  assert.deepEqual(report.errors, []);
  report.status = "passed";
  await c.close();
} finally {
  await b.close();
  report.status ||= "failed";
  await writeFile(
    "development/cinematic-native-evidence.json",
    JSON.stringify(report, null, 2) + "\n",
  );
}
console.log(JSON.stringify(report));
