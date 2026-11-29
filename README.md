# AdigunEplanAI

Electrical engineering drafting and documentation by HB Elektroniker. [Open AdigunEplanAI Studio](https://adiguneplanai.hephzibahbehulah.com/#studio).

## Production baseline

| Area | Current capability |
| --- | --- |
| Website | Two top-level views, overview and Studio. The published engineering planning catalog is a document library. |
| Editable examples | 17 native projects with 60 sheets in total, ranging from 1 to 41 sheets per example. Open an example from Project Explorer or New Project, then select a sheet. |
| Component inventory | 10,054 distinct source-backed manufacturer parts across 10,065 catalog implementations. The inventory reports 74 original engineering symbol definitions, 44 compact symbol families, 10,157 compact functional symbol units, and 6,923 parts with compact panel representations. It records 10,050 compact manufacturer definitions with declared terminal maps. |
| CAD | Native multi-sheet projects, editable symbols, terminal identity, automatic orthogonal routes, manual bends, explicit junctions, layer controls, property editing, Undo/Redo, and local save and recovery. Compact canvas has a floating palette, 100% drafting scale and a 20-unit default snap grid. |
| Engineering tools | Floor plans, panel drawings and 3D envelopes, PLC I/O documentation, selected DC simulation, engineering calculations, circuit and equipment schedules, and drawing exports. Check the model and datasheet assumptions for each workflow. |
| Account and assistance | Account sign-in, private cloud snapshots and revision history, and previewed Adigun BOT edits that require user confirmation. |
| Interface | English, German, Yorùbá and Nigerian Pidgin dictionaries. Document output language is configured separately. |

A source-backed part record provides provenance. Independent per-part validation and the 500 implemented-example target remain open. The [3,000 planning briefs](docs/3000-solid-engineering-projects-to-work-on/README.md) specify 90,000 sheet requirements. They are published documents and are counted separately from native examples.

## Working in Studio

Create or open a project, then select a sheet. Use **Electrical → Symbol Library** to place a part. Click two terminals to route a wire or add canvas bends between clicks. Double-click a placed component to edit its quick properties. Use **Fit** for an existing drawing and the compact canvas toggle for the larger drafting area. Physical floor plans and panel sheets retain their drawing units and print scaling.

## Build and verify

Use Node.js 24 and the npm lockfile.

```sh
npm ci
npm run check
npm run test:e2e
npm run test:e2e:production
node scripts/export-component-inventory.mjs
```

The source editor is in `apps/web`. Production is built and packaged by CI for Cloudflare. The public [build manifest](https://adiguneplanai.hephzibahbehulah.com/build-info.json) identifies the source commit and asset checksums.

- [Help](docs/HELP.md) and [architecture](docs/ARCHITECTURE.md)
- [Production deployment](docs/deployment/production-domain.md)
- [Component inventory methodology](docs/references/component-bank-inventory.md)
- [Current handoff](docs/agent/PROJECT_STATUS.md) and [owner specification](docs/MASTER_SPECIFICATION.md)
