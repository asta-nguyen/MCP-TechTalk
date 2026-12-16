// Knowledge base and ticket store for the demo server.
// Everything here is plain code: no MCP, no model. The server file only wires it up.
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const KB_DIR = join(ROOT, "kb");
const TICKETS_FILE = process.env.TICKETS_FILE ?? join(ROOT, "data", "tickets.json");

export type Article = { id: string; title: string; tenant: string; body: string };

/** Reads every kb/*.md file. Front matter holds id, title and tenant. */
export function loadArticles(): Article[] {
  return readdirSync(KB_DIR)
    .filter((f) => f.endsWith(".md"))
    .map((f) => {
      const text = readFileSync(join(KB_DIR, f), "utf8");
      const [, head, body] = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [];
      if (!head) throw new Error(`${f}: missing front matter`);
      const meta = Object.fromEntries(
        head.split("\n").map((line) => line.split(/:\s*/, 2) as [string, string]),
      );
      return { id: meta.id, title: meta.title, tenant: meta.tenant, body: body.trim() };
    });
}

/** Lower-case words of two or more letters or digits. "!!" has none. */
export function words(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).filter((w) => !STOP.has(w));
}
const STOP = new Set(["the", "and", "how", "do", "can", "my", "to", "of", "is", "it", "for", "a", "an", "in", "on", "what", "does"]);

/** Scores each article of one tenant by matching words; title matches count double. */
export function search(articles: Article[], tenant: string, query: string, limit: number) {
  const terms = words(query);
  const hits = articles
    .filter((a) => a.tenant === tenant)
    .map((a) => {
      const title = words(a.title);
      const body = words(a.body);
      const score = terms.reduce(
        (s, t) => s + (title.includes(t) ? 2 : 0) + (body.includes(t) ? 1 : 0),
        0,
      );
      return { a, score };
    })
    .filter((h) => h.score > 0)
    .sort((x, y) => y.score - x.score || x.a.id.localeCompare(y.a.id));
  return {
    total: hits.length,
    articles: hits.slice(0, limit).map(({ a }) => ({
      id: a.id,
      title: a.title,
      // The snippet is the article text, unchanged. The server does not filter
      // what authors wrote: deciding what to trust is the host's job.
      snippet: a.body.length > 700 ? a.body.slice(0, 700) + "..." : a.body,
    })),
    note:
      hits.length === 0
        ? "No article matched. Try other keywords, or create a ticket for a person to answer."
        : `Showing ${Math.min(limit, hits.length)} of ${hits.length}. Cite the article id in the answer.`,
  };
}

export type Ticket = {
  ticket_id: string;
  tenant: string;
  subject: string;
  description: string;
  priority: "low" | "normal" | "high";
  status: "open";
  created_at: string;
};

/** Appends a ticket to data/tickets.json and returns it. */
export function createTicket(tenant: string, input: Pick<Ticket, "subject" | "description" | "priority">): Ticket {
  const tickets: Ticket[] = existsSync(TICKETS_FILE) ? JSON.parse(readFileSync(TICKETS_FILE, "utf8")) : [];
  const ticket: Ticket = {
    ticket_id: `T-${1001 + tickets.length}`,
    tenant,
    ...input,
    status: "open",
    created_at: new Date().toISOString(),
  };
  mkdirSync(dirname(TICKETS_FILE), { recursive: true });
  writeFileSync(TICKETS_FILE, JSON.stringify([...tickets, ticket], null, 2) + "\n");
  return ticket;
}
