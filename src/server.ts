// Support knowledge base MCP server (stdio). The core of the slides: about 20 lines per tool.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { loadArticles, search, words, createTicket } from "./kb.js";

// The host sets the tenant. It is never a tool argument, so the model cannot change it.
const TENANT = process.env.KB_TENANT;
if (!TENANT) {
  console.error("KB_TENANT is not set"); // stderr only: stdout carries the protocol
  process.exit(1);
}
const ARTICLES = loadArticles();
const server = new McpServer({ name: "support-kb", version: "1.0.0" });

server.registerTool(
  "search_knowledge_base",
  {
    title: "Search knowledge base",
    description:
      "Search the support knowledge base for articles that answer a customer question. " +
      "Read-only. Returns the best matching articles with their ids. An empty result is normal.",
    inputSchema: {
      query: z.string().min(2).max(200).describe("Keywords from the customer question"),
      limit: z.number().int().min(1).max(5).default(3).describe("How many articles to return"),
    },
    outputSchema: {
      total: z.number(),
      articles: z.array(z.object({ id: z.string(), title: z.string(), snippet: z.string() })),
      note: z.string(),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ query, limit }) => {
    if (words(query).length === 0) throw new Error("Query has no searchable words.");
    const result = search(ARTICLES, TENANT, query, limit);
    return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
  },
);

server.registerTool(
  "create_ticket",
  {
    title: "Create support ticket",
    description:
      "Open a ticket for a human support agent when no article answers the question. " +
      "Writes data. Returns the ticket id to give to the customer.",
    inputSchema: {
      subject: z.string().min(5).max(120),
      description: z.string().min(10).max(2000).describe("What the customer needs, in their words"),
      priority: z.enum(["low", "normal", "high"]).default("normal"),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  },
  async (input) => {
    const ticket = createTicket(TENANT, input);
    return { content: [{ type: "text", text: JSON.stringify(ticket) }], structuredContent: ticket };
  },
);

await server.connect(new StdioServerTransport()); // waits for a host to speak first
console.error(`support-kb running on stdio, tenant ${TENANT}`);
