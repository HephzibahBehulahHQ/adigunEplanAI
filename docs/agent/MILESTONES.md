# Milestones

Source of scope: MASTER_SPECIFICATION.md Part 22 and its referenced engineering sections. Recorded implementation checkpoints are not final production acceptance; retained integration requirements remain in the acceptance records. M7–M12 now have implementation under verification; M13 and the example library are active. Milestone counts are not an engineering-completion percentage. The previous full-roadmap estimate of 300–800+ hours remains rough; no final release date is established.

| Category | Milestone | Status | Verifiable completion criteria |
| --- | --- | --- | --- |
| Foundation | M0 Audit | Checkpoint recorded | Reference repositories, branding, licensing and architecture audited; risk register and feature matrix recorded. |
| Foundation | M1 Build foundation | Checkpoint recorded | Reproducible install, type/lint/format/unit/build gates and hosted CI pass. |
| Foundation | M2 Corporate workspace | Checkpoint recorded | Header/ribbon/panels/themes and four-language controls pass interaction/responsive checks; final visual acceptance remains an integration gate. |
| Native engineering | M3 Project model | Checkpoint recorded | Versioned schema validation, migration, persistence, undo/redo and corrupted-data recovery tests pass. |
| Native engineering | M4 Schematic editor | Checkpoint recorded | Canvas, symbols, selection, zoom/snap/layers, wire editing and native round trips pass browser tests. |
| Native engineering | M5 Connectivity | Checkpoint recorded | Nets, terminal grouping, cross-references, numbering and rule diagnostics pass reference topology tests; see MILESTONE_5_ACCEPTANCE.md. |
| Native engineering | M6 Component library | Checkpoint recorded | Catalog metadata/search/filter/mapping/custom revisions pass tests with source provenance; see MILESTONE_6_ACCEPTANCE.md for retained 3D integration limits. |
| Building engineering | M7 Building design | Live workflow checkpoint recorded; retained engineering gates | Architectural plans/imports, rooms/zones/scales, lighting/sockets/boards/routes and circuit/equipment schedules persist, undo and pass geometric/electrical workflow tests. See MILESTONES_7_12_ACCEPTANCE.md for live coverage and retained gates. |
| Building engineering | M8 Calculations | Implemented; acceptance in progress | Unit-aware calculations pass independent engineering reference cases and invalid-input checks. |
| Panel engineering | M9 3D panels | Implemented; retained CAD gates | Enclosures, mounting/DIN rails, placement, 2D/3D synchronization and collision checks pass geometric workflows. |
| Automation | M10 PLC/automation | Implemented; example acceptance pending | PLC wiring, I/O mapping and motor-control documentation pass representative project tests. |
| Documentation | M11 Reports/exports | Implemented subset; interchange gates | Real PDF/SVG/CSV/JSON and other required outputs open correctly and agree with native project data. |
| Cloud/security | M12 Accounts/cloud | Implemented; live security gates | Authentication/profiles, ownership isolation, explicit cloud persistence/recovery and true menu status pass multi-user/security/responsive tests. |
| AI assistance | M13 Adigun BOT | In progress | Secure grounded backend, previewed/accepted reversible actions and both BOT addenda pass interaction/security tests. |
| Example validation | M14 First 50 | In progress | 50 distinct representative native projects each have independent validation evidence. |
| Example validation | M15 Reach 150 | Pending | 150 cumulative distinct projects load and pass their own applicable engineering checks. |
| Example validation | M16 Reach 300 | Pending | 300 cumulative projects cover commercial/industrial/automation/panels with individual validation. |
| Example validation | M17 Reach 500 | Pending | Complete manifest of 500 distinct projects; every project passes loading/connectivity/calculation/applicable-export checks. |
| Integration | M18 Regression | Pending | End-to-end engineering, synchronized 2D/3D, AI design, security, accessibility and four-language suites pass. |
| Release | M19 Production readiness | Pending | Performance, backups/recovery, security review, licensing and deployment/release checklist gates pass. |
| Release | M20 Verified release | Pending | Versioned release and documentation published; canonical live domain and production workflows verified. |

### Studio example acceptance checkpoint, 2026-11-29

The published residential source `8012b5227e332934f2e59b179e5a24ba5448b999`
contains 12 Studio examples. The prior live matrix covered ENG-0601, the
indicator and relay circuits, five manufacturer bench examples, and the
two-floor workshop. Separate live checks covered the voltage divider,
parallel DC loads, and residential plan. Cloudflare published PV source
`93e5a1d880574e5792908583d39e1cda33edd38d` with 13 examples. The live PV editor
test passed, including wiring and local save and reopen. The combined build
from `cf88e95` passed all 16 example cases, the picker coverage check,
analog I/O register edit and export, and DIN panel preview and OBJ export.
That build includes the pending analog, DIN-panel, and coil examples.

The matrix exercises native component edits, part placement, wire recoloring,
rerouting and reconnection, and local save and reopen for each example. The
separate legacy project catalog uses a different document format. Count an
adapted project toward Studio acceptance after its own native workflow passes.
The 50-project milestone and independent engineering review remain open.

For every increment: inspect diff/status, preserve existing work, run required checks, publish reviewed source without rewriting history, verify identical local/remote commit, wait for green hosted CI, deploy using existing Pages main/root configuration, then verify deployment and live workflows. Do not count development deployment as M19/M20 completion. Source excludes secrets, caches, build/test outputs and logs; the dedicated main deployment commit contains only reviewed distributable assets and provenance.

Historical DXF checkpoint: source 64a93a9c44145792c9b9ab55e62b74e725b4f42a; hosted CI 41588032897 and 41588027882 passed (138 unit/tooling and 92 browser tests, licensing/build/audit). Development deployment bffcdd90bf48b82c95a185980a14da5f40fbc165 passed Pages run 41588405373; live build-info matched source and both DXF browser workflows passed. Earlier cold-start failures were fixed by prebundling the worker dependency. The Windows fresh-cache run reported 92 successful scenarios but stalled in teardown and was interrupted; hosted CI provides the clean full-suite completion evidence.

M7 delivered so far: buildings/floors, editable/drawn measured polygon rooms, protected architectural/electrical layers, wall editing and door/window openings, bounded transformed/physical-unit SVG import, and bounded ASCII LINE/LWPOLYLINE DXF import with unit/layer preservation and unsupported-content reports. Room-based electrical/distribution zones now support validated membership and board references, plan highlighting, editing/removal and undo/reload (schema 13, 142 unit/tooling tests and nine building browser workflows). Schema 14 adds persisted plan scales and physical-size SVG export, with exact dimension and unchanged-geometry tests. Schema 15 adds existing-device plan placements and native room equipment schedules with layer/deletion protection and undo/reload. Schema 16 adds floor-first devices, explicit floor boards/circuits, user-entered load schedules and horizontal cable/conduit/tray routes with full reference/layer validation and reversible UI controls. Schema 17 adds vertical risers, additional building devices and circuit/PE documentation; broader zone geometry and complete documentation acceptance remain open. Current receipts are maintained in PROJECT_STATUS.md and VERIFICATION.md. Broader geometry and final visual acceptance remain open.

The owner authorizes continuous approved milestone execution. The full targeted engineering platform remains the goal; milestone completion is not final product acceptance.

Milestone 13 scope extension: the complete owner-supplied live co-pilot addendum is preserved in docs/specifications/ADIGUN_BOT_LIVE_COPILOT.txt and linked from PURSUED_GOAL.md. It requires proactive live canvas awareness, non-blocking suggestions/questions/explanations, accepted previewable reversible changes, guest assistance, authenticated explicit persistence, cooldown/edit suppression, tests and HELP documentation. Keep the master roadmap and all other requirements intact.

Milestone 13 floating-window extension: preserve and implement docs/specifications/ADIGUN_BOT_FLOATING_WINDOW.txt in addition to the live co-pilot addendum. Acceptance includes non-modal desktop canvas interaction; drag/resize and viewport bounds; minimize/maximize/restore/close/reopen; user-scoped layout persistence; unread/suggestion badges without automatic opening/focus theft; keyboard/ARIA/touch/mobile behavior; every listed test; and the HELP section/TOC. The later owner instruction supersedes fixed BOT positioning in the screenshot. Account layout storage belongs to the authenticated Supabase integration; engineering-action persistence rules remain intact.

Owner-approved top-right menu requirement: the active AdigunEplanAI header must use Saved locally → profile/status dot → compact language → settings → search → help, with equal square buttons, normal-flow flex spacing and no desktop/mobile overlap. Profile tooltip and true session-derived green/guest-gray dots are mandatory. Header/state ownership was inspected before implementation. The schema-17 interface now uses verified Supabase account state and has responsive/account browser evidence; legitimate live backend verification remains a Milestone 12 gate. See PURSUED_GOAL.md.
