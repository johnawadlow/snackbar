import { createRemoteJWKSet, jwtVerify } from "jose";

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

// The request is unused, but mcp-handler calls this as (req, bearerToken) and
// the position has to hold.
export async function verifyToken(_req: Request, bearerToken?: string) {
  if (!bearerToken) return undefined;

  return verifyOAuthToken(bearerToken);
}
