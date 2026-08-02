let tokens: Map<string, string> | null = null;

// SNACKBAR_TOKENS is a JSON object mapping token -> author, e.g.
// {"tok_abc...":"phone","tok_def...":"home"}
// The token IS the identity: a leaked token revokes one client, not the inbox.
function tokenMap(): Map<string, string> {
  if (tokens) return tokens;

  const raw = process.env.SNACKBAR_TOKENS;
  if (!raw) throw new Error("SNACKBAR_TOKENS must be set");

  const parsed = JSON.parse(raw) as Record<string, string>;
  tokens = new Map(Object.entries(parsed));
  return tokens;
}

// The Authorization header is the preferred channel. claude.ai's custom
// connector dialog only offers a URL and OAuth fields — no way to set a
// header — so a `?token=` query parameter is accepted as a fallback.
function presentedToken(req: Request, bearerToken?: string) {
  if (bearerToken) return bearerToken;
  return new URL(req.url).searchParams.get("token") ?? undefined;
}

export function verifyToken(req: Request, bearerToken?: string) {
  const token = presentedToken(req, bearerToken);
  if (!token) return undefined;

  const author = tokenMap().get(token);
  if (!author) return undefined;

  return { token, clientId: author, scopes: [] };
}
