const ALLOWED_MODELS = new Set([
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.5-pro"
]);

const DEFAULT_MODEL = "gemini-2.5-flash";
const MAX_BODY_CHARS = 120_000;

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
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
  if (req.method === "GET") {
    return sendJson(res, 200, {
      ok: true,
      configured: Boolean(process.env.GEMINI_API_KEY),
      defaultModel: DEFAULT_MODEL
    });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  const apiKey = process.env.GEMINI_API_KEY;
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

  const serializedLen = JSON.stringify(body).length;
  if (serializedLen > MAX_BODY_CHARS) {
    return sendJson(res, 413, { error: "Request payload exceeds limit." });
  }

  const requestedModel = typeof body.model === "string" ? body.model.trim() : DEFAULT_MODEL;
  const model = ALLOWED_MODELS.has(requestedModel) ? requestedModel : DEFAULT_MODEL;

  if (!Array.isArray(body.contents) || body.contents.length === 0) {
    return sendJson(res, 400, { error: "Field `contents` must be a non-empty array." });
  }

  const forwardPayload = {
    contents: body.contents
  };
  if (body.systemInstruction) forwardPayload.systemInstruction = body.systemInstruction;
  if (body.tools) forwardPayload.tools = body.tools;
  if (body.generationConfig) forwardPayload.generationConfig = body.generationConfig;

  try {
    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(forwardPayload)
      }
    );
    const text = await upstream.text();
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { error: text || `Upstream Gemini HTTP ${upstream.status}` };
    }
    return sendJson(res, upstream.status, parsed);
  } catch (err) {
    return sendJson(res, 502, {
      error: err instanceof Error ? err.message : "Failed to reach Gemini API."
    });
  }
}
