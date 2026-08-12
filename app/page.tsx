import { notFound } from "next/navigation";
import { db } from "@/lib/supabase";
import styles from "./page.module.css";

export const dynamic = "force-dynamic";

type Note = {
  id: string;
  content: string;
  category: string | null;
  type: string;
  author: string;
  created_at: string;
  reviewed_at: string | null;
};

type Search = { q?: string; type?: string; category?: string };

const TYPES = ["idea", "memory", "todo"];

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  // There is no login yet, and this page publishes every note John owns.
  // The guard comes out when Auth0 goes in, not before.
  if (process.env.NODE_ENV === "production") notFound();

  const { q, type, category } = await searchParams;

  let query = db()
    .from("notes")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (type) query = query.eq("type", type);
  if (category) query = query.eq("category", category);
  if (q) query = query.ilike("content", `%${q.replace(/[%_\\]/g, "\\$&")}%`);

  const { data, error } = await query;
  if (error) throw new Error(`Could not load notes: ${error.message}`);
  const notes = (data ?? []) as Note[];

  // Off the whole table, not the filtered rows — otherwise picking a category
  // removes every other category from the dropdown.
  const { data: catRows } = await db().from("notes").select("category");
  const categories = [
    ...new Set(
      ((catRows ?? []) as { category: string | null }[])
        .map((r) => r.category)
        .filter((c): c is string => Boolean(c)),
    ),
  ].sort();

  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <h1>Snackbar</h1>
        <span className={styles.count}>
          {notes.length} {notes.length === 1 ? "note" : "notes"}
        </span>
      </header>

      <form className={styles.filters} action="/" method="get">
        <input
          type="search"
          name="q"
          placeholder="Search notes"
          defaultValue={q ?? ""}
          className={styles.search}
        />
        <select name="type" defaultValue={type ?? ""} className={styles.select}>
          <option value="">any type</option>
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select
          name="category"
          defaultValue={category ?? ""}
          className={styles.select}
        >
          <option value="">any category</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <button type="submit" className={styles.go}>
          Filter
        </button>
        {(q || type || category) && (
          <a href="/" className={styles.clear}>
            Clear
          </a>
        )}
      </form>

      {notes.length === 0 ? (
        <p className={styles.empty}>Nothing here.</p>
      ) : (
        <ul className={styles.list}>
          {notes.map((n) => (
            <li key={n.id} className={styles.note}>
              <div className={styles.meta}>
                <time dateTime={n.created_at}>{n.created_at.slice(0, 10)}</time>
                <span className={styles.tag}>
                  {n.type}
                  {n.category ? `/${n.category}` : ""}
                </span>
                <span className={styles.author}>{n.author}</span>
                {!n.reviewed_at && <span className={styles.unread}>new</span>}
              </div>
              <p className={styles.body}>{n.content}</p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
