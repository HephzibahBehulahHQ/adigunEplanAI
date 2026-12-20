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

Further scope remains for a fully separated signed-in profile/project/recovery experience and explicit device/file destination wording in every native save surface. This bounded candidate improves source behaviour and preserves existing formats rather than falsely certifying the entire proposal.

## Actual source-preview captures

These are the actual local product dialog, with injected account transport and no signed-in test identity. They are UI regression evidence, not proof of production email or backend authorisation.

![320 px account dialog](account-preview-320.png)

![1280 px account dialog](account-preview-1280.png)
