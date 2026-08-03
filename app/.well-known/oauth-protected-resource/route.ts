import {
  protectedResourceHandler,
  metadataCorsOptionsRequestHandler,
} from "mcp-handler";

// RFC 9728. withMcpAuth already sends unauthenticated clients here, so this
// route has to exist for the 401 to mean anything. Until there is an
// authorization server to name, there is nothing truthful to publish — 404 is
// the honest answer, and better than pointing at one that isn't there.
const authServerUrl = process.env.SNACKBAR_AUTH_SERVER;

const handler = authServerUrl
  ? protectedResourceHandler({ authServerUrls: [authServerUrl] })
  : null;

export function GET(req: Request) {
  if (!handler) return new Response("Not Found", { status: 404 });
  return handler(req);
}

export const OPTIONS = metadataCorsOptionsRequestHandler();
