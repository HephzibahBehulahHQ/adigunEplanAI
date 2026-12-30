import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

test("the verified release retains exact public metadata and rejects tampering", () => {
  const fixture = fs.mkdtempSync(
    path.join(os.tmpdir(), "eplan-public-package-"),
  );
  const write = (name, body) => {
    const file = path.join(fixture, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body);
  };
  const run = (command, args) =>
    execFileSync(command, args, {
      cwd: fixture,
      encoding: "utf8",
      stdio: "pipe",
    });
  try {
    const metadata = JSON.stringify({
      version: 1,
      name: "adigunEplanAI",
      status: "published",
    });
    write("package.json", JSON.stringify({ type: "module", version: "0.1.0" }));
    write("CNAME", "adiguneplanai.hephzibahbehulah.com\n");
    write(".nojekyll", "");
    write("THIRD_PARTY_NOTICES.txt", "Fixture notices");
    write(
      "apps/web/dist/index.html",
      '<script src="/assets/index-test.js"></script>',
    );
    write("apps/web/dist/assets/index-test.js", 'console.log("fixture");');
    write("apps/web/dist/cad-engine.js", "/* fixture CAD engine */");
    write("apps/web/dist/eplan-symbols.js", "/* fixture symbols */");
    write("apps/web/dist/.well-known/hb-product.json", metadata);
    for (const name of [
      "manifest.webmanifest",
      "app-icon-192.png",
      "app-icon-512.png",
      "robots.txt",
      "sitemap.xml",
    ])
      write("apps/web/dist/" + name, "fixture " + name);
    for (const name of ["prepare-pages-runtime.mjs", "package-pages.mjs"])
      write(
        "scripts/" + name,
        fs.readFileSync(new URL("../../scripts/" + name, import.meta.url)),
      );
    run("git", ["init", "-q"]);
    run("git", ["add", "."]);
    run("git", [
      "-c",
      "user.name=Packaging test",
      "-c",
      "user.email=test@example.test",
      "commit",
      "-qm",
      "Fixture",
    ]);
    run(process.execPath, ["scripts/prepare-pages-runtime.mjs"]);
    const info = JSON.parse(
      fs.readFileSync(path.join(fixture, "build-info.json"), "utf8"),
    );
    assert.match(info.assets[".well-known/hb-product.json"], /^[a-f0-9]{64}$/);
    run(process.execPath, [
      "scripts/package-pages.mjs",
      path.join(fixture, "staged"),
    ]);
    assert.equal(
      fs.readFileSync(
        path.join(fixture, "staged/.well-known/hb-product.json"),
        "utf8",
      ),
      metadata,
    );
    for (const name of [
      "manifest.webmanifest",
      "app-icon-192.png",
      "app-icon-512.png",
      "robots.txt",
      "sitemap.xml",
    ]) {
      assert.match(info.assets[name], /^[a-f0-9]{64}$/);
      assert.equal(
        fs.readFileSync(path.join(fixture, "staged", name), "utf8"),
        "fixture " + name,
      );
    }
    write(".well-known/hb-product.json", "{}");
    assert.throws(
      () =>
        run(process.execPath, [
          "scripts/package-pages.mjs",
          path.join(fixture, "tampered"),
        ]),
      (error) => String(error.stderr).includes("Runtime checksum mismatch"),
    );
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true });
  }
});
