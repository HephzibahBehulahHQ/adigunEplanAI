import fs from "node:fs";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import ts from "typescript";
import "./export-eplan-symbols.mjs";
const root = fileURLToPath(new URL("../", import.meta.url));
const dist = `${root}apps/web/dist`;
// This fixed build-output directory contains no source files.
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });
fs.mkdirSync(`${dist}/.well-known`, { recursive: true });
fs.mkdirSync(`${dist}/assets`, { recursive: true });
for (const [source, target] of [
  ["apps/web/public/chicago-aerial.webm", "assets/chicago-aerial.webm"],
  [
    "apps/web/public/automation-pick-place.mp4",
    "assets/automation-pick-place.mp4",
  ],
  [
    "apps/web/public/automation-pick-place.webm",
    "assets/automation-pick-place.webm",
  ],
  [
    "apps/web/public/automation-pick-place.jpg",
    "assets/automation-pick-place.jpg",
  ],
  [
    "apps/web/public/automation-pick-place-provenance.json",
    "assets/automation-pick-place-provenance.json",
  ],
  ["apps/web/public/automation-carving.mp4", "assets/automation-carving.mp4"],
  ["apps/web/public/automation-carving.webm", "assets/automation-carving.webm"],
  ["apps/web/public/automation-carving.jpg", "assets/automation-carving.jpg"],
  [
    "apps/web/public/automation-carving-provenance.json",
    "assets/automation-carving-provenance.json",
  ],

  ["apps/web/public/chicago-aerial.mp4", "assets/chicago-aerial.mp4"],
  ["apps/web/public/chicago-aerial.jpg", "assets/chicago-aerial.jpg"],
  [
    "apps/web/public/chicago-aerial-provenance.json",
    "assets/chicago-aerial-provenance.json",
  ],
  ["apps/web/public/company-official.jpg", "assets/company-official.jpg"],
  ["apps/web/public/Rajdhani-SemiBold.ttf", "assets/Rajdhani-SemiBold.ttf"],
  ["apps/web/public/Rajdhani-OFL.txt", "assets/Rajdhani-OFL.txt"],

  ["apps/web/index.html", "index.html"],
  ["apps/web/public/cinematic-landing.js", "assets/cinematic-landing.js"],
  ["apps/web/public/cinematic-landing.css", "assets/cinematic-landing.css"],
  ["apps/web/public/hb-shell.js", "assets/hb-shell.js"],
  ["apps/web/public/hb-shell.css", "assets/hb-shell.css"],
  ["apps/web/public/hb-official.jpg", "assets/hb-official.jpg"],
  ["apps/web/public/hb-native-studio.jpg", "assets/hb-native-studio.jpg"],
  [
    "apps/web/public/.well-known/hb-product.json",
    ".well-known/hb-product.json",
  ],
  ["apps/web/public/cad-engine.js", "cad-engine.js"],
  ["apps/web/public/eplan-symbols.js", "eplan-symbols.js"],
  ["THIRD_PARTY_NOTICES.txt", "THIRD_PARTY_NOTICES.txt"],
]) {
  fs.copyFileSync(`${root}${source}`, `${dist}/${target}`);
}
// Stable asset names otherwise let returning browsers reuse an older engine.
// Version script requests by their actual content without changing the UI.
let html = fs.readFileSync(`${dist}/index.html`, "utf8");
const planImport = "assets/compact-plan-import.js";
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: dist,
    emptyOutDir: false,
    lib: {
      entry: `${root}apps/web/src/compactPlanImport.ts`,
      formats: ["es"],
      fileName: () => planImport,
    },
  },
});
const importDigest = crypto
  .createHash("sha256")
  .update(fs.readFileSync(`${dist}/${planImport}`))
  .digest("hex")
  .slice(0, 16);
html = html.replace(
  "./src/compactPlanImport.ts",
  `./${planImport}?v=${importDigest}`,
);
const accountScript = "assets/workspace-account.js";
const accountStyles = "assets/workspace-account.css";
await build({
  configFile: false,
  publicDir: false,
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: `${dist}/assets`,
    emptyOutDir: false,
    lib: {
      entry: `${root}apps/web/src/copiedInterfaceAccount.tsx`,
      formats: ["es"],
      fileName: () => "workspace-account.js",
      cssFileName: "workspace-account",
    },
  },
  esbuild: { jsx: "automatic" },
});
const versionedAsset = (asset) => {
  const digest = crypto
    .createHash("sha256")
    .update(fs.readFileSync(`${dist}/${asset}`))
    .digest("hex")
    .slice(0, 16);
  return `./${asset}?v=${digest}`;
};
const floatingStudioStyles = "assets/floating-studio.css";
fs.copyFileSync(
  root + "apps/web/src/floating-studio.css",
  dist + "/" + floatingStudioStyles,
);
html = html.replace(
  "./src/floating-studio.css",
  versionedAsset(floatingStudioStyles),
);
const overview = "assets/studio-overview.js";
const overviewSource = fs.readFileSync(
  root + "apps/web/src/studioOverview.ts",
  "utf8",
);
const accountImport = versionedAsset(accountScript).replace("./assets/", "./");
const packagedOverview = ts.transpileModule(overviewSource, {
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
  },
}).outputText;
if (!packagedOverview.includes('"./copiedInterfaceAccount"'))
  throw new Error("Studio bundle is missing its account runtime import");
fs.writeFileSync(
  dist + "/" + overview,
  packagedOverview.replace(
    '"./copiedInterfaceAccount"',
    JSON.stringify(accountImport),
  ),
);
html = html.replace("./src/studioOverview.ts", versionedAsset(overview));
for (const asset of [
  "assets/cinematic-landing.js",
  "assets/cinematic-landing.css",
  "assets/hb-shell.js",
  "assets/hb-shell.css",
  "assets/hb-official.jpg",
  "assets/hb-native-studio.jpg",
]) {
  html = html.replace(
    `./${asset.slice("assets/".length)}`,
    versionedAsset(asset),
  );
}

html = html.replace(
  "</head>",
  `<link rel="stylesheet" href="${versionedAsset(accountStyles)}" />\n</head>`,
);
for (const asset of ["cad-engine.js", "eplan-symbols.js"]) {
  const digest = crypto
    .createHash("sha256")
    .update(fs.readFileSync(`${dist}/${asset}`))
    .digest("hex")
    .slice(0, 16);
  html = html.replace(`src="./${asset}"`, `src="./${asset}?v=${digest}"`);
}
fs.writeFileSync(`${dist}/index.html`, html);
console.log("Copied the fixed interface with content-versioned script URLs.");
