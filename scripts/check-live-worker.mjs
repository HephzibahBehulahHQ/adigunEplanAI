import { createHash } from "node:crypto";
import { setTimeout } from "node:timers/promises";

const origin = "https://adiguneplanai.hephzibahbehulah.com";
const commit = process.argv[2];
if (!/^[a-f0-9]{40}$/.test(commit ?? "")) {
  throw new Error("Provide the expected source commit SHA");
}

const request = (path, init) =>
  fetch(`${origin}${path}`, {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    ...init,
  });

for (let attempt = 0; attempt < 8; attempt++) {
  try {
    const manifest = await request("/build-info.json");
    if (!manifest.ok) throw new Error(`Build manifest HTTP ${manifest.status}`);
    const info = await manifest.json();
    if (info.sourceCommit !== commit) throw new Error("Source commit differs");

    const index = await request("/");
    for (const entry of [manifest, index]) {
      if (!entry.headers.get("Cache-Control")?.includes("no-store")) {
        throw new Error("Release document may be reused from cache");
      }
    }
    const hash = createHash("sha256")
      .update(Buffer.from(await index.arrayBuffer()))
      .digest("hex");
    if (!index.ok || info.assets?.["index.html"] !== hash) {
      throw new Error("Entry page content differs from the manifest");
    }

    const account = await request("/api/account", {
      headers: { Origin: origin },
    });
    if (
      account.status !== 405 ||
      (await account.json()).error !== "method-not-allowed"
    ) {
      throw new Error("Account route did not return the expected response");
    }
    const help = await request("/api/adigun-bot/help", {
      method: "POST",
      headers: { Origin: origin },
    });
    if (
      help.status !== 401 ||
      !help.headers.get("Cache-Control")?.includes("no-store") ||
      (await help.json()).code !== "signedOut"
    ) {
      throw new Error("Hosted help did not reject an unauthenticated request");
    }
    const invalidHelpSession = await request("/api/adigun-bot/help", {
      method: "POST",
      headers: {
        Origin: origin,
        Authorization: "Bearer invalid-test-session-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ question: "How do I connect two terminals?" }),
    });
    const { code: invalidCode, providerStatus } =
      await invalidHelpSession.json();
    if (invalidHelpSession.status !== 401 || invalidCode !== "signedOut") {
      const stage =
        invalidCode === "sessionProviderUnavailable"
          ? Number.isInteger(providerStatus)
            ? ` (session provider returned HTTP ${providerStatus})`
            : " (session provider request failed)"
          : "";
      throw new Error(
        `Hosted help auth probe returned HTTP ${invalidHelpSession.status}${stage}; expected 401`,
      );
    }
    console.log(`Verified ${commit}, account and hosted help at ${origin}`);
    break;
  } catch (error) {
    if (attempt === 7) throw error;
    await setTimeout(8000);
  }
}
