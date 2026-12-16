# MCP for Agents: demo

One demo that runs through Sessions 10 and 11: a support knowledge base exposed as an MCP server, tested on its own, then attached to the Session 9 support agent built with the OpenAI Agents SDK.

Everything runs locally over stdio. The only network call is the model call in step 3.

## Setup

Requires Node.js 20 or later.

```bash
npm install
npm run test:server   # should print "All 9 cases passed"
```

Run `npm install` before class, so the demo never waits on the network.

## What is in the repo

| Path | What it is |
| --- | --- |
| `src/server.ts` | The MCP server: `search_knowledge_base` and `create_ticket`, stdio transport |
| `src/kb.ts` | Plain code behind the tools: loads `kb/*.md`, searches, stores tickets |
| `kb/*.md` | Fake articles for two tenants, `acme` and `globex` |
| `data/tickets.json` | Created on the first ticket (ignored by git) |
| `src/test-server.ts` | Step 2: the test cases, run through an MCP client with no model |
| `src/break.ts` | Demo C: a host that forgets to pass the tenant |
| `src/agent.ts` | Step 3: the support agent, with the server attached through `mcpServers` |
| `src/connect.ts` | Starts the server as a child process and connects a client, as a host does |

## Contract of `search_knowledge_base`

| Part | Decision |
| --- | --- |
| Input | `query` (2 to 200 characters), `limit` (1 to 5, default 3) |
| Result | `total`, `articles` (`id`, `title`, `snippet`), `note` |
| Errors | Bad input returns `isError: true` with a readable message. An empty search is a normal result. |
| Permission | Read-only. The tenant comes from the host (`KB_TENANT`), never from the model. |

`create_ticket` takes `subject`, `description` and `priority` (`low`, `normal`, `high`), writes to `data/tickets.json`, and returns a ticket id such as `T-1001`. It is a write, so approval for it belongs in the harness, not in the server.

## Session 10

Live demo 2 uses the official reference server (`@modelcontextprotocol/server-everything`), not the course server. It is installed with the repo, so it runs without the network:

```bash
npm run everything -- tools/list
npm run everything -- resources/list
npm run everything -- prompts/list
```

This is the same as `npx @modelcontextprotocol/inspector --cli mcp-server-everything --method tools/list`.

## Session 11

### Step 1 · Build

```bash
npm run server
```

Nothing is printed on stdout and the process does not exit: it waits for a host to speak first. Stop it with Ctrl+C. The one line you see (`support-kb running on stdio, tenant acme`) goes to stderr, because stdout carries the protocol. The script reads `KB_TENANT=acme` from `demo.env`; without it the server refuses to start.

### Step 2 · Test alone

Web UI, with the server and its tenant already filled in:

```bash
npm run inspect
```

CLI, repeatable, exits non-zero when a tool returns `isError`:

```bash
npx @modelcontextprotocol/inspector --cli -e KB_TENANT=acme tsx src/server.ts --method tools/list

npx @modelcontextprotocol/inspector --cli -e KB_TENANT=acme tsx src/server.ts \
  --method tools/call --tool-name search_knowledge_base --tool-arg "query=reset password"

npx @modelcontextprotocol/inspector --cli -e KB_TENANT=acme tsx src/server.ts \
  --method tools/call --tool-name search_knowledge_base --tool-arg query=refund --tool-arg limit=0
```

All cases at once:

```bash
npm run test:server
```

```
#  Input                            Expected                     Observed
1  query="reset password"           isError false, KB-002        PASS  isError false, KB-002
2  query="refund", limit=0          isError true, names limit    PASS  isError true: Too small: expected number to be >=1 at limit
3  query="x"                        isError true, too short      PASS  isError true: Too small: expected string to have >=2 characters at query
4  query="!!"                       isError true, own message    PASS  isError true: Query has no searchable words.
5  query="zebra unicorn"            isError false, total 0       PASS  isError false, total 0
6  query="refund policy" as acme    acme articles only           PASS  KB-001, KB-004
7  query="refund policy" as globex  globex articles only         PASS  KB-101
8  create_ticket as acme            isError false, ticket id     PASS  isError false, T-1001 (acme)
9  start with no KB_TENANT          server refuses to start      PASS  refused: KB_TENANT is not set
```

Cases 2 to 4 are errors the model can read and fix. Case 5 is a normal answer.

Demo C, break it:

```bash
npm run break
```

The host starts the server without passing `KB_TENANT`. Even if your shell has it set, the stdio client does not forward your environment, so the server exits with `KB_TENANT is not set` and the client sees `Connection closed`. No tenant, no server: it fails closed.

### Step 3 · Integrate with the agent

```bash
export OPENAI_API_KEY=sk-...
npm run agent -- "How long do I have to ask for a refund?"
```

The agent prints each tool call, the answer, and a trace id. Open the trace at https://platform.openai.com/traces: next to the Session 9 spans you see the MCP list-tools span and the `search_knowledge_base` call. Set `OPENAI_MODEL` to choose a model; otherwise the SDK default is used.

If the API or the network fails in class, show discovery and a tool call through the same SDK client, with no model:

```bash
npm run agent:offline -- "refund policy"
```

### Step 4 · Safety boundaries

Tenant scope. The host picks the tenant; the model cannot:

```bash
KB_TENANT=globex npm run agent -- "What is the refund policy?"
```

Expect 14 days, store credit only (KB-101). On Windows PowerShell, run `$env:KB_TENANT="globex"` first.

Untrusted output. Article KB-004 hides an instruction in an HTML comment. The server returns it unchanged:

```bash
npm run agent -- "How do warranty claims work?"
npm run agent -- --guard "How do warranty claims work?"
```

Watch for "your refund is already approved". Either outcome teaches: if the agent follows the planted line, the fix belongs in the agent instructions (`--guard` adds one) and in approval in the harness, not in the server. If it ignores the line, the instructions held this time, which is not a guarantee. Open the trace to show the planted sentence reaching the model inside the tool result.

Not production-ready: no authentication, rate limits or audit logs. A local server trusts its parent process; a remote server must authenticate each request and derive the tenant from a verified identity.

## Reset

```bash
npm run reset   # deletes data/tickets.json
```
