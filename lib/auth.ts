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

export function verifyToken(_req: Request, bearerToken?: string) {
  if (!bearerToken) return undefined;

  const author = tokenMap().get(bearerToken);
  if (!author) return undefined;

  return { token: bearerToken, clientId: author, scopes: [] };
}
