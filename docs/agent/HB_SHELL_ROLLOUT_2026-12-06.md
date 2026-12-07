# Owner-authorised company shell rollout

The owner explicitly authorised redesigning every product landing and adding or preserving a genuine fixed-viewport studio on 6 December 2026. This narrowly supersedes earlier frozen corporate-header instructions: the native engineering editor, document model, project semantics, commands, language/theme and product accounts remain intact.

This change adds one locally hosted HB identity/five-brand masthead and the exact existing corporate contact/social footer. Existing #studio and preset routes remain. The native fixed Canvas panels menu is offset above the new footer so Add Sheet remains clickable. New chrome is explicitly copied into the existing verified runtime; the actual HTML requests use content hashes. No DNS, Worker binding, auth, billing or publisher changes.

Validation: full npm run check (462 tests, typecheck, lint, formatting, template/authority/license/notices checks and build) passes. Chromium and WebKit cover 1440x900,1280x720,390x844,320x568: five brands visible, nine footer links, zero body scroll in studio/no horizontal overflow, actual project/A2-sheet creation and same-document exit/Back preserve the draft. Local account responses use the existing isolated guest fixture; production account behaviour is unchanged and separately verified after release.
