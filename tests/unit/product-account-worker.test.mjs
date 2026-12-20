import assert from "node:assert/strict";
import { test, mock } from "node:test";
import { createProductWorker } from "../../apps/account-worker/index.mjs";
import worker from "../../apps/account-worker/account.mjs";
import { createBotHandler } from "../../apps/bot-worker/handler.mjs";

const origin = "https://preview.example.com";
const gateway = createProductWorker({ fetch: createBotHandler("") });

test("hosted help is dispatched to the API and requires authentication", async () => {
  const url = "https://adiguneplanai.hephzibahbehulah.com";
  const response = await gateway.fetch(
    new Request(`${url}/api/adigun-bot/help`, {
      method: "POST",
      headers: { Origin: url },
    }),
    {},
  );
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), { code: "signedOut" });
});

test("release entry and manifest bypass caches while versioned assets retain caching", async () => {
  const assetEnvironment = {
    ASSETS: {
      fetch: async () =>
        new Response("asset", {
          headers: { "Cache-Control": "public, max-age=3600" },
        }),
    },
  };
  for (const path of [
    "/",
    "/index.html",
    "/build-info.json",
    "/cad-engine.js?v=abc",
  ]) {
    const response = await gateway.fetch(
      new Request(origin + path),
      assetEnvironment,
    );
    assert.equal(await response.text(), "asset");
    assert.equal(
      response.headers.get("Cache-Control"),
      path.includes("?v=") ? "public, max-age=3600" : "no-store",
    );
  }
});
const email = "reader@example.com";
const password = "A separate SPS password";
const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "test-key",
  ACCOUNT_SECRET: "test-encryption-key",
  ACCOUNT_RPC_PROOF: "test-rpc-proof",
  ACCOUNT_LIMITER: { limit: async () => ({ success: true }) },
};

function post(data, cookie = "", from = origin) {
  return worker.fetch(
    new Request(origin + "/api/account", {
      method: "POST",
      headers: {
        Origin: from,
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
    }),
    env,
  );
}
const begin = (mode, value = password) =>
  post({ step: "begin", mode, email, password: value });
const verify = (cookie, code = "123456") =>
  post({ step: "verify", code }, cookie);
const cookieFrom = (response) =>
  response.headers.get("Set-Cookie").split(";")[0];

test("product registration and every sign-in require email OTP before releasing a session", async () => {
  let account;
  let sent = 0;
  const mocked = mock.method(globalThis, "fetch", async (url, init) => {
    const payload = JSON.parse(init.body);
    if (url.pathname === "/auth/v1/otp") {
      assert.equal(payload.email, email);
      assert.equal(payload.create_user, !account);
      sent++;
      return Response.json({});
    }
    if (url.pathname === "/auth/v1/verify") {
      assert.equal(payload.email, email);
      if (payload.token !== "123456") return Response.json({}, { status: 403 });
      return Response.json({
        access_token: "auth-access",
        refresh_token: "auth-refresh",
        user: { id: "test", email, email_confirmed_at: "2026-11-22" },
      });
    }
    assert.equal(init.headers["Content-Profile"], "public");
    assert.equal(payload.worker_proof, env.ACCOUNT_RPC_PROOF);
    assert.match(payload.password_proof, /^[a-f0-9]{64}$/);
    if (url.pathname.endsWith("/adiguneplanai_check_product_password")) {
      assert.equal(init.headers.Authorization, undefined);
      return Response.json(account === payload.password_proof);
    }
    assert.equal(init.headers.Authorization, "Bearer auth-access");
    if (url.pathname.endsWith("/adiguneplanai_activate_product_account")) {
      account = payload.password_proof;
      return Response.json(true);
    }
    if (url.pathname.endsWith("/adiguneplanai_reset_product_password")) {
      account = payload.password_proof;
      return Response.json(true);
    }
    assert.ok(url.pathname.endsWith("/adiguneplanai_verify_product_session"));
    return Response.json(account === payload.password_proof);
  });
  try {
    assert.equal(
      (await post({ step: "begin" }, "", "https://another-product.example.com"))
        .status,
      403,
    );
    assert.equal((await begin("sign-in")).status, 401);
    assert.equal(sent, 0);
    assert.equal((await verify("")).status, 400);

    const crossOrigin = await post(
      { step: "begin", mode: "register", email, password },
      "",
      "https://other.example.com",
    );
    assert.equal(crossOrigin.status, 403);
    const registration = await begin("register");
    assert.deepEqual(await registration.json(), { step: "verify" });
    assert.match(
      registration.headers.get("Set-Cookie"),
      /Secure; HttpOnly; SameSite=Lax/,
    );
    assert.equal(account, undefined);
    const challenge = cookieFrom(registration);
    const tampered =
      challenge.slice(0, -1) + (challenge.endsWith("0") ? "1" : "0");
    assert.equal((await verify(tampered)).status, 400);
    assert.equal((await verify(challenge, "000000")).status, 401);
    const activated = await verify(challenge);
    assert.deepEqual(await activated.json(), { step: "registered" });
    assert.ok(account);

    assert.equal((await begin("sign-in", "An unrelated password")).status, 401);
    assert.equal(sent, 1);
    const login = await begin("sign-in");
    assert.deepEqual(await login.json(), { step: "verify" });
    assert.equal(sent, 2);
    const signedIn = await verify(cookieFrom(login));
    assert.equal(signedIn.headers.get("Cache-Control"), "no-store");
    assert.match(signedIn.headers.get("Set-Cookie"), /Max-Age=0/);
    assert.deepEqual(await signedIn.json(), {
      step: "signed-in",
      session: { access_token: "auth-access", refresh_token: "auth-refresh" },
    });
    const replacement = "New product password 222";
    const recovery = await begin("reset-password", replacement);
    assert.deepEqual(await recovery.json(), { step: "verify" });
    assert.equal((await verify(cookieFrom(recovery), "000000")).status, 401);
    assert.deepEqual(await (await verify(cookieFrom(recovery))).json(), {
      step: "password-reset",
    });
    assert.equal((await begin("sign-in")).status, 401);
    assert.equal((await begin("sign-in", replacement)).status, 200);
  } finally {
    mocked.mock.restore();
  }
});

test("guest cookies retain one immutable four-minute deadline without Supabase", async () => {
  let now = 1_800_000_000_000;
  const clock = mock.method(Date, "now", () => now);
  try {
    const opened = await post({ step: "guest", allowStart: true });
    assert.equal(opened.headers.get("Cache-Control"), "no-store");
    assert.match(
      opened.headers.get("Set-Cookie"),
      /^__Host-adiguneplanai-trial=.*; Secure; HttpOnly; SameSite=Lax$/,
    );
    assert.deepEqual(await opened.json(), {
      step: "guest",
      remainingMs: 240000,
    });
    const saved = cookieFrom(opened);
    now += 239999;
    const resumed = await post({ step: "guest", allowStart: true }, saved);
    assert.deepEqual(await resumed.json(), { step: "guest", remainingMs: 1 });
    assert.equal(resumed.headers.get("Set-Cookie"), null);
    now++;
    assert.deepEqual(
      await (await post({ step: "guest", allowStart: true }, saved)).json(),
      { step: "guest", remainingMs: 0 },
    );
    assert.deepEqual(
      await (await post({ step: "guest", allowStart: false })).json(),
      { step: "guest", remainingMs: 0 },
    );
    assert.deepEqual(
      await (
        await post(
          { step: "guest", allowStart: true },
          "__Host-adiguneplanai-trial=invalid",
        )
      ).json(),
      { step: "guest", remainingMs: 0 },
    );
  } finally {
    clock.mock.restore();
  }
});

test("account throttles distinguish application/provider and forward only actual numeric retry intervals", async () => {
  const blockedEnv = {
    ...env,
    ACCOUNT_LIMITER: { limit: async () => ({ success: false }) },
  };
  const appReply = await worker.fetch(
    new Request(origin + "/api/account", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({
        step: "begin",
        mode: "register",
        email,
        password,
      }),
    }),
    blockedEnv,
  );
  assert.equal(appReply.status, 429);
  assert.equal(appReply.headers.get("Retry-After"), null);
  assert.deepEqual(await appReply.json(), {
    error: "wait-and-retry",
    retrySource: "application",
  });
  for (const [retry, seconds] of [
    ["37", 37],
    ["-1", null],
    ["soon", null],
    ["99999999", null],
  ]) {
    const mocked = mock.method(
      globalThis,
      "fetch",
      async () =>
        new Response("limited", {
          status: 429,
          headers: { "Retry-After": retry },
        }),
    );
    try {
      const response = await begin("register");
      assert.equal(response.status, 429);
      assert.equal(
        response.headers.get("Retry-After"),
        seconds === null ? null : String(seconds),
      );
      assert.deepEqual(await response.json(), {
        error: "wait-and-retry",
        retrySource: "provider",
        ...(seconds === null ? {} : { retryAfterSeconds: seconds }),
      });
      assert.equal(
        response.headers.get("Set-Cookie"),
        null,
        "rate limit does not replace active challenge",
      );
    } finally {
      mocked.mock.restore();
    }
  }
});
