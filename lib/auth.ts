import { createRemoteJWKSet, jwtVerify } from "jose";

let tokens: Map<string, string> | null = null;

// SNACKBAR_TOKENS is a JSON object mapping token -> author, e.g.
// {"tok_abc...":"phone","tok_def...":"home"}
// The token IS the identity: a leaked token revokes one client, not the inbox.
// Optional now that OAuth can carry a client: an absent map means no bearer
// clients, not a broken deployment.
function tokenMap(): Map<string, string> {
  if (tokens) return tokens;

  const raw = process.env.SNACKBAR_TOKENS;
  const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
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

const issuer = process.env.SNACKBAR_AUTH_SERVER;
const resource = process.env.SNACKBAR_RESOURCE;
const allowedSubject = process.env.SNACKBAR_ALLOWED_SUBJECT;

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function signingKeys(iss: string) {
  if (!jwks) {
    jwks = createRemoteJWKSet(
      new URL(`${iss.replace(/\/$/, "")}/.well-known/jwks.json`),
    );
  }
  return jwks;
}

// Anything the authorization server issued: the claude.ai connector, and every
// surface that rides that one account. Failure is silent and total — an opaque
// token, a wrong audience, a bad signature and an expired token all look the
// same from here, which is what we want.
async function verifyOAuthToken(token: string) {
  if (!issuer || !resource) return undefined;

  let sub: string | undefined;
  try {
    const { payload } = await jwtVerify(token, signingKeys(issuer), {
      issuer,
      audience: resource,
    });
    sub = payload.sub;
  } catch (err) {
    // Never the token, only why it lost: an opaque token and a wrong audience
    // are the two likely first failures and they need telling apart.
    console.warn(`OAuth token rejected: ${(err as Error).message}`);
    return undefined;
  }
  if (!sub) return undefined;

  // Fail closed. Proving who you are is not the same as being allowed in, so an
  // unset allowlist rejects everyone rather than admitting anyone with an
  // account on the tenant. The log line is how you learn your own subject.
  if (!allowedSubject) {
    console.warn(`Rejected OAuth token: SNACKBAR_ALLOWED_SUBJECT is unset. Presented sub: ${sub}`);
    return undefined;
  }
  if (sub !== allowedSubject) {
    console.warn(`Rejected OAuth token for unexpected subject: ${sub}`);
    return undefined;
  }

  return { token, clientId: "claude", scopes: [] };
}

export async function verifyToken(req: Request, bearerToken?: string) {
  const token = presentedToken(req, bearerToken);
  if (!token) return undefined;

  const author = tokenMap().get(token);
  if (author) return { token, clientId: author, scopes: [] };

  return verifyOAuthToken(token);
}
