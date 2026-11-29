# AdigunEplanAI

Hephzibah Behulah → HB Elektroniker → AdigunEplanAI.

## Development

Node.js 24 and npm 11 are the foundation environment. Run `npm ci`, `npm run check`, and `npm run dev` (open the localhost URL Vite prints). In a Windows sandbox that denies workspace symlinks, use `npm ci --workspaces=false`; the same root-pinned tooling can build the web workspace. `npm run build` writes apps/web/dist, including runtime license notices. `npm run test:e2e` runs Chromium workspace checks after `npm exec playwright -- install chromium`. CI runs checks on pushes and pull requests and does not deploy.

The npm workspace contains apps/web and packages/config. The branded workspace supports panel docking, collapse, sizing and visibility; persistent layout/theme/background settings; keyboard-accessible help; and English, German, Yoruba and Nigerian Pidgin interface dictionaries. Native project creation/switching/rename, multi-page documents, local saving, corruption recovery, validated JSON import/export and undo/redo are implemented. Document output language remains independent of UI language. The native 2D editor supports nine original generic electrical glyphs, real pin-to-pin wires, obstacle-aware routing, junction insertion, grid/snapping, selection/transforms, layers, properties and native clipboard across pages. The expanded engineering library currently has 69 original native definitions; [coverage and limits](docs/references/symbol-family-coverage.md) distinguish drawings from verified parts and simulation. The building workspace includes floors, measured polygon rooms, walls/openings, SVG/DXF reference imports, zones/scales, floor-first lighting/socket/switch/board devices, explicit board/circuit assignments, user-entered load schedules and cable/conduit/tray plan routes. Schema 17 adds vertical risers and building documentation, 25 versioned engineering calculation categories, native front/3D panel design, PLC I/O documentation and real drawing/schedule exports. The live Studio has verified account sign-in, private cloud snapshot save and reopen, and revision-history access. Open an editable example from Project Explorer or New Project, then select a sheet to start editing. In the floating Adigun BOT, signed-in users can ask for cited product help. For a supported drawing request, Studio previews the terminal connections and inserts the local proposal only after confirmation. The full 500-project library and independent engineering acceptance remain open. See [workspace and BOT help](docs/HELP.md#engineering-ribbon-and-compact-workspace). See [M7–M12 acceptance limits](docs/MILESTONES_7_12_ACCEPTANCE.md). Exact scope: [specification](docs/MASTER_SPECIFICATION.md). See [audit](docs/MILESTONE_0_AUDIT.md), [architecture](docs/ARCHITECTURE.md), [risks](docs/RISKS.md), [licensing](docs/LICENSING.md), [traceability](docs/FEATURE_MATRIX.md) and [status](docs/agent/PROJECT_STATUS.md).

## CAD canvas coordinates and output

The drawing origin is (0, 0). X increases to the right and Y increases downward. Both axes accept negative coordinates. Logical schematics use drafting units. New physical A3 layouts store millimeters, with inches available as a display conversion. Existing projects keep their stored coordinates and component spacing.

Use **Add Sheet → Free drafting** to create a sheet with the print frame hidden. Select a library component and click to place it on the canvas. Click two terminals to route a wire automatically, or click intermediate bends before finishing on the destination terminal. Hold Space over the canvas or use the middle mouse button to pan during a wire draft. The command palette provides **Fit selection**, **Fit print frame**, and **Go to drawing origin**.

Sheet **Properties** contains grid display, snap spacing, ruler and guide controls, and **Print layout**. The print layout controls paper format, orientation, margins, and scale independently of the view. Print uses the configured frame, while the SVG commands export the complete drawing, current selection, or print frame. Rulers, guides and selection handles are excluded from output.

## Global and Brand Template enforcement

[product.config.json](product.config.json) adapts the canonical universal template
for AdigunEplanAI and HB Elektroniker. The application consumes its identity;
`npm run template:check` verifies branding, authority bindings, source documents
and capability declarations before the normal CI/build gates. Adoption pins and
limits are recorded in [the adoption record](docs/references/global-template-adoption.md).

## Engineering project planning catalog

[3000 Solid Engineering Projects to Work On](docs/3000-solid-engineering-projects-to-work-on/README.md) contains 3,000 indexed project briefs with 30 A1–A4 sheet requirements each, a reusable template and next-agent handoff. These are planning records, separate from implemented and validated native examples. [Published documents](https://adiguneplanai.hephzibahbehulah.com/engineering-projects/README.md).
