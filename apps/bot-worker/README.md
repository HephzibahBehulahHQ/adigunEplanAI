# Hosted Adigun BOT help

This Worker is a read-only hosted help endpoint. It accepts a question and a registered Supabase session. Workers AI selects relevant section IDs from the shipped help index, and the endpoint returns excerpts from the bundled documentation. The request contract accepts no project payload.

The production product Worker serves this handler at the same-origin path `/api/adigun-bot/help`. GitHub Actions deploys that Worker with the static site, the Workers AI binding and the two rate-limit bindings. The product Worker uses its existing `SUPABASE_PUBLISHABLE_KEY` setting for session verification. Studio uses the verified Account session from the existing Account panel. Closing the BOT clears the form and cancels in-flight help requests.

The binding uses [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/configuration/bindings/). [Rate counters](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) apply per Cloudflare location and are approximate.
