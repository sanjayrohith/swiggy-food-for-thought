import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { kvGet, kvSet } from "@/lib/db";
import { createMockServer, hasRecordings } from "./mock-server";
import { SqliteOAuthProvider, pendingAuthorizationUrl, swiggyFetch } from "./oauth";
import type { FoodToolName } from "./tools";
import { isHosted, sessionValue } from "@/lib/session";

export type McpMode = "live" | "mock";

export class NeedsAuthError extends Error {
  constructor() {
    super("Swiggy account not connected — run Connect Swiggy or switch to recorded data.");
    this.name = "NeedsAuthError";
  }
}
export class ToolCallError extends Error {
  constructor(message: string, readonly tool: string) {
    super(message);
    this.name = "ToolCallError";
  }
}

export function getMode(): McpMode {
  if (isHosted()) return "mock"; // a public link must never act on anyone's Swiggy account
  const override = kvGet<McpMode>("settings:mcp_mode");
  if (override === "live" || override === "mock") return override;
  return process.env.MCP_MODE === "live" ? "live" : "mock";
}
export function setMode(mode: McpMode): void {
  kvSet("settings:mcp_mode", mode);
  resetClients();
}
export function modeLabel(mode: McpMode = getMode()): string {
  return mode === "live" ? "LIVE Swiggy MCP" : hasRecordings() ? "MOCK (recorded)" : "MOCK (fixtures)";
}

export function foodUrl(): URL {
  return new URL(process.env.SWIGGY_MCP_FOOD_URL ?? "https://mcp.swiggy.com/food");
}

type ClientMap = Partial<Record<McpMode, Promise<Client>>>;
function clients(): ClientMap {
  return sessionValue<ClientMap>("mcp-clients", () => ({}), closeAll);
}
export function resetClients(): void {
  closeAll(clients());
}
function closeAll(c: ClientMap): void {
  for (const k of Object.keys(c) as McpMode[]) {
    void c[k]?.then((cl) => cl.close()).catch(() => undefined);
    delete c[k];
  }
}

async function connectMock(): Promise<Client> {
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  const server = createMockServer();
  await server.connect(serverT);
  const client = new Client({ name: "messmate", version: "1.0.0" });
  await client.connect(clientT);
  return client;
}

function liveTransport(): StreamableHTTPClientTransport {
  if (isHosted()) throw new Error("Live Swiggy is switched off on the hosted demo.");
  return new StreamableHTTPClientTransport(foodUrl(), { authProvider: new SqliteOAuthProvider(), fetch: swiggyFetch });
}

async function connectLive(): Promise<Client> {
  const client = new Client({ name: "messmate", version: "1.0.0" });
  try {
    await client.connect(liveTransport());
  } catch (e) {
    if (e instanceof UnauthorizedError) throw new NeedsAuthError();
    throw e;
  }
  return client;
}

export async function getClient(mode: McpMode = getMode()): Promise<Client> {
  const c = clients();
  if (!c[mode]) {
    c[mode] = (mode === "live" ? connectLive() : connectMock()).catch((e: unknown) => {
      delete c[mode];
      throw e;
    });
  }
  return c[mode]!;
}

/** Begin OAuth: returns the Swiggy authorization URL the browser should be sent to (or null if already authorized). */
export async function beginLiveAuth(): Promise<string | null> {
  const client = new Client({ name: "messmate", version: "1.0.0" });
  try {
    await client.connect(liveTransport());
    await client.close();
    return null;
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      const url = pendingAuthorizationUrl();
      if (!url) throw new Error("Swiggy did not return an authorization URL");
      return url;
    }
    throw e;
  }
}

export async function finishLiveAuth(code: string): Promise<void> {
  const transport = liveTransport();
  await transport.finishAuth(code);
  resetClients();
}

/** Read structuredContent per docs/build/read-tool-results.md. */
export function readToolData(result: CallToolResult): Record<string, unknown> {
  const structured = result.structuredContent as Record<string, unknown> | undefined;
  const block = result.content?.find((b) => b.type === "text");
  const text = block && block.type === "text" ? block.text : undefined;
  let envelope: Record<string, unknown> | undefined;
  try {
    envelope = text ? (JSON.parse(text) as Record<string, unknown>) : undefined;
  } catch {
    envelope = undefined;
  }
  const failed = (p: Record<string, unknown> | undefined) => p?.success === false && p?.error != null;
  if (result.isError || failed(structured) || failed(envelope)) {
    const err = (structured?.error ?? envelope?.error) as { message?: string } | string | undefined;
    throw new Error((typeof err === "string" ? err : err?.message) ?? text ?? "Tool call failed");
  }
  if (structured && Object.keys(structured).length > 0) return structured;
  if (envelope && typeof envelope === "object") {
    const { success: _s, message: _m, data, ...siblings } = envelope;
    void _s; void _m;
    if (data && typeof data === "object" && !Array.isArray(data)) return { ...siblings, ...(data as Record<string, unknown>) };
    return siblings;
  }
  throw new Error("Tool result has no machine-readable payload");
}

export interface RawCall {
  data: Record<string, unknown>;
  summary: string;
  latencyMs: number;
  mode: McpMode;
}

const DEFAULT_TIMEOUT_MS = 15_000;

/** Low-level call. Agent code must go through the guarded gateway (src/lib/agent/gateway.ts) instead. */
export async function rawCallTool(name: FoodToolName, args: Record<string, unknown>, opts: { timeoutMs?: number; mode?: McpMode } = {}): Promise<RawCall> {
  const mode = opts.mode ?? getMode();
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const started = Date.now();
  const client = await getClient(mode);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = (await Promise.race([
      client.callTool({ name, arguments: args }, undefined, { timeout: timeoutMs }),
      new Promise<never>((_, rej) => {
        timer = setTimeout(() => rej(new ToolCallError(`${name} timed out after ${timeoutMs / 1000}s`, name)), timeoutMs + 500);
      }),
    ])) as CallToolResult;
    const block = result.content?.find((b) => b.type === "text");
    const summary = block && block.type === "text" ? block.text.slice(0, 240) : "";
    let data: Record<string, unknown>;
    try {
      data = readToolData(result);
    } catch (e) {
      throw new ToolCallError(e instanceof Error ? e.message : String(e), name);
    }
    return { data, summary, latencyMs: Date.now() - started, mode };
  } catch (e) {
    if (e instanceof UnauthorizedError) throw new NeedsAuthError();
    throw e;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
