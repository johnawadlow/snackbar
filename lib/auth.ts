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

const TOKEN_PREFIX = "snk_";

// Three channels, in order of preference:
//   1. Authorization: Bearer <token>  — clients that can set headers
//   2. ?token=<token>                 — clients that can't
//   3. /api/mcp/<token>               — clients that also drop query strings,
//                                       which is what claude.ai's custom
//                                       connector turned out to do
function presentedToken(req: Request, bearerToken?: string) {
  if (bearerToken) return bearerToken;

  const url = new URL(req.url);

  const fromQuery = url.searchParams.get("token");
  if (fromQuery) return fromQuery;

  const last = url.pathname.split("/").filter(Boolean).pop();
  return last?.startsWith(TOKEN_PREFIX) ? last : undefined;
}

export function verifyToken(req: Request, bearerToken?: string) {
  const token = presentedToken(req, bearerToken);
  if (!token) return undefined;

  const author = tokenMap().get(token);
  if (!author) return undefined;

  return { token, clientId: author, scopes: [] };
}
