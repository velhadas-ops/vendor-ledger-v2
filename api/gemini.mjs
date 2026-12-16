const ALLOWED_MODELS = new Set([
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-3-flash-preview"
]);

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const MAX_BODY_CHARS = 120_000;
const UPSTREAM_TIMEOUT_MS = 45_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 25;

const rateLimitBuckets = new Map();

function isAllowedHostname(hostname) {
  const h = String(hostname || "").trim().toLowerCase();
  return (
    h === "localhost" ||
    h === "127.0.0.1" ||
    /^vendor-ledger-v2[^.]*\.vercel\.app$/i.test(h)
  );
}

function getAllowedCorsOrigin(req) {
  const origin = req.headers?.origin;
  if (typeof origin !== "string" || origin.trim() === "") return null;
  try {
    const parsed = new URL(origin.trim());
    if (!isAllowedHostname(parsed.hostname)) return null;
    if (parsed.protocol === "https:") return parsed.origin;
    if ((parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") && parsed.protocol === "http:") {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

function setCorsHeaders(req, res) {
  res.setHeader("Vary", "Origin");
  const allowedOrigin = getAllowedCorsOrigin(req);
  if (allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }
  return allowedOrigin;
}

function isAllowedPostRequest(req) {
  const headers = req.headers || {};
  const origin = headers.origin;
  if (typeof origin === "string" && origin.trim() !== "") {
    return getAllowedCorsOrigin(req) !== null;
  }

  if (headers["sec-fetch-site"] === "cross-site") {
    return false;
  }

  const host = headers.host;
  if (typeof host !== "string" || !host.trim()) {
    return false;
  }
  try {
    const parsedHost = new URL(`http://${host.trim()}`);
    return isAllowedHostname(parsedHost.hostname);
  } catch {
    return false;
  }
}

function getClientIp(req) {
  const headers = req.headers || {};
  const xff = headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    return xff.split(",")[0].trim();
  }
  if (Array.isArray(xff) && xff.length > 0) {
    return String(xff[0]).split(",")[0].trim();
  }
  const realIp = headers["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

function checkRateLimit(ip, now = Date.now()) {
  if (rateLimitBuckets.size > 500) {
    for (const [key, entry] of rateLimitBuckets) {
      if (now >= entry.resetAt) rateLimitBuckets.delete(key);
    }
  }
  let bucket = rateLimitBuckets.get(ip);
  if (!bucket || now >= bucket.resetAt) {
    bucket = { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
    rateLimitBuckets.set(ip, bucket);
  }
  if (bucket.count >= RATE_LIMIT_MAX) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
    };
  }
  bucket.count += 1;
  return { allowed: true };
}

function sanitizeErrorText(msg) {
  return String(msg || "")
    .replace(/https?:\/\/\S+/gi, "[redacted-url]")
    .replace(/([?&]key=)[^&\s]+/gi, "$1[redacted]")
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, "[redacted-key]")
    .replace(/AQ\.[0-9A-Za-z._-]{10,}/g, "[redacted-key]");
}

function validateTools(rawTools) {
  if (rawTools === undefined || rawTools === null) return undefined;
  if (!Array.isArray(rawTools)) {
    throw Object.assign(new Error("Field `tools` must be an array."), { statusCode: 400 });
  }
  const sanitized = [];
  for (const entry of rawTools) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw Object.assign(new Error("Invalid tool entry."), { statusCode: 400 });
    }
    const keys = Object.keys(entry);
    if (keys.some(k => k !== "functionDeclarations") || !Array.isArray(entry.functionDeclarations)) {
      throw Object.assign(
        new Error("Only `functionDeclarations` tools are allowed."),
        { statusCode: 400 }
      );
    }
    sanitized.push({ functionDeclarations: entry.functionDeclarations });
  }
  return sanitized.length > 0 ? sanitized : undefined;
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  if (typeof req.body === "string") {
    if (req.body.length > MAX_BODY_CHARS) {
      throw Object.assign(new Error("Request payload exceeds limit."), { statusCode: 413 });
    }
    return req.body ? JSON.parse(req.body) : {};
  }
  if (req.body && typeof req.body === "object") {
    return req.body;
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const str = typeof chunk === "string" ? chunk : chunk.toString("utf8");
    total += str.length;
    if (total > MAX_BODY_CHARS) {
      throw Object.assign(new Error("Request payload exceeds limit."), { statusCode: 413 });
    }
    chunks.push(str);
  }
  const raw = chunks.join("");
  if (!raw) return {};
  return JSON.parse(raw);
}

export default async function handler(req, res) {
  const allowedOrigin = setCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    if (req.headers?.origin && !allowedOrigin) {
      return sendJson(res, 403, { error: "Origin not allowed." });
    }
    res.statusCode = 204;
    res.setHeader("Cache-Control", "no-store");
    return res.end();
  }

  if (req.method === "GET") {
    return sendJson(res, 200, {
      ok: true,
      configured: Boolean(process.env.GEMINI_API_KEY),
      defaultModel: DEFAULT_MODEL
    });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST, OPTIONS");
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  if (!isAllowedPostRequest(req)) {
    return sendJson(res, 403, { error: "Origin not allowed." });
  }

  const rate = checkRateLimit(getClientIp(req));
  if (!rate.allowed) {
    res.setHeader("Retry-After", String(rate.retryAfterSec));
    return sendJson(res, 429, { error: "Too many requests. Please wait a minute before retrying." });
  }

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return sendJson(res, 503, {
      error: "Server GEMINI_API_KEY not configured. Add a personal key in Copilot Settings or set GEMINI_API_KEY on Vercel."
    });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const status = err?.statusCode || 400;
    return sendJson(res, status, { error: err?.message || "Invalid JSON request body." });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return sendJson(res, 400, { error: "Request body must be a JSON object." });
  }

  const serializedLen = JSON.stringify(body).length;
  if (serializedLen > MAX_BODY_CHARS) {
    return sendJson(res, 413, { error: "Request payload exceeds limit." });
  }

  const requestedModel = typeof body.model === "string" ? body.model.trim() : DEFAULT_MODEL;
  const model = ALLOWED_MODELS.has(requestedModel) ? requestedModel : DEFAULT_MODEL;

  if (!Array.isArray(body.contents) || body.contents.length === 0) {
    return sendJson(res, 400, { error: "Field `contents` must be a non-empty array." });
  }

  let validatedTools;
  try {
    validatedTools = validateTools(body.tools);
  } catch (err) {
    return sendJson(res, err?.statusCode || 400, { error: err?.message || "Invalid `tools` field." });
  }

  const forwardPayload = {
    contents: body.contents
  };
  if (body.systemInstruction) forwardPayload.systemInstruction = body.systemInstruction;
  if (validatedTools) forwardPayload.tools = validatedTools;
  if (body.generationConfig) forwardPayload.generationConfig = body.generationConfig;

  try {
    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify(forwardPayload),
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
      }
    );
    const text = await upstream.text();
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { error: sanitizeErrorText(text) || `Upstream Gemini HTTP ${upstream.status}` };
    }
    return sendJson(res, upstream.status, parsed);
  } catch (err) {
    const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
    const rawMsg = err instanceof Error ? err.message : "";
    const safeMsg = isTimeout
      ? "Upstream Gemini request timed out."
      : sanitizeErrorText(rawMsg) || "Failed to reach Gemini API.";
    return sendJson(res, 502, {
      error: safeMsg
    });
  }
}
