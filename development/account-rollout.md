# Account rollout source candidate

Scope: compact the existing native account dialog, preserve current design tokens/native editor and all actual account/cloud providers. This is not a new account backend or a claim that the all-product rollout is complete.

## Source changes

- Credentials and code remain separate native dialog steps. Dialog is 420 px maximum, with a reachable sticky close/header, single-column forms, keyboard focus rings and four-language password visibility controls.
- Synchronous in-flight locks prevent duplicate same-tick account and cloud operations before React updates the disabled state.
- Worker429 replies distinguish application and provider throttles without user identifiers. Only a genuine numeric provider Retry-After (0–86400 seconds) is forwarded. No application reset time is invented; anti-abuse limits remain unchanged.
- Known retry intervals disable a new credentials submission and survive closing/reopening the mounted dialog. Active verification requests/cookies are not replaced by a429 reply.
- Pending image decodes are invalidated on owner change. Selected avatar preview/render/upload is bound to the current user, not inherited by a new account.

## Existing ownership foundations retained

Local library namespaces use stable product-scoped UUID identities, with guest data separate. Cloud/project/avatar clients bind requests and responses to verified user/token/epoch. The current native Studio keeps account-keyed tab drafts and clears active interactions on owner switch. Product-session RPCs and restrictive database policies remain authoritative. No schema, secret, provider setting, account or data migration has been changed.

## Verification

Five account Worker tests pass, including the original registration/OTP and immutable guest deadline tests and the added provider/application throttling regression. Full unit/tooling run:464 passed. Six current-Studio Playwright tests pass with a mocked provider, including native cloud roundtrip/recovery, owner switching, avatars and code/session gating; new browser check exercises duplicate submission and actual server-specified retry expiry across dialog reopen. These injected provider checks are **not actual two-user production authorisation tests**.

The local full check initially stopped solely because a temporary browser-runner config was unformatted; the config was formatted and is not part of this source change. Final `npm run check` passed: template/typecheck/lint/format, all464unit/tooling tests,159locked dependency licence records, notices and production build. The final avatar regression and four locale popup checks also passed (12viewport cases at320/390/1280×568, including Close/Escape).

## Release blockers and remaining scope

Normal HTTPS requests for production build-info and the non-starting guest check were refused by Cloudflare403/1010 in this environment. No bypass attempted. Production real email/account verification, two-real-account cloud/history/avatar isolation and native online roundtrip are pending. The existing exact-source owner-authorised release fingerprint deliberately remains unchanged; it does not authorise publishing modified account/backend sources. No production merge/deployment is claimed.

The held followup now adds separate signed-in Profile / Projects / Security views, explicit per-owner device snapshot storage, the actual native .adigun.json download and unsaved-work signout choices. A device snapshot is one explicitly saved slot per account/format in this browser; another save replaces it. It is not cloud storage, and operating-system/browser-profile access can expose local files.

The followup passes the full source check (469 unit/tooling tests plus types/lint/format/licences/notices/build) and eleven current-account browser cases, including twelve locale/viewport combinations and native device save → reload → reopen, actual download → native file import, no credentials in the download, no implicit cloud write, and A→actual UI signout/OTP→B device separation. The provider is injected; these are not real-production privacy tests. A same-tab StorageEvent test harness did not switch Supabase users and was replaced by the real UI flow; an ambiguous form/textbox locator was corrected without changing application behaviour.

This full followup remains unmerged because external example PR347/348 touch the same copied-interface test file. The clean initial bugfix release is prepared separately, without that native/index/test overlap. No forced update or external work replacement is authorised. Real two-account provider/cloud/history/avatar acceptance remains pending; no full-product completion or production deployment is claimed.

## Actual source-preview captures

These are the actual local product dialog, with injected account transport and no signed-in test identity. They are UI regression evidence, not proof of production email or backend authorisation.

![320 px account dialog](account-preview-320.png)

![1280 px account dialog](account-preview-1280.png)

## Mandatory standard adoption · 20 December 2026 v1

Read and adopted the organisation's [account and saving standard](https://github.com/HephzibahBehulahHQ/HephzibahBehulahHQ-Brand-Rules/blob/41f8dcc/global-accounts-and-trials/account-and-saving-standard.md) as a development reference. No runtime/build dependency is introduced. This adoption does not certify implementation.

The held followup is adding lifecycle privacy fences, cancelled private requests, explicit same-owner reopening and claimed/quarantined guest recovery. Fresh same-browser, cross-tab/BFCache and stale-callback checks remain required. Real hosted two-account/provider/ownership tests remain pending. The native manual Save still needs the required name/rename/separate-copy and destination dialog; the existing native `saveLocal()` is a file download and is not browser-device storage. No full v1 completion claim is made by the initial bounded release or this in-progress followup.

### 20 December followup: named Save and same-browser privacy

Held source candidate, not deployed or certified as a completed account rollout.

- Native toolbar Save and Ctrl+S now ask for the actual native project name. Cancel does not rename. Save as a new copy allocates a new native project identity. Download uses the real native codec and filename; authenticated device/cloud choices open the existing Projects destination controls rather than introducing a second cloud writer.
- Authority loss synchronously masks and blanks the native workspace, aborts account/project/avatar requests and invalidates generations. Guest null and suspended authority are distinct (CustomEvent normalises an undefined detail to null, so suspension uses an explicit non-owner sentinel).
- Account A's tab draft is retained privately and can be reopened explicitly only after A is verified. Guest drafts are bound only by the locally initiated verified login, never by generic session restore or an arbitrary later account. Unknown legacy bytes are quarantined without deleting them or showing a preview to another owner.
- Fixture browser checks passed: same-browser guest→A/private-save/logout→B→A explicit recovery; actual history back after a second-tab account change. Actual history return reported `bfcacheHit:false`; synthetic persisted pagehide/pageshow exercised the synchronous cached-page mask separately. This does not certify an actual BFCache cache hit.
- Named Save fixture check passed: cancellation, native name, new-copy identity, download, explicit device destination with no cloud write, and real native-file reopen.
- Pending: real hosted two-account authorization/privacy tests; actual BFCache-hit check; new exact-source release approval and normal CI before any followup publish. Registration and sign-in verification are not certified by fixture tests.

The later exact-hunk review found PR347/348 are not direct conflicts: PR347 tests apply to the followup and PR348 applies after PR347. Their open status does not block serial integration. Preserve their patches. Download requests retain dirty protection and Unicode names; staged device/cloud rename or copy is committed only after the selected save succeeds, and closing the destination panel cancels the intent.

### Continuity and cancellation completion in the same candidate

The account Close control and Escape cancel staged Save intent synchronously; queued close events cannot cancel a reopened destination dialog. Native dirty-work warnings include owner, pending anonymous, bound pre-login and quarantined tab drafts. Anonymous continuity can explicitly resume its own tab draft in the left project panel after suspension; a login in another document retires that anonymous claim and exposes no recovery title.

Verification screens survive Close and page refresh through bounded sessionStorage UI metadata containing only mode, start time and optional stable owner ID. No email, password, code or token is stored by this mechanism, and restore never requests a new code. Server verification remains authoritative. Local metadata expires after fifteen minutes as a UI cleanup bound, not a claim about code validity. Signed-out and different verified-owner transitions clear the pending screen.

Source and controlled browser regression coverage are distinct from the still-pending real hosted two-account and actual BFCache-hit acceptance. No shared provider configuration or new email was performed by this agent.
