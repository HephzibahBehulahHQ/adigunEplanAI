import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createBotHandler } from "../../apps/bot-worker/handler.mjs";

const origin = "https://adiguneplanai.hephzibahbehulah.com";
const subject = "eccd6153-a344-482f-b678-915871ebca01";
const payload = Buffer.from(JSON.stringify({ sub: subject })).toString(
  "base64url",
);
const token = `Bearer test-header.${payload}.test-signature`;
const sessionRpc =
  /supabase\.co\/rest\/v1\/rpc\/adiguneplanai_has_verified_product_session$/;
const help =
  "# Help\n\n## Contents\n\nIndex\n\n## DXF import\n\nUse the Building design workspace.";
function request(
  body = JSON.stringify({ question: "Where do I import DXF?" }),
  headers = {},
) {
  return new Request(origin + "/api/adigun-bot/help", {
    method: "POST",
    headers: {
      Origin: origin,
      Authorization: token,
      "Content-Type": "application/json",
      ...headers,
    },
    body,
  });
}
function bindings(run) {
  return {
    SUPABASE_URL: "https://fqcbfnktdvqojyezxeis.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "test-key",
    AI: { run },
    BOT_USER_LIMIT: {
      limit: async ({ key }) => ({ success: key === subject }),
    },
    BOT_ROUTE_LIMIT: { limit: async () => ({ success: true }) },
  };
}

test("hosted help returns approved source excerpts instead of provider text", async () => {
  const handler = createBotHandler(help, async (url, options) => {
    assert.match(url.href, sessionRpc);
    assert.equal(options.headers.Authorization, token);
    assert.equal(options.method, "POST");
    assert.equal(options.body, "{}");
    return Response.json(true);
  });
  const result = await handler(
    request(),
    bindings(async (_model, input) => {
      assert.equal(input.messages[1].content, "Where do I import DXF?");
      assert.ok(!JSON.stringify(input).includes(token));
      return { response: "[1,1]" };
    }),
  );
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await result.json(), {
    sources: [
      {
        title: "DXF import",
        excerpt: "Use the Building design workspace.",
        document: "HELP.md",
      },
    ],
  });
});

test("hosted help calls the runtime fetch with its receiver", async (t) => {
  t.mock.method(globalThis, "fetch", async function (url) {
    assert.equal(this, globalThis);
    assert.match(url.href, sessionRpc);
    return Response.json({}, { status: 403 });
  });
  const handler = createBotHandler(help);
  const result = await handler(
    request(),
    bindings(async () => {
      throw new Error("inference must not be reached");
    }),
  );
  assert.equal(result.status, 401);
  assert.deepEqual(await result.json(), { code: "signedOut" });
});

test("hosted help rejects cross-origin, oversized, extra-data and guest requests before inference", async () => {
  let calls = 0;
  const env = bindings(async () => {
    calls++;
    return { response: "[]" };
  });
  const handler = createBotHandler(help, async () => Response.json(false));
  assert.equal(
    (
      await handler(
        request(undefined, { Origin: "https://other.example" }),
        env,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await handler(
        request(JSON.stringify({ question: "Help", project: {} })),
        env,
      )
    ).status,
    400,
  );
  assert.equal((await handler(request(" ".repeat(5000)), env)).status, 400);
  assert.equal((await handler(request(), env)).status, 401);
  assert.equal(calls, 0);
});

test("hosted help enforces quota and rejects fabricated source IDs", async () => {
  const handler = createBotHandler(help, async () => Response.json(true));
  let calls = 0;
  const env = bindings(async () => {
    calls++;
    return { response: "[999]" };
  });
  assert.equal(
    (
      await handler(request(), {
        ...env,
        BOT_ROUTE_LIMIT: { limit: async () => ({ success: false }) },
      })
    ).status,
    429,
  );
  assert.equal(calls, 0);
  const fallback = await handler(request(), env);
  assert.equal(fallback.status, 200);
  assert.deepEqual(
    (await fallback.json()).sources.map(({ title }) => title),
    ["DXF import"],
  );
  assert.equal(calls, 1);
});

test("a provider outage still returns the documented Studio wiring workflow", async () => {
  const markdown = await readFile(
    new URL("../../docs/HELP.md", import.meta.url),
    "utf8",
  );
  const handler = createBotHandler(markdown, async () => Response.json(true));
  const env = bindings(async () => {
    throw new Error("inference unavailable");
  });
  const result = await handler(
    request(
      JSON.stringify({
        question:
          "How do I connect two component terminals with a wire and add a bend in Studio?",
      }),
    ),
    env,
  );
  assert.equal(result.status, 200);
  const { sources } = await result.json();
  assert.equal(
    sources[0].title,
    "Place components and connect terminals in Studio",
  );
  assert.equal(sources[0].document, "HELP.md");
  assert.match(sources[0].excerpt, /set intermediate bends/);
  const noMatch = await handler(
    request(JSON.stringify({ question: "quantum bananas" })),
    env,
  );
  assert.deepEqual((await noMatch.json()).sources, []);
});
