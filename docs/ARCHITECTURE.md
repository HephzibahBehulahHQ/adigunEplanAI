# Architecture

- `apps/web/index.html` owns the deployed workbench and links the native compact CAD runtime. `apps/web/public/cad-engine.js` owns project objects, symbol instances, wire attachments, continuity, example creation and supporting engineering calculations. The web build adds the account, overview, catalog and import modules.
- `packages/` contains the typed project and geometry models, calculations, catalogs, connectivity, building, panel, automation, localization and assistant modules. Source-backed manufacturer definitions and native symbol drawings are distinct concepts.
- The local editor persists native objects and document geometry with Undo/Redo. Stable object and terminal identities allow the renderer to refresh attached routes during transforms. Account cloud snapshots use owner-scoped Supabase storage through the account Worker.
- GitHub Actions builds and verifies the source. Cloudflare publishes the static application, account routes and engineering planning catalog. The build manifest records the exact source and asset hashes.
- Node tests exercise the engineering models and tooling. Playwright tests exercise both the development server and production browser output. See [deployment](deployment/production-domain.md) and the [current baseline](../README.md).
