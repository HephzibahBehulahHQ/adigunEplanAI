// Exact-source owner-authorized releases only. The canonical gate stays strict.
import { readFileSync, realpathSync, statSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { resolve, relative, isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";
import { inspectReleaseGate } from "./product-release-gate.mjs";

export const accountMaintenanceAuthorization =
  "explicit-owner-account-maintenance-release-2026-12-20";
const maintenanceRecordPath = "development/account-maintenance-release.json";
// Trusted source checkpoints for this narrowly authorised maintenance release.
// A record cannot choose a later baseline to conceal unrelated source changes.
export const accountMaintenanceLineage = Object.freeze({
  baselineCommit: "da973d7833a0fb0c122e633d3048ef5a96e66b78",
  candidateParent: "cfa444de02c792c9e862d9e786c7355574d8c55f",
});
export const accountMaintenanceRequiredFiles = [
  ".github/workflows/cloudflare-production.yml",
  "apps/account-worker/account.mjs",
  "apps/account-worker/wrangler.toml",
  "apps/account-worker/provider.mjs",
  "apps/web/index.html",
  "apps/web/src/AccountPanel.tsx",
  "apps/web/src/CloudProjectPanel.tsx",
  "apps/web/src/useAccount.ts",
  "apps/web/src/copiedInterfaceAccount.tsx",
  "apps/web/src/account.css",
  "packages/project-storage/cloud.ts",
  "packages/project-storage/avatar.ts",
  "packages/project-storage/repository.ts",
  "packages/project-storage/studio-cloud.ts",
  "packages/localization/en.json",
  "packages/localization/de.json",
  "packages/localization/yo.json",
  "packages/localization/pcm.json",
  "scripts/owner-authorized-release.mjs",
  "tests/tooling/owner-authorized-release.test.mjs",
  "tests/unit/product-account-worker.test.mjs",
  "tests/e2e/account-cloud.spec.ts",
];
const accountMaintenanceAllowedChanges = new Set([
  ...accountMaintenanceRequiredFiles.filter(
    (path) =>
      ![
        "apps/account-worker/wrangler.toml",
        "apps/account-worker/provider.mjs",
        "packages/project-storage/cloud.ts",
        "packages/project-storage/avatar.ts",
        "packages/project-storage/repository.ts",
        "packages/project-storage/studio-cloud.ts",
      ].includes(path),
  ),
  "packages/project-storage/device-snapshot.ts",
  "tests/unit/device-snapshot.test.mjs",
  "tests/e2e/copied-interface.spec.ts",
  "development/account-rollout.md",
  "development/account-preview-320.png",
  "development/account-preview-1280.png",
  maintenanceRecordPath,
]);
export const accountFollowupAuthorization =
  "explicit-owner-account-save-followup-release-2026-12-20";
export const accountFollowupLineage = Object.freeze({
  baselineCommit: "b245d297c4b6a551f2b8ede309de84dfa7d4e4fd",
  candidateParent: "b245d297c4b6a551f2b8ede309de84dfa7d4e4fd",
});
const followupRecordPath = "development/account-save-followup-release.json";
export const accountFollowupRequiredFiles = [
  ...accountMaintenanceRequiredFiles,
  "development/account-maintenance-release.json",
  "packages/project-storage/device-snapshot.ts",
];
const accountFollowupAllowedChanges = new Set([
  "apps/web/src/verificationProgress.ts",
  "tests/unit/verification-progress.test.mjs",
  "apps/web/index.html",
  "apps/web/src/AccountPanel.tsx",
  "apps/web/src/CloudProjectPanel.tsx",
  "apps/web/src/account.css",
  "apps/web/src/copiedInterfaceAccount.tsx",
  "apps/web/src/useAccount.ts",
  "development/account-rollout.md",
  "packages/localization/de.json",
  "packages/localization/en.json",
  "packages/localization/pcm.json",
  "packages/localization/yo.json",
  "packages/project-storage/avatar.ts",
  "packages/project-storage/cloud.ts",
  "packages/project-storage/device-snapshot.ts",
  "tests/e2e/account-cloud.spec.ts",
  "tests/e2e/copied-interface.spec.ts",
  "tests/unit/avatar.test.mjs",
  "tests/unit/cloud-projects.test.mjs",
  "tests/unit/device-snapshot.test.mjs",
  "scripts/owner-authorized-release.mjs",
  "tests/tooling/owner-authorized-release.test.mjs",
  followupRecordPath,
]);
const splitZero = (value) => value.split("\0").filter(Boolean);
const samePaths = (a, b) =>
  JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

function maintenanceGitProof(
  record,
  root,
  trustedLineage,
  recordPath = maintenanceRecordPath,
) {
  if (
    record.baselineCommit !== trustedLineage.baselineCommit ||
    record.candidateParent !== trustedLineage.candidateParent
  )
    return false;
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 10000,
    });
  if (
    realpathSync(git("rev-parse", "--show-toplevel").trim()) !==
    realpathSync(root)
  )
    return false;
  for (const sha of [record.baselineCommit, record.candidateParent])
    if (!/^[a-f0-9]{40}$/.test(sha ?? "")) return false;
  // Missing/shallow history fails closed. Publishers must fetch these ancestors.
  git(
    "merge-base",
    "--is-ancestor",
    record.baselineCommit,
    record.candidateParent,
  );
  git("merge-base", "--is-ancestor", record.candidateParent, "HEAD");

  const entries = splitZero(git("ls-files", "--stage", "-z"));
  const tracked = [];
  for (const entry of entries) {
    const match = /^(100644|100755) [a-f0-9]{40} 0\t(.+)$/s.exec(entry);
    // Reject symlinks, gitlinks, unresolved index stages and malformed entries.
    if (!match) return false;
    if (match[2] !== recordPath) tracked.push(match[2]);
  }
  if (!samePaths(tracked, record.files)) return false;
  if (
    splitZero(git("diff", "--name-only", "-z", "HEAD", "--")).some(
      (path) => path !== recordPath,
    ) ||
    splitZero(git("ls-files", "--others", "--exclude-standard", "-z")).some(
      (path) => path !== recordPath,
    )
  )
    return false;
  const actualChanges = splitZero(
    git(
      "diff",
      "--name-only",
      "--no-renames",
      "-z",
      record.baselineCommit,
      "HEAD",
      "--",
    ),
  ).filter((path) => path !== recordPath);
  // The self-record is excluded from hashes/delta comparison explicitly, whether
  // staged, committed or still untracked during final source review.
  const declaredChanges = record.changedPaths.filter(
    (path) => path !== recordPath,
  );
  return samePaths(actualChanges, declaredChanges);
}

function authorityMatches(record, recordKind, root, trustedLineage) {
  if (recordKind === "legacy")
    return (
      record.authorization ===
      "explicit-owner-approved-preview-release-2026-12-17"
    );
  if (!["maintenance", "followup"].includes(recordKind)) return false;
  const followup = recordKind === "followup",
    recordPath = followup ? followupRecordPath : maintenanceRecordPath,
    authorization = followup
      ? accountFollowupAuthorization
      : accountMaintenanceAuthorization,
    scope = followup
      ? "named-save-and-owner-bound-draft-followup"
      : "bounded-account-maintenance",
    allowed = followup
      ? accountFollowupAllowedChanges
      : accountMaintenanceAllowedChanges,
    required = followup
      ? accountFollowupRequiredFiles
      : accountMaintenanceRequiredFiles;
  return (
    (!followup ||
      (record.publishAllowed === true && record.reviewedBy === "/root")) &&
    record.authorization === authorization &&
    record.scope === scope &&
    record.backendActivation === false &&
    record.providerSchemaChanges === false &&
    record.ownerInstruction ===
      "every one should deploy and merge ans make live" &&
    record.review === "root-source-reviewed" &&
    Array.isArray(record.changedPaths) &&
    record.changedPaths.length > 0 &&
    new Set(record.changedPaths).size === record.changedPaths.length &&
    record.changedPaths.every((path) => allowed.has(path)) &&
    required.every((path) => record.files.includes(path)) &&
    record.changedPaths.every(
      (path) => path === recordPath || record.files.includes(path),
    ) &&
    maintenanceGitProof(record, root, trustedLineage, recordPath)
  );
}

export function inspectOwnerAuthorizedRelease(
  record,
  gate,
  {
    root = process.cwd(),
    recordKind = "legacy",
    maintenanceLineage = accountMaintenanceLineage,
    followupLineage = accountFollowupLineage,
  } = {},
) {
  const result = inspectReleaseGate(gate, { root });
  const pending = [...result.pending].sort();
  let valid;
  try {
    if (
      !Array.isArray(record.files) ||
      !record.files.length ||
      new Set(record.files).size !== record.files.length
    )
      throw Error("Missing/duplicate exact-source paths");
    const hash = createHash("sha256");
    for (const path of record.files) {
      if (
        typeof path !== "string" ||
        isAbsolute(path) ||
        path.split(/[\\/]/).includes("..")
      )
        throw Error("Nonlocal path");
      const target = realpathSync(resolve(root, path)),
        rel = relative(realpathSync(root), target);
      if (isAbsolute(rel) || rel.startsWith("..") || !statSync(target).isFile())
        throw Error("Nonlocal file");
      hash.update(path + "\0");
      hash.update(readFileSync(target));
    }
    valid =
      result.errors.length === 0 &&
      record.product === "AdigunEplanAI" &&
      gate.product === "AdigunEplanAI" &&
      authorityMatches(
        record,
        recordKind,
        root,
        recordKind === "followup" ? followupLineage : maintenanceLineage,
      ) &&
      record.sourceDigest === hash.digest("hex") &&
      JSON.stringify(pending) ===
        JSON.stringify([...record.acceptedPendingGates].sort());
  } catch {
    valid = false;
  }
  return {
    scopedOwnerReleaseAllowed: valid,
    normalReleaseGatePassed: result.releaseAllowed,
    pendingEvidenceStillUnverified: pending,
    scope:
      recordKind === "followup"
        ? "New bounded named Save and owner-bound draft source only; pending real-provider acceptance remains unverified"
        : recordKind === "maintenance"
          ? "New explicit owner-directed bounded account maintenance only; no backend activation or production privacy certification"
          : "Owner-approved exact reviewed source only; not account/privacy/hardware/native-speaker certification",
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    // Record kind is selected by this trusted entry point, never by its payload.
    const followup = existsSync(followupRecordPath);
    const maintenance = existsSync(maintenanceRecordPath);
    const result = inspectOwnerAuthorizedRelease(
      JSON.parse(
        readFileSync(
          followup
            ? followupRecordPath
            : maintenance
              ? maintenanceRecordPath
              : "development/owner-authorized-release.json",
        ),
      ),
      JSON.parse(readFileSync("development/release-gate.json")),
      {
        recordKind: followup
          ? "followup"
          : maintenance
            ? "maintenance"
            : "legacy",
      },
    );
    console.log(JSON.stringify(result, null, 2));
    if (!result.scopedOwnerReleaseAllowed) process.exitCode = 1;
  } catch (error) {
    console.error("Owner release record unavailable: " + error.message);
    process.exitCode = 1;
  }
}
