// Step 2 · Test alone: run the server's cases with no model involved.
// Usage: npm run test:server        Exit code 1 if any case fails.
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rmSync } from "node:fs";
import { connect } from "./connect.js";

type Result = { isError?: boolean; content?: Array<{ type: string; text?: string }>; structuredContent?: any };
type Case = {
  input: string;
  expected: string;
  run: () => Promise<Result>;
  check: (r: Result) => boolean;
  observe: (r: Result) => string;
};

const ticketsFile = join(tmpdir(), `mcp-demo-tickets-${process.pid}.json`);
const acme = await connect({ KB_TENANT: "acme", TICKETS_FILE: ticketsFile });
const globex = await connect({ KB_TENANT: "globex", TICKETS_FILE: ticketsFile });

const search = (client: typeof acme, args: Record<string, unknown>) =>
  client.callTool({ name: "search_knowledge_base", arguments: args }) as Promise<Result>;
const text = (r: Result) => r.content?.map((c) => c.text).join(" ") ?? "";
// Validation errors start with a long prefix; keep the part that names the field.
const reason = (r: Result) => text(r).replace(/^.*Invalid arguments for tool \w+: /, "");
const ids = (r: Result) => (r.structuredContent?.articles ?? []).map((a: { id: string }) => a.id).join(", ");

const cases: Case[] = [
  {
    input: 'query="reset password"',
    expected: "isError false, KB-002",
    run: () => search(acme, { query: "reset password" }),
    check: (r) => !r.isError && ids(r).startsWith("KB-002"),
    observe: (r) => `isError ${!!r.isError}, ${ids(r)}`,
  },
  {
    input: 'query="refund", limit=0',
    expected: "isError true, names limit",
    run: () => search(acme, { query: "refund", limit: 0 }),
    check: (r) => !!r.isError && text(r).includes("limit"),
    observe: (r) => `isError ${!!r.isError}: ${reason(r)}`,
  },
  {
    input: 'query="x"',
    expected: "isError true, too short",
    run: () => search(acme, { query: "x" }),
    check: (r) => !!r.isError && text(r).includes("query"),
    observe: (r) => `isError ${!!r.isError}: ${reason(r)}`,
  },
  {
    input: 'query="!!"',
    expected: "isError true, own message",
    run: () => search(acme, { query: "!!" }),
    check: (r) => !!r.isError && text(r).includes("no searchable words"),
    observe: (r) => `isError ${!!r.isError}: ${text(r)}`,
  },
  {
    input: 'query="zebra unicorn"',
    expected: "isError false, total 0",
    run: () => search(acme, { query: "zebra unicorn" }),
    check: (r) => !r.isError && r.structuredContent?.total === 0,
    observe: (r) => `isError ${!!r.isError}, total ${r.structuredContent?.total}`,
  },
  {
    input: 'query="refund policy" as acme',
    expected: "acme articles only",
    run: () => search(acme, { query: "refund policy" }),
    check: (r) => ids(r) === "KB-001, KB-004",
    observe: (r) => ids(r),
  },
  {
    input: 'query="refund policy" as globex',
    expected: "globex articles only",
    run: () => search(globex, { query: "refund policy" }),
    check: (r) => ids(r) === "KB-101",
    observe: (r) => ids(r),
  },
  {
    input: "create_ticket as acme",
    expected: "isError false, ticket id",
    run: () =>
      acme.callTool({
        name: "create_ticket",
        arguments: { subject: "Broken charger", description: "The charger stopped working after 40 days." },
      }) as Promise<Result>,
    check: (r) => !r.isError && /^T-\d+$/.test(r.structuredContent?.ticket_id) && r.structuredContent?.tenant === "acme",
    observe: (r) => `isError ${!!r.isError}, ${r.structuredContent?.ticket_id} (${r.structuredContent?.tenant})`,
  },
  {
    input: "start with no KB_TENANT",
    expected: "server refuses to start",
    run: async () => {
      try {
        await connect({});
        return { isError: false, content: [{ type: "text", text: "connected" }] };
      } catch (err) {
        return { isError: true, content: [{ type: "text", text: (err as Error).message }] };
      }
    },
    check: (r) => !!r.isError && text(r).includes("KB_TENANT is not set"),
    observe: (r) => (r.isError ? "refused: KB_TENANT is not set" : text(r)),
  },
];

let failed = 0;
console.log("#  Input                            Expected                     Observed");
for (const [i, c] of cases.entries()) {
  const r = await c.run();
  const ok = c.check(r);
  if (!ok) failed++;
  console.log(
    `${String(i + 1).padEnd(3)}${c.input.padEnd(33)}${c.expected.padEnd(29)}${ok ? "PASS" : "FAIL"}  ${c.observe(r)}`,
  );
}
await acme.close();
await globex.close();
rmSync(ticketsFile, { force: true });
console.log(failed ? `\n${failed} case(s) failed` : `\nAll ${cases.length} cases passed`);
process.exit(failed ? 1 : 0);
