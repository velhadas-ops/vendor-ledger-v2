import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LocalScanCache } from "./local-scan.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assets = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/theme.css", ["theme.css", "text/css; charset=utf-8"]],
  ["/assets/market-banner.png", ["assets/market-banner.png", "image/png"]],
  ["/assets/favicon.svg", ["assets/favicon.svg", "image/svg+xml"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/core.js", ["core.js", "text/javascript; charset=utf-8"]],
  ["/auctionator.js", ["auctionator.js", "text/javascript; charset=utf-8"]],
  ["/cross-house.js", ["cross-house.js", "text/javascript; charset=utf-8"]],
  ["/crafting.js", ["crafting.js", "text/javascript; charset=utf-8"]],
  ["/lookup.js", ["lookup.js", "text/javascript; charset=utf-8"]],
  ["/vendor-waypoints.js", ["vendor-waypoints.js", "text/javascript; charset=utf-8"]],
  ["/vendor-npcs.js", ["vendor-npcs.js", "text/javascript; charset=utf-8"]],
  ["/vendor-items.json", ["vendor-items.json", "application/json; charset=utf-8"]],
  ["/item-catalog.json", ["item-catalog.json", "application/json; charset=utf-8"]],
  ["/vendor-sell-values.json", ["vendor-sell-values.json", "application/json; charset=utf-8"]]
]);

export function createCompanionServer(scanCache = new LocalScanCache(), allowedSiteOrigin = process.env.WOW_LEDGER_ORIGIN) {
  const allowedOrigin = typeof allowedSiteOrigin === "string" && /^https:\/\/[^/]+$/.test(allowedSiteOrigin) ? allowedSiteOrigin : null;
  return http.createServer(async (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    const host = request.headers.host || "";
    const origin = request.headers.origin;
    const trustedHostedPage = origin && origin === allowedOrigin;
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host) || origin && origin !== `http://${host}` && !trustedHostedPage) {
      response.writeHead(403).end();
      return;
    }
    if (trustedHostedPage) {
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
      response.setHeader("Vary", "Origin");
    }
    if (request.method === "OPTIONS" && trustedHostedPage) {
      response.writeHead(204).end();
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }
    const requestUrl = new URL(request.url, `http://${host}`);
    const pathname = requestUrl.pathname;
    try {
      if (pathname === "/api/local-scan") {
        const scan = await scanCache.snapshot();
        if (scan.available) {
          const etag = `"${scan.version}"`;
          response.setHeader("ETag", etag);
          if (request.headers["if-none-match"] === etag || requestUrl.searchParams.get("version") === scan.version) {
            response.writeHead(304).end();
            return;
          }
        }
        const body = JSON.stringify(scan);
        response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        response.end(request.method === "HEAD" ? undefined : body);
        return;
      }
      const asset = assets.get(pathname);
      if (!asset) { response.writeHead(404).end(); return; }
      const body = await readFile(path.join(projectRoot, "dist", asset[0]));
      response.writeHead(200, { "Content-Type": asset[1] });
      response.end(request.method === "HEAD" ? undefined : body);
    } catch (error) {
      console.error(`Local companion request failed: ${error.message}`);
      response.writeHead(500).end("Local companion error");
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 4173;
  const server = createCompanionServer();
  server.on("error", error => {
    console.error(error.code === "EADDRINUSE" ? `Port ${port} is already in use. Stop the old preview server, then run npm start again.` : error.message);
    process.exitCode = 1;
  });
  server.listen(port, "127.0.0.1", () => {
    console.log(`Vendor Ledger is running at http://127.0.0.1:${port}/`);
    console.log("Auctionator files are checked automatically when the page requests an update.");
  });
}
