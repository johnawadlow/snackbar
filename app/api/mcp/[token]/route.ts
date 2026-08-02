import { handler } from "@/lib/mcp";

// The token rides in the path because some clients — claude.ai's custom
// connector among them — drop the query string before calling the server.
// verifyToken reads it back off the request URL.
export { handler as GET, handler as POST };
