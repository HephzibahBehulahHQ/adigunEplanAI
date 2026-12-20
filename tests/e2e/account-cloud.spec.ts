import { test, expect, type Page, type Route } from "@playwright/test";
import type { Project } from "../../packages/electrical-model/project.ts";
import { accountStorageKey } from "../../packages/project-storage/repository.ts";
import { avatarImages } from "../fixtures/avatar-image.mjs";
import { openProjectPanel, selectMenuTab } from "./workbench.ts";
const backend = "https://fqcbfnktdvqojyezxeis.supabase.co";
const a = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  b = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const authKey = "adiguneplanai.auth.v1";
const user = (id: string) => ({
  id,
  aud: "authenticated",
  role: "authenticated",
  email: `${id === a ? "a" : "b"}@example.invalid`,
  email_confirmed_at: "2026-01-01T00:00:00Z",
  confirmed_at: "2026-01-01T00:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {
    other_product: { display_name: "Preserve me" },
    adiguneplanai_profile: { display_name: "", retained: "keep" },
  },
  identities: [],
  is_anonymous: false,
});
type Row = {
  owner_id: string;
  native_project_id: string;
  payload: Project;
  revision: number;
  updated_at: string;
};
function session(id: string) {
  const now = Math.floor(Date.now() / 1000);
  const encoded = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = `${encoded({ alg: "HS256", typ: "JWT" })}.${encoded({ sub: id, aud: "authenticated", role: "authenticated", exp: now + 3600, iat: now, iss: `${backend}/auth/v1`, is_anonymous: false })}.mock-signature`;
  return {
    access_token: token,
    refresh_token: `refresh-${id}`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: now + 3600,
    user: user(id),
  };
}
async function mockBackend(page: Page, nativePicker = false) {
  if (!nativePicker)
    await page.addInitScript(() =>
      Object.defineProperty(window, "showSaveFilePicker", {
        value: undefined,
        writable: true,
        configurable: true,
      }),
    );
  const users = new Map([
    [a, user(a)],
    [b, user(b)],
  ]);
  const sessions = new Map([
    [a, session(a)],
    [b, session(b)],
  ]);
  const rows = new Map<string, Row>();
  const history = new Map<string, Row[]>();
  const avatars = new Map<string, Buffer>();
  const calls: {
    method: string;
    url: URL;
    owner: string | null;
    body: Record<string, unknown> | null;
  }[] = [];
  const control = {
    holdOwner: null as string | null,
    held: null as { route: Route; row: Row[] } | null,
    failNextWrite: false,
    anonymous: false,
    failVerify: false,
  };
  const reply = (route: Route, body: unknown, status = 200) =>
    route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  await page.route(`${backend}/**`, async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    const token = request.headers().authorization?.replace(/^Bearer /, "");
    const owner =
      [...sessions].find(([, value]) => value.access_token === token)?.[0] ??
      null;
    const body =
      request.postData() &&
      request.headers()["content-type"]?.includes("application/json")
        ? (request.postDataJSON() as Record<string, unknown>)
        : null;
    calls.push({ method: request.method(), url, owner, body });
    if (url.pathname === "/auth/v1/token") {
      const id =
        body?.email === "b@example.invalid" ||
        body?.refresh_token === `refresh-${b}`
          ? b
          : a;
      return reply(route, { ...sessions.get(id), user: users.get(id) });
    }
    if (url.pathname === "/auth/v1/user") {
      if (!owner) return reply(route, { message: "unauthorized" }, 401);
      if (control.failVerify && request.method() === "GET")
        return reply(route, { message: "temporarily unavailable" }, 503);
      const current = users.get(owner)!;
      if (request.method() === "PUT" && body?.data)
        Object.assign(current.user_metadata, body.data);
      return reply(route, { ...current, is_anonymous: control.anonymous });
    }
    if (url.pathname === "/auth/v1/logout")
      return route.fulfill({ status: 204 });
    if (url.pathname === "/auth/v1/signup") return reply(route, user(a));
    if (url.pathname === "/auth/v1/recover") return reply(route, {});
    if (url.pathname.startsWith("/storage/v1/")) {
      const prefix = "/storage/v1/object/adiguneplanai-avatars/";
      const signed = "/storage/v1/object/sign/adiguneplanai-avatars/";
      if (url.pathname.startsWith(signed)) {
        const objectPath = url.pathname.slice(signed.length);
        if (
          request.method() === "GET" &&
          url.searchParams.get("token") === "mock-signed" &&
          avatars.has(objectPath)
        )
          return route.fulfill({
            status: 200,
            contentType: "image/png",
            body: avatars.get(objectPath)!,
          });
        if (!owner || !objectPath.startsWith(`${owner}/`))
          return reply(route, {}, 403);
        return reply(route, {
          signedURL:
            url.pathname.replace("/storage/v1", "") + "?token=mock-signed",
        });
      }
      if (!owner) return reply(route, {}, 401);
      if (request.method() === "DELETE") {
        const paths = body?.prefixes as string[];
        expect(paths.every((path) => path.startsWith(`${owner}/`))).toBe(true);
        paths.forEach((path) => avatars.delete(path));
        return reply(route, []);
      }
      if (request.method() === "POST" && url.pathname.startsWith(prefix)) {
        const objectPath = url.pathname.slice(prefix.length);
        expect(objectPath.startsWith(`${owner}/`)).toBe(true);
        avatars.set(objectPath, request.postDataBuffer()!);
        return reply(route, { Key: `adiguneplanai-avatars/${objectPath}` });
      }
      return route.abort();
    }
    if (!url.pathname.startsWith("/rest/v1/")) return route.abort();
    if (!owner) return reply(route, {}, 401);
    expect(request.headers().apikey).toMatch(/^sb_publishable_/);
    expect(request.headers()["accept-profile"]).toBe("adiguneplanai");
    expect(url.searchParams.get("owner_id")).toBe(`eq.${owner}`);
    const idFilter = url.searchParams.get("native_project_id");
    const id = idFilter?.startsWith("eq.")
      ? idFilter.slice(3)
      : String(body?.native_project_id ?? "");
    const key = `${owner}:${id}`;
    if (url.pathname.endsWith("project_history")) {
      const wanted = url.searchParams.get("revision")?.replace(/^eq\./, "");
      const result = (history.get(key) ?? [])
        .filter((row) => !wanted || row.revision === Number(wanted))
        .sort((x, y) => y.revision - x.revision);
      return reply(route, result);
    }
    if (request.method() === "GET") {
      const result = id
        ? rows.has(key)
          ? [rows.get(key)!]
          : []
        : [...rows.values()]
            .filter((row) => row.owner_id === owner)
            .map((row) => ({ ...row, name: row.payload.name }));
      if (id && control.holdOwner === owner) {
        control.holdOwner = null;
        control.held = { route, row: structuredClone(result) };
        return;
      }
      return reply(route, result);
    }
    if (control.failNextWrite) {
      control.failNextWrite = false;
      return route.abort("failed");
    }
    const existing = rows.get(key);
    if (request.method() === "POST" && existing) return reply(route, {}, 409);
    if (
      request.method() === "PATCH" &&
      (!existing ||
        url.searchParams.get("revision") !== `eq.${existing.revision}`)
    )
      return reply(route, []);
    const row: Row = {
      owner_id: owner,
      native_project_id: id,
      payload: body?.payload as Project,
      revision: (existing?.revision ?? 0) + 1,
      updated_at: new Date().toISOString(),
    };
    rows.set(key, row);
    history.set(key, [...(history.get(key) ?? []), structuredClone(row)]);
    return reply(route, [row], request.method() === "POST" ? 201 : 200);
  });
  return { users, sessions, rows, history, avatars, calls, control };
}
async function openAccount(
  page: Page,
  section: "projects" | "profile" | "security" = "projects",
) {
  const dialog = page.getByRole("dialog", { name: "Account", exact: true });
  if (!(await dialog.isVisible()))
    await page.getByRole("button", { name: "Account", exact: true }).click();
  const tab = dialog.locator(`[data-account-view="${section}"]`);
  if (await tab.count()) await tab.click();
  return dialog;
}
async function signIn(page: Page, id: string) {
  const dialog = await openAccount(page);
  const form = dialog.getByRole("form", {
    name: "Account credentials",
    exact: true,
  });
  await form
    .getByLabel("Email", { exact: true })
    .fill(`${id === a ? "a" : "b"}@example.invalid`);
  await form.getByLabel("Password", { exact: true }).fill("mock-password-123");
  await form.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.locator(".account-dot")).toHaveAttribute(
    "data-account-state",
    "verified",
  );
}
async function signOut(page: Page) {
  const dialog = await openAccount(page);
  await dialog
    .getByRole("button", { name: "Sign out of this app", exact: true })
    .click();
  await expect(page.locator(".account-dot")).toHaveAttribute(
    "data-account-state",
    "guest",
  );
}
async function create(page: Page, name: string) {
  await page.getByRole("button", { name: "New project", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New project", exact: true });
  await dialog.getByLabel("Project name", { exact: true }).fill(name);
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
}
const stored = (
  page: Page,
  owner: string | null,
): Promise<{ projects: Project[] }> =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? '{"projects":[]}'),
    accountStorageKey(owner),
  );

test("Studio BOT sends only the signed-in question and shows cited help @current-studio-account", async ({
  page,
}) => {
  const backend = await mockBackend(page);
  await page.addInitScript(
    ({ key, value }) => localStorage.setItem(key, JSON.stringify(value)),
    { key: authKey, value: backend.sessions.get(a) },
  );
  await page.route(
    "**/rest/v1/rpc/adiguneplanai_has_verified_product_session",
    (route) => route.fulfill({ json: true }),
  );
  let requests = 0;
  await page.route("**/api/adigun-bot/help", async (route) => {
    requests++;
    const request = route.request();
    expect(request.method()).toBe("POST");
    expect(request.headers().authorization).toMatch(
      /^Bearer .+\.mock-signature$/,
    );
    expect(request.postDataJSON()).toEqual({
      question: "How do I draw a wire?",
    });
    await route.fulfill({
      json: {
        sources: [
          {
            document: "HELP.md",
            title: "Terminal wiring",
            excerpt:
              "Click the starting terminal and then the destination terminal.",
          },
        ],
      },
    });
  });
  await page.goto("/#studio");
  await page.locator(".floating-bot").click();
  const bot = page.getByRole("dialog", { name: "Adigun BOT" });
  await bot.getByText("Ask about Studio", { exact: true }).click();
  await bot.getByLabel("Product question").fill("How do I draw a wire?");
  await bot.getByRole("button", { name: "Find help" }).click();
  await expect(bot.getByText("Terminal wiring", { exact: true })).toBeVisible();
  await expect(bot.getByText("HELP.md", { exact: true })).toBeVisible();
  expect(requests).toBe(1);
});

test("current Studio saves and reopens a cloud snapshot and recovers a failed save @current-studio-account", async ({
  page,
}) => {
  const backend = await mockBackend(page);
  await page.addInitScript(
    ({ key, value }) => localStorage.setItem(key, JSON.stringify(value)),
    { key: authKey, value: backend.sessions.get(a) },
  );
  await page.route(
    "**/rest/v1/rpc/adiguneplanai_has_verified_product_session",
    (route) => route.fulfill({ json: true }),
  );
  await page.goto("/#studio");
  const projectName = "Cloud recovery test project";
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.locator("#newProjectName").fill(projectName);
  await page.locator("#createProject").click();
  const account = await openAccount(page);
  const save = account.getByRole("button", {
    name: "Save to my cloud",
    exact: true,
  });
  await save.click();
  await expect(
    account.getByText("Project snapshot saved to cloud."),
  ).toBeVisible();
  expect(
    [...backend.rows.values()].map(({ owner_id, revision }) => [
      owner_id,
      revision,
    ]),
  ).toEqual([[a, 1]]);
  await account.getByRole("button", { name: "List cloud projects" }).click();
  const open = account.getByRole("button", {
    name: new RegExp("Open .*" + projectName),
  });
  page.once("dialog", (dialog) => dialog.accept());
  await open.click();
  await expect(
    account.getByText("Cloud project opened locally."),
  ).toBeVisible();
  backend.control.failNextWrite = true;
  await save.click();
  await expect(
    account.getByRole("button", { name: "Reopen last failed save" }),
  ).toBeVisible();
  expect([...backend.rows.values()][0].revision).toBe(1);
  page.on("dialog", (dialog) => dialog.accept());
  await page.reload();
  await openAccount(page);
  await expect(save).toBeDisabled();
  await account
    .getByRole("button", { name: "Reopen last failed save" })
    .click();
  await expect(page.locator("#projectTree")).toContainText(projectName);
});

test("Studio distinguishes account modes and waits for OTP sign-in verification @current-studio-account", async ({
  page,
}) => {
  const backend = await mockBackend(page);
  let releaseVerification!: () => void;
  const verification = new Promise<void>((resolve) => {
    releaseVerification = resolve;
  });
  await page.route(
    "**/rest/v1/rpc/adiguneplanai_has_verified_product_session",
    async (route) => {
      await verification;
      await route.fulfill({ json: true });
    },
  );
  await page.route("**/api/account", async (route) => {
    const request = route.request().postDataJSON();
    if (request.step === "guest")
      return route.fulfill({ json: { step: "guest", remainingMs: 0 } });
    if (request.step === "begin") {
      expect(request.mode).toBe("sign-in");
      return route.fulfill({ json: { step: "verify" } });
    }
    expect(request).toMatchObject({ step: "verify", code: "123456" });
    return route.fulfill({
      json: { step: "signed-in", session: backend.sessions.get(a) },
    });
  });
  await page.goto("/#studio");
  await page
    .locator("#eplan-workspace-gate")
    .getByRole("button", { name: "Sign in" })
    .click();
  const account = page.getByRole("dialog", { name: "Account", exact: true });
  const modes = account.locator(".account-modes");
  const credentials = account.getByRole("form", {
    name: "Account credentials",
  });
  await modes.getByRole("button", { name: "Register", exact: true }).click();
  await expect(
    account.getByRole("heading", { name: "Register" }),
  ).toBeVisible();
  await expect(
    credentials.getByRole("button", { name: "Register" }),
  ).toBeVisible();
  await modes.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    modes.getByRole("button", { name: "Sign in", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await credentials
    .getByLabel("Email", { exact: true })
    .fill("a@example.invalid");
  await credentials
    .getByLabel("Password", { exact: true })
    .fill("mock-password-123");
  await credentials
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  const code = account.getByRole("form", { name: "Email verification code" });
  await code.getByLabel("Email verification code").fill("123456");
  await code.getByRole("button", { name: "Verify code" }).click();
  await expect(account.getByText("Verifying your session…")).toBeVisible();
  await expect(credentials).toHaveCount(0);
  releaseVerification();
  await expect(account).toBeHidden();
  await expect(page.locator("#app")).not.toHaveAttribute("inert", "");
});

test("Studio account switching isolates the open draft and cloud list @current-studio-account", async ({
  page,
}) => {
  const mock = await mockBackend(page);
  await page.addInitScript(
    ({ key, value }) => localStorage.setItem(key, JSON.stringify(value)),
    { key: authKey, value: mock.sessions.get(a) },
  );
  await page.route(
    "**/rest/v1/rpc/adiguneplanai_has_verified_product_session",
    (route) => route.fulfill({ json: true }),
  );
  await page.route("**/api/account", async (route) => {
    const request = route.request().postDataJSON();
    if (request.step === "guest")
      return route.fulfill({ json: { step: "guest", remainingMs: 0 } });
    if (request.step === "begin") {
      expect(request).toMatchObject({
        mode: "sign-in",
        email: "b@example.invalid",
      });
      return route.fulfill({ json: { step: "verify" } });
    }
    expect(request).toMatchObject({ step: "verify", code: "123456" });
    return route.fulfill({
      json: { step: "signed-in", session: mock.sessions.get(b) },
    });
  });
  await page.goto("/#studio");

  const createDraft = async (name: string) => {
    await page
      .getByRole("button", { name: "New project", exact: true })
      .click();
    await page.locator("#newProjectName").fill(name);
    await page.locator("#createProject").click();
    await expect(page.locator("#projectTree")).toContainText(name);
  };
  const account = page.getByRole("dialog", { name: "Account", exact: true });
  const save = account.getByRole("button", { name: "Save to my cloud" });
  const list = account.getByRole("button", { name: "List cloud projects" });
  await createDraft("First owner's private draft");
  await openAccount(page);
  await save.click();
  await expect(
    account.getByText("Project snapshot saved to cloud."),
  ).toBeVisible();
  await list.click();
  const firstProject = account.getByRole("button", {
    name: /Open .*First owner's private draft/,
  });
  await expect(firstProject).toBeVisible();
  await account.getByRole("button", { name: "Sign out of this app" }).click();
  await expect(
    account.getByRole("heading", {
      name: "Keep your project before signing out",
    }),
  ).toBeVisible();
  await account
    .getByRole("button", { name: "Sign out without saving", exact: true })
    .click();
  await expect(firstProject).toHaveCount(0);

  const credentials = account.getByRole("form", {
    name: "Account credentials",
  });
  await credentials
    .getByLabel("Email", { exact: true })
    .fill("b@example.invalid");
  await credentials
    .getByLabel("Password", { exact: true })
    .fill("mock-password-123");
  await credentials
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  const code = account.getByRole("form", { name: "Email verification code" });
  await code.getByLabel("Email verification code").fill("123456");
  await code.getByRole("button", { name: "Verify code" }).click();
  await expect(account).toBeHidden();
  await expect(page.locator("#projectTree")).not.toContainText(
    "First owner's private draft",
  );
  await openAccount(page);
  await expect(save).toBeDisabled();
  await account.getByRole("button", { name: "Close", exact: true }).click();
  await createDraft("Second owner's private draft");
  await openAccount(page);
  await save.click();
  await expect(
    account.getByText("Project snapshot saved to cloud."),
  ).toBeVisible();
  await list.click();
  await expect(
    account.getByRole("button", {
      name: /Open .*Second owner's private draft/,
    }),
  ).toBeVisible();
  await expect(firstProject).toHaveCount(0);
  expect([...mock.rows.values()].map(({ owner_id }) => owner_id)).toEqual([
    a,
    b,
  ]);
});

test("guest, A and B keep local projects and undo histories isolated; stale cloud loads cannot cross sign-out", async ({
  page,
}) => {
  const mock = await mockBackend(page);
  await page.goto("/#studio");
  await create(page, "Guest project");
  await signIn(page, a);
  await expect(
    page.getByRole("heading", { name: "No project open", exact: true }),
  ).toBeVisible();
  await create(page, "A private");
  await page.locator(".workbench-add-sheet").click();
  await expect(
    page.getByRole("button", { name: "Undo · Header", exact: true }),
  ).toBeEnabled();
  expect(
    mock.calls.filter(
      (call) => call.url.pathname.startsWith("/rest/") && call.method !== "GET",
    ),
  ).toHaveLength(0);
  let dialog = await openAccount(page);
  await dialog
    .getByRole("button", { name: "Save to my cloud", exact: true })
    .click();
  await expect(
    dialog.getByText("Project snapshot saved to cloud.", { exact: true }),
  ).toBeVisible();
  await dialog
    .getByRole("button", { name: "List cloud projects", exact: true })
    .click();
  mock.control.holdOwner = a;
  await dialog
    .getByRole("button", { name: "Open cloud project: A private", exact: true })
    .click();
  await expect.poll(() => Boolean(mock.control.held)).toBe(true);
  await signOut(page);
  await expect(page.locator(".empty-workspace")).toBeVisible();
  await openProjectPanel(page);
  await page
    .getByTestId("project-picker")
    .selectOption({ label: "Guest project" });
  await expect(page.locator(".project-title")).toHaveText("Guest project");
  await expect(
    page.getByRole("button", { name: "Undo · Header", exact: true }),
  ).toBeDisabled();
  await signIn(page, b);
  await expect(
    page.getByRole("heading", { name: "No project open", exact: true }),
  ).toBeVisible();
  await create(page, "B private");
  await mock.control.held!.route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(mock.control.held!.row),
  });
  await expect(page.locator(".project-title")).toHaveText("B private");
  dialog = await openAccount(page);
  await dialog
    .getByRole("button", { name: "List cloud projects", exact: true })
    .click();
  await expect(
    dialog.getByRole("button", {
      name: "Open cloud project: A private",
      exact: true,
    }),
  ).toHaveCount(0);
  expect((await stored(page, b)).projects.map((p) => p.name)).toEqual([
    "B private",
  ]);
  expect((await stored(page, a)).projects.map((p) => p.name)).toEqual([
    "A private",
  ]);
  expect((await stored(page, null)).projects.map((p) => p.name)).toEqual([
    "Guest project",
  ]);
  expect(
    mock.calls
      .filter((call) => call.url.pathname.endsWith("logout"))
      .every((call) => call.url.searchParams.get("scope") === "local"),
  ).toBe(true);
});

test("explicit cloud conflicts, immutable history and failed-save review preserve local recovery", async ({
  page,
}) => {
  const mock = await mockBackend(page);
  await page.goto("/#studio");
  await signIn(page, a);
  await create(page, "Versioned project");
  let dialog = await openAccount(page);
  const save = () =>
    dialog
      .getByRole("button", { name: "Save to my cloud", exact: true })
      .click();
  await save();
  await expect(
    dialog.getByText("Project snapshot saved to cloud.", { exact: true }),
  ).toBeVisible();
  const project = (await stored(page, a)).projects[0],
    key = `${a}:${project.id}`;
  const external = {
    ...mock.rows.get(key)!,
    revision: 2,
    payload: { ...project, name: "Remote revision" },
  };
  mock.rows.set(key, external);
  mock.history.get(key)!.push(structuredClone(external));
  await save();
  await expect(
    dialog.getByRole("button", {
      name: "Replace cloud after review",
      exact: true,
    }),
  ).toBeVisible();
  expect(mock.rows.get(key)!.revision).toBe(2);
  page.once("dialog", (d) => d.accept());
  await dialog
    .getByRole("button", { name: "Replace cloud after review", exact: true })
    .click();
  await expect(
    dialog.getByText("Project snapshot saved to cloud.", { exact: true }),
  ).toBeVisible();
  expect(mock.rows.get(key)!.revision).toBe(3);
  await dialog
    .getByRole("button", { name: "List cloud projects", exact: true })
    .click();
  await dialog
    .getByRole("button", {
      name: "Version history: Versioned project",
      exact: true,
    })
    .click();
  page.once("dialog", (d) => d.accept());
  await dialog
    .getByRole("button", { name: "Open revision 2", exact: true })
    .click();
  await expect(page.locator(".project-title")).toHaveText("Remote revision");
  expect(mock.rows.get(key)!.revision).toBe(3);
  mock.control.failNextWrite = true;
  await save();
  await expect(
    dialog.getByRole("heading", {
      name: "Cloud saves awaiting review",
      exact: true,
    }),
  ).toBeVisible();
  page.once("dialog", (d) => {
    expect(d.type()).toBe("beforeunload");
    d.accept();
  });
  await page.reload();
  await expect(page.locator(".account-dot")).toHaveAttribute(
    "data-account-state",
    "verified",
  );
  dialog = await openAccount(page);
  await expect(
    dialog.getByRole("button", { name: "Save to my cloud", exact: true }),
  ).toBeDisabled();
  await dialog
    .getByRole("button", { name: "Review cloud status", exact: true })
    .click();
  await expect(
    dialog.getByRole("button", {
      name: "Load latest cloud version",
      exact: true,
    }),
  ).toBeVisible();
  expect((await stored(page, a)).projects[0].name).toBe("Remote revision");
});

test("registration/reset stay signed out and verified profiles preserve other product metadata", async ({
  page,
}) => {
  const mock = await mockBackend(page);
  await page.goto("/#studio");
  let dialog = await openAccount(page);
  await dialog.getByRole("button", { name: "Register", exact: true }).click();
  let form = dialog.getByRole("form", {
    name: "Account credentials",
    exact: true,
  });
  await form.getByLabel("Email", { exact: true }).fill("a@example.invalid");
  await form.getByLabel("Password", { exact: true }).fill("mock-password-123");
  await form.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.locator(".account-dot")).toHaveAttribute(
    "data-account-state",
    "guest",
  );
  await dialog
    .getByRole("button", { name: "Reset password", exact: true })
    .click();
  form = dialog.getByRole("form", { name: "Account credentials", exact: true });
  await form.getByLabel("Email", { exact: true }).fill("a@example.invalid");
  await form.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(
    dialog.getByText(
      "If the request is eligible, check your email to continue.",
      { exact: true },
    ),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
  await signIn(page, a);
  dialog = await openAccount(page, "profile");
  const profile = dialog.getByRole("form", {
    name: "Save profile",
    exact: true,
  });
  await profile
    .getByLabel("Display name", { exact: true })
    .fill("My engineering profile");
  await profile
    .getByRole("button", { name: "Save profile", exact: true })
    .click();
  await expect(
    dialog.getByText("Profile saved.", { exact: true }),
  ).toBeVisible();
  expect(mock.users.get(a)!.user_metadata.other_product.display_name).toBe(
    "Preserve me",
  );
  expect(mock.users.get(a)!.user_metadata.adiguneplanai_profile.retained).toBe(
    "keep",
  );
  await dialog.locator('[data-account-view="security"]').click();
  const password = dialog.getByRole("form", {
    name: "Update password",
    exact: true,
  });
  await password
    .getByLabel("New password", { exact: true })
    .fill("mock-updated-password");
  await password
    .getByRole("button", { name: "Update password", exact: true })
    .click();
  await expect(
    dialog.getByText("Password updated.", { exact: true }),
  ).toBeVisible();
  expect(
    mock.calls
      .filter((call) =>
        ["/auth/v1/signup", "/auth/v1/recover"].includes(call.url.pathname),
      )
      .every(
        (call) =>
          call.url.searchParams.get("redirect_to") ===
          "https://adiguneplanai.hephzibahbehulah.com/",
      ),
  ).toBe(true);
});

test("cached sessions never produce a green status for a server-reported anonymous user", async ({
  page,
}) => {
  const mock = await mockBackend(page);
  mock.control.anonymous = true;
  await page.addInitScript(
    (value) =>
      localStorage.setItem("adiguneplanai.auth.v1", JSON.stringify(value)),
    mock.sessions.get(a),
  );
  await page.goto("/#studio");
  await expect(page.locator(".account-dot")).toHaveAttribute(
    "data-account-state",
    "guest",
  );
  expect(
    mock.calls.filter((call) => call.url.pathname.startsWith("/rest/")),
  ).toHaveLength(0);
  expect(
    await page.evaluate((key) => Boolean(localStorage.getItem(key)), authKey),
  ).toBe(true);
});

test("Studio uploads previews and removes an avatar through owner-scoped storage @current-studio-account", async ({
  page,
}) => {
  const mock = await mockBackend(page);
  await page.addInitScript(
    ({ key, value }) => localStorage.setItem(key, JSON.stringify(value)),
    { key: authKey, value: mock.sessions.get(a) },
  );
  await page.route(
    "**/rest/v1/rpc/adiguneplanai_has_verified_product_session",
    (route) => route.fulfill({ json: true }),
  );
  await page.goto("/#studio");
  const dialog = await openAccount(page, "profile");
  const form = dialog.getByRole("form", { name: "Upload avatar", exact: true });
  const preview = form.locator(".account-avatar-preview");
  await form.getByLabel("Avatar image", { exact: true }).setInputFiles({
    name: "avatar.png",
    mimeType: "image/png",
    buffer: Buffer.from(avatarImages.png, "base64"),
  });
  await expect(preview).toHaveAttribute("src", /^blob:/);
  await form
    .getByRole("button", { name: "Upload avatar", exact: true })
    .click();
  await expect(
    dialog.getByText("Avatar uploaded.", { exact: true }),
  ).toBeVisible();
  const [path] = mock.avatars.keys();
  expect(path).toMatch(new RegExp(`^${a}/`));
  expect(mock.avatars.size).toBe(1);
  await expect(preview).toHaveAttribute(
    "src",
    new RegExp(`/adiguneplanai-avatars/${a}/`),
  );
  await expect
    .poll(() =>
      preview.evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBeGreaterThan(0);
  await form
    .getByRole("button", { name: "Remove avatar", exact: true })
    .click();
  await expect(
    dialog.getByText("Avatar removed.", { exact: true }),
  ).toBeVisible();
  await expect(preview).toHaveCount(0);
  expect(mock.avatars.size).toBe(0);
  expect(mock.users.get(a)?.user_metadata.other_product.display_name).toBe(
    "Preserve me",
  );
});

test("avatar previews validate image content and upload/remove only in the verified owner's private bucket", async ({
  page,
}) => {
  const mock = await mockBackend(page);
  await page.goto("/#studio");
  await signIn(page, a);
  const dialog = await openAccount(page);
  const upload = dialog.getByRole("form", {
    name: "Upload avatar",
    exact: true,
  });
  await upload.getByLabel("Avatar image", { exact: true }).setInputFiles({
    name: "avatar.png",
    mimeType: "image/png",
    buffer: Buffer.from(avatarImages.png, "base64"),
  });
  await expect(
    upload.getByRole("button", { name: "Upload avatar", exact: true }),
  ).toBeEnabled();
  await upload
    .getByRole("button", { name: "Upload avatar", exact: true })
    .click();
  await expect(
    dialog.getByText("Avatar uploaded.", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".profile-avatar")).toHaveAttribute(
    "src",
    new RegExp(`/adiguneplanai-avatars/${a}/`),
  );
  expect(mock.avatars.size).toBe(1);
  expect(mock.users.get(a)!.user_metadata.other_product.display_name).toBe(
    "Preserve me",
  );
  await upload.getByLabel("Avatar image", { exact: true }).setInputFiles({
    name: "fake.png",
    mimeType: "image/png",
    buffer: Buffer.from("<svg onload='alert(1)' />"),
  });
  await expect(
    dialog.getByText(
      "Choose a valid PNG, JPEG or WebP image within the stated size limits.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    upload.getByRole("button", { name: "Upload avatar", exact: true }),
  ).toBeDisabled();
  expect(mock.avatars.size).toBe(1);
  await upload
    .getByRole("button", { name: "Remove avatar", exact: true })
    .click();
  await expect(
    dialog.getByText("Avatar removed.", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".profile-avatar")).toHaveCount(0);
  expect(mock.avatars.size).toBe(0);
});

test("transient same-account verification failures preserve local editing and disable cloud until reverified", async ({
  page,
}) => {
  const mock = await mockBackend(page);
  await page.goto("/#studio");
  await signIn(page, a);
  await create(page, "Offline A");
  mock.control.failVerify = true;
  await page.evaluate((value) => {
    const channel = new BroadcastChannel("adiguneplanai.auth.v1");
    channel.postMessage({ event: "TOKEN_REFRESHED", session: value });
    channel.close();
  }, mock.sessions.get(a));
  await expect(page.locator(".account-dot")).toHaveAttribute(
    "data-account-state",
    "unverified",
  );
  await expect(page.locator(".project-title")).toHaveText("Offline A");
  await page.locator(".workbench-add-sheet").click();
  expect((await stored(page, a)).projects[0].pages).toHaveLength(2);
  const dialog = await openAccount(page);
  await expect(
    dialog.getByRole("button", { name: "Save to my cloud", exact: true }),
  ).toBeDisabled();
  await expect(
    dialog.getByRole("button", { name: "List cloud projects", exact: true }),
  ).toBeDisabled();
  mock.control.failVerify = false;
  await dialog
    .getByRole("button", { name: "Verify session again", exact: true })
    .click();
  await expect(page.locator(".account-dot")).toHaveAttribute(
    "data-account-state",
    "verified",
  );
  expect((await stored(page, a)).projects[0].name).toBe("Offline A");
  expect((await stored(page, null)).projects).toHaveLength(0);
  expect(
    mock.calls.filter(
      (call) => call.url.pathname.startsWith("/rest/") && call.method !== "GET",
    ),
  ).toHaveLength(0);
});

test("compact owner toolbar has one settings/help control and searches actual local projects and pages", async ({
  page,
}) => {
  await mockBackend(page);
  await page.goto("/#studio");
  await create(page, "Alpha");
  await page.locator(".workbench-add-sheet").click();
  await create(page, "Beta");
  await selectMenuTab(page, "Settings");
  await page
    .locator(".workbench-toolbar")
    .getByRole("button", { name: "Search workspace", exact: true })
    .click();
  const search = page.getByRole("dialog", {
    name: "Search workspace",
    exact: true,
  });
  await search
    .getByLabel("Project or page name", { exact: true })
    .fill("Sheet 2");
  await search
    .getByRole("button", { name: "Sheet 2 · Alpha", exact: true })
    .click();
  await selectMenuTab(page, "Settings");
  await expect(page.locator(".project-title")).toHaveText("Alpha");
  await expect(
    page.getByRole("application", { name: "Sheet 2", exact: true }),
  ).toBeVisible();
  await expect(
    page
      .locator(".workbench-rail-right")
      .getByRole("button", { name: "Settings", exact: true }),
  ).toHaveCount(1);
  await expect(
    page
      .locator(".workbench-command-popover .ribbon-tabs")
      .getByRole("button", { name: "Settings", exact: true }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "Help", exact: true }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("combobox", { name: "Language", exact: true }),
  ).toHaveCount(1);
  await page.setViewportSize({ width: 390, height: 844 });
  const boxes = await page
    .locator(".owner-toolbar > button")
    .evaluateAll((elements) =>
      elements
        .filter((element) => getComputedStyle(element).display !== "none")
        .map((element) => {
          const r = element.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height };
        }),
    );
  expect(boxes.length).toBeGreaterThan(0);
  for (const box of boxes) {
    expect(box.width).toBeGreaterThanOrEqual(29);
    expect(box.height).toBeGreaterThanOrEqual(36);
  }
  for (let i = 1; i < boxes.length; i++)
    if (boxes[i].y === boxes[i - 1].y)
      expect(
        boxes[i].x - (boxes[i - 1].x + boxes[i - 1].width),
      ).toBeGreaterThanOrEqual(5);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("account retry waits use the server interval, survive reopen and suppress duplicate submissions @current-studio-account", async ({
  page,
}) => {
  await mockBackend(page);
  let requests = 0;
  await page.route("**/api/account", async (route) => {
    const request = route.request().postDataJSON();
    if (request.step === "guest")
      return route.fulfill({ json: { step: "guest", remainingMs: 0 } });
    requests++;
    if (requests === 1)
      return route.fulfill({
        status: 429,
        json: {
          error: "wait-and-retry",
          retrySource: "provider",
          retryAfterSeconds: 3,
        },
      });
    return route.fulfill({ json: { step: "verify" } });
  });
  await page.goto("/#studio");
  await page
    .locator("#eplan-workspace-gate")
    .getByRole("button", { name: "Sign in" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Account", exact: true });
  const form = dialog.getByRole("form", { name: "Account credentials" });
  await form.getByLabel("Email", { exact: true }).fill("a@example.invalid");
  await form.getByLabel("Password", { exact: true }).fill("mock-password-123");
  await form
    .getByRole("button", { name: "Show password", exact: true })
    .click();
  await expect(form.getByLabel("Password", { exact: true })).toHaveAttribute(
    "type",
    "text",
  );
  await page.clock.install();
  await form.evaluate((element) => {
    (element as HTMLFormElement).requestSubmit();
    (element as HTMLFormElement).requestSubmit();
  });
  await expect(dialog.getByRole("status")).toContainText("3 s");
  expect(requests).toBe(1);
  await expect(
    form.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeDisabled();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page
    .locator("#eplan-workspace-gate")
    .getByRole("button", { name: "Sign in" })
    .click();
  await expect(
    form.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeDisabled();
  await page.clock.runFor(4000);
  await form.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    dialog.getByRole("form", { name: "Email verification code" }),
  ).toBeVisible();
  expect(requests).toBe(2);
});

for (const locale of ["en", "de", "yo", "pcm"]) {
  test(`compact account remains reachable in ${locale} on phones and desktop @current-studio-account`, async ({
    page,
  }) => {
    await mockBackend(page);
    await page.addInitScript(
      (language) => localStorage.setItem("hb-eplan-language", language),
      locale,
    );
    await page.route("**/api/account", async (route) =>
      route.fulfill({ json: { step: "guest", remainingMs: 0 } }),
    );
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 568 });
      await page.goto("/#studio");
      await page.locator("#eplan-workspace-gate button").click();
      const dialog = page.locator(".account-dialog");
      await expect(dialog).toBeVisible();
      const box = await dialog.boundingBox();
      expect(box!.width).toBeLessThanOrEqual(Math.min(420, width - 20));
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height).toBeLessThanOrEqual(568);
      await expect(dialog.locator(".account-password-toggle")).toBeVisible();
      if (locale === "en" && width !== 390)
        await page.screenshot({
          path: `test-results/account-compact-${locale}-${width}.png`,
        });
      await dialog.locator("header button").click();
      await expect(dialog).toBeHidden();
      await page.locator("#eplan-workspace-gate button").click();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
  });
}

test("explicit device snapshots and native downloads preserve the project without creating cloud writes @current-studio-account", async ({
  page,
}) => {
  page.on("dialog", (prompt) => prompt.accept());
  const mock = await mockBackend(page);
  await page.addInitScript(
    ({ key, value }) => localStorage.setItem(key, JSON.stringify(value)),
    { key: authKey, value: mock.sessions.get(a) },
  );
  await page.route(
    "**/rest/v1/rpc/adiguneplanai_has_verified_product_session",
    (route) => route.fulfill({ json: true }),
  );
  await page.goto("/#studio");
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.locator("#newProjectName").fill("Explicit private device project");
  await page.locator("#createProject").click();
  await page.locator('[data-project-section="A2"]').click();
  await page.locator("#newSheet").click();
  await page.locator("#sheetDialog [data-new-sheet]").first().click();
  await page
    .locator('[data-section-container="A2"] [data-sheet]')
    .last()
    .click();
  const dialog = await openAccount(page);
  await expect(
    dialog.getByRole("form", { name: "Upload avatar", exact: true }),
  ).toBeHidden();
  await dialog
    .getByRole("button", { name: "Save in this browser", exact: true })
    .click();
  await expect(
    dialog.getByText("Snapshot saved on this browser for this account.", {
      exact: true,
    }),
  ).toBeVisible();
  expect(mock.rows.size).toBe(0);
  const download = page.waitForEvent("download");
  await dialog
    .getByRole("button", { name: "Download a file", exact: true })
    .click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.adigun\.json$/);
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  const nativeText = Buffer.concat(chunks).toString("utf8");
  expect(nativeText).not.toContain(mock.sessions.get(a)!.access_token);
  expect(nativeText).not.toContain(mock.sessions.get(a)!.refresh_token);
  const native = JSON.parse(nativeText);
  expect(native.project).toBe("Explicit private device project");
  await page.reload();
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(0);
  await openAccount(page);
  await expect(
    dialog.getByRole("button", { name: "Open browser snapshot", exact: true }),
  ).toBeEnabled();
  await dialog
    .getByRole("button", { name: "Open browser snapshot", exact: true })
    .click();
  await expect(page.locator("#projectTree")).toContainText(
    "Explicit private device project",
  );
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(1);
  await dialog.locator('[data-account-view="profile"]').click();
  await expect(
    dialog.getByRole("form", { name: "Upload avatar", exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Save to my cloud", exact: true }),
  ).toBeHidden();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page.locator("#openFile").setInputFiles({
    name: file.suggestedFilename(),
    mimeType: "application/json",
    buffer: Buffer.from(nativeText),
  });
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(1);
  expect(mock.rows.size).toBe(0);
  await page.route("**/api/account", async (route) => {
    const request = route.request().postDataJSON();
    if (request.step === "guest")
      return route.fulfill({ json: { step: "guest", remainingMs: 0 } });
    if (request.step === "begin")
      return route.fulfill({ json: { step: "verify" } });
    return route.fulfill({
      json: { step: "signed-in", session: mock.sessions.get(b) },
    });
  });
  await openAccount(page);
  await dialog
    .getByRole("button", { name: "Sign out of this app", exact: true })
    .click();
  const keepDraft = dialog.getByRole("button", {
    name: "Save in this browser then sign out",
    exact: true,
  });
  if (await keepDraft.isVisible()) await keepDraft.click();
  const credentials = dialog.getByRole("form", { name: "Account credentials" });
  await credentials
    .getByLabel("Email", { exact: true })
    .fill("b@example.invalid");
  await credentials
    .getByLabel("Password", { exact: true })
    .fill("mock-password-123");
  await credentials
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  await dialog
    .getByRole("textbox", { name: "Email verification code", exact: true })
    .fill("123456");
  await dialog
    .getByRole("button", { name: "Verify code", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(0);
  await openAccount(page);
  await expect(
    dialog.getByRole("button", { name: "Open browser snapshot", exact: true }),
  ).toBeDisabled();
});

async function installPrivacyScenario(page: Page, nativePicker = false) {
  const backend = await mockBackend(page, nativePicker);
  let requested = a;
  const accountRequests = { begin: 0, verify: 0 };
  await page.route(
    "**/rest/v1/rpc/adiguneplanai_has_verified_product_session",
    (route) => route.fulfill({ json: true }),
  );
  await page.route("**/api/account", async (route) => {
    const request = route.request().postDataJSON();
    if (request.step === "guest")
      return route.fulfill({ json: { step: "guest", remainingMs: 240_000 } });
    if (request.step === "begin") {
      accountRequests.begin++;
      requested = request.email === "b@example.invalid" ? b : a;
      return route.fulfill({ json: { step: "verify" } });
    }
    accountRequests.verify++;
    return route.fulfill({
      json: { step: "signed-in", session: backend.sessions.get(requested) },
    });
  });
  return Object.assign(backend, { accountRequests });
}
async function privacySignIn(page: Page, id: string) {
  const dialog = await openAccount(page, "profile");
  const credentials = dialog.getByRole("form", {
    name: "Account credentials",
    exact: true,
  });
  await credentials
    .getByLabel("Email", { exact: true })
    .fill(id === a ? "a@example.invalid" : "b@example.invalid");
  await credentials
    .getByLabel("Password", { exact: true })
    .fill("mock-password-123");
  await credentials
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  await dialog
    .getByRole("textbox", { name: "Email verification code", exact: true })
    .fill("123456");
  await dialog
    .getByRole("button", { name: "Verify code", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#app")).not.toHaveAttribute("inert", "");
}
async function privacySignOut(page: Page) {
  const dialog = await openAccount(page);
  await dialog
    .getByRole("button", { name: "Sign out of this app", exact: true })
    .click();
  const choice = dialog.getByRole("button", {
    name: "Sign out without saving",
    exact: true,
  });
  if (await choice.isVisible()) await choice.click();
  await expect(
    dialog.getByRole("form", { name: "Account credentials" }),
  ).toBeVisible();
}
async function privacyProject(page: Page, name: string) {
  await expect(page.locator("#app")).not.toHaveAttribute("inert", "", {
    timeout: 15000,
  });
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.locator("#newProjectName").fill(name);
  await page.locator("#createProject").click();
  await page.locator('[data-project-section="A2"]').click();
  await page.locator("#newSheet").click();
  await page.locator("#sheetDialog [data-new-sheet]").first().click();
  await page
    .locator('[data-section-container="A2"] [data-sheet]')
    .last()
    .click();
  await expect(page.locator("#projectTree")).toContainText(name);
}

test("same-browser guest and private drafts remain bound across A logout B login and explicit A recovery @current-studio-account @account-privacy", async ({
  page,
}) => {
  page.on("dialog", (prompt) => prompt.accept());
  const mock = await installPrivacyScenario(page);
  const legacy = JSON.stringify({
    unknownLegacy: "Legacy Alpha secret",
    bytes: "preserve-me",
  });
  await page.addInitScript(
    (value) => localStorage.setItem("adiguneplanai.projects.v1", value),
    legacy,
  );
  await page.goto("/#studio");
  await privacyProject(page, "Guest Alpha secret");

  await privacySignIn(page, a);
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(0);
  let dialog = await openAccount(page);
  await expect(
    dialog.getByRole("button", {
      name: /Import my bound guest draft: Guest Alpha secret/,
    }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await privacyProject(page, "Private Alpha secret");
  dialog = await openAccount(page);
  await dialog
    .getByRole("button", { name: "Save in this browser", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "Save to my cloud", exact: true })
    .click();
  await expect(
    dialog.getByText("Project snapshot saved to cloud.", { exact: true }),
  ).toBeVisible();
  await privacySignOut(page);
  await expect(page.locator("#projectTree")).not.toContainText("Alpha secret");
  await privacySignIn(page, b);
  dialog = await openAccount(page);
  await dialog
    .getByRole("button", { name: "List cloud projects", exact: true })
    .click();
  await expect(dialog.getByText(/Alpha secret|Legacy Alpha/)).toHaveCount(0);
  await expect(
    dialog.getByRole("button", {
      name: /Import my bound guest draft|Open my preserved tab draft/,
    }),
  ).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: "Open browser snapshot", exact: true }),
  ).toBeDisabled();
  expect(
    await page.evaluate(() =>
      localStorage.getItem("adiguneplanai.projects.v1"),
    ),
  ).toBe(legacy);
  await privacySignOut(page);
  await privacySignIn(page, a);
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(0);
  dialog = await openAccount(page);
  await dialog
    .getByRole("button", {
      name: /Open my preserved tab draft: Private Alpha secret/,
    })
    .click();
  await expect(page.locator("#projectTree")).toContainText(
    "Private Alpha secret",
  );
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(1);
  await dialog
    .getByRole("button", {
      name: /Import my bound guest draft: Guest Alpha secret/,
    })
    .click();
  await expect(page.locator("#projectTree")).toContainText(
    "Guest Alpha secret",
  );
  await expect(
    dialog.getByRole("button", { name: /Import my bound guest draft/ }),
  ).toHaveCount(0);
  expect([...mock.rows.values()].map((row) => row.owner_id)).toEqual([a]);
});

test("history return and a second tab revalidate B instead of exposing A's cached canvas @current-studio-account @account-privacy", async ({
  page,
  context,
}) => {
  page.on("dialog", (prompt) => prompt.accept());
  const mock = await installPrivacyScenario(page);
  await page.addInitScript(() => {
    Object.assign(window, { __realPageShowPersisted: null });
    window.addEventListener("pageshow", (event) => {
      if (event.isTrusted)
        Object.assign(window, { __realPageShowPersisted: event.persisted });
    });
  });
  await page.addInitScript(
    ({ key, value }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify(value));
    },
    { key: authKey, value: mock.sessions.get(a) },
  );
  await page.goto("/#studio");
  await privacyProject(page, "Cached Alpha secret");
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: true }),
    ),
  );
  await expect(page.locator("html")).toHaveAttribute(
    "data-eplan-account-suspended",
    "true",
  );
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(0);
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    ),
  );
  await openAccount(page);
  await expect(
    page.getByRole("button", {
      name: /Open my preserved tab draft: Cached Alpha secret/,
    }),
  ).toBeVisible();
  await page
    .getByRole("dialog", { name: "Account", exact: true })
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await page.goto("/?history-check=1");
  const other = await context.newPage();
  const otherMock = await installPrivacyScenario(other);
  for (const [id, value] of mock.sessions) otherMock.sessions.set(id, value);
  await other.goto("/#studio");
  await other.bringToFront();
  const otherDialog = await openAccount(other, "profile");
  await expect(
    otherDialog.getByText("a@example.invalid", { exact: true }),
  ).toBeVisible();
  await otherDialog.getByRole("button", { name: "Close", exact: true }).click();
  await privacySignOut(other);
  await privacySignIn(other, b);
  await page.bringToFront();
  await page.goBack();
  const restoredFromCache = await page.evaluate(
    () =>
      (window as unknown as { __realPageShowPersisted: boolean | null })
        .__realPageShowPersisted === true,
  );
  console.log(
    JSON.stringify({
      actualHistoryReturn: true,
      bfcacheHit: restoredFromCache,
    }),
  );
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(0);
  const account = await openAccount(page);
  await expect(
    account.getByText("b@example.invalid", { exact: true }),
  ).toBeVisible();
  await expect(account.getByText(/Cached Alpha secret/)).toHaveCount(0);
  await expect(
    account.getByRole("button", {
      name: /Open my preserved tab draft|Import my bound guest draft/,
    }),
  ).toHaveCount(0);
  await other.close();
});

test("manual native Save names the real project, cancels cleanly, copies identity and chooses real destinations @current-studio-account @account-named-save", async ({
  page,
}) => {
  test.setTimeout(60_000);
  page.on("dialog", (prompt) => prompt.accept());
  const mock = await installPrivacyScenario(page);
  await page.goto("/#studio");
  await privacySignIn(page, a);
  await privacyProject(page, "Before rename");
  const native = () =>
    page.evaluate(
      (owner) =>
        (
          window as unknown as {
            AdigunCompactCloud: {
              getProject: (id: string) => {
                project: string;
                projectId: string;
              };
            };
          }
        ).AdigunCompactCloud.getProject(owner),
      a,
    );
  const before = await native();
  await page.getByRole("button", { name: "Save project", exact: true }).click();
  const save = page.getByRole("dialog", { name: "Save project", exact: true });
  await save.getByLabel("Project name", { exact: true }).fill("Cancelled name");
  await save.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(await native()).toMatchObject({
    project: before.project,
    projectId: before.projectId,
  });
  await page.keyboard.press("Control+s");
  await save
    .getByLabel("Project name", { exact: true })
    .fill("Named native copy");
  await save.getByLabel("Save as a new copy", { exact: true }).check();
  const downloading = page.waitForEvent("download");
  await save
    .getByRole("button", { name: "Download a file", exact: true })
    .click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe("Named-native-copy.adigun.json");
  const stream = await file.createReadStream(),
    chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  const text = Buffer.concat(chunks).toString("utf8"),
    payload = JSON.parse(text);
  expect(payload.project).toBe("Named native copy");
  expect(payload.projectId).not.toBe(before.projectId);
  expect(
    await page.evaluate(
      (owner) =>
        (
          window as unknown as {
            AdigunCompactCloud: { hasUnsavedChanges: (id: string) => boolean };
          }
        ).AdigunCompactCloud.hasUnsavedChanges(owner),
      a,
    ),
  ).toBe(true);
  expect(text).not.toContain(mock.sessions.get(a)!.access_token);
  await page.getByRole("button", { name: "Save project", exact: true }).click();
  await save
    .getByLabel("Project name", { exact: true })
    .fill("Cancelled device rename");
  await save
    .getByRole("button", { name: "Browser or cloud destinations", exact: true })
    .click();
  const cancelledAccount = page.getByRole("dialog", {
    name: "Account",
    exact: true,
  });
  await expect(page.locator("#projectTree")).toContainText("Named native copy");
  await cancelledAccount
    .getByRole("button", { name: "Close", exact: true })
    .click();
  expect(await native()).toMatchObject({
    project: "Named native copy",
    projectId: payload.projectId,
  });
  await page.getByRole("button", { name: "Save project", exact: true }).click();
  await save
    .getByLabel("Project name", { exact: true })
    .fill("Device named project");
  await save
    .getByRole("button", { name: "Browser or cloud destinations", exact: true })
    .click();
  const account = page.getByRole("dialog", { name: "Account", exact: true });
  await expect(
    account.locator('[data-account-view="projects"]'),
  ).toHaveAttribute("aria-pressed", "true");
  await account
    .getByRole("button", { name: "Save in this browser", exact: true })
    .click();
  await expect(
    account.getByText("Snapshot saved on this browser for this account.", {
      exact: true,
    }),
  ).toBeVisible();
  expect(await native()).toMatchObject({
    project: "Device named project",
    projectId: payload.projectId,
  });
  await expect(page.locator("#projectTree")).toContainText(
    "Device named project",
  );
  expect(mock.rows.size).toBe(0);
  await account.getByRole("button", { name: "Close", exact: true }).click();
  await page.locator("#openFile").setInputFiles({
    name: file.suggestedFilename(),
    mimeType: "application/json",
    buffer: Buffer.from(text),
  });
  await expect(page.locator("#projectTree")).toContainText("Named native copy");
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(1);
  await page.getByRole("button", { name: "Save project", exact: true }).click();
  const yorubaName = "Ìmọ̀ ẹ̀rọ";
  await save.getByLabel("Project name", { exact: true }).fill(yorubaName);
  const unicodeDownload = page.waitForEvent("download");
  await save
    .getByRole("button", { name: "Download a file", exact: true })
    .click();
  expect((await unicodeDownload).suggestedFilename()).toBe(
    yorubaName.normalize("NFC").replace(/ /g, "-") + ".adigun.json",
  );
  expect(
    await page.evaluate(
      (owner) =>
        (
          window as unknown as {
            AdigunCompactCloud: { hasUnsavedChanges: (id: string) => boolean };
          }
        ).AdigunCompactCloud.hasUnsavedChanges(owner),
      a,
    ),
  ).toBe(true);
});

test("a login in another document cannot claim this document's guest draft @current-studio-account @account-privacy", async ({
  page,
  context,
}) => {
  page.on("dialog", (prompt) => prompt.accept());
  const mock = await installPrivacyScenario(page);
  await page.goto("/#studio");
  await privacyProject(page, "Origin guest secret");
  const other = await context.newPage();
  other.on("dialog", (prompt) => prompt.accept());
  const otherMock = await installPrivacyScenario(other);
  for (const [id, value] of mock.sessions) otherMock.sessions.set(id, value);
  await other.goto("/#studio");
  await other.bringToFront();
  await privacySignIn(other, a);
  await page.bringToFront();
  const dialog = await openAccount(page);
  await expect(
    dialog.getByRole("button", { name: "List cloud projects", exact: true }),
  ).toBeVisible();
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: /Import my bound guest draft/ }),
  ).toHaveCount(0);
  await expect(
    dialog.getByText("Origin guest secret", { exact: false }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }),
  ).toBe(true);
  await expect(page.locator("#guestDraftRecovery")).toBeHidden();
  expect(mock.rows.size).toBe(0);
  await other.close();
});

test("native picker cancellation preserves identity and makes no hidden browser or cloud writes @current-studio-account @account-file-picker", async ({
  page,
}) => {
  page.on("dialog", (prompt) => prompt.accept());
  const mock = await installPrivacyScenario(page, true);
  await page.addInitScript(() => {
    const state = {
      cancel: true,
      calls: 0,
      writes: [] as string[],
      closed: 0,
      activation: [] as boolean[],
    };
    Object.assign(window, {
      __nativePicker: state,
      showSaveFilePicker: async () => {
        state.calls++;
        state.activation.push(navigator.userActivation.isActive);
        if (state.cancel)
          throw new DOMException("User cancelled", "AbortError");
        return {
          createWritable: async () => ({
            write: async (value: string) => {
              state.writes.push(value);
            },
            close: async () => {
              state.closed++;
            },
            abort: async () => {},
          }),
        };
      },
    });
  });
  await page.goto("/#studio");
  await privacySignIn(page, a);
  await privacyProject(page, "Picker original");
  const native = () =>
    page.evaluate(
      (owner) =>
        (
          window as unknown as {
            AdigunCompactCloud: {
              getProject: (id: string) => {
                project: string;
                projectId: string;
              };
            };
          }
        ).AdigunCompactCloud.getProject(owner),
      a,
    );
  const original = await native();
  const browserCopies = () =>
    page.evaluate(() =>
      Object.keys(localStorage)
        .filter((key) => key.includes(".device-snapshot."))
        .map((key) => [key, localStorage.getItem(key)]),
    );
  const copies = await browserCopies();
  await page.getByRole("button", { name: "Save project", exact: true }).click();
  const dialog = page.getByRole("dialog", {
    name: "Save project",
    exact: true,
  });
  await dialog
    .getByLabel("Project name", { exact: true })
    .fill("Cancelled picker name");
  await dialog.getByLabel("Save as a new copy", { exact: true }).check();
  await dialog
    .getByRole("button", { name: "Save on this device…", exact: true })
    .click();
  // The dialog close event is queued. Observe the actual picker attempt first;
  // the original project also matches before the close handler has started.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { __nativePicker: { calls: number } })
            .__nativePicker.calls,
      ),
    )
    .toBe(1);
  await expect
    .poll(async () => (await native()).project)
    .toBe(original.project);
  expect((await native()).projectId).toBe(original.projectId);
  expect(await browserCopies()).toEqual(copies);
  expect(mock.rows.size).toBe(0);
  const cancelled = await page.evaluate(
    () =>
      (
        window as unknown as {
          __nativePicker: {
            writes: string[];
            calls: number;
            activation: boolean[];
          };
        }
      ).__nativePicker,
  );
  expect(cancelled.calls).toBe(1);
  expect(cancelled.writes).toHaveLength(0);
  expect(cancelled.activation).toEqual([true]);
  await page.evaluate(() => {
    (
      window as unknown as { __nativePicker: { cancel: boolean } }
    ).__nativePicker.cancel = false;
  });
  await page.getByRole("button", { name: "Save project", exact: true }).click();
  await dialog.getByLabel("Project name", { exact: true }).fill("Ìmọ̀ tuntun");
  await dialog.getByLabel("Save as a new copy", { exact: true }).check();
  await dialog
    .getByRole("button", { name: "Save on this device…", exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { __nativePicker: { closed: number } })
            .__nativePicker.closed,
      ),
    )
    .toBe(1);
  const saved = await native();
  expect(saved.project).toBe("Ìmọ̀ tuntun");
  expect(saved.projectId).not.toBe(original.projectId);
  const written = await page.evaluate(
    () =>
      (window as unknown as { __nativePicker: { writes: string[] } })
        .__nativePicker.writes,
  );
  expect(JSON.parse(written[0])).toMatchObject({
    project: saved.project,
    projectId: saved.projectId,
  });
  expect(await browserCopies()).toEqual(copies);
  expect(mock.rows.size).toBe(0);
});

test("same-document anonymous draft resumes explicitly and every retained dirty draft warns before unload @current-studio-account @account-continuity", async ({
  page,
}) => {
  page.on("dialog", (prompt) => prompt.accept());
  const mock = await installPrivacyScenario(page);
  await page.goto("/#studio");
  await privacyProject(page, "Guest continuity kept");
  const warns = () =>
    page.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: true }),
    ),
  );
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(0);
  expect(await warns()).toBe(true);
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    ),
  );
  const recovery = page.getByRole("button", {
    name: "Resume my guest draft: Guest continuity kept",
    exact: true,
  });
  await expect(recovery).toBeVisible();
  await recovery.click();
  await expect(page.locator("#projectTree")).toContainText(
    "Guest continuity kept",
  );
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(1);
  expect(await warns()).toBe(true);
  await privacySignIn(page, a);
  await expect(page.locator("#projectTree [data-sheet]")).toHaveCount(0);
  expect(await warns()).toBe(true);
  await expect(recovery).toBeHidden();
  expect(mock.rows.size).toBe(0);
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).some((k) => k.includes(".device-snapshot.")),
    ),
  ).toBe(false);
});

test("verification step survives Close and refresh without credentials or automatic resend @current-studio-account @account-continuity", async ({
  page,
}) => {
  const mock = await installPrivacyScenario(page);
  await page.goto("/#studio");
  let dialog = await openAccount(page, "profile");
  const form = dialog.getByRole("form", {
    name: "Account credentials",
    exact: true,
  });
  await form.getByLabel("Email", { exact: true }).fill("a@example.invalid");
  await form.getByLabel("Password", { exact: true }).fill("mock-password-123");
  await form.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    dialog.getByRole("textbox", {
      name: "Email verification code",
      exact: true,
    }),
  ).toBeVisible();
  expect(mock.accountRequests.begin).toBe(1);
  const saved = await page.evaluate(() =>
    sessionStorage.getItem("adiguneplanai.account-verification-progress.v1"),
  );
  expect(saved).not.toContain("a@example.invalid");
  expect(saved).not.toContain("mock-password-123");
  expect(saved).not.toContain("123456");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  dialog = await openAccount(page, "profile");
  await expect(
    dialog.getByRole("textbox", {
      name: "Email verification code",
      exact: true,
    }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page.reload();
  dialog = await openAccount(page, "profile");
  await expect(
    dialog.getByRole("textbox", {
      name: "Email verification code",
      exact: true,
    }),
  ).toBeVisible();
  expect(mock.accountRequests.begin).toBe(1);
  await dialog
    .getByRole("textbox", { name: "Email verification code", exact: true })
    .fill("123456");
  await dialog
    .getByRole("button", { name: "Verify code", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  expect(mock.accountRequests.begin).toBe(1);
  expect(mock.accountRequests.verify).toBe(1);
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("adiguneplanai.account-verification-progress.v1"),
    ),
  ).toBeNull();
});
