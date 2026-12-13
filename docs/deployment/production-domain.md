# Production deployment

Cloudflare Worker and static assets serve [AdigunEplanAI](https://adiguneplanai.hephzibahbehulah.com/). The workflow builds the exact verified `main` revision, checks that it is still current, packages the engineering planning library, and publishes the Worker and assets.

Configure the Cloudflare token as the `CLOUDFLARE_API_TOKEN` environment secret and the account ID as the `CLOUDFLARE_ACCOUNT_ID` environment variable in `cloudflare-production`. Keep Worker credentials in its secret store.

Verify the public editor, account and hosted help routes with:

```sh
node scripts/check-live-worker.mjs <merged-source-sha>
```

The check compares the public build manifest and entry-page hash with the expected revision. Cloudflare is the sole automatic production publisher for both public and private repositories.

The legacy `.github/workflows/pages.yml` workflow is a manual fallback, available through `workflow_dispatch` for public repositories with GitHub Pages configured. It retains its build, provenance, checksum, engineering-library, CNAME packaging and deployment steps. Changing repository visibility does not start a Pages deployment. No Pages settings or production-domain changes are made by this policy.
