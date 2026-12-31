const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function retryAfterSeconds(response) {
  const raw = response.headers.get("retry-after");
  if (raw) {
    const numeric = Number(raw);
    const seconds = Number.isFinite(numeric)
      ? numeric
      : Math.ceil((Date.parse(raw) - Date.now()) / 1000);
    if (Number.isFinite(seconds) && seconds > 0) return Math.max(1, Math.min(86400, Math.ceil(seconds)));
  }
  const reset = Number(response.headers.get("x-ratelimit-reset"));
  if (Number.isFinite(reset) && reset > 0) {
    return Math.max(1, Math.min(86400, Math.ceil(reset - Date.now() / 1000)));
  }
  return 60;
}

export async function requireUser(req, res = null) {
  const setRetryHeader = seconds => {
    if (res && Number.isFinite(seconds) && seconds > 0) {
      res.setHeader("Retry-After", String(Math.max(1, Math.min(86400, Math.ceil(seconds)))));
    }
  };
  const header = String(req.headers?.authorization || "");
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Authentication is not configured");

  let response;
  try {
    response = await fetch(new URL("/auth/v1/user", url), {
      headers: { apikey: key, Authorization: "Bearer " + match[1] },
      signal: AbortSignal.timeout(8000)
    });
  } catch (cause) {
    const error = new Error("Authentication service is temporarily unavailable");
    error.status = 503;
    error.retryAfterSeconds = 30;
    error.cause = cause;
    setRetryHeader(error.retryAfterSeconds);
    throw error;
  }

  if (response.status === 429 ||
      (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0")) {
    const error = new Error("Authentication service is rate-limited");
    error.status = 503;
    error.retryAfterSeconds = retryAfterSeconds(response);
    setRetryHeader(error.retryAfterSeconds);
    throw error;
  }
  if (response.status >= 500) {
    const error = new Error("Authentication service is temporarily unavailable");
    error.status = 503;
    const raw = response.headers.get("retry-after");
    error.retryAfterSeconds = raw ? retryAfterSeconds(response) : 30;
    setRetryHeader(error.retryAfterSeconds);
    throw error;
  }
  if (!response.ok) return null;

  const user = await response.json();
  if (!UUID.test(String(user?.id || ""))) return null;
  return { id: user.id, email: user.email || null };
}

export function authRequired(res) {
  return res.status(401).json({ error: "Sign in with Google to continue." });
}
