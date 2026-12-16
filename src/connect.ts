// Starts the server as a child process and connects an MCP client to it, the way a host does.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport, getDefaultEnvironment } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";

export const SERVER_PATH = fileURLToPath(new URL("./server.ts", import.meta.url));

/** The stdio client passes only a minimal environment, so the tenant must be given explicitly. */
export async function connect(env: Record<string, string>) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["--import", "tsx", SERVER_PATH],
    env: { ...getDefaultEnvironment(), ...env },
    stderr: "pipe",
  });
  let stderr = "";
  transport.stderr?.on("data", (chunk) => (stderr += chunk));
  const client = new Client({ name: "demo-cli", version: "1.0.0" });
  try {
    await client.connect(transport);
  } catch (err) {
    throw new Error(`${(err as Error).message}; server stderr: ${stderr.trim() || "(empty)"}`);
  }
  return client;
}
