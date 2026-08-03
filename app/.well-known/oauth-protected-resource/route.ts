import {
  protectedResourceHandler,
  metadataCorsOptionsRequestHandler,
  getPublicOrigin,
} from "mcp-handler";

// RFC 9728. withMcpAuth already sends unauthenticated clients here, so this
// route has to exist for the 401 to mean anything. Until there is an
// authorization server to name, there is nothing truthful to publish — 404 is
// the honest answer, and better than pointing at one that isn't there.
const authServerUrl = process.env.SNACKBAR_AUTH_SERVER;

export function GET(req: Request) {
  if (!authServerUrl) return new Response("Not Found", { status: 404 });

  // Claude requires "resource" to match the URL typed into the connector
  // exactly, path and all. The default derivation yields the bare origin,
  // which would not match https://<host>/api/mcp. SNACKBAR_RESOURCE is the
  // same string the token audience is checked against, so the two cannot drift.
  return protectedResourceHandler({
    authServerUrls: [authServerUrl],
    resourceUrl: process.env.SNACKBAR_RESOURCE ?? `${getPublicOrigin(req)}/api/mcp`,
  })(req);
}

export const OPTIONS = metadataCorsOptionsRequestHandler();
