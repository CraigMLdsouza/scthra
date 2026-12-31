const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function requireUser(req) {
  const header = String(req.headers?.authorization || "");
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Authentication is not configured");
  const response = await fetch(new URL("/auth/v1/user", url), {
    headers: { apikey: key, Authorization: "Bearer " + match[1] },
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) return null;
  const user = await response.json();
  if (!UUID.test(String(user?.id || ""))) return null;
  return { id: user.id, email: user.email || null };
}

export function authRequired(res) {
  return res.status(401).json({ error: "Sign in with Google to continue." });
}
