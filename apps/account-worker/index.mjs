import accountWorker from "./account.mjs";

const releasePaths = new Set(["/", "/index.html", "/build-info.json"]);

export function createProductWorker(botWorker) {
  return {
    async fetch(request, env) {
      const { pathname } = new URL(request.url);
      if (pathname === "/api/account") return accountWorker.fetch(request, env);
      if (pathname === "/api/adigun-bot/help")
        return botWorker.fetch(request, env);
      const asset = await env.ASSETS.fetch(request);
      if (!releasePaths.has(pathname)) return asset;
      const response = new Response(asset.body, asset);
      response.headers.set("Cache-Control", "no-store");
      return response;
    },
  };
}
