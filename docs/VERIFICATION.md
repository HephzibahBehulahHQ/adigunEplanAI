# Verification

Verify the exact source revision with the product-template gate, TypeScript, lint, formatting, Node tests, license metadata, runtime notices and the production build. Run Playwright against both the development and production builds.

The editor tests cover native placement, terminal routing, junctions, connected transforms, local save and reopen, and compact canvas controls. Engineering reference tests and model limits are documented separately. Passing the suite establishes the tested behavior and release integrity.

Use [production deployment](deployment/production-domain.md) to verify the live source commit, entry-page asset hash, account endpoint and hosted help authentication. Keep generated browser reports and local test data out of version control.
