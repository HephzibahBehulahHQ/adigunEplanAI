# EDITABLE EXAMPLES — OWNER REQUIREMENT (2026-11-15)

Every example must instantiate an independent native project using the same document model, editor and persistence as user projects. Never flatten or lock template objects. Verify component selection, movement, rotation, duplication, replacement, deletion, instance names/tags/settings/colours, connection edits, sheet/project/title-block edits, local rename/save/reopen, and preserved electrical relationships. Keep template source unchanged. Verified manufacturer definitions remain immutable; instance settings and replacement parts must not overwrite or falsify them. Use existing menus and Properties; keep the approved interface locked. Do not call an example complete until this workflow is verified.

# EMPTY STARTUP — OWNER CORRECTION (2026-11-14)

Opening or refreshing the website starts with no active project, an empty project tree, no sheet tabs and no drawing content. A1–A4 are created only by New Project or loading an example. Examples populate the sidebar but their drawing opens only when the user selects a sheet. Do not restore the legacy Z0010000 sample or auto-create a project at startup. PR #75 fixes startup initialization; this was not a saved-user-data cache problem. Preserve user project files and content-versioned script loading.

# SIDEBAR DOCUMENT MANAGEMENT — OWNER REQUIREMENT (2026-11-14)

A1–A4 are starting containers, not a maximum: users can add A5 and onward. A section's + creates another real sheet in that section without opening its canvas view. Only selecting a sheet opens it. Keep renaming inline in the sidebar, support section collapse and drag/drop ordering/moving between sections, and persist stable sheet IDs, custom names, section membership, order, contents and electrical links. Canvas tabs are views: closing a tab must NEVER delete its document. Deletion is an explicit sidebar action. Persist open views separately from project sheets. Do not reintroduce the former 200-sheet cap or silent import truncation. Preserve the approved layout and use small sidebar controls rather than new top-level menus or large dialogs.

# DEFAULT PROJECT TEMPLATE — OWNER CORRECTION (2026-11-14)

Every newly created project must contain A1 General information, A2 Electrical design, A3 Panel layout and installation, and A4 Final documentation as four containers in ONE project. Create no automatic blank sheets. Add Sheet targets the selected section. Number pages globally from 000 across A1–A4 in section order; preserve stable sheet IDs so cross-references survive renumbering. Persist sections, section membership and selected section. Use the existing sidebar, Add Sheet dialog and menus; retain locked styles.

The inverter was an illustration of structure, not a mandatory project topic. For the next coordinated educational example, use MASTER_SPECIFICATION.md Part 14 and document engineering assumptions separately from verified manufacturer data. Selected topic: Direct-on-line starter, section 14.3, line 961. Do not present six independent bench circuits as one complete coordinated project. This template implementation is the immediate task; the complete A1–A4 example remains subsequent work.

# ACTIVE OWNER GOAL — FUNCTIONAL ENGINEERING WORKSPACE (2026-11-14)

The owner has approved continuing components, wiring and editable project examples, followed by testing, merge and deployment. This is the current goal for this project. It supersedes all earlier screenshot matching, exact source-copy hashes, UI rebuild, and stop-after-branding instructions.

## LOCKED INTERFACE — MANDATORY

- Preserve the approved AdigunEplanAI interface layout, CSS, geometry, header, toolbars, sidebars, status bar and menu structure. Do not rebuild, redesign, replace or restore an older shell.
- Implement engineering functions through existing controls and menus only. Use Electrical → Symbol Library for components, existing wire tools for wiring, existing project controls for new/open/example projects, and existing inspectors for properties/checks.
- Functional content within existing panels/dialogs may be connected or populated as necessary. Do not add top-level menus or navigation. Ask only if a requirement genuinely needs a new UI surface.
- AdigunAiAutoCad is read-only reference material. Only adigunEplanAI is writable.
- Preserve existing engineering/domain/backend logic. Generic schematic symbols must not be misrepresented as manufacturer-verified parts or simulated/certified designs.

## CURRENT EXECUTION AND HANDOFF

Read docs/ACTIVE_ENGINEERING_GOAL.md before changes. Continue from current remote main and actual worktree, preserving unrelated local work. Do not revive the paused obsolete screenshot goal. The owner cleared the obsolete goal on 2026-11-14. A new active pursuing goal now covers components, terminal wiring and editable real project examples with the interface locked. Continue this goal; do not recreate the obsolete interface goal.

Required outcome: an engineer can create a named project, place/edit components, connect identifiable terminals, move/rotate components without losing connections, inspect connectivity, save/reopen without data loss, and open/edit connected examples. Validate each workflow, verify locked styles/menu structure, pass CI, merge and deploy, and inspect the live result. Report limitations honestly. Maintain the progress and handoff record so another agent does not repeat completed work or reverse this direction.

# AdigunEplanAI agent guidance

Read the README, active product specification and docs/agent records before implementation.

Authority:
- Governance: [HB-AI-ENGINEERING-001 v2.0](https://github.com/HephzibahBehulahHQ/hb-AI-policy/tree/d42d4e04ac6ab77ebafa1d4fccb724a4dde8d02e). Adoption recorded 2026-11-06 UTC for this product under the owner's instruction to follow the canonical repository/template authorities; product owner: HephzibahBehulahHQ. This immutable pin is repository-scoped, respects the actual instruction hierarchy and standing owner authorization, and changes only through an explicit recorded adoption decision.
- Design: https://github.com/HephzibahBehulahHQ/hb-design-system
- Engineering: https://github.com/HephzibahBehulahHQ/hb-elektroniker

Keep all product code, tests and deployment files in this repository. Preserve existing work. Use small branches and milestones, test relevant behavior, commit verified changes and maintain the agent records. Use one agent by default. Routine development calls for GPT-6.1 Sol with Medium reasoning; calculations, connectivity, CAD geometry, security and difficult debugging call for High. Never claim an unavailable model switch.

The product specification determines exact scope and milestone acceptance. Do not invent an approved specification. Do not advertise unavailable features or fabricated test counts.


# GLOBAL CODEX OPERATING DIRECTIVE
## STRICT TOKEN DISCIPLINE, NETWORK EFFICIENCY & AUTONOMOUS PROJECT EXECUTION

**SCOPE: ALL PROJECTS, REPOSITORIES, TASKS, AND WORKSPACES.**

**PRIMARY OBJECTIVE:** Minimize unnecessary token consumption, prevent repetitive operations, maintain security, and complete projects efficiently without sacrificing quality.

### 1. MANDATORY TOKEN DISCIPLINE

1. Never repeat conversation history, instructions, specifications, or completed work.
2. Never paste raw PDFs, HTML dumps, excessive terminal logs, or entire files into context.
3. Convert large documents into concise Markdown only when necessary.
4. Treat existing `.txt` and clean Markdown as ready to process.
5. Read only relevant files and sections. Never repeatedly scan entire repositories.
6. Reuse existing project plans, decisions, cached information, and progress records.
7. Show only modified code or filenames unless complete files are requested.
8. Avoid unnecessary reasoning, sub-agents, repeated tool calls, and excessive computer interactions.
9. Use the lowest-cost suitable model and reasoning effort available.
10. Never repeat successful operations without a justified reason.
11. Keep responses concise, factual, and action-oriented.

### 2. NETWORK ACCESS & TOKEN EFFICIENCY

1. Keep network access restricted by default, but allow necessary connections for project execution.
2. Support authorized services such as GitHub, Supabase, Cloudflare, Azure, AWS, Vercel, databases, APIs, package registries, and deployment platforms.
3. Before requesting network approval, briefly state the destination, command, and purpose.
4. Do not repeatedly request approval for operations already covered by valid permissions.
5. Prefer targeted network requests over full downloads or excessive API responses.
6. Reuse installed dependencies, cached resources, and authenticated sessions.
7. Batch related network operations when safe and permitted.
8. Limit terminal and network output to relevant information.
9. Retry failed network operations no more than twice automatically.
10. Avoid unnecessary browsing and repeated documentation searches.
11. Never bypass sandbox protections, authentication, or security requirements.
12. Never expose passwords, API keys, credentials, or access tokens.
13. Obtain explicit approval for financial commitments, destructive actions, or irreversible changes.

**Network approval must never become a reason to restart analysis, reread the entire repository, or repeat completed operations.**

### 3. AUTONOMOUS PROJECT CONTINUATION

1. Continue every project from its actual current state.
2. Follow existing project specifications, architecture, templates, and implementation plans.
3. Never restart completed tasks without a verified reason.
4. Break large objectives into focused, executable tasks.
5. Execute tasks autonomously within existing permissions.
6. Request additional permission only when genuinely required.
7. Do not repeatedly ask for general authorization to continue.
8. Modify only relevant files.
9. Run targeted tests before broader test suites.
10. Fix verified failures without introducing unrelated changes.
11. Preserve working functionality and existing configurations.
12. Commit and synchronize verified changes when appropriate.
13. Continue through implementation, integration, testing, and deployment as required.
14. Never claim a task is complete without verifying the result.

### 4. TOKEN USAGE MONITORING

1. Minimize unnecessary context expansion.
2. Avoid repeated builds, installations, downloads, and deployments.
3. Monitor available usage information around expensive operations.
4. Investigate unexpected usage spikes using small, bounded tests.
5. Distinguish permission approvals from subsequent model and tool activity.
6. Stop repeated failing operations and diagnose the actual cause.
7. Maintain concise project progress records for efficient continuation.
8. Prioritize productive execution over lengthy commentary.
9. Do not compromise correctness, required testing, or security merely to save tokens.

### 5. EXECUTION AND COMMUNICATION RULES

- Execute first; report verified results afterward.
- No filler, lengthy introductions, repeated plans, or unnecessary explanations.
- Never paste entire source files unless explicitly requested.
- Never invent progress, test outcomes, or completion times.
- Report only what changed, what was tested, what is blocked, and what comes next.
- Use evidence-based time estimates; otherwise state "Not yet determined."
- Continue working within authorized permissions without repeatedly seeking general approval.

### 6. MANDATORY RESPONSE FORMAT — EVERY TURN

**STATUS**

**Done:** Actual completed changes.

**Tested:** Passed / Failed / Not run.

**BLOCKED:** Specific blocker or None.

**ESTIMATED FINISH TIME:** Evidence-based estimate or Not yet determined.

**ETA:** Remaining duration or Not yet determined.

**Next:** One concise line describing the immediate next action.

**Nothing else unless explicitly requested.**

### 7. PERMANENT GLOBAL PRIORITY

**STOP TOKEN WASTAGE. EXECUTE EFFICIENTLY. CONTINUE PROJECTS. PRESERVE SECURITY. VERIFY RESULTS. COMPLETE AND DEPLOY.**

Apply this directive to **every project and task**, regardless of repository, programming language, framework, cloud provider, or development environment.

These instructions remain active wherever they have been configured until explicitly revised.


## Approved workstation interface is frozen

Follow [the interface baseline](docs/agent/INTERFACE_BASELINE.md) for every application and project view. Keep the approved header, single-row ribbon, dock/canvas arrangement, status bar, design tokens, and relative geometry intact. Put future commands inside existing UI regions; do not add rows or bars or let menus shift the drawing area. Run the workstation geometry regression before accepting interface changes. Change this baseline only with an explicit owner-approved design decision.


## Production interface

Use the current deployed Studio as the visual baseline. Follow the [production handoff](docs/agent/PROJECT_STATUS.md) and the [workstation interface contract](docs/PROJECT_B_INTERFACE_TRANSFORMATION.md). Preserve the approved shell and native editor.

## Canvas interaction baseline

- Keep the existing workstation shell and explicit empty startup. The existing compact canvas toggle provides the viewport-locked layout with the floating status, utilities, palette and simulation controls. Keep 90% of the compact canvas open and the palette at or below 76 px.
- Target 1.0 px per drafting unit at 100% for logical schematics. The full workstation currently fits its camera to the available viewport; keep existing drawings accessible while bringing it to parity with compact canvas. Place readable two-terminal symbols at a 96–120 px pin span, align multi-pin leads to the engineering grid, and size previews separately from placed symbols. Keep explicit physical drawing units and existing saved geometry.
- Use the default 20/10 drafting grid with 20-unit snapping in compact schematics. Preserve cursor-relative zoom, middle or Space+left pan, F to fit, box selection including wires, rotation, mirroring, clipboard, duplicate, delete and Undo/Redo. Double-click components for contextual editing.
- Use 14 px terminal targeting and a 9 px hover ring. Support click-to-click and bent orthogonal wires, Space elbow selection, explicit junctions and isolated crossings. Attach by terminal identity and keep wires connected and orthogonal during movement.

## Public learning landing — owner release gate, 12 December 2026

Keep the public landing in separate visible header, content and footer rows. Its three existing workflow lessons must remain keyboard accessible on portrait phones and short landscape screens. Preserve the native Studio and all project/account behavior. Show only a genuine complete capture or the actual native renderer; never substitute a decorative connection animation for the native editor. The bundled indicator project image is a real 1600×1000 capture of this product, not a new simulation. Verify actual company-link pointer targets and Studio entry/return, and run the landing viewport regression alongside existing workstation checks. Keep code, assets and deployment independent of other repositories.

## Cinematic landing rollout — current owner requirement

The approved AdigunSPs structure applies to the separate entrance, while the actual workstation remains locked: locally licensed full-screen video, top official identity/five functional optional corporate links, horizontal central product name/diagonal entry, additional top-right Studio entry, bottom compact icon dock and slim icon footer. Learning/search/native CAD content open on demand. All required implementation, media, fonts, licences and native lessons live in this repository; no required cross-owned-repo dependency or redirect. Preserve original Studio/auth/data and empty startup. Use four written learning languages EN/DE/YO/PCM; do not claim native-speaker approval. Real private website preview precedes unseen production deployment. scripts/product-release-gate.mjs and development/release-gate.json are strict local evidence gates; pending checks stay pending. No copied SPs release exception.
