import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LocalScanCache } from "./local-scan.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.join(projectRoot, "dist");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon"
};

const DEFAULT_ALLOWED_ORIGINS = [
  "https://vendor-ledger-v2.vercel.app",
  "https://vendor-ledger-v2-exp.vercel.app"
];

function parseAllowedOrigins(env = process.env) {
  const raw = [...DEFAULT_ALLOWED_ORIGINS, env.WOW_LEDGER_ORIGIN, env.WOW_LEDGER_ORIGINS]
    .filter(Boolean)
    .join(",");
  return new Set(
    raw
      .split(",")
      .map(s => s.trim())
      .filter(s => /^https:\/\/[^/]+$/.test(s))
  );
}

export function createCompanionServer(scanCache = new LocalScanCache(), allowedOrigins = parseAllowedOrigins()) {
  const sseClients = new Set();
  let lastNotifiedVersion = null;

  const timer = setInterval(async () => {
    if (!sseClients.size) return;
    try {
      const scan = await scanCache.snapshot();
      const version = scan.available ? scan.version : "unavailable";
      if (version !== lastNotifiedVersion) {
        lastNotifiedVersion = version;
        const payload = `event: scan\ndata: ${JSON.stringify({ available: scan.available, version: scan.version ?? null })}\n\n`;
        for (const client of sseClients) client.write(payload);
      }
    } catch {
      // Ignore transient file-read races while WoW is flushing SavedVariables.
    }
  }, 4000);
  timer.unref();

  const server = http.createServer(async (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");

    const host = request.headers.host || "";
    const origin = request.headers.origin;
    const isLocalHost = /^(127\.0\.0\.1|localhost):\d+$/.test(host);
    const isLocalOrigin = Boolean(origin && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin));
    const trustedHostedPage = Boolean(origin && allowedOrigins.has(origin));

    if (!isLocalHost || (origin && origin !== `http://${host}` && !isLocalOrigin && !trustedHostedPage)) {
      response.writeHead(403).end();
      return;
    }

    if (trustedHostedPage || isLocalOrigin) {
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
      response.setHeader("Access-Control-Allow-Private-Network", "true");
      response.setHeader("Vary", "Origin");
    }

    if (request.method === "OPTIONS" && (trustedHostedPage || isLocalOrigin)) {
      response.writeHead(204).end();
      return;
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }

    const requestUrl = new URL(request.url || "/", `http://${host}`);
    const pathname = requestUrl.pathname;

    try {
      if (pathname === "/api/health") {
        const body = JSON.stringify({ ok: true, service: "vendor-ledger-companion", version: "2.0.0" });
        response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        response.end(request.method === "HEAD" ? undefined : body);
        return;
      }

      if (pathname === "/api/events") {
        response.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          Connection: "keep-alive"
        });
        response.write("event: ready\ndata: {}\n\n");
        sseClients.add(response);
        request.on("close", () => sseClients.delete(response));
        return;
      }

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

      const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      const candidate = path.resolve(distDir, rel);
      if (candidate !== distDir && !candidate.startsWith(distDir + path.sep)) {
        response.writeHead(403).end();
        return;
      }
      let target = candidate;
      try {
        const info = await stat(target);
        if (!info.isFile()) target = path.join(distDir, "index.html");
      } catch {
        target = path.join(distDir, "index.html");
      }
      let body;
      try {
        body = await readFile(target);
      } catch (error) {
        // The API is useful before the web bundle has been built. A missing
        // dist/index.html is an absent page, not a server failure.
        if (error?.code === "ENOENT") {
          response.writeHead(404).end("Page not built");
          return;
        }
        throw error;
      }
      const ext = path.extname(target).toLowerCase();
      response.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      response.end(request.method === "HEAD" ? undefined : body);
    } catch (error) {
      console.error(`Local companion request failed: ${error.message}`);
      response.writeHead(500).end("Local companion error");
    }
  });

  server.on("close", () => {
    clearInterval(timer);
    for (const client of sseClients) client.end();
    sseClients.clear();
  });

  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 4173;
  const server = createCompanionServer();
  server.on("error", error => {
    console.error(
      error.code === "EADDRINUSE"
        ? `Port ${port} is already in use. Stop the old companion server, then run npm start again.`
        : error.message
    );
    process.exitCode = 1;
  });
  server.listen(port, "127.0.0.1", () => {
    console.log(`Vendor Ledger v2 companion running at http://127.0.0.1:${port}/`);
    console.log("Watching WoW Forever SavedVariables (Auctionator, ForeverForge_Auction, TSM AppHelper) for EU PvP Horde scan updates.");
  });
}
