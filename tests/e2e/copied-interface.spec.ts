import { test, expect } from "@playwright/test";
import fs from "node:fs";
import crypto from "node:crypto";
import DxfParser from "dxf-parser";
import { calculateRecord } from "../../packages/engineering-core/calculations.ts";
import type { Locator, Page } from "@playwright/test";

const editorExampleIds = [
  "eng0601",
  "indicator",
  "relay",
  "hardware-plc-input",
  "hardware-plc-io",
  "hardware-relay",
  "hardware-sensor",
  "hardware-sitop",
  "two-floor-workshop",
  "dc-voltage-divider",
  "dc-parallel-loads",
  "residential-ground-floor",
  "pv-conversion-interface",
  "analog-io-loopback",
  "auxiliary-din-panel",
  "dc-coil-suppression",
  "emergency-lighting-plan",
  "remote-sensor-cable",
];

// Keep editor regression tests independent of the live account provider.
test.beforeEach(async ({ page }) => {
  // Native save/reopen coverage uses the supported download fallback; the account suite separately tests the picker adapter.
  await page.addInitScript(() =>
    Object.defineProperty(window, "showSaveFilePicker", {
      value: undefined,
      writable: true,
      configurable: true,
    }),
  );
  await page.route("**/api/account", async (route) => {
    const data = route.request().postDataJSON();
    if (data?.step !== "guest") return route.fallback();
    await route.fulfill({ json: { step: "guest", remainingMs: 240_000 } });
  });
});

test("approved cinematic entrance and studio switch in the same tab; presets remain native", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "AdigunEplanAI", exact: true }),
  ).toBeVisible();
  await expect(page.locator("#app")).toBeHidden();
  await page.locator("#cinema-stage .cinema-enter").click();
  await expect(page).toHaveURL(/#studio$/);
  await expect(page.locator("#app")).toBeVisible();
  await addSectionSheetAfterCreate(page);
  await page.getByRole("link", { name: "Back to Overview" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(1);
  expect(page.context().pages()).toHaveLength(1);
  await page.goto("/#studio/indicator");
  await expect(page.locator("#projectTemplate")).toHaveValue("indicator");
});

async function addSectionSheetAfterCreate(page: Page) {
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
}

test("expired guests can open Eplan registration and enter an email code", async ({
  page,
}) => {
  let intent;
  await page.route("**/api/account", async (route) => {
    const data = route.request().postDataJSON();
    if (data.step === "guest") {
      await route.fulfill({ json: { step: "guest", remainingMs: 0 } });
    } else if (data.step === "begin") {
      intent = data.mode;
      await route.fulfill({ json: { step: "verify" } });
    } else {
      expect(data.code).toBe("12345678");
      await route.fulfill({ json: { step: "registered" } });
    }
  });
  await page.goto("/#studio");
  await expect(page.getByText(/four-minute guest trial ended/)).toBeVisible();
  await expect(page.locator("#app")).toHaveAttribute("inert", "");
  await page.locator("#eplan-workspace-gate button").click();
  const dialog = page.getByRole("dialog", { name: "Account" });
  await dialog
    .locator(".account-modes")
    .getByRole("button", { name: "Register" })
    .click();
  await dialog.locator('input[name="email"]').fill("eplan-test@example.test");
  await dialog
    .locator('input[name="password"]')
    .fill("A synthetic preview password");
  await dialog
    .getByRole("form", { name: "Account credentials" })
    .getByRole("button", { name: "Register", exact: true })
    .click();
  expect(intent).toBe("register");
  await dialog
    .getByRole("textbox", { name: "Email verification code" })
    .fill("12345678");
  await dialog.getByRole("button", { name: "Verify code" }).click();
  await expect(dialog.getByText(/Account verified/)).toBeVisible();
  await expect(page.locator("#app")).toHaveAttribute("inert", "");
});

test("compact workspace keeps guest and verified account drafts isolated", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const owners = {
    "a@example.test": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "b@example.test": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  } as const;
  const backend = "https://fqcbfnktdvqojyezxeis.supabase.co";
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const sessions = Object.entries(owners).map(([email, id]) => ({
    user: {
      id,
      email,
      aud: "authenticated",
      is_anonymous: false,
      user_metadata: {},
      app_metadata: {},
    },
    access_token: `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: id, exp: Math.floor(Date.now() / 1000) + 3600 })}.mock`,
    refresh_token: `refresh-${id}`,
  }));
  let email = "";
  let failCloudSave = false;
  let cloudRow:
    | {
        owner_id: string;
        native_project_id: string;
        payload: { name: string };
        revision: number;
        updated_at: string;
      }
    | undefined;
  await page.route("**/api/account", async (route) => {
    const data = route.request().postDataJSON();
    if (data.step === "guest")
      return route.fulfill({
        json: { step: "guest", remainingMs: data.allowStart ? 240000 : 0 },
      });
    if (data.step === "begin") {
      email = data.email;
      return route.fulfill({ json: { step: "verify" } });
    }
    return route.fulfill({
      json: {
        step: "signed-in",
        session: sessions.find((session) => session.user.email === email),
      },
    });
  });
  await page.route(`${backend}/**`, async (route) => {
    const token = route.request().headers().authorization;
    const session = sessions.find(
      (item) => token === `Bearer ${item.access_token}`,
    );
    const path = new URL(route.request().url()).pathname;
    if (!session)
      return route.fulfill({ status: 401, json: { message: "Unauthorized" } });
    if (path.endsWith("/auth/v1/user"))
      return route.fulfill({ json: session.user });
    if (path.endsWith("/adiguneplanai_has_verified_product_session"))
      return route.fulfill({ json: true });
    if (path.endsWith("/auth/v1/logout")) return route.fulfill({ status: 204 });
    if (path.endsWith("/rest/v1/projects")) {
      if (failCloudSave && route.request().method() === "PATCH")
        return route.fulfill({ status: 503, json: {} });
      if (route.request().method() === "POST") {
        cloudRow = {
          ...route.request().postDataJSON(),
          owner_id: session.user.id,
          revision: 1,
          updated_at: "2026-11-28T22:00:00Z",
        };
        return route.fulfill({ json: [cloudRow] });
      }
      const search = new URL(route.request().url()).searchParams;
      const rows = cloudRow?.owner_id === session.user.id ? [cloudRow] : [];
      return route.fulfill({
        json:
          search.get("native_project_id") === "like.studio:*"
            ? rows.map((row) => ({ ...row, name: row.payload.name }))
            : rows,
      });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto("/#studio");
  const workspace = page.locator("#app");
  const tree = page.locator("#projectTree");
  const dialog = page.getByRole("dialog", { name: "Account" });
  async function create(name: string) {
    await page.locator('[data-action="new"]').first().click();
    await page.locator("#newProjectName").fill(name);
    await page.locator("#createProject").click();
    await addSectionSheet(page);
  }
  async function signIn(address: string) {
    const gate = page.locator("#eplan-workspace-gate button");
    if (!(await dialog.isVisible()))
      await (
        (await gate.isVisible()) ? gate : page.locator("#eplan-account-button")
      ).click();
    await dialog
      .locator(".account-modes")
      .getByRole("button", { name: "Sign in", exact: true })
      .click();
    await dialog.locator('input[name="email"]').fill(address);
    await dialog
      .locator('input[name="password"]')
      .fill("Synthetic sign-in password");
    await dialog
      .getByRole("form", { name: "Account credentials" })
      .getByRole("button", { name: "Sign in", exact: true })
      .click();
    await dialog
      .getByRole("textbox", { name: "Email verification code" })
      .fill("12345678");
    await dialog.getByRole("button", { name: "Verify code" }).click();
    await expect(dialog).toBeHidden();
    await expect(workspace).not.toHaveAttribute("inert", "");
  }
  async function signOut() {
    await page.locator("#eplan-account-button").click();
    await dialog.getByRole("button", { name: "Sign out of this app" }).click();
    const unsaved = dialog.getByRole("button", {
      name: "Sign out without saving",
      exact: true,
    });
    if (await unsaved.isVisible()) await unsaved.click();
    await expect(workspace).toHaveAttribute("inert", "");
  }
  await create("Guest draft");
  await signIn("a@example.test");
  await expect(tree).not.toContainText("Guest draft");
  await create("Account A draft");
  await page.locator('[data-draw="line"]').click();
  const start = await sheetPoint(page, 360, 240),
    end = await sheetPoint(page, 560, 340);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(1);
  await page.locator("#eplan-account-button").click();
  await dialog.locator('[data-account-view="projects"]').click();
  await dialog.getByRole("button", { name: "Save to my cloud" }).click();
  await expect(
    dialog.getByText("Project snapshot saved to cloud."),
  ).toBeVisible();
  expect(cloudRow?.native_project_id).toMatch(/^studio:/);
  await page.keyboard.press("Escape");
  await signOut();
  await expect(tree).not.toContainText("Account A draft");
  await signIn("b@example.test");
  await expect(tree).not.toContainText("Account A draft");
  await expect(page.locator('[data-action="undo"]')).toBeDisabled();
  await create("Account B draft");
  await signOut();
  await signIn("a@example.test");
  await expect(tree).not.toContainText("Account A draft");
  await page.locator("#eplan-account-button").click();
  await dialog.locator('[data-account-view="projects"]').click();
  await dialog
    .getByRole("button", {
      name: /Open my preserved tab draft: Account A draft/,
    })
    .click();
  await page.keyboard.press("Escape");
  await expect(tree).toContainText("Account A draft");
  await expect(tree).not.toContainText("Account B draft");
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(1);
  await page.locator('[data-action="undo"]').click();
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(0);
  await page.locator("#eplan-account-button").click();
  await dialog.locator('[data-account-view="projects"]').click();
  await dialog.getByRole("button", { name: "List cloud projects" }).click();
  page.once("dialog", (prompt) => prompt.accept());
  await dialog
    .getByRole("button", {
      name: "Open cloud project: Account A draft",
      exact: true,
    })
    .click();
  await expect(dialog.getByText("Cloud project opened locally.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(1);
  failCloudSave = true;
  await page.locator('[data-draw="line"]').click();
  await page.mouse.move(start.x, start.y + 40);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y + 40);
  await page.mouse.up();
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(2);
  await page.locator("#eplan-account-button").click();
  await dialog.locator('[data-account-view="projects"]').click();
  await dialog.getByRole("button", { name: "Save to my cloud" }).click();
  const recover = dialog.getByRole("button", {
    name: "Reopen last failed save",
  });
  await expect(recover).toBeVisible();
  page.once("dialog", (prompt) => prompt.accept());
  await page.reload();
  await expect(workspace).not.toHaveAttribute("inert", "");
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(0);
  await page.locator("#eplan-account-button").click();
  await dialog.locator('[data-account-view="projects"]').click();
  await recover.click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(2);
  await signOut();
  await signIn("b@example.test");
  await page.locator("#eplan-account-button").click();
  await expect(recover).toHaveCount(0);
});

test("BOT previews native terminal connections before inserting one undoable circuit", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await addSectionSheet(page);
  const sheets = page.locator('[data-section-container="A2"] [data-sheet]');
  await sheets.first().click();
  await page.locator(".floating-bot").click();
  const preview = page.getByRole("region", { name: "Proposed schematic" });
  const objects = page.locator("#userDrawings [data-object]");
  await page.getByRole("button", { name: "Preview Indicator circuit" }).click();
  await expect(preview.locator("li")).toHaveCount(4);
  await expect(preview).toContainText("Target: New Project / A2/000");
  await expect(objects).toHaveCount(0);
  await preview.getByRole("button", { name: "Dismiss proposal" }).click();
  await expect(objects).toHaveCount(0);
  const relay = page.getByRole("button", {
    name: "Preview Relay control circuit",
  });
  await relay.click();
  await sheets.last().click();
  await sheets.first().click();
  await preview
    .getByRole("button", { name: "Insert reviewed circuit" })
    .click();
  await expect(
    page.getByText("The target sheet changed. Preview the circuit again."),
  ).toBeVisible();
  await expect(objects).toHaveCount(0);
  await relay.click();
  await preview
    .getByRole("button", { name: "Insert reviewed circuit" })
    .click();
  await expect(objects).toHaveCount(9);
  const saved = await saveDrawing(page, "bot-proposed-relay");
  expect(
    saved.data.objects.filter(
      (object: { kind: string }) => object.kind === "wire",
    ),
  ).toHaveLength(4);
  await page.locator('[data-action="undo"]').click();
  await expect(objects).toHaveCount(0);
  await page.locator('[data-action="redo"]').click();
  await expect(objects).toHaveCount(9);
});

test("BOT motor-control request previews, inserts, saves and exports an editable circuit", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator(".floating-bot").click();
  const request = page.getByRole("textbox", { name: "Schematic request" });
  const preview = page.getByRole("region", { name: "Proposed schematic" });
  const objects = page.locator("#userDrawings [data-object]");
  await request.fill("Draw a DC motor control circuit");
  await request.press("Enter");
  await expect(preview).toContainText("DC motor control circuit");
  await expect(preview).toContainText("U1:14 → M1:positive");
  await expect(preview).toContainText("M1:negative → X2:1");
  await expect(objects).toHaveCount(0);
  await preview
    .getByRole("button", { name: "Insert reviewed circuit" })
    .click();
  await expect(objects).toHaveCount(9);

  const saved = await saveDrawing(page, "bot-motor-control");
  expect(saved.data.objects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ componentId: "eplan-motor", ref: "M1" }),
      expect.objectContaining({
        componentId: "eplan-pushbutton-no",
        ref: "U1",
      }),
    ]),
  );
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export drawing as SVG" }).click();
  const svg = fs.readFileSync((await (await pending).path())!, "utf8");
  expect(svg).toContain("M1");
  expect(svg).toContain("U1");
});

test("BOT wiring review follows drawing changes and can be paused or dismissed", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  await page.locator("#symbolSearch").fill("eplan-terminal");
  await page.locator('[data-insert="eplan-terminal"]').click();
  const point = await sheetPoint(page, 250, 250);
  await page.mouse.click(point.x, point.y);
  await page.locator(".floating-bot").click();
  const review = page.getByRole("region", { name: "Live wiring review" });
  await expect(review).toContainText("1 components, 0 wires");
  await expect(review).toContainText("Review unconnected terminals.");
  await review
    .getByRole("button", { name: "Dismiss wiring suggestion" })
    .click();
  await page.locator('[data-action="undo"]').click();
  await expect(review).toContainText("0 components, 0 wires");
  await review
    .getByRole("button", { name: "Pause live wiring review" })
    .click();
  await page.locator('[data-action="redo"]').click();
  await expect(review).toContainText("Live wiring review paused.");
  await review
    .getByRole("button", { name: "Resume live wiring review" })
    .click();
  await expect(review).toContainText("1 components, 0 wires");
  await expect(
    review.getByRole("button", { name: "Dismiss wiring suggestion" }),
  ).toHaveCount(0);
  await expect(page.locator("#userDrawings [data-object]")).toHaveCount(1);
});

test("Studio BOT keeps hosted help behind account sign-in", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/api/adigun-bot/help", async (route) => {
    requests++;
    await route.abort();
  });
  await page.goto("/#studio");
  await page.locator(".floating-bot").click();
  const bot = page.getByRole("dialog", { name: "Adigun BOT" });
  await bot.getByText("Ask about Studio", { exact: true }).click();
  await expect(bot.getByText(/Sign in through Account/)).toBeVisible();
  await expect(bot.getByRole("button", { name: "Find help" })).toHaveCount(0);
  expect(requests).toBe(0);
});

test("Studio BOT moves and resizes without changing the canvas layout", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/#studio");
  const launcher = page.locator(".floating-bot");
  await launcher.click();
  const bot = page.getByRole("dialog", { name: "Adigun BOT" });
  const initial = (await bot.boundingBox())!;
  const canvas = page.locator("#drawing");
  const canvasBounds = await canvas.boundingBox();
  const header = (await bot.locator("header").boundingBox())!;
  await page.mouse.move(header.x + 20, header.y + 15);
  await page.mouse.down();
  await page.mouse.move(header.x - 80, header.y + 45, { steps: 8 });
  await page.mouse.up();
  const moved = (await bot.boundingBox())!;
  expect(moved.x).toBeLessThan(initial.x);
  expect(moved.y).toBeGreaterThan(initial.y);
  const resize = bot.getByRole("button", { name: "Resize BOT window" });
  await resize.focus();
  await resize.press("ArrowRight");
  const enlarged = (await bot.boundingBox())!;
  expect(enlarged.width).toBeGreaterThan(moved.width);
  await bot.getByRole("button", { name: "Maximize" }).click();
  expect((await bot.boundingBox())!.width).toBeGreaterThan(enlarged.width);
  await bot.getByRole("button", { name: "Restore size" }).click();
  expect(await bot.boundingBox()).toEqual(enlarged);
  await bot.getByRole("button", { name: "Minimize" }).click();
  await expect(
    bot.getByRole("region", { name: "Live wiring review" }),
  ).toBeHidden();
  await bot.getByRole("button", { name: "Restore height" }).click();
  expect(await canvas.boundingBox()).toEqual(canvasBounds);
  await bot.getByRole("button", { name: "Close", exact: true }).press("Escape");
  await expect(bot).toHaveCount(0);
  await expect(launcher).toBeFocused();
  await launcher.click();
  expect(await bot.boundingBox()).toEqual(enlarged);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(
            localStorage.getItem("adiguneplanai.bot-window.guest") ?? "{}",
          ).open,
      ),
    )
    .toBe(true);
  await page.reload();
  await expect(bot).toBeVisible();
  await expect(bot.locator(":focus")).toHaveCount(0);
  expect(await bot.boundingBox()).toEqual(enlarged);
  await page.setViewportSize({ width: 390, height: 700 });
  await expect
    .poll(() => bot.boundingBox())
    .toEqual(await page.locator("#app").boundingBox());
  await page.setViewportSize({ width: 1400, height: 900 });
  await expect.poll(() => bot.boundingBox()).toEqual(enlarged);
  await bot.getByRole("button", { name: "Close", exact: true }).click();
  await expect(bot).toHaveCount(0);
});

test("sourced feeder parts use the existing library and preserve editable settings", async ({
  page,
}) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(8000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#newProjectName").fill("Feeder component review");
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  const parts = [
    "siemens-3rt2027-2kb40",
    "siemens-3ru2126-4bb0",
    "siemens-3rv2321-4bc10",
  ];
  for (const [index, id] of parts.entries()) {
    if (await page.locator("#closeRightPanel").isVisible())
      await page.locator("#closeRightPanel").click();
    await page.locator('[data-module="Electrical"]').click();
    await page.getByRole("menuitem", { name: /Symbol Library$/ }).click();
    await page.locator("#symbolSearch").fill(id);
    await page.locator('[data-insert="' + id + '"]').click();
    const location = await sheetPoint(page, 220 + index * 370, 330);
    await page.mouse.click(location.x, location.y);
    await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(
      index + 1,
    );
    await page.locator('[data-draw="select"]').click();
    const device = page.locator("#userDrawings .drawing-object").last();
    await revealDrawingTarget(device);
    await device.click();
    await page.locator('[data-inspector="Properties"]').click();
    if (id === "siemens-3ru2126-4bb0") {
      await page
        .locator('[data-component-property="overloadSettingA"]')
        .fill("15.2");
      await page
        .locator('[data-component-property="overloadSettingA"]')
        .press("Tab");
    }
    if (id === "siemens-3rv2321-4bc10") {
      await expect(
        page.locator('[data-component-property="overloadSettingA"]'),
      ).toHaveCount(0);
      await expect(
        page.getByText("None — separate overload relay required", {
          exact: true,
        }),
      ).toBeVisible();
    }
  }
  const saved = await saveDrawing(page, "feeder-parts");
  expect(
    saved.data.objects
      .filter((o: { kind: string }) => o.kind === "component-instance")
      .map((o: { componentId: string }) => o.componentId),
  ).toEqual(parts);
  expect(
    saved.data.objects.find(
      (o: { componentId: string }) => o.componentId === parts[1],
    ).properties.overloadSettingA,
  ).toBe(15.2);
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  const reopened = await saveDrawing(page, "feeder-parts-reopened");
  expect(reopened.data.objects).toEqual(saved.data.objects);
  expect(errors).toEqual([]);
});

test("example copy remains a native editable project through replacement and local reopen", async ({
  page,
}) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(8000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#projectTemplate").selectOption("eng0601");
  await page.locator("#newProjectName").fill("My editable pump project");
  await page.locator("#createProject").click();
  const initial = await saveDrawing(page, "editable-original");
  const component = (ref: string) =>
    initial.data.objects.find((o: { ref: string }) => o.ref === ref);
  const select = async (id: string) => {
    await page.locator('[data-draw="select"]').click();
    await page.locator('[data-inspector="Properties"]').click();
    const target = page.locator('[data-object="' + id + '"]');
    await revealDrawingTarget(target);
    await target.click();
    if (!(await page.locator("#rightPanel").isVisible()))
      await page.locator('[data-inspector="Properties"]').click();
  };
  const edit = async (selector: string, value: string) => {
    await page.locator(selector).fill(value);
    await page.locator(selector).press("Tab");
  };
  await page.locator('[data-sheet="eng0601-a2-0"]').first().click();
  const k1 = component("K1"),
    x1 = component("X1:1");
  await select(k1.id);
  await edit('[data-component-property="ref"]', "KM-PUMP");
  await edit("[data-component-displayname]", "Pump contactor");
  await edit('[data-component-property="comment"]', "Workshop copy reviewed");
  await edit('[data-object-coordinate="x"]', "430");
  await page.locator("[data-rotate-object]").click();
  await page.locator('[data-action="palette"]').click();
  await page.locator('[data-color="#164eac"]').click();
  await page.keyboard.press("Escape");
  await select(x1.id);
  await page
    .getByLabel("Replacement component", { exact: true })
    .selectOption("phoenix-contact-3044076");
  await page.locator("[data-replace-component]").click();
  await page
    .locator('[data-object="' + x1.id + '"]')
    .click({ button: "right" });
  await page.locator('[data-object-command="duplicate"]').click();
  const duplicated = await saveDrawing(page, "editable-duplicated");
  expect(duplicated.data.objects.length).toBe(initial.data.objects.length + 1);
  const copy = duplicated.data.objects.find(
    (o: { id: string }) =>
      !initial.data.objects.some(
        (original: { id: string }) => original.id === o.id,
      ),
  );
  await expect(page.locator('[data-object="' + copy.id + '"]')).toHaveClass(
    /selected-object/,
  );
  await select(copy.id);
  await page.locator("[data-delete-object]").click();
  const deleted = await saveDrawing(page, "editable-copy-deleted");
  expect(deleted.data.objects.length).toBe(initial.data.objects.length);
  if (!(await page.locator("#projectPanel").isVisible()))
    await page.locator('[data-panel="project"]').click();
  await page.locator('[data-sheet="eng0601-a2-1"]').first().click();
  const f2 = component("F2");
  await select(f2.id);
  await edit('[data-component-property="overloadSettingA"]', "15.2");
  const wire = initial.data.objects.find(
    (o: {
      kind: string;
      sheetId: string;
      attachments?: { end?: { instanceId: string } };
    }) =>
      o.kind === "wire" &&
      o.sheetId === f2.sheetId &&
      o.attachments?.end?.instanceId === f2.id,
  );
  const point = await sheetPoint(page, wire.x1, (wire.y1 + wire.y2) / 2);
  await page.mouse.click(point.x, point.y);
  await edit("[data-wire-label]", "L1 workshop");
  await page.getByLabel("Cable tag", { exact: true }).fill("W-TEST");
  await page.getByLabel("Core identifier", { exact: true }).fill("1");
  await page.locator("[data-assign-cable]").click();
  await expect(page.getByLabel("Cable tag", { exact: true })).toHaveValue(
    "W-TEST",
  );
  await page.screenshot({
    path: test.info().outputPath("native-cable-properties.png"),
  });
  await page.getByLabel("end terminal", { exact: true }).selectOption("");
  await page
    .getByLabel("end terminal", { exact: true })
    .selectOption(f2.id + "|" + wire.attachments.end.pinId);
  await edit("[data-connection-label]", "L1 checked continuation");
  const saved = await saveDrawing(page, "editable-modified");
  expect(
    saved.data.objects.find((o: { id: string }) => o.id === wire.id).cable,
  ).toEqual({ tag: "W-TEST", core: "1" });
  const editedK1 = saved.data.objects.find(
    (o: { id: string }) => o.id === k1.id,
  );
  expect(editedK1).toMatchObject({
    ref: "KM-PUMP",
    displayName: "Pump contactor",
    x: 430,
    rotation: 90,
    stroke: "#164eac",
    properties: { comment: "Workshop copy reviewed" },
  });
  expect(
    saved.data.objects.find((o: { id: string }) => o.id === x1.id).componentId,
  ).toBe("phoenix-contact-3044076");
  expect(
    saved.data.objects.find((o: { id: string }) => o.id === f2.id).properties
      .overloadSettingA,
  ).toBe(15.2);
  expect(
    saved.data.objects.find((o: { id: string }) => o.id === wire.id),
  ).toMatchObject({
    conductorId: "L1 workshop",
    attachments: wire.attachments,
  });
  expect(
    saved.data.crossSheetConnections.some(
      (c: { name: string }) => c.name === "L1 checked continuation",
    ),
  ).toBe(true);
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  const reopened = await saveDrawing(page, "editable-reopened");
  expect(reopened.data.objects).toEqual(saved.data.objects);
  expect(reopened.data.crossSheetConnections).toEqual(
    saved.data.crossSheetConnections,
  );
  expect(reopened.data.sheets).toEqual(saved.data.sheets);
  expect(reopened.data.project).toBe("My editable pump project");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#projectTemplate").selectOption("eng0601");
  await page.locator("#createProject").click();
  const fresh = await saveDrawing(page, "editable-fresh-template");
  const canonicalObjects = (
    objects: Array<{
      id: string;
      deviceId?: string;
      assemblyFor?: string;
      automationNote?: { kind: string; deviceIds: string[] };
      attachments?: Record<string, { instanceId: string; pinId: string }>;
    }>,
  ) => {
    const targetIndex = (id: string) => {
      const index = objects.findIndex((object) => object.id === id);
      expect(index).toBeGreaterThanOrEqual(0);
      return index;
    };
    return objects.map((object, index) => ({
      ...object,
      id: index,
      deviceId: object.deviceId ? targetIndex(object.deviceId) : undefined,
      assemblyFor: object.assemblyFor
        ? targetIndex(object.assemblyFor)
        : undefined,
      automationNote: object.automationNote
        ? {
            ...object.automationNote,
            deviceIds: object.automationNote.deviceIds.map(targetIndex),
          }
        : undefined,
      attachments: object.attachments
        ? Object.fromEntries(
            Object.entries(object.attachments).map(([end, pin]) => [
              end,
              {
                ...pin,
                instanceId: targetIndex(pin.instanceId),
              },
            ]),
          )
        : undefined,
    }));
  };
  expect(canonicalObjects(fresh.data.objects)).toEqual(
    canonicalObjects(initial.data.objects),
  );
  expect(errors).toEqual([]);
});

test("manufacturer pressure switch inserts through existing library and preserves its terminal interface", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-module="Electrical"]').click();
  await page.getByRole("menuitem", { name: /Symbol Library$/ }).click();
  await page.locator("#symbolSearch").fill("XMLB004A2S11");
  await page.locator('[data-insert="telemecanique-xmlb004a2s11"]').click();
  const point = await sheetPoint(page, 400, 300);
  await page.mouse.click(point.x, point.y);
  await expect(page.locator("#userDrawings [data-terminal]")).toHaveCount(4);
  const saved = await saveDrawing(page, "xmlb-pressure");
  expect(saved.data.objects[0].componentId).toBe("telemecanique-xmlb004a2s11");
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(page.locator("#userDrawings [data-terminal]")).toHaveCount(4);
  const reopened = await saveDrawing(page, "xmlb-reopened");
  expect(reopened.data.objects).toEqual(saved.data.objects);
  delete reopened.data.objects[0].properties.risingPressureBar;
  delete reopened.data.objects[0].properties.fallingPressureBar;
  await page.locator("#openFile").setInputFiles({
    name: "legacy-pressure.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(reopened.data)),
  });
  await page.locator('[data-inspector="Properties"]').click();
  await page.locator("#userDrawings .drawing-object").first().click();
  await page.locator('[data-component-property="risingPressureBar"]').fill("2");
  await page
    .locator('[data-component-property="risingPressureBar"]')
    .press("Tab");
  await page
    .locator('[data-component-property="fallingPressureBar"]')
    .fill("1");
  await page
    .locator('[data-component-property="fallingPressureBar"]')
    .press("Tab");
  const configured = await saveDrawing(page, "pressure-configured");
  expect(configured.data.objects[0].properties).toMatchObject({
    risingPressureBar: 2,
    fallingPressureBar: 1,
  });
  await page
    .locator('[data-component-property="fallingPressureBar"]')
    .fill("3");
  expect(
    await page
      .locator('[data-component-property="fallingPressureBar"]')
      .evaluate((field: HTMLInputElement) => field.validationMessage),
  ).toContain("Falling pressure must be lower");
  await page
    .locator('[data-component-property="fallingPressureBar"]')
    .fill("1");
  await page
    .locator('[data-component-property="fallingPressureBar"]')
    .press("Tab");
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(configured.path);
  const configuredAgain = await saveDrawing(
    page,
    "pressure-configured-reopened",
  );
  expect(configuredAgain.data.objects).toEqual(configured.data.objects);
});

test("ENG-0601 control and interlock notes edit and export without altering wires", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#projectTemplate").selectOption("eng0601");
  await page.locator("#createProject").click();
  await page.locator('[data-sheet="eng0601-a2-6"]').first().click();
  const original = await saveDrawing(page, "eng0601-interlocks-original");
  const noteId = "eng0601-p12-r4";
  await revealDrawingTarget(page.locator(`[data-object="${noteId}"]`));
  await page.locator(`[data-object="${noteId}"]`).click();
  await page.locator('[data-inspector="Properties"]').click();
  const category = page.getByLabel("Automation note category");
  await expect(category).toHaveValue("interlock");
  const linked = page.getByLabel("Linked automation devices");
  await expect(linked.locator("option:checked")).toHaveCount(3);
  const originalLinks = original.data.objects.find(
    (object: { id: string }) => object.id === noteId,
  ).automationNote.deviceIds;
  await linked.selectOption(originalLinks.slice(0, 2));
  await category.selectOption("sequence");
  const text = page.getByLabel("Text content");
  await text.fill(
    "Review overload indication after control power is restored.",
  );
  await text.press("Tab");
  const pending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export automation note register" })
    .click();
  const report = fs.readFileSync(await (await pending).path(), "utf8");
  expect(report).toMatch(
    /"sequence","Review overload indication after control power is restored\.","[^"]*F2[^"]*"/,
  );
  const edited = await saveDrawing(page, "eng0601-interlocks-edited");
  const wires = (project: typeof edited.data) =>
    project.objects.filter(({ kind }: { kind: string }) => kind === "wire");
  expect(wires(edited.data)).toEqual(wires(original.data));
  expect(edited.data.crossSheetConnections).toEqual(
    original.data.crossSheetConnections,
  );
  await page.locator("#openFile").setInputFiles(edited.path);
  await expect(page.locator("#statusText")).toContainText(
    "eng0601-interlocks-edited.adigun.json opened",
  );
  await revealDrawingTarget(page.locator(`[data-object="${noteId}"]`));
  await page.locator(`[data-object="${noteId}"]`).click();
  await page.locator('[data-inspector="Properties"]').click();
  await expect(category).toHaveValue("sequence");
  await expect(linked.locator("option:checked")).toHaveCount(2);
  for (const id of originalLinks.slice(0, 2))
    await expect(linked.locator(`option[value="${id}"]:checked`)).toHaveCount(
      1,
    );
});

test("ENG-0601 opens authored paper documents without overlaps and roundtrips edits", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#projectTemplate").selectOption("eng0601");
  await page.locator("#newProjectName").fill("ENG-0601 development");
  await page.locator("#createProject").click();
  await expect(page.locator("[data-project-section]")).toHaveCount(4);
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(41);
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(0);
  for (let i = 0; i < 8; i++) {
    await page
      .locator(
        '[data-sheet="eng0601-' +
          (i < 6 ? "a1-" + i : i === 6 ? "a2-6" : "a2-9") +
          '"]',
      )
      .first()
      .click();
    const layout = await page
      .locator("#userDrawings .drawing-object")
      .evaluateAll((nodes) => {
        const boxes = nodes.map((node) =>
          (node as SVGGraphicsElement).getBBox(),
        );
        return {
          outside: boxes.filter(
            (b) =>
              b.x < 26 ||
              b.y < 25 ||
              b.x + b.width > 1174 ||
              b.y + b.height > 560,
          ).length,
          overlaps: boxes.some((a, i) =>
            boxes.slice(i + 1).some((b, offset) => {
              const ids = [nodes[i], nodes[i + 1 + offset]].map(
                (node) => (node as SVGElement).dataset.object ?? "",
              );
              const block = ids.find((id) =>
                id.startsWith("eng0601-overview-block-"),
              );
              if (block && ids.includes(block.replace("-block-", "-label-"))) {
                const [outer, inner] = ids[0] === block ? [a, b] : [b, a];
                if (
                  inner.x >= outer.x &&
                  inner.y >= outer.y &&
                  inner.x + inner.width <= outer.x + outer.width &&
                  inner.y + inner.height <= outer.y + outer.height
                )
                  return false;
              }
              return (
                a.x < b.x + b.width &&
                a.x + a.width > b.x &&
                a.y < b.y + b.height &&
                a.y + a.height > b.y
              );
            }),
          ),
        };
      });
    expect(layout, "Authored paper check index " + i).toEqual({
      outside: 0,
      overlaps: false,
    });
  }
  await expect(page.locator("#userDrawings")).toContainText(
    "NATIVE NET SNAPSHOT",
  );
  await expect(page.locator("#userDrawings")).toContainText("Q2 / 1L1");
  await page.screenshot({
    path: test.info().outputPath("eng0601-field-terminals.png"),
  });
  const tabStrip = page.locator("#sheetTabs");
  await expect(tabStrip.locator(".document-tab[data-sheet]")).toHaveCount(8);
  const picker = tabStrip.getByLabel("Open sheet list, 8 open");
  await picker.click();
  await expect(
    tabStrip.getByRole("group", { name: "Open sheets" }).getByRole("button"),
  ).toHaveCount(8);
  await picker.click();
  const tabs = await tabStrip
    .locator(".document-tab[data-sheet]:visible")
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const title = node.querySelector(
          "[data-sheet-tab-title]",
        ) as HTMLElement;
        const close = node.querySelector(".tab-close") as HTMLElement;
        const bounds = node.getBoundingClientRect(),
          text = title.getBoundingClientRect(),
          button = close.getBoundingClientRect();
        return {
          contained:
            text.left >= bounds.left &&
            text.right <= button.left &&
            button.right <= bounds.right,
          overflow: getComputedStyle(title).overflow,
          fullTitle: node.getAttribute("title") === title.textContent?.trim(),
          height: Math.round(bounds.height),
        };
      }),
    );
  expect(tabs).toHaveLength(1);
  for (const tab of tabs)
    expect(tab).toEqual({
      contained: true,
      overflow: "hidden",
      fullTitle: true,
      height: 27,
    });
  const saved = await saveDrawing(page, "eng0601");
  expect(saved.data.sheets).toHaveLength(41);
  expect(saved.data.sections).toHaveLength(4);
  expect(
    saved.data.objects
      .filter((o: { sheetId: string }) => o.sheetId.includes("-a1-"))
      .every(
        (o: { kind: string; sheetId: string }) =>
          o.kind === "text" ||
          (o.sheetId === "eng0601-a1-0" && ["rect", "arrow"].includes(o.kind)),
      ),
  ).toBe(true);
  saved.data.objects.find(
    (o: { id: string }) => o.id === "eng0601-p0-r0",
  ).text = "Reviewed project scope";
  await page.locator('[data-sheet="eng0601-a2-0"]').first().click();
  await expect(page.locator(".cross-sheet-connector")).toHaveCount(16);
  const feederReferenceOverlap = await page
    .locator(".cross-sheet-connector text")
    .evaluateAll((nodes) => {
      const boxes = nodes.map((node) => node.getBoundingClientRect());
      return boxes.some((a, i) =>
        boxes
          .slice(i + 1)
          .some(
            (b) =>
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5,
          ),
      );
    });
  expect(feederReferenceOverlap).toBe(false);
  await page.locator(".cross-sheet-connector").first().press("Enter");
  await expect(page.locator("#userDrawings")).toContainText("MOTOR FEEDER");
  await expect(page.locator("#userDrawings [data-terminal]")).toHaveCount(6);
  await expect(page.locator(".cross-sheet-connector")).toHaveCount(6);
  await page.screenshot({ path: test.info().outputPath("eng0601-feeder.png") });
  await page.locator(".cross-sheet-connector").first().press("Enter");
  await expect(page.locator("#userDrawings")).toContainText(
    "PANEL POWER SEGMENT",
  );
  await page
    .locator(".cross-sheet-connector")
    .filter({ hasText: /F2/ })
    .first()
    .press("Enter");
  await expect(page.locator("#userDrawings")).toContainText(
    "PANEL OVERLOAD SEGMENT",
  );
  await expect(page.locator("#userDrawings [data-terminal]")).toHaveCount(10);
  for (const terminal of ["95", "96", "97", "98"])
    await expect(
      page.locator('#userDrawings [data-terminal="' + terminal + '"]'),
    ).toBeVisible();
  await page.locator(".cross-sheet-connector").first().press("Enter");
  await expect(page.locator("#userDrawings")).toContainText(
    "PANEL POWER SEGMENT",
  );
  await page.screenshot({ path: test.info().outputPath("eng0601-power.png") });
  await page.locator('[data-sheet="eng0601-a2-8"]').first().click();
  await expect(page.locator("#userDrawings")).toContainText("COMMON ISOLATION");
  await expect(page.locator("#userDrawings [data-terminal]")).toHaveCount(8);
  await expect(page.locator('#userDrawings [data-terminal="N"]')).toHaveCount(
    2,
  );
  await expect(page.locator(".cross-sheet-connector")).toHaveCount(5);
  await page.screenshot({
    path: test.info().outputPath("eng0601-main-isolation.png"),
  });
  await page
    .locator(".cross-sheet-connector")
    .filter({ hasText: "ISO-N" })
    .press("Enter");
  await expect(page.locator("#userDrawings")).toContainText("AUXILIARY SUPPLY");
  await page.locator('[data-sheet="eng0601-a2-2"]').first().click();
  await expect(page.locator("#userDrawings [data-terminal]")).toHaveCount(22);
  await expect(
    page.locator('#userDrawings [aria-label^="XPEF:1"] [data-terminal]'),
  ).toHaveCount(2);
  await expect(page.locator("#userDrawings")).toContainText(
    "W2:PE and W3:PE stay unswitched",
  );
  await page.screenshot({
    path: test.info().outputPath("eng0601-field-motor.png"),
  });
  await page.locator('[data-sheet="eng0601-a2-11"]').first().click();
  await expect(page.locator("#userDrawings")).toContainText(
    "EXPLICIT PE PATHS",
  );
  await expect(
    page.locator('#userDrawings [data-terminal="RAIL"]'),
  ).toHaveCount(1);
  await expect(page.locator(".cross-sheet-connector")).toHaveCount(2);
  await page.screenshot({
    path: test.info().outputPath("eng0601-bonding.png"),
  });
  await page
    .locator(".cross-sheet-connector")
    .filter({ hasText: "PE-RAIL-AUX" })
    .press("Enter");
  await expect(page.locator("#userDrawings")).toContainText("AUXILIARY SUPPLY");
  await page.locator('[data-sheet="eng0601-a2-12"]').first().click();
  await expect(
    page.locator('#userDrawings [data-object^="eng0601-continuation-row-"]'),
  ).toHaveCount(37);
  await expect(page.locator("#userDrawings")).toContainText(
    "not a physical cable/core schedule",
  );
  await page.screenshot({
    path: test.info().outputPath("eng0601-continuation-register.png"),
  });
  await page.locator('[data-sheet="eng0601-a3-0"]').first().click();
  await expect(page.locator("#userDrawings")).toContainText(
    "EXTERNAL: M1 motor; ENC2 with Q2 and its auxiliary",
  );
  await expect(page.locator("#userDrawings [data-terminal]")).toHaveCount(0);
  await page.screenshot({
    path: test.info().outputPath("eng0601-enclosure-basis.png"),
  });
  await page.locator('[data-sheet="eng0601-a2-3"]').first().click();
  await expect(page.locator("#userDrawings")).toContainText("S0 · STOP (NC)");
  await expect(page.locator(".cross-sheet-connector")).toHaveCount(12);
  await page.screenshot({
    path: test.info().outputPath("eng0601-control.png"),
  });
  await page.locator('[data-sheet="eng0601-a2-10"]').first().click();
  await expect(page.locator("#userDrawings")).toContainText("PANEL X5");
  await expect(page.locator(".cross-sheet-connector")).toHaveCount(9);
  for (const ref of ["X5:1", "X5:2", "X5:3", "X5:4"])
    await expect(page.locator("#userDrawings")).toContainText(ref);
  await page.screenshot({
    path: test.info().outputPath("eng0601-field-control.png"),
  });
  await page
    .locator(".cross-sheet-connector")
    .filter({ hasText: "B1-FEED" })
    .press("Enter");
  await expect(page.locator("#userDrawings")).toContainText(
    "B1 · pressure permissive",
  );
  await page.locator('[data-sheet="eng0601-a2-4"]').first().click();
  await expect(page.locator("#userDrawings")).toContainText("AUXILIARY SUPPLY");
  const protector = saved.data.objects.find(
    (o: { ref: string }) => o.ref === "F4",
  );
  await page.locator('[data-inspector="Properties"]').click();
  await page
    .locator('.drawing-object[data-object="' + protector.id + '"]')
    .click();
  await page.getByLabel("Channel current (A)", { exact: true }).fill("2");
  await page.getByLabel("Channel current (A)", { exact: true }).press("Tab");
  const editedSupply = await saveDrawing(page, "auxiliary-edited");
  expect(
    editedSupply.data.objects.find((o: { ref: string }) => o.ref === "F4")
      .properties.channelCurrentA,
  ).toBe(2);
  await page.screenshot({
    path: test.info().outputPath("eng0601-auxiliary.png"),
  });
  await page.locator('[data-sheet="eng0601-a2-5"]').first().click();
  await expect(page.locator("#userDrawings [data-terminal]")).toHaveCount(4);
  const lampTextOverlaps = await page
    .locator("#userDrawings .drawing-object")
    .evaluateAll((nodes) =>
      nodes
        .filter((node) => node.querySelector("[data-terminal]"))
        .some((node) => {
          const boxes = Array.from(node.querySelectorAll("text")).map((text) =>
            text.getBBox(),
          );
          return boxes.some((a, i) =>
            boxes
              .slice(i + 1)
              .some(
                (b) =>
                  a.x < b.x + b.width &&
                  a.x + a.width > b.x &&
                  a.y < b.y + b.height &&
                  a.y + a.height > b.y,
              ),
          );
        }),
    );
  expect(lampTextOverlaps).toBe(false);
  const lamp = saved.data.objects.find((o: { ref: string }) => o.ref === "H1");
  await page.locator('.drawing-object[data-object="' + lamp.id + '"]').click();
  await page.getByLabel("Legend", { exact: true }).fill("MY CONTROL VOLTAGE");
  await page.getByLabel("Legend", { exact: true }).press("Tab");
  const editedIndication = await saveDrawing(page, "indication-edited");
  expect(
    editedIndication.data.objects.find((o: { ref: string }) => o.ref === "H1")
      .properties.legend,
  ).toBe("MY CONTROL VOLTAGE");
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(editedIndication.path);
  await page.locator('[data-sheet="eng0601-a2-5"]').first().click();
  await page.locator('[data-inspector="Properties"]').click();
  await page.locator('.drawing-object[data-object="' + lamp.id + '"]').click();
  await expect(page.getByLabel("Legend", { exact: true })).toHaveValue(
    "MY CONTROL VOLTAGE",
  );
  const reopenedIndication = await saveDrawing(page, "indication-reopened");
  expect(reopenedIndication.data.objects).toEqual(
    editedIndication.data.objects,
  );
  expect(reopenedIndication.data.crossSheetConnections).toEqual(
    editedIndication.data.crossSheetConnections,
  );
  await page.screenshot({
    path: test.info().outputPath("eng0601-indication.png"),
  });
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles({
    name: "eng0601.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(saved.data)),
  });
  await page.locator('[data-sheet="eng0601-a1-0"]').first().click();
  await expect(page.locator("#userDrawings")).toContainText(
    "Reviewed project scope",
  );
  await page.screenshot({
    path: test.info().outputPath("eng0601-overview.png"),
  });
});

test("junction and symbol transforms preserve electrical intent through save and reopen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1680, height: 900 });
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const point = (x: number, y: number) => sheetPoint(page, x, y);
  const click = async (x: number, y: number) => {
    const p = await point(x, y);
    await page.mouse.click(p.x, p.y);
  };
  await page.locator("#symbolSearch").fill("eplan-resistor");
  await page.locator('[data-insert="eplan-resistor"]').click();
  await click(400, 340);
  await page.locator('[data-insert="eplan-resistor"]').click();
  await click(600, 340);
  await click(460, 340);
  await click(540, 340);
  await page.locator('[data-draw="select"]').click();
  await click(400, 340);
  await page.getByRole("button", { name: "Mirror", exact: true }).click();
  const mirrored = await saveDrawing(page, "mirrored-drawing");
  const wire = mirrored.data.objects.find(
    (obj: { kind: string }) => obj.kind === "wire",
  );
  expect(wire.x1).toBe(340);
  const device = mirrored.data.objects.find(
    (obj: { id: string }) => obj.id === wire.attachments.start.instanceId,
  );
  expect(device.mirrorX).toBe(true);
  await page.getByRole("button", { name: "Rotate 90°", exact: true }).click();
  const rotated = await saveDrawing(page, "rotated-drawing");
  expect(
    rotated.data.objects.find((obj: { id: string }) => obj.id === wire.id),
  ).toMatchObject({ x1: 400, y1: 280, attachments: wire.attachments });
  for (const [x, y, x2, y2] of [
    [340, 480, 600, 480],
    [460, 440, 460, 560],
  ]) {
    await page.locator('[data-draw="wire"]').click();
    const a = await point(x, y),
      b = await point(x2, y2);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.mouse.up();
  }
  const before = await saveDrawing(page, "unjoined-crossing");
  const count = (objects: object[]) =>
    page.evaluate(
      (data) => Reflect.get(window, "AdigunCADEngine").analyze(data).netCount,
      objects,
    );
  const beforeCount = await count(before.data.objects);
  await page.getByRole("button", { name: "Junction", exact: true }).click();
  await click(460, 480);
  await expect(page.locator("#userDrawings [data-junction]")).toHaveCount(1);
  const joined = await saveDrawing(page, "joined-crossing");
  expect(await count(joined.data.objects)).toBe(beforeCount - 1);
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(joined.path);
  await expect(page.locator("#userDrawings [data-junction]")).toHaveCount(1);
});

test("drafting tools draw on-axis lines, dimensions and exact offsets", async ({
  page,
}) => {
  await page.setViewportSize({ width: 2400, height: 900 });
  await page.goto("/#studio");
  const upper = page.getByRole("toolbar", { name: "Drafting controls" });
  const lower = upper;
  await upper.getByRole("button", { name: "New project" }).click();
  await page.locator("#createProject").click();
  await addSectionSheet(page, "A3");
  await page.locator("#closeLeftPanel").click();
  await expect(
    upper.getByRole("button", { name: "Snap to Terminals" }),
  ).toHaveAttribute("aria-pressed", "true");
  await upper.getByRole("button", { name: "Snap to Terminals" }).click();
  await expect(
    upper.getByRole("button", { name: "Snap to Grid" }),
  ).toHaveAttribute("aria-pressed", "true");
  const click = async (x: number, y: number) => {
    const p = await sheetPoint(page, x, y);
    await page.mouse.click(p.x, p.y);
  };
  const draw = async (
    name: string,
    x: number,
    y: number,
    x2: number,
    y2: number,
  ) => {
    await lower.getByRole("button", { name, exact: true }).click();
    const a = await sheetPoint(page, x, y),
      b = await sheetPoint(page, x2, y2);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 3 });
    await page.mouse.up();
  };
  await draw("Horizontal Line", 300, 250, 630, 350);
  await draw("Vertical Line", 510, 180, 610, 470);
  await lower.getByRole("button", { name: "Trim", exact: true }).click();
  await click(510, 330);
  await click(605, 250);
  await draw("Horizontal Line", 310, 360, 450, 375);
  await lower.getByRole("button", { name: "Extend", exact: true }).click();
  await click(510, 390);
  await click(440, 360);
  await lower.getByRole("button", { name: "Select and move" }).click();
  await click(400, 360);
  page.once("dialog", (dialog) => dialog.accept("20"));
  await lower.getByRole("button", { name: "Offset", exact: true }).click();
  await upper.getByRole("button", { name: "Ortho Lock" }).click();
  await draw("Draw line", 725, 220, 780, 330);
  await upper.getByRole("button", { name: "Ortho Lock" }).click();
  await draw("Dimension", 320, 500, 440, 500);
  await upper.getByRole("button", { name: "Show Print Frame" }).click();
  await expect(page.locator("#customSheetFrame")).toBeVisible();
  await upper.getByRole("button", { name: "Electrical Checks" }).click();
  await expect(page.locator("#rightPanelTitle")).toHaveText(
    "Electrical checks",
  );
  const saved = await saveDrawing(page, "drafting-tools");
  expect(saved.data.objects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        kind: "line",
        x1: 300,
        y1: 250,
        x2: 510,
        y2: 250,
      }),
      expect.objectContaining({
        kind: "line",
        x1: 510,
        y1: 180,
        x2: 510,
        y2: 470,
      }),
      expect.objectContaining({
        kind: "line",
        x1: 310,
        y1: 360,
        x2: 510,
        y2: 360,
      }),
      expect.objectContaining({
        kind: "line",
        x1: 310,
        y1: 380,
        x2: 510,
        y2: 380,
      }),
      expect.objectContaining({ kind: "line", dimensionOffset: 50 }),
      expect.objectContaining({
        kind: "line",
        x1: 725,
        y1: 220,
        x2: 725,
        y2: 330,
      }),
    ]),
  );
  await page.setViewportSize({ width: 660, height: 760 });
  const more = page.getByRole("button", {
    name: "More drawing tools",
  });
  await expect(more).toBeVisible();
  await more.click();
  const overflow = page.getByRole("menu", { name: "More toolbar tools" });
  await expect(overflow).toBeVisible();
  await expect(more).toHaveAttribute("aria-expanded", "true");
  const menuTop = (await overflow.boundingBox())!.y;
  const toolbarBox = (await page.locator(".toolbar").boundingBox())!;
  expect(menuTop).toBeGreaterThanOrEqual(toolbarBox.y + toolbarBox.height - 1);
  await page.keyboard.press("End");
  await expect(
    overflow.getByRole("menuitem", { name: "Paste drawing objects" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(overflow).toBeHidden();
  await expect(page.locator("#statusText")).toContainText(
    "Clipboard is empty.",
  );
  await expect(more).toBeFocused();
  await page.setViewportSize({ width: 2400, height: 900 });
  await expect(more).toBeHidden();
  await expect(
    lower.getByRole("button", { name: "Paste drawing objects" }),
  ).toBeVisible();
});

test("a named project starts with full drafting rulers and new sheets hide print frames", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1680, height: 900 });
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await expect(page.locator('[data-ruler-axis="x"]')).toBeVisible();
  await expect(page.locator('[data-ruler-axis="y"]')).toBeVisible();
  await expect(page.locator("#customSheetFrame")).toBeHidden();
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(0);
  await addSectionSheet(page);
  await expect(page.locator("#customSheetFrame")).toBeHidden();
  await expect(page.locator("#sheetTabs [aria-selected=true]")).toContainText(
    "A2/000",
  );
  await page.locator('[data-inspector="Properties"]').click();
  await page.getByRole("checkbox", { name: "Show print frame" }).check();
  await expect(page.locator("#customSheetFrame")).toBeVisible();
});

test("title block edits propagate shared fields and retain sheet overrides", async ({
  page,
}) => {
  page.setDefaultTimeout(5000);
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page, "A1");
  await page.locator('[data-inspector="Properties"]').click();
  await page.getByRole("checkbox", { name: "Show print frame" }).check();
  const titleBlock = page.locator("#customSheetFrame rect").last();
  await revealDrawingTarget(titleBlock);
  await titleBlock.dblclick();
  await page
    .getByLabel("Project manager", { exact: true })
    .fill("Manager example");
  await page.getByLabel("Project manager", { exact: true }).press("Tab");
  await page.getByLabel("Sheet revision", { exact: true }).fill("02");
  await page.getByLabel("Sheet revision", { exact: true }).press("Tab");
  await page
    .getByLabel("Project issueStatus", { exact: true })
    .fill("Draft review");
  await page.getByLabel("Project issueStatus", { exact: true }).press("Tab");
  await page.getByLabel("Sheet drawingNumber", { exact: true }).fill("DWG-001");
  await page.getByLabel("Sheet drawingNumber", { exact: true }).press("Tab");
  await page
    .getByLabel("Sheet revisionDate", { exact: true })
    .fill("2026-11-22");
  await page.getByLabel("Sheet revisionDate", { exact: true }).press("Tab");
  await expect(page.locator("#customSheetFrame")).toContainText(
    "Manager example",
  );
  const first = await page
    .locator("#projectTree [data-sheet]")
    .first()
    .getAttribute("data-sheet");
  await addSectionSheet(page, "A2");
  await expect(page.locator("#customSheetFrame")).toContainText(
    "Manager example",
  );
  await expect(page.locator("#customSheetFrame")).not.toContainText(
    "Revision: 02",
  );
  await page.locator('#projectTree [data-sheet="' + first + '"]').click();
  const saved = await saveDrawing(page, "title-block");
  expect(saved.data.metadata.manager).toBe("Manager example");
  expect(saved.data.sheets[0].metadata.revision).toBe("02");
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(page.locator("#customSheetFrame")).toContainText("Revision: 02");
  await expect(page.locator("#customSheetFrame")).toContainText(
    "Hephzibah Behulah",
  );
  await revealDrawingTarget(titleBlock);
  await titleBlock.dblclick();
  const downloadRegister = async (type: "drawing" | "revision") => {
    const pending = page.waitForEvent("download");
    await page
      .getByRole("button", { name: `Export ${type} register CSV` })
      .click();
    const download = await pending;
    expect(download.suggestedFilename()).toBe(`${type}-register.csv`);
    return fs
      .readFileSync(await download.path(), "utf8")
      .trim()
      .split(/\r?\n/);
  };
  const drawings = await downloadRegister("drawing");
  expect(drawings).toHaveLength(3);
  expect(drawings[1]).toMatch(
    /^"A1","A1\/000",.*"DWG-001","02","Draft review"/,
  );
  expect(drawings[2]).toMatch(/^"A2","A2\/001",.*"Draft review"/);
  const revisions = await downloadRegister("revision");
  expect(revisions).toHaveLength(2);
  expect(revisions[1]).toMatch(
    /^"A1\/000",.*"DWG-001","02","2026-11-22","Draft review"/,
  );
});

test("paper sheets support multiline writing, formatting and saved editing", async ({
  page,
}) => {
  page.setDefaultTimeout(5000);
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page, "A1");
  await page.locator('[data-draw="text"]').click();
  const point = await sheetPoint(page, 400, 240);
  await page.mouse.click(point.x, point.y);
  const editor = page.getByRole("textbox", {
    name: "Write on sheet",
    exact: true,
  });
  const note =
    "Project overview\nScope: " + "Editable documentation. ".repeat(12);
  await editor.fill(note);
  await editor.press("Control+Enter");
  await page.getByLabel("Text size", { exact: true }).fill("24");
  await page.getByLabel("Text size", { exact: true }).press("Tab");
  await page.getByLabel("Text bold", { exact: true }).check();
  await page.getByLabel("Text italic", { exact: true }).check();
  await page.getByLabel("Text underline", { exact: true }).check();
  await page.getByLabel("Text font", { exact: true }).selectOption("Georgia");
  await page
    .getByLabel("Text alignment", { exact: true })
    .selectOption("middle");
  await page.getByLabel("Text colour", { exact: true }).fill("#cc3300");
  const text = page.locator("#userDrawings text.drawing-object");
  await expect(text).toHaveAttribute("font-size", "24");
  await expect(text).toHaveAttribute("font-weight", "700");
  await expect(text).toHaveAttribute("fill", "#cc3300");
  expect(await text.locator("tspan").count()).toBeGreaterThan(2);
  const firstId = await page
    .locator("#projectTree [data-sheet]")
    .first()
    .getAttribute("data-sheet");
  await addSectionSheet(page, "A2");
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(0);
  await page.locator('#projectTree [data-sheet="' + firstId + '"]').click();
  await expect(text).toHaveAttribute("font-family", "Georgia");
  const saved = await saveDrawing(page, "formatted-paper");
  expect(saved.data.objects[0].text).toBe(note);
  expect(saved.data.objects[0].italic).toBe(true);
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(text).toHaveAttribute("text-decoration", "underline");
  await text.locator("tspan").first().dblclick();
  await editor.fill(note + "\nHandover notes");
  await editor.press("Control+Enter");
  const edited = await saveDrawing(page, "edited-paper");
  expect(edited.data.objects[0].text).toBe(note + "\nHandover notes");
});

test("approved interface branding and menu overlay remain intact", async ({
  page,
}) => {
  const source = fs.readFileSync("apps/web/index.html", "utf8");
  expect(
    crypto
      .createHash("sha256")
      .update(source.match(/<style>[\s\S]*?<\/style>/g)!.join(""))
      .digest("hex"),
  ).toBe("e74748cfcb584a2be56e86f0aa52d959947718daf9ed4caaf773191ebfd96b29");
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#studio");
  await expect(page).toHaveTitle("AdigunEplanAI — Electrical CAD Workspace");
  await expect(page.locator(".brandname")).toHaveText("AdigunEplanAI");
  const logo = page.getByRole("img", { name: "HB Elektroniker" });
  await expect(logo).toBeVisible();
  await expect(page.locator(".topbar")).toBeVisible();
  await expect(page.locator(".toolbar")).toBeVisible();
  await expect(page.locator(".drawing")).toBeVisible();
  for (let visit = 0; visit < 2; visit++) {
    await expect(page.locator("[data-project-section]")).toHaveCount(0);
    await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(0);
    await expect(page.locator("#sheetTabs [data-sheet]")).toHaveCount(0);
    await expect(page.locator("#projectTree")).toBeEmpty();
    await expect(page.locator("#sheetDesign")).toBeHidden();
    await expect(page.locator("#projectTree")).not.toContainText("Z0010000");
    if (visit === 0) await page.reload();
  }
  const before = await page.locator(".drawing").boundingBox();
  await page.locator('[data-module="Electrical"]').click();
  await expect(page.locator("#moduleMenu")).toBeVisible();
  expect(await page.locator(".drawing").boundingBox()).toEqual(before);
  await page.screenshot({
    path: test.info().outputPath("copied-autocad-interface.png"),
  });
  await page.keyboard.press("Escape");
  await expect(page.locator("#moduleMenu")).toBeHidden();
  expect(errors).toEqual([]);
});

async function sheetPoint(page: Page, x: number, y: number) {
  return page.locator("#drawing").evaluate(
    (element, point) => {
      const svg = element as SVGSVGElement;
      const converted = new DOMPoint(point.x, point.y).matrixTransform(
        svg.getScreenCTM()!,
      );
      return { x: converted.x, y: converted.y };
    },
    { x, y },
  );
}

async function reopenStudio(page: Page) {
  const acceptBeforeUnload = (dialog: import("@playwright/test").Dialog) => {
    if (dialog.type() === "beforeunload") void dialog.accept();
  };
  page.on("dialog", acceptBeforeUnload);
  try {
    await page.reload();
  } finally {
    page.off("dialog", acceptBeforeUnload);
  }
  await expect(page.locator("#app")).not.toHaveAttribute("inert", "");
}

async function saveDrawing(page: Page, name: string, timeout = 5000) {
  const event = page.waitForEvent("download", { timeout });
  await page.getByRole("button", { name: "Save project", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Save project", exact: true })
    .getByRole("button", { name: "Download a file", exact: true })
    .click();
  const download = await event;
  const path = test.info().outputPath(name + ".adigun.json");
  await download.saveAs(path);
  return { path, data: JSON.parse(fs.readFileSync(path, "utf8")) };
}

async function panDrawingForPoints(
  page: Page,
  points: { x: number; y: number }[],
) {
  const plan = await page.locator("#drawing").evaluate((drawing, points) => {
    const bounds = drawing.getBoundingClientRect();
    const free = (point: { x: number; y: number }) =>
      point.x > bounds.left + 8 &&
      point.x < bounds.right - 8 &&
      point.y > bounds.top + 8 &&
      point.y < bounds.bottom - 8 &&
      drawing.contains(document.elementFromPoint(point.x, point.y));
    if (points.every(free)) return null;
    const center = {
      x: points.reduce((n, p) => n + p.x, 0) / points.length,
      y: points.reduce((n, p) => n + p.y, 0) / points.length,
    };
    for (const y of [0.5, 0.65, 0.4, 0.75])
      for (const x of [0.5, 0.65, 0.35, 0.75]) {
        const delta = {
          x: bounds.x + bounds.width * x - center.x,
          y: bounds.y + bounds.height * y - center.y,
        };
        if (
          !points.every((point) =>
            free({ x: point.x + delta.x, y: point.y + delta.y }),
          )
        )
          continue;
        for (const ay of [0.4, 0.3, 0.6, 0.7])
          for (const ax of [0.4, 0.3, 0.6, 0.7]) {
            const anchor = {
              x: bounds.x + bounds.width * ax,
              y: bounds.y + bounds.height * ay,
            };
            if (
              free(anchor) &&
              free({ x: anchor.x + delta.x, y: anchor.y + delta.y })
            )
              return { anchor, delta };
          }
      }
    throw new Error(
      "No unobstructed native pan gesture could reveal this drawing target",
    );
  }, points);
  if (!plan) return;
  await page.mouse.move(plan.anchor.x, plan.anchor.y);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(
    plan.anchor.x + plan.delta.x,
    plan.anchor.y + plan.delta.y,
    { steps: 8 },
  );
  await page.mouse.up({ button: "middle" });
}

async function revealSheetPoints(
  page: Page,
  points: { x: number; y: number }[],
) {
  await panDrawingForPoints(
    page,
    await Promise.all(
      points.map((point) => sheetPoint(page, point.x, point.y)),
    ),
  );
}

async function revealDrawingTarget(target: Locator) {
  const panel = await target.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const hit = document.elementFromPoint(
      bounds.x + bounds.width / 2,
      bounds.y + bounds.height / 2,
    );
    return hit?.closest("#sidepanel, #rightPanel")?.id;
  });
  const page = target.page();
  if (panel === "sidepanel") await page.locator("#closeLeftPanel").click();
  if (panel === "rightPanel") await page.locator("#closeRightPanel").click();
  const bounds = (await target.boundingBox())!;
  await panDrawingForPoints(page, [
    { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
  ]);
}

async function clickAlignedTerminal(
  page: Page,
  deviceIndex: number,
  pinId: string,
) {
  const pin = page
    .locator("#userDrawings [data-object]:has([data-aligned-terminal])")
    .nth(deviceIndex)
    .locator(`[data-aligned-terminal="${pinId}"]`);
  await revealDrawingTarget(pin);
  await pin.click();
}

async function addSectionSheet(page: Page, section = "A2") {
  await page.locator('[data-project-section="' + section + '"]').click();
  await page.locator("#newSheet").click();
  await page.locator("#sheetDialog [data-new-sheet]").first().click();
  await page
    .locator('[data-section-container="' + section + '"] [data-sheet]')
    .last()
    .click();
}

test("the floating library keeps the project tree visible and closes without resizing the canvas", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-module="Electrical"]').click();
  await page.getByRole("menuitem", { name: "Symbol Library" }).click();
  await expect(page.locator("#projectTree [data-sheet]").first()).toBeVisible();
  await page
    .getByRole("searchbox", { name: "Search symbols" })
    .fill("resistor");
  await expect(page.locator('[data-insert="eplan-resistor"]')).toBeVisible();
  const explorer = (await page.locator("#projectPanel").boundingBox())!;
  const library = (await page.locator("#symbolsPanel").boundingBox())!;
  expect(library.x).toBe(explorer.x);
  expect(library.y).toBeGreaterThan(explorer.y);
  await page
    .getByRole("button", { name: "Project explorer", exact: true })
    .click();
  await expect(page.locator("#projectPanel")).toBeHidden();
  await expect(page.locator("#symbolsPanel")).toBeVisible();
  await page
    .getByRole("button", { name: "Project explorer", exact: true })
    .click();
  await expect(page.locator("#projectPanel")).toBeVisible();
  await page
    .getByRole("button", { name: "Symbol library", exact: true })
    .click();
  await expect(page.locator("#symbolsPanel")).toBeHidden();
  await expect(page.locator("#projectPanel")).toBeVisible();
  const before = (await page.locator(".editor").boundingBox())!.width;
  await page.getByRole("button", { name: "Close left sidebar" }).click();
  await expect(page.locator("#sidepanel")).toBeHidden();
  const collapsed = (await page.locator(".editor").boundingBox())!.width;
  expect(collapsed).toBe(before);
  await page
    .getByRole("button", { name: "Symbol library", exact: true })
    .click();
  await expect(page.locator("#projectPanel")).toBeHidden();
  await page
    .getByRole("button", { name: "Project explorer", exact: true })
    .click();
  await expect(page.locator("#projectTree [data-sheet]").first()).toBeVisible();
  await expect(page.locator('[data-insert="eplan-resistor"]')).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath("library-below-project-explorer.png"),
  });
});

test("library views fit the dock and category, type and project filters show real components", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page
    .getByRole("button", { name: "Symbol library", exact: true })
    .click();
  const views = page.getByRole("group", { name: "Component library views" });
  for (const windowWidth of [800, 1600]) {
    await page.setViewportSize({ width: windowWidth, height: 900 });
    const overflow = await page.locator("#symbolsPanel").evaluate((panel) => {
      const edge = panel.getBoundingClientRect().right;
      return [
        panel.scrollWidth > panel.clientWidth,
        ...Array.from(
          panel.querySelectorAll("#symbolScopes button,#symbolFilters select"),
          (control) => control.getBoundingClientRect().right > edge + 1,
        ),
      ];
    });
    expect(overflow.every((value) => !value)).toBe(true);
  }
  const list = page.locator("#symbolList");
  await views.getByRole("button", { name: "Common parts" }).click();
  const commonCount = await list.locator("[data-insert]").count();
  expect(commonCount).toBeGreaterThanOrEqual(85);
  expect(commonCount).toBeLessThanOrEqual(115);
  await views.getByRole("button", { name: "All parts" }).click();
  await page
    .getByLabel("Component category")
    .selectOption("Automation · WAGO controllers");
  await page.getByLabel("Component type").selectOption("wago-pfc-controller");
  const part = list.locator('[data-insert="wago-750-8217-625-000"]');
  await expect(part).toHaveCount(1);
  await expect(part).toHaveAttribute("title", new RegExp("750-8217/625-000"));
  await expect(part.locator("span").last()).toHaveText(
    "PLC · 750-8217/625-000",
  );
  await part.click();
  const target = await sheetPoint(page, 495, 320);
  await page.mouse.click(target.x, target.y);
  await addSectionSheet(page, "A1");
  await views.getByRole("button", { name: "Project symbols" }).click();
  await expect(list.locator("[data-insert]")).toHaveCount(1);
  await expect(part).toBeVisible();
  await views.getByRole("button", { name: "All parts" }).click();
  await page.locator("#symbolSearch").fill("P1J122728");
  await expect(list.locator('[data-insert="siemens-p1j122728"]')).toBeVisible();
});

test("new project wires attach to terminals, follow edits, undo and reopen", async ({
  page,
}) => {
  page.setDefaultTimeout(5000);
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#newProjectName").fill("Bench circuit");
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-module="Electrical"]').click();
  await page.getByRole("menuitem", { name: /Symbol Library$/ }).click();
  for (const [id, x] of [
    ["terminal", 320],
    ["resistor", 560],
  ] as const) {
    await page.locator("#symbolSearch").fill("eplan-" + id);
    await page.locator(`[data-insert="eplan-${id}"]`).click();
    const point = await sheetPoint(page, x, 300);
    await page.mouse.click(point.x, point.y);
  }
  await page.locator('[data-draw="wire"]').click();
  const start = await sheetPoint(page, 320, 300),
    end = await sheetPoint(page, 500, 300);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
  const initial = await saveDrawing(page, "before-move");
  expect(initial.data.project).toBe("Bench circuit");
  const initialWire = initial.data.objects.find(
    (o: { kind: string }) => o.kind === "wire",
  );
  expect(initialWire.attachments.start.pinId).toBe("1");
  expect(initialWire.attachments.end.pinId).toBe("1");
  await page.locator('[data-draw="select"]').click();
  await page.locator('[data-inspector="Properties"]').click();
  await page
    .locator("#userDrawings .drawing-object")
    .filter({ has: page.locator("title", { hasText: "R1 · Resistor" }) })
    .locator(".component-hit-target")
    .click();
  await page.locator('[data-object-coordinate="x"]').fill("653");
  await page.locator('[data-object-coordinate="x"]').press("Tab");
  const moved = await saveDrawing(page, "moved");
  expect(
    moved.data.objects.find((o: { kind: string }) => o.kind === "wire").x2,
  ).toBe(600);
  await page.locator('[data-action="undo"]').first().click();
  const undone = await saveDrawing(page, "undone");
  expect(
    undone.data.objects.find((o: { kind: string }) => o.kind === "wire").x2,
  ).toBe(500);
  await page.locator('[data-action="redo"]').first().click();
  await page.locator('[data-component-property="ref"]').fill("R7");
  await page.locator('[data-component-property="ref"]').press("Tab");
  const saved = await saveDrawing(page, "final-circuit");
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(
    page.locator("#userDrawings title").filter({ hasText: "R7 · Resistor" }),
  ).toHaveCount(1);
  const reopened = await saveDrawing(page, "reopened");
  expect(reopened.data.objects).toEqual(saved.data.objects);
  expect(reopened.data.project).toBe("Bench circuit");
  expect(errors).toEqual([]);
});

test("existing New Project dialog opens both connected editable examples", async ({
  page,
}) => {
  test.setTimeout(60000);
  page.setDefaultTimeout(6000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/#studio");
  for (const id of ["indicator", "relay"]) {
    await page.locator('[data-action="new"]').first().click();
    await page.locator("#newProjectName").fill(id + " workshop");
    await page.locator("#projectTemplate").selectOption(id);
    await page.locator("#createProject").click();
    await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(0);
    await page.locator("#projectTree [data-sheet]").first().click();
    await page.locator("#closeLeftPanel").click();
    await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(9);
    await page.locator('[data-draw="select"]').click();
    await page.locator('[data-inspector="Properties"]').click();
    const target = await page
      .locator("#userDrawings .component-hit-target")
      .first()
      .boundingBox();
    expect(target).toBeTruthy();
    await page.mouse.click(
      target!.x + target!.width / 4,
      target!.y + target!.height / 4,
    );
    const reference = page.locator('[data-component-property="ref"]');
    await expect(reference).toHaveValue("X1");
    await reference.fill("EDITED1");
    await reference.press("Tab");
    const saved = await saveDrawing(page, id);
    expect(saved.data.project).toBe(id + " workshop");
    expect(
      saved.data.objects.some((o: { ref?: string }) => o.ref === "EDITED1"),
    ).toBe(true);
    expect(
      saved.data.objects.filter((o: { kind: string }) => o.kind === "wire"),
    ).toHaveLength(4);
    const existing = saved.data.objects.find(
      (o: { kind: string }) => o.kind === "wire",
    );
    await page.keyboard.press("Escape");
    const path = page.locator(
      `#userDrawings path[data-object="${existing.id}"]`,
    );
    await revealDrawingTarget(path);
    const middle = await path.evaluate((element: SVGPathElement) => {
      const point = element.getPointAtLength(element.getTotalLength() / 2);
      const screen = point.matrixTransform(element.getScreenCTM()!);
      return { x: screen.x, y: screen.y };
    });
    await page.mouse.click(middle.x, middle.y);
    if (!(await page.locator("#rightPanel").isVisible()))
      await page.locator('[data-inspector="Properties"]').click();
    await page.locator('[data-delete-object="' + existing.id + '"]').click();
    await page.locator('[data-draw="wire"]').click();
    const start = await sheetPoint(page, existing.x1, existing.y1);
    const end = await sheetPoint(page, existing.x2, existing.y2);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y);
    await page.mouse.up();
    const rewired = await saveDrawing(page, id + "-rewired");
    const wires = rewired.data.objects.filter(
      (o: { kind: string }) => o.kind === "wire",
    );
    expect(wires).toHaveLength(4);
    expect(
      wires.find(
        (o: { id: string }) =>
          !saved.data.objects.some(
            (previous: { id: string }) => previous.id === o.id,
          ),
      ).attachments,
    ).toEqual(existing.attachments);
    await reopenStudio(page);
    await page.locator("#openFile").setInputFiles(rewired.path);
    const reopened = await saveDrawing(page, id + "-reopened");
    expect(reopened.data.objects).toEqual(rewired.data.objects);
    await page.locator('[data-inspector="Electrical checks"]').click();
    await expect(page.locator("#inspectorContent")).toContainText(
      "No wire geometry issues found",
    );
    await page.locator("#closeRightPanel").click();
  }
  expect(errors).toEqual([]);
});

for (const [id, count, wireCount, expectedNets, title] of [
  ["hardware-plc-input", 13, 6, 4, "PLC digital input bench"],
  ["hardware-relay", 15, 6, 6, "24 V momentary relay control"],
  ["hardware-sensor", 9, 3, 3, "PNP proximity sensor terminal wiring"],
  ["hardware-sitop", 7, 2, 2, "SITOP 24 V terminal distribution"],
] as const) {
  test(`manufacturer projects open, expose editable parts and preserve connections on reopen [${id}]`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/#studio");
    await page.locator('[data-action="new"]').first().click();
    await page.locator("#newProjectName").fill(id + " bench");
    await page.locator("#projectTemplate").selectOption(id);
    await page.locator("#createProject").click();
    await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(0);
    await page.locator("#projectTree [data-sheet]").first().click();
    await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(
      count,
    );
    await page.locator('[data-inspector="Properties"]').click();
    const device = page.locator("#userDrawings .drawing-object").first();
    await revealDrawingTarget(device);
    await device.click();
    await expect(page.locator("#sheetDesignation")).toHaveText("A2/000");
    await expect(
      page.locator("#inspectorContent .inspector-block").first(),
    ).toContainText(title);
    await expect(page.locator("#inspectorContent")).toContainText(
      /UK 5 N|UT 2,5|SITOP PSU100C/,
    );
    await page.locator('[data-component-property="ref"]').fill("TEST1");
    await page.locator('[data-component-property="ref"]').press("Tab");
    await page.locator("[data-rotate-object]").click();
    const saved = await saveDrawing(page, id);
    expect(saved.data.objects[0].rotation).toBe(90);
    expect(
      saved.data.objects.filter((o: { kind: string }) => o.kind === "wire"),
    ).toHaveLength(wireCount);
    expect(
      saved.data.objects.some((o: { ref?: string }) => o.ref === "TEST1"),
    ).toBe(true);
    await reopenStudio(page);
    await page.locator("#openFile").setInputFiles(saved.path);
    await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(
      count,
    );
    const reopened = await saveDrawing(page, id + "-restored");
    expect(reopened.data.objects).toEqual(saved.data.objects);
    await page.locator('[data-inspector="Electrical checks"]').click();
    await expect(page.locator("#inspectorContent")).toContainText(
      "Geometry errors0",
    );
    await expect(page.locator("#inspectorContent")).toContainText(
      "Connected nets" + expectedNets,
    );
    expect(errors).toEqual([]);
  });
}

test("imported sheet metadata overrides sample labels when opening properties", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#newProjectName").fill("Imported cabinet");
  await page.locator("#createProject").click();
  const saved = await saveDrawing(page, "metadata-source");
  delete saved.data.openSheetIds;
  delete saved.data.sections;
  delete saved.data.activeSection;
  saved.data.activeSheet = "control";
  saved.data.sheets = [
    { id: "control", number: "CAB/042", name: "Pump enable circuit" },
  ];
  saved.data.objects = [];
  saved.data.sheetLabels = {};
  await page.locator("#openFile").setInputFiles({
    name: "cabinet.adigun.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(saved.data)),
  });
  await page.locator('[data-inspector="Electrical checks"]').click();
  await page.locator('[data-inspector="Properties"]').click();
  await expect(page.locator("#sheetDesignation")).toHaveText("CAB/042");
  await expect(page.locator('#sheetTabs [data-sheet="control"]')).toContainText(
    "CAB/042 · Pump enable circuit",
  );
  await expect(
    page.locator('#projectTree [data-sheet="control"]'),
  ).toHaveAttribute("aria-label", "CAB/042 · Pump enable circuit");
  await expect(
    page.locator("#inspectorContent .inspector-block").first(),
  ).toContainText("Pump enable circuit");
  await expect(page.locator("#drawing")).toHaveAttribute(
    "aria-label",
    "Electrical drawing · Pump enable circuit",
  );
});

test("existing insertion toolbar places verified PLC motor and earth terminal", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  const parts = [
    ["plc", "siemens-6es7212-1ae40-0xb0"],
    ["motor", "sew-eurodrive-drn63ms4"],
    ["ground", "phoenix-contact-3212147"],
  ];
  for (const [index, [tool]] of parts.entries()) {
    const button = page.locator(`[data-insert-tool="${tool}"]`);
    await expect(button).toBeEnabled();
    await button.click();
    await page
      .locator("#drawing")
      .click({ position: { x: 300 + index * 340, y: 340 } });
  }
  const saved = await saveDrawing(page, "toolbar-parts");
  expect(
    saved.data.objects.map((item: { componentId: string }) => item.componentId),
  ).toEqual(parts.map((part) => part[1]));
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(3);
  expect(errors).toEqual([]);
});

test("existing Electrical Symbol Library places and saves original Eplan symbols", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#newProjectName").fill("Eplan symbol regression");
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-module="Electrical"]').click();
  await page.getByRole("menuitem", { name: /Symbol Library$/ }).click();
  await expect(page.locator('#symbolList [data-insert^="eplan-"]')).toHaveCount(
    86,
  );
  await page.locator("#symbolSearch").fill("eplan-resistor");
  await expect(page.locator("#symbolList .symbol-row")).toHaveCount(1);
  await page.locator('[data-insert="eplan-resistor"]').click();
  await page.locator("#drawing").click({ position: { x: 350, y: 220 } });
  const placed = page.locator("#userDrawings .drawing-object").filter({
    has: page.locator("title", {
      hasText: "Original Eplan electrical symbol",
    }),
  });
  await expect(placed).toHaveCount(1);
  await expect(placed.locator("rect:not(.component-hit-target)")).toHaveCount(
    1,
  );
  await expect(placed.locator("[data-aligned-terminal]")).toHaveCount(2);
  const downloadEvent = page.waitForEvent("download");
  await page.locator('[data-action="save"]').first().click();
  await page
    .getByRole("dialog", { name: "Save project", exact: true })
    .getByRole("button", { name: "Download a file", exact: true })
    .click();
  const download = await downloadEvent;
  const saved = test.info().outputPath("original-symbol.adigun.json");
  await download.saveAs(saved);
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved);
  await expect(placed).toHaveCount(1);
  await expect(placed.locator(":scope > title")).toContainText(
    "manufacturer part not assigned",
  );
  expect(errors).toEqual([]);
});

test("new projects own four empty sections and continuously numbered sheets survive reopening", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-panel="symbols"]').click();
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#newProjectName").fill("Section workflow");
  await page.locator("#createProject").click();
  await expect(page.locator("[data-project-root] b")).toHaveText(
    "Section workflow",
  );
  await expect(page.locator("[data-project-section]")).toHaveCount(4);
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(0);
  const empty = await saveDrawing(page, "empty-four-sections");
  expect(
    empty.data.sections.map((section: { id: string }) => section.id),
  ).toEqual(["A1", "A2", "A3", "A4"]);
  expect(empty.data.sheets).toEqual([]);
  expect(empty.data.objects).toEqual([]);
  expect(empty.data.activeSheet).toBeNull();
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(empty.path);
  await expect(page.locator("[data-project-section]")).toHaveCount(4);
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(0);
  for (const section of ["A2", "A4", "A1", "A3", "A1"])
    await addSectionSheet(page, section);
  const saved = await saveDrawing(page, "sectioned");
  expect(
    saved.data.sheets.map((sheet: { number: string }) => sheet.number),
  ).toEqual(["A1/000", "A1/001", "A2/002", "A3/003", "A4/004"]);
  for (const sheet of saved.data.sheets) {
    await expect(
      page.locator(
        '[data-section-container="' +
          sheet.sectionId +
          '"] [data-sheet="' +
          sheet.id +
          '"]',
      ),
    ).toBeVisible();
  }
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  const reopened = await saveDrawing(page, "sectioned-reopened");
  expect(reopened.data.sections).toEqual(saved.data.sections);
  expect(reopened.data.sheets).toEqual(saved.data.sheets);
  await addSectionSheet(page, "A2");
  const extended = await saveDrawing(page, "sectioned-extended");
  expect(
    extended.data.sheets.map((sheet: { number: string }) => sheet.number),
  ).toEqual(["A1/000", "A1/001", "A2/002", "A2/003", "A3/004", "A4/005"]);
});

test("Project Explorer exposes searchable examples and opens an editable copy", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-panel="symbols"]').click();
  await expect(page.locator("#projectPanel")).toBeVisible();
  await page.locator('[data-panel="project"]').click();
  await expect(page.locator("#projectPanel")).toBeVisible();
  await expect(page.locator("#symbolsPanel")).toBeVisible();
  const examples = page.locator("#projectTree [data-project-example]");
  await expect(examples).toHaveCount(editorExampleIds.length);
  expect(
    await examples.evaluateAll((items) =>
      items.map((item) => item.getAttribute("data-project-example")).sort(),
    ),
  ).toEqual([...editorExampleIds].sort());
  await expect(examples.first()).toBeVisible();
  await page.locator("#projectSearch").fill("PLC digital input");
  const plc = page.locator('[data-project-example="hardware-plc-input"]');
  await expect(plc).toBeVisible();
  await expect(page.locator('[data-project-example="indicator"]')).toBeHidden();
  await plc.press("Enter");
  await expect(page.locator("#projectTemplate")).toHaveValue(
    "hardware-plc-input",
  );
  await expect(page.locator("#newProjectName")).toHaveValue(
    "PLC digital input bench",
  );
  await page.locator("#createProject").click();
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(0);
  await page.locator("#projectTree [data-sheet]").first().click();
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(13);
  await page.locator('[data-inspector="Electrical checks"]').click();
  await expect(page.locator("#inspectorContent")).toContainText(
    "Connected nets4",
  );
  const saved = await saveDrawing(page, "explorer-example");
  expect(
    saved.data.objects.filter(
      (object: { kind: string }) => object.kind === "wire",
    ),
  ).toHaveLength(6);
  const cpu = saved.data.objects.find(
    (object: { componentId?: string }) =>
      object.componentId === "siemens-6es7212-1ae40-0xb0",
  );
  await page.locator(`[data-object="${cpu.id}"]`).click();
  await page.locator('[data-inspector="Properties"]').click();
  await page.getByText("PLC I/O assignments", { exact: true }).click();
  const signal = page.getByLabel("X10:7 DI a.0 signal", { exact: true });
  await expect(signal).toHaveValue("Start pushbutton");
  await signal.fill("Operator start request");
  await signal.press("Tab");
  const address = page.getByLabel("X10:7 DI a.0 configured address", {
    exact: true,
  });
  await address.fill("%I0.0");
  await address.press("Tab");
  const duplicate = page.getByLabel("X10:8 DI a.1 configured address", {
    exact: true,
  });
  await duplicate.fill("%i0.0");
  await duplicate.press("Tab");
  await expect(duplicate).toHaveValue("");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export PLC I/O register" }).click();
  const csv = fs.readFileSync(await (await download).path(), "utf8");
  expect(csv).toMatch(
    /"X10:7","DI a.0","Operator start request","%I0.0","wire-hardware-plc-input-\d+","S1:14"/,
  );
  const mapped = await saveDrawing(page, "plc-mapped");
  await page.locator("#openFile").setInputFiles(mapped.path);
  await expect(page.locator("#statusText")).toContainText(
    "plc-mapped.adigun.json opened",
  );
  await page.locator(`[data-object="${cpu.id}"]`).click();
  await page.locator('[data-inspector="Properties"]').click();
  await page.getByText("PLC I/O assignments", { exact: true }).click();
  await expect(address).toHaveValue("%I0.0");
  const explorer = page.locator('[data-panel="project"]');
  await explorer.click();
  await expect(page.locator("#projectPanel")).toBeHidden();
  await explorer.click();
  await expect(page.locator("#projectSearch")).toHaveValue("");
  await expect(page.locator("[data-project-section]")).toHaveCount(4);
});

test("integrated PLC example preserves its input and output wiring through edits and exports", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#projectTemplate").selectOption("hardware-plc-io");
  await page.locator("#createProject").click();
  await page.locator("#projectTree [data-sheet]").first().click();
  const original = await saveDrawing(page, "plc-integrated-original");
  const component = (ref: string) =>
    original.data.objects.find((item: { ref?: string }) => item.ref === ref);
  const cpu = component("A1"),
    lamp = component("H1");
  await page.locator(`[data-object="${cpu.id}"]`).click();
  await page.locator('[data-inspector="Properties"]').click();
  await page.getByText("PLC I/O assignments", { exact: true }).click();
  const output = page.getByLabel("X12:3 DQ a.0 configured address", {
    exact: true,
  });
  const input = page.getByLabel("X10:7 DI a.0 configured address", {
    exact: true,
  });
  await input.fill("%I0.0");
  await input.press("Tab");
  await output.fill("%Q0.0");
  await output.press("Tab");
  const exportPending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export PLC I/O register" }).click();
  const csv = fs.readFileSync(await (await exportPending).path(), "utf8");
  expect(csv).toMatch(
    /"X10:7","DI a.0","Start pushbutton","%I0.0","wire-hardware-plc-io-\d+","S1:14"/,
  );
  expect(csv).toMatch(
    /"X12:3","DQ a.0","Indicator request","%Q0.0","wire-hardware-plc-io-\d+","H1:X1"/,
  );
  const lampTarget = page.locator(`[data-object="${lamp.id}"]`);
  await revealDrawingTarget(lampTarget);
  await lampTarget.click();
  if (!(await page.locator("#rightPanel").isVisible()))
    await page.locator('[data-inspector="Properties"]').click();
  const x = page.locator('[data-object-coordinate="x"]');
  await x.fill(String(lamp.x + 10));
  await x.press("Tab");
  const edited = await saveDrawing(page, "plc-integrated-edited");
  const signalWire = edited.data.objects.find(
    (item: { attachments?: { start?: { pinId: string } } }) =>
      item.attachments?.start?.pinId === "x12-3",
  );
  expect(signalWire.attachments.end).toEqual({
    instanceId: lamp.id,
    pinId: "terminal-x1",
  });
  expect(signalWire.x2).toBe(lamp.x + 10 - 60);
  await page.locator("#openFile").setInputFiles(edited.path);
  await expect(page.locator("#statusText")).toContainText(
    "plc-integrated-edited.adigun.json opened",
  );
  await page.locator('[data-inspector="Electrical checks"]').click();
  await expect(page.locator("#inspectorContent")).toContainText(
    "Connected nets7",
  );
  const reopened = await saveDrawing(page, "plc-integrated-reopened");
  expect(reopened.data.objects).toEqual(edited.data.objects);
  await page.keyboard.press("Control+k");
  await page.locator("#commandSearch").fill("Export drawing geometry as DXF");
  const dxfPending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export drawing geometry as DXF" })
    .click();
  const parsed = new DxfParser().parseSync(
    fs.readFileSync(await (await dxfPending).path(), "utf8"),
  )!;
  expect(parsed.entities).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: "LINE",
        layer: "connections",
        vertices: [
          { x: signalWire.x1, y: -signalWire.y1 },
          { x: signalWire.x2, y: -signalWire.y2 },
        ],
      }),
      expect.objectContaining({ type: "LWPOLYLINE", layer: "connections" }),
      expect.objectContaining({ type: "CIRCLE", layer: "devices" }),
      expect.objectContaining({ type: "TEXT", text: "H1" }),
    ]),
  );
  await addSectionSheet(page, "A3");
  const cabinetSheet = page
    .locator('[data-section-container="A3"] [data-sheet]')
    .last();
  await page.locator(`#projectTree [data-sheet="${cpu.sheetId}"]`).click();
  await page.locator(`[data-object="${cpu.id}"]`).click();
  await page.locator('[data-inspector="Properties"]').click();
  const addPlacement = page.getByRole("button", {
    name: "Add linked panel placement",
  });
  await addPlacement.click();
  const terminal = component("X1");
  await page.locator(`#projectTree [data-sheet="${cpu.sheetId}"]`).click();
  const terminalTarget = page.locator(`[data-object="${terminal.id}"]`);
  await revealDrawingTarget(terminalTarget);
  await terminalTarget.click();
  if (!(await page.locator("#rightPanel").isVisible()))
    await page.locator('[data-inspector="Properties"]').click();
  await addPlacement.click();
  if (!(await page.locator("#projectPanel").isVisible()))
    await page.locator('[data-panel="project"]').click();
  await cabinetSheet.click();
  const cabinet = await saveDrawing(page, "plc-with-cabinet");
  const placements = cabinet.data.objects.filter(
    (object: { kind: string }) => object.kind === "panel-placement",
  );
  expect(
    placements.map((placement: { deviceId: string }) => placement.deviceId),
  ).toEqual([cpu.id, terminal.id]);
  await page.locator("#openFile").setInputFiles(cabinet.path);
  await expect(page.locator("#statusText")).toContainText(
    "plc-with-cabinet.adigun.json opened",
  );
  await page.keyboard.press("Control+k");
  await page.locator("#commandSearch").fill("Preview panel in 3D");
  await page
    .locator("#commandList")
    .getByText("Preview panel in 3D", { exact: true })
    .click();
  await expect(
    page.locator(`[data-panel-body="${placements[0].id}"] title`),
  ).toHaveText("A1 · 90 × 100 × 75 mm · Z 0 mm");
  await expect(page.locator("[data-panel-collision]")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Bill of materials", exact: true })
    .click();
  const bomPending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV", exact: true }).click();
  const bom = fs.readFileSync(await (await bomPending).path(), "utf8");
  expect(bom).toMatch(/"6ES7212-1AE40-0XB0",[^\r\n]+,"1","A1",/);
});

test("both component pickers search the full real catalogue and place exact matches", async ({
  page,
}) => {
  await page.goto("/#studio");
  await expect(page.locator("#app")).not.toHaveAttribute("inert", "");
  const total = await page.evaluate(
    () => Reflect.get(window, "AdigunCADEngine").catalog().length,
  );
  expect(total).toBeGreaterThanOrEqual(10000);
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const sidebar = page.locator("#symbolList");
  await expect(sidebar.locator(".symbol-row")).toHaveCount(250);
  await sidebar.getByRole("button", { name: "Next results" }).click();
  await expect(sidebar.getByRole("status")).toHaveText("251–500 of " + total);
  await sidebar.getByRole("button", { name: "Previous results" }).click();
  await expect(sidebar.getByRole("status")).toHaveText("1–250 of " + total);
  await page.locator("#symbolSearch").fill("WAGO 2202-1406");
  await expect(sidebar.locator(".symbol-row")).toHaveCount(1);
  await sidebar.locator('[data-insert="wago-2202-1406"]').click();
  const first = await sheetPoint(page, 400, 250);
  await page.mouse.click(first.x, first.y);

  await page.keyboard.press("Control+k");
  await page.getByRole("button", { name: /Insert electrical symbol/ }).click();
  const picker = page.locator("#symbolsDialog");
  const list = picker.locator(".command-list");
  await expect(list.locator(".command-item")).toHaveCount(250);
  await list.getByRole("button", { name: "Next results" }).click();
  await expect(list.getByRole("status")).toHaveText("251–500 of " + total);
  await picker
    .getByRole("searchbox", { name: "Search component library" })
    .fill("WAGO 2202-1406");
  await expect(list.locator(".command-item")).toHaveCount(1);
  await list.getByRole("button", { name: /2202-1406/ }).click();
  const second = await sheetPoint(page, 650, 250);
  await page.mouse.click(second.x, second.y);
  const saved = await saveDrawing(page, "catalog-scale");
  expect(
    saved.data.objects.filter(
      (item: { componentId?: string }) => item.componentId === "wago-2202-1406",
    ),
  ).toHaveLength(2);
});

test("WINSTA plug and socket expose their marked mating contacts", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, x] of [
    ["890-213", 400],
    ["890-203", 650],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    await page.locator('[data-insert="wago-' + code + '"]').click();
    await clickAt(x, 250);
  }
  await clickAt(472, 250);
  await clickAt(578, 250);
  const saved = await saveDrawing(page, "winsta-pe");
  expect(saved.data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "contact-2" }),
        end: expect.objectContaining({ pinId: "contact-2" }),
      },
    }),
  );
});

test("PCB terminal blocks expose wire clamps and solder pins on the canvas", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  await page.locator("#symbolSearch").fill("250-202/000-006");
  const entry = page.locator('[data-insert="wago-250-202_000-006"]');
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const x of [400, 650]) {
    await entry.click();
    await clickAt(x, 250);
  }
  await clickAlignedTerminal(page, 0, "pad-2");
  await clickAlignedTerminal(page, 1, "clamp-1");
  await clickAt(400, 250);
  await page.locator('[data-inspector="Properties"]').click();
  await page.getByText("PCB drill centers (mm)", { exact: true }).click();
  await expect(page.locator("#inspectorContent")).toContainText(
    "X 3.5 · Y 5 · Ø 1.1",
  );
  await expect(page.locator("#inspectorContent")).toContainText(
    "250-202/000-006",
  );
  const saved = await saveDrawing(page, "pcb-clamp-to-pad");
  expect(
    saved.data.objects.filter(
      (item: { componentId?: string }) =>
        item.componentId === "wago-250-202_000-006",
    ),
  ).toHaveLength(2);
  expect(saved.data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "pad-2" }),
        end: expect.objectContaining({ pinId: "clamp-1" }),
      },
    }),
  );
});

test("SIPROTEC exact order code places with marked terminals and saves supply wiring", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  await page.locator("#symbolSearch").fill("P1J122728");
  const part = page.locator('[data-insert="siemens-p1j122728"]');
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const x of [360, 920]) {
    await part.click();
    await clickAt(x, 380);
  }
  await expect(
    page
      .locator("#userDrawings .drawing-object")
      .getByText("D14", { exact: true }),
  ).toHaveCount(2);
  await clickAlignedTerminal(page, 0, "l1");
  await clickAlignedTerminal(page, 1, "l1");
  const { data } = await saveDrawing(page, "siprotec-wiring");
  expect(data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "l1" }),
        end: expect.objectContaining({ pinId: "l1" }),
      },
    }),
  );
});

test("PFC200 places by exact code, exposes communications and wires its field supply", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  await page.locator("#symbolSearch").fill("750-8217/625-000");
  const part = page.locator('[data-insert="wago-750-8217-625-000"]');
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const x of [400, 650]) {
    await part.click();
    await clickAt(x, 250);
  }
  await expect(
    page
      .locator("#userDrawings .drawing-object")
      .getByText("2 × RJ45", { exact: true }),
  ).toHaveCount(2);
  const devices = page.locator("#userDrawings .drawing-object");
  await devices.nth(0).locator('[data-aligned-terminal="clamp-6"]').click();
  await devices.nth(1).locator('[data-aligned-terminal="clamp-2"]').click();
  const { data } = await saveDrawing(page, "pfc200-field-wiring");
  expect(data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "clamp-6" }),
        end: expect.objectContaining({ pinId: "clamp-2" }),
      },
    }),
  );
});

test("Harmony ZBE101 places, wires by marked terminals and preserves the open contact", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  await page.locator("#symbolSearch").fill("ZBE101");
  const entry = page.locator('[data-insert="schneider-zbe101"]');
  const clickAt = async (x: number) => {
    const point = await sheetPoint(page, x, 250);
    await page.mouse.click(point.x, point.y);
  };
  for (const x of [400, 650]) {
    await entry.click();
    await clickAt(x);
  }
  const parts = page.locator("#userDrawings .drawing-object text");
  await expect(parts.filter({ hasText: /^3$/ })).toHaveCount(2);
  await expect(parts.filter({ hasText: /^4$/ })).toHaveCount(2);
  await clickAt(455);
  await clickAt(595);
  const { data } = await saveDrawing(page, "harmony-contact-block");
  expect(data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "contact-4" }),
        end: expect.objectContaining({ pinId: "contact-3" }),
      },
    }),
  );
  const connections = await page.evaluate(
    () =>
      Reflect.get(window, "AdigunCADEngine").component("schneider-zbe101")
        .symbol.internalConnections,
  );
  expect(connections).toEqual([]);
  const envelope = await page.evaluate(
    () =>
      Reflect.get(window, "AdigunCADEngine").component("schneider-zbe101")
        .panelFootprint,
  );
  expect(envelope).toMatchObject({
    widthMm: 9.825,
    heightMm: 32,
    depthMm: 28.3,
  });
});

test("WAGO CAGE CLAMP terminals can be found, placed and wired by exact code", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const place = async (code: string, x: number) => {
    await page.locator("#symbolSearch").fill(code);
    await page.locator('[data-insert="wago-' + code + '"]').click();
    const point = await sheetPoint(page, x, 250);
    await page.mouse.click(point.x, point.y);
  };
  await place("285-635", 400);
  await place("281-652", 650);
  for (const [x, y] of [
    [472, 250],
    [578, 240],
  ]) {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  }
  const native = await saveDrawing(page, "topjob-variants");
  expect(native.data.objects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ componentId: "wago-285-635" }),
      expect.objectContaining({ componentId: "wago-281-652" }),
      expect.objectContaining({
        kind: "wire",
        attachments: {
          start: expect.objectContaining({ pinId: "clamp-2" }),
          end: expect.objectContaining({ pinId: "clamp-1" }),
        },
      }),
    ]),
  );
});

test("WAGO matrix terminals wire the documented commoned and isolated levels", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, x] of [
    ["727-225", 400],
    ["727-219", 700],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    await page.locator('[data-insert="wago-' + code + '"]').click();
    await clickAt(x, 300);
  }
  await clickAlignedTerminal(page, 0, "clamp-l1-3");
  await clickAlignedTerminal(page, 1, "clamp-l1-1");
  const saved = await saveDrawing(page, "wago-matrix-terminal");
  expect(saved.data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "clamp-l1-3" }),
        end: expect.objectContaining({ pinId: "clamp-l1-1" }),
      },
    }),
  );
  const connectedPotentials = await page.evaluate(
    (objects) =>
      Reflect.get(window, "AdigunCADEngine")
        .analyze(objects)
        .nets.map((net: { pins: unknown[] }) => net.pins.length),
    saved.data.objects,
  );
  expect(connectedPotentials).toEqual([20]);
});

test("WAGO double-deck terminal exposes both levels and stays wired on reopen", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const search = page.locator("#symbolSearch");
  await search.fill("2202-2234");
  await page.locator('[data-insert="wago-2202-2234"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  await clickAt(400, 250);
  await search.fill("eplan-terminal");
  await page.locator('[data-insert="eplan-terminal"]').click();
  await clickAt(650, 223);
  await clickAlignedTerminal(page, 0, "clamp-u2");
  await clickAt(650, 223);
  const native = await saveDrawing(page, "wago-deck-wired");
  const terminal = native.data.objects.find(
    (item: { componentId?: string }) => item.componentId === "wago-2202-2234",
  );
  const wire = native.data.objects.find(
    (item: { kind: string }) => item.kind === "wire",
  );
  expect(wire.attachments.start).toEqual({
    instanceId: terminal.id,
    pinId: "clamp-u2",
  });
  await page.locator("#openFile").setInputFiles(native.path);
  await expect(page.locator("#statusText")).toContainText(
    "wago-deck-wired.adigun.json opened",
  );
  await page.locator(`[data-object="${terminal.id}"]`).click();
  await page.locator('[data-inspector="Properties"]').click();
  await expect(page.locator("#inspectorContent")).toContainText("4 · U1");
  await expect(page.locator("#inspectorContent")).toContainText("Fitted");
  await expect(page.locator("#inspectorContent")).toContainText("Blue");
  await page
    .getByRole("button", { name: "Electrical checks", exact: true })
    .click();
  const pending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export terminal register CSV" })
    .click();
  const csv = fs.readFileSync(await (await pending).path(), "utf8");
  expect(csv).toMatch(/"U2","clamp-u2","Attached",[^\r\n]*,"U1 \/ U2"/);
  expect(csv).toMatch(/"L2","clamp-l2","Unwired",[^\r\n]*,"L1 \/ L2"/);
  const reopened = await saveDrawing(page, "wago-deck-reopened");
  expect(reopened.data.objects).toEqual(native.data.objects);
});

for (const [inputCode, inputPin, inputY] of [
  ["750-430/040-000", "di1", 214],
  ["750-1405", "di15", 334],
] as const) {
  test(`WAGO ${inputCode} can be wired and assigned through Properties`, async ({
    page,
  }) => {
    await page.goto("/#studio");
    await page.locator('[data-action="new"]').first().click();
    await page.locator("#createProject").click();
    await addSectionSheet(page);
    await page.locator('[data-panel="symbols"]').click();
    const clickAt = async (x: number, y: number) => {
      const point = await sheetPoint(page, x, y);
      await page.mouse.click(point.x, point.y);
    };
    for (const [code, x] of [
      ["753-530", 400],
      [inputCode, 650],
    ] as const) {
      await page.locator("#symbolSearch").fill(code);
      await page
        .locator('[data-insert="wago-' + code.replace("/", "_") + '"]')
        .click();
      await clickAt(x, 250);
    }
    await clickAt(472, 214);
    await clickAt(578, inputY);
    await clickAt(650, 250);
    await page.locator('[data-inspector="Properties"]').click();
    await page.getByText("PLC I/O assignments", { exact: true }).click();
    const signal = page.getByLabel(inputPin.toUpperCase() + " signal", {
      exact: true,
    });
    await signal.fill("Feedback");
    await signal.press("Tab");
    const saved = await saveDrawing(page, "wago-digital-io");
    expect(saved.data.objects).toContainEqual(
      expect.objectContaining({
        componentId: "wago-" + inputCode.replace("/", "_"),
        plcIo: { [inputPin]: { signal: "Feedback", address: "" } },
      }),
    );
    expect(saved.data.objects).toContainEqual(
      expect.objectContaining({
        kind: "wire",
        attachments: {
          start: expect.objectContaining({ pinId: "do2" }),
          end: expect.objectContaining({ pinId: inputPin }),
        },
      }),
    );
  });
}

test("WAGO field cable assemblies preserve documented conductor and connector identities", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, x] of [
    ["756-5507/030-020", 400],
    ["756-5401/030-010", 700],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    const id = "wago-" + code.replaceAll("/", "_");
    await page.locator('[data-insert="' + id + '"]').click();
    await clickAt(x, 250);
  }
  await clickAlignedTerminal(page, 0, "end-b-3");
  await clickAlignedTerminal(page, 1, "end-a-3");
  await clickAt(400, 250);
  await page.locator('[data-inspector="Properties"]').click();
  await expect(page.locator("#inspectorContent")).toContainText("M8 socket");
  await expect(page.locator("#inspectorContent")).toContainText("3: blue");
  const saved = await saveDrawing(page, "wago-field-cable");
  expect(saved.data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "end-b-3" }),
        end: expect.objectContaining({ pinId: "end-a-3" }),
      },
    }),
  );
});

test("WINSTA DALI assemblies keep positive and negative channels on distinct terminals", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, x] of [
    ["891-8282/016-101", 400],
    ["891-8282/016-201", 700],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    const id = "wago-" + code.replaceAll("/", "_");
    await page.locator('[data-insert="' + id + '"]').click();
    await clickAt(x, 250);
  }
  for (const terminal of ["positive", "negative"]) {
    await clickAlignedTerminal(page, 0, "plug-" + terminal);
    await clickAlignedTerminal(page, 1, "socket-" + terminal);
  }
  const saved = await saveDrawing(page, "winsta-dali");
  for (const terminal of ["positive", "negative"]) {
    expect(saved.data.objects).toContainEqual(
      expect.objectContaining({
        kind: "wire",
        attachments: {
          start: expect.objectContaining({ pinId: "plug-" + terminal }),
          end: expect.objectContaining({ pinId: "socket-" + terminal }),
        },
      }),
    );
  }
});

test("WINSTA plug-to-free-lead assemblies retain documented cable end identity", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, x] of [
    ["771-9993/206-101", 400],
    ["891-8993/005-101", 700],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    const id = "wago-" + code.replace("/", "_");
    await page.locator('[data-insert="' + id + '"]').click();
    await clickAt(x, 250);
  }
  await clickAt(492, 214);
  await clickAt(608, 214);
  await clickAt(400, 250);
  await page.locator('[data-inspector="Properties"]').click();
  await expect(page.locator("#inspectorContent")).toContainText(
    "plug–free end",
  );
  const saved = await saveDrawing(page, "winsta-plug-free-leads");
  expect(saved.data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "lead-l" }),
        end: expect.objectContaining({ pinId: "socket-l" }),
      },
    }),
  );
});

test("WINSTA four-pole assemblies expose exact ratings and separate switched conductors", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, x] of [
    ["771-9294/016-101", 400],
    ["771-9294/016-201", 700],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    await page
      .locator('[data-insert="wago-' + code.replace("/", "_") + '"]')
      .click();
    await clickAt(x, 250);
  }
  for (const terminal of ["n", "pe", "2-l", "1-l-prime"]) {
    await clickAlignedTerminal(page, 0, "plug-" + terminal);
    await clickAlignedTerminal(page, 1, "socket-" + terminal);
  }
  await clickAt(400, 250);
  await page.locator('[data-inspector="Properties"]').click();
  await expect(page.locator("#inspectorContent")).toContainText("400 V");
  await expect(page.locator("#inspectorContent")).toContainText("16 A");
  await expect(page.locator("#inspectorContent")).toContainText("6 kV");
  const saved = await saveDrawing(page, "winsta-cable");
  for (const terminal of ["n", "pe", "2-l", "1-l-prime"]) {
    expect(saved.data.objects).toContainEqual(
      expect.objectContaining({
        kind: "wire",
        attachments: {
          start: expect.objectContaining({ pinId: "plug-" + terminal }),
          end: expect.objectContaining({ pinId: "socket-" + terminal }),
        },
      }),
    );
  }
});

test("WAGO 721 exact codes can be placed and wired from the component library", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, x] of [
    ["721-432/001-000", 400],
    ["721-2102/026-000", 650],
    ["721-102/026-000", 900],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    await page
      .locator('[data-insert="wago-' + code.replaceAll("/", "_") + '"]')
      .click();
    await clickAt(x, 250);
  }
  await clickAlignedTerminal(page, 0, "contact-1");
  await clickAlignedTerminal(page, 1, "contact-1");
  await clickAlignedTerminal(page, 1, "clamp-1-1");
  await clickAlignedTerminal(page, 2, "contact-1");
  await clickAlignedTerminal(page, 1, "clamp-1-2");
  await clickAlignedTerminal(page, 2, "contact-2");
  const terminalSnap = page.getByRole("button", { name: "Snap to Terminals" });
  await terminalSnap.click();
  await clickAt(400, 260);
  await terminalSnap.click();
  await page.locator('[data-inspector="Properties"]').click();
  await expect(page.locator("#inspectorContent")).toContainText("angled");
  await expect(page.locator("#inspectorContent")).toContainText("320 V");
  await expect(page.locator("#inspectorContent")).toContainText("12 A");
  await expect(
    page.getByText("Verified component · MCS MIDI THT male header", {
      exact: true,
    }),
  ).toBeVisible();
  await page.getByText("PCB drill centers (mm)", { exact: true }).click();
  await expect(
    page.getByText("X 5 · Y 0 · Ø 1.4", { exact: true }),
  ).toBeVisible();
  const saved = await saveDrawing(page, "wago-mcs");
  const header = saved.data.objects.find(
    ({ componentId }: { componentId?: string }) =>
      componentId === "wago-721-432_001-000",
  );
  const socket = saved.data.objects.find(
    ({ componentId }: { componentId?: string }) =>
      componentId === "wago-721-2102_026-000",
  );
  expect(saved.data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: { instanceId: header.id, pinId: "contact-1" },
        end: { instanceId: socket.id, pinId: "contact-1" },
      },
    }),
  );
  const attachedClamps = saved.data.objects
    .filter(({ kind }: { kind: string }) => kind === "wire")
    .map(
      ({
        attachments,
      }: {
        attachments: { start: { instanceId: string; pinId: string } };
      }) => attachments?.start,
    )
    .filter(
      (start: { instanceId: string } | undefined) =>
        start?.instanceId === socket.id,
    )
    .map(({ pinId }: { pinId: string }) => pinId);
  expect(attachedClamps.sort()).toEqual(["clamp-1-1", "clamp-1-2"]);
});

test("WAGO 231 long connectors expose both ends of a 24-pole row", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, x] of [
    ["231-154/001-000", 400],
    ["231-124/026-000", 650],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    await page
      .locator('[data-insert="wago-' + code.replace("/", "_") + '"]')
      .click();
    await clickAt(x, 450);
  }
  await page.getByRole("button", { name: "Toggle compact canvas" }).click();
  await page.getByRole("button", { name: "Fit to Screen" }).click();
  for (const pole of [1, 24]) {
    await clickAlignedTerminal(page, 0, "contact-" + pole);
    await clickAlignedTerminal(page, 1, "contact-" + pole);
  }
  await page.getByRole("button", { name: "Restore full workstation" }).click();
  const saved = await saveDrawing(page, "wago-24-pole");
  const wires = saved.data.objects.filter(
    ({ kind }: { kind: string }) => kind === "wire",
  );
  expect(wires).toHaveLength(2);
  for (const pole of [1, 24]) {
    const pinId = "contact-" + pole;
    expect(wires).toContainEqual(
      expect.objectContaining({
        attachments: {
          start: expect.objectContaining({ pinId }),
          end: expect.objectContaining({ pinId }),
        },
      }),
    );
  }
});

for (const [firstCode, secondCode] of [
  ["236-402", "256-401"],
  ["255-402", "257-401"],
] as const) {
  test(`WAGO ${firstCode} and ${secondCode} expose both pitches and retain solder terminal wiring`, async ({
    page,
  }) => {
    await page.goto("/#studio");
    await page.locator('[data-action="new"]').first().click();
    await page.locator("#createProject").click();
    await addSectionSheet(page);
    await page.locator('[data-panel="symbols"]').click();
    const clickAt = async (x: number, y: number) => {
      const point = await sheetPoint(page, x, y);
      await page.mouse.click(point.x, point.y);
    };
    for (const [code, x] of [
      [firstCode, 400],
      [secondCode, 650],
    ] as const) {
      await page.locator("#symbolSearch").fill(code);
      await page.locator('[data-insert="wago-' + code + '"]').click();
      await clickAt(x, 250);
    }
    await clickAlignedTerminal(page, 1, "pad-1-2");
    await clickAlignedTerminal(page, 0, "clamp-1");
    await clickAt(650, 250);
    await page.locator('[data-inspector="Properties"]').click();
    await expect(page.locator("#inspectorContent")).toContainText("5.08 mm");
    await page.getByText("PCB drill centers (mm)", { exact: true }).click();
    await expect(
      page.getByText("X 0 · Y 5 · Ø 1.1", { exact: true }),
    ).toBeVisible();
    const saved = await saveDrawing(
      page,
      "pcb-" + firstCode + "-" + secondCode,
    );
    expect(saved.data.objects).toContainEqual(
      expect.objectContaining({
        kind: "wire",
        attachments: {
          start: expect.objectContaining({ pinId: "pad-1-2" }),
          end: expect.objectContaining({ pinId: "clamp-1" }),
        },
      }),
    );
  });
}

test("WAGO 2616 PCB terminals expose and wire the sixth solder point", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, x] of [
    ["2604-1102", 400],
    ["2616-1102", 820],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    await page.locator('[data-insert="wago-' + code + '"]').click();
    await clickAt(x, 250);
  }
  await clickAlignedTerminal(page, 1, "pad-1-6");
  await clickAlignedTerminal(page, 0, "clamp-1");
  await revealSheetPoints(page, [{ x: 820, y: 260 }]);
  await clickAt(820, 260);
  await page.locator('[data-inspector="Properties"]').click();
  await page.getByText("PCB drill centers (mm)", { exact: true }).click();
  await expect(
    page.getByText("X 5 · Y 15 · Ø 1.7", { exact: true }),
  ).toBeVisible();
  const saved = await saveDrawing(page, "pcb-six-solder-points");
  expect(saved.data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "pad-1-6" }),
        end: expect.objectContaining({ pinId: "clamp-1" }),
      },
    }),
  );
});

test("WAGO 2086 SMD PCB terminals show land dimensions and retain a second pad attachment", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, x] of [
    ["2086-1102", 400],
    ["2086-1102/700-000/997-604", 650],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    const id = "wago-" + code.replaceAll("/", "_");
    await page.locator('[data-insert="' + id + '"]').click();
    await clickAt(x, 250);
  }
  await clickAlignedTerminal(page, 1, "pad-1-2");
  await clickAlignedTerminal(page, 0, "clamp-1");
  await clickAt(650, 250);
  await page.locator('[data-inspector="Properties"]').click();
  await page.getByText("PCB pad centers (mm)", { exact: true }).click();
  await expect(
    page.getByText("X 3.5 · Y 7.3 · 1.6 × 3.9", { exact: true }),
  ).toBeVisible();
  const saved = await saveDrawing(page, "pcb-2086-smd");
  expect(saved.data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "pad-1-2" }),
        end: expect.objectContaining({ pinId: "clamp-1" }),
      },
    }),
  );
});

test("WAGO 713 connectors retain two rows with separate terminals and drill positions", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, x] of [
    ["713-1402", 400],
    ["713-1103", 650],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    await page.locator('[data-insert="wago-' + code + '"]').click();
    await clickAt(x, 250);
  }
  await clickAlignedTerminal(page, 0, "contact-3");
  await clickAlignedTerminal(page, 1, "contact-4");
  await clickAt(400, 250);
  await page.locator('[data-inspector="Properties"]').click();
  await page.getByText("PCB drill centers (mm)", { exact: true }).click();
  await expect(
    page.getByText("X 0 · Y 5 · Ø 1.2", { exact: true }),
  ).toBeVisible();
  const saved = await saveDrawing(page, "wago-713-two-row");
  expect(saved.data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "contact-3" }),
        end: expect.objectContaining({ pinId: "contact-4" }),
      },
    }),
  );
});

test("WAGO 2231 and 2092 connector instances expose exact clamp technologies and wire independently", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, x] of [
    ["2092-1122", 400],
    ["2231-102/026-000", 650],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    const id = "wago-" + code.replaceAll("/", "_");
    await page.locator('[data-insert="' + id + '"]').click();
    await clickAt(x, 250);
  }
  await clickAt(472, 232);
  await clickAt(578, 232);
  await clickAt(400, 250);
  await page.locator('[data-inspector="Properties"]').click();
  await expect(page.locator("#inspectorContent")).toContainText(
    "Push-in CAGE CLAMP",
  );
  const saved = await saveDrawing(page, "mcs-push-in-clamps");
  expect(saved.data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "clamp-1" }),
        end: expect.objectContaining({ pinId: "contact-1" }),
      },
    }),
  );
});

test("WAGO MCS MAXI headers expose the third solder anchor and three drill rows", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, x] of [
    ["831-1102", 400],
    ["831-3642", 820],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    await page.locator('[data-insert="wago-' + code + '"]').click();
    await clickAt(x, 250);
  }
  await clickAlignedTerminal(page, 1, "solder-1-3");
  await clickAlignedTerminal(page, 0, "clamp-1");
  await revealSheetPoints(page, [{ x: 820, y: 260 }]);
  await clickAt(820, 260);
  await page.locator('[data-inspector="Properties"]').click();
  await page.getByText("PCB drill centers (mm)", { exact: true }).click();
  await expect(
    page.getByText("X 7.62 · Y 10.16 · Ø 1.7", { exact: true }),
  ).toBeVisible();
  const saved = await saveDrawing(page, "mcs-831");
  expect(saved.data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "solder-1-3" }),
        end: expect.objectContaining({ pinId: "clamp-1" }),
      },
    }),
  );
});

test("WAGO MCS MICRO headers expose 2.5 mm pitch and wire by terminal", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, x] of [
    ["733-332", 400],
    ["733-102", 650],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    await page.locator('[data-insert="wago-' + code + '"]').click();
    await clickAt(x, 250);
  }
  await clickAt(472, 232);
  await clickAt(578, 232);
  await clickAt(400, 250);
  await page.locator('[data-inspector="Properties"]').click();
  await expect(page.locator("#inspectorContent")).toContainText("2.5 mm");
  await page.getByText("PCB drill centers (mm)", { exact: true }).click();
  await expect(
    page.getByText("X 2.5 · Y 0 · Ø 1.1", { exact: true }),
  ).toBeVisible();
  const saved = await saveDrawing(page, "mcs-733");
  expect(saved.data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "contact-1" }),
        end: expect.objectContaining({ pinId: "contact-1" }),
      },
    }),
  );
});

test("WAGO MCS MINI headers show documented drill centres and wire by terminal", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, x] of [
    ["734-162", 400],
    ["734-102", 650],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    await page.locator('[data-insert="wago-' + code + '"]').click();
    await clickAt(x, 250);
  }
  await clickAt(472, 232);
  await clickAt(578, 232);
  await clickAt(400, 250);
  await page.locator('[data-inspector="Properties"]').click();
  await expect(page.locator("#inspectorContent")).toContainText("MCS MINI");
  await page.getByText("PCB drill centers (mm)", { exact: true }).click();
  await expect(
    page.getByText("X 3.5 · Y 0 · Ø 1.4", { exact: true }),
  ).toBeVisible();
  const saved = await saveDrawing(page, "mcs-mini");
  expect(saved.data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "contact-1" }),
        end: expect.objectContaining({ pinId: "contact-1" }),
      },
    }),
  );
});

test("WAGO 232 female headers expose separate socket and PCB terminals", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, x] of [
    ["232-232", 400],
    ["232-132", 650],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    await page.locator('[data-insert="wago-' + code + '"]').click();
    await clickAt(x, 250);
  }
  await clickAt(472, 232);
  await clickAt(578, 232);
  await clickAt(400, 250);
  await page.locator('[data-inspector="Properties"]').click();
  await expect(page.locator("#inspectorContent")).toContainText(
    "THT female header",
  );
  await page.getByText("PCB drill centers (mm)", { exact: true }).click();
  await expect(
    page.getByText("X 5 · Y 0 · Ø 1.3", { exact: true }),
  ).toBeVisible();
  const saved = await saveDrawing(page, "mcs-232");
  expect(saved.data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "solder-1" }),
        end: expect.objectContaining({ pinId: "contact-1" }),
      },
    }),
  );
});

test("WAGO relay coils and contacts are independently wireable", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, x] of [
    ["788-341", 400],
    ["788-342", 700],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    await page.locator('[data-insert="wago-' + code + '"]').click();
    await clickAt(x, 250);
  }
  await clickAlignedTerminal(page, 0, "contact-14");
  await clickAlignedTerminal(page, 1, "coil-a1");
  await clickAt(350, 250);
  await page.locator('[data-inspector="Properties"]').click();
  await expect(page.locator("#inspectorContent")).toContainText("24 V DC");
  await expect(page.locator("#inspectorContent")).toContainText("16 A");
  const saved = await saveDrawing(page, "wago-relay");
  expect(saved.data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "contact-14" }),
        end: expect.objectContaining({ pinId: "coil-a1" }),
      },
    }),
  );
});

test("WAGO power supplies place by exact code and wire to documented terminals", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, x] of [
    ["787-1001", 400],
    ["232-132", 650],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    await page.locator('[data-insert="wago-' + code + '"]').click();
    await clickAt(x, 250);
  }
  await clickAt(490, 196);
  await clickAt(578, 232);
  await clickAt(400, 250);
  await page.locator('[data-inspector="Properties"]').click();
  await expect(page.locator("#inspectorContent")).toContainText("12 V DC");
  await expect(page.locator("#inspectorContent")).toContainText("2 A");
  const saved = await saveDrawing(page, "wago-power-supply");
  expect(saved.data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "output-1" }),
        end: expect.objectContaining({ pinId: "contact-1" }),
      },
    }),
  );
});

test("WAGO single-channel breakers expose current settings and attach to supply terminals", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, id, x] of [
    ["787-1002", "wago-787-1002", 400],
    ["787-3861/108-020", "wago-787-3861_108-020", 760],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    await page.locator('[data-insert="' + id + '"]').click();
    await clickAt(x, 250);
  }
  await clickAlignedTerminal(page, 0, "output-1");
  await clickAlignedTerminal(page, 1, "terminal-2");
  await clickAt(760, 260);
  await page.locator('[data-inspector="Properties"]').click();
  await expect(page.locator("#inspectorContent")).toContainText(
    "1 / 2 / 3 / 4 / 5 / 6 / 7 / 8 A",
  );
  const saved = await saveDrawing(page, "wago-single-channel-breaker");
  expect(saved.data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "output-1" }),
        end: expect.objectContaining({ pinId: "terminal-2" }),
      },
    }),
  );
});

test("generic PLC library places six editable modules with native terminal wiring", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  await page.locator("#symbolSearch").fill("generic-plc");
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  const modules = [
    "cpu",
    "digital-input",
    "digital-output",
    "analog-input",
    "analog-output",
    "communication",
  ];
  for (const [index, kind] of modules.entries()) {
    await page.locator(`[data-insert="generic-plc-${kind}"]`).click();
    await clickAt(200 + (index % 3) * 200, 230 + Math.floor(index / 3) * 200);
  }
  await page.locator("#closeLeftPanel").click();
  await clickAlignedTerminal(page, 0, "Q0");
  await clickAlignedTerminal(page, 1, "IN0");
  const placed = await saveDrawing(page, "generic-plc-placed");
  const cpu = placed.data.objects.find(
    ({ componentId }: { componentId?: string }) =>
      componentId === "generic-plc-cpu",
  );
  const input = placed.data.objects.find(
    ({ componentId }: { componentId?: string }) =>
      componentId === "generic-plc-digital-input",
  );
  expect(
    placed.data.objects.filter(
      ({ kind }: { kind: string }) => kind === "component-instance",
    ),
  ).toHaveLength(6);
  expect(
    placed.data.objects.find(({ kind }: { kind: string }) => kind === "wire")
      .attachments,
  ).toEqual({
    start: { instanceId: cpu.id, pinId: "Q0" },
    end: { instanceId: input.id, pinId: "IN0" },
  });
  await clickAt(400, 230);
  await page.locator('[data-inspector="Properties"]').click();
  await page.getByText("PLC I/O assignments", { exact: true }).click();
  const signal = page.getByLabel("IN0 signal", { exact: true });
  await signal.fill("Feedback");
  await signal.press("Tab");
  const edited = await saveDrawing(page, "generic-plc-wired");
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(edited.path);
  await expect(page.locator("#statusText")).toContainText(
    "generic-plc-wired.adigun.json opened",
  );
  const reopened = await saveDrawing(page, "generic-plc-reopened");
  expect(reopened.data.objects).toEqual(edited.data.objects);
  expect(
    reopened.data.objects.find(({ id }: { id: string }) => id === input.id)
      .plcIo.IN0.signal,
  ).toBe("Feedback");
  await page
    .getByRole("button", { name: "Bill of materials", exact: true })
    .click();
  const devicePending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export device register CSV" })
    .click();
  const deviceCsv = fs.readFileSync(await (await devicePending).path(), "utf8");
  expect(deviceCsv.trimEnd().split("\r\n")).toHaveLength(7);
  expect(deviceCsv).toContain(
    '"Four-channel digital input interface","","","Generic schematic","","6","1","0"',
  );
});

test("sidebar creates documents without opening, renames inline, reorders and closes views without deleting", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  for (let i = 0; i < 5; i++)
    await page.locator('[data-add-section-sheet="A1"]').click();
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(5);
  await expect(page.locator("#sheetTabs [data-sheet]")).toHaveCount(0);
  const created = await saveDrawing(page, "sidebar-created");
  const ids = created.data.sheets.map((sheet: { id: string }) => sheet.id);
  expect(created.data.activeSheet).toBeNull();
  const first = page.locator('#projectTree [data-sheet="' + ids[0] + '"]');
  await first.click();
  await page.locator('[data-insert-tool="terminal"]').click();
  const point = await sheetPoint(page, 300, 300);
  await page.mouse.click(point.x, point.y);
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(1);
  await page.locator('[data-sheet-name="' + ids[0] + '"]').dblclick();
  await page
    .getByRole("textbox", { name: "Rename sheet", exact: true })
    .fill("Power");
  await page
    .getByRole("textbox", { name: "Rename sheet", exact: true })
    .press("Enter");
  await expect(first).toHaveAttribute("aria-label", "A1/Power");
  await page.locator('#sheetTabs [data-close-sheet="' + ids[0] + '"]').click();
  await expect(page.locator("#sheetTabs [data-sheet]")).toHaveCount(0);
  await expect(first).toBeVisible();
  const closed = await saveDrawing(page, "closed-view");
  expect(closed.data.sheets).toHaveLength(5);
  expect(closed.data.objects).toHaveLength(1);
  expect(closed.data.openSheetIds).toEqual([]);
  await first.click();
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(1);
  await page.locator('#projectTree [data-sheet="' + ids[1] + '"]').click();
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(0);
  await first.click();
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(1);
  const target = page.locator('#projectTree [data-sheet="' + ids[4] + '"]');
  // The shortened project tree cannot show both endpoints together. Start the
  // native drag on the visible source, then scroll its real panel to the target.
  await first.evaluate((element) =>
    element.scrollIntoView({ block: "center" }),
  );
  const sourceBox = (await first.boundingBox())!;
  await page.mouse.move(sourceBox.x + 40, sourceBox.y + sourceBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(sourceBox.x + 48, sourceBox.y + sourceBox.height / 2, {
    steps: 3,
  });
  await target.evaluate((element) =>
    element.scrollIntoView({ block: "center" }),
  );
  const targetBox = (await target.boundingBox())!;
  await page.mouse.move(
    targetBox.x + 40,
    targetBox.y + targetBox.height * 0.65,
    { steps: 8 },
  );
  await page.mouse.move(
    targetBox.x + 41,
    targetBox.y + targetBox.height * 0.65,
  );
  await page.mouse.up();
  const moved = await saveDrawing(page, "reordered-sidebar");
  expect(moved.data.sheets.map((sheet: { id: string }) => sheet.id)).toEqual([
    ...ids.slice(1),
    ids[0],
  ]);
  expect(moved.data.sheets[4]).toMatchObject({
    id: ids[0],
    name: "Power",
    number: "A1/004",
  });
  expect(moved.data.objects).toEqual(closed.data.objects);
  await page.locator("[data-add-project-section]").click();
  await page.locator("[data-add-project-section]").click();
  await expect(page.locator("[data-project-section]")).toHaveCount(6);
  for (let i = 0; i < 2; i++)
    await page.locator('[data-add-section-sheet="A5"]').click();
  await expect(
    page.locator('[data-section-container="A5"] [data-sheet]'),
  ).toHaveCount(2);
  await expect(
    page.locator('#sheetTabs [data-sheet="' + ids[0] + '"]'),
  ).toHaveAttribute("aria-selected", "true");
  await page.locator('[data-toggle-section="A1"]').click();
  await expect(first).toBeHidden();
  const saved = await saveDrawing(page, "sidebar-state");
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(page.locator("[data-project-section]")).toHaveCount(6);
  await expect(first).toBeHidden();
  await page.locator('[data-toggle-section="A1"]').click();
  await expect(first).toBeVisible();
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(1);
  await first.click({ button: "right" });
  await page
    .getByRole("menuitem", { name: "Rename sheet…", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Rename sheet", exact: true })
    .fill("Supply");
  await page
    .getByRole("textbox", { name: "Rename sheet", exact: true })
    .press("Enter");
  await first.click({ button: "right" });
  page.once("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("menuitem", { name: "Delete sheet", exact: true })
    .click();
  await expect(first).toHaveCount(0);
  const deleted = await saveDrawing(page, "sidebar-deleted");
  expect(deleted.data.sheets).toHaveLength(6);
  expect(deleted.data.objects).toEqual([]);
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(deleted.path);
  await expect(first).toHaveCount(0);
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(6);
  expect(errors).toEqual([]);
});

test("projects above the former sheet limit preserve connections, order and additional sheets", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  const seed = await saveDrawing(page, "large-project-seed");
  seed.data.sheets = Array.from({ length: 205 }, (_, index) => ({
    id: "page-" + index,
    sectionId: "A1",
    name: "Sheet",
    customName: false,
    number: "A1/" + String(index).padStart(3, "0"),
  }));
  seed.data.objects = [
    {
      id: "wire-a",
      kind: "wire",
      sheetId: "page-0",
      x1: 100,
      y1: 100,
      x2: 200,
      y2: 100,
    },
    {
      id: "wire-b",
      kind: "wire",
      sheetId: "page-1",
      x1: 100,
      y1: 100,
      x2: 200,
      y2: 100,
    },
  ];
  seed.data.crossSheetConnections = [
    {
      id: "link-1",
      name: "TEST-POTENTIAL",
      endpoints: [
        { sheetId: "page-0", wireId: "wire-a", point: { x: 200, y: 100 } },
        { sheetId: "page-1", wireId: "wire-b", point: { x: 100, y: 100 } },
      ],
    },
  ];
  await page.locator("#openFile").setInputFiles({
    name: "large-project.adigun.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(seed.data)),
  });
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(205);
  for (let i = 0; i < 3; i++)
    await page.locator('[data-add-section-sheet="A1"]').click();
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(208);
  await expect(page.locator("#sheetTabs [data-sheet]")).toHaveCount(0);
  const last = page.locator("#projectTree [data-sheet]").last();
  await last.click();
  await page.locator('[data-insert-tool="terminal"]').click();
  const point = await sheetPoint(page, 300, 300);
  await page.mouse.click(point.x, point.y);
  const saved = await saveDrawing(page, "large-project-saved");
  expect(saved.data.sheets).toHaveLength(208);
  expect(saved.data.objects).toHaveLength(3);
  expect(saved.data.crossSheetConnections).toEqual(
    seed.data.crossSheetConnections,
  );
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(1);
  const restored = await saveDrawing(page, "large-project-restored");
  expect(restored.data.sheets).toEqual(saved.data.sheets);
  expect(restored.data.objects).toEqual(saved.data.objects);
  expect(restored.data.crossSheetConnections).toEqual(
    saved.data.crossSheetConnections,
  );
  await page
    .locator('#projectTree [data-sheet="page-0"]')
    .click({ button: "right" });
  page.once("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("menuitem", { name: "Delete sheet", exact: true })
    .click();
  await page.locator('[data-inspector="Electrical checks"]').click();
  await expect(page.locator("[data-continuation-issues]")).toContainText(
    "TEST-POTENTIAL",
  );
  const deleted = await saveDrawing(page, "deleted-continuation");
  expect(deleted.data.connectionIssues[0].deletedSheetId).toBe("page-0");
  expect(deleted.data.crossSheetConnections).toEqual([]);
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(deleted.path);
  await page.locator('[data-inspector="Electrical checks"]').click();
  await expect(page.locator("[data-continuation-issues]")).toContainText(
    "lost sheet",
  );
  await expect(page.locator('#projectTree [data-sheet="page-0"]')).toHaveCount(
    0,
  );
});

test("Electrical checks exposes persisted inconsistent cable core assignments", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#projectTemplate").selectOption("eng0601");
  await page.locator("#createProject").click();
  const saved = await saveDrawing(page, "cable-diagnostic-fixture");
  const pair = saved.data.crossSheetConnections[0];
  pair.endpoints.forEach((endpoint: { wireId: string }, index: number) => {
    saved.data.objects.find(
      (o: { id: string }) => o.id === endpoint.wireId,
    ).cable = { tag: "W-CHECK", core: String(index + 1) };
  });
  await page.locator("#openFile").setInputFiles({
    name: "cable-conflict.adigun.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(saved.data)),
  });
  await page.locator('[data-sheet="eng0601-a2-0"]').first().click();
  await page.locator('[data-inspector="Electrical checks"]').click();
  await expect(page.locator("[data-project-electrical-issues]")).toContainText(
    "inconsistent cable/core assignments",
  );
  await page.screenshot({
    path: test.info().outputPath("cable-diagnostic-findings.png"),
  });
  const restored = await saveDrawing(page, "cable-conflict-reopened");
  expect(restored.data.objects).toEqual(saved.data.objects);
});

test("LAPP cable inserts through the existing library and preserves editable route", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#newProjectName").fill("Cable library verification");
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-module="Electrical"]').click();
  await page.getByRole("menuitem", { name: /Symbol Library$/ }).click();
  await page.locator("#symbolSearch").fill("lapp-1119504");
  await page.locator('[data-insert="lapp-1119504"]').click();
  const point = await sheetPoint(page, 400, 300);
  await page.mouse.click(point.x, point.y);
  await page.locator('[data-draw="select"]').click();
  await page.locator("#userDrawings .drawing-object").last().click();
  await page.locator('[data-inspector="Properties"]').click();
  await page
    .locator('[data-component-property="route"]')
    .fill("Panel to field isolator");
  await page.locator('[data-component-property="route"]').press("Tab");
  await page
    .locator('[data-component-property="lengthAssumption"]')
    .fill("20 m educational assumption; not measured");
  await page
    .locator('[data-component-property="lengthAssumption"]')
    .press("Tab");
  await expect(page.locator("#userDrawings [data-terminal]")).toHaveCount(8);
  await page.screenshot({
    path: test.info().outputPath("lapp-cable-library.png"),
  });
  const saved = await saveDrawing(page, "lapp-cable-edited");
  expect(saved.data.objects[0]).toMatchObject({
    componentId: "lapp-1119504",
    properties: {
      route: "Panel to field isolator",
      lengthAssumption: "20 m educational assumption; not measured",
    },
  });
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  const reopened = await saveDrawing(page, "lapp-cable-reopened");
  expect(reopened.data.objects).toEqual(saved.data.objects);
});

test("sourced LAPP motor and control cables expose only their real cores and keep wire attachments", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-module="Electrical"]').click();
  await page.getByRole("menuitem", { name: /Symbol Library$/ }).click();
  for (const [id, x, pins] of [
    ["1120360", 330, 8],
    ["1120307", 680, 6],
  ] as const) {
    await page.locator("#symbolSearch").fill(id);
    await page.locator('[data-insert="lapp-' + id + '"]').click();
    const point = await sheetPoint(page, x, 300);
    await page.mouse.click(point.x, point.y);
    await expect(
      page
        .locator("#userDrawings .drawing-object")
        .last()
        .locator("[data-terminal]"),
    ).toHaveCount(pins);
  }
  await clickAlignedTerminal(page, 0, "b-1");
  await clickAlignedTerminal(page, 1, "a-1");
  const initial = await saveDrawing(page, "sourced-cables");
  const cable = initial.data.objects.find(
    (o: { componentId?: string }) => o.componentId === "lapp-1120307",
  );
  const wire = initial.data.objects.find(
    (o: { kind: string }) => o.kind === "wire",
  );
  expect(wire.attachments.start.pinId).toBe("b-1");
  expect(wire.attachments.end).toMatchObject({
    instanceId: cable.id,
    pinId: "a-1",
  });
  await page.locator('[data-draw="select"]').click();
  await revealSheetPoints(page, [{ x: 680, y: 309 }]);
  const pick = await sheetPoint(page, 680, 309);
  await page.mouse.click(pick.x, pick.y);
  await page.locator('[data-inspector="Properties"]').click();
  await page.locator('[data-object-coordinate="x"]').fill("740");
  await page.locator('[data-object-coordinate="x"]').press("Tab");
  const corner = await page
    .locator('#userDrawings [data-resize-handle="se"]')
    .boundingBox();
  expect(corner).toBeTruthy();
  const resizeTo = await sheetPoint(page, 920, 430);
  await page.mouse.move(
    corner!.x + corner!.width / 2,
    corner!.y + corner!.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(resizeTo.x, resizeTo.y);
  await page.mouse.up();
  const scale = page.getByRole("spinbutton", { name: "Drawing scale" });
  expect(Number(await scale.inputValue())).toBeCloseTo(1.5, 1);
  await scale.fill("1.5");
  await scale.press("Tab");
  await page
    .getByRole("combobox", { name: "Drawing rotation" })
    .selectOption("90");
  await revealDrawingTarget(
    page.getByRole("button", { name: "Rotate selected component 90°" }),
  );
  await page
    .getByRole("button", { name: "Rotate selected component 90°" })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Drawing rotation" }),
  ).toHaveValue("180");
  await page.locator('[data-action="undo"]').click();
  await expect(
    page.getByRole("combobox", { name: "Drawing rotation" }),
  ).toHaveValue("90");
  const strokeColor = page.getByRole("textbox", {
    name: "Stroke color",
    exact: true,
  });
  await strokeColor.fill("#802a14");
  await strokeColor.press("Tab");
  await page.getByRole("spinbutton", { name: "Line weight (mm)" }).fill("1.5");
  await page.getByRole("spinbutton", { name: "Line weight (mm)" }).press("Tab");
  await page
    .getByRole("combobox", { name: "Line type" })
    .selectOption("dashed");
  await page
    .getByRole("combobox", { name: "Drawing layer" })
    .selectOption("annotations");
  const glyph = page.locator('#userDrawings [data-object="' + cable.id + '"]');
  await expect(glyph).toHaveAttribute("stroke", "#802a14");
  await expect(glyph).toHaveAttribute("stroke-width", "1.5");
  await expect(glyph).toHaveAttribute("stroke-dasharray", "6 3");
  await expect(glyph).toHaveAttribute("data-layer", "annotations");
  await page
    .getByRole("complementary", { name: "Inspector tools" })
    .getByRole("button", { name: "Layers and visibility" })
    .click();
  await page.locator('#inspectorContent [data-layer="annotations"]').uncheck();
  await expect(glyph).toBeHidden();
  await page.locator('#inspectorContent [data-layer="annotations"]').check();
  await expect(glyph).toBeVisible();
  const edited = await saveDrawing(page, "sourced-cables-moved");
  expect(
    edited.data.objects.find((o: { id: string }) => o.id === wire.id),
  ).toMatchObject({ x2: 820, y2: 200, attachments: wire.attachments });
  expect(
    edited.data.objects.find((o: { id: string }) => o.id === cable.id),
  ).toMatchObject({
    stroke: "#802a14",
    strokeWidth: 1.5,
    lineType: "dashed",
    layer: "annotations",
    x: 780,
    y: 340,
    displayScale: 1.5,
    rotation: 90,
  });
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(edited.path);
  const reopened = await saveDrawing(page, "sourced-cables-reopened");
  expect(reopened.data.objects).toEqual(edited.data.objects);
});

test("Rittal enclosure inserts as editable mechanical data without electrical pins", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#newProjectName").fill("Enclosure verification");
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-module="Electrical"]').click();
  await page.getByRole("menuitem", { name: /Symbol Library$/ }).click();
  await page.locator("#symbolSearch").fill("rittal-1059000");
  await page.locator('[data-insert="rittal-1059000"]').click();
  const point = await sheetPoint(page, 400, 350);
  await page.mouse.click(point.x, point.y);
  await page.locator('[data-draw="select"]').click();
  await page.locator("#userDrawings .drawing-object").last().click();
  await page.locator('[data-inspector="Properties"]').click();
  await page
    .locator('[data-component-property="location"]')
    .fill("Indoor starter cabinet");
  await page.locator('[data-component-property="location"]').press("Tab");
  await expect(page.locator("#userDrawings [data-terminal]")).toHaveCount(0);
  await expect(page.locator("#userDrawings")).toContainText("545 × 775 mm");
  await page.locator('[data-module="Electrical"]').click();
  await page.getByRole("menuitem", { name: /Symbol Library$/ }).click();
  await page.locator("#symbolSearch").fill("rittal-1033000");
  await page.locator('[data-insert="rittal-1033000"]').click();
  const fieldPoint = await sheetPoint(page, 760, 350);
  await page.mouse.click(fieldPoint.x, fieldPoint.y);
  await page.locator('[data-draw="select"]').click();
  await page.mouse.dblclick(fieldPoint.x, fieldPoint.y);
  await page
    .locator('[data-component-property="location"]')
    .fill("Field isolator");
  await page.locator('[data-component-property="location"]').press("Tab");
  await expect(page.locator("#userDrawings")).toContainText("250 × 275 mm");
  await expect(page.locator("#userDrawings [data-terminal]")).toHaveCount(0);
  await page.screenshot({
    path: test.info().outputPath("rittal-enclosure-library.png"),
  });
  const saved = await saveDrawing(page, "enclosure-edited");
  expect(saved.data.objects[0]).toMatchObject({
    componentId: "rittal-1059000",
    properties: { location: "Indoor starter cabinet" },
  });
  expect(saved.data.objects[1]).toMatchObject({
    componentId: "rittal-1033000",
    properties: { location: "Field isolator" },
  });
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(page.locator("#statusText")).toContainText(
    "Project enclosure-edited.adigun.json opened.",
  );
  const reopened = await saveDrawing(page, "enclosure-reopened");
  expect(reopened.data.objects).toEqual(saved.data.objects);
});

test("linked panel placement preserves its canonical device on local reopen", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#projectTemplate").selectOption("eng0601");
  await page.locator("#newProjectName").fill("Linked panel verification");
  await page.locator("#createProject").click();
  const initial = await saveDrawing(page, "panel-source");
  await page.locator("#openFile").setInputFiles({
    name: "panel-without-views.adigun.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        ...initial.data,
        objects: initial.data.objects.filter(
          (o: { kind: string }) => o.kind !== "panel-placement",
        ),
      }),
    ),
  });
  const device = initial.data.objects.find(
    (o: Record<string, unknown>) => o.ref === "F1",
  );
  expect(device).toBeTruthy();
  await page
    .locator('[data-sheet="' + device.sheetId + '"]')
    .first()
    .click();
  await page.locator('[data-draw="select"]').click();
  await page.locator('#userDrawings [data-object="' + device.id + '"]').click();
  await page.locator('[data-inspector="Properties"]').click();
  await expect(
    page
      .getByRole("combobox", { name: "Panel placement sheet" })
      .locator("option"),
  ).toHaveText(
    initial.data.sheets
      .filter((sheet: { sectionId: string }) => sheet.sectionId === "A3")
      .map(
        (sheet: { number: string; name: string }) =>
          sheet.number + " · " + sheet.name,
      ),
  );
  await page
    .getByRole("button", { name: "Add linked panel placement" })
    .click();
  const contactor = initial.data.objects.find(
    (o: Record<string, unknown>) => o.ref === "K1",
  );
  await page
    .locator('[data-sheet="' + contactor.sheetId + '"]')
    .first()
    .click();
  await page
    .locator('#userDrawings [data-object="' + contactor.id + '"]')
    .click();
  await page
    .getByRole("button", { name: "Add linked panel placement" })
    .click();
  await page.locator('[data-sheet="eng0601-a3-0"]').first().click();
  const saved = await saveDrawing(page, "panel-linked");
  const placement = saved.data.objects.find(
    (o: Record<string, unknown>) => o.kind === "panel-placement",
  );
  expect(placement.deviceId).toBe(device.id);
  const contactorView = saved.data.objects.find(
    (o: Record<string, unknown>) =>
      o.kind === "panel-placement" && o.deviceId === contactor.id,
  );
  expect(contactorView).toMatchObject({
    footprintComponentId: "siemens-3rt2027-2kb40",
    scale: 0.5,
  });
  const normalizeConnections = (data: typeof saved.data) =>
    data.crossSheetConnections.map(
      (link: {
        endpoints: {
          wireId: string;
          sheetId: string;
          wireEnd?: string;
          point: { x: number; y: number };
        }[];
      }) => ({
        ...link,
        endpoints: link.endpoints.map((endpoint) => {
          const wire = data.objects.find(
            (o: Record<string, unknown>) =>
              o.id === endpoint.wireId && o.sheetId === endpoint.sheetId,
          );
          expect(wire).toBeTruthy();
          const atStart =
            endpoint.point.x === wire.x1 && endpoint.point.y === wire.y1;
          const atEnd =
            endpoint.point.x === wire.x2 && endpoint.point.y === wire.y2;
          expect(atStart || atEnd).toBe(true);
          const wireEnd = atStart ? "start" : "end";
          if (endpoint.wireEnd) expect(endpoint.wireEnd).toBe(wireEnd);
          return { ...endpoint, wireEnd };
        }),
      }),
    );
  expect(normalizeConnections(saved.data)).toEqual(
    normalizeConnections(initial.data),
  );
  expect(
    saved.data.objects.filter(
      (o: Record<string, unknown>) => o.kind === "panel-placement",
    ),
  ).toHaveLength(2);
  expect(
    saved.data.objects.filter(
      (o: Record<string, unknown>) => o.kind === "component-instance",
    ).length,
  ).toBe(
    initial.data.objects.filter(
      (o: Record<string, unknown>) => o.kind === "component-instance",
    ).length,
  );
  const placementTarget = page.locator(
    '#userDrawings [data-object="' + placement.id + '"]',
  );
  await revealDrawingTarget(placementTarget);
  await placementTarget.click();
  if (!(await page.locator("#rightPanel").isVisible()))
    await page.locator('[data-inspector="Properties"]').click();
  await page.locator('[data-object-coordinate="x"]').fill("200");
  await page.locator('[data-object-coordinate="x"]').press("Tab");
  await page.locator('[data-object-coordinate="y"]').fill("330");
  await page.locator('[data-object-coordinate="y"]').press("Tab");
  await page.locator('[data-rotate-object="' + placement.id + '"]').click();
  const mountingDepth = page.getByRole("spinbutton", {
    name: "Mounting depth from rear (mm)",
  });
  await mountingDepth.fill("25");
  await mountingDepth.press("Tab");
  const heatLoss = page.getByRole("spinbutton", {
    name: "Declared equipment heat loss (W)",
  });
  await heatLoss.fill("10");
  await heatLoss.press("Tab");
  const edited = await saveDrawing(page, "panel-edited");
  expect(
    edited.data.objects.find(
      (o: Record<string, unknown>) => o.id === placement.id,
    ),
  ).toMatchObject({
    x: 200,
    y: 330,
    rotation: 90,
    deviceId: device.id,
    mountingDepthMm: 25,
  });
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(edited.path);
  await expect(page.locator("#statusText")).toContainText(
    "Project panel-edited.adigun.json opened.",
  );
  const reopened = await saveDrawing(page, "panel-reopened");
  expect(reopened.data.objects).toEqual(edited.data.objects);
  await page.locator("#openCommands").click();
  await page.locator("#commandSearch").fill("Preview panel in 3D");
  await page
    .locator("#commandList")
    .getByText("Preview panel in 3D", { exact: true })
    .click();
  const preview = page.getByRole("img", {
    name: "Linked panel device envelopes",
  });
  await expect(preview.locator("[data-panel-body]")).toHaveCount(2);
  const contactorBody = preview.locator(
    '[data-panel-body="' + contactorView.id + '"]',
  );
  await expect(contactorBody.locator("title")).toContainText(
    "45 × 102 × 107 mm",
  );
  await contactorBody.locator("polygon").last().click();
  await expect(
    page.locator('#userDrawings [data-object="' + contactorView.id + '"]'),
  ).toHaveClass(/selected-object/);
  await expect(
    preview.locator('[data-panel-body="' + placement.id + '"] title'),
  ).toContainText("Z 25 mm");
  await page.locator('[data-inspector="Properties"]').click();
  await page
    .getByRole("combobox", { name: "Documented clearance condition" })
    .selectOption("sideBySide");
  await heatLoss.fill("0");
  await heatLoss.press("Tab");
  await page.locator("#openCommands").click();
  await page.locator("#commandSearch").fill("Preview panel in 3D");
  await page
    .locator("#commandList")
    .getByText("Preview panel in 3D", { exact: true })
    .click();
  for (const [label, value] of [
    ["Cabinet left X (mm)", "0"],
    ["Cabinet top Y (mm)", "0"],
    ["Usable cabinet width (mm)", "1500"],
    ["Usable cabinet height (mm)", "1500"],
    ["Usable cabinet depth (mm)", "100"],
  ]) {
    await page
      .getByRole("spinbutton", { name: label, exact: true })
      .fill(value);
  }
  await page.getByRole("button", { name: "Apply cabinet boundaries" }).click();
  await expect(preview.locator("[data-cabinet-boundary]")).toHaveCount(1);
  await page.getByText("Panel heat estimate", { exact: true }).click();
  const thermalForm = page.locator("[data-panel-thermal]");
  for (const [key, value] of Object.entries({
    ambientC: "25",
    heatTransferCoefficientWm2K: "5",
    exposedAreaM2: "2",
    additionalLossW: "10",
    coolingW: "5",
  })) {
    await thermalForm.locator(`[name="${key}"]`).fill(value);
  }
  await thermalForm
    .getByRole("button", { name: "Apply thermal assumptions" })
    .click();
  await expect(page.locator("[data-panel-heat-estimate]")).toContainText(
    "20.00 W total · 1.50 K rise · 26.50 °C",
  );
  const addOpening = page.locator('form[data-cabinet-feature=""]');
  for (const face of ["back", "front", "left", "right", "top", "bottom"]) {
    const rectangular = face === "bottom";
    await addOpening.locator('[name="face"]').selectOption(face);
    if (rectangular) {
      await addOpening.locator('[name="kind"]').selectOption("cable-entry");
      await addOpening.locator('[name="shape"]').selectOption("rectangle");
      await addOpening.locator('[name="height"]').fill("12");
    }
    await addOpening.locator('[name="u"]').fill("30");
    await addOpening.locator('[name="v"]').fill("40");
    await addOpening.locator('[name="width"]').fill("10");
    await addOpening.getByRole("button", { name: "Add opening" }).click();
  }
  const outlines = preview.locator("[data-cabinet-opening]");
  await expect(outlines).toHaveCount(6);
  const editableOpening = page.locator("form[data-cabinet-feature]").first();
  await editableOpening.locator('[name="u"]').fill("45");
  await editableOpening.getByRole("button", { name: "Update opening" }).click();
  await expect(editableOpening.locator('[name="u"]')).toHaveValue("45");
  await expect(page.locator("#inspectorContent")).toContainText(
    "Body extends beyond the declared cabinet boundary.",
  );
  await expect(
    page
      .locator("[data-panel-clearance-conflict]")
      .filter({ hasText: "front clearance" }),
  ).toContainText("of 10 mm documented");
  const bounded = await saveDrawing(page, "panel-cabinet-bounds");
  expect(
    bounded.data.sheets.find(
      (sheet: { id: string }) => sheet.id === "eng0601-a3-0",
    ).cabinetBounds,
  ).toEqual({ x: 0, y: 0, width: 1500, height: 1500, depth: 100 });
  await preview
    .locator('[data-panel-body="' + placement.id + '"] polygon')
    .last()
    .click();
  await page.locator('[data-inspector="Properties"]').click();
  const contactorPosition = bounded.data.objects.find(
    (object: { id: string }) => object.id === contactorView.id,
  );
  for (const axis of ["x", "y"] as const) {
    const coordinate = page.locator('[data-object-coordinate="' + axis + '"]');
    await coordinate.fill(String(contactorPosition[axis]));
    await coordinate.press("Tab");
  }
  await page.locator("#openCommands").click();
  await page.locator("#commandSearch").fill("Preview panel in 3D");
  await page
    .locator("#commandList")
    .getByText("Preview panel in 3D", { exact: true })
    .click();
  await expect(preview.locator("[data-colliding]")).toHaveCount(2);
  await expect(page.locator("[data-panel-collision]")).toContainText(
    "Body collision.",
  );
  const selectPanelCommand = async (name: string) => {
    await page.locator("#openCommands").click();
    await page.locator("#commandSearch").fill(name);
    await page.locator("#commandList").getByText(name, { exact: true }).click();
  };
  if (await page.locator("#closeLeftPanel").isVisible())
    await page.locator("#closeLeftPanel").click();
  for (const [command, x, y, width, height, depth] of [
    ["Draw mounting plate", 100, 150, 200, 70, "2"],
    ["Draw DIN rail", 120, 280, 100, 17.5, "7.5"],
    ["Draw cable duct", 140, 360, 150, 20, "45"],
    ["Draw terminal rail", 160, 410, 90, 17.5, "15"],
    ["Draw panel door", 350, 240, 75, 120, "2"],
    ["Draw panel compartment", 350, 380, 90, 65, "80"],
  ] as const) {
    await selectPanelCommand(command);
    const start = await sheetPoint(page, x, y);
    const end = await sheetPoint(page, x + width, y + height);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y);
    await page.mouse.up();
    const field = page.getByRole("spinbutton", {
      name: "Structure depth (mm)",
    });
    await field.fill(depth);
    await field.press("Tab");
    if (command === "Draw panel door") {
      const rear = page.getByRole("spinbutton", {
        name: "Structure rear offset (mm)",
      });
      await rear.fill("190");
      await rear.press("Tab");
    }
    if (command === "Draw cable duct") {
      for (const [key, value] of Object.entries({
        cableDiametersMm: "10, 10",
        usableCrossSectionMm2: "1000",
        maximumFillPercent: "10",
      })) {
        const input = page.locator(`[data-duct-field="${key}"]`);
        await input.fill(value);
        await input.press("Tab");
      }
      await expect(page.locator("[data-duct-estimate]")).toContainText(
        "157.08 mm² occupied · 15.71% fill · Above entered limit",
      );
      const limit = page.locator('[data-duct-field="maximumFillPercent"]');
      await limit.fill("101");
      await limit.press("Tab");
      await expect(limit).toHaveValue("10");
    }
  }
  await selectPanelCommand("Preview panel in 3D");
  await expect(preview.locator("[data-panel-structure]")).toHaveCount(6);
  await expect(outlines).toHaveCount(6);
  await expect(editableOpening.locator('[name="u"]')).toHaveValue("45");
  await expect(
    preview.locator("[data-panel-structure] title").nth(1),
  ).toContainText("DIN rail · 200 × 35 × 7.5 mm");
  await expect(
    preview.locator("[data-panel-structure] title").nth(2),
  ).toContainText("Cable duct · 300 × 40 × 45 mm");
  await expect(
    preview.locator("[data-panel-structure] title").nth(3),
  ).toContainText("Terminal rail · 180 × 35 × 15 mm");
  await expect(
    preview.getByText("Panel door · 150 × 240 × 2 mm · Z 190 mm"),
  ).toBeAttached();
  await expect(
    preview.getByText("Panel compartment · 180 × 130 × 80 mm · Z 0 mm"),
  ).toBeAttached();
  const railId = await preview
    .locator("[data-panel-structure]")
    .nth(1)
    .getAttribute("data-panel-structure");
  await preview
    .locator(`[data-panel-body="${placement.id}"]`)
    .click({ force: true });
  await page.locator('[data-inspector="Properties"]').click();
  await page
    .getByRole("combobox", { name: "Mounting DIN rail" })
    .selectOption(railId!);
  await page
    .getByRole("combobox", { name: "Cabinet service access face" })
    .selectOption("back");
  const serviceDistance = page.getByRole("spinbutton", {
    name: "Declared service access (mm)",
  });
  await serviceDistance.fill("500");
  await serviceDistance.press("Tab");
  await selectPanelCommand("Preview panel in 3D");
  await expect(page.locator("[data-panel-mounting-check]")).toContainText(
    "misses the declared DIN rail mounting plane or extends beyond the rail ends",
  );
  const structured = await saveDrawing(page, "panel-structures");
  await expect(page.locator("[data-panel-service-access]")).toContainText(
    /back service access \(500 mm\): Obstructed by .*cabinet boundary/,
  );
  expect(
    structured.data.objects.find(
      (object: { id: string }) => object.id === placement.id,
    ).mountingRailId,
  ).toBe(railId);
  expect(
    structured.data.objects
      .filter((object: { panelStructure?: unknown }) => object.panelStructure)
      .map((object: { panelStructure: unknown }) => object.panelStructure),
  ).toEqual([
    { kind: "mounting-plate", depth: 2 },
    { kind: "din-rail", depth: 7.5 },
    {
      kind: "cable-duct",
      depth: 45,
      cableDiametersMm: [10, 10],
      usableCrossSectionMm2: 1000,
      maximumFillPercent: 10,
    },
    { kind: "terminal-rail", depth: 15 },
    { kind: "panel-door", depth: 2, z: 190 },
    { kind: "panel-compartment", depth: 80 },
  ]);
  await page.screenshot({
    path: test.info().outputPath("linked-panel-placement.png"),
  });
  await page.locator("#openFile").setInputFiles(structured.path);
  await expect(page.locator("#statusText")).toContainText(
    "Project panel-structures.adigun.json opened.",
  );
  await selectPanelCommand("Preview panel in 3D");
  await expect(preview.locator("[data-panel-structure]")).toHaveCount(6);
  await expect(
    preview.getByText("Panel door · 150 × 240 × 2 mm · Z 190 mm"),
  ).toBeAttached();
  await expect(page.locator("[data-panel-mounting-check]")).toHaveCount(1);
  await expect(page.locator("[data-panel-heat-estimate]")).toContainText(
    "26.50 °C",
  );
  await expect(outlines).toHaveCount(6);
  await expect(editableOpening.locator('[name="u"]')).toHaveValue("45");
  await editableOpening.getByRole("button", { name: "Remove opening" }).click();
  await expect(outlines).toHaveCount(5);
  await page.locator('[data-action="undo"]').click();
  await expect(outlines).toHaveCount(6);
  await expect(page.locator("[data-panel-service-access]")).toContainText(
    "back service access (500 mm)",
  );
  const downloadPanel = async (format: "SVG" | "OBJ") => {
    const event = page.waitForEvent("download");
    await page.getByRole("button", { name: `Export panel ${format}` }).click();
    const download = await event;
    expect(download.suggestedFilename()).toMatch(
      new RegExp(`-panel\\.${format.toLowerCase()}$`),
    );
    return fs.readFileSync(await download.path(), "utf8");
  };
  const svg = await downloadPanel("SVG");
  expect(svg.match(/data-cabinet-opening=/g)).toHaveLength(6);
  expect(svg).toContain("Panel door · 150 × 240 × 2 mm · Z 190 mm");
  const obj = await downloadPanel("OBJ");
  expect(obj).toMatch(/^o cabinet-boundary$/m);
  expect(obj).toMatch(/^o panel-door-.*\nv 700 480 190$/m);
  expect(obj).toMatch(/^o panel-compartment-.*(?:\nv [^\n]+){8}\nl /m);
  expect(obj).toMatch(/^o cable-entry-bottom-.*\nv 25 1500 34$/m);
  const solidsPending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download STEP conversion input" })
    .click();
  const solidsDownload = await solidsPending;
  const solidPath = test.info().outputPath("panel-solids.json");
  await solidsDownload.saveAs(solidPath);
  const solidInput = JSON.parse(fs.readFileSync(solidPath, "utf8"));
  expect(solidInput.schema).toBe("adiguneplanai-panel-solids/1");
  expect(solidInput.units).toBe("mm");
  expect(solidInput.solids).toHaveLength(7);
  expect(
    solidInput.solids.find(({ id }: { id: string }) =>
      id.startsWith("panel-door-"),
    ).bounds,
  ).toEqual({
    min: { x: 700, y: 480, z: 190 },
    max: { x: 850, y: 720, z: 192 },
  });
  const vertices = obj.match(/^v /gm)!.length;
  for (const element of obj.matchAll(/^[fl] (.+)$/gm)) {
    expect(
      element[1]
        .split(" ")
        .map(Number)
        .every((index) => index > 0 && index <= vertices),
    ).toBe(true);
  }
  const door = structured.data.objects.find(
    (object: { panelStructure?: { kind: string } }) =>
      object.panelStructure?.kind === "panel-door",
  );
  const doorConflict = {
    ...door,
    x: contactorPosition.x - 50,
    y: contactorPosition.y - 50,
    x1: contactorPosition.x - 50,
    y1: contactorPosition.y - 50,
    x2: contactorPosition.x + 50,
    y2: contactorPosition.y + 50,
    panelStructure: { ...door.panelStructure, z: 100 },
  };
  await page.locator("#openFile").setInputFiles({
    name: "panel-door-conflict.adigun.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        ...structured.data,
        objects: structured.data.objects.map((object: { id: string }) =>
          object.id === door.id ? doorConflict : object,
        ),
      }),
    ),
  });
  await expect(page.locator("#statusText")).toContainText(
    "Project panel-door-conflict.adigun.json opened.",
  );
  await selectPanelCommand("Preview panel in 3D");
  await expect(
    page.getByText("K1 and panel door · Body collision.", { exact: false }),
  ).toBeVisible();
});

test("mounting accessory links to the canonical overload and survives rename and reopen", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#projectTemplate").selectOption("eng0601");
  await page.locator("#newProjectName").fill("Accessory verification");
  await page.locator("#createProject").click();
  await page.locator('[data-sheet="eng0601-a3-0"]').first().click();
  await page.locator('[data-module="Electrical"]').click();
  await page.getByRole("menuitem", { name: /Symbol Library$/ }).click();
  await page.locator("#symbolSearch").fill("3ru2926");
  await page.locator('[data-insert="siemens-3ru2926-3aa01"]').click();
  const point = await sheetPoint(page, 350, 250);
  await page.mouse.click(point.x, point.y);
  await page.locator('[data-draw="select"]').click();
  await page.locator("#userDrawings .drawing-object").last().click();
  await expect(
    page
      .locator("#userDrawings .drawing-object")
      .last()
      .locator("rect:not(.component-hit-target)")
      .first(),
  ).toHaveAttribute("width", "22.5");
  await expect(
    page
      .locator("#userDrawings .drawing-object")
      .last()
      .locator("rect:not(.component-hit-target)")
      .first(),
  ).toHaveAttribute("height", "48.5");
  await page.locator('[data-inspector="Properties"]').click();
  await page.getByRole("button", { name: "Link mounting accessory" }).click();
  await expect(page.locator("#selectionDetails")).toContainText(
    "Assembly device: F2",
  );
  await expect(page.locator("#userDrawings [data-terminal]")).toHaveCount(0);
  const saved = await saveDrawing(page, "accessory-linked");
  const relay = saved.data.objects.find(
    (o: Record<string, unknown>) => o.ref === "F2",
  );
  const accessory = saved.data.objects.find(
    (o: Record<string, unknown>) =>
      o.componentId === "siemens-3ru2926-3aa01" && o.sheetId === "eng0601-a3-0",
  );
  expect(accessory.assemblyFor).toBe(relay.id);
  await expect(page.locator("#projectPanel")).toBeVisible();
  await page
    .locator('[data-sheet="' + relay.sheetId + '"]')
    .first()
    .click();
  await page.locator('#userDrawings [data-object="' + relay.id + '"]').click();
  await page.locator('[data-component-property="ref"]').fill("F20");
  await page.locator('[data-component-property="ref"]').press("Tab");
  await page.locator('[data-sheet="eng0601-a3-0"]').first().click();
  await page
    .locator('#userDrawings [data-object="' + accessory.id + '"]')
    .click();
  await expect(page.locator("#selectionDetails")).toContainText(
    "Assembly device: F20",
  );
  const edited = await saveDrawing(page, "accessory-renamed");
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(edited.path);
  await page
    .locator('#userDrawings [data-object="' + accessory.id + '"]')
    .click();
  await page.locator('[data-inspector="Properties"]').click();
  await expect(page.locator("#selectionDetails")).toContainText(
    "Assembly device: F20",
  );
  const reopened = await saveDrawing(page, "accessory-reopened");
  expect(reopened.data.objects).toEqual(edited.data.objects);
  await page.screenshot({
    path: test.info().outputPath("overload-mounting-accessory.png"),
  });
});

test("electrical support wires to relay terminals and retains bindings after editing", async ({
  page,
}) => {
  page.setDefaultTimeout(5000);
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#newProjectName").fill("Support wiring verification");
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-module="Electrical"]').click();
  await page.getByRole("menuitem", { name: /Symbol Library$/ }).click();
  for (const [id, x, y] of [
    ["siemens-3ru2926-3aa01-electrical", 250, 220],
    ["siemens-3ru2126-4bb0", 600, 400],
  ] as const) {
    await page.locator("#symbolSearch").fill(id);
    await page.locator('[data-insert="' + id + '"]').click();
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  }
  await page.locator("#closeLeftPanel").click();
  for (const phase of [1, 2, 3]) {
    await clickAlignedTerminal(page, 0, "mate-l" + phase);
    await clickAlignedTerminal(page, 1, "line-l" + phase);
  }
  const wired = await saveDrawing(page, "support-wired");
  const support = wired.data.objects.find(
    (o: Record<string, unknown>) =>
      o.componentId === "siemens-3ru2926-3aa01-electrical",
  );
  const relay = wired.data.objects.find(
    (o: Record<string, unknown>) => o.componentId === "siemens-3ru2126-4bb0",
  );
  const wires = wired.data.objects.filter(
    (o: Record<string, unknown>) => o.kind === "wire",
  );
  expect(wires).toHaveLength(3);
  for (let i = 0; i < 3; i++) {
    expect(wires[i].attachments).toEqual({
      start: { instanceId: support.id, pinId: "mate-l" + (i + 1) },
      end: { instanceId: relay.id, pinId: "line-l" + (i + 1) },
    });
  }
  await page.locator('[data-draw="select"]').click();
  await page
    .locator('#userDrawings [data-object="' + support.id + '"]')
    .click({ position: { x: 40, y: 65 } });
  await page.locator('[data-inspector="Properties"]').click();
  await page.getByRole("button", { name: "Link mounting accessory" }).click();
  await page.locator('[data-object-coordinate="x"]').fill("300");
  await page.locator('[data-object-coordinate="x"]').press("Tab");
  await page.locator('[data-rotate-object="' + support.id + '"]').click();
  for (let i = wires.length - 1; i >= 0; i--) {
    const wirePath = page.locator(
      `#userDrawings path[data-object="${wires[i].id}"]`,
    );
    await revealDrawingTarget(wirePath);
    const wirePoint = await wirePath.evaluate((path: SVGPathElement) => {
      const length = path.getTotalLength();
      for (const fraction of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
        const point = path.getPointAtLength(length * fraction);
        const screen = point.matrixTransform(path.getScreenCTM()!);
        if (document.elementFromPoint(screen.x, screen.y) === path)
          return { x: screen.x, y: screen.y };
      }
      return null;
    });
    expect(wirePoint).not.toBeNull();
    await page.mouse.click(wirePoint!.x, wirePoint!.y);
    if (!(await page.locator("#rightPanel").isVisible()))
      await page.locator('[data-inspector="Properties"]').click();
    await page
      .getByRole("combobox", { name: "Wire route axis" })
      .selectOption("y");
    await page
      .getByRole("spinbutton", { name: "Wire lane coordinate" })
      .fill(String(335 + i * 20));
    await page
      .getByRole("spinbutton", { name: "Wire lane coordinate" })
      .press("Tab");
  }
  const edited = await saveDrawing(page, "support-edited");
  expect(
    edited.data.objects.find(
      (o: Record<string, unknown>) => o.id === support.id,
    ),
  ).toMatchObject({ x: 300, rotation: 90, assemblyFor: relay.id });
  expect(
    edited.data.objects
      .filter((o: Record<string, unknown>) => o.kind === "wire")
      .map((w: { attachments: unknown }) => w.attachments),
  ).toEqual(wires.map((w: { attachments: unknown }) => w.attachments));
  expect(
    edited.data.objects
      .filter((o: { kind: string }) => o.kind === "wire")
      .map((w: { route: unknown }) => w.route),
  ).toEqual([340, 360, 380].map((coordinate) => ({ axis: "y", coordinate })));
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(edited.path);
  const reopened = await saveDrawing(page, "support-reopened");
  expect(reopened.data.objects).toEqual(edited.data.objects);
  await page.screenshot({
    path: test.info().outputPath("support-electrical-wiring.png"),
  });
});

test("ENG-0601 A4 reports open as native editable sheets and survive local reopen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#projectTemplate").selectOption("eng0601");
  await page.locator("#newProjectName").fill("A4 report verification");
  await page.locator("#createProject").click();
  const original = await saveDrawing(page, "a4-source");
  const reports = original.data.sheets.filter(
    (s: { sectionId: string }) => s.sectionId === "A4",
  );
  expect(reports).toHaveLength(12);
  const handover = reports.find(
    (s: { name: string }) =>
      s.name === "Handover and unresolved design register",
  );
  for (const sheet of reports) {
    await page
      .locator('[data-sheet="' + sheet.id + '"]')
      .first()
      .click();
    await expect(page.locator("#userDrawings .drawing-object")).not.toHaveCount(
      0,
    );
    const layout = await page
      .locator("#userDrawings .drawing-object")
      .evaluateAll((nodes) => {
        const boxes = nodes.map((node) =>
          (node as SVGGraphicsElement).getBBox(),
        );
        return {
          outside: boxes.filter(
            (b) =>
              b.x < 26 ||
              b.y < 25 ||
              b.x + b.width > 1174 ||
              b.y + b.height > 574,
          ).length,
          overlaps: boxes.some((a, i) =>
            boxes
              .slice(i + 1)
              .some(
                (b) =>
                  a.x < b.x + b.width &&
                  a.x + a.width > b.x &&
                  a.y < b.y + b.height &&
                  a.y + a.height > b.y,
              ),
          ),
        };
      });
    expect(layout).toEqual({ outside: 0, overlaps: false });
    if (sheet.id === handover.id) {
      await expect(page.locator("#userDrawings")).toContainText(
        "EDITOR PRACTICE",
      );
    }
    await page.screenshot({ path: test.info().outputPath(sheet.id + ".png") });
  }
  const saved = await saveDrawing(page, "a4-reports");
  await page
    .getByRole("button", { name: "Electrical checks", exact: true })
    .click();
  const exportEvent = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export cable core register CSV" })
    .click();
  const cableExport = await exportEvent;
  const cableCsv = fs.readFileSync(await cableExport.path(), "utf8");
  expect(cableCsv).toContain('"W2","PE"');
  expect(cableCsv).toContain("XPEF:1:");
  expect(cableCsv).toContain('"W5","2"');
  const continuationEvent = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export continuation register CSV" })
    .click();
  const continuationExport = await continuationEvent;
  const continuationCsv = fs.readFileSync(
    await continuationExport.path(),
    "utf8",
  );
  expect(continuationCsv.trimEnd().split("\r\n")).toHaveLength(75);
  expect(continuationCsv).toContain('"X5:1:2","W5","1"');
  const terminalEvent = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export terminal register CSV" })
    .click();
  const terminalExport = await terminalEvent;
  const terminalCsv = fs.readFileSync(await terminalExport.path(), "utf8");
  expect(terminalCsv).toMatch(
    /"XPEF:1","1","connection-1","Attached",[^\r\n]+,"W2","PE"/,
  );
  expect(terminalCsv).toContain('"XPE:0","1","connection-1","Unwired"');
  const wireEvent = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export project wire register CSV" })
    .click();
  const wireCsv = fs.readFileSync(await (await wireEvent).path(), "utf8");
  const projectWires = saved.data.objects.filter(
    (object: { kind: string }) => object.kind === "wire",
  );
  expect(wireCsv.trimEnd().split("\r\n")).toHaveLength(projectWires.length + 1);
  for (const wire of projectWires) {
    const sheet = saved.data.sheets.find(
      ({ id }: { id: string }) => id === wire.sheetId,
    );
    expect(wireCsv).toContain(`"${sheet.number}","${wire.id}",`);
  }
  await page
    .getByRole("button", { name: "Bill of materials", exact: true })
    .click();
  await expect(
    page.getByText("Project bill of materials", { exact: true }),
  ).toBeVisible();
  const bomEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV", exact: true }).click();
  const bomExport = await bomEvent;
  const bomCsv = fs.readFileSync(await bomExport.path(), "utf8");
  expect(bomCsv).toMatch(/"3LD2203-0TK51",[^\r\n]+,"1","Q2",/);
  expect(bomCsv).toMatch(/"1033000",[^\r\n]+,"1","ENC2",/);
  const deviceEvent = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export device register CSV" })
    .click();
  const deviceCsv = fs.readFileSync(await (await deviceEvent).path(), "utf8");
  const devices = saved.data.objects.filter(
    (object: { kind: string }) => object.kind === "component-instance",
  );
  expect(deviceCsv.trimEnd().split("\r\n")).toHaveLength(devices.length + 1);
  expect(deviceCsv).toContain('"3LD2203-0TK51","Manufacturer catalog"');
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  const reopened = await saveDrawing(page, "a4-reopened");
  expect(reopened.data.objects).toEqual(saved.data.objects);
  expect(reopened.data.sheets).toEqual(saved.data.sheets);
  expect(reopened.data.crossSheetConnections).toEqual(
    saved.data.crossSheetConnections,
  );
  const duplicate = reopened.data.objects.find(
    (o: { ref?: string }) => o.ref === "F4",
  );
  duplicate.ref = "f3";
  await page.locator("#openFile").setInputFiles({
    name: "duplicate-tag.adigun.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(reopened.data)),
  });
  await page
    .getByRole("button", { name: "Electrical checks", exact: true })
    .click();
  await expect(page.locator("[data-project-electrical-issues]")).toContainText(
    "Duplicate device reference F3",
  );
});

test("ENG-0601 A3 opens with five editable linked device placements", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#projectTemplate").selectOption("eng0601");
  await page.locator("#createProject").click();
  await page.locator('[data-sheet="eng0601-a3-0"]').first().click();
  const saved = await saveDrawing(page, "a3-default-layout");
  const placements = saved.data.objects.filter(
    (o: { kind: string; sheetId: string }) =>
      o.kind === "panel-placement" && o.sheetId === "eng0601-a3-0",
  );
  expect(placements).toHaveLength(5);
  for (const placement of placements)
    await expect(
      page.locator('#userDrawings [data-object="' + placement.id + '"]'),
    ).toBeVisible();
  for (const placement of placements) {
    const device = saved.data.objects.find(
      (o: { id: string }) => o.id === placement.deviceId,
    );
    if (["F3", "F4"].includes(device.ref)) {
      const clear = await page
        .locator('#userDrawings [data-object="' + placement.id + '"]')
        .evaluate((node) => {
          const body = node.querySelector("rect")!.getBBox();
          const label = node.querySelector("text")!.getBBox();
          return label.y + label.height < body.y;
        });
      expect(clear).toBe(true);
    }
  }
  await page.screenshot({
    path: test.info().outputPath("eng0601-a3-proposed-layout.png"),
  });
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  const reopened = await saveDrawing(page, "a3-default-reopened");
  expect(reopened.data.objects).toEqual(saved.data.objects);
});

test("terminal bodies can be added through existing Properties and reopened", async ({
  page,
}) => {
  test.setTimeout(60000);
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#projectTemplate").selectOption("eng0601");
  await page.locator("#newProjectName").fill("Terminal placement verification");
  await page.locator("#createProject").click();
  const initial = await saveDrawing(page, "terminal-source");
  const devices = ["X1:1", "X5:1", "XPE:1"].map((ref) =>
    initial.data.objects.find((o: { ref?: string }) => o.ref === ref),
  );
  for (const device of devices) {
    if (!(await page.locator("#projectPanel").isVisible()))
      await page.locator('[data-panel="project"]').click();
    await page
      .locator('[data-sheet="' + device.sheetId + '"]')
      .first()
      .click();
    await page.locator('[data-draw="select"]').click();
    const target = page.locator(
      '#userDrawings [data-object="' + device.id + '"]',
    );
    await revealDrawingTarget(target);
    await target.dblclick();
    await expect(page.locator("#rightPanelTitle")).toHaveText("Properties");
    await expect(page.locator("#rightPanel")).toHaveClass(/open/);
    await page.screenshot({
      path:
        "test-results/terminal-" +
        device.ref.replace(/:/g, "-") +
        "-properties.png",
    });
    expect(errors).toEqual([]);
    await expect(page.locator("#selectionDetails")).toContainText(
      "Verified component",
    );
    await expect(page.locator('[data-component-property="ref"]')).toHaveValue(
      device.ref,
    );
    await page
      .getByRole("button", { name: "Add linked panel placement" })
      .click();
  }
  if (!(await page.locator("#projectPanel").isVisible()))
    await page.locator('[data-panel="project"]').click();
  await page.locator('[data-sheet="eng0601-a3-0"]').first().click();
  const saved = await saveDrawing(page, "terminal-views");
  for (const device of devices) {
    if (!(await page.locator("#projectPanel").isVisible()))
      await page.locator('[data-panel="project"]').click();
    const placement = saved.data.objects.find(
      (o: { kind: string; deviceId?: string; sheetId: string }) =>
        o.kind === "panel-placement" &&
        o.deviceId === device.id &&
        o.sheetId === "eng0601-a3-0",
    );
    expect(placement).toMatchObject({
      footprintComponentId: device.componentId,
      scale: 0.5,
    });
    await expect(
      page.locator('#userDrawings [data-object="' + placement.id + '"]'),
    ).toBeVisible();
  }
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  const reopened = await saveDrawing(page, "terminal-reopened");
  expect(reopened.data.objects).toEqual(saved.data.objects);
  expect(reopened.data.crossSheetConnections).toEqual(
    saved.data.crossSheetConnections,
  );
});

test("A3 terminal detail sheets render linked bodies and retain native edits", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#projectTemplate").selectOption("eng0601");
  await page.locator("#createProject").click();
  const initial = await saveDrawing(page, "terminal-detail-source");
  for (const id of ["eng0601-a3-1", "eng0601-a3-2"]) {
    await page
      .locator('[data-sheet="' + id + '"]')
      .first()
      .click();
    await expect(
      page.locator('#userDrawings rect[data-object^="eng0601-rail-spare-"]'),
    ).toHaveCount(3);
    const views = initial.data.objects.filter(
      (o: { kind: string; sheetId: string }) =>
        o.kind === "panel-placement" && o.sheetId === id,
    );
    for (const view of views) {
      const body = page.locator(
        '#userDrawings [data-object="' + view.id + '"]',
      );
      await expect(body).toBeVisible();
      const device = initial.data.objects.find(
        (o: { id: string }) => o.id === view.deviceId,
      );
      await expect(body).toContainText(device.ref);
    }
    await page.screenshot({
      path: "test-results/" + id + "-terminal-arrangement.png",
    });
  }
  for (const [id, content] of [
    ["eng0601-a3-rail-mounting", "DUCT RESERVATIONS"],
    ["eng0601-a3-bonding", "dedicated cabinet PE distribution point"],
    ["eng0601-a3-door", "MAIN ISOLATOR"],
    ["eng0601-a3-cable-entry", "436 × 221 mm"],
    ["eng0601-a3-assembly", "Selected-device subtotal: 33.96 W"],
    ["eng0601-a3-field-isolator", "4 × Ø5 mm at 48 × 48 mm centres"],
  ]) {
    await page
      .locator('[data-sheet="' + id + '"]')
      .first()
      .click();
    await expect(page.locator("#userDrawings")).toContainText(content);
    if (id === "eng0601-a3-rail-mounting") {
      await expect(page.locator("#userDrawings")).toContainText("ACC-F2");
      const railViews = initial.data.objects.filter(
        (o: { kind: string; sheetId: string }) =>
          o.kind === "panel-placement" && o.sheetId === id,
      );
      expect(railViews).toHaveLength(5);
      for (const view of railViews) {
        await expect(
          page.locator('#userDrawings [data-object="' + view.id + '"]'),
        ).toBeVisible();
      }
    }
    await page.screenshot({ path: test.info().outputPath(id + ".png") });
  }
  await page.locator('[data-sheet="eng0601-a3-2"]').first().click();
  const moved = initial.data.objects.find(
    (o: { kind: string; sheetId: string }) =>
      o.kind === "panel-placement" && o.sheetId === "eng0601-a3-2",
  );
  await page.locator('[data-draw="select"]').click();
  const body = page.locator('#userDrawings [data-object="' + moved.id + '"]');
  await revealDrawingTarget(body);
  await body.dblclick();
  await page.locator('[data-object-coordinate="y"]').fill("350");
  await page.locator('[data-object-coordinate="y"]').press("Tab");
  const saved = await saveDrawing(page, "terminal-detail-saved");
  expect(
    saved.data.objects.find((o: { id: string }) => o.id === moved.id),
  ).toMatchObject({ y: 350, deviceId: moved.deviceId });
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  const reopened = await saveDrawing(page, "terminal-detail-reopened");
  expect(reopened.data.objects).toEqual(saved.data.objects);
  expect(reopened.data.sheets).toEqual(saved.data.sheets);
  expect(reopened.data.crossSheetConnections).toEqual(
    saved.data.crossSheetConnections,
  );
});

test("terminal accessories insert through the existing library as editable mechanical parts", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#newProjectName").fill("Terminal accessories");
  await page.locator("#createProject").click();
  await addSectionSheet(page, "A3");
  for (const [index, part] of [
    "3003020",
    "3047028",
    "3212060",
    "3022276",
  ].entries()) {
    await page.locator('[data-module="Electrical"]').click();
    await page.getByRole("menuitem", { name: /Symbol Library$/ }).click();
    await page.locator("#symbolSearch").fill(part);
    await page.locator('[data-insert="phoenix-contact-' + part + '"]').click();
    const point = await sheetPoint(page, 200 + index * 250, 250);
    await page.mouse.click(point.x, point.y);
  }
  expect(errors).toEqual([]);
  await expect(page.locator("#statusText")).toContainText(
    "no electrical terminals",
  );
  await expect(page.locator("#userDrawings [data-terminal]")).toHaveCount(0);
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(4);
  await page.screenshot({
    path: "test-results/terminal-accessory-library.png",
  });
  await page.locator('[data-draw="select"]').click();
  const accessory = page.locator("#userDrawings .drawing-object").last();
  await revealDrawingTarget(accessory);
  await accessory.dblclick();
  await expect(page.locator("#selectionDetails")).toContainText("CLIPFIX 35-5");
  await page.locator('[data-component-property="ref"]').fill("ACC-END");
  await page.locator('[data-component-property="ref"]').press("Tab");
  const saved = await saveDrawing(page, "terminal-accessories");
  expect(
    saved.data.objects.find((o: { ref?: string }) => o.ref === "ACC-END")
      .componentId,
  ).toBe("phoenix-contact-3022276");
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  const reopened = await saveDrawing(page, "terminal-accessories-reopened");
  expect(reopened.data.objects).toEqual(saved.data.objects);
});

test("editable draw order controls topmost selection and survives undo and reopen", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page, "A3");
  const fixture = await saveDrawing(page, "draw-order-fixture");
  const sheetId = fixture.data.activeSheet;
  fixture.data.objects.push(
    ...["lower", "upper"].map((id, index) => ({
      id,
      sheetId,
      kind: "rect",
      x: 240 + index * 30,
      y: 200,
      x2: 360 + index * 30,
      y2: 310,
      fill: index === 0 ? "#aabbcc" : "#88aa99",
    })),
  );
  await page.locator("#openFile").setInputFiles({
    name: "draw-order.adigun.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(fixture.data)),
  });
  const point = await sheetPoint(page, 310, 245);
  const topAtPoint = async () =>
    page.evaluate(
      ({ x, y }) =>
        document
          .elementFromPoint(x, y)
          ?.closest("[data-object]")
          ?.getAttribute("data-object"),
      await sheetPoint(page, 310, 245),
    );
  expect(await topAtPoint()).toBe("upper");
  await page.locator('[data-draw="select"]').click();
  await page.mouse.dblclick(point.x, point.y);
  const order = page.getByRole("spinbutton", { name: "Draw order" });
  await expect(order).toHaveAttribute("data-object-z-index", "upper");
  await order.fill("-1");
  await order.press("Tab");
  expect(await topAtPoint()).toBe("lower");
  await page.locator('[data-action="undo"]').click();
  expect(await topAtPoint()).toBe("upper");
  await page.locator('[data-action="redo"]').click();
  expect(await topAtPoint()).toBe("lower");
  const saved = await saveDrawing(page, "draw-order-saved");
  expect(
    saved.data.objects.find((o: { id: string }) => o.id === "upper"),
  ).toMatchObject({ zIndex: -1 });
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  expect(await topAtPoint()).toBe("lower");
  const reopened = await saveDrawing(page, "draw-order-reopened");
  expect(reopened.data.objects).toEqual(saved.data.objects);
});

test("the component bank lists every source-backed part and places exact-code results", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  const bank = page.locator("#symbolList");
  await expect(bank.locator("[data-insert]").first()).toBeVisible();
  const catalog = await page.evaluate(() => {
    const engine = Reflect.get(window, "AdigunCADEngine");
    const ids: string[] = engine
      .catalog()
      .map((entry: { id: string }) => entry.id);
    const partNumbers = new Set<string>();
    for (const id of ids) {
      const part = engine.component(id);
      if (part.manufacturerPartNumber && part.sources?.length) {
        partNumbers.add(part.manufacturer + "\n" + part.manufacturerPartNumber);
      }
    }
    return { ids, distinctParts: partNumbers.size };
  });
  expect(catalog.distinctParts).toBeGreaterThanOrEqual(10000);
  const listed = await bank.evaluate((host) => {
    const ids: string[] = [];
    for (;;) {
      for (const button of host.querySelectorAll<HTMLElement>("[data-insert]"))
        ids.push(button.dataset.insert ?? "");
      const next = Array.from(host.querySelectorAll("button")).find(
        (button) => button.textContent === "Next results",
      );
      if (!next || next.disabled) return ids;
      next.click();
    }
  });
  const listedIds = new Set(listed);
  expect(listedIds.size).toBe(listed.length);
  expect(listedIds.size).toBe(catalog.ids.length);
  expect(catalog.ids.filter((id) => !listedIds.has(id)).slice(0, 10)).toEqual(
    [],
  );
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [code, x] of [
    ["2721-1602", 400],
    ["2721-102/026-000", 700],
  ] as const) {
    await page.locator("#symbolSearch").fill(code);
    await bank
      .locator('[data-insert="wago-' + code.replaceAll("/", "_") + '"]')
      .click();
    await clickAt(x, 250);
  }
  await clickAt(472, 232);
  await clickAt(628, 232);
  await clickAt(400, 250);
  await page.locator('[data-inspector="Properties"]').click();
  await expect(page.locator("#inspectorContent")).toContainText("Lever");
  const saved = await saveDrawing(page, "full-bank-exact-placement");
  expect(saved.data.objects).toContainEqual(
    expect.objectContaining({
      kind: "wire",
      attachments: {
        start: expect.objectContaining({ pinId: "contact-1" }),
        end: expect.objectContaining({ pinId: "contact-1" }),
      },
    }),
  );
});

test("every published component renders from a valid native project and reopens exactly", async ({
  page,
}) => {
  // This fixture renders every catalog sheet and reopens the full project on shared CI.
  test.setTimeout(150000);
  page.setDefaultTimeout(8000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/#studio");
  await expect(page.locator("#app")).not.toHaveAttribute("inert", "");
  const fixture = await page.evaluate(() => {
    const engine = Reflect.get(window, "AdigunCADEngine");
    const sheets: { id: string; name: string; sectionId: string }[] = [];
    const objects = [];
    for (const [index, entry] of engine.catalog().entries()) {
      const slot = index % 12,
        pageIndex = Math.floor(index / 12);
      if (slot === 0)
        sheets.push({
          id: "catalogue-" + pageIndex,
          name: "Catalogue sheet " + (pageIndex + 1),
          sectionId: "A2",
        });
      const part = engine.createInstance(
        entry.id,
        150 + (slot % 4) * 270,
        155 + Math.floor(slot / 4) * 170,
        "LIB-" + (index + 1),
      );
      part.sheetId = sheets[pageIndex].id;
      part.displayScale = 0.3;
      const definition = engine.component(entry.id);
      if (
        !engine.validateInstance(part).valid ||
        engine.worldPins(part).length !== definition.symbol.pins.length
      )
        throw new Error("Invalid native component: " + entry.id);
      objects.push(part);
    }
    const sections = engine.defaultProjectSections();
    return engine.serializeProject({
      project: "Complete published catalogue",
      sections,
      sheets: engine.numberProjectSheets(sheets, sections),
      activeSheet: sheets[0].id,
      objects,
    });
  });
  const expected = JSON.parse(fixture);
  const partsBySheet = Map.groupBy(
    expected.objects as { id: string; sheetId: string; ref: string }[],
    (part) => part.sheetId,
  );
  await page.locator("#openFile").setInputFiles({
    name: "catalogue.adigun.json",
    mimeType: "application/json",
    buffer: Buffer.from(fixture),
  });
  await expect(
    page.locator('#projectTree [data-sheet="' + expected.sheets[0].id + '"]'),
  ).toBeVisible();
  const sheets: { id: string }[] = expected.sheets;
  for (let offset = 0; offset < sheets.length; offset += 24) {
    const batch = sheets.slice(offset, offset + 24).map(({ id }) => ({
      id,
      parts: partsBySheet.get(id) ?? [],
    }));
    const issue = await page.evaluate((batch) => {
      for (const { id, parts } of batch) {
        const row = document.querySelector<HTMLElement>(
          '#projectTree [data-sheet="' + CSS.escape(id) + '"]',
        );
        if (!row) return "Missing project sheet " + id;
        row.click();
        const rendered = new Map(
          Array.from(
            document.querySelectorAll("#userDrawings .drawing-object"),
            (node) => [
              node.getAttribute("data-object"),
              node.querySelector("title")?.textContent,
            ],
          ),
        );
        if (rendered.size !== parts.length)
          return "Unexpected object count on " + id;
        for (const part of parts) {
          if (!rendered.get(part.id)?.includes(part.ref)) {
            return "Missing rendered component " + part.ref + " on " + id;
          }
        }
      }
      return null;
    }, batch);
    expect(issue).toBeNull();
  }
  const saved = await saveDrawing(page, "all-catalogue-parts");
  expect(saved.data.objects).toEqual(expected.objects);
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(page.locator("#projectTree [data-sheet]").first()).toBeVisible();
  const reopened = await saveDrawing(
    page,
    "all-catalogue-parts-reopened",
    20000,
  );
  expect(reopened.data.objects).toEqual(saved.data.objects);
  expect(errors).toEqual([]);
});

test("compact canvas floats its HUD and native component palette over the viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.getByRole("button", { name: "Toggle compact canvas" }).click();
  const canvas = (await page.locator("#canvasStage").boundingBox())!;
  const scale = () =>
    page.locator<SVGSVGElement>("#drawing").evaluate((drawing) => {
      const { a, b } = drawing.getScreenCTM()!;
      return Math.hypot(a, b);
    });
  await expect.poll(scale).toBeCloseTo(1, 5);
  const studioBounds = (await page.locator("#app").boundingBox())!;
  expect(canvas.width * canvas.height).toBeGreaterThan(
    studioBounds.width * studioBounds.height * 0.9,
  );
  const tools = page.getByRole("toolbar", { name: "Canvas shortcuts" });
  const dock = page.getByRole("toolbar", { name: "Canvas component palette" });
  const sim = page.getByRole("toolbar", { name: "DC simulation controls" });
  const back = page.getByRole("link", { name: "Back to Overview" });
  await expect(tools).toBeVisible();
  await expect(back).toBeVisible();
  await expect(page.locator(".floating-bot")).toBeHidden();
  expect((await dock.boundingBox())!.height).toBeLessThanOrEqual(76);
  const overlayArea = async () =>
    (
      await Promise.all([
        tools.boundingBox(),
        dock.boundingBox(),
        sim.boundingBox(),
        back.boundingBox(),
        page.locator(".canvas-status").boundingBox(),
      ])
    ).reduce((area, box) => area + (box?.width ?? 0) * (box?.height ?? 0), 0);
  expect(canvas.width * canvas.height - (await overlayArea())).toBeGreaterThan(
    studioBounds.width * studioBounds.height * 0.9,
  );
  await dock.getByRole("button", { name: "Resistor" }).click();
  const point = await sheetPoint(page, 450, 330);
  await page.mouse.click(point.x, point.y);
  await expect(page.locator("#userDrawings [data-object]")).toHaveCount(1);
  for (const [name, x] of [
    ["Capacitor", 220],
    ["Inductor", 480],
    ["Diode", 740],
  ] as const) {
    await dock.getByRole("button", { name, exact: true }).click();
    const location = await sheetPoint(page, x, 530);
    await page.mouse.click(location.x, location.y);
  }
  await expect(page.locator("#userDrawings [data-object]")).toHaveCount(4);
  await expect(page.locator("#rightPanel")).not.toHaveClass(/open/);
  const anchor = await sheetPoint(page, 810, 400);
  await page.mouse.move(anchor.x, anchor.y);
  await page.mouse.wheel(0, -100);
  await expect.poll(scale).toBeCloseTo(1.1, 5);
  const zoomedAnchor = await sheetPoint(page, 810, 400);
  expect(zoomedAnchor.x).toBeCloseTo(anchor.x, 3);
  expect(zoomedAnchor.y).toBeCloseTo(anchor.y, 3);
  await page.mouse.wheel(0, 100);
  await expect.poll(scale).toBeCloseTo(1, 5);
  await tools.getByRole("button", { name: "Restore full workstation" }).click();
  await expect(tools).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Toggle compact canvas" }),
  ).toBeVisible();
  const saved = await saveDrawing(page, "compact-hud-placement");
  expect(saved.data.objects[0]).toMatchObject({
    componentId: "eplan-resistor",
    displayScale: 6,
    gridTerminals: true,
    x: 460,
    y: 340,
  });
  expect(
    saved.data.objects
      .slice(1)
      .map((object: { componentId: string; displayScale: number }) => [
        object.componentId,
        object.displayScale,
      ]),
  ).toEqual([
    ["eplan-capacitor", 6],
    ["eplan-inductor", 6],
    ["eplan-diode", 6],
  ]);
  await page.setViewportSize({ width: 390, height: 720 });
  await page.getByRole("button", { name: "Toggle compact canvas" }).click();
  await expect.poll(scale).toBeCloseTo(1, 5);
  const mobileTools = (await tools.boundingBox())!;
  const mobileStatus = (await page.locator(".canvas-status").boundingBox())!;
  expect(mobileStatus.x + mobileStatus.width).toBeLessThan(mobileTools.x);
  expect((await dock.boundingBox())!.height).toBeLessThanOrEqual(76);
  const mobileCanvas = (await page.locator("#canvasStage").boundingBox())!;
  expect(
    mobileCanvas.width * mobileCanvas.height - (await overlayArea()),
  ).toBeGreaterThan(
    (await page.locator("#app").boundingBox())!.width *
      (await page.locator("#app").boundingBox())!.height *
      0.9,
  );
  await back.click();
  await expect(page).not.toHaveURL(/#studio/);
  await expect(page.locator("#studioOverview")).toBeVisible();
});

test("default floating canvas places full-size catalog symbols and saves their native attachments", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  expect(await page.locator("#canvasStage").boundingBox()).toEqual(
    await page.locator("#app").boundingBox(),
  );
  await expect(page.locator("#zoomValue")).toHaveText("100%");
  expect(
    await page.locator<SVGSVGElement>("#drawing").evaluate((drawing) => {
      const { a, b } = drawing.getScreenCTM()!;
      return Math.hypot(a, b);
    }),
  ).toBeCloseTo(1);
  const dock = page.getByRole("toolbar", { name: "Canvas component palette" });
  await dock.getByRole("button", { name: "Library" }).click();
  await page
    .getByRole("dialog", { name: "Insert electrical symbol" })
    .getByRole("button", { name: /Two-winding transformer/ })
    .click();
  const center = await sheetPoint(page, 420, 360);
  await page.mouse.click(center.x, center.y);
  const pin = page.locator("#userDrawings [data-aligned-terminal]").first();
  const pinId = await pin.getAttribute("data-aligned-terminal");
  const target = await pin.evaluate((element) => {
    const circle = element as SVGCircleElement;
    const point = new DOMPoint(
      circle.cx.baseVal.value,
      circle.cy.baseVal.value,
    ).matrixTransform(circle.getScreenCTM()!);
    return { x: point.x, y: point.y };
  });
  await dock.getByRole("button", { name: "Terminal", exact: true }).click();
  const end = await sheetPoint(page, 700, 440);
  await page.mouse.click(end.x, end.y);
  await page.mouse.click(target.x, target.y);
  await expect(page.locator("[data-wire-draft-preview]")).toHaveCount(1);
  await page.mouse.click(end.x, end.y);
  const saved = await saveDrawing(page, "aligned-catalog-terminal");
  const [transformer, terminal, wire] = saved.data.objects;
  expect(transformer.gridTerminals).toBe(true);
  expect(wire.attachments.start).toEqual({ instanceId: transformer.id, pinId });
  expect(wire.attachments.end.instanceId).toBe(terminal.id);
  expect(wire.x1 % 20).toBe(0);
  expect(wire.y1 % 20).toBe(0);
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  await page.locator('[data-section-container="A2"] [data-sheet]').click();
  await expect(pin).toBeVisible();
  const reopened = await saveDrawing(page, "reopened-aligned-terminal");
  expect(reopened.data.objects).toEqual(saved.data.objects);
});

test("compact HUD solves a wired battery and resistor and clears the result on reset", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.getByRole("button", { name: "Toggle compact canvas" }).click();
  const dock = page.getByRole("toolbar", { name: "Canvas component palette" });
  async function clickAt(x: number, y: number) {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  }
  for (const [name, x, y, field, value] of [
    ["Battery", 300, 300, "Voltage (V)", "5"],
    ["Resistor", 680, 500, "Resistance (Ω)", "10000"],
  ] as const) {
    await dock.getByRole("button", { name, exact: true }).click();
    await clickAt(x, y);
    const point = await sheetPoint(page, x, y);
    await page.mouse.dblclick(point.x, point.y);
    const quick = page.getByRole("dialog", {
      name: "Quick component properties",
    });
    await quick.getByRole("spinbutton", { name: field }).fill(value);
    await page.keyboard.press("Escape");
  }
  const start = await sheetPoint(page, 240, 300);
  const nearStart = { x: start.x + 10, y: start.y };
  expect(
    await page.evaluate(
      ({ x, y }) =>
        Boolean(document.elementFromPoint(x, y)?.closest("[data-object]")),
      nearStart,
    ),
  ).toBe(true);
  await page.mouse.move(nearStart.x, nearStart.y);
  await expect(page.locator("[data-terminal-halo]")).toBeVisible();
  await page.mouse.click(nearStart.x, nearStart.y);
  await expect(page.locator("[data-wire-draft-preview]")).toHaveCount(1);
  const left = await sheetPoint(page, 620, 500);
  await page.mouse.move(left.x, left.y);
  await page.keyboard.press("Space");
  await clickAt(620, 500);
  await clickAt(360, 300);
  await clickAt(740, 500);
  await page.getByRole("button", { name: "Run DC simulation" }).click();
  const result = page.getByLabel("DC simulation result");
  await expect(result).toContainText("5 V · 0.5 mA source");
  await page.getByRole("button", { name: "Stop DC simulation" }).click();
  await expect(result).toContainText("0.5 mA source");
  await page.getByRole("button", { name: "Reset DC simulation" }).click();
  await expect(result).toBeHidden();
});

test("a terminal wire joins the middle of an existing wire and persists its junction", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  await page.locator("#symbolSearch").fill("eplan-terminal");
  async function clickAt(x: number, y: number) {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  }
  for (const [x, y] of [
    [240, 280],
    [660, 280],
    [440, 480],
  ]) {
    await page.locator('[data-insert="eplan-terminal"]').click();
    await clickAt(x, y);
  }
  await page.locator("#closeLeftPanel").click();
  await clickAt(240, 280);
  await clickAt(660, 280);
  await clickAt(440, 480);
  await clickAt(440, 280);
  await expect(page.locator("[data-junction]")).toHaveCount(1);
  await page.locator('[data-inspector="Electrical checks"]').click();
  await expect(page.locator("#inspectorContent")).toContainText(
    "Connected nets1",
  );
  const saved = await saveDrawing(page, "native-wire-junction");
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(page.locator("#statusText")).toContainText(
    "native-wire-junction.adigun.json opened",
  );
  await expect(page.locator("[data-junction]")).toHaveCount(1);
  if (await page.locator("#closeLeftPanel").isVisible())
    await page.locator("#closeLeftPanel").click();
  const boxStart = await sheetPoint(page, 180, 220);
  const boxEnd = await sheetPoint(page, 700, 525);
  await page.mouse.move(boxStart.x, boxStart.y);
  await page.mouse.down();
  await page.mouse.move(boxEnd.x, boxEnd.y, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.press("Control+d");
  await expect(page.locator("[data-junction]")).toHaveCount(2);
  const copied = await saveDrawing(page, "duplicated-native-junction");
  const [host, branch] = saved.data.objects.filter(
    (object) => object.kind === "wire",
  );
  const [copiedHost, copiedBranch] = copied.data.objects.filter(
    (object) =>
      object.kind === "wire" && ![host.id, branch.id].includes(object.id),
  );
  expect(copiedBranch.junctionWireId).toBe(copiedHost.id);
  expect(copiedBranch.x2).toBeCloseTo(branch.x2 + 60, 5);
  expect(copiedBranch.y2).toBeCloseTo(branch.y2 + 60, 5);
  await clickAt(330, 280);
  await page.keyboard.press("Delete");
  await expect(page.locator("[data-junction]")).toHaveCount(1);
  const disconnected = await saveDrawing(page, "deleted-wire-junction");
  const remainingBranch = disconnected.data.objects.find(
    (object) => object.id === branch.id,
  );
  expect(remainingBranch).not.toHaveProperty("junctionWireId");
  expect(remainingBranch).not.toHaveProperty("junctionFraction");
  expect(remainingBranch).toMatchObject({ x2: branch.x2, y2: branch.y2 });
});

test("compact wire junctions snap to an interior grid point", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.getByRole("button", { name: "Toggle compact canvas" }).click();
  const terminal = page
    .getByRole("toolbar", { name: "Canvas component palette" })
    .getByRole("button", { name: "Terminal", exact: true });
  async function clickAt(x: number, y: number) {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  }
  for (const [x, y] of [
    [240, 280],
    [640, 280],
    [440, 480],
  ]) {
    await terminal.click();
    await clickAt(x, y);
  }
  await clickAt(240, 280);
  await clickAt(640, 280);
  await clickAt(440, 480);
  await clickAt(447, 280);
  await expect(page.locator("[data-junction]")).toHaveCount(1);
  await page.getByRole("button", { name: "Restore full workstation" }).click();
  const saved = await saveDrawing(page, "compact-grid-junction");
  const [host, branch] = saved.data.objects.filter(
    (object: { kind: string }) => object.kind === "wire",
  );
  expect(branch).toMatchObject({
    junctionWireId: host.id,
    junctionGrid: true,
    x2: 440,
    y2: 280,
  });
});

test("CAD shortcuts rotate, mirror, duplicate, and redo a native component", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  await page.locator("#symbolSearch").fill("eplan-resistor");
  await page.locator('[data-insert="eplan-resistor"]').click();
  const point = await sheetPoint(page, 460, 320);
  await page.mouse.click(point.x, point.y);
  await page.keyboard.press("r");
  await page.keyboard.press("y");
  const changed = await saveDrawing(page, "keyboard-mirrored");
  expect(changed.data.objects[0]).toMatchObject({
    rotation: 270,
    mirrorX: true,
  });
  await page.keyboard.press("Control+d");
  const objects = page.locator("#userDrawings [data-object]");
  await expect(objects).toHaveCount(2);
  await page.keyboard.press("Control+z");
  await expect(objects).toHaveCount(1);
  await page.keyboard.press("Control+y");
  await expect(objects).toHaveCount(2);
  const componentPoint = await sheetPoint(
    page,
    changed.data.objects[0].x,
    changed.data.objects[0].y,
  );
  expect(
    await page.evaluate(
      ({ x, y }) =>
        document
          .elementFromPoint(x, y)
          ?.closest("[data-object]")
          ?.getAttribute("data-object"),
      componentPoint,
    ),
  ).toBe(changed.data.objects[0].id);
  await page.mouse.dblclick(componentPoint.x, componentPoint.y);
  const quick = page.getByRole("dialog", {
    name: "Quick component properties",
  });
  await quick.getByRole("textbox", { name: "Designator" }).fill("R15");
  await quick.getByRole("spinbutton", { name: "Resistance (Ω)" }).fill("10000");
  await page.keyboard.press("Escape");
  const edited = await saveDrawing(page, "quick-component-properties");
  expect(edited.data.objects).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        ref: "R15",
        properties: expect.objectContaining({ resistanceOhm: 10_000 }),
      }),
    ]),
  );
});

test("voltage divider example recalculates from edited native resistors and reopens", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#projectTemplate").selectOption("dc-voltage-divider");
  await page.locator("#createProject").click();
  const sheet = page.locator(
    '#projectTree [data-sheet="example-dc-voltage-divider"]',
  );
  await sheet.click();
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(6);
  await page.getByRole("button", { name: "Toggle compact canvas" }).click();
  const result = page.locator("#dcSimulationResult");
  await page.getByRole("button", { name: "Run DC simulation" }).click();
  await expect(result).toContainText("R2 6 V / 6 mA");

  await page
    .locator('[data-object="divider-r2"] .component-hit-target')
    .dblclick();
  const quick = page.getByRole("dialog", {
    name: "Quick component properties",
  });
  await quick.getByRole("spinbutton", { name: "Resistance (Ω)" }).fill("2000");
  await page.keyboard.press("Escape");
  await expect(result).toContainText("R2 9 V / 4.5 mA");
  await page.getByRole("button", { name: "Restore full workstation" }).click();
  const saved = await saveDrawing(page, "edited-voltage-divider");
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  await sheet.click();
  await page.getByRole("button", { name: "Toggle compact canvas" }).click();
  await page.getByRole("button", { name: "Run DC simulation" }).click();
  await expect(result).toContainText("R2 9 V / 4.5 mA");
});

test("parallel DC loads keep independent branch currents through edit and reopen", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#projectTemplate").selectOption("dc-parallel-loads");
  await page.locator("#createProject").click();
  const sheet = page.locator(
    '#projectTree [data-sheet="example-dc-parallel-loads"]',
  );
  await sheet.click();
  await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(11);
  await page.getByRole("button", { name: "Toggle compact canvas" }).click();
  await page.getByRole("button", { name: "Run DC simulation" }).click();
  const result = page.locator("#dcSimulationResult");
  await expect(result).toHaveText(
    "12 V · 18 mA source · R1 12 V / 12 mA · R2 12 V / 6 mA",
  );

  await page
    .locator('[data-object="parallel-r2"] .component-hit-target')
    .dblclick();
  const quick = page.getByRole("dialog", {
    name: "Quick component properties",
  });
  await quick.getByRole("spinbutton", { name: "Resistance (Ω)" }).fill("4000");
  await page.keyboard.press("Escape");
  const expected = "12 V · 15 mA source · R1 12 V / 12 mA · R2 12 V / 3 mA";
  await expect(result).toHaveText(expected);
  await page.getByRole("button", { name: "Restore full workstation" }).click();
  const saved = await saveDrawing(page, "edited-parallel-loads");
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  await sheet.click();
  await page.getByRole("button", { name: "Toggle compact canvas" }).click();
  await page.getByRole("button", { name: "Run DC simulation" }).click();
  await expect(result).toHaveText(expected);
});

test("terminal clicks auto-route and manual bends survive moving both connected parts", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator("#closeLeftPanel").click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const [x, y] of [
    [200, 320],
    [440, 320],
    [640, 440],
  ]) {
    await page.getByRole("button", { name: "Terminal", exact: true }).click();
    await clickAt(x, y);
  }
  const firstPin = await sheetPoint(page, 200, 320);
  await page.mouse.move(firstPin.x, firstPin.y + 10);
  const halo = page.locator("[data-terminal-halo]");
  await expect(halo).toBeVisible();
  expect((await halo.boundingBox())!.width).toBeCloseTo(19.5, 1);
  await page.mouse.click(firstPin.x, firstPin.y + 10);
  await expect(page.locator("[data-wire-draft-preview]")).toHaveCount(1);
  const elbowPoint = await sheetPoint(page, 340, 250);
  await page.mouse.move(elbowPoint.x, elbowPoint.y);
  const draft = page.locator("[data-wire-draft-preview]");
  const horizontal = await draft.getAttribute("d");
  await page.keyboard.press("Space");
  await expect(draft).not.toHaveAttribute("d", horizontal!);
  await page.keyboard.press("Space");
  await expect(draft).toHaveAttribute("d", horizontal!);
  const destination = await sheetPoint(page, 440, 320);
  await page.mouse.move(destination.x, destination.y + 10);
  await expect(halo).toBeVisible();
  await page.mouse.click(destination.x, destination.y + 10);
  await expect(halo).toHaveCount(0);
  await expect(page.locator("[data-wire-draft-preview]")).toHaveCount(0);

  const start = await sheetPoint(page, 440, 320);
  const firstBend = await sheetPoint(page, 480, 240);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(firstBend.x, firstBend.y, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.down("Space");
  await page.mouse.down();
  await page.mouse.move(firstBend.x + 45, firstBend.y + 30);
  await page.mouse.up();
  await page.keyboard.up("Space");
  const pannedBend = await sheetPoint(page, 480, 240);
  expect(Math.abs(pannedBend.x - firstBend.x - 45)).toBeLessThan(1);
  expect(Math.abs(pannedBend.y - firstBend.y - 30)).toBeLessThan(1);
  await expect(page.locator("[data-wire-draft-preview]")).toHaveCount(1);
  await clickAt(560, 400);
  await clickAt(600, 380);
  await clickAt(640, 440);
  await expect(page.locator("[data-wire-draft-preview]")).toHaveCount(0);
  await expect(page.getByLabel("Wire route axis")).toHaveValue("manual");
  const before = await saveDrawing(page, "manual-route-before-move");
  const wires = before.data.objects.filter(
    (o: { kind: string }) => o.kind === "wire",
  );
  expect(wires).toHaveLength(2);
  expect(wires[0].waypoints).toBeUndefined();
  expect(wires[0].attachments.start).toBeTruthy();
  expect(wires[0].attachments.end).toBeTruthy();
  const manual = wires[1];
  expect(manual.attachments.start).toEqual(wires[0].attachments.end);
  expect(manual.attachments.end).toBeTruthy();
  expect(manual.waypoints).toHaveLength(3);
  for (const [index, [x, y]] of [
    [480, 240],
    [560, 400],
    [600, 380],
  ].entries()) {
    expect(Math.abs(manual.waypoints[index].x - x)).toBeLessThan(2);
    expect(Math.abs(manual.waypoints[index].y - y)).toBeLessThan(2);
  }
  await page.getByRole("button", { name: "Snap to Terminals" }).click();
  for (const [x, y] of [
    [440, 320],
    [640, 440],
  ]) {
    const from = await sheetPoint(page, x - 5, y - 3);
    const to = await sheetPoint(page, x + 30, y + 5);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 6 });
    await page.mouse.up();
  }
  const after = await saveDrawing(page, "manual-route-after-move");
  const moved = after.data.objects.find(
    (o: { id: string }) => o.id === manual.id,
  );
  expect(moved.waypoints).toEqual(manual.waypoints);
  expect(moved.attachments).toEqual(manual.attachments);
  expect(moved.x1).toBeGreaterThan(manual.x1);
  expect(moved.x2).toBeGreaterThan(manual.x2);
  for (const [end, coordinate] of [
    ["start", "x1"],
    ["end", "x2"],
  ] as const) {
    const part = after.data.objects.find(
      (o: { id: string }) => o.id === manual.attachments[end].instanceId,
    );
    expect(moved[coordinate]).toBe(part.x);
  }
  await page.screenshot({
    path: test.info().outputPath("terminal-wire-bends.png"),
  });
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(after.path);
  const reopened = await saveDrawing(page, "manual-route-reopened");
  expect(reopened.data.objects).toEqual(after.data.objects);
});

for (const template of ["", ...editorExampleIds]) {
  test(`pick, drop, wire, recolor, reroute and reconnect from the existing canvas [${template || "blank"}]`, async ({
    page,
  }) => {
    test.setTimeout(60000);
    page.setDefaultTimeout(7500);
    await page.goto("/#studio");
    await page.locator('[data-action="new"]').first().click();
    if (template) await page.locator("#projectTemplate").selectOption(template);
    await page.locator("#createProject").click();
    const originals = template
      ? await saveDrawing(page, "example-original")
      : null;
    if (originals) {
      const authoredWires = originals.data.objects.filter(
        (o: { kind: string; attachments?: { start?: object } }) =>
          o.kind === "wire" && o.attachments?.start,
      );
      const originalWire =
        authoredWires.find(
          (o: { attachments: { end?: object } }) => o.attachments.end,
        ) ?? authoredWires[0];
      if (
        ["residential-ground-floor", "emergency-lighting-plan"].includes(
          template,
        )
      ) {
        expect(originalWire).toBeUndefined();
      } else {
        expect(originalWire).toBeTruthy();
      }
      const originalPart = originals.data.objects.find(
        (o: { id: string; kind: string }) =>
          o.kind === "component-instance" &&
          (!originalWire || o.id === originalWire.attachments.start.instanceId),
      );
      expect(originalPart).toBeTruthy();
      await page
        .locator('#projectTree [data-sheet="' + originalPart.sheetId + '"]')
        .click();
      const hit = page.locator(
        '[data-object="' + originalPart.id + '"] .component-hit-target',
      );
      if (await page.locator("#closeLeftPanel").isVisible())
        await page.locator("#closeLeftPanel").click();
      await revealDrawingTarget(hit);
      const bounds = await hit.boundingBox();
      expect(bounds).toBeTruthy();
      await page.mouse.click(
        bounds!.x + bounds!.width / 4,
        bounds!.y + bounds!.height / 4,
      );
      await page.locator('[data-inspector="Properties"]').click();
      const ref = page.locator('[data-component-property="ref"]');
      await expect(ref).toHaveValue(originalPart.ref);
      await ref.fill("EDIT-" + originalPart.ref);
      await ref.press("Tab");
      const x = page.locator('[data-object-coordinate="x"]');
      await x.fill(String(originalPart.x + 7));
      await x.press("Tab");
      const edited = await saveDrawing(page, "example-native-edit");
      expect(
        edited.data.objects.find(
          (o: { id: string }) => o.id === originalPart.id,
        ),
      ).toMatchObject({
        ref: "EDIT-" + originalPart.ref,
        x: originalPart.x + 7,
      });
      if (originalWire) {
        expect(
          edited.data.objects.find(
            (o: { id: string }) => o.id === originalWire.id,
          ),
        ).toMatchObject({
          attachments: originalWire.attachments,
          x1: originalWire.x1 + 7,
        });
      }
      expect(edited.data.crossSheetConnections).toMatchObject(
        originals.data.crossSheetConnections,
      );
    }
    if (!(await page.locator("#projectPanel").isVisible()))
      await page.locator('[data-panel="project"]').click();
    await addSectionSheet(page);
    await page.locator('[data-module="Electrical"]').click();
    await page.getByRole("menuitem", { name: "Symbol Library" }).click();
    const clickAt = async (x: number, y: number) => {
      const point = await sheetPoint(page, x, y);
      await page.mouse.click(point.x, point.y);
    };
    const drag = async (
      from: { x: number; y: number },
      to: { x: number; y: number },
    ) => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 8 });
      await page.mouse.up();
    };
    const labelPart = async (label: string) => {
      await expect(page.locator("#rightPanelTitle")).toHaveText("Properties");
      const field = page.getByLabel("Component label", { exact: true });
      await expect(field).toBeVisible();
      await field.fill(label);
      await field.press("Tab");
      await expect(
        page.locator("#userDrawings .selected-object"),
      ).toContainText(label);
    };
    await page.locator("#symbolSearch").fill("eplan-terminal");
    await page.locator('[data-insert="eplan-terminal"]').click();
    const previewPoint = await sheetPoint(page, 340, 320);
    await page.mouse.move(previewPoint.x, previewPoint.y);
    await expect(page.locator('#drawing [opacity="0.55"]')).toBeVisible();
    await clickAt(340, 320);
    await expect(page.locator("#userDrawings .selected-object")).toHaveCount(1);
    await labelPart("Bench input");
    await page.locator("#symbolSearch").fill("eplan-resistor");
    await page.locator('[data-insert="eplan-resistor"]').click();
    await clickAt(340, 320);
    await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(1);
    await clickAt(540, 320);
    await labelPart("Bench resistor");
    await page.locator("#symbolSearch").fill("eplan-terminal");
    const point = await sheetPoint(page, 760, 440);
    const canvas = page.locator("#drawing");
    const area = (await canvas.boundingBox())!;
    await page.locator('[data-insert="eplan-terminal"]').dragTo(canvas, {
      targetPosition: { x: point.x - area.x, y: point.y - area.y },
    });
    await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(3);
    await labelPart("Bench output");
    if (template === "eng0601") {
      await page.screenshot({
        path: test.info().outputPath("eng0601-component-properties.png"),
      });
    }
    if (template) {
      await expect(page.locator('[data-draw="select"]')).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      const source = await sheetPoint(page, 340, 320);
      const destination = await sheetPoint(page, 480, 320);
      await page.mouse.move(source.x, source.y);
      await page.mouse.down();
      await page.mouse.move(destination.x, destination.y, { steps: 8 });
      await expect(
        page.locator("[data-terminal-wire-preview]"),
      ).toHaveAttribute("d", /M340 320 L480 320/);
      if (template === "eng0601") {
        await page.screenshot({
          path: test.info().outputPath("eng0601-terminal-drag.png"),
        });
      }
      await page.mouse.up();
    } else {
      await page.locator('[data-draw="wire"]').click();
      await clickAt(340, 320);
      await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(
        3,
      );
      await clickAt(480, 320);
    }
    await expect(page.locator("#userDrawings .drawing-object")).toHaveCount(4);
    await page.locator('[data-draw="select"]').click();
    await clickAt(400, 320);
    const color = page.locator(
      'input[type="color"][data-drawing-style="stroke"]',
    );
    await color.fill("#d94024");
    await expect(
      page.locator('#userDrawings [data-layer="connections"]'),
    ).toHaveAttribute("stroke", "#d94024");
    await page
      .getByRole("combobox", { name: "Wire route axis" })
      .selectOption("y");
    const lane = page.getByRole("spinbutton", { name: "Wire lane coordinate" });
    await lane.fill("365");
    await lane.press("Tab");
    const handle = await page
      .locator('[data-wire-end-handle="end"]')
      .boundingBox();
    expect(handle).toBeTruthy();
    await drag(
      { x: handle!.x + handle!.width / 2, y: handle!.y + handle!.height / 2 },
      await sheetPoint(page, 760, 440),
    );
    if (template === "eng0601") {
      await page.screenshot({
        path: test.info().outputPath("eng0601-reconnected-wire.png"),
      });
    }
    const beforeMove = await saveDrawing(page, "workshop-before-move");
    const terminal = beforeMove.data.objects.find(
      (o: { displayName?: string }) => o.displayName === "Bench output",
    );
    const wire = beforeMove.data.objects.find(
      (o: { kind: string; sheetId: string }) =>
        o.kind === "wire" && o.sheetId === terminal.sheetId,
    );
    expect(wire).toMatchObject({
      stroke: "#d94024",
      route: { axis: "y", coordinate: 360 },
      attachments: { end: { instanceId: terminal.id, pinId: "1" } },
    });
    const snapTerminals = page.getByRole("button", {
      name: "Snap to Terminals",
    });
    await snapTerminals.click();
    await clickAt(880, 500);
    await drag(
      await sheetPoint(page, 756, 437),
      await sheetPoint(page, 796, 477),
    );
    await snapTerminals.click();
    const saved = await saveDrawing(page, "workshop-complete");
    const moved = saved.data.objects.find(
      (o: { id: string }) => o.id === terminal.id,
    );
    expect(moved).toMatchObject({ x: 800, y: 480 });
    expect(
      saved.data.objects.find((o: { id: string }) => o.id === wire.id),
    ).toMatchObject({
      x2: moved.x,
      y2: moved.y,
      attachments: wire.attachments,
    });
    await reopenStudio(page);
    await page.locator("#openFile").setInputFiles(saved.path);
    const reopened = await saveDrawing(page, "workshop-reopened");
    expect(reopened.data.objects).toEqual(saved.data.objects);
    expect(reopened.data.crossSheetConnections).toEqual(
      saved.data.crossSheetConnections,
    );
  });
}

test("exports both workshop floor plans and the linked riser after reopening", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#projectTemplate").selectOption("two-floor-workshop");
  await page.locator("#createProject").click();
  const saved = await saveDrawing(page, "workshop-print-source");
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);

  const exportDrawing = async (name: string) => {
    await page.locator("#openCommands").click();
    await page.locator("#commandSearch").fill(name);
    const pending = page.waitForEvent("download");
    await page.locator("#commandList").getByText(name, { exact: true }).click();
    return fs.readFileSync((await (await pending).path())!, "utf8");
  };
  const [ground, upper] = saved.data.sheets;
  for (const [sheet, objectId] of [
    [ground, "workshop-feeder-route"],
    [upper, "studio-room"],
  ]) {
    await page.locator(`#projectTree [data-sheet="${sheet.id}"]`).click();
    const print = await exportDrawing("Export print frame as SVG");
    expect(print).toContain('width="277mm"');
    expect(print).toContain('height="190mm"');
    expect(print).toContain(`data-object="${objectId}"`);
  }
  const riser = await exportDrawing("Export building riser diagram");
  expect(riser).toContain("W-FEED-01");
  expect(riser).toContain("3200 mm vertical");
});

test("auxiliary DIN example reopens linked cabinet bodies and exports their OBJ", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#projectTemplate").selectOption("auxiliary-din-panel");
  await page.locator("#createProject").click();
  const saved = await saveDrawing(page, "auxiliary-panel");
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  await page
    .locator('#projectTree [data-sheet="auxiliary-din-layout"]')
    .click();
  await page.locator("#openCommands").click();
  await page.locator("#commandSearch").fill("Preview panel in 3D");
  await page
    .locator("#commandList")
    .getByText("Preview panel in 3D", { exact: true })
    .click();
  const preview = page.getByRole("img", {
    name: "Linked panel device envelopes",
  });
  await expect(preview.locator("[data-panel-body]")).toHaveCount(3);
  await expect(
    preview.locator('[data-panel-body="aux-body-PS1"] title'),
  ).toContainText("45 × 80 × 100 mm");
  await expect(
    preview.locator('[data-panel-structure="aux-din-support"] title'),
  ).toContainText("330 × 35 × 7.5 mm");
  const pending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export panel OBJ", exact: true })
    .click();
  const obj = fs.readFileSync((await (await pending).path())!, "utf8");
  expect(obj).toMatch(/^o PS1-aux-body-PS1$/m);
  expect(obj).toMatch(/^o din-rail-aux-din-support$/m);
});

test("residential plan exports its assigned loads and scaled walls after reopening", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page
    .locator("#projectTemplate")
    .selectOption("residential-ground-floor");
  await page.locator("#createProject").click();
  const sheet = page.locator(
    '#projectTree [data-sheet="residential-ground-floor"]',
  );
  await sheet.click();
  await expect(page.locator("#userDrawings > [data-object]")).toHaveCount(13);
  await page.locator('#userDrawings > [data-object="residential-EL1"]').click();
  const power = page.locator('[data-component-property="activePowerW"]');
  await power.fill("18");
  await power.press("Tab");
  const saved = await saveDrawing(page, "edited-residential-floor");
  expect(
    saved.data.objects.find(
      (object: { id: string }) => object.id === "residential-EL1",
    ),
  ).toMatchObject({ properties: { activePowerW: 18 } });

  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  await sheet.click();
  const exportFile = async (name: string) => {
    await page.locator("#openCommands").click();
    await page.locator("#commandSearch").fill(name);
    const pending = page.waitForEvent("download");
    await page.locator("#commandList").getByText(name, { exact: true }).click();
    return fs.readFileSync((await (await pending).path())!, "utf8");
  };
  expect(await exportFile("Export floor panel schedule")).toContain(
    '"630","0","0","4"',
  );
  const print = await exportFile("Export print frame as SVG");
  expect(print).toContain('width="277mm"');
  expect(print).toContain('data-object="residential-wall-4"');
});

test("remote sensor continuations navigate both sheets and export all cable core ends", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#projectTemplate").selectOption("remote-sensor-cable");
  await page.locator("#createProject").click();
  const saved = await saveDrawing(page, "remote-sensor-cable");
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  await page
    .locator('#projectTree [data-sheet="remote-sensor-cabinet"]')
    .click();
  const connectors = page.locator(".cross-sheet-connector");
  await expect(connectors).toHaveCount(3);
  await connectors.first().press("Enter");
  await expect(
    page.locator('#userDrawings > [data-object="remote-B1"]'),
  ).toBeVisible();
  await expect(connectors).toHaveCount(3);
  await connectors.first().press("Enter");
  await expect(
    page.locator('#userDrawings > [data-object="remote-x1-1"]'),
  ).toBeVisible();

  await page
    .getByRole("button", { name: "Electrical checks", exact: true })
    .click();
  const pending = page.waitForEvent("download");
  await page
    .getByRole("button", {
      name: "Export cable core register CSV",
      exact: true,
    })
    .click();
  const csv = fs.readFileSync((await (await pending).path())!, "utf8");
  for (const core of ["1", "3", "4"]) {
    expect(csv).toContain(
      `"W1","${core}","A2/000","remote-cabinet-core-${core}"`,
    );
    expect(csv).toContain(
      `"W1","${core}","A2/001","remote-field-core-${core}","Continuation","B1:${core}"`,
    );
  }
});

test("emergency lighting route edits recalculate the saved cable schedule", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page
    .locator("#projectTemplate")
    .selectOption("emergency-lighting-plan");
  await page.locator("#createProject").click();
  const sheet = page.locator(
    '#projectTree [data-sheet="emergency-lighting-floor"]',
  );
  await sheet.click();
  const routePoint = await sheetPoint(page, 4000, 800);
  await page.mouse.click(routePoint.x, routePoint.y);
  await page.locator('[data-inspector="Properties"]').click();
  const points = page.getByLabel("Route points (X, Y mm)");
  await expect(points).toHaveValue("700, 800\n7300, 800\n7300, 1300");
  await points.fill("600, 800\n7300, 800\n7300, 1300");
  await points.press("Tab");
  const saved = await saveDrawing(page, "emergency-lighting-route");
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  await sheet.click();
  await page.locator("#openCommands").click();
  await page.locator("#commandSearch").fill("Export floor cable schedule");
  const pending = page.waitForEvent("download");
  await page
    .locator("#commandList")
    .getByText("Export floor cable schedule", { exact: true })
    .click();
  const csv = fs.readFileSync((await (await pending).path())!, "utf8");
  expect(csv).toContain('"DB1","Emergency lighting","7200","","7200"');
});

test("drafts across the full viewport with a signed, pointer-centered camera", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1750, height: 700 });
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator("#closeLeftPanel").click();
  const drawing = page.locator("#drawing");
  const stage = page.locator("#canvasStage");
  const footer = page.locator(".canvas-status");
  await expect
    .poll(async () => {
      const area = (await stage.boundingBox())!,
        status = (await footer.boundingBox())!;
      return (
        status.y >= area.y && status.y + status.height <= area.y + area.height
      );
    })
    .toBe(true);
  await expect
    .poll(async () => {
      const canvas = await drawing.boundingBox();
      const available = await stage.boundingBox();
      return (
        Math.abs(canvas!.width - available!.width) +
        Math.abs(canvas!.height - available!.height)
      );
    })
    .toBeLessThan(2);

  const start = await sheetPoint(page, -65, 250);
  const end = await sheetPoint(page, -25, 320);
  const box = (await drawing.boundingBox())!;
  expect(start.x).toBeGreaterThan(box.x);
  await page.locator('[data-draw="line"]').click();
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
  const line = page.locator("#userDrawings [data-object]");
  await expect(line).toHaveCount(1);
  const geometry = await line.innerHTML();

  const anchor = await sheetPoint(page, 200, 300);
  await page.mouse.move(anchor.x, anchor.y);
  await page.mouse.wheel(0, -200);
  await expect(page.locator("#zoomValue")).not.toHaveText("100%");
  const zoomed = await sheetPoint(page, 200, 300);
  expect(Math.abs(zoomed.x - anchor.x)).toBeLessThan(0.5);
  expect(Math.abs(zoomed.y - anchor.y)).toBeLessThan(0.5);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(anchor.x + 85, anchor.y + 45);
  await page.mouse.up({ button: "middle" });
  const panned = await sheetPoint(page, 200, 300);
  expect(Math.abs(panned.x - zoomed.x - 85)).toBeLessThan(0.5);
  expect(Math.abs(panned.y - zoomed.y - 45)).toBeLessThan(0.5);

  await page.setViewportSize({ width: 1250, height: 900 });
  await expect
    .poll(async () =>
      drawing.evaluate((svg: SVGSVGElement) => {
        const view = svg.viewBox.baseVal;
        return Math.abs(
          view.width / view.height - svg.clientWidth / svg.clientHeight,
        );
      }),
    )
    .toBeLessThan(0.001);
  expect(await line.innerHTML()).toBe(geometry);
});

test("free drafting sheets save their print-frame visibility independently", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await page.locator('[data-project-section="A2"]').click();
  await page.locator("#newSheet").click();
  await page.getByRole("button", { name: "Free drafting" }).click();
  await page.locator("#projectTree [data-generated-sheet]").click();
  const frame = page.locator("#customSheetFrame");
  await expect(frame).toBeHidden();
  await page.locator('[data-inspector="Properties"]').click();
  const setting = page.getByRole("checkbox", { name: "Show print frame" });
  await expect(setting).not.toBeChecked();
  await setting.check();
  await expect(frame).toBeVisible();
  await setting.uncheck();
  await expect(frame).toBeHidden();
  const saved = await saveDrawing(page, "free-drafting-frame");
  expect(saved.data.sheets[0].showPrintFrame).toBe(false);
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(frame).toBeHidden();
});

test("component placement accounts for the rendered PLC reference label", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  const plc = page.locator('[data-insert-tool="plc"]');
  const components = page.locator("#userDrawings .drawing-object");
  await plc.click();
  const first = await sheetPoint(page, 500, 240);
  await page.mouse.click(first.x, first.y);
  await expect(components).toHaveCount(1);
  await plc.click();
  const close = await sheetPoint(page, 500, 535);
  await page.mouse.click(close.x, close.y);
  await expect(components).toHaveCount(1);
  const preview = page.locator("[data-component-placement-preview]");
  await expect(preview).toHaveAttribute("stroke", "#b91c1c");
  await expect(preview).toContainText("A2");
  const clear = await sheetPoint(page, 1100, 565);
  await page.mouse.click(clear.x, clear.y);
  await expect(components).toHaveCount(2);
  await expect(components.last()).toContainText("A2");
});

test("fit drawing centers signed geometry and the origin command centers zero", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1750, height: 700 });
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator("#closeLeftPanel").click();
  await page.locator('[data-draw="line"]').click();
  await revealSheetPoints(page, [
    { x: -100, y: 180 },
    { x: -20, y: 260 },
  ]);
  const a = await sheetPoint(page, -100, 180);
  const b = await sheetPoint(page, -20, 260);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y);
  await page.mouse.up();
  await page.locator('[data-action="fit"]').first().click();
  const canvas = (await page.locator("#drawing").boundingBox())!;
  const middle = await sheetPoint(page, -60, 220);
  expect(Math.abs(middle.x - canvas.x - canvas.width / 2)).toBeLessThan(8);
  expect(Math.abs(middle.y - canvas.y - canvas.height / 2)).toBeLessThan(8);
  await page.keyboard.press("Control+k");
  await page.locator("#commandSearch").fill("Go to drawing origin");
  await page.locator("#commandSearch").press("Enter");
  const origin = await sheetPoint(page, 0, 0);
  expect(Math.abs(origin.x - canvas.x - canvas.width / 2)).toBeLessThan(1);
  expect(Math.abs(origin.y - canvas.y - canvas.height / 2)).toBeLessThan(1);
});

test("physical grid, cursor units and snap spacing persist independently", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page, "A3");
  await page.locator('[data-inspector="Properties"]').click();
  const minor = page.getByLabel("Minor grid", { exact: true });
  const major = page.getByLabel("Major grid", { exact: true });
  const snap = page.getByLabel("Snap interval", { exact: true });
  await expect(minor).toHaveValue("2.5");
  await expect(major).toHaveValue("10");
  await snap.fill("12.7");
  await snap.press("Tab");
  await page.getByLabel("Display units").selectOption("in");
  await expect(snap).toHaveValue("0.5");
  await expect(minor).toHaveValue("0.098425197");
  await page.locator('[data-draw="line"]').click();
  await page.locator("#closeLeftPanel").click();
  const start = await sheetPoint(page, 131, 205);
  const end = await sheetPoint(page, 258, 260);
  await page.mouse.move(start.x, start.y);
  await expect(page.locator("#coordinates")).toContainText("5.000");
  await expect(page.locator("#coordinates")).toContainText("in · snap");
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
  const saved = await saveDrawing(page, "physical-grid-units");
  expect(saved.data.sheets[0].drafting).toEqual({
    units: "in",
    minor: 2.5,
    major: 10,
    snap: 12.7,
  });
  expect(saved.data.objects[0].x).toBeCloseTo(127);
  await page.locator('[data-draw="select"]').click();
  const midpoint = await sheetPoint(page, 190.5, 228.6);
  await page.mouse.click(midpoint.x, midpoint.y);
  const coordinate = page.getByLabel("X (in)", { exact: true });
  await expect(coordinate).toHaveValue("5");
  await coordinate.fill("6");
  await coordinate.press("Tab");
  const moved = await saveDrawing(page, "inch-position");
  expect(moved.data.objects[0].x).toBeCloseTo(152.4);
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(page.locator("#userDrawings [data-object]")).toHaveCount(1);
});

test("rulers create saved guides with exact coordinates, visibility and locking", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1550, height: 850 });
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  const horizontalRuler = page.getByLabel("Horizontal ruler");
  const top = (await horizontalRuler.boundingBox())!;
  const drop = await sheetPoint(page, 1100, 275);
  await page.mouse.move(drop.x, top.y + 10);
  await page.mouse.down();
  await page.mouse.move(drop.x, drop.y, { steps: 5 });
  await page.mouse.up();
  const guides = page.locator("#editorGuides [data-drafting-guide]");
  await expect(guides).toHaveCount(1);
  expect(Number(await guides.first().getAttribute("y1"))).toBeCloseTo(275, 0);
  await page.locator('[data-inspector="Properties"]').click();
  await page.getByText("Rulers and guides", { exact: true }).click();
  await page.getByRole("button", { name: "Add vertical guide" }).click();
  const vertical = page.getByLabel("Vertical guide 2");
  await vertical.fill("-125");
  await vertical.press("Tab");
  await expect(guides.last()).toHaveAttribute("x1", "-125");
  const row = page.locator("[data-guide-id]").last();
  await row.getByLabel("Lock").check();
  await expect(vertical).toBeDisabled();
  await row.getByLabel("Hide").check();
  await expect(guides).toHaveCount(1);
  const saved = await saveDrawing(page, "drafting-guides");
  expect(saved.data.sheets[0].guides[1]).toMatchObject({
    axis: "x",
    position: -125,
    locked: true,
    hidden: true,
  });
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(guides).toHaveCount(1);
});

test("SVG and PNG keep off-frame geometry and PDF honors physical paper size", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1750, height: 700 });
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator("#closeLeftPanel").click();
  await page.locator('[data-draw="line"]').click();
  await revealSheetPoints(page, [
    { x: -100, y: 200 },
    { x: -20, y: 280 },
  ]);
  const start = await sheetPoint(page, -100, 200);
  const end = await sheetPoint(page, -20, 280);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
  const insideA = await sheetPoint(page, 260, 240);
  const insideB = await sheetPoint(page, 700, 480);
  await page.mouse.move(insideA.x, insideA.y);
  await page.mouse.down();
  await page.mouse.move(insideB.x, insideB.y);
  await page.mouse.up();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export drawing as SVG" }).click();
  const svgFile = await download;
  const svgPath = test.info().outputPath("off-frame.svg");
  await svgFile.saveAs(svgPath);
  const svg = fs.readFileSync(svgPath, "utf8");
  expect(svg).toContain('d="M-100 200L-20 280"');
  expect(svg).not.toContain('id="editorGuides"');
  expect(svg).not.toContain('id="viewportGrid"');
  expect(svg).toContain('d="M260 240L700 480"');
  await page.keyboard.press("Control+k");
  await page.locator("#commandSearch").fill("Export complete drawing as PNG");
  const pngPending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export complete drawing as PNG" })
    .click();
  const png = await pngPending;
  expect(png.suggestedFilename()).toMatch(/-drawing\.png$/);
  const image = fs.readFileSync(await png.path());
  expect(image.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  const [, , , viewWidth, viewHeight] = svg.match(
    /viewBox="([^ ]+) ([^ ]+) ([^ ]+) ([^"]+)"/,
  )!;
  const pixels = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    const { width, height } = canvas;
    const ink = (x: number, w: number) => {
      const rgba = ctx.getImageData(x, 0, w, height).data;
      return rgba.reduce(
        (count, value, index) => count + Number(index % 4 === 3 && value > 100),
        0,
      );
    };
    return {
      width,
      height,
      leftInk: ink(0, Math.floor(width / 8)),
      rightInk: ink(Math.floor(width / 2), Math.floor(width / 2)),
      cornerAlpha: ctx.getImageData(0, 0, 1, 1).data[3],
    };
  }, image.toString("base64"));
  expect(pixels.width).toBe(Math.round(Number(viewWidth) * 2));
  expect(pixels.height).toBe(Math.round(Number(viewHeight) * 2));
  expect(pixels.leftInk).toBeGreaterThan(10);
  expect(pixels.rightInk).toBeGreaterThan(10);
  expect(pixels.cornerAlpha).toBe(0);
  await page.keyboard.press("Control+k");
  await page.locator("#commandSearch").fill("Export drawing geometry as DXF");
  const dxfPending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export drawing geometry as DXF" })
    .click();
  const dxf = await dxfPending;
  const parsedDxf = new DxfParser().parseSync(
    fs.readFileSync(await dxf.path(), "utf8"),
  )!;
  expect(dxf.suggestedFilename()).toMatch(/-drawing\.dxf$/);
  expect(parsedDxf.header.$INSUNITS).toBe(0);
  expect(parsedDxf.entities).toHaveLength(2);
  expect(parsedDxf.entities[0]).toMatchObject({
    type: "LINE",
    layer: "annotations",
    vertices: [
      { x: -100, y: -200 },
      { x: -20, y: -280 },
    ],
  });
  await page.locator('[data-draw="select"]').click();
  const selected = await sheetPoint(page, -60, 240);
  await page.mouse.click(selected.x, selected.y);
  await expect(page.locator("#userDrawings .selected-object")).toHaveCount(1);
  await page.keyboard.press("Control+k");
  await page.locator("#commandSearch").fill("Export selection as SVG");
  const selectedDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export selection as SVG" }).click();
  const selectionFile = await selectedDownload;
  const selectionPath = test.info().outputPath("selected-vector.svg");
  await selectionFile.saveAs(selectionPath);
  const selection = fs.readFileSync(selectionPath, "utf8");
  expect(selection).toContain('d="M-100 200L-20 280"');
  expect(selection).not.toContain('d="M260 240L700 480"');
  expect(selection).not.toContain('id="customSheetFrame"');
  if (!(await page.locator("#closeRightPanel").isVisible()))
    await page.locator('[data-inspector="Properties"]').click();
  await page.getByText("Print layout", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Paper format", exact: true })
    .selectOption("A4");
  await page
    .getByRole("combobox", { name: "Orientation", exact: true })
    .selectOption("portrait");
  const margin = page.getByLabel("Page margin (mm)", { exact: true });
  await margin.fill("12");
  await margin.press("Tab");
  await page.getByRole("checkbox", { name: "Show print frame" }).check();
  const saved = await saveDrawing(page, "a4-print-layout");
  expect(saved.data.sheets[0].paper).toMatchObject({
    format: "A4",
    orientation: "portrait",
    margin: 12,
  });
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(page.locator("#paperBoundary")).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.locator("#commandSearch").fill("Export print frame as SVG");
  const clipping = page.waitForEvent("dialog").then(async (dialog) => {
    const message = dialog.message();
    await dialog.dismiss();
    return message;
  });
  await page.getByRole("button", { name: "Export print frame as SVG" }).click();
  expect(await clipping).toMatch(/clips some visible drawing geometry/);
  const pdf = await page.pdf({
    path: test.info().outputPath("a4-print-layout.pdf"),
    preferCSSPageSize: true,
  });
  const text = pdf.toString("latin1");
  const pageBox = text.match(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/);
  expect(pageBox).not.toBeNull();
  expect(Math.abs(Number(pageBox![1]) - (210 * 72) / 25.4)).toBeLessThan(2);
  expect(Math.abs(Number(pageBox![2]) - (297 * 72) / 25.4)).toBeLessThan(2);
  expect(text.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
});

test("drag redraws connected geometry only and can return exactly to its origin", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await addSectionSheet(page);
  await page.locator('[data-panel="symbols"]').click();
  await page.locator("#symbolSearch").fill("eplan-resistor");
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  for (const x of [340, 620, 900]) {
    await page.locator('[data-insert="eplan-resistor"]').click();
    await clickAt(x, 320);
  }
  await clickAlignedTerminal(page, 0, "2");
  await clickAlignedTerminal(page, 1, "1");
  const parts = page.locator("#userDrawings g[data-object]");
  const first = parts.first();
  const third = parts.last();
  const wire = page.locator('#userDrawings path[data-layer="connections"]');
  const original = await first.getAttribute("transform");
  const route = await wire.getAttribute("d");
  const start = await sheetPoint(page, 340, 320);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  const untouched = (await third.elementHandle())!;
  await page.mouse.move(start.x + 65, start.y + 35, { steps: 6 });
  await expect(first).not.toHaveAttribute("transform", original!);
  await expect(wire).not.toHaveAttribute("d", route!);
  expect(await untouched.evaluate((element) => element.isConnected)).toBe(true);
  await page.mouse.move(start.x, start.y, { steps: 6 });
  await page.mouse.up();
  await expect(first).toHaveAttribute("transform", original!);
  await expect(wire).toHaveAttribute("d", route!);
});

test("building floor sheets keep editable identities and physical units on reopen", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#newProjectName").fill("Workshop");
  await page.locator("#createProject").click();
  await page.locator('[data-project-section="A2"]').click();
  await page.locator("#newSheet").click();
  await page.getByRole("button", { name: "Building floor plan" }).click();
  await page.locator("#projectTree [data-generated-sheet]").click();
  await page.locator('[data-inspector="Properties"]').click();
  const building = page.getByRole("textbox", { name: "Building name" });
  const level = page.getByRole("textbox", { name: "Floor level" });
  await expect(building).toHaveValue("Workshop");
  await expect(level).toHaveValue("Ground floor");
  await building.fill("East workshop");
  await building.press("Tab");
  await level.fill("Mezzanine");
  await level.press("Tab");
  await expect(page.locator("#customSheetFrame")).toBeHidden();
  const saved = await saveDrawing(page, "building-floor-plan");
  expect(saved.data.sheets[0]).toMatchObject({
    floorPlan: { building: "East workshop", level: "Mezzanine" },
    drafting: { units: "mm" },
    showPrintFrame: false,
  });
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(building).toHaveValue("East workshop");
  await expect(level).toHaveValue("Mezzanine");
});

test("floor plan walls persist physical thickness and hosted openings", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await page.locator('[data-project-section="A2"]').click();
  await page.locator("#newSheet").click();
  await page.getByRole("button", { name: "Building floor plan" }).click();
  await page.locator("#projectTree [data-generated-sheet]").click();
  await page.locator("#closeLeftPanel").click();
  await page.keyboard.press("Control+k");
  const search = page.locator("#commandSearch");
  await search.fill("Draw wall");
  await search.press("Enter");
  const start = await sheetPoint(page, 200, 330);
  const end = await sheetPoint(page, 700, 330);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
  const thickness = page.getByRole("spinbutton", {
    name: "Wall thickness (mm)",
  });
  await expect(thickness).toHaveValue("150");
  await thickness.fill("240");
  await thickness.press("Tab");
  const wall = page.locator("#userDrawings [data-object]");
  const renderedThickness = () =>
    wall.evaluate((element: SVGGraphicsElement) => element.getBBox().height);
  await expect.poll(renderedThickness).toBe(240);
  const saved = await saveDrawing(page, "floor-plan-wall");
  expect(saved.data.objects[0]).toMatchObject({
    kind: "line",
    wallThickness: 240,
    sheetId: saved.data.sheets[0].id,
  });
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect.poll(renderedThickness).toBe(240);
  if (await page.locator("#closeLeftPanel").isVisible())
    await page.locator("#closeLeftPanel").click();
  const wallStart = await sheetPoint(page, 220, 330);
  await page.mouse.click(wallStart.x, wallStart.y);
  await page.getByRole("button", { name: "Add door", exact: true }).click();
  const doorWidth = page.getByRole("spinbutton", { name: "Door 1 width (mm)" });
  await doorWidth.fill("100");
  await doorWidth.press("Tab");
  await doorWidth.fill("900");
  await doorWidth.press("Tab");
  await expect(doorWidth).toHaveValue("100");
  await page.getByRole("button", { name: "Add window", exact: true }).click();
  await expect(wall.locator('[data-wall-opening="door"]')).toHaveCount(1);
  await expect(wall.locator('[data-wall-opening="window"]')).toHaveCount(1);
  const outline = await wall.locator("path").first().getAttribute("d");
  expect(outline?.match(/Z/g)).toHaveLength(3);
  const withOpenings = await saveDrawing(page, "floor-plan-openings");
  expect(withOpenings.data.objects[0].wallOpenings).toHaveLength(2);
  await page.locator("#openFile").setInputFiles(withOpenings.path);
  await expect(wall.locator("[data-wall-opening]")).toHaveCount(2);
});

test("room outlines have editable physical dimensions and reopen on their floor", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await page.locator('[data-project-section="A2"]').click();
  await page.locator("#newSheet").click();
  await page.getByRole("button", { name: "Building floor plan" }).click();
  await page.locator("#projectTree [data-generated-sheet]").click();
  await page.locator("#closeLeftPanel").click();
  await page.keyboard.press("Control+k");
  const search = page.locator("#commandSearch");
  await search.fill("Draw room outline");
  await search.press("Enter");
  const start = await sheetPoint(page, 200, 200);
  const end = await sheetPoint(page, 600, 450);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
  const name = page.getByRole("textbox", { name: "Room name" });
  const width = page.getByRole("spinbutton", { name: "Room width (mm)" });
  const length = page.getByRole("spinbutton", { name: "Room length (mm)" });
  await name.fill("Workshop");
  await name.press("Tab");
  await width.fill("4000");
  await width.press("Tab");
  await length.fill("3000");
  await length.press("Tab");
  await expect(page.getByText("12 m²", { exact: true })).toBeVisible();
  const saved = await saveDrawing(page, "measured-room");
  const room = saved.data.objects[0];
  expect(room.roomName).toBe("Workshop");
  expect(room.sheetId).toBe(saved.data.sheets[0].id);
  expect(Math.abs(room.x2 - room.x)).toBe(4000);
  expect(Math.abs(room.y2 - room.y)).toBe(3000);
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(page.locator("#userDrawings [data-object]")).toContainText(
    "Workshop",
  );
});

test("floor zones preserve their type and editable boundary on reopen", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await page.locator('[data-project-section="A2"]').click();
  await page.locator("#newSheet").click();
  await page.getByRole("button", { name: "Building floor plan" }).click();
  await page.locator("#projectTree [data-generated-sheet]").click();
  await page.locator("#closeLeftPanel").click();
  for (const [index, kind] of ["electrical", "distribution"].entries()) {
    await page.keyboard.press("Control+k");
    const search = page.locator("#commandSearch");
    await search.fill("Draw " + kind + " zone");
    await search.press("Enter");
    const start = await sheetPoint(page, 200, 200 + index * 250);
    const end = await sheetPoint(page, 600, 400 + index * 250);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y);
    await page.mouse.up();
    const name = page.getByRole("textbox", { name: "Zone name" });
    await name.fill(kind + " services");
    await name.press("Tab");
    const width = page.getByRole("spinbutton", { name: "Zone width (mm)" });
    await width.fill("550");
    await width.press("Tab");
    await page.locator("#closeRightPanel").click();
  }
  await page.locator("#openCommands").click();
  await page.locator("#commandSearch").fill("Draw electrical zone polygon");
  await page
    .locator("#commandList")
    .getByText("Draw electrical zone polygon", { exact: true })
    .click();
  for (const [x, y] of [
    [650, 200],
    [950, 200],
    [950, 300],
    [800, 300],
    [800, 400],
    [650, 400],
  ]) {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  }
  await page.keyboard.press("Enter");
  await expect(page.getByText("0.045 m²", { exact: true })).toBeVisible();
  const corners = page.getByRole("textbox", { name: "Zone corners (X, Y mm)" });
  await corners.fill(
    "650, 200\n1000, 200\n1000, 300\n800, 300\n800, 400\n650, 400",
  );
  await corners.press("Tab");
  await expect(page.getByText("0.05 m²", { exact: true })).toBeVisible();
  const saved = await saveDrawing(page, "floor-zones");
  expect(
    saved.data.objects.map(
      (object: { floorZone: unknown }) => object.floorZone,
    ),
  ).toEqual([
    { kind: "electrical", name: "electrical services" },
    { kind: "distribution", name: "distribution services" },
    { kind: "electrical", name: "Electrical zone 2" },
  ]);
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(page.locator("#statusText")).toContainText(
    "Project floor-zones.adigun.json opened.",
  );
  const zones = page.locator("#userDrawings [data-object]");
  await expect(zones).toHaveCount(3);
  await expect(zones.nth(1)).toContainText("distribution services");
  await expect(zones.nth(1).locator("rect")).toHaveAttribute("width", "550");
  await expect(zones.nth(2).locator("path")).toHaveAttribute(
    "d",
    "M650 200 L1000 200 L1000 300 L800 300 L800 400 L650 400 Z",
  );
});

test("floor plan dimensions measure endpoints and save their offset", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await page.locator('[data-project-section="A2"]').click();
  await page.locator("#newSheet").click();
  await page.getByRole("button", { name: "Building floor plan" }).click();
  await page.locator("#projectTree [data-generated-sheet]").click();
  await page.locator("#closeLeftPanel").click();
  await page.keyboard.press("Control+k");
  const search = page.locator("#commandSearch");
  await search.fill("Draw dimension line");
  await search.press("Enter");
  const start = await sheetPoint(page, 200, 250);
  const end = await sheetPoint(page, 600, 550);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
  const dimension = page.locator("#userDrawings [data-object]");
  await expect(dimension).toHaveText("500 mm");
  const offset = page.getByRole("spinbutton", {
    name: "Dimension offset (mm)",
  });
  await offset.fill("-120");
  await offset.press("Tab");
  const saved = await saveDrawing(page, "floor-plan-dimension");
  expect(saved.data.objects[0]).toMatchObject({
    dimensionOffset: -120,
    x1: 200,
    y1: 250,
    x2: 600,
    y2: 550,
  });
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(dimension).toHaveText("500 mm");
});

test("floor print frame preserves a physical scale at distant model coordinates", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await page.locator('[data-project-section="A2"]').click();
  await page.locator("#newSheet").click();
  await page.getByRole("button", { name: "Building floor plan" }).click();
  await page.locator("#projectTree [data-generated-sheet]").click();
  await page.locator("#floorPlanImportFile").setInputFiles({
    name: "distant-plan.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="60000mm" height="20000mm" viewBox="0 0 60000 20000"><line x1="45000" y1="10000" x2="55000" y2="10000"/></svg>',
    ),
  });
  await expect(page.locator("#statusText")).toContainText(
    "Imported 1 floor objects",
  );
  await page.locator('[data-inspector="Properties"]').click();
  await page.getByRole("checkbox", { name: "Show print frame" }).check();
  await page.getByText("Print layout", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Paper format", exact: true })
    .selectOption("A4");
  for (const [label, value] of [
    ["Scale 1:n (0 fits frame)", "100"],
    ["Print centre X (mm)", "50000"],
    ["Print centre Y (mm)", "10000"],
  ]) {
    const field = page.getByLabel(label, { exact: true });
    await field.fill(value);
    await field.press("Tab");
  }
  const saved = await saveDrawing(page, "scaled-floor-print");
  expect(saved.data.sheets[0].paper).toMatchObject({
    centerX: 50000,
    centerY: 10000,
    scale: 100,
  });
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(page.locator("#statusText")).toContainText(
    "Project scaled-floor-print.adigun.json opened.",
  );
  await expect(page.locator("#paperBoundary")).toHaveAttribute("x", "36150");
  const pending = page.waitForEvent("download", { timeout: 10000 });
  await page.keyboard.press("Control+k");
  await page.locator("#commandSearch").fill("Export print frame as SVG");
  await page.locator("#commandSearch").press("Enter");
  const download = await pending;
  const svg = fs.readFileSync((await download.path())!, "utf8");
  expect(svg).toContain('viewBox="36150 500 27700 19000"');
  expect(svg).toContain('width="277mm"');
  expect(svg).toContain('height="190mm"');
  expect(svg).toContain('data-object="' + saved.data.objects[0].id + '"');
  const [start, end] = saved.data.objects[0].points;
  expect(((end.x - start.x) * 277) / 27700).toBeCloseTo(100);
});

test("floor plan imports scaled SVG and DXF as native geometry", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await page.locator('[data-project-section="A2"]').click();
  await page.locator("#newSheet").click();
  await page.getByRole("button", { name: "Building floor plan" }).click();
  await page.locator("#projectTree [data-generated-sheet]").click();
  const input = page.locator("#floorPlanImportFile");
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="800mm" height="400mm" viewBox="0 0 400 200"><g id="Walls"><rect id="outline" x="30" y="40" width="150" height="70"/><circle id="unsupported" r="8"/></g></svg>';
  const pending = page.waitForEvent("filechooser");
  await page.keyboard.press("Control+k");
  await page.locator("#commandSearch").fill("Import SVG or DXF floor plan");
  await page.locator("#commandSearch").press("Enter");
  const chooser = await pending;
  await chooser.setFiles({
    name: "plan.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(svg),
  });
  await expect(page.locator("#inspectorContent")).toContainText("unsupported");
  await expect(
    page.locator('#userDrawings [data-layer="architecture"]'),
  ).toHaveCount(1);
  const dxf = [
    "0",
    "SECTION",
    "2",
    "HEADER",
    "9",
    "$INSUNITS",
    "70",
    "5",
    "0",
    "ENDSEC",
    "0",
    "SECTION",
    "2",
    "ENTITIES",
    "0",
    "LINE",
    "8",
    "Survey",
    "10",
    "40",
    "20",
    "-30",
    "11",
    "55",
    "21",
    "-35",
    "0",
    "ENDSEC",
    "0",
    "EOF",
  ].join("\n");
  await input.setInputFiles({
    name: "plan.dxf",
    mimeType: "application/dxf",
    buffer: Buffer.from(dxf),
  });
  await expect(page.locator("#inspectorContent")).toContainText("plan.dxf");
  const saved = await saveDrawing(page, "imported-floor");
  const [outline, line] = saved.data.objects;
  expect(outline.planImport).toMatchObject({
    layer: "Walls",
    element: "outline",
    closed: true,
  });
  expect(outline.points[0].x).toBeCloseTo(60);
  expect(outline.points[0].y).toBeCloseTo(80);
  expect(line.planImport).toMatchObject({ layer: "Survey", closed: false });
  expect(line.points).toEqual([
    { x: 400, y: 300 },
    { x: 550, y: 350 },
  ]);
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(page.locator("#statusText")).toContainText(
    "Project imported-floor.adigun.json opened.",
  );
  await expect(
    page.locator('#userDrawings [data-object="' + outline.id + '"]'),
  ).toHaveAttribute("d", / Z$/);
  await revealSheetPoints(page, [{ x: 180, y: 80 }]);
  const outlinePoint = await sheetPoint(page, 180, 80);
  await page.mouse.click(outlinePoint.x, outlinePoint.y);
  const coordinate = page.locator(
    '#selectionDetails [data-object-coordinate="x"]',
  );
  await coordinate.fill("100");
  await coordinate.press("Tab");
  const moved = await saveDrawing(page, "imported-floor-moved");
  expect(moved.data.objects[0].points[0].x).toBeCloseTo(100);
  await page
    .getByRole("complementary", { name: "Inspector tools" })
    .getByRole("button", { name: "Layers and visibility" })
    .click();
  await page.getByRole("checkbox", { name: "Source layer · Survey" }).uncheck();
  await expect(
    page.locator('#userDrawings [data-object="' + line.id + '"]'),
  ).toBeHidden();
  await expect(
    page.locator('#userDrawings [data-object="' + outline.id + '"]'),
  ).toBeVisible();
  const unitlessDxf = dxf.replace("$INSUNITS\n70\n5", "$INSUNITS\n70\n0");
  const manualDxf = {
    name: "manual.dxf",
    mimeType: "application/dxf",
    buffer: Buffer.from(unitlessDxf),
  };
  await input.setInputFiles(manualDxf);
  await expect(page.locator("#statusText")).toContainText("Enter Import scale");
  await page
    .getByRole("complementary", { name: "Inspector tools" })
    .getByRole("button", { name: "Properties", exact: true })
    .click();
  const scale = page.getByRole("spinbutton", {
    name: "Import scale (mm per source unit)",
  });
  await scale.fill("0");
  await scale.press("Tab");
  await expect(scale).toHaveValue("");
  await scale.fill("2.5");
  await scale.press("Tab");
  await input.setInputFiles(manualDxf);
  await expect(page.locator("#inspectorContent")).toContainText("manual.dxf");
  await input.setInputFiles({
    name: "manual.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><line x1="80" y1="140" x2="120" y2="140"/></svg>',
    ),
  });
  await expect(page.locator("#inspectorContent")).toContainText("manual.svg");
  const calibrated = await saveDrawing(page, "calibrated-floor");
  expect(calibrated.data.sheets[0].floorPlan.importMmPerUnit).toBe(2.5);
  expect(
    calibrated.data.objects
      .slice(-2)
      .map(
        (object: {
          points: object;
          planImport: { overrideMmPerUnit: number };
        }) => [object.points, object.planImport.overrideMmPerUnit],
      ),
  ).toEqual([
    [
      [
        { x: 100, y: 75 },
        { x: 137.5, y: 87.5 },
      ],
      2.5,
    ],
    [
      [
        { x: 200, y: 350 },
        { x: 300, y: 350 },
      ],
      2.5,
    ],
  ]);
  await page.locator("#openFile").setInputFiles(calibrated.path);
  await expect(page.locator("#statusText")).toContainText(
    "Project calibrated-floor.adigun.json opened.",
  );
  await page
    .getByRole("complementary", { name: "Inspector tools" })
    .getByRole("button", { name: "Properties", exact: true })
    .click();
  await expect(scale).toHaveValue("2.5");
  await scale.fill("");
  await scale.press("Tab");
  const automatic = await saveDrawing(page, "automatic-floor-scale");
  expect(automatic.data.sheets[0].floorPlan.importMmPerUnit).toBeUndefined();
  expect(automatic.data.objects).toEqual(calibrated.data.objects);
});

test("floor plan specialty devices expose independent native terminals", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await page.locator('[data-project-section="A2"]').click();
  await page.locator("#newSheet").click();
  await page.getByRole("button", { name: "Building floor plan" }).click();
  await page.locator("#projectTree [data-generated-sheet]").click();
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  const parts = [
    ["building-emergency-luminaire", 220, 220],
    ["building-fire-alarm-loop-interface", 500, 220],
    ["building-data-outlet-8p8c-shielded", 500, 530],
    ["building-wall-switch", 220, 530],
  ] as const;
  for (const [id, x, y] of parts) {
    await page.locator("#symbolSearch").fill(id);
    await page.locator('[data-insert="' + id + '"]').click();
    await clickAt(x, y);
    await expect(page.locator("#statusText")).toContainText(
      "placed on the floor plan.",
    );
  }
  await page.locator("#closeLeftPanel").click();
  await clickAt(180, 300);
  await expect(page.locator("[data-wire-draft-preview]")).toHaveCount(1);
  await clickAt(240, 610);
  await expect(page.locator("[data-wire-draft-preview]")).toHaveCount(0);
  const saved = await saveDrawing(page, "floor-specialty-devices");
  const [emergency, fire, data, wallSwitch, wire] = saved.data.objects;
  expect([
    emergency.componentId,
    fire.componentId,
    data.componentId,
    wallSwitch.componentId,
  ]).toEqual(parts.map(([id]) => id));
  expect(wire.attachments).toEqual({
    start: { instanceId: emergency.id, pinId: "L" },
    end: { instanceId: wallSwitch.id, pinId: "LOAD" },
  });
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(page.locator("#statusText")).toContainText(
    "Project floor-specialty-devices.adigun.json opened.",
  );
  const reopened = await saveDrawing(page, "floor-specialty-reopened");
  expect(reopened.data.objects).toEqual(saved.data.objects);
  await page.keyboard.press("Control+k");
  await page.locator("#commandSearch").fill("Draw room outline");
  await page.locator("#commandSearch").press("Enter");
  const start = await sheetPoint(page, 360, 220);
  const end = await sheetPoint(page, 600, 400);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
  const architecture = page.locator(
    '#userDrawings [data-layer="architecture"]',
  );
  const electricalWire = page.locator(
    '#userDrawings [data-object="' + wire.id + '"]',
  );
  const electricalDevice = page.locator(
    '#userDrawings [data-object="' + emergency.id + '"]',
  );
  await expect(architecture).toBeVisible();
  await page
    .getByRole("complementary", { name: "Inspector tools" })
    .getByRole("button", { name: "Layers and visibility" })
    .click();
  const visible = page.getByRole("checkbox", { name: "Architecture" });
  await visible.uncheck();
  await expect(architecture).toBeHidden();
  await expect(electricalWire).toBeVisible();
  await expect(electricalDevice).toBeVisible();
  await visible.check();
  await expect(architecture).toBeVisible();
});

test("engineering calculation registry converts units and exports the method result", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await page.locator("#openCommands").click();
  await page.locator("#commandSearch").fill("Engineering calculations");
  await page
    .locator("#commandList")
    .getByText("Engineering calculations", { exact: true })
    .click();
  const method = page.getByRole("combobox", { name: "Calculation method" });
  await expect(method.locator("option")).toHaveCount(26);
  await method.selectOption("ohms-law");
  const voltage = page.getByRole("spinbutton", {
    name: "Voltage (line-to-line for 3φ)",
    exact: true,
  });
  await voltage.fill("12");
  await page
    .getByRole("combobox", {
      name: "Voltage (line-to-line for 3φ) · Unit",
      exact: true,
    })
    .selectOption("kV");
  await expect(voltage).toHaveValue("0.012");
  await page
    .getByRole("spinbutton", { name: "Resistance of one conductor" })
    .fill("6");
  await page.getByRole("button", { name: "Calculate", exact: true }).click();
  const result = page.getByRole("region", { name: "Calculation results" });
  await expect(result).toContainText("Current: 2 A");
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download calculation JSON" }).click();
  const file = await pending;
  const exported = JSON.parse(fs.readFileSync((await file.path())!, "utf8"));
  expect(exported).toMatchObject({
    methodReference: "adiguneplanai:calculation:ohms-law:1.0.0",
    inputs: { voltage: 0.012, resistance: 6 },
    units: { voltage: "kV", resistance: "ohm" },
  });
  await page
    .getByRole("textbox", { name: "Calculation name" })
    .fill("Bench load");
  await page
    .getByRole("button", { name: "Save calculation", exact: true })
    .click();
  const saved = await saveDrawing(page, "project-calculations");
  expect(saved.data.calculations).toHaveLength(1);
  expect(saved.data.calculations[0]).toMatchObject({
    name: "Bench load",
    methodReference: exported.methodReference,
    inputs: exported.inputs,
  });
  await voltage.fill("24");
  await expect(
    page.getByRole("button", { name: "Download calculation JSON" }),
  ).toHaveCount(0);
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(page.locator("#statusText")).toContainText(
    "Project project-calculations.adigun.json opened.",
  );
  const records = page.getByRole("combobox", { name: "Saved calculations" });
  await records.selectOption({ label: "Bench load" });
  await expect(voltage).toHaveValue("0.012");
  await expect(result).toContainText("Current: 2 A");
  const savedJsonPending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download calculation JSON" }).click();
  const savedJson = await savedJsonPending;
  expect(savedJson.suggestedFilename()).toBe("Bench_load.json");
  expect(JSON.parse(fs.readFileSync(await savedJson.path(), "utf8"))).toEqual({
    schema: "adiguneplanai-calculation-report/1",
    record: saved.data.calculations[0],
    result: exported,
  });
  const csvPending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download calculation report CSV" })
    .click();
  const csvFile = await csvPending;
  expect(csvFile.suggestedFilename()).toBe("Bench_load.csv");
  const csv = fs.readFileSync((await csvFile.path())!, "utf8");
  expect(csv).toContain('"Calculation report","Bench load"');
  expect(csv).toContain(
    '"Versioned method","adiguneplanai:calculation:ohms-law:1.0.0"',
  );
  expect(csv).toContain('"Voltage (line-to-line for 3φ)","0.012","kV"');
  expect(csv).toContain('"Current","2","A"');
  await voltage.fill("0.024");
  await page.getByRole("button", { name: "Calculate", exact: true }).click();
  await expect(result).toContainText("Current: 4 A");
  const draftJsonPending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download calculation JSON" }).click();
  const draftJson = await draftJsonPending;
  const draft = JSON.parse(fs.readFileSync(await draftJson.path(), "utf8"));
  expect(draft.inputs.voltage).toBe(0.024);
  expect(draft).not.toHaveProperty("record");
  await method.selectOption("protective-coordination");
  for (const [label, value] of [
    ["Prospective fault current", "5000"],
    ["Manufacturer selectivity limit", "5000"],
    ["Applicable breaking capacity", "6000"],
  ]) {
    await page
      .getByRole("spinbutton", { name: label, exact: true })
      .fill(value);
  }
  const evidence = page.getByRole("textbox", {
    name: "Sources and operating conditions",
  });
  await expect(evidence).toHaveAttribute("required", "");
  await page.getByRole("button", { name: "Calculate", exact: true }).click();
  await expect(result).toBeEmpty();
  await evidence.fill("Synthetic case for calculator verification");
  await page.getByRole("button", { name: "Calculate", exact: true }).click();
  await expect(
    page.getByRole("list", { name: "Warnings and limitations" }),
  ).toContainText("At least one supplied condition is not met.");
  await expect(result).toContainText(
    "Fault current below supplied selectivity limit: Supplied condition not met",
  );
  await page
    .getByRole("textbox", { name: "Calculation name" })
    .fill("Evidence check");
  await page
    .getByRole("button", { name: "Save calculation", exact: true })
    .click();
  const project = await saveDrawing(page, "calculation-register-source");
  const legacy = {
    ...project.data.calculations[0],
    id: "unavailable-method",
    name: "Historical version",
    methodReference: "adiguneplanai:calculation:ohms-law:0.9.0",
  };
  await page.locator("#openFile").setInputFiles({
    name: "calculation-register-history.adigun.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        ...project.data,
        calculations: [...project.data.calculations, legacy],
      }),
    ),
  });
  await expect(page.locator("#statusText")).toContainText(
    "calculation-register-history.adigun.json opened",
  );
  const registerPending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download saved calculation register JSON" })
    .click();
  const download = await registerPending;
  expect(download.suggestedFilename()).toBe("calculation-register.json");
  const register = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
  expect(register.schema).toBe("adiguneplanai-calculation-register/1");
  expect(register.entries).toHaveLength(3);
  for (const [index, entry] of register.entries.slice(0, 2).entries()) {
    expect(entry.status).toBe("replayed");
    expect(entry.record).toEqual(project.data.calculations[index]);
    expect(entry.result).toEqual(calculateRecord(entry.record));
    expect(entry.result.assumptionKeys.length).toBeGreaterThan(0);
  }
  expect(register.entries[1].result.evidence).toEqual([
    "Synthetic case for calculator verification",
  ]);
  expect(register.entries[2]).toEqual({
    status: "unavailable",
    record: legacy,
    issues: [{ code: "calcErrorMethod" }],
  });
});

test("floor cable ampacity compares explicit inputs and reopens them", async ({
  page,
}) => {
  test.setTimeout(45_000);
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await page.locator('[data-project-section="A2"]').click();
  await page.locator("#newSheet").click();
  await page.locator("#sheetDialog [data-floor-sheet]").click();
  await page.locator("#projectTree [data-generated-sheet]").click();
  await page.locator("#closeLeftPanel").click();
  await page.locator("#openCommands").click();
  await page.locator("#commandSearch").fill("Draw floor cable route");
  await page
    .locator("#commandList")
    .getByText("Draw floor cable route", { exact: true })
    .click();
  for (const x of [200, 520]) {
    const point = await sheetPoint(page, x, 320);
    await page.mouse.click(point.x, point.y);
  }
  await page.keyboard.press("Enter");
  await page.getByText("Route ampacity check", { exact: true }).click();
  const form = page.locator("[data-route-ampacity]");
  for (const [label, value] of [
    ["Design current (A)", "10"],
    ["Protection rating (A)", "16"],
    ["Tabulated ampacity (A)", "25"],
    ["Temperature factor", "0.8"],
    ["Grouping factor", "0.9"],
    ["Installation factor", "1"],
    ["Candidate conductor area (mm²)", "2.5"],
  ]) {
    await form
      .getByRole("spinbutton", { name: label, exact: true })
      .fill(value);
  }
  await form
    .getByRole("textbox", { name: "Input evidence" })
    .fill("Synthetic ampacity reference inputs");
  const calculate = form.getByRole("button", { name: "Check route ampacity" });
  await calculate.click();
  const output = form.locator("output");
  await expect(output).toContainText("Corrected ampacity 18 A");
  await expect(output).toContainText(
    "Protection rating ≤ corrected ampacity: pass",
  );
  await form
    .getByRole("spinbutton", { name: "Protection rating (A)" })
    .fill("20");
  await calculate.click();
  await expect(output).toContainText(
    "Protection rating ≤ corrected ampacity: fail",
  );
  await page
    .getByText("Route protection coordination check", { exact: true })
    .click();
  const coordination = page.locator("[data-route-coordination]");
  for (const [label, value] of [
    ["Prospective fault current (kA)", "5"],
    ["Declared selectivity limit (kA)", "5"],
    ["Declared breaking capacity (kA)", "6"],
  ]) {
    await coordination.getByRole("spinbutton", { name: label }).fill(value);
  }
  await coordination
    .getByRole("textbox", { name: "Device pair and source evidence" })
    .fill("Synthetic device pair and conditions for browser test");
  await coordination
    .getByRole("button", { name: "Check route protection coordination" })
    .click();
  await expect(coordination.locator("output")).toContainText(
    "Declared selectivity: fail (margin 0 kA). Declared breaking capacity: pass (margin 1 kA).",
  );
  await expect(coordination.locator("output")).toContainText(
    "adiguneplanai:calculation:protective-coordination:1.0.0",
  );
  const saved = await saveDrawing(page, "floor-ampacity-inputs");
  expect(saved.data.objects[0].ampacity).toMatchObject({
    ratedCurrent: 20,
    area: 2.5,
  });
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(page.locator("#statusText")).toContainText(
    "Project floor-ampacity-inputs.adigun.json opened.",
  );
  const route = await sheetPoint(page, 400, 320);
  await page.mouse.click(route.x, route.y);
  await page.getByText("Route ampacity check", { exact: true }).click();
  await expect(
    form.getByRole("spinbutton", { name: "Protection rating (A)" }),
  ).toHaveValue("20");
  await calculate.click();
  await expect(output).toContainText(
    "adiguneplanai:calculation:cable-sizing:1.0.0",
  );
  await page
    .getByText("Route protection coordination check", { exact: true })
    .click();
  await expect(
    coordination.getByRole("spinbutton", {
      name: "Declared breaking capacity (kA)",
    }),
  ).toHaveValue("6");
  await expect(
    coordination.getByRole("textbox", {
      name: "Device pair and source evidence",
    }),
  ).toHaveValue("Synthetic device pair and conditions for browser test");
  await page.locator("#openCommands").click();
  await page.locator("#commandSearch").fill("Draw floor cable route");
  await page
    .locator("#commandList")
    .getByText("Draw floor cable route", { exact: true })
    .click();
  for (const x of [220, 520]) {
    const point = await sheetPoint(page, x, 480);
    await page.mouse.click(point.x, point.y);
  }
  await page.keyboard.press("Enter");
  const reviewPending = page.waitForEvent("download");
  await page.locator("#openCommands").click();
  await page
    .locator("#commandSearch")
    .fill("Export building protection review");
  await page
    .locator("#commandList")
    .getByText("Export building protection review", { exact: true })
    .click();
  const reviewFile = await reviewPending;
  expect(reviewFile.suggestedFilename()).toBe(
    "building-protection-review.json",
  );
  const review = JSON.parse(
    fs.readFileSync((await reviewFile.path())!, "utf8"),
  );
  expect(review.routes).toHaveLength(2);
  expect(review.routes[0].checks).toMatchObject([
    { method: "voltage-drop", status: "missing-inputs" },
    { method: "cable-sizing", status: "outside-supplied-limits" },
    {
      method: "protective-coordination",
      status: "outside-supplied-limits",
      result: {
        methodReference:
          "adiguneplanai:calculation:protective-coordination:1.0.0",
        evidence: ["Synthetic device pair and conditions for browser test"],
      },
    },
  ]);
  expect(
    review.routes[1].checks.map((check: { status: string }) => check.status),
  ).toEqual(["missing-inputs", "missing-inputs", "missing-inputs"]);
});

test("analog loopback signal edits persist in the PLC register and preserve the peer terminal", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#projectTemplate").selectOption("analog-io-loopback");
  await page.locator("#createProject").click();
  const sheet = page.locator(
    '#projectTree [data-sheet="analog-loopback-schematic"]',
  );
  const selectInput = async () => {
    await sheet.click();
    await page.locator('#userDrawings > [data-object="loopback-AI1"]').click();
    await page.getByText("PLC I/O assignments", { exact: true }).click();
  };
  const signal = page.locator(
    '[data-plc-pin="IN0_plus"][data-plc-field="signal"]',
  );
  await selectInput();
  await expect(signal).toHaveValue("Loopback channel 1 plus");
  await signal.fill("Bench feedback positive");
  await signal.press("Tab");
  const saved = await saveDrawing(page, "loopback-edited-channel");
  await reopenStudio(page);
  await page.locator("#openFile").setInputFiles(saved.path);
  await selectInput();
  await expect(signal).toHaveValue("Bench feedback positive");
  const pending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export PLC I/O register", exact: true })
    .click();
  const csv = fs.readFileSync((await (await pending).path())!, "utf8");
  expect(csv).toContain(
    '"Bench feedback positive","","loop-0-plus","AO1:OUT0_plus"',
  );
});

test("floor plan equipment uses native devices and preserves terminal wiring", async ({
  page,
}) => {
  test.setTimeout(45_000);
  await page.goto("/#studio");
  await page.locator('[data-action="new"]').first().click();
  await page.locator("#createProject").click();
  await page.locator('[data-project-section="A2"]').click();
  await page.locator("#newSheet").click();
  await page.getByRole("button", { name: "Building floor plan" }).click();
  await page.locator("#projectTree [data-generated-sheet]").click();
  await page.locator('[data-panel="symbols"]').click();
  const clickAt = async (x: number, y: number) => {
    const point = await sheetPoint(page, x, y);
    await page.mouse.click(point.x, point.y);
  };
  const placements = [
    ["building-distribution-board", 260, 240],
    ["building-socket", 580, 300],
    ["building-luminaire", 900, 400],
  ] as const;
  for (const [id, x, y] of placements) {
    await page.locator("#symbolSearch").fill(id);
    await page.locator('[data-insert="' + id + '"]').click();
    await clickAt(x, y);
  }
  await page.locator("#closeLeftPanel").click();
  await clickAt(220, 320);
  await clickAt(540, 380);
  const saved = await saveDrawing(page, "floor-plan-devices");
  const [board, socket, lamp, wire] = saved.data.objects;
  expect([board.componentId, socket.componentId, lamp.componentId]).toEqual(
    placements.map(([id]) => id),
  );
  expect(wire.attachments).toEqual({
    start: { instanceId: board.id, pinId: "L" },
    end: { instanceId: socket.id, pinId: "L" },
  });
  await page.locator("#openFile").setInputFiles(saved.path);
  await expect(page.locator("#userDrawings [data-object]")).toHaveCount(4);
  const command = async (name: string) => {
    await page.locator("#openCommands").click();
    await page.locator("#commandSearch").fill(name);
    await page.locator("#commandList").getByText(name, { exact: true }).click();
  };
  if (await page.locator("#closeLeftPanel").isVisible())
    await page.locator("#closeLeftPanel").click();
  if (await page.locator("#closeRightPanel").isVisible())
    await page.locator("#closeRightPanel").click();
  await command("Draw room outline");
  const start = await sheetPoint(page, 460, 220);
  const end = await sheetPoint(page, 1000, 460);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
  const name = page.getByRole("textbox", { name: "Room name" });
  await name.fill("Workshop");
  await name.press("Tab");
  await clickAt(580, 300);
  const assignment = page.getByRole("combobox", { name: "Assigned room" });
  await assignment.selectOption({ label: "Workshop" });
  await clickAt(900, 400);
  await assignment.selectOption({ label: "Workshop" });
  const withRoom = await saveDrawing(page, "floor-plan-equipment-rooms");
  const room = withRoom.data.objects.find(
    (object: { roomName?: string }) => object.roomName === "Workshop",
  );
  expect(
    withRoom.data.objects.find(
      (object: { id: string }) => object.id === socket.id,
    ).roomId,
  ).toBe(room.id);
  await page.locator("#openFile").setInputFiles(withRoom.path);
  await expect(page.locator("#statusText")).toContainText(
    "Project floor-plan-equipment-rooms.adigun.json opened.",
  );
  await clickAt(580, 300);
  await expect(assignment).toHaveValue(room.id);
  const pending = page.waitForEvent("download");
  await command("Export room equipment schedule");
  const schedule = await pending;
  expect(schedule.suggestedFilename()).toBe("room-equipment-schedule.csv");
  const csv = fs.readFileSync((await schedule.path())!, "utf8");
  expect(csv).toContain('"Workshop","SO1","Floor-plan socket outlet"');
  expect(csv).toContain('"Workshop","LUM1","Floor-plan luminaire"');
  await clickAt(260, 240);
  await page.getByRole("button", { name: "Add circuit", exact: true }).click();
  const circuitName = page.getByRole("textbox", { name: "Circuit name" });
  await circuitName.first().fill("Workshop sockets");
  await circuitName.first().press("Tab");
  await clickAt(580, 300);
  const circuit = page.getByRole("combobox", { name: "Assigned circuit" });
  await circuit.selectOption({ label: "DB1 · Workshop sockets" });
  const socketCircuitLabel = page.locator(
    '[data-object="' + socket.id + '"] [data-floor-circuit-label]',
  );
  await expect(socketCircuitLabel).toHaveText("DB1 · Workshop sockets");
  await page.getByRole("spinbutton", { name: "Active power (W)" }).fill("600");
  await page
    .getByRole("spinbutton", { name: "Demand factor (0–1)" })
    .fill("0.75");
  await clickAt(260, 240);
  await page.getByRole("button", { name: "Add circuit", exact: true }).click();
  await circuitName.last().fill("Workshop lighting");
  await circuitName.last().press("Tab");
  await clickAt(900, 400);
  await circuit.selectOption({ label: "DB1 · Workshop lighting" });
  const lampPower = page.getByRole("spinbutton", { name: "Active power (W)" });
  await lampPower.fill("40");
  await lampPower.press("Tab");
  const lampDemand = page.getByRole("spinbutton", {
    name: "Demand factor (0–1)",
  });
  await lampDemand.fill("1");
  await lampDemand.press("Tab");
  const wiredFloor = await saveDrawing(page, "floor-plan-circuits");
  const savedBoard = wiredFloor.data.objects.find(
    (object: { id: string }) => object.id === board.id,
  );
  const circuitId = savedBoard.floorCircuits[0].id;
  expect(
    wiredFloor.data.objects.find(
      (object: { id: string }) => object.id === socket.id,
    ).floorCircuit,
  ).toEqual({ boardId: board.id, circuitId });
  await page.locator("#openFile").setInputFiles(wiredFloor.path);
  await expect(page.locator("#statusText")).toContainText(
    "Project floor-plan-circuits.adigun.json opened.",
  );
  await clickAt(580, 300);
  await expect(circuit).toHaveValue(circuitId);
  await expect(
    page.getByRole("spinbutton", { name: "Active power (W)" }),
  ).toHaveValue("600");
  await expect(
    page.getByRole("spinbutton", { name: "Demand factor (0–1)" }),
  ).toHaveValue("0.75");
  const circuitPending = page.waitForEvent("download");
  await command("Export floor circuit schedule");
  const circuitSchedule = await circuitPending;
  expect(circuitSchedule.suggestedFilename()).toBe(
    "floor-circuit-schedule.csv",
  );
  expect(fs.readFileSync((await circuitSchedule.path())!, "utf8")).toContain(
    '"DB1","Workshop sockets","SO1"',
  );
  await command("Draw floor cable route");
  await expect(page.locator("#statusText")).toContainText(
    "Click route corners.",
  );
  await clickAt(300, 530);
  await clickAt(500, 530);
  await clickAt(500, 630);
  await page.keyboard.press("Enter");
  await expect(page.getByText("300 mm", { exact: true })).toBeVisible();
  await circuit.selectOption({ label: "DB1 · Workshop sockets" });
  const routeTag = page.getByRole("textbox", { name: "Route tag" });
  await routeTag.fill("W-FLOOR-01");
  await routeTag.press("Tab");
  const routedFloor = await saveDrawing(page, "floor-plan-cable-route");
  const route = routedFloor.data.objects.find(
    (object: { floorRouteKind?: string }) => object.floorRouteKind === "cable",
  );
  expect(route.floorCircuit).toEqual({ boardId: board.id, circuitId });
  expect(route.points).toEqual([
    { x: 300, y: 530 },
    { x: 500, y: 530 },
    { x: 500, y: 630 },
  ]);
  await page.locator("#openFile").setInputFiles(routedFloor.path);
  await expect(page.locator("#statusText")).toContainText(
    "Project floor-plan-cable-route.adigun.json opened.",
  );
  await expect(
    page.locator('[data-object="' + route.id + '"] path'),
  ).toHaveAttribute("d", "M300 530 L500 530 L500 630");
  await expect(
    page.locator('[data-object="' + route.id + '"] [data-floor-circuit-label]'),
  ).toHaveText("DB1 · Workshop sockets");
  const ground = routedFloor.data.sheets[0].id;
  const elevation = page.getByRole("spinbutton", {
    name: "Floor elevation (mm)",
  });
  if (!(await elevation.isVisible()))
    await page.locator('[data-inspector="Properties"]').click();
  await elevation.fill("0");
  await elevation.press("Tab");
  const profile = page.getByRole("combobox", {
    name: "Engineering documentation profile",
  });
  await profile.selectOption("de-v1");
  const standardEdition = page.getByRole("textbox", {
    name: "Declared standard and edition",
  });
  await standardEdition.fill("Project test reference · edition 2024");
  await standardEdition.press("Tab");
  if (!(await page.locator("#projectPanel").isVisible()))
    await page.locator('[data-panel="project"]').click();
  await page.locator("#newSheet").click();
  await page.locator("#sheetDialog [data-floor-sheet]").click();
  await page.locator("#projectTree [data-generated-sheet]").last().click();
  const upperLevel = page.getByRole("textbox", { name: "Floor level" });
  await upperLevel.fill("Upper floor");
  await upperLevel.press("Tab");
  await elevation.fill("3200");
  await elevation.press("Tab");
  await page.locator("#floorPlanImportFile").setInputFiles({
    name: "upper-floor-outline.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1200mm" height="900mm" viewBox="0 0 1200 900"><rect x="100" y="100" width="1000" height="700" fill="none" stroke="black"/></svg>',
    ),
  });
  await expect(page.locator("#statusText")).toContainText(
    "Imported 1 floor objects",
  );
  const configurePrint = async () => {
    const frame = page.getByRole("checkbox", { name: "Show print frame" });
    if (!(await frame.isVisible()))
      await page.locator('[data-inspector="Properties"]').click();
    await frame.check();
    const scale = page.getByLabel("Scale 1:n (0 fits frame)", { exact: true });
    if (!(await scale.isVisible()))
      await page.getByText("Print layout", { exact: true }).click();
    await page
      .getByRole("combobox", { name: "Paper format", exact: true })
      .selectOption("A4");
    await scale.fill("50");
    await scale.press("Tab");
  };
  await configurePrint();
  await page.locator('#projectTree [data-sheet="' + ground + '"]').click();
  await configurePrint();
  await clickAt(400, 530);
  const riser = page.getByRole("combobox", { name: "Riser target floor" });
  await riser.selectOption({ label: "A2/001 · Upper floor" });
  await expect(page.getByText("3200 mm", { exact: true })).toBeVisible();
  await page.getByText("Route voltage-drop check", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Phases", exact: true })
    .selectOption("1");
  for (const [label, value] of [
    ["Supply voltage (V)", "230"],
    ["Design current (A)", "10"],
    ["Resistance (Ω/km)", "10"],
    ["Reactance (Ω/km)", "0"],
    ["Power factor (0–1)", "1"],
    ["Drop limit (%)", "1"],
  ]) {
    await page
      .getByRole("spinbutton", { name: label, exact: true })
      .fill(value);
  }
  await page
    .getByRole("textbox", { name: "Input evidence" })
    .fill("Synthetic reference inputs for browser test");
  await page.getByRole("button", { name: "Check route voltage drop" }).click();
  await expect(page.locator("[data-route-drop] output")).toContainText(
    "One-way drawn length 3500 mm · 0.7 V",
  );
  await expect(page.locator("[data-route-drop] output")).toContainText(
    "adiguneplanai:calculation:voltage-drop:1.0.0",
  );
  const withRiser = await saveDrawing(page, "floor-plan-riser");
  for (const sheet of withRiser.data.sheets) {
    expect(sheet.paper).toMatchObject({ scale: 50 });
  }
  expect(
    withRiser.data.objects.find(
      (object: { id: string }) => object.id === route.id,
    ).riserTargetSheetId,
  ).toBe(withRiser.data.sheets[1].id);
  const exportCircuitSchedule = async () => {
    const pending = page.waitForEvent("download");
    await command("Export floor circuit schedule");
    const download = await pending;
    return fs.readFileSync((await download.path())!, "utf8");
  };
  const originalSchedule = await exportCircuitSchedule();
  await page.locator("#openFile").setInputFiles(withRiser.path);
  await expect(page.locator("#statusText")).toContainText(
    "Project floor-plan-riser.adigun.json opened.",
  );
  await expect(profile).toHaveValue("de-v1");
  await expect(standardEdition).toHaveValue(
    "Project test reference · edition 2024",
  );
  await expect(page.locator('[data-object="' + route.id + '"]')).toContainText(
    "Upper floor · 3200 mm",
  );
  await clickAt(400, 530);
  await page.getByText("Route voltage-drop check", { exact: true }).click();
  await expect(
    page.getByRole("spinbutton", { name: "Design current (A)" }),
  ).toHaveValue("10");
  const elevationPending = page.waitForEvent("download");
  await command("Export selected riser elevation");
  const elevationDrawing = await elevationPending;
  expect(elevationDrawing.suggestedFilename()).toBe("riser-elevation.svg");
  const svg = fs.readFileSync((await elevationDrawing.path())!, "utf8");
  expect(svg).toContain("To · A2/001 · Upper floor");
  expect(svg).toContain("Elevation 3200 mm");
  expect(svg).toContain(">3200 mm</text>");
  const buildingRiserPending = page.waitForEvent("download");
  await command("Export building riser diagram");
  const buildingRiser = await buildingRiserPending;
  expect(buildingRiser.suggestedFilename()).toBe("building-riser-diagram.svg");
  const buildingSvg = fs.readFileSync((await buildingRiser.path())!, "utf8");
  expect(buildingSvg).toContain("R1 · W-FLOOR-01");
  expect(buildingSvg).toContain("Elevation 3200 mm");
  expect(buildingSvg).toContain("3200 mm vertical");
  const printFloor = async (sheetId: string) => {
    await page.locator(`#projectTree [data-sheet="${sheetId}"]`).click();
    const pending = page.waitForEvent("download");
    await command("Export print frame as SVG");
    const svg = fs.readFileSync((await (await pending).path())!, "utf8");
    expect(svg).toContain('width="277mm"');
    expect(svg).toContain('height="190mm"');
    return svg;
  };
  const upper = withRiser.data.sheets[1].id;
  const upperOutline = withRiser.data.objects.find(
    (object: { sheetId: string }) => object.sheetId === upper,
  );
  expect(await printFloor(upper)).toContain(`data-object="${upperOutline.id}"`);
  expect(await printFloor(ground)).toContain(`data-object="${route.id}"`);
  const reopenedSchedule = await exportCircuitSchedule();
  expect(reopenedSchedule).toBe(originalSchedule);
  expect(reopenedSchedule).toContain(
    '"DB1","Workshop sockets","SO1","300","0","0","3200","600","0","450","0"',
  );
  expect(reopenedSchedule).toContain(
    '"DB1","Workshop lighting","LUM1","0","0","0","0","40"',
  );
  const cablePending = page.waitForEvent("download");
  await command("Export floor cable schedule");
  const cableReport = await cablePending;
  expect(cableReport.suggestedFilename()).toBe("floor-cable-schedule.csv");
  const cableCsv = fs.readFileSync((await cableReport.path())!, "utf8");
  expect(cableCsv).toContain('"W-FLOOR-01","cable"');
  expect(cableCsv).toContain(
    '"A2/001","Upper floor","DB1","Workshop sockets","300","3200","3500","Germany · DIN/VDE documentation v1","Project test reference · edition 2024"',
  );
  await clickAt(260, 240);
  const diagramPending = page.waitForEvent("download");
  await command("Export selected board single-line");
  const diagram = await diagramPending;
  expect(diagram.suggestedFilename()).toBe("board-single-line.svg");
  const diagramSvg = fs.readFileSync((await diagram.path())!, "utf8");
  expect(diagramSvg).toContain("DB1 · Distribution board single-line");
  expect(diagramSvg).toContain(">Workshop sockets</text>");
  expect(diagramSvg).toContain(">SO1</text>");
  expect(diagramSvg).toContain(">Workshop lighting</text>");
  expect(diagramSvg).toContain(">LUM1</text>");
  expect(diagramSvg).toContain("Known demand 450 W · 0 missing inputs");
  expect(diagramSvg).toContain("Known demand 40 W · 0 missing inputs");
  const panelPending = page.waitForEvent("download");
  await command("Export floor panel schedule");
  await expect(page.locator("#statusText")).toContainText(
    "Register exported for all project sheets.",
  );
  const panelReport = await panelPending;
  expect(panelReport.suggestedFilename()).toBe("floor-panel-schedule.csv");
  expect(fs.readFileSync((await panelReport.path())!, "utf8")).toContain(
    '"DB1","","","2","2","640","0","490","0"',
  );
  await circuitName.first().fill("Renamed sockets");
  await circuitName.first().press("Tab");
  await expect(socketCircuitLabel).toHaveText("DB1 · Renamed sockets");
  await page.getByRole("button", { name: "Remove Renamed sockets" }).click();
  await expect(socketCircuitLabel).toHaveCount(0);
  await clickAt(580, 300);
  await expect(circuit).toHaveValue("");
  await command("Draw distribution zone");
  const zoneStart = await sheetPoint(page, 360, 220);
  const zoneEnd = await sheetPoint(page, 690, 420);
  await page.mouse.move(zoneStart.x, zoneStart.y);
  await page.mouse.down();
  await page.mouse.move(zoneEnd.x, zoneEnd.y);
  await page.mouse.up();
  await page.getByLabel("Zone rooms").selectOption({ label: "Workshop" });
  await page
    .getByLabel("Zone distribution board")
    .selectOption({ label: "DB1" });
  const linked = await saveDrawing(page, "linked-distribution-zone");
  const zone = linked.data.objects.find(
    (item: { floorZone?: object }) => item.floorZone,
  );
  expect(zone.floorZone.boardId).toBe(board.id);
  expect(zone.floorZone.roomIds).toEqual([
    linked.data.objects.find(
      (item: { roomName?: string }) => item.roomName === "Workshop",
    ).id,
  ]);
  await page.locator("#openFile").setInputFiles(linked.path);
  await expect(page.locator("#statusText")).toContainText(
    "Project linked-distribution-zone.adigun.json opened.",
  );
  await clickAt(360, 220);
  if (!(await page.locator("#rightPanel").isVisible()))
    await page.locator('[data-inspector="Properties"]').click();
  await expect(page.getByLabel("Zone rooms")).toHaveValues(
    zone.floorZone.roomIds,
  );
  await expect(page.getByLabel("Zone distribution board")).toHaveValue(
    board.id,
  );
  const zonePanelPending = page.waitForEvent("download");
  await command("Export floor panel schedule");
  const zonePanelReport = await zonePanelPending;
  expect(fs.readFileSync((await zonePanelReport.path())!, "utf8")).toContain(
    '"DB1","","Distribution zone 1","1","1","40","0","40","0"',
  );
  if (!(await page.locator("#symbolsPanel").isVisible()))
    await page.locator('[data-panel="symbols"]').click();
  await expect(page.locator("#symbolsPanel")).toBeVisible();
  await page.locator("#symbolSearch").fill("building-earthing-bond-point");
  await page.locator('[data-insert="building-earthing-bond-point"]').click();
  await clickAt(180, 620);
  await expect(page.locator("#statusText")).toContainText(
    "Floor-plan earthing bond point PE1 placed on the floor plan.",
  );
  const earthPending = page.waitForEvent("download");
  await command("Export floor protective earth schedule");
  const earthReport = await earthPending;
  expect(earthReport.suggestedFilename()).toBe(
    "floor-protective-earth-register.csv",
  );
  const earthCsv = fs.readFileSync((await earthReport.path())!, "utf8");
  expect(earthCsv).toContain(
    '"PE1:PE2","","PE terminal without attached wire"',
  );
  expect(earthCsv).not.toContain('"DB1:L"');
});
