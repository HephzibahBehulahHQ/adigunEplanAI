import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { requiredGates } from "../../scripts/product-release-gate.mjs";
import { inspectOwnerAuthorizedRelease } from "../../scripts/owner-authorized-release.mjs";
test("owner approval allows only exact reviewed local source and exact still-pending evidence", () => {
  const root = mkdtempSync(join(tmpdir(), "approved-AdigunEplanAI-"));
  try {
    writeFileSync(join(root, "candidate.txt"), "reviewed");
    const gate = {
        schemaVersion: 1,
        product: "AdigunEplanAI",
        gates: requiredGates.map((id) => ({
          id,
          status: "pending",
          verification: "manual",
          note: "Owner-approved release; outcome remains unverified.",
        })),
      },
      record = {
        product: "AdigunEplanAI",
        authorization: "explicit-owner-approved-preview-release-2026-12-17",
        files: ["candidate.txt"],
        sourceDigest: createHash("sha256")
          .update("candidate.txt\0")
          .update("reviewed")
          .digest("hex"),
        acceptedPendingGates: [...requiredGates],
      };
    let r = inspectOwnerAuthorizedRelease(record, gate, { root });
    assert.equal(r.scopedOwnerReleaseAllowed, true);
    assert.equal(r.normalReleaseGatePassed, false);
    assert.equal(r.pendingEvidenceStillUnverified.length, 13);
    assert.equal(
      inspectOwnerAuthorizedRelease({ ...record, product: "Other" }, gate, {
        root,
      }).scopedOwnerReleaseAllowed,
      false,
    );
    assert.equal(
      inspectOwnerAuthorizedRelease(
        { ...record, acceptedPendingGates: [] },
        gate,
        { root },
      ).scopedOwnerReleaseAllowed,
      false,
    );
    writeFileSync(join(root, "candidate.txt"), "unreviewed");
    assert.equal(
      inspectOwnerAuthorizedRelease(record, gate, { root })
        .scopedOwnerReleaseAllowed,
      false,
    );
    assert.equal(
      inspectOwnerAuthorizedRelease({ ...record, files: ["../escape"] }, gate, {
        root,
      }).scopedOwnerReleaseAllowed,
      false,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

import { mkdirSync, symlinkSync, unlinkSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import {
  accountMaintenanceAuthorization,
  accountMaintenanceRequiredFiles,
  accountFollowupAuthorization,
  accountFollowupRequiredFiles,
  publicMetadataAuthorization,
  publicMetadataRecordPath,
  publicMetadataRequiredFiles,
  publicMetadataScope,
} from "../../scripts/owner-authorized-release.mjs";
function maintenanceFixture(kind = "maintenance") {
  const root = mkdtempSync(
    join(tmpdir(), "account-maintenance-AdigunEplanAI-"),
  );
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const commit = (message) => {
    git("add", ".");
    git(
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.invalid",
      "-c",
      "commit.gpgsign=false",
      "commit",
      "--quiet",
      "-m",
      message,
    );
    return git("rev-parse", "HEAD");
  };
  git("init", "--quiet");
  for (const path of kind === "followup"
    ? accountFollowupRequiredFiles
    : accountMaintenanceRequiredFiles) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), "baseline source");
  }
  const baseline = commit("baseline");
  writeFileSync(
    join(root, "apps/web/src/AccountPanel.tsx"),
    "reviewed account source",
  );
  commit("reviewed account candidate");
  const files = git("ls-files", "-z").split("\0").filter(Boolean);
  const digest = (paths) => {
    const h = createHash("sha256");
    for (const path of paths) {
      h.update(path + "\0");
      h.update(readFileSync(join(root, path)));
    }
    return h.digest("hex");
  };
  const gate = {
    schemaVersion: 1,
    product: "AdigunEplanAI",
    gates: requiredGates.map((id) => ({
      id,
      status: "pending",
      verification: "manual",
      note: "Production outcome remains unverified.",
    })),
  };
  const record = {
    product: "AdigunEplanAI",
    authorization:
      kind === "followup"
        ? accountFollowupAuthorization
        : accountMaintenanceAuthorization,
    ...(kind === "followup"
      ? { publishAllowed: true, reviewedBy: "/root" }
      : {}),
    scope:
      kind === "followup"
        ? "named-save-and-owner-bound-draft-followup"
        : "bounded-account-maintenance",
    backendActivation: false,
    providerSchemaChanges: false,
    ownerInstruction: "every one should deploy and merge ans make live",
    review: "root-source-reviewed",
    baselineCommit: baseline,
    candidateParent: baseline,
    changedPaths: ["apps/web/src/AccountPanel.tsx"],
    files,
    sourceDigest: digest(files),
    acceptedPendingGates: [...requiredGates],
  };
  const inspect = (change = {}) =>
    inspectOwnerAuthorizedRelease({ ...record, ...change }, gate, {
      root,
      recordKind: kind,
      followupLineage: { baselineCommit: baseline, candidateParent: baseline },
      maintenanceLineage: {
        baselineCommit: baseline,
        candidateParent: baseline,
      },
    });
  return { root, git, commit, files, digest, gate, record, inspect };
}

function publicMetadataFixture() {
  const root = mkdtempSync(join(tmpdir(), "public-metadata-AdigunEplanAI-"));
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const commit = (message) => {
    git("add", ".");
    git(
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.invalid",
      "-c",
      "commit.gpgsign=false",
      "commit",
      "--quiet",
      "-m",
      message,
    );
    return git("rev-parse", "HEAD");
  };
  git("init", "--quiet");
  for (const path of publicMetadataRequiredFiles) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), "baseline source\n");
  }
  const baseline = commit("public metadata baseline");
  writeFileSync(
    join(root, "apps/web/public/robots.txt"),
    "Sitemap: https://adiguneplanai.hephzibahbehulah.com/sitemap.xml\n",
  );
  mkdirSync(dirname(join(root, publicMetadataRecordPath)), { recursive: true });
  writeFileSync(join(root, publicMetadataRecordPath), "{}\n");
  commit("reviewed public metadata candidate");
  const files = [
    ...new Set([
      ...publicMetadataRequiredFiles,
      "apps/web/public/robots.txt",
    ]),
  ].sort();
  const digest = (paths) => {
    const hash = createHash("sha256");
    for (const path of paths) {
      hash.update(path + "\0");
      hash.update(readFileSync(join(root, path)));
    }
    return hash.digest("hex");
  };
  const gate = {
    schemaVersion: 1,
    product: "AdigunEplanAI",
    gates: requiredGates.map((id) => ({
      id,
      status: "pending",
      verification: "manual",
      note: "Product acceptance remains unverified.",
    })),
  };
  const record = {
    product: "AdigunEplanAI",
    authorization: publicMetadataAuthorization,
    scope: publicMetadataScope,
    reviewedBy: "/root",
    backendActivation: false,
    accountDataChanges: false,
    baselineCommit: baseline,
    candidateParent: baseline,
    changedPaths: ["apps/web/public/robots.txt"],
    files,
    sourceDigest: digest(files),
    acceptedPendingGates: [...requiredGates],
  };
  const inspect = (change = {}) =>
    inspectOwnerAuthorizedRelease({ ...record, ...change }, gate, {
      root,
      recordKind: "public-metadata",
      publicMetadataLineage: {
        baselineCommit: baseline,
        candidateParent: baseline,
      },
    });
  return { root, files, record, inspect };
}

test("delegated public metadata release is exact-source and cannot authorize account changes", () => {
  const fixture = publicMetadataFixture();
  try {
    assert.equal(fixture.inspect().scopedOwnerReleaseAllowed, true);
    assert.equal(fixture.inspect().normalReleaseGatePassed, false);
    for (const change of [
      { authorization: "explicit-owner-approved-preview-release-2026-12-17" },
      { scope: "all product changes" },
      { backendActivation: true },
      { changedPaths: ["apps/account-worker/account.mjs"] },
      { files: fixture.files.slice(1) },
    ])
      assert.equal(
        fixture.inspect(change).scopedOwnerReleaseAllowed,
        false,
      );
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test("new authority requires the trusted maintenance kind, exact scope and real Git lineage", () => {
  const f = maintenanceFixture();
  try {
    assert.equal(f.inspect().scopedOwnerReleaseAllowed, true);
    assert.equal(f.inspect().normalReleaseGatePassed, false);
    assert.equal(f.inspect().pendingEvidenceStillUnverified.length, 13);
    for (const change of [
      { review: "pending-root-review" },
      { scope: "all-products" },
      { backendActivation: true },
      { providerSchemaChanges: true },
      { ownerInstruction: "not approved" },
      { changedPaths: ["supabase/schema/unsafe.sql"] },
      { files: [f.files[0]] },
      { sourceDigest: "0".repeat(64) },
      { acceptedPendingGates: [] },
      { baselineCommit: "0".repeat(40) },
      { candidateParent: "0".repeat(40) },
      { baselineCommit: f.git("rev-parse", "HEAD") },
      { candidateParent: f.git("rev-parse", "HEAD") },
      { authorization: "explicit-owner-approved-preview-release-2026-12-17" },
    ])
      assert.equal(
        f.inspect(change).scopedOwnerReleaseAllowed,
        false,
        JSON.stringify(change),
      );
    assert.equal(
      inspectOwnerAuthorizedRelease(f.record, f.gate, { root: f.root })
        .scopedOwnerReleaseAllowed,
      false,
      "new payload cannot select its own trusted record kind",
    );
    mkdirSync(join(f.root, "development"), { recursive: true });
    writeFileSync(
      join(f.root, "development/account-maintenance-release.json"),
      JSON.stringify(f.record),
    );
    assert.equal(
      f.inspect().scopedOwnerReleaseAllowed,
      true,
      "the one explicitly excluded untracked self-record is permitted",
    );
    writeFileSync(
      join(f.root, "development/account-maintenance-release.json"),
      JSON.stringify({
        ...f.record,
        authorization: "explicit-owner-approved-preview-release-2026-12-17",
      }),
    );
    writeFileSync(
      join(f.root, "development/release-gate.json"),
      JSON.stringify(f.gate),
    );
    const cli = spawnSync(
      process.execPath,
      [resolve("scripts/owner-authorized-release.mjs")],
      { cwd: f.root, encoding: "utf8" },
    );
    assert.equal(cli.status, 1);
    assert.equal(
      JSON.parse(cli.stdout).scopedOwnerReleaseAllowed,
      false,
      "maintenance entry point refuses legacy token reuse",
    );
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test("maintenance proof binds every tracked source and actual changed paths, not declarations", () => {
  const f = maintenanceFixture();
  try {
    const unlisted = "apps/web/src/extra-runtime.ts";
    writeFileSync(join(f.root, unlisted), "unexpected source");
    assert.equal(
      f.inspect().scopedOwnerReleaseAllowed,
      false,
      "untracked runtime source rejected",
    );
    f.commit("unexpected tracked runtime source");
    assert.equal(
      f.inspect().scopedOwnerReleaseAllowed,
      false,
      "new tracked file absent from manifest rejected",
    );
    const files = [...f.files, unlisted];
    assert.equal(
      f.inspect({ files, sourceDigest: f.digest(files) })
        .scopedOwnerReleaseAllowed,
      false,
      "inventing updated digest but omitting actual diff still fails",
    );
    assert.equal(
      f.inspect({
        files,
        sourceDigest: f.digest(files),
        changedPaths: [...f.record.changedPaths, unlisted],
      }).scopedOwnerReleaseAllowed,
      false,
      "unapproved source path fails allowlist",
    );
    f.git("reset", "--hard", "HEAD~1");
    assert.equal(f.inspect().scopedOwnerReleaseAllowed, true);
    const missing = f.files.filter(
      (p) => p !== "packages/project-storage/cloud.ts",
    );
    assert.equal(
      f.inspect({ files: missing, sourceDigest: f.digest(missing) })
        .scopedOwnerReleaseAllowed,
      false,
      "omitted tracked unchanged source fails inventory",
    );
    writeFileSync(
      join(f.root, "apps/web/src/account.css"),
      "unlisted tracked modification",
    );
    f.commit("unlisted allowed-path modification");
    assert.equal(
      f.inspect({ sourceDigest: f.digest(f.files) }).scopedOwnerReleaseAllowed,
      false,
      "actual existing-file changes cannot be omitted from declared scope",
    );
    f.git("reset", "--hard", "HEAD~1");
    writeFileSync(
      join(f.root, "apps/web/src/AccountPanel.tsx"),
      "unreviewed followup",
    );
    assert.equal(
      f.inspect({ sourceDigest: f.digest(f.files) }).scopedOwnerReleaseAllowed,
      false,
      "dirty source cannot be resealed just by changing a declared hash",
    );
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test("maintenance proof rejects unrelated ancestry, symlinks and gitlinks", () => {
  const f = maintenanceFixture();
  try {
    const tree = f.git("rev-parse", "HEAD^{tree}");
    const unrelated = f.git(
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.invalid",
      "commit-tree",
      tree,
      "-m",
      "unrelated root",
    );
    assert.equal(
      f.inspect({ candidateParent: unrelated }).scopedOwnerReleaseAllowed,
      false,
    );
    const panel = join(f.root, "apps/web/src/AccountPanel.tsx");
    unlinkSync(panel);
    symlinkSync("./useAccount.ts", panel);
    f.git("add", "apps/web/src/AccountPanel.tsx");
    assert.equal(
      f.inspect().scopedOwnerReleaseAllowed,
      false,
      "index symlink rejected",
    );
    f.git("reset", "--hard", "HEAD");
    f.git(
      "update-index",
      "--add",
      "--cacheinfo",
      `160000,${f.record.baselineCommit},unlisted-gitlink`,
    );
    assert.equal(
      f.inspect().scopedOwnerReleaseAllowed,
      false,
      "index gitlink rejected",
    );
    f.git("reset", "--hard", "HEAD");
    writeFileSync(
      join(f.root, ".git/shallow"),
      f.git("rev-parse", "HEAD") + "\n",
    );
    assert.equal(
      f.inspect().scopedOwnerReleaseAllowed,
      false,
      "missing shallow ancestry fails closed",
    );
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test("followup authority is distinct, pending fails closed and historical receipt cannot change", () => {
  const f = maintenanceFixture("followup");
  try {
    assert.equal(f.inspect().scopedOwnerReleaseAllowed, true);
    assert.equal(f.inspect().normalReleaseGatePassed, false);
    assert.equal(f.inspect().pendingEvidenceStillUnverified.length, 13);
    for (const change of [
      { publishAllowed: false },
      { review: "pending-root-source-review" },
      { reviewedBy: "another-agent" },
      { authorization: accountMaintenanceAuthorization },
      { authorization: "explicit-owner-approved-preview-release-2026-12-17" },
      { scope: "bounded-account-maintenance" },
      { backendActivation: true },
      { sourceDigest: "0".repeat(64) },
      { files: f.files.slice(1) },
      { changedPaths: [] },
    ])
      assert.equal(
        f.inspect(change).scopedOwnerReleaseAllowed,
        false,
        JSON.stringify(change),
      );
    assert.equal(
      inspectOwnerAuthorizedRelease(f.record, f.gate, {
        root: f.root,
        recordKind: "maintenance",
        maintenanceLineage: {
          baselineCommit: f.record.baselineCommit,
          candidateParent: f.record.candidateParent,
        },
      }).scopedOwnerReleaseAllowed,
      false,
      "old kind cannot activate new authority",
    );
    writeFileSync(
      join(f.root, "development/account-save-followup-release.json"),
      JSON.stringify(f.record),
    );
    assert.equal(
      f.inspect().scopedOwnerReleaseAllowed,
      true,
      "only current followup receipt excluded from inventory",
    );
    rmSync(join(f.root, "development/account-save-followup-release.json"));
    writeFileSync(
      join(f.root, "development/account-maintenance-release.json"),
      "tampered historical receipt",
    );
    f.commit("attempt to alter historical reviewed receipt");
    assert.equal(
      f.inspect({
        sourceDigest: f.digest(f.files),
        changedPaths: [
          ...f.record.changedPaths,
          "development/account-maintenance-release.json",
        ],
      }).scopedOwnerReleaseAllowed,
      false,
      "previous receipt must remain unchanged",
    );
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});
