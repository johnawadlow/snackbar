import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { z } from "zod";
import { db } from "@/lib/supabase";
import { verifyToken } from "@/lib/auth";

type Note = {
  id: string;
  content: string;
  category: string | null;
  type: string;
  author: string;
  created_at: string;
  reviewed_at: string | null;
};

function day(iso: string) {
  return iso.slice(0, 10);
}

// One line per note keeps a full listing small enough to read in place.
function summarize(notes: Note[]) {
  if (notes.length === 0) return "No notes found.";
  return notes
    .map(
      (n) =>
        `${day(n.created_at)} [${n.type}${n.category ? `/${n.category}` : ""}] ` +
        `(${n.author})${n.reviewed_at ? "" : " *"} ${n.content}`,
    )
    .join("\n");
}

const base = createMcpHandler(
  (server) => {
    server.registerTool(
      "create_note",
      {
        title: "Create Note",
        description:
          "Save a note to John's snackbar. Use this whenever he wants to capture " +
          "an idea, a memory, or a todo for later.",
        inputSchema: z.object({
          content: z
            .string()
            .min(1)
            .describe("The note itself, in John's own words where possible."),
          type: z
            .enum(["idea", "memory", "todo"])
            .describe(
              "What the entry IS. 'idea' = something that might become a project. " +
                "'memory' = something worth remembering, never becomes work. " +
                "'todo' = a concrete task.",
            ),
          category: z
            .string()
            .optional()
            .describe(
              "Subject area — e.g. music, code, video. Free-form; use an existing " +
                "one from list_categories where it fits. Omit for a plain todo.",
            ),
        }),
      },
      async ({ content, type, category }, ctx) => {
        const author = ctx.http?.authInfo?.clientId ?? "unknown";

        const { data, error } = await db()
          .from("notes")
          .insert({ content, type, category: category ?? null, author })
          .select()
          .single();

        if (error) throw new Error(`Could not save note: ${error.message}`);

        return {
          content: [
            {
              type: "text",
              text: `Saved to the snackbar as ${type}${category ? `/${category}` : ""}, from ${author}.\nid: ${data.id}`,
            },
          ],
        };
      },
    );

    server.registerTool(
      "list_notes",
      {
        title: "List Notes",
        description:
          "List notes from the snackbar, newest first. An asterisk marks a note " +
          "that has not been reviewed yet.",
        inputSchema: z.object({
          limit: z.number().int().min(1).max(200).default(25),
          type: z.enum(["idea", "memory", "todo"]).optional(),
          category: z.string().optional(),
          unreviewed_only: z.boolean().default(false),
        }),
      },
      async ({ limit, type, category, unreviewed_only }) => {
        let q = db()
          .from("notes")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(limit);

        if (type) q = q.eq("type", type);
        if (category) q = q.eq("category", category);
        if (unreviewed_only) q = q.is("reviewed_at", null);

        const { data, error } = await q;
        if (error) throw new Error(`Could not list notes: ${error.message}`);

        return { content: [{ type: "text", text: summarize(data as Note[]) }] };
      },
    );

    server.registerTool(
      "search_notes",
      {
        title: "Search Notes",
        description: "Find notes whose text contains the given words.",
        inputSchema: z.object({
          query: z.string().min(1),
          limit: z.number().int().min(1).max(200).default(25),
        }),
      },
      async ({ query, limit }) => {
        // Escape the LIKE wildcards so a literal % or _ in the query stays literal.
        const escaped = query.replace(/[%_\\]/g, "\\$&");

        const { data, error } = await db()
          .from("notes")
          .select("*")
          .ilike("content", `%${escaped}%`)
          .order("created_at", { ascending: false })
          .limit(limit);

        if (error) throw new Error(`Could not search notes: ${error.message}`);

        return { content: [{ type: "text", text: summarize(data as Note[]) }] };
      },
    );

    server.registerTool(
      "list_categories",
      {
        title: "List Categories",
        description:
          "Show which categories have been used so far, with a count for each. " +
          "Categories are free-form — check here before inventing a new one.",
        inputSchema: z.object({}),
      },
      async () => {
        const { data, error } = await db().from("notes").select("category");
        if (error) throw new Error(`Could not list categories: ${error.message}`);

        const counts = new Map<string, number>();
        for (const row of data as { category: string | null }[]) {
          if (!row.category) continue;
          counts.set(row.category, (counts.get(row.category) ?? 0) + 1);
        }

        if (counts.size === 0) {
          return { content: [{ type: "text", text: "No categories used yet." }] };
        }

        const text = [...counts.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([name, n]) => `${name} (${n})`)
          .join("\n");

        return { content: [{ type: "text", text }] };
      },
    );
  },
  { serverInfo: { name: "snackbar", version: "1.0.0" } },
);

// Mounted at both /api/mcp (Authorization header or ?token=) and
// /api/mcp/<token>, for clients that can send neither.
export const handler = withMcpAuth(base, verifyToken, { required: true });
